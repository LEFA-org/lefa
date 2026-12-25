// Studio › Import — 가져오기 단계마다의 액션. 프로젝트 · 게시물은 초안으로만 만든다 (공개는 Studio에서 직접)
import { randomUUID } from 'node:crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { DEFAULT_PERMISSIONS, importGroups, importItems, importJobs, projectMedia, projects } from '@lefa/db';
import { enqueue } from '@lefa/pipeline/enqueue';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { LIMITS, rateLimited, SLOW_DOWN } from '@api/lib/limits';
import { suggestGroups } from '@api/lib/import/group';
import { cleanupImport, importedBefore, stashMedia } from '@api/lib/import/run';
import { MAX_GALLERY } from '@api/lib/project-media';
import { checkLinkUrl } from '@api/lib/link-policy';
import { checkLink, linkLabel, normalizeUrl } from '@api/lib/links';
import { aiProvider } from '@api/lib/ai/provider';
import { AI_RULES } from '@api/lib/ai/suggest';
import { saveLink } from '@api/lib/project-links';
import { uniqueSlug } from '@api/lib/projects';
import { revalidatePath } from '@api/request';
import { contentError } from '@api/lib/content-filter';

export type ImportResult = { ok?: boolean; error?: string; message?: string; id?: string; added?: number; skipped?: string[]; group?: string; field?: 'source' } | undefined;
type Source = 'instagram' | 'files';

async function own(jobId: string) {
  const v = await getViewer();
  if (!v) return null;
  const [j] = await db.select().from(importJobs).where(and(eq(importJobs.id, jobId), eq(importJobs.userId, v.id)));
  return j ? { v, j } : null;
}

/** 새 가져오기 — 파일을 처음 올릴 때 만든다 */
export async function createImport(source: Source, title: string, targetProjectId?: string | null): Promise<ImportResult> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.' };
  if (!['instagram', 'files'].includes(source)) return { error: 'This source isn’t supported. Choose Instagram or Photos.' };
  if (await rateLimited(`import:${v.id}`, ...LIMITS.importsPerUser)) return { error: SLOW_DOWN };
  const rude = contentError(title);
  if (rude) return { error: rude };
  let target: string | null = null;
  if (targetProjectId) {
    const [p] = await db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, targetProjectId), eq(projects.ownerId, v.id)));
    target = p?.id ?? null;
  }
  const [j] = await db.insert(importJobs).values({ userId: v.id, source, title: title.slice(0, 120) || (source === 'instagram' ? 'Instagram archive' : 'Local files'), targetProjectId: target }).returning({ id: importJobs.id });
  return { ok: true, id: j!.id };
}

/** 사진 · 동영상을 바로 항목으로 (Local files). 압축은 /api/import/:id/archive로 따로 올린다 */
export async function addImportFiles(jobId: string, form: FormData): Promise<ImportResult> {
  const o = await own(jobId);
  if (!o) return { error: 'This import was deleted, or it isn’t yours. Start a new import.' };
  if (!['created', 'ready'].includes(o.j.status)) return { error: 'This import is still running, so it can’t be changed right now. Wait until it finishes, or cancel it first.' };
  const files = form.getAll('files').filter((f): f is File => f instanceof File);
  const paths = form.getAll('paths').map(String);
  const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(importItems).where(eq(importItems.jobId, jobId));
  let position = n; const skipped: string[] = [];
  for (const [i, f] of files.entries()) {
    if (f.size > 100 * 1024 * 1024) { skipped.push(`${f.name} is larger than 100 MB.`); continue; }
    const bytes = Buffer.from(await f.arrayBuffer());
    const m = await stashMedia(jobId, bytes);
    if (!m) { skipped.push(`${f.name} isn’t a JPEG, PNG, WebP, GIF, MP4 or WebM file.`); continue; }
    const externalId = `file:${(await import('node:crypto')).createHash('sha256').update(bytes).digest('hex')}`;
    const dup = (await importedBefore(o.v.id, [externalId])).has(externalId);
    const rel = paths[i] ?? '';
    const folder = rel.includes('/') ? rel.split('/').slice(0, -1).pop() ?? null : null;
    await db.insert(importItems).values({ jobId, externalId, caption: f.name.split('/').pop()!.replace(/\.[^.]+$/, ''), takenAt: f.lastModified ? new Date(f.lastModified) : null, media: [m], folder, position: position++, selected: !dup });
  }
  await db.update(importJobs).set({ status: 'ready', updatedAt: new Date(), stats: { ...o.j.stats, found: position } }).where(eq(importJobs.id, jobId));
  return { ok: true, added: files.length - skipped.length, skipped };
}

/** 올린 압축을 꺼낸다 (워커). 압축이 없으면 바로 고르기로 */
export async function startFetch(jobId: string): Promise<ImportResult> {
  const o = await own(jobId);
  if (!o) return { error: 'This import was deleted, or it isn’t yours. Start a new import.' };
  if (o.j.stats.archives?.length) {
    await db.update(importJobs).set({ status: 'fetching', error: null, stats: { ...o.j.stats, progress: 0, stage: 'Waiting to start' }, updatedAt: new Date() }).where(eq(importJobs.id, jobId));
    await enqueue(db, 'import_fetch', { jobId });
  } else await db.update(importJobs).set({ status: 'ready', updatedAt: new Date() }).where(eq(importJobs.id, jobId));
  revalidatePath('/studio/import');
  return { ok: true, id: jobId };
}

/** 고르기 (IMP-06) */
export async function saveSelection(jobId: string, selectedIds: string[]): Promise<ImportResult> {
  const o = await own(jobId);
  if (!o) return { error: 'This import was deleted, or it isn’t yours. Start a new import.' };
  if (!selectedIds.length) return { error: 'Select at least one post.' };
  await db.update(importItems).set({ selected: false }).where(eq(importItems.jobId, jobId));
  await db.update(importItems).set({ selected: true }).where(and(eq(importItems.jobId, jobId), eq(importItems.status, 'ok'), inArray(importItems.id, selectedIds)));
  // 처음 넘어갈 때(묶음이 없을 때)는 자동으로 묶어 둔다 — 사용자가 고친다
  const groups = await db.select({ id: importGroups.id }).from(importGroups).where(eq(importGroups.jobId, jobId));
  if (!groups.length) await autoGroupInner(jobId, o.j.targetProjectId, o.j.source);
  else await db.update(importItems).set({ groupId: null }).where(and(eq(importItems.jobId, jobId), eq(importItems.selected, false)));
  await db.update(importJobs).set({ step: 'organize', updatedAt: new Date() }).where(eq(importJobs.id, jobId));
  return { ok: true };
}

async function autoGroupInner(jobId: string, targetProjectId: string | null, source: string) {
  // 묶음 제안의 'cover'는 표지가 아니라 묶음의 coverKey로, 나머지 사진은 게시물로 (게시물 초안도 된다). 폴더째 올린 사진은 글이 없어서 게시물 대신 갤러리 사진으로만 둔다
  const plain = source === 'files' ? 'gallery' as const : 'post' as const;
  const items = await db.select().from(importItems).where(and(eq(importItems.jobId, jobId), eq(importItems.selected, true), eq(importItems.status, 'ok')));
  await db.delete(importGroups).where(and(eq(importGroups.jobId, jobId), eq(importGroups.status, 'pending')));
  await db.update(importItems).set({ groupId: null, role: 'gallery' }).where(eq(importItems.jobId, jobId));
  // 프로젝트에 더하려고 시작했으면 전부 그 프로젝트로 한 묶음
  const sug = targetProjectId
    ? [{ title: 'Add to work', category: '', tags: [] as string[], items: items.map((i) => ({ id: i.id, role: plain })) }]
    : suggestGroups(items.map((i) => ({ id: i.id, caption: i.caption, takenAt: i.takenAt, folder: i.folder, photos: i.media.length })));
  for (const [position, s] of sug.entries()) {
    const id = randomUUID();
    const cover = items.find((i) => i.id === s.items.find((x) => x.role === 'cover')?.id);
    await db.insert(importGroups).values({ id, jobId, title: s.title, category: s.category, tags: s.tags, position, suggested: !targetProjectId && s.items.length > 1,
      mode: targetProjectId ? 'existing' : 'project', targetProjectId, coverKey: cover?.media[0]?.key ?? null });
    for (const it of s.items) await db.update(importItems).set({ groupId: id, role: it.role === 'build_log' ? it.role : plain }).where(eq(importItems.id, it.id));
  }
}

/** 자동 묶기를 다시 (지금 묶음을 버린다) */
export async function autoGroup(jobId: string): Promise<ImportResult> {
  const o = await own(jobId);
  if (!o) return { error: 'This import was deleted, or it isn’t yours. Start a new import.' };
  await autoGroupInner(jobId, null, o.j.source);
  revalidatePath(`/studio/import/${jobId}`);
  return { ok: true };
}

export type GroupInput = { id: string; title: string; mode: 'project' | 'post' | 'existing'; targetProjectId: string | null; coverKey: string | null; items: { id: string; alsoGallery?: boolean; alsoBuildLog?: boolean; role: 'cover' | 'gallery' | 'build_log' | 'post' }[] };

/** 묶기 저장 (IMP-07). 화면이 들고 있던 묶음 전체를 그대로 받는다. 빠진 항목은 묶음 없음, excluded는 가져오지 않음 */
export async function saveOrganization(jobId: string, groups: GroupInput[], excluded: string[]): Promise<ImportResult> {
  const o = await own(jobId);
  if (!o) return { error: 'This import was deleted, or it isn’t yours. Start a new import.' };
  const valid = groups.filter((g) => g.items.length);
  if (!valid.length) return { error: 'Make at least one group.' };
  // 묶음 이름: 이미 저장된 이름은 그대로 두고, 새로 짓거나 고친 이름만 본다
  const saved = new Map((await db.select({ id: importGroups.id, title: importGroups.title }).from(importGroups).where(eq(importGroups.jobId, jobId))).map((g) => [g.id, g.title]));
  const rude = contentError(...valid.map((g) => (saved.get(g.id) === g.title.trim().slice(0, 120) ? null : g.title)));
  if (rude) return { error: rude };
  const mine = new Set((await db.select({ id: importItems.id }).from(importItems).where(eq(importItems.jobId, jobId))).map((r) => r.id));
  const owned = valid.filter((g) => g.mode === 'existing' && g.targetProjectId);
  if (owned.length) {
    const ok = new Set((await db.select({ id: projects.id }).from(projects).where(and(eq(projects.ownerId, o.v.id), inArray(projects.id, owned.map((g) => g.targetProjectId!))))).map((r) => r.id));
    if (owned.some((g) => !ok.has(g.targetProjectId!))) return { error: 'Pick one of your projects to add to.' };
  }
  const prev = new Map((await db.select().from(importGroups).where(eq(importGroups.jobId, jobId))).map((g) => [g.id, g]));
  await db.delete(importGroups).where(and(eq(importGroups.jobId, jobId), eq(importGroups.status, 'pending')));
  await db.update(importItems).set({ groupId: null }).where(eq(importItems.jobId, jobId));
  if (excluded.length) await db.update(importItems).set({ selected: false }).where(and(eq(importItems.jobId, jobId), inArray(importItems.id, excluded)));
  for (const [position, g] of valid.entries()) {
    const p = prev.get(g.id);
    if (p && p.status !== 'pending') continue; // 이미 만든 묶음은 그대로
    await db.insert(importGroups).values({ id: /^[0-9a-f-]{36}$/.test(g.id) ? g.id : randomUUID(), jobId, title: g.title.trim().slice(0, 120) || 'Untitled creation', position, mode: g.mode,
      targetProjectId: g.mode === 'existing' ? g.targetProjectId : null, coverKey: g.coverKey, suggested: p?.suggested ?? false,
      description: p?.description ?? '', category: p?.category ?? '', tags: p?.tags ?? [] }).onConflictDoNothing();
    for (const it of g.items) if (mine.has(it.id)) await db.update(importItems).set({ groupId: g.id, role: it.role, alsoGallery: it.alsoGallery !== false, alsoBuildLog: it.role !== 'build_log' && it.alsoBuildLog === true, selected: true }).where(eq(importItems.id, it.id));
  }
  await db.update(importJobs).set({ step: 'review', updatedAt: new Date() }).where(eq(importJobs.id, jobId));
  return { ok: true };
}

/** source: 원본 출처 링크 (새 작품 묶음만). 빈 칸이면 뺀다, 없으면(undefined) 기본값 그대로 */
export type ReviewInput = { id: string; title: string; description: string; category: string; tags: string[]; source?: string | null };

/** 검토 (IMP-08) → 초안 만들기 시작 (IMP-09). 권한 확인이 있어야 한다 */
export async function createDrafts(jobId: string, review: ReviewInput[], rightsConfirmed: boolean): Promise<ImportResult> {
  const o = await own(jobId);
  if (!o) return { error: 'This import was deleted, or it isn’t yours. Start a new import.' };
  if (!rightsConfirmed) return { error: 'Confirm that you own or have permission to post this content.' };
  if (o.j.status === 'processing') return { ok: true };
  // 원본 출처 (IMP-06): 새 작품 묶음만. https · 공개 주소만 받고, 하나라도 틀리면 아무것도 만들지 않는다
  const projectGroups = new Set((await db.select({ id: importGroups.id }).from(importGroups).where(and(eq(importGroups.jobId, jobId), eq(importGroups.status, 'pending'), eq(importGroups.mode, 'project')))).map((g) => g.id));
  const sources = { ...o.j.stats.sources };
  for (const r of review) {
    if (r.source === undefined || !projectGroups.has(r.id)) continue;
    const raw = String(r.source ?? '').trim();
    if (!raw) { sources[r.id] = null; continue; }
    const c = checkLinkUrl(raw);
    const url = c.ok ? normalizeUrl(c.url) : null;
    if (!url) return { error: c.ok ? 'That doesn’t look like a web link.' : c.error, group: r.id, field: 'source' };
    sources[r.id] = url;
  }
  const room = await roomProblem(jobId, o.v.id);
  if (room) return { error: room };
  // 검토 화면의 제목 · 설명 · 분류 · 태그 (가져온 글은 사용자가 이 화면에서 확인하고 고친다)
  const rude = contentError(...review.flatMap((r) => [r.title, r.description, r.category, ...(Array.isArray(r.tags) ? r.tags : [])]));
  if (rude) return { error: rude };
  for (const r of review) {
    await db.update(importGroups).set({ title: r.title.trim().slice(0, 120) || 'Untitled creation', description: r.description.slice(0, 10_000), category: r.category.slice(0, 40),
      tags: [...new Set(r.tags.map((t) => t.toLowerCase().replace(/[^a-z0-9-]/g, '')).filter(Boolean))].slice(0, 12) })
      .where(and(eq(importGroups.id, r.id), eq(importGroups.jobId, jobId), eq(importGroups.status, 'pending')));
  }
  await db.update(importJobs).set({ status: 'processing', stats: { ...o.j.stats, sources, progress: 0, stage: 'Waiting to start' }, updatedAt: new Date() }).where(eq(importJobs.id, jobId));
  await enqueue(db, 'import_process', { jobId });
  return { ok: true };
}

/** 갤러리 한도 (06-05 · 06-17): 새 프로젝트는 100장까지, 기존 프로젝트는 남은 자리만큼. 만들기 전에 알려 준다 */
async function roomProblem(jobId: string, userId: string): Promise<string | null> {
  const groups = await db.select().from(importGroups).where(and(eq(importGroups.jobId, jobId), eq(importGroups.status, 'pending')));
  const items = await db.select({ groupId: importItems.groupId, role: importItems.role, alsoGallery: importItems.alsoGallery, media: importItems.media }).from(importItems)
    .where(and(eq(importItems.jobId, jobId), eq(importItems.selected, true), eq(importItems.status, 'ok')));
  for (const g of groups) {
    if (g.mode === 'post') continue;
    const n = items.filter((i) => i.groupId === g.id && (i.role !== 'build_log' || i.alsoGallery)).reduce((a, i) => a + i.media.length, 0);
    if (g.mode === 'project') { if (n > MAX_GALLERY) return `“${g.title}” has ${n} photos — a project holds up to ${MAX_GALLERY}. Split it in Organize.`; continue; }
    if (!g.targetProjectId) return 'Pick one of your projects to add to.';
    const [p] = await db.select({ title: projects.title, n: sql<number>`(select count(*)::int from ${projectMedia} where ${projectMedia.projectId} = ${projects.id})` }).from(projects)
      .where(and(eq(projects.id, g.targetProjectId), eq(projects.ownerId, userId)));
    if (!p) return 'Pick one of your projects to add to.';
    const room = Math.max(0, MAX_GALLERY - p.n);
    if (n > room) return `“${p.title}” has room for ${room} more photo${room === 1 ? '' : 's'}, and this adds ${n}. Move some to another group or leave them out in Organize.`;
  }
  return null;
}

/** AI 제안 (06-13 · 14 · 15): 사용자가 동의하고 누를 때만. 고르기는 지금 고른 글(ids)만, 묶기는 저장된 고른 글만 보낸다 */
export async function startAi(jobId: string, step: 'classify' | 'organize', ids: string[] = []): Promise<ImportResult> {
  const o = await own(jobId);
  if (!o) return { error: 'This import was deleted, or it isn’t yours. Start a new import.' };
  if (!aiProvider()) return { error: 'AI suggestions aren’t available here — they’re not turned on for this server. Group and label the posts by hand.' };
  if (o.j.status !== 'ready') return { error: 'This import is still running, so it can’t be changed right now. Wait until it finishes, or cancel it first.' };
  if (!['classify', 'organize'].includes(step)) return { error: 'Unknown step.' };
  if (step === 'organize' && o.j.targetProjectId) return { error: 'Everything here goes into one project already.' };
  if (o.j.stats.ai?.status === 'running') return { ok: true };
  if (await rateLimited(`ai:${o.v.id}`, ...LIMITS.aiRunsPerUser)) return { error: 'You’ve used AI suggestions a lot today. Keep going by hand, or try again tomorrow.' };
  const pick = step === 'classify' ? ids.slice(0, AI_RULES.maxPosts) : [];
  if (step === 'classify' && !pick.length) return { error: 'Select some posts first.' };
  await db.update(importJobs).set({ stats: sql`${importJobs.stats} || ${JSON.stringify({ ai: { step, status: 'running', at: new Date().toISOString() } })}::jsonb`, updatedAt: new Date() }).where(eq(importJobs.id, jobId));
  await enqueue(db, 'import_ai', { jobId, step, ids: pick });
  return { ok: true };
}

/** 실패한 묶음만 다시 */
export async function retryImport(jobId: string): Promise<ImportResult> {
  const o = await own(jobId);
  if (!o) return { error: 'This import was deleted, or it isn’t yours. Start a new import.' };
  if (o.j.status === 'failed' && !(await db.select({ id: importGroups.id }).from(importGroups).where(eq(importGroups.jobId, jobId))).length) return startFetch(jobId); // 수집에서 실패
  await db.update(importGroups).set({ status: 'pending', error: null }).where(and(eq(importGroups.jobId, jobId), eq(importGroups.status, 'failed')));
  await db.update(importJobs).set({ status: 'processing', error: null, updatedAt: new Date() }).where(eq(importJobs.id, jobId));
  await enqueue(db, 'import_process', { jobId });
  revalidatePath('/studio/import');
  return { ok: true, id: jobId };
}

export async function cancelImport(jobId: string): Promise<ImportResult> {
  const o = await own(jobId);
  if (!o) return { error: 'This import was deleted, or it isn’t yours. Start a new import.' };
  if (['complete', 'partial'].includes(o.j.status)) return { error: 'This import already finished.' };
  await db.update(importJobs).set({ status: 'cancelled', updatedAt: new Date() }).where(eq(importJobs.id, jobId));
  await cleanupImport(jobId);
  revalidatePath('/studio/import');
  return { ok: true, message: 'Import cancelled' };
}

/** 이력에서 지우기 — 임시 파일과 작업 기록만. 만든 프로젝트 · 게시물은 남는다 */
export async function deleteImport(jobId: string): Promise<ImportResult> {
  const o = await own(jobId);
  if (!o) return { error: 'This import was deleted, or it isn’t yours. Start a new import.' };
  if (['fetching', 'processing'].includes(o.j.status)) return { error: 'Wait until it finishes, or cancel it first.' };
  await cleanupImport(jobId);
  await db.delete(importJobs).where(eq(importJobs.id, jobId));
  revalidatePath('/studio/import');
  return { ok: true };
}

/** 임시 데이터만 지우기 (작업 기록은 남긴다) */
export async function clearImportFiles(jobId: string): Promise<ImportResult> {
  const o = await own(jobId);
  if (!o) return { error: 'This import was deleted, or it isn’t yours. Start a new import.' };
  if (!['complete', 'partial', 'failed', 'cancelled'].includes(o.j.status)) return { error: 'Finish or cancel the import first.' };
  await cleanupImport(jobId);
  await db.update(importItems).set({ media: [] }).where(and(eq(importItems.jobId, jobId)));
  revalidatePath(`/studio/import/history/${jobId}`);
  return { ok: true };
}

// ── 링크 하나 (06-22, Figma IMP-15): 글 · 영상 주소를 새 초안이나 내 작품의 출처로. 사진 · 영상은 복제하지 않는다
export type LinkPreview = { url: string; site: string; title: string; video: boolean };

export async function previewLink(raw: string): Promise<{ error?: string; link?: LinkPreview }> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.' };
  if (await rateLimited(`link:${v.id}`, ...LIMITS.linkChecksPerUser)) return { error: SLOW_DOWN };
  const c = await checkLink(raw);
  if (!c.ok) return { error: c.error };
  return { link: { url: c.info.url, site: c.info.site, title: c.title, video: !!c.info.embed } };
}

/** projectId가 있으면 그 작품에, 없으면 새 초안(제목은 링크 제목)에 붙인다 */
export async function importLink(raw: string, projectId: string | null, title?: string): Promise<ImportResult> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.' };
  if (await rateLimited(`link:${v.id}`, ...LIMITS.linkChecksPerUser)) return { error: SLOW_DOWN };
  if (projectId) {
    const [p] = await db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, projectId), eq(projects.ownerId, v.id), sql`${projects.status} <> 'archived'`));
    if (!p) return { error: 'Pick one of your projects to add to.' };
  }
  const c = await checkLink(raw);
  if (!c.ok) return { error: c.error };
  const r = await db.transaction(async (tx) => {
    let id = projectId;
    if (!id) {
      const name = (title?.trim() || c.title || linkLabel(c.info.url, '')).slice(0, 120);
      const rude = title?.trim() ? contentError(name) : null; // 직접 쓴 제목만 (링크 제목은 공개할 때 본다)
      if (rude) throw new Error(rude);
      const [p] = await tx.insert(projects).values({ ownerId: v.id, slug: await uniqueSlug(v.id, name), title: name, kind: 'showcase', status: 'draft', permissions: DEFAULT_PERMISSIONS }).returning({ id: projects.id });
      id = p!.id;
    }
    const s = await saveLink(id, c, tx);
    if ('error' in s) throw new Error(s.error); // 새 초안도 같이 없던 일로
    return { id };
  }).catch((e: Error) => ({ error: e.message }));
  if ('error' in r) return { error: r.error };
  revalidatePath('/studio/projects');
  return { ok: true, id: r.id };
}
