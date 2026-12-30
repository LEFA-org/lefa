// 공개 승인 (계약 §2.1 · §2.2) — 쓰는 쪽: 제출(스냅샷을 여기서 얼린다) · 취소 · 검토 · 철회 · 노출 중단 · 보류 해제 · 작품 삭제 · 계정 삭제.
// 얼린 것은 넓히지 않는다 — 바꾸거나 더하려면 다시 제출해 다시 승인받는다. 주인이 항목을 끄는 것(narrowPublication)만 바로 반영한다. 이력은 audit_log
import { randomUUID } from 'node:crypto';
import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { media, profiles, projects, publications, type ShowcaseSettings } from '@lefa/db';
import { CBT_CONFIG } from './cbt-config';
import { contentError } from './content-filter';
import { creatorSpaceOn } from './creator-space';
import { db } from './db';
import { rateLimited, SLOW_DOWN } from './limits';
import { profileLinksFrom } from './link-policy';
import { inUse } from './media-derive';
import { audit } from './moderation';
import { isUuidLike, snapshotMediaIds, type CreatorSnapshot, type Shot, type WorkSnapshot } from './publication';
import { PUBLICATION } from './publication-config';
import { showcaseOf } from './queries/project';
import { gated, phase } from './service-phase';
import { exists, put, readBuffer, remove } from './storage';
import { parseStory, STORY_FILE_PREFIX, visibleStory, type StoryBlockContent, type StoryData, type StoryType } from './story-config';
import { stripImageMetadata } from './strip-meta';
import { projectConsentable, studioWork } from './visibility';

export type PublicationError = { error: string; code: 'NOT_FOUND' | 'BAD_INPUT' | 'NOT_PUBLISHED' | 'PENDING_EXISTS' | 'RATE_LIMITED' };
export type PublicationResult<T extends object = object> = ({ ok: true } & T) | PublicationError;
export const NOT_FOUND: PublicationError = { error: 'That publication wasn’t found.', code: 'NOT_FOUND' };
const NO_WORK: PublicationError = { error: 'Project not found.', code: 'NOT_FOUND' };
const NOT_PUBLISHED: PublicationError = { error: 'Publish the project first.', code: 'NOT_PUBLISHED' };
const PENDING: PublicationError = { error: 'This is already waiting for review.', code: 'PENDING_EXISTS' };
const PHOTO_GONE: PublicationError = { error: 'That photo wasn’t found.', code: 'BAD_INPUT' };
const bad = (error: string): PublicationError => ({ error, code: 'BAD_INPUT' });

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Publication = typeof publications.$inferSelect;
/** 승인 때 만든 사본의 파일 이름 앞머리 */
export const PUBLICATION_FILE_PREFIX = 'pub-';

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});

// ── 고를 수 있는 것
export type Selection = { authorName: boolean; photos: string[]; video: string | null; story: boolean; viewer: boolean };
export type CreatorSelection = { bio: boolean; links: boolean; avatar: boolean };
export type Consent = { snsUse: boolean; coPost: boolean; viewerCopy: boolean };

const selectionOf = (v: unknown): Selection | null => {
  const s = obj(v); const photos = s.photos ?? [];
  if (!Array.isArray(photos) || !photos.every(isUuidLike) || (s.video != null && !isUuidLike(s.video))) return null;
  return { authorName: s.authorName === true, photos: [...new Set(photos.map((p: string) => p.toLowerCase()))], video: s.video ? String(s.video).toLowerCase() : null, story: s.story === true, viewer: s.viewer === true };
};
/** 동의는 참이라고 적은 것만 동의다 */
const consentOf = (v: unknown): Consent => { const c = obj(v); return { snsUse: c.snsUse === true, coPost: c.coPost === true, viewerCopy: c.viewerCopy === true }; };

type MediaRow = { id: string; key: string; mime: string; kind: string; width: number | null; height: number | null; bytes: number; credit: string | null; poster: string | null };
async function mediaRows(ownerId: string, ids: string[]): Promise<MediaRow[]> {
  if (!ids.length) return [];
  return [...await db.execute(sql`select id, storage_key as key, mime, kind, width, height, bytes, credit, poster_media_id as poster from media
    where owner_id = ${ownerId} and id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`) as unknown as MediaRow[]];
}

/** 게시한 스토리에서 승인에 담을 수 있는 블록. 일지 · 투어 · 관련 정보는 담지 않고, 블록의 칸도 아는 것만 옮긴다 (3D 칸은 담지 않는다) */
const STORY_ALLOWED: readonly StoryType[] = ['statement', 'scene', 'detail', 'technique', 'compare', 'video'];
const STORY_KEYS = ['title', 'text', 'beforeMediaId', 'afterMediaId', 'mediaId', 'beforeFocus', 'afterFocus', 'beforeText', 'afterText'] as const;
export function publicBlocks(published: unknown): StoryBlockContent[] {
  const parsed = parseStory(published);
  if (!parsed.ok) return [];
  const blocks = visibleStory(parsed.story).blocks.filter((b) => STORY_ALLOWED.includes(b.type)).map((b) => ({
    id: b.id, type: b.type, hidden: false,
    data: {
      ...Object.fromEntries(STORY_KEYS.filter((k) => b.data[k] !== undefined).map((k) => [k, b.data[k]])),
      ...(b.data.points ? { points: b.data.points.map(({ id, title, description, alt, mediaId, focus }) => ({ id, title, description, alt, mediaId, focus })) } : {}),
    } as StoryData,
  }));
  return visibleStory({ blocks }).blocks; // 담을 것이 남지 않은 블록은 뺀다
}

/** 이 작품에서 고를 수 있는 것. 사진 · 동영상은 공개본 갤러리(project_media_published)의 내 것만 */
export async function workOptions(userId: string, projectId: unknown) {
  if (!isUuidLike(projectId)) return null;
  const [p] = await db.execute(sql`select pr.id, pr.title, pr.description, pr.showcase, pr.permissions, pr.current_revision_id, pr.public_hold, pr.production_method, coalesce(pr.published_cover_media_id, pr.cover_media_id) as cover_id, ${projectConsentable()} as consentable,
      (select display_name from profiles where user_id = pr.owner_id) as author
    from projects pr where pr.id = ${projectId} and pr.owner_id = ${userId} and ${studioWork()}`) as unknown as { id: string; title: string; description: string; showcase: ShowcaseSettings | null; permissions: { viewModel: string }; current_revision_id: string | null; public_hold: boolean; production_method: string | null; cover_id: string | null; consentable: boolean; author: string }[];
  if (!p) return null;
  const gallery = await db.execute(sql`select m.id, m.storage_key as key, m.mime, m.kind, m.width, m.height, m.bytes, m.credit, m.poster_media_id as poster
    from project_media_published pmp join media m on m.id = pmp.media_id and m.owner_id = ${userId} where pmp.project_id = ${p.id} order by pmp.position`) as unknown as MediaRow[];
  const [story] = creatorSpaceOn() ? await db.execute(sql`select published from work_stories where work_id = ${p.id} and published is not null`) as unknown as { published: unknown }[] : [];
  const [revision] = p.current_revision_id && p.permissions.viewModel === 'everyone'
    ? await db.execute(sql`select id, camera from revisions where id = ${p.current_revision_id} and project_id = ${p.id} and status = 'ready' and package_key is not null and published_at is not null`) as unknown as { id: string; camera: unknown }[]
    : [];
  return { project: p, photos: [...gallery].filter((m) => m.mime.startsWith('image/')), videos: [...gallery].filter((m) => m.mime.startsWith('video/')), blocks: story ? publicBlocks(story.published) : [], revision: revision ?? null };
}
export type WorkOptions = NonNullable<Awaited<ReturnType<typeof workOptions>>>;

const shot = (m: MediaRow): Shot => ({ mediaId: m.id, width: m.width, height: m.height, credit: m.credit });

/** 고른 것으로 스냅샷을 만든다 (아직 원본 id 그대로). 고른 것이 없는 것 · 남의 것이면 거절한다 */
export async function workDraftSnapshot(userId: string, o: WorkOptions, sel: Selection, allowEmpty = false): Promise<{ ok: true; snapshot: WorkSnapshot; rows: MediaRow[] } | PublicationError> {
  if (sel.photos.length > CBT_CONFIG.publicPhotosMax) return bad('Choose fewer photos.');
  const images = sel.photos.map((id) => o.photos.find((m) => m.id === id));
  const video = sel.video ? o.videos.find((m) => m.id === sel.video) : null;
  if (images.some((m) => !m) || video === undefined) return PHOTO_GONE;
  if (sel.viewer && !o.revision) return bad('The 3D model isn’t ready to be shown.');
  if (sel.story && !o.blocks.length) return bad('There is no published story to show.');
  const blocks = sel.story ? o.blocks : [];
  const storyIds = [...new Set(snapshotMediaIds({ title: '', description: '', author: null, images: [], video: null, story: { blocks, posters: {} }, viewer: null }))];
  const storyRows = await mediaRows(userId, storyIds);
  if (storyRows.length !== storyIds.length) return PHOTO_GONE;
  const posterRows = await mediaRows(userId, [...new Set([video?.poster, ...storyRows.map((r) => r.poster)].filter((x): x is string => !!x))]);
  const posterOf = (m: MediaRow) => (m.poster && posterRows.some((r) => r.id === m.poster) ? m.poster : null);
  const snapshot: WorkSnapshot = {
    title: o.project.title, description: o.project.description, author: sel.authorName ? { name: o.project.author } : null,
    // 화면의 '디지털 · 실물 창작' 표시. 작가가 고른 제작 방식이 없으면 3D 버전이 있는 작품만 디지털로 본다 (사진만 있는 작품은 표시하지 않는다)
    ...(o.project.production_method || o.project.current_revision_id ? { method: (o.project.production_method ?? 'digital') as WorkSnapshot['method'] } : {}),
    images: images.map((m) => shot(m!)), video: video ? { ...shot(video), posterId: posterOf(video) } : null,
    story: blocks.length ? { blocks, posters: Object.fromEntries(storyRows.flatMap((r) => (posterOf(r) ? [[r.id, posterOf(r)!]] : []))) } : null,
    viewer: sel.viewer ? { revisionId: o.revision!.id, camera: o.revision!.camera ?? null, showcase: showcaseOf(o.project.showcase) } : null,
  };
  if (!allowEmpty && !snapshot.images.length && !snapshot.video && !snapshot.viewer && !snapshot.story) return bad('Choose at least one photo, video, story, or 3D model to show.');
  return { ok: true, snapshot, rows: [...new Map([...images.map((m) => m!), ...(video ? [video] : []), ...storyRows, ...posterRows].map((m) => [m.id, m])).values()] };
}

// ── 위치 · 기기 정보를 지운 사본
type Copy = { id: string; from: MediaRow; key: string; bytes: number };
/** 사진에 메타데이터가 남아 있으면 지운 사본을 만든다. 읽지 못하는 사진이 있으면 null. 안 바뀐 사진과 동영상(올릴 때 지웠다)은 그대로 쓴다 */
async function cleanCopies(userId: string, rows: MediaRow[]): Promise<Copy[] | null> {
  const copies: Copy[] = [];
  try {
    for (const r of rows.filter((x) => x.mime.startsWith('image/'))) {
      if ((await exists(r.key)) === null) { await discard(copies); return null; }
      const original = await readBuffer(r.key);
      const clean = stripImageMetadata(original, r.mime);
      if (!clean) { await discard(copies); return null; }
      if (clean.equals(original)) continue;
      const key = `media/${userId}/${PUBLICATION_FILE_PREFIX}${randomUUID()}.${r.key.split('.').pop()}`;
      await put(key, clean);
      copies.push({ id: randomUUID(), from: r, key, bytes: clean.length });
    }
  } catch (e) {
    await discard(copies);
    throw e;
  }
  return copies;
}
const discard = async (copies: Copy[]) => { for (const c of copies) await remove(c.key).catch(() => {}); };
/** 스냅샷의 원본 id를 사본 id로 */
function withCopies<T>(snapshot: T, copies: Copy[]): T {
  let json = JSON.stringify(snapshot);
  for (const c of copies) json = json.replaceAll(c.from.id, c.id);
  return JSON.parse(json) as T;
}

class Pending extends Error {}
/** 사본과 pending 줄을 한 tx에. 같은 대상에 pending이 이미 있으면 사본을 지우고 PENDING_EXISTS */
async function insert(userId: string, copies: Copy[], values: typeof publications.$inferInsert): Promise<PublicationResult<{ id: string }>> {
  try {
    const id = await db.transaction(async (tx) => {
      for (const c of copies) await tx.insert(media).values({ id: c.id, ownerId: userId, kind: c.from.kind as 'image', storageKey: c.key, mime: c.from.mime, width: c.from.width, height: c.from.height, bytes: c.bytes, credit: c.from.credit, sourceMediaId: c.from.id });
      const [row] = await tx.insert(publications).values(values).onConflictDoNothing().returning({ id: publications.id });
      if (!row) throw new Pending();
      await audit(userId, 'publication.submit', 'publication', row.id, { kind: values.targetKind, targetId: values.targetId }, tx);
      return row.id;
    });
    return { ok: true, id };
  } catch (e) {
    await discard(copies);
    if (e instanceof Pending) return PENDING;
    throw e;
  }
}
const hasPending = async (kind: 'work' | 'creator', targetId: string) =>
  !!(await db.select({ id: publications.id }).from(publications).where(and(eq(publications.targetKind, kind), eq(publications.targetId, targetId), eq(publications.status, 'pending'))))[0];
const tooMany = (userId: string) => rateLimited(`publication:${userId}`, ...PUBLICATION.submits);

export async function submitWork(userId: string, projectId: unknown, selection: unknown, consent: unknown): Promise<PublicationResult<{ id: string }>> {
  const o = await workOptions(userId, projectId);
  if (!o) return NO_WORK;
  if (!o.project.consentable) return NOT_PUBLISHED;
  const sel = selectionOf(selection); const agreed = consentOf(consent);
  if (!sel) return bad('Reload the page and try again.');
  if (sel.viewer && !agreed.viewerCopy) return bad('Confirm that visitors can copy the 3D model, or leave it out.');
  const draft = await workDraftSnapshot(userId, o, sel);
  if (!('ok' in draft)) return draft;
  const rude = contentError(draft.snapshot.title, draft.snapshot.description, draft.snapshot.author?.name ?? '');
  if (rude) return bad(rude);
  if (await hasPending('work', o.project.id)) return PENDING;
  if (await tooMany(userId)) return { error: SLOW_DOWN, code: 'RATE_LIMITED' };
  const copies = await cleanCopies(userId, draft.rows);
  if (!copies) return PHOTO_GONE;
  const snapshot = withCopies(draft.snapshot, copies);
  return insert(userId, copies, {
    targetKind: 'work', targetId: o.project.id, ownerId: userId, revisionId: snapshot.viewer?.revisionId ?? null,
    selection: sel, snapshot, mediaIds: snapshotMediaIds(snapshot), consent: { ...agreed, version: CBT_CONFIG.consentVersion, at: new Date().toISOString() },
  });
}

export async function submitCreator(userId: string, selection: unknown, consent: unknown): Promise<PublicationResult<{ id: string }>> {
  const [p] = await db.select().from(profiles).where(eq(profiles.userId, userId));
  if (!p) return NOT_FOUND;
  const s = obj(selection);
  const sel: CreatorSelection = { bio: s.bio === true, links: s.links === true, avatar: s.avatar === true };
  const rows = sel.avatar && p.avatarMediaId ? await mediaRows(userId, [p.avatarMediaId]) : [];
  const draft: CreatorSnapshot = { name: p.displayName, bio: sel.bio ? p.bio : '', links: sel.links ? profileLinksFrom(p.links, true) : [], avatarId: rows[0]?.id ?? null };
  const rude = contentError(draft.name, draft.bio, ...draft.links.map((l) => l.label));
  if (rude) return bad(rude);
  if (await hasPending('creator', userId)) return PENDING;
  if (await tooMany(userId)) return { error: SLOW_DOWN, code: 'RATE_LIMITED' };
  const copies = await cleanCopies(userId, rows);
  if (!copies) return PHOTO_GONE;
  const snapshot = withCopies(draft, copies);
  const { viewerCopy: _, ...agreed } = consentOf(consent);
  return insert(userId, copies, {
    targetKind: 'creator', targetId: userId, ownerId: userId, selection: sel, snapshot,
    mediaIds: snapshot.avatarId ? [snapshot.avatarId] : [], consent: { ...agreed, version: CBT_CONFIG.consentVersion, at: new Date().toISOString() },
  });
}

// ── 승인에서 벗어난 것
/** pending · approved를 벗어난 승인본의 사본 가운데 아무도 안 쓰는 것을 지운다 (승인용 사본 · 승인 때문에 남아 있던 스토리 게시 사본) */
export async function dropPublicationCopies(ownerId: string, ids: string[]): Promise<void> {
  if (!ids.length) return;
  const like = (prefix: string) => sql`m.storage_key like ${`media/${ownerId}/${prefix}%`}`;
  const gone = await db.execute(sql`delete from media m where m.owner_id = ${ownerId} and m.id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})
    and (${like(PUBLICATION_FILE_PREFIX)} or ${like(STORY_FILE_PREFIX)}) and not ${inUse(sql`m.id`)} returning m.storage_key`) as unknown as { storage_key: string }[];
  for (const g of gone) await remove(g.storage_key).catch(() => {});
}
const dropAll = async (rows: Pick<Publication, 'ownerId' | 'mediaIds'>[]) => { for (const r of rows) await dropPublicationCopies(r.ownerId, r.mediaIds); };

const target = (row: Pick<Publication, 'targetKind' | 'targetId'>) => and(eq(publications.targetKind, row.targetKind), eq(publications.targetId, row.targetId));

/** 이 대상에 SNS 활용 · 공동 게시에 동의한 승인본이 있었는가 — 있었으면 운영자가 밖에 올린 것을 따로 내려야 한다 */
const postedOutside = async (tx: Tx, row: Pick<Publication, 'targetKind' | 'targetId'>): Promise<boolean> =>
  !!(await tx.select({ id: publications.id }).from(publications).where(and(target(row), inArray(publications.status, ['approved', 'superseded']), sql`(${publications.consent}->>'snsUse' = 'true' or ${publications.consent}->>'coPost' = 'true')`)).limit(1))[0];

/** 승인본 하나를 내린다 (tx 안). 함께 검토 대기 중이던 것도 취소한다. 지울 사본의 주인 · id를 돌려준다 */
async function withdrawRows(tx: Tx, row: Publication, by: string, reason: string | null): Promise<Publication[]> {
  const now = new Date();
  const external = await postedOutside(tx, row);
  await tx.update(publications).set({ status: 'withdrawn', withdrawnAt: now, withdrawnBy: by, ...(reason ? { rejectReason: reason } : {}), ...(external ? { externalActionAt: now } : {}) }).where(eq(publications.id, row.id));
  const waiting = await tx.update(publications).set({ status: 'cancelled', withdrawnAt: now, withdrawnBy: by }).where(and(target(row), eq(publications.status, 'pending'))).returning();
  return [row, ...waiting];
}

/** CBT가 아니면 바로 공개 보류를 건다 — 내린 작품 · 전시관이 보통 화면으로 다시 보이지 않게 (§2.2) */
async function holdTarget(tx: Tx, row: Publication): Promise<void> {
  if (phase() === 'CBT') return;
  if (row.targetKind === 'work') await tx.update(projects).set({ publicHold: true }).where(and(eq(projects.id, row.targetId), eq(projects.ownerId, row.ownerId)));
  else await tx.update(profiles).set({ publicHold: true }).where(eq(profiles.userId, row.targetId));
}

/** 검토 대기를 취소한다 (주인) */
export async function cancelPublication(userId: string, id: unknown): Promise<PublicationResult> {
  if (!isUuidLike(id)) return NOT_FOUND;
  const rows = await db.update(publications).set({ status: 'cancelled', withdrawnAt: new Date(), withdrawnBy: userId })
    .where(and(eq(publications.id, id), eq(publications.ownerId, userId), eq(publications.status, 'pending'))).returning();
  if (!rows.length) return NOT_FOUND;
  await audit(userId, 'publication.cancel', 'publication', id);
  await dropAll(rows);
  return { ok: true };
}

async function take(actorId: string, id: unknown, mine: boolean, reason: string | null): Promise<PublicationResult> {
  if (!isUuidLike(id)) return NOT_FOUND;
  const gone = await db.transaction(async (tx) => {
    const [row] = await tx.select().from(publications).where(and(eq(publications.id, id), eq(publications.status, 'approved'), ...(mine ? [eq(publications.ownerId, actorId)] : []))).for('update');
    if (!row) return null;
    const rows = await withdrawRows(tx, row, actorId, reason);
    await holdTarget(tx, row);
    await audit(actorId, mine ? 'publication.withdraw' : 'publication.take_down', 'publication', id, reason ? { reason } : {}, tx);
    return rows;
  });
  if (!gone) return NOT_FOUND;
  await dropAll(gone);
  return { ok: true };
}
/** 공개 철회 (주인). 다음 요청부터 화면 · 파일에서 사라진다 */
export const withdrawPublication = (userId: string, id: unknown) => take(userId, id, true, null);

// ── 승인 뒤에 끄기 (FR-03): 검토 없이 바로 좁힌다. 작품 자체(제목 · 대표 이미지)는 항목이 아니다 (철회)
const OFF_CONSENT = ['snsUse', 'coPost'] as const;
const OFF_ITEMS: readonly string[] = ['author', 'media', 'story', 'viewer', ...OFF_CONSENT];

/** 항목을 뺀 뒤의 줄. 빼기만 하므로 무엇을 주어도 넓어지지 않는다. 전시관 줄에서는 SNS 동의만 뺀다 */
function narrowed(row: Publication, off: ReadonlySet<string>) {
  const consent = { ...obj(row.consent), ...(off.has('viewer') && row.targetKind === 'work' ? { viewerCopy: false } : {}), ...Object.fromEntries(OFF_CONSENT.filter((k) => off.has(k)).map((k) => [k, false])) };
  if (row.targetKind !== 'work') return { consent };
  const before = row.snapshot as unknown as WorkSnapshot;
  const sel = row.selection as unknown as Selection;
  const snapshot: WorkSnapshot = { ...before,
    ...(off.has('author') ? { author: null } : {}), ...(off.has('media') ? { images: before.images.slice(0, 1), video: null } : {}),
    ...(off.has('story') ? { story: null } : {}), ...(off.has('viewer') ? { viewer: null } : {}) };
  const selection: Selection = { ...sel,
    ...(off.has('author') ? { authorName: false } : {}), ...(off.has('media') ? { photos: sel.photos.slice(0, 1), video: null } : {}),
    ...(off.has('story') ? { story: false } : {}), ...(off.has('viewer') ? { viewer: false } : {}) };
  return { consent, selection, snapshot, mediaIds: snapshotMediaIds(snapshot), revisionId: snapshot.viewer?.revisionId ?? null };
}

/** 살아 있는 승인본과, 검토 대기 중인 수정본에서 같은 항목을 뺀다. id는 그 작품의 내 요청 아무거나 */
export async function narrowPublication(userId: string, id: unknown, items: unknown): Promise<PublicationResult> {
  if (!Array.isArray(items) || !items.length || !items.every((x) => OFF_ITEMS.includes(x))) return bad('Reload the page and try again.');
  if (!isUuidLike(id)) return NOT_FOUND;
  const off = new Set(items as string[]);
  const dropped = await db.transaction(async (tx) => {
    const [mine] = await tx.select().from(publications).where(and(eq(publications.id, id), eq(publications.ownerId, userId), eq(publications.targetKind, 'work')));
    if (!mine) return null;
    // SNS 동의는 함께 보낸 전시관 요청에서도 거둔다
    const consentOff = OFF_CONSENT.some((k) => off.has(k));
    const rows = await tx.select().from(publications).where(and(eq(publications.ownerId, userId), inArray(publications.status, ['pending', 'approved']),
      consentOff ? sql`(${publications.targetKind} = 'creator' or ${publications.targetId} = ${mine.targetId})` : target(mine))).for('update');
    const approved = rows.find((r) => r.targetKind === 'work' && r.targetId === mine.targetId && r.status === 'approved');
    if (!approved) return null;
    const gone: string[] = [];
    for (const row of rows) {
      const next = narrowed(row, off);
      // 밖에 올렸을 수 있는 동의를 거두면 운영자 목록에 올린다
      const external = row.status === 'approved' && OFF_CONSENT.some((k) => off.has(k) && obj(row.consent)[k] === true);
      await tx.update(publications).set({ ...next, ...(external ? { externalActionAt: new Date(), externalDoneAt: null } : {}) }).where(eq(publications.id, row.id));
      if (next.mediaIds) gone.push(...row.mediaIds.filter((m) => !next.mediaIds.includes(m)));
    }
    // 열린 단계에서는 보통 화면이 작품 전체를 보이므로, 보이는 것을 껐으면 승인 범위로 묶는다 (철회와 같다, §2.2)
    if (items.some((k) => !(OFF_CONSENT as readonly unknown[]).includes(k))) await holdTarget(tx, approved);
    await audit(userId, 'publication.narrow', 'publication', approved.id, { targetId: approved.targetId, items: [...off].join(',') }, tx);
    return gone;
  });
  if (!dropped) return NOT_FOUND;
  await dropPublicationCopies(userId, [...new Set(dropped)]);
  return { ok: true };
}

// ── 검토 (staff — 부르는 쪽이 확인한다)
const reasonOf = (v: unknown) => (typeof v === 'string' && v.trim() && v.length <= PUBLICATION.reason ? v.trim() : null);
const NO_REASON = bad('Write a reason.');

export async function takeDownPublication(staffId: string, id: unknown, reason: unknown): Promise<PublicationResult> {
  const why = reasonOf(reason);
  return why ? take(staffId, id, false, why) : NO_REASON;
}

export async function approvePublication(staffId: string, id: unknown): Promise<PublicationResult> {
  if (!isUuidLike(id)) return NOT_FOUND;
  const old = await db.transaction(async (tx) => {
    const [row] = await tx.select().from(publications).where(and(eq(publications.id, id), eq(publications.status, 'pending'))).for('update');
    if (!row) return null;
    const before = await tx.update(publications).set({ status: 'superseded' }).where(and(target(row), eq(publications.status, 'approved'))).returning();
    await tx.update(publications).set({ status: 'approved', reviewedBy: staffId, reviewedAt: new Date() }).where(eq(publications.id, id));
    await audit(staffId, 'publication.approve', 'publication', id, { kind: row.targetKind, targetId: row.targetId }, tx);
    return before;
  });
  if (!old) return NOT_FOUND;
  await dropAll(old);
  return { ok: true };
}

export async function rejectPublication(staffId: string, id: unknown, reason: unknown): Promise<PublicationResult> {
  const why = reasonOf(reason);
  if (!why) return NO_REASON;
  if (!isUuidLike(id)) return NOT_FOUND;
  const rows = await db.update(publications).set({ status: 'rejected', rejectReason: why, reviewedBy: staffId, reviewedAt: new Date() })
    .where(and(eq(publications.id, id), eq(publications.status, 'pending'))).returning();
  if (!rows.length) return NOT_FOUND;
  await audit(staffId, 'publication.reject', 'publication', id, { reason: why });
  await dropAll(rows);
  return { ok: true };
}

/** 밖에 올린 것(SNS)을 내렸다고 표시한다 */
export async function externalDone(staffId: string, id: unknown): Promise<PublicationResult> {
  if (!isUuidLike(id)) return NOT_FOUND;
  const rows = await db.update(publications).set({ externalDoneAt: new Date() }).where(and(eq(publications.id, id), sql`${publications.externalActionAt} is not null and ${publications.externalDoneAt} is null`)).returning({ id: publications.id });
  if (!rows.length) return NOT_FOUND;
  await audit(staffId, 'publication.external_done', 'publication', id);
  return { ok: true };
}

// ── 공개 보류 해제 (주인만, 게이트가 없는 단계에서만)
const NOT_YET: PublicationError = bad('You can make this public after the open beta starts.');
const TAKEN_DOWN: PublicationError = bad('An operator took this down, so it can’t be made public again.');
/** 운영자 노출 중단 기록이 있는가 (사유가 남는 철회는 운영자의 것뿐이다) */
const takenDown = async (kind: 'work' | 'creator', targetId: string): Promise<boolean> =>
  !!(await db.select({ id: publications.id }).from(publications).where(and(eq(publications.targetKind, kind), eq(publications.targetId, targetId), eq(publications.status, 'withdrawn'), isNotNull(publications.rejectReason))).limit(1))[0];

export async function releaseHold(userId: string, projectId: unknown): Promise<PublicationResult> {
  if (gated()) return NOT_YET;
  if (!isUuidLike(projectId)) return NO_WORK;
  const [p] = await db.select({ held: projects.publicHold }).from(projects).where(and(eq(projects.id, projectId), eq(projects.ownerId, userId)));
  if (!p) return NO_WORK;
  if (p.held) {
    if (await takenDown('work', projectId)) return TAKEN_DOWN;
    await db.update(projects).set({ publicHold: false }).where(eq(projects.id, projectId));
    await audit(userId, 'publication.release_hold', 'project', projectId);
  }
  return { ok: true };
}

export async function releaseProfileHold(userId: string): Promise<PublicationResult> {
  if (gated()) return NOT_YET;
  if (await takenDown('creator', userId)) return TAKEN_DOWN;
  const rows = await db.update(profiles).set({ publicHold: false }).where(and(eq(profiles.userId, userId), eq(profiles.publicHold, true))).returning({ id: profiles.userId });
  if (rows.length) await audit(userId, 'publication.release_profile_hold', 'user', userId);
  return { ok: true };
}

// ── 대상이 없어질 때
/** 작품을 지우기 전에: 그 작품의 승인본 · 검토 대기를 내린다 (줄은 이력으로 남는다) */
export async function retireWork(userId: string, projectId: string): Promise<void> {
  const gone = await db.transaction(async (tx) => {
    const rows = await tx.select().from(publications).where(and(eq(publications.targetKind, 'work'), eq(publications.targetId, projectId), eq(publications.ownerId, userId), inArray(publications.status, ['pending', 'approved']))).for('update');
    const approved = rows.find((r) => r.status === 'approved');
    if (approved) return withdrawRows(tx, approved, userId, null);
    if (!rows.length) return rows;
    await tx.update(publications).set({ status: 'cancelled', withdrawnAt: new Date(), withdrawnBy: userId }).where(inArray(publications.id, rows.map((r) => r.id)));
    return rows;
  });
  await dropAll(gone);
}

/** 계정 삭제 (tx 안): 승인 기록을 지운다. 사본은 media와 함께 지워진다. 밖에 올린 것이 있을 수 있는 승인본은 id만 감사 로그에 남긴다 */
export async function forgetPublications(tx: Tx, userId: string): Promise<void> {
  const rows = await tx.select({ id: publications.id }).from(publications).where(and(eq(publications.ownerId, userId), sql`(${publications.externalActionAt} is not null and ${publications.externalDoneAt} is null
    or ${publications.status} = 'approved' and (${publications.consent}->>'snsUse' = 'true' or ${publications.consent}->>'coPost' = 'true'))`));
  for (const r of rows) await audit(null, 'publication.external_action', 'publication', r.id, { reason: 'account_deleted' }, tx);
  await tx.delete(publications).where(eq(publications.ownerId, userId));
}
