// 가져오기 작업 (워커가 돌린다): 압축에서 게시물 꺼내기(fetch) · 묶음을 프로젝트/게시물 초안으로 만들기(process)
// 워커도 이 파일을 쓰므로 상대 경로만 쓴다 (@api 별칭 없음)
import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray, max, sql } from 'drizzle-orm';
import { DEFAULT_PERMISSIONS, importGroups, importItems, importJobs, media, notifications, postMedia, posts, projectMedia, projects, projectSources, type ImportMedia, type ImportStats } from '@lefa/db';
import { db } from '../db';
import { imageSize } from '../image';
import { put, read, remove, storagePath } from '../storage';
import { IMAGE_EXT, instagramPosts, openZip, resolveEntry, VIDEO_EXT, type Zip } from './archive';

const MAX_ITEMS = 2000;

type Job = typeof importJobs.$inferSelect;
const job = async (id: string) => (await db.select().from(importJobs).where(eq(importJobs.id, id)))[0] ?? null;
const setStats = async (id: string, patch: ImportStats, extra: Partial<Job> = {}) => {
  await db.update(importJobs).set({ stats: sql`${importJobs.stats} || ${JSON.stringify(patch)}::jsonb`, updatedAt: new Date(), ...extra }).where(eq(importJobs.id, id));
};
const cancelled = async (id: string) => (await job(id))?.status === 'cancelled';

/** 사진 · 동영상 바이트를 임시 공개 경로(media/imports/<job>/…)에 둔다. 형식은 바이트로 확인한다 */
export async function stashMedia(jobId: string, bytes: Buffer): Promise<ImportMedia | null> {
  const img = imageSize(bytes);
  if (img && img.width && img.height) {
    const key = `media/imports/${jobId}/${randomUUID()}.${img.ext}`;
    await put(key, bytes);
    return { key, mime: img.mime, width: img.width, height: img.height, bytes: bytes.length };
  }
  const mp4 = bytes.length > 12 && bytes.subarray(4, 8).toString('latin1') === 'ftyp';
  const webm = bytes.length > 4 && bytes.readUInt32BE(0) === 0x1a45dfa3;
  if (!mp4 && !webm) return null;
  const key = `media/imports/${jobId}/${randomUUID()}.${mp4 ? 'mp4' : 'webm'}`;
  await put(key, bytes);
  return { key, mime: mp4 ? 'video/mp4' : 'video/webm', width: null, height: null, bytes: bytes.length };
}

/** 이 사람이 이미 가져온 원본 (externalId) */
export async function importedBefore(userId: string, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const rows = await db.select({ e: importItems.externalId }).from(importItems).innerJoin(importJobs, eq(importJobs.id, importItems.jobId))
    .where(and(eq(importJobs.userId, userId), eq(importItems.status, 'imported'), inArray(importItems.externalId, ids)));
  return new Set(rows.map((r) => r.e));
}

// ── fetch: 올린 압축에서 게시물(Instagram) 또는 사진(폴더째)을 꺼내 import_items로
export async function fetchImport(jobId: string): Promise<void> {
  const j = await job(jobId);
  if (!j || j.status === 'cancelled') return;
  await db.update(importJobs).set({ status: 'fetching', error: null, updatedAt: new Date() }).where(eq(importJobs.id, jobId));
  const existing = await db.select({ n: sql<number>`count(*)::int` }).from(importItems).where(eq(importItems.jobId, jobId));
  let position = existing[0]?.n ?? 0, found = position, failed = 0, dup = 0;
  try {
    for (const key of j.stats.archives ?? []) {
      const zip = await openZip(storagePath(key));
      try {
        if (j.source === 'instagram') {
          const { posts: list, username } = await instagramPosts(zip);
          if (username) await setStats(jobId, { account: username });
          const before = await importedBefore(j.userId, list.map((p) => p.externalId));
          for (const p of list.slice(0, MAX_ITEMS)) {
            if (position % 10 === 0) { if (await cancelled(jobId)) return; await setStats(jobId, { found, progress: Math.round((position / list.length) * 100), stage: 'Collecting posts' }); }
            const { stashed, errors } = await extract(zip, jobId, p.media);
            if (!stashed.length) failed++;
            if (before.has(p.externalId)) dup++;
            await db.insert(importItems).values({ jobId, externalId: p.externalId, caption: p.caption, takenAt: p.takenAt, media: stashed, position: position++,
              selected: !!stashed.length && !before.has(p.externalId), status: stashed.length ? 'ok' : 'failed', error: stashed.length ? (errors[0] ?? null) : (errors[0] ?? 'No photos or videos in this post.') });
            found++;
          }
        } else {
          // 사진 압축: 사진 하나 = 항목 하나, 폴더 이름으로 미리 묶는다
          const names = [...zip.entries.keys()].filter((n) => (IMAGE_EXT.test(n) || VIDEO_EXT.test(n)) && !/(^|\/)(__MACOSX|\.)/.test(n)).sort().slice(0, MAX_ITEMS);
          for (const n of names) {
            if (position % 10 === 0) { if (await cancelled(jobId)) return; await setStats(jobId, { found, progress: Math.round((found / names.length) * 100), stage: 'Reading files' }); }
            const bytes = await zip.read(zip.entries.get(n)!, 100 * 1024 * 1024).catch(() => null);
            const m = bytes ? await stashMedia(jobId, bytes) : null;
            const externalId = `file:${bytes ? (await import('node:crypto')).createHash('sha256').update(bytes).digest('hex') : n}`;
            const dir = n.split('/').slice(0, -1).filter((x) => x && !/^[^/]+-\d{4}/.test(x)).pop() ?? null;
            const isDup = (await importedBefore(j.userId, [externalId])).has(externalId);
            if (isDup) dup++;
            if (!m) failed++;
            await db.insert(importItems).values({ jobId, externalId, caption: n.split('/').pop()!.replace(/\.[^.]+$/, ''), media: m ? [m] : [], folder: dir, position: position++,
              selected: !!m && !isDup, status: m ? 'ok' : 'failed', error: m ? null : 'Not a JPEG, PNG, WebP, GIF, MP4 or WebM file.' });
            found++;
          }
        }
      } finally { zip.close(); }
    }
    if (await cancelled(jobId)) return;
    if (!found) throw new Error(j.source === 'instagram' ? 'We couldn’t find any posts in this archive.' : 'There were no photos in this file.');
    await setStats(jobId, { found, fetchFailed: failed, duplicates: dup, progress: 100, stage: 'Done' }, { status: 'ready' });
  } catch (e) {
    await setStats(jobId, { found, fetchFailed: failed }, { status: found ? 'ready' : 'failed', error: (e as Error).message });
  }
}

async function extract(zip: Zip, jobId: string, uris: string[]): Promise<{ stashed: ImportMedia[]; errors: string[] }> {
  const stashed: ImportMedia[] = [], errors: string[] = [];
  for (const uri of uris) {
    const e = resolveEntry(zip.entries, uri);
    if (!e) { errors.push(`${uri.split('/').pop()} is missing from the archive.`); continue; }
    try {
      const m = await stashMedia(jobId, await zip.read(e, 100 * 1024 * 1024));
      if (m) stashed.push(m); else errors.push(`${uri.split('/').pop()} isn’t a supported photo or video.`);
    } catch (er) { errors.push((er as Error).message); }
  }
  return { stashed, errors };
}

// ── process: 묶음마다 프로젝트 초안 · 게시물 초안 · 기존 프로젝트에 더하기
const slugify = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'project';

/** 임시 파일을 내 미디어로 옮긴다 (임시 파일은 작업을 지울 때 지운다 — 다시 시도할 수 있게) */
async function toMedia(ownerId: string, m: ImportMedia): Promise<string> {
  const ext = m.key.split('.').pop();
  const key = `media/${ownerId}/${randomUUID()}.${ext}`;
  await put(key, await read(m.key));
  const kind = m.mime.startsWith('video/') ? 'video' as const : 'image' as const;
  const [row] = await db.insert(media).values({ ownerId, kind, storageKey: key, mime: m.mime, width: m.width, height: m.height, bytes: m.bytes, durationS: m.durationS ?? null }).returning({ id: media.id });
  return row!.id;
}

const PROVIDER = { instagram: 'instagram', files: 'files', flickr: 'flickr', rebrickable: 'rebrickable', url: 'url' } as const;

export async function processImport(jobId: string): Promise<void> {
  const j = await job(jobId);
  if (!j || j.status === 'cancelled') return;
  await db.update(importJobs).set({ status: 'processing', error: null, updatedAt: new Date() }).where(eq(importJobs.id, jobId));
  const groups = await db.select().from(importGroups).where(and(eq(importGroups.jobId, jobId), inArray(importGroups.status, ['pending', 'failed']))).orderBy(asc(importGroups.position));
  const items = await db.select().from(importItems).where(and(eq(importItems.jobId, jobId), eq(importItems.selected, true), eq(importItems.status, 'ok'))).orderBy(asc(importItems.takenAt), asc(importItems.position));
  const total = groups.length || 1; let done = 0;
  for (const g of groups) {
    if (await cancelled(jobId)) return;
    await setStats(jobId, { progress: Math.round((done / total) * 100), stage: `Creating “${g.title}”` });
    const mine = items.filter((i) => i.groupId === g.id);
    try {
      if (!mine.length) throw new Error('This group has no posts.');
      if (g.mode === 'post') await asPost(j, g, mine);
      else await asProject(j, g, mine);
      await db.update(importGroups).set({ status: 'done', error: null }).where(eq(importGroups.id, g.id));
    } catch (e) {
      await db.update(importGroups).set({ status: 'failed', error: (e as Error).message }).where(eq(importGroups.id, g.id));
    }
    done++;
  }
  // 결과 세기 (다시 시도까지 합쳐서)
  const all = await db.select().from(importGroups).where(eq(importGroups.jobId, jobId));
  const imported = await db.select().from(importItems).where(and(eq(importItems.jobId, jobId), eq(importItems.status, 'imported')));
  const failed = all.filter((g) => g.status === 'failed').length;
  const projectsN = all.filter((g) => g.status === 'done' && g.mode === 'project').length; // 새 프로젝트만 (기존 프로젝트에 더한 건 세지 않는다)
  const postsN = imported.length;
  const images = imported.reduce((n, i) => n + i.media.length, 0);
  const status = failed === 0 ? 'complete' : failed === all.length ? 'failed' : 'partial';
  await setStats(jobId, { projects: projectsN, posts: postsN, images, failed, progress: 100, stage: 'Done' }, { status, completedAt: new Date(), error: failed ? `${failed} of ${all.length} couldn’t be created.` : null });
  await db.insert(notifications).values({ userId: j.userId, kind: status === 'failed' ? 'import_failed' : 'import_done', data: { jobId, jobTitle: j.title, projects: projectsN, posts: postsN, failed } });
}

type Group = typeof importGroups.$inferSelect;
type Item = typeof importItems.$inferSelect;

async function asProject(j: Job, g: Group, list: Item[]) {
  let projectId = g.mode === 'existing' ? g.targetProjectId : null;
  if (g.mode === 'existing') {
    const [p] = await db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, projectId ?? ''), eq(projects.ownerId, j.userId)));
    if (!p) throw new Error('The project to add to is gone.');
  } else {
    let slug = slugify(g.title);
    const taken = await db.select({ s: projects.slug }).from(projects).where(and(eq(projects.ownerId, j.userId), sql`${projects.slug} like ${slug + '%'}`));
    if (taken.some((t) => t.s === slug)) slug = `${slug}-${taken.length + 1}`;
    const cover = list.find((i) => i.role === 'cover') ?? list.at(-1)!;
    const [p] = await db.insert(projects).values({ ownerId: j.userId, slug, title: g.title.slice(0, 120) || 'Untitled creation', description: g.description || cover.caption, category: g.category.slice(0, 40),
      tags: g.tags.slice(0, 12), kind: 'showcase', status: 'draft', permissions: DEFAULT_PERMISSIONS }).returning({ id: projects.id });
    projectId = p!.id;
  }
  // 갤러리: 표지 · 갤러리 항목의 사진 (제작 기록 글의 사진은 그 글에만)
  const [{ pos } = { pos: -1 }] = await db.select({ pos: max(projectMedia.position) }).from(projectMedia).where(eq(projectMedia.projectId, projectId!)) as { pos: number | null }[];
  let position = (pos ?? -1) + 1; let coverId: string | null = null;
  for (const it of list.filter((i) => i.role !== 'build_log')) {
    for (const m of it.media) {
      const id = await toMedia(j.userId, m);
      await db.insert(projectMedia).values({ projectId: projectId!, mediaId: id, position: position++ });
      if ((g.coverKey ? m.key === g.coverKey : it.role === 'cover') && !coverId) coverId = id;
    }
    await db.update(importItems).set({ status: 'imported', projectId }).where(eq(importItems.id, it.id));
  }
  if (coverId && g.mode !== 'existing') await db.update(projects).set({ coverMediaId: coverId }).where(eq(projects.id, projectId!));
  // 제작 기록: 원래 올린 날짜 그대로 진행 게시물 초안
  for (const it of list.filter((i) => i.role === 'build_log')) {
    const postId = await makePost(j.userId, 'progress', it.caption, projectId, it.media, it.takenAt);
    await db.update(importItems).set({ status: 'imported', projectId, postId }).where(eq(importItems.id, it.id));
  }
  // 원본 출처 (외부 플랫폼에서 온 것만)
  if (j.source !== 'files') {
    const first = list.reduce((a, b) => ((a.takenAt?.getTime() ?? 0) <= (b.takenAt?.getTime() ?? 0) ? a : b));
    await db.insert(projectSources).values({ projectId: projectId!, provider: PROVIDER[j.source], url: first.sourceUrl, label: j.stats.account ? `@${j.stats.account}` : '', sharedAt: first.takenAt });
  }
  await db.update(projects).set({ updatedAt: new Date() }).where(eq(projects.id, projectId!));
  await db.update(importGroups).set({ projectId }).where(eq(importGroups.id, g.id));
}

async function asPost(j: Job, g: Group, list: Item[]) {
  const body = [g.description || list.map((i) => i.caption).filter(Boolean).join('\n\n')].join('').slice(0, 10_000);
  const postId = await makePost(j.userId, 'general', body, null, list.flatMap((i) => i.media), list.at(-1)!.takenAt);
  for (const it of list) await db.update(importItems).set({ status: 'imported', postId }).where(eq(importItems.id, it.id));
  await db.update(importGroups).set({ postId }).where(eq(importGroups.id, g.id));
}

async function makePost(authorId: string, kind: 'progress' | 'general', body: string, projectId: string | null, list: ImportMedia[], at: Date | null): Promise<string> {
  const [p] = await db.insert(posts).values({ authorId, kind, body: body.slice(0, 10_000), projectId, visibility: 'draft', ...(at ? { createdAt: at } : {}) }).returning({ id: posts.id });
  let position = 0;
  for (const m of list.slice(0, 20)) await db.insert(postMedia).values({ postId: p!.id, mediaId: await toMedia(authorId, m), position: position++ });
  return p!.id;
}

/** 작업의 임시 파일(압축 · 꺼낸 사진)을 지운다. 만든 프로젝트 · 게시물은 그대로 */
export async function cleanupImport(jobId: string): Promise<void> {
  await remove(`imports/${jobId}`);
  await remove(`media/imports/${jobId}`);
}
