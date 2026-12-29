// 가져오기 작업 (워커가 돌린다): 압축에서 게시물 꺼내기(fetch) · 묶음을 프로젝트/게시물 초안으로 만들기(process)
// 워커도 이 파일을 쓰므로 상대 경로만 쓴다 (@api 별칭 없음)
import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray, max, ne, sql } from 'drizzle-orm';
import { DEFAULT_PERMISSIONS, importGroups, importItems, importJobs, importSeen, media, notifications, projectMedia, projects, projectSources, type ImportMedia, type ImportOrigin, type ImportStats } from '@lefa/db';
import { recordEvent } from '../analytics-events';
import { db } from '../db';
import { galleryFull, insertDraftPost, MAX_GALLERY } from '../project-media';
import { imageSize } from '../image';
import { classify } from '../links';
import { uniqueSlug } from '../projects';
import { children, put, remove, stream, withLocalFile } from '../storage';
import { stripImageMetadata } from '../strip-meta';
import { stripVideoMetadata } from '../strip-video';
import { openZip, resolveEntry, ZIP_LIMITS, type Zip } from './archive';
import { stripHashtags } from './group';
import { PROVIDERS, type Candidate } from './providers';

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
    const clean = stripImageMetadata(bytes, img.mime); // 위치 · 기기 정보는 남기지 않는다
    if (!clean) return null; // 구조를 못 읽는 사진은 가져오지 않는다
    await put(key, clean);
    return { key, mime: img.mime, width: img.width, height: img.height, bytes: clean.length };
  }
  const mp4 = bytes.length > 12 && bytes.subarray(4, 8).toString('latin1') === 'ftyp';
  const webm = bytes.length > 4 && bytes.readUInt32BE(0) === 0x1a45dfa3;
  if (!mp4 && !webm) return null;
  const key = `media/imports/${jobId}/${randomUUID()}.${mp4 ? 'mp4' : 'webm'}`;
  stripVideoMetadata(bytes, mp4 ? 'mp4' : 'webm'); // 사진처럼 위치 · 기기 · 찍은 때를 뺀다 (크기는 그대로)
  await put(key, bytes);
  return { key, mime: mp4 ? 'video/mp4' : 'video/webm', width: null, height: null, bytes: bytes.length };
}

/** 이 사람이 이미 가져온 원본 (externalId) — 가져오기 기록을 지워도 import_seen에 남는다 */
export async function importedBefore(userId: string, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const rows = await db.select({ e: importSeen.externalId }).from(importSeen).where(and(eq(importSeen.userId, userId), inArray(importSeen.externalId, ids)));
  return new Set(rows.map((r) => r.e));
}

// ── fetch: 올린 압축에서 게시물(Instagram) 또는 사진(폴더째)을 꺼내 import_items로
export async function fetchImport(jobId: string): Promise<void> {
  const j = await job(jobId);
  if (!j || j.status === 'cancelled') return;
  await db.update(importJobs).set({ status: 'fetching', error: null, updatedAt: new Date() }).where(eq(importJobs.id, jobId));
  // 워커가 중간에 멈췄다 다시 돌면 이미 모은 항목은 건너뛴다 (06-09)
  const existing = await db.select({ e: importItems.externalId, ok: importItems.status, sel: importItems.selected }).from(importItems).where(eq(importItems.jobId, jobId));
  const have = new Set(existing.map((x) => x.e));
  let position = existing.length, found = existing.length, failed = existing.filter((x) => x.ok === 'failed').length, dup = 0;
  // 꺼낸 사진 · 영상 합계 한도 (06-06) — 넘으면 거기까지만 모은다
  let budget = ZIP_LIMITS.extractBytes, overBudget = false;
  const spend = (ms: ImportMedia[]) => { for (const m of ms) budget -= m.bytes; if (budget < 0) overBudget = true; };
  try {
    const provider = PROVIDERS[j.source as keyof typeof PROVIDERS];
    if (!provider) throw new Error('This source isn’t supported. Start a new import and choose Instagram or Photos.');
    for (const key of j.stats.archives ?? []) {
      // 압축은 로컬 파일로 읽는다 — 로컬 디스크면 그 경로 그대로, 원격 저장소면 임시 폴더에 내려받았다가 지운다
      const stop = await withLocalFile(key, async (zipPath) => {
        const zip = await openZip(zipPath);
        try {
          const { account, total, items } = await provider.open(zip);
          if (account) await setStats(jobId, { account });
          let seen = 0;
          for await (const c of items) {
            if (++seen > MAX_ITEMS || overBudget) break;
            if (have.has(c.externalId)) continue;
            have.add(c.externalId);
            if (position % 10 === 0) { if (await cancelled(jobId)) return 'stop' as const; await setStats(jobId, { found, progress: Math.round((seen / Math.max(1, total)) * 100), stage: provider.stage }); }
            const { stashed, errors } = await extract(zip, jobId, c.files); spend(stashed);
            const dupe = (await importedBefore(j.userId, [c.externalId])).has(c.externalId);
            if (!stashed.length) failed++;
            if (dupe) dup++;
            await db.insert(importItems).values({ jobId, externalId: c.externalId, caption: c.caption, takenAt: c.takenAt, sourceUrl: c.sourceUrl, folder: c.folder, media: stashed, position: position++,
              selected: !!stashed.length && !dupe, status: stashed.length ? 'ok' : 'failed', error: errors[0] ?? (stashed.length ? null : 'This post lists no photos or videos, so there is nothing to import from it.') });
            found++;
          }
        } finally { zip.close(); }
        return null;
      });
      if (stop) return;
    }
    if (await cancelled(jobId)) return;
    if (!found) throw new Error(PROVIDERS[j.source as keyof typeof PROVIDERS]?.empty ?? 'Nothing was found in this file. Check that it matches the source you picked.');
    await setStats(jobId, { found, fetchFailed: failed, duplicates: dup, progress: 100, stage: 'Done' },
      { status: 'ready', error: overBudget ? `We stopped after ${Math.round(ZIP_LIMITS.extractBytes / 1024 ** 3)} GB of photos and videos. Import the rest in another import.` : null });
  } catch (e) {
    await setStats(jobId, { found, fetchFailed: failed }, { status: found ? 'ready' : 'failed', error: (e as Error).message });
  }
}

async function extract(zip: Zip, jobId: string, files: Candidate['files']): Promise<{ stashed: ImportMedia[]; errors: string[] }> {
  const stashed: ImportMedia[] = [], errors: string[] = [];
  for (const f of files) {
    const name = f.name.split('/').pop();
    try {
      let bytes = f.bytes;
      if (!bytes) {
        const e = resolveEntry(zip.entries, f.name);
        if (!e) { errors.push(`${name} isn’t in the archive you uploaded. Large Instagram exports come in several ZIP files — add the other parts too.`); continue; }
        bytes = await zip.read(e, 100 * 1024 * 1024);
      }
      const m = await stashMedia(jobId, bytes);
      if (m) stashed.push(m); else errors.push(`${name}: not a JPEG, PNG, WebP, GIF, MP4 or WebM file — those are the only kinds we can import (HEIC and others aren’t supported yet).`);
    } catch (er) { errors.push((er as Error).message); }
  }
  return { stashed, errors };
}

// ── process: 묶음마다 프로젝트 초안 · 게시물 초안 · 기존 프로젝트에 더하기

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Copied = { ownerId: string; key: string; m: ImportMedia };

/** 임시 파일을 내 미디어 자리로 복사한다 (임시 파일은 작업을 지울 때 지운다 — 다시 시도할 수 있게). DB 기록은 recordMedia가 트랜잭션 안에서 */
async function copyToMine(ownerId: string, m: ImportMedia): Promise<Copied> {
  const key = `media/${ownerId}/${randomUUID()}.${m.key.split('.').pop()}`;
  await put(key, await stream(m.key));
  return { ownerId, key, m };
}
async function recordMedia(tx: Tx, c: Copied, origin: ImportOrigin): Promise<string> {
  const kind = c.m.mime.startsWith('video/') ? 'video' as const : 'image' as const;
  const [row] = await tx.insert(media).values({ ownerId: c.ownerId, kind, storageKey: c.key, mime: c.m.mime, width: c.m.width, height: c.m.height, bytes: c.m.bytes, durationS: c.m.durationS ?? null, origin }).returning({ id: media.id });
  return row!.id;
}
/** 항목을 가져왔다고 적는다 — 다음 가져오기에서 중복으로 알아보게 */
async function markImported(tx: Tx, userId: string, it: Item, set: { projectId?: string | null; postId?: string | null }) {
  await tx.update(importItems).set({ status: 'imported', ...set }).where(eq(importItems.id, it.id));
  await tx.insert(importSeen).values({ userId, externalId: it.externalId }).onConflictDoNothing();
}

const PROVIDER = { instagram: 'instagram', files: 'files', flickr: 'flickr', rebrickable: 'rebrickable', url: 'url' } as const;

/** 원래 올린 곳 (06-18) — 원래 날짜는 여기만 둔다. Lefa의 만든 날짜 · 좋아요 · 댓글과 섞지 않는다 */
const originOf = (j: Job, it: Item): ImportOrigin => ({ provider: PROVIDER[j.source], externalId: it.externalId, url: it.sourceUrl, postedAt: it.takenAt?.toISOString() ?? null, account: j.stats.account ?? null });
/** 프로젝트 출처 링크: 게시물 주소가 없으면(Instagram 내보내기에는 없다) 계정 주소 */
type SourceJob = { source: string; stats: { account?: string | null; sources?: Record<string, string | null> } };
const accountUrl = (j: SourceJob) => (j.source === 'instagram' && j.stats.account && /^[\w.]{1,30}$/.test(j.stats.account) ? `https://www.instagram.com/${j.stats.account}/` : null);
const earliest = <I extends { takenAt: Date | null }>(list: I[]) => list.reduce((a, b) => ((a.takenAt?.getTime() ?? 0) <= (b.takenAt?.getTime() ?? 0) ? a : b));
/** 묶음의 원본 출처 (IMP-06): 검토에서 고쳤으면 그 주소(뺐으면 null), 아니면 가장 먼저 올린 게시물 주소 → 계정 주소. 내 파일에서 온 것은 기본값이 없다 */
export function groupSource(j: SourceJob, groupId: string, list: { takenAt: Date | null; sourceUrl: string | null }[]): string | null {
  const own = j.stats.sources?.[groupId];
  if (own !== undefined) return own;
  if (j.source === 'files' || !list.length) return null;
  return earliest(list).sourceUrl ?? accountUrl(j);
}
/** 프로젝트 갤러리로 가는 사진 수: 제작 기록 게시물은 "갤러리에도"를 켠 것만 센다 */
const intoGallery = (i: Item) => i.role !== 'build_log' || i.alsoGallery;
/** 제작 기록 글에 들어가는 게시물: 제작 기록으로 고른 것, 그리고 (예전 작업의) 표지 · 갤러리여도 "제작 기록에도"를 켠 것 */
const isLog = (i: Item) => i.role === 'build_log' || i.alsoBuildLog;
/** 묶음의 표지 항목: 고른 사진(coverKey)이 든 항목 → 예전 작업의 role 'cover' → 제작 기록이 아닌 마지막 항목 (제작 기록 사진이 저절로 표지가 되지 않는다) */
const coverItem = (g: Group, list: Item[]): Item | undefined => (g.coverKey ? list.find((i) => i.media.some((m) => m.key === g.coverKey)) : undefined) ?? list.find((i) => i.role === 'cover') ?? list.filter((i) => i.role !== 'build_log').at(-1);
/** 이 사진이 프로젝트 표지인가 — 고른 사진이 있으면 그 사진, 아니면 표지 항목의 첫 사진 */
const isCoverPhoto = (g: Group, list: Item[]) => {
  const byKey = !!g.coverKey && list.some((i) => i.media.some((m) => m.key === g.coverKey));
  const ci = byKey ? null : coverItem(g, list);
  return (it: Item, c: Copied) => (byKey ? c.m.key === g.coverKey : it.id === ci?.id);
};
const galleryMedia = (list: Item[]) => list.filter(intoGallery).reduce((n, i) => n + i.media.length, 0);

export async function processImport(jobId: string): Promise<void> {
  const j = await job(jobId);
  if (!j || j.status === 'cancelled') return;
  await db.update(importJobs).set({ status: 'processing', error: null, updatedAt: new Date() }).where(eq(importJobs.id, jobId));
  const groups = await db.select().from(importGroups).where(and(eq(importGroups.jobId, jobId), inArray(importGroups.status, ['pending', 'failed']))).orderBy(asc(importGroups.position));
  // 다시 돌 때는 이미 가져온 항목도 넘겨 묶음이 이어지게 한다 (만들 때 건너뛴다)
  const items = await db.select().from(importItems).where(and(eq(importItems.jobId, jobId), eq(importItems.selected, true), inArray(importItems.status, ['ok', 'imported']))).orderBy(asc(importItems.takenAt), asc(importItems.position));
  const total = groups.length || 1; let done = 0;
  for (const g of groups) {
    if (await cancelled(jobId)) return;
    await setStats(jobId, { progress: Math.round((done / total) * 100), stage: `Creating “${g.title}”` });
    const mine = items.filter((i) => i.groupId === g.id);
    try {
      if (!mine.length) throw new Error('Every post in this group was removed, so there is nothing to import. Add posts to the group or delete it.');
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
  await db.insert(notifications).values({ userId: j.userId, kind: status === 'failed' ? 'import_failed' : 'import_done', data: { jobId, jobTitle: j.title, projects: projectsN, posts: postsN, failed, publicPosts: importedPostVisibility(j) === 'public' ? postsN : 0 } });
  // 분석 (S1): 처음 끝났을 때만 한 번 (다시 시도해서 끝난 것은 세지 않는다). 대상은 새로 만든 첫 프로젝트, 보충은 가져온 곳.
  // 워커 안이라 요청이 없다 — 브라우저 정보 없이 남긴다 (창작자가 한 일이라 그래도 센다)
  if (status !== 'failed' && !j.completedAt) {
    const first = [...all].sort((a, b) => a.position - b.position).find((g) => g.status === 'done' && g.mode === 'project' && g.projectId)?.projectId;
    await recordEvent({ kind: 'import_completed', ownerId: j.userId, viewerId: j.userId, target: first ? { kind: 'project', id: first } : null, detail: j.source }, { ua: '', ip: null, country: null });
  }
}

type Group = typeof importGroups.$inferSelect;
type Item = typeof importItems.$inferSelect;

async function asProject(j: Job, g: Group, list: Item[]) {
  if (g.mode === 'existing') return mergeInto(j, g, list);
  let projectId = g.projectId; // 다시 돌 때: 앞서 만든 프로젝트를 이어 쓴다
  if (projectId) {
    const [p] = await db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, projectId), eq(projects.ownerId, j.userId)));
    if (!p) projectId = null;
  }
  // 갤러리 한도 (06-05): 처음 만들 때 넘으면 아무것도 만들지 않는다
  if (!projectId && galleryMedia(list) > MAX_GALLERY) throw new Error(`This group has ${galleryMedia(list)} photos — a project holds up to ${MAX_GALLERY}. Split it in Organize.`);
  if (!projectId) {
    const slug = await uniqueSlug(j.userId, g.title);
    const cover = coverItem(g, list) ?? list.at(-1)!;
    const [p] = await db.insert(projects).values({ ownerId: j.userId, slug, title: g.title.slice(0, 120) || 'Untitled creation', description: bodyOf(j, g.description || cover.caption), category: g.category.slice(0, 40),
      tags: g.tags.slice(0, 12), kind: 'showcase', status: 'draft', permissions: DEFAULT_PERMISSIONS }).returning({ id: projects.id });
    projectId = p!.id;
    await db.update(importGroups).set({ projectId }).where(eq(importGroups.id, g.id)); // 멈췄다 다시 돌아도 이 프로젝트를 쓴다
  }
  // 갤러리: 표지 · 갤러리 항목의 사진 (제작 기록 게시물은 아래에서 글 하나로, "갤러리에도"를 켠 것만 사진이 갤러리에도)
  const [{ pos } = { pos: -1 }] = await db.select({ pos: max(projectMedia.position) }).from(projectMedia).where(eq(projectMedia.projectId, projectId!)) as { pos: number | null }[];
  let position = (pos ?? -1) + 1; let coverId: string | null = null;
  const isCover = isCoverPhoto(g, list);
  for (const it of list.filter((i) => !isLog(i) && i.status !== 'imported')) {
    const copied: Copied[] = []; for (const m of it.media) copied.push(await copyToMine(j.userId, m));
    // 항목 하나 = 한 트랜잭션: 사진 기록 · 갤러리 · 가져옴 표시가 같이 남거나 같이 없다
    await db.transaction(async (tx) => {
      const ids: string[] = [];
      for (const c of copied) {
        const id = await recordMedia(tx, c, originOf(j, it));
        ids.push(id);
        await tx.insert(projectMedia).values({ projectId: projectId!, mediaId: id, position: position++ });
        if (!coverId && isCover(it, c)) coverId = id;
      }
      const postId = it.role === 'post' ? await ownPost(tx, j, it, projectId!, ids) : null;
      await markImported(tx, j.userId, it, { projectId, postId });
    });
  }
  // 제작 기록: 묶음의 제작 기록 게시물을 글 하나로 (사진은 "갤러리에도"를 켠 것이면 갤러리에도, 같은 사진 기록을 함께 쓴다)
  const logs = list.filter((i) => isLog(i) && i.status !== 'imported');
  if (logs.length) {
    const copied = await copyForLog(j.userId, logs);
    try {
      const fromLog = await db.transaction(async (tx) => logEntry(tx, j, logs, projectId!, copied, { next: position }, isCover));
      coverId ??= fromLog; // (a ??= f()는 표지가 이미 있으면 f()를 부르지 않는다 — 먼저 부른다)
    }
    catch (e) { for (const cs of copied.values()) for (const c of cs) await remove(c.key).catch(() => {}); throw e; }
  }
  // 표지: 고른 것, 없으면(다시 돌아 앞에서 이미 넣었으면) 갤러리 첫 장
  const [p] = await db.select({ cover: projects.coverMediaId }).from(projects).where(eq(projects.id, projectId!));
  if (coverId || !p?.cover) {
    // 갤러리 첫 장은 동영상이 아닌 것 (동영상은 표지가 되지 않는다)
    const [first] = coverId ? [{ id: coverId }] : await db.select({ id: projectMedia.mediaId }).from(projectMedia).innerJoin(media, eq(media.id, projectMedia.mediaId))
      .where(and(eq(projectMedia.projectId, projectId!), ne(media.kind, 'video'))).orderBy(asc(projectMedia.position)).limit(1);
    if (first) await db.update(projects).set({ coverMediaId: first.id }).where(eq(projects.id, projectId!));
  }
  await db.transaction(async (tx) => { await addSource(tx, j, g, projectId!, list); });
  await db.update(projects).set({ updatedAt: new Date() }).where(eq(projects.id, projectId!));
  await db.update(importGroups).set({ projectId }).where(eq(importGroups.id, g.id));
}

/** 기존 프로젝트에 더하기 (06-17): 사진 · 제작 기록 · 출처를 한 트랜잭션에 — 하나라도 실패하면 프로젝트는 그대로.
 *  제목 · 설명 · 표지 · 3D · 부품 · 댓글은 건드리지 않는다. 공개된 프로젝트면 새 사진은 "Publish changes" 전까지 보이지 않는다 (08-07) */
async function mergeInto(j: Job, g: Group, list: Item[]) {
  const projectId = g.targetProjectId;
  if (!projectId) throw new Error('Pick the project these photos should be added to.');
  const todo = list.filter((i) => i.status !== 'imported');
  const copied = new Map<string, Copied[]>();
  try {
    for (const it of todo.filter((i) => !isLog(i))) copied.set(it.id, await copyAll(j.userId, it.media));
    for (const [id, cs] of await copyForLog(j.userId, todo.filter(isLog))) copied.set(id, cs);
    await db.transaction(async (tx) => {
      // 주인 확인 · 동시에 다른 사진이 들어오지 않게 프로젝트를 잠근다
      const [p] = await tx.select({ id: projects.id }).from(projects).where(and(eq(projects.id, projectId), eq(projects.ownerId, j.userId), sql`${projects.status} <> 'archived'`)).for('update');
      if (!p) throw new Error('The project to add to was deleted, or it belongs to someone else. Pick another project.');
      const [{ n, pos } = { n: 0, pos: -1 }] = await tx.select({ n: sql<number>`count(*)::int`, pos: max(projectMedia.position) }).from(projectMedia).where(eq(projectMedia.projectId, projectId)) as { n: number; pos: number | null }[];
      const full = galleryFull(Math.max(0, MAX_GALLERY - n), galleryMedia(todo));
      if (full) throw new Error(full);
      let position = (pos ?? -1) + 1;
      for (const it of todo.filter((i) => !isLog(i))) {
        const ids: string[] = [];
        for (const c of copied.get(it.id)!) { const id = await recordMedia(tx, c, originOf(j, it)); ids.push(id); await tx.insert(projectMedia).values({ projectId, mediaId: id, position: position++ }); }
        const postId = it.role === 'post' ? await ownPost(tx, j, it, projectId, ids) : null;
        await markImported(tx, j.userId, it, { projectId, postId });
      }
      const logs = todo.filter(isLog);
      if (logs.length) await logEntry(tx, j, logs, projectId, copied, { next: position });
      await addSource(tx, j, g, projectId, list);
      await tx.update(projects).set({ updatedAt: new Date() }).where(eq(projects.id, projectId));
      await tx.update(importGroups).set({ projectId }).where(eq(importGroups.id, g.id));
    });
  } catch (e) {
    // 복사해 둔 파일은 기록이 없으니 지운다 (임시 파일은 다시 시도할 수 있게 남는다)
    for (const cs of copied.values()) for (const c of cs) await remove(c.key).catch(() => {});
    throw e;
  }
}

async function copyAll(ownerId: string, list: ImportMedia[]): Promise<Copied[]> {
  const out: Copied[] = []; for (const m of list) out.push(await copyToMine(ownerId, m)); return out;
}
/** 제작 기록 사진 복사: 글 하나에 사진은 20장까지라서 그만큼만 (항목마다 남은 자리만). 갤러리에도 넣는 게시물은 사진을 모두 */
async function copyForLog(ownerId: string, logs: Item[]): Promise<Map<string, Copied[]>> {
  const out = new Map<string, Copied[]>(); let room = 20;
  for (const it of logs) { const take = it.media.slice(0, room); room -= take.length; out.set(it.id, await copyAll(ownerId, intoGallery(it) ? it.media : take)); }
  return out;
}
/** role이 'post'인 항목 하나를 프로젝트의 게시물(인스타그램은 공개, 그 밖은 초안)로도 — 제목 없는 글 하나, 본문은 원래 글, 사진은 갤러리와 같은 사진 기록. 원래 올린 날짜가 글에 남는다.
 *  프로젝트 페이지에서는 제작 기록 타임라인에 한 줄로 보인다 (제작 기록으로 합친 게시물은 아래 logEntry 글 하나) */
/** 인스타그램에서 가져온 게시물은 만들자마자 공개로 올린다 (가져오기 검토 화면에서 먼저 알리고 권리 확인을 받는다). 프로젝트는 그대로 초안 — 공개한 글에서는 프로젝트가 공개될 때까지 카드가 보이지 않는다 */
/** 인스타그램 본문의 해시태그는 태그라서 글에 남기지 않는다 (묶을 때 태그로 이미 뽑았다). 항목의 원문 caption은 그대로 둔다 */
const bodyOf = (j: Pick<Job, 'source'>, text: string) => (j.source === 'instagram' ? stripHashtags(text) : text);
export const importedPostVisibility = (j: Pick<Job, 'source'>): 'draft' | 'public' => (j.source === 'instagram' ? 'public' : 'draft');
async function ownPost(tx: Tx, j: Job, it: Item, projectId: string, mediaIds: string[]): Promise<string> {
  return insertDraftPost(j.userId, { kind: 'progress', body: bodyOf(j, it.caption).slice(0, 10_000), projectId, origin: originOf(j, it), visibility: importedPostVisibility(j) }, mediaIds.slice(0, 20), tx);
}
/** 제작 기록 글 하나 (초안). 묶음 안에서 제작 기록으로 고른 게시물은 글 하나로 합친다 — 글은 이어 붙이고, 사진은 20장까지, 원래 날짜는 가장 늦은 게시물.
 *  "갤러리에도"를 켠 게시물의 사진은 같은 사진 기록으로 프로젝트 갤러리에도 들어간다 (파일을 두 번 저장하지 않는다) */
async function logEntry(tx: Tx, j: Job, its: Item[], projectId: string, copied: Map<string, Copied[]>, gal: { next: number }, isCover?: (it: Item, c: Copied) => boolean): Promise<string | null> {
  const ids: string[] = []; let coverId: string | null = null;
  for (const it of its) for (const c of copied.get(it.id) ?? []) {
    const inPost = ids.length < 20;
    if (!inPost && !intoGallery(it)) continue;
    const id = await recordMedia(tx, c, originOf(j, it));
    if (inPost) ids.push(id);
    if (intoGallery(it)) await tx.insert(projectMedia).values({ projectId, mediaId: id, position: gal.next++ });
    if (!coverId && isCover?.(it, c)) coverId = id;
  }
  const body = bodyOf(j, its.map((i) => i.caption).filter(Boolean).join('\n\n'));
  const postId = await insertDraftPost(j.userId, { kind: 'progress', body, projectId, origin: originOf(j, its.at(-1)!), visibility: importedPostVisibility(j) }, ids, tx);
  for (const it of its) await markImported(tx, j.userId, it, { projectId, postId });
  return coverId;
}
/** 원본 출처 (외부 플랫폼에서 온 것만, 다시 돌아도 하나). 검토에서 고친 주소가 있으면 그 주소로 — 내 파일에서 온 것도, 뺐으면 아무것도 */
async function addSource(tx: Tx, j: Job, g: Group, projectId: string, list: Item[]) {
  const first = earliest(list);
  const own = j.stats.sources?.[g.id];
  if (own !== undefined) {
    if (!own) return;
    const provider = classify(own).provider;
    const fromIg = j.source === 'instagram' && provider === 'instagram';
    await tx.insert(projectSources).values({ projectId, provider, url: own, label: fromIg && j.stats.account ? `@${j.stats.account}` : '', sharedAt: j.source === 'files' ? null : first.takenAt }).onConflictDoNothing();
    return;
  }
  if (j.source === 'files') return;
  const [has] = await tx.select({ id: projectSources.id }).from(projectSources).where(and(eq(projectSources.projectId, projectId), eq(projectSources.provider, PROVIDER[j.source])));
  if (has) return;
  await tx.insert(projectSources).values({ projectId, provider: PROVIDER[j.source], url: groupSource(j, g.id, list), label: j.stats.account ? `@${j.stats.account}` : '', sharedAt: first.takenAt });
}

/** 게시물 초안 하나 (여러 원본 글을 합칠 수 있다). 원래 날짜는 가장 늦게 올린 글 */
async function asPost(j: Job, g: Group, list: Item[]) {
  if (g.postId) return; // 다시 돌 때: 이미 만들었다
  const body = bodyOf(j, [g.description || list.map((i) => i.caption).filter(Boolean).join('\n\n')].join('')).slice(0, 10_000);
  const parts: [Item, Copied][] = [];
  for (const it of list) for (const m of it.media) { if (parts.length >= 20) break; parts.push([it, await copyToMine(j.userId, m)]); }
  await db.transaction(async (tx) => {
    const ids: string[] = []; for (const [it, c] of parts) ids.push(await recordMedia(tx, c, originOf(j, it)));
    const postId = await insertDraftPost(j.userId, { kind: 'general', body, projectId: null, origin: originOf(j, list.at(-1)!), visibility: importedPostVisibility(j) }, ids, tx);
    for (const it of list) await markImported(tx, j.userId, it, { postId });
    await tx.update(importGroups).set({ postId }).where(eq(importGroups.id, g.id));
  });
}

/** 보존 기간 (06-24): 끝난 작업의 임시 파일은 7일 뒤, 끝내지 않은 작업은 30일 뒤 취소하고 지운다 (워커 정리 작업) */
export const IMPORT_KEEP = { finishedDays: 7, unfinishedDays: 30 };
export async function sweepImports(): Promise<number> {
  const old = await db.execute(sql`select id, status from import_jobs where coalesce((stats->>'tempCleared')::boolean, false) = false and (
      (status in ('complete', 'partial', 'failed', 'cancelled') and coalesce(completed_at, updated_at) < now() - make_interval(days => ${IMPORT_KEEP.finishedDays}))
      or (status in ('created', 'ready') and updated_at < now() - make_interval(days => ${IMPORT_KEEP.unfinishedDays})))`) as unknown as { id: string; status: string }[];
  for (const j of old) {
    await cleanupImport(j.id);
    const unfinished = j.status === 'created' || j.status === 'ready';
    await setStats(j.id, { tempCleared: true }, unfinished ? { status: 'cancelled', error: `Not finished within ${IMPORT_KEEP.unfinishedDays} days, so it was cancelled and its temporary copies removed.` } : {});
  }
  return old.length + await sweepOrphans();
}

/** 작업 행이 없어진 임시 파일 — 예전에 탈퇴한 계정이 남긴 압축 같은 것. 작업 ID(UUID) 폴더만 본다 */
async function sweepOrphans(): Promise<number> {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  let n = 0;
  for (const base of ['imports', 'media/imports']) {
    const ids = (await children(base)).filter((d) => uuid.test(d));
    if (!ids.length) continue;
    const alive = new Set((await db.select({ id: importJobs.id }).from(importJobs).where(inArray(importJobs.id, ids))).map((r) => r.id));
    for (const id of ids) if (!alive.has(id)) { await remove(`${base}/${id}`); n++; }
  }
  return n;
}

/** 작업의 임시 파일(압축 · 꺼낸 사진)을 지운다. 만든 프로젝트 · 게시물은 그대로 */
export async function cleanupImport(jobId: string): Promise<void> {
  await remove(`imports/${jobId}`);
  await remove(`media/imports/${jobId}`);
}
