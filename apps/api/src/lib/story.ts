// 스토리 쇼케이스 (CREATOR_SPACE_ENABLED). 규칙
//  - 주인만 고친다. 남의 작품은 없는 것과 같다. 저장은 version이 같을 때만 (다른 탭이 덮어쓰지 않게)
//  - 게시해야 방문자에게 보인다. 게시본은 그때의 내용 — 숨긴 · 빈 블록은 담지 않고, 사진에 위치 정보가 남아 있으면 지운 사본을 쓴다
//  - 방문자에게는 작품을 볼 수 있을 때만 (부르는 쪽이 projectById로 먼저 본다 · 파일은 lib/media-access)
//  - 선택형 3D 칸(points · tour · display3d · pointIds)은 어떤 저장 경로도 모르는 채 지우지 않는다. 요청에 표식 space: 1이 있고
//    STORY_3D_ENABLED가 켜져 있을 때만 보낸 값으로 바꾼다 (그때는 없는 키 = 삭제). 꺼진 채 게시하면 직전 게시본의 3D 칸만 옮긴다
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { media, type StoryContent } from '@lefa/db';
import { isUuid } from './analytics-events';
import { contentError } from './content-filter';
import { creatorSpaceOn, story3dOn } from './creator-space';
import { CREATOR_SPACE_LIMITS } from './creator-space-config';
import { db } from './db';
import { today } from './exhibitions';
import { rateLimited, SLOW_DOWN } from './limits';
import { saveImage } from './media';
import { inPublication } from './media-derive';
import { ownedWork } from './media-projects';
import { mediaV2On } from './media-v2';
import { held } from './publication';
import { retireWork } from './publication-write';
import { blockedBetween, projectPublic, projectReachable } from './queries/shared';
import { exists, mediaUrl, put, readBuffer, remove } from './storage';
import { stripImageMetadata } from './strip-meta';
import { profileHeld } from './visibility';
import {
  EMPTY_STORY, linkedBlocks, mapMedia, mediaRefs, mergeSpace, parseStory, POINT_REF_TYPES, STORY_FILE_PREFIX, STORY_PUBLISH_LIMIT, STORY_UPLOAD_LIMIT, storyHasContent, storyTexts, tooManyScenes, visibleStory,
  withoutPublishFields, withoutSpace, type StoryDoc, type StoryFocus,
} from './story-config';
import { publicSpace } from './story-space';
import type { PublicSpace } from './story-space-config';
import { canViewModel, currentTarget, gateStory, spaceRefError, sweepCaptures, workTarget } from './story-space-server';
import { readViewpoints } from './web-tour-config';

export type StoryError = { error: string; code: 'NOT_FOUND' | 'BAD_INPUT' | 'CONFLICT' | 'RATE_LIMITED' };
export type StoryResult<T extends object = object> = ({ ok: true } & T) | StoryError;
const NOT_FOUND: StoryError = { error: 'That work wasn’t found.', code: 'NOT_FOUND' };
const CONFLICT: StoryError = { error: 'This story was saved somewhere else. Reload to get the latest version.', code: 'CONFLICT' };
const TOO_MANY: StoryError = { error: 'You can’t add more scenes.', code: 'BAD_INPUT' };
const PHOTO_GONE: StoryError = { error: 'A photo in the story is missing. Choose it again.', code: 'BAD_INPUT' };

export type StoryFile = { id: string; url: string; width: number | null; height: number | null; video: boolean; poster: string | null };
export type StoryFiles = Record<string, StoryFile>;

const inList = (ids: string[]) => sql.join(ids.map((i) => sql`${i}`), sql`, `);
type MediaRow = { id: string; key: string; mime: string; kind: string; width: number | null; height: number | null; bytes: number; poster: string | null };
async function mediaRows(ids: string[], ownerId: string): Promise<MediaRow[]> {
  if (!ids.length) return [];
  return await db.execute(sql`select m.id, m.storage_key as key, m.mime, m.kind, m.width, m.height, m.bytes, (select p.storage_key from media p where p.id = m.poster_media_id) as poster
    from media m where m.owner_id = ${ownerId} and m.id in (${inList(ids)})`) as unknown as MediaRow[];
}
const fileOf = (r: MediaRow): StoryFile => ({ id: r.id, url: mediaUrl(r.key), width: r.width, height: r.height, video: r.mime.startsWith('video/'), poster: r.poster ? mediaUrl(r.poster) : null });
const filesOf = (rows: MediaRow[]): StoryFiles => Object.fromEntries(rows.map((r) => [r.id, fileOf(r)]));
const still = (r: MediaRow) => r.mime.startsWith('image/');

/** 참조가 모두 내 것이고 자리에 맞는 종류인지 */
async function checkRefs(ownerId: string, story: StoryDoc): Promise<MediaRow[] | null> {
  const { images, videos } = mediaRefs(story);
  const rows = await mediaRows([...images, ...videos], ownerId);
  const by = new Map(rows.map((r) => [r.id, r]));
  const ok = images.every((i) => { const r = by.get(i); return r && still(r); }) && videos.every((i) => by.get(i)?.mime.startsWith('video/'));
  return ok ? rows : null;
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type StoryRow = { draft: StoryContent; version: number; published: StoryContent | null; published_media_ids: string[]; published_at: Date | string | null };
async function storyRow(workId: string, x: Pick<typeof db, 'execute'> = db, lock = false): Promise<StoryRow | null> {
  const [r] = await x.execute(sql`select draft, version, published, to_jsonb(published_media_ids) as published_media_ids, published_at from work_stories where work_id = ${workId} ${lock ? sql`for update` : sql``}`) as unknown as StoryRow[];
  return r ?? null;
}
const read = (c: unknown): StoryDoc => { const p = parseStory(c); return p.ok ? p.story : EMPTY_STORY; };

const marked = (content: unknown) => (content as { space?: unknown } | null)?.space === 1;

export async function saveStory(userId: string, workId: unknown, content: unknown, baseVersion: unknown): Promise<StoryResult<{ version: number }>> {
  if (!isUuid(workId) || !(await ownedWork(userId, workId))) return NOT_FOUND;
  const space = story3dOn() && marked(content);
  const parsed = parseStory(content, { strict: space });
  if (!parsed.ok) return { error: parsed.error, code: 'BAD_INPUT' };
  // 보낸 것만 확인한다. 저장본에서 옮겨 오는 3D 칸은 저장할 때 확인했다
  const sent = space ? withoutPublishFields(parsed.story) : withoutSpace(parsed.story);
  if (!(await checkRefs(userId, sent))) return PHOTO_GONE;
  const wrong = space ? await spaceRefError(userId, workId, sent) : null;
  if (wrong) return { error: wrong, code: 'BAD_INPUT' };
  if (typeof baseVersion !== 'number' || !Number.isInteger(baseVersion) || baseVersion < 0) return CONFLICT;
  let next = sent;
  if (!space && baseVersion > 0) {
    // 저장본을 읽은 뒤 누가 바꾸면 아래 version 조건이 막는다
    const row = await storyRow(workId);
    if (row?.version !== baseVersion) return CONFLICT;
    next = mergeSpace(sent, read(row.draft));
    // 옮겨 온 연결까지 세어 이 저장에서 알린다 (다음 space: 1 저장이 막히지 않게)
    if (tooManyScenes(next.blocks)) return TOO_MANY;
  }
  const json = JSON.stringify(next);
  const [r] = await db.execute(baseVersion === 0
    ? sql`insert into work_stories (work_id, draft, version) values (${workId}, ${json}::jsonb, 1) on conflict (work_id) do nothing returning version`
    : sql`update work_stories set draft = ${json}::jsonb, version = version + 1, updated_at = now() where work_id = ${workId} and version = ${baseVersion} returning version`) as unknown as { version: number }[];
  return r ? { ok: true, version: r.version } : CONFLICT;
}

/** 다른 탭과 어긋났을 때 '사본으로 저장': 이 탭에서 고친 블록(새 id)을 저장된 전시 구성 끝에 숨긴 블록으로 붙인다. 있던 블록은 그대로다 */
export async function saveStoryCopies(userId: string, workId: unknown, content: unknown): Promise<StoryResult<{ version: number }>> {
  if (!isUuid(workId) || !(await ownedWork(userId, workId))) return NOT_FOUND;
  const parsed = parseStory(content);
  if (!parsed.ok) return { error: parsed.error, code: 'BAD_INPUT' };
  if (!(await checkRefs(userId, withoutSpace(parsed.story)))) return PHOTO_GONE; // 보낸 3D 장면은 버리니 그 캡처는 보지 않는다
  // 연결한 3D 포인트: 저장본에 있는 것만 남긴다 (다른 탭에서 지웠을 수 있다)
  const sentRefs = new Map<unknown, unknown>(((content as { blocks?: { id?: unknown; data?: { pointIds?: unknown } }[] }).blocks ?? []).map((b) => [b?.id, b?.data?.pointIds]));
  return await db.transaction(async (tx) => {
    const row = await storyRow(workId, tx, true);
    if (!row) return CONFLICT;
    const saved = read(row.draft);
    const known = new Set((saved.points ?? []).map((p) => p.id));
    const tour = saved.blocks.some((b) => b.type === 'tour'); // 투어 블록은 하나 — 사본을 만들지 않는다
    const copies = parsed.story.blocks.filter((b) => !(tour && b.type === 'tour')).map((b) => {
      const ids = sentRefs.get(b.id);
      const pointIds = Array.isArray(ids) && POINT_REF_TYPES.includes(b.type) ? [...new Set(ids.filter((id): id is string => known.has(id as string)))] : [];
      return { ...b, hidden: true, data: pointIds.length ? { ...b.data, pointIds } : b.data };
    });
    if (tooManyScenes(copies)) return TOO_MANY;
    const next = parseStory({ ...saved, blocks: [...saved.blocks, ...copies] }); // 블록 수 한도 · id 겹침
    if (!next.ok) return { error: next.error, code: 'BAD_INPUT' };
    const [r] = await tx.execute(sql`update work_stories set draft = ${JSON.stringify(next.story)}::jsonb, version = version + 1, updated_at = now() where work_id = ${workId} returning version`) as unknown as { version: number }[];
    return { ok: true, version: r!.version };
  });
}

/** 지금 게시하면 게시본이 될 내용. 플래그가 꺼져 있으면 3D 칸은 직전 게시본의 것만 옮긴다 (초안의 것은 싣지 않는다) */
export const publishable = (row: { draft: unknown; published?: unknown }): StoryDoc =>
  visibleStory(story3dOn() ? read(row.draft) : mergeSpace(read(row.draft), row.published ? read(row.published) : EMPTY_STORY));

/** 게시본만 쓰던 사본(story-…)을 지운다 */
async function dropCopies(userId: string, ids: string[]) {
  if (!ids.length) return;
  const rows = await db.execute(sql`delete from media where owner_id = ${userId} and id in (${inList(ids)}) and storage_key like ${`media/${userId}/${STORY_FILE_PREFIX}%`}
    and not ${inPublication(sql`media.id`)} returning storage_key`) as unknown as { storage_key: string }[];
  for (const r of rows) await remove(r.storage_key).catch(() => {});
}

/**
 * 게시의 두 단계. prepare(tx 밖): 보이는 블록만 남기고 내용 검사 · 사진 확인 · 위치 정보를 지운 사본. apply(tx): 잠근 뒤 version이 같으면 게시본을 바꾼다.
 * target = 3D 장면이 따를 모델 버전 (작품 게시는 workTarget, 스토리만 게시는 currentTarget — lib/story-space-server).
 * 게시할 것(블록 · 숨긴 투어 · 3D 포인트)이 없으면 게시본을 비운다. apply가 null이면 그사이 다른 저장이 있었다 — tx를 되돌리고 cleanup. tx가 끝나면 drop(옛 사본)
 */
export type PreparedStory = { apply: (tx: Tx) => Promise<string[] | null>; cleanup: () => Promise<void>; drop: (old: string[]) => Promise<void> };
export async function prepareStory(userId: string, workId: string, row: Pick<StoryRow, 'draft' | 'version' | 'published'>, target: string | null): Promise<{ ok: true; prepared: PreparedStory } | StoryError> {
  let story = publishable(row);
  const rude = contentError(...storyTexts(story));
  if (rude) return { error: rude, code: 'BAD_INPUT' };
  const rows = await checkRefs(userId, story);
  if (!rows) return PHOTO_GONE;
  // 꺼져 있으면 직전 게시본의 gate · model을 그대로 옮긴다
  if (story3dOn()) story = await gateStory(workId, story, target);

  const keys: string[] = [];
  const cleanup = async () => { for (const k of keys) await remove(k).catch(() => {}); };
  // 사진에 위치 · 기기 정보가 남아 있으면 지운 사본을 만든다 (올릴 때 지우지만, 예전에 들어온 파일이 있을 수 있다)
  const copies: { from: MediaRow; key: string; bytes: number }[] = [];
  try {
    for (const r of rows.filter(still)) {
      if ((await exists(r.key)) === null) { await cleanup(); return PHOTO_GONE; }
      const original = await readBuffer(r.key);
      const clean = stripImageMetadata(original, r.mime);
      if (!clean) { await cleanup(); return PHOTO_GONE; } // 끝까지 읽지 못한 사진은 공개하지 않는다
      if (clean.equals(original)) continue;
      const key = `media/${userId}/${STORY_FILE_PREFIX}${randomUUID()}.${r.key.split('.').pop()}`;
      await put(key, clean); keys.push(key);
      copies.push({ from: r, key, bytes: clean.length });
    }
  } catch (e) {
    await cleanup();
    throw e;
  }
  const apply = async (tx: Tx) => {
    const now = await storyRow(workId, tx, true);
    if (!now || now.version !== row.version) return null;
    if (!storyHasContent(story)) {
      await tx.execute(sql`update work_stories set published = null, published_media_ids = '{}', published_at = null, updated_at = now() where work_id = ${workId}`);
      return now.published_media_ids;
    }
    const map = new Map<string, string>();
    for (const c of copies) {
      const [m] = await tx.insert(media).values({ ownerId: userId, kind: c.from.kind as 'image', storageKey: c.key, mime: c.from.mime, width: c.from.width, height: c.from.height, bytes: c.bytes, sourceMediaId: c.from.id }).returning({ id: media.id });
      map.set(c.from.id, m!.id);
    }
    const content = mapMedia(story, (i) => map.get(i) ?? i);
    const { images, videos } = mediaRefs(content);
    const ids = [...images, ...videos];
    const array = ids.length ? sql`array[${inList(ids)}]::uuid[]` : sql`'{}'::uuid[]`;
    await tx.execute(sql`update work_stories set published = ${JSON.stringify(content)}::jsonb, published_media_ids = ${array}, published_at = now(), updated_at = now() where work_id = ${workId}`);
    return now.published_media_ids.filter((i) => !ids.includes(i));
  };
  return { ok: true, prepared: { apply, cleanup, drop: (old) => dropCopies(userId, old) } };
}

/** 게시 · 교체. version = 게시 확인 화면에서 본 저장본 */
export async function publishStory(userId: string, workId: unknown, version: unknown): Promise<StoryResult> {
  if (!isUuid(workId) || !(await ownedWork(userId, workId))) return NOT_FOUND;
  const row = await storyRow(workId);
  if (!row || row.version !== version) return CONFLICT;
  if (!storyHasContent(publishable(row))) return { error: 'Add something to the story before publishing.', code: 'BAD_INPUT' };
  if (await rateLimited(`story-publish:${userId}`, ...STORY_PUBLISH_LIMIT)) return { error: SLOW_DOWN, code: 'RATE_LIMITED' };
  const target = story3dOn() ? (await currentTarget(db, workId))?.revisionId ?? null : null;
  const r = await prepareStory(userId, workId, row, target);
  if (!('ok' in r)) return r;
  const { apply, cleanup, drop } = r.prepared;
  try {
    // 준비한 뒤 현재 버전이 바뀌었으면 검증한 것과 다르다
    const old = await db.transaction(async (tx) => (story3dOn() && ((await currentTarget(tx, workId))?.revisionId ?? null) !== target ? null : apply(tx)));
    if (!old) { await cleanup(); return CONFLICT; }
    await drop(old);
    await sweepCaptures(userId, workId);
    return { ok: true };
  } catch (e) {
    await cleanup();
    throw e;
  }
}

/** 게시본이 가리키는 위치 정보를 지운 사본 → 원본 id */
export async function storyOriginals(userId: string, ids: string[], x: Pick<typeof db, 'execute'> = db): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const copies = await x.execute(sql`select id, source_media_id as source from media where owner_id = ${userId} and id in (${inList(ids)}) and source_media_id is not null
    and storage_key like ${`media/${userId}/${STORY_FILE_PREFIX}%`}`) as unknown as { id: string; source: string }[];
  return new Map(copies.map((c) => [c.id, c.source]));
}

/**
 * 게시본과 저장본의 차이 (게시본의 사본 id는 원본으로 되돌려 견준다). new = 게시한 적 없는 전시 구성에 보일 것이 있다. 게시 확인 · 작품 목록이 같이 쓴다.
 * target = 지금 게시하면 3D 장면이 따를 버전: 게시본에 장면이 있는데 그때의 버전과 다르면 바뀐 것이다. 게시 때 붙는 값(model · gate)은 빼고 견준다
 */
export function storyChange(row: { draft: unknown; published: unknown } | null | undefined, originals: Map<string, string>, target?: string | null): 'none' | 'changed' | 'new' {
  if (!row) return 'none';
  const next = publishable(row);
  if (!row.published) return storyHasContent(next) ? 'new' : 'none';
  const published = read(row.published);
  if (story3dOn() && target !== undefined && published.points?.length && (published.model?.revisionId ?? null) !== target) return 'changed';
  const plain = (story: StoryDoc) => JSON.stringify(withoutPublishFields(mapMedia(story, (i) => originals.get(i) ?? i)));
  return plain(published) !== plain(next) ? 'changed' : 'none';
}

/** 견줄 대상 버전은 게시본에 3D 장면이 있을 때만 읽는다 */
async function changeOf(userId: string, workId: string, row: StoryRow | null, x: typeof db | Tx) {
  const originals = row ? await storyOriginals(userId, row.published_media_ids, x) : new Map<string, string>();
  const scenes = story3dOn() && !!row?.published && !!read(row.published).points?.length;
  return storyChange(row, originals, scenes ? (await workTarget(x, userId, workId))?.revisionId ?? null : undefined);
}

/** 게시 확인용: 저장본 version과 게시본과의 차이 */
export async function storyState(userId: string, workId: string, x: typeof db | Tx = db) {
  const row = await storyRow(workId, x);
  return { version: row?.version ?? 0, state: await changeOf(userId, workId, row, x), row };
}

/**
 * 게시한 전시 구성을 내리는 것 (tx 안). 저장본은 남는다. drop(tx 뒤)이 게시용 사본을 지운다.
 * 작품의 게시 해제도 이것을 부른다 — 남겨 두면 전시 구성을 건드리지 않는 게시(선택 게시 · Litor Publish)가 옛 것을 되살린다
 */
export async function withdrawStory(tx: Tx, userId: string, workId: string): Promise<{ drop: () => Promise<void> }> {
  const r = await storyRow(workId, tx, true);
  if (r) await tx.execute(sql`update work_stories set published = null, published_media_ids = '{}', published_at = null, updated_at = now() where work_id = ${workId}`);
  return { drop: () => dropCopies(userId, r?.published_media_ids ?? []) };
}

export async function unpublishStory(userId: string, workId: unknown): Promise<StoryResult> {
  if (!isUuid(workId) || !(await ownedWork(userId, workId))) return NOT_FOUND;
  const gone = await db.transaction((tx) => withdrawStory(tx, userId, workId));
  await gone.drop();
  return { ok: true };
}

/** 작품을 지우기 전에: 공개 승인본을 내리고 게시용 사본을 지운다 (스토리 줄은 작품을 따라 지워진다) */
export async function dropWorkStory(userId: string, workId: string) {
  if (!isUuid(workId) || !(await ownedWork(userId, workId))) return;
  await retireWork(userId, workId);
  const r = await storyRow(workId);
  if (r) await dropCopies(userId, r.published_media_ids);
}

export async function uploadStoryPhoto(userId: string, workId: unknown, file: unknown): Promise<StoryResult<{ file: StoryFile }>> {
  if (!isUuid(workId) || !(await ownedWork(userId, workId))) return NOT_FOUND;
  if (!(file instanceof File) || !file.size) return { error: 'Choose a photo.', code: 'BAD_INPUT' };
  if (await rateLimited(`story-upload:${userId}`, ...STORY_UPLOAD_LIMIT)) return { error: SLOW_DOWN, code: 'RATE_LIMITED' };
  const saved = await saveImage(userId, file);
  if (!saved.ok) return { error: saved.error, code: 'BAD_INPUT' };
  const [r] = await mediaRows([saved.id], userId);
  return { ok: true, file: fileOf(r!) };
}

/** space = 선택형 3D 장면 (STORY_3D_ENABLED, 있을 때만). 캡처 파일도 files에 있다 */
export type PublicStory = { blocks: StoryDoc['blocks']; files: StoryFiles; tourHidden?: boolean; space?: PublicSpace };

/** 방문자가 보는 게시본. 작품을 볼 수 있는지는 부르는 쪽이 먼저 본다. viewerId는 3D를 보낼지 정한다 */
export async function publicStory(workId: string, viewerId: string | null = null): Promise<PublicStory | null> {
  if (!creatorSpaceOn()) return null;
  const [r] = await db.execute(sql`select s.published, pr.owner_id from work_stories s join projects pr on pr.id = s.work_id where s.work_id = ${workId} and s.published is not null`) as unknown as { published: StoryContent; owner_id: string }[];
  if (!r) return null;
  const story = read(r.published);
  const space = story3dOn() ? await publicSpace(story, canViewModel(viewerId, workId)) : null;
  const blocks = linkedBlocks(story.blocks, new Set(space?.points.map((p) => p.id)));
  const { images, videos } = mediaRefs({ blocks });
  const ids = [...images, ...videos, ...(space?.points.map((p) => p.captureId) ?? [])];
  return { blocks, files: filesOf(await mediaRows(ids, r.owner_id)), ...(story.tourHidden ? { tourHidden: true } : {}), ...(space ? { space } : {}) };
}

export type RelatedWork = { id: string; title: string; year: number; cover: string | null };
export type SeriesNav = {
  series: { id: string; title: string; position: number; count: number; cover: string | null };
  prev: RelatedWork | null; next: RelatedWork | null;
};
export type StoryRelated = {
  series: SeriesNav['series'] | null; prev: RelatedWork | null; next: RelatedWork | null;
  /** 이 작품이 든 다른 전체 공개 시리즈 (먼저 만든 것부터) */
  moreSeries: SeriesNav['series'][];
  /** page = 관람 페이지가 있다 ("이력만" 전시는 링크를 걸지 않는다) */
  exhibitions: { id: string; title: string; startsOn: string | null; endsOn: string | null; cover: string | null; page: boolean }[];
};
const cover = (media: ReturnType<typeof sql>) => sql`(select cm.storage_key from media cm where cm.id = ${media})`;
/** 지금 방문자에게 공개된 표지 */
const liveCover = sql`case when pr.status = 'published' then pr.published_cover_media_id else pr.cover_media_id end`;
const notBlocked = (viewerId: string | null) => (viewerId ? sql` and not ${blockedBetween(viewerId, sql`pr.owner_id`)}` : sql``);

/**
 * 이 작품이 든 시리즈의 자리와 이전 · 다음 작품 (다음은 끝에서 처음으로 돈다). 담긴 작품은 지금 공개된 것만.
 * seriesId(?series=)를 주면 그 시리즈만 — 링크 공개는 주소를 아는 것이고, 비공개는 주인에게만. 안 주면 먼저 만든 전체 공개 시리즈
 */
export async function seriesNav(viewerId: string | null, workId: string, ownerId: string, seriesId?: string): Promise<SeriesNav | null> {
  if (seriesId !== undefined && !isUuid(seriesId)) return null;
  const which = seriesId ? sql`s.id = ${seriesId} and (s.visibility <> 'private'${viewerId === ownerId ? sql` or true` : sql``})` : sql`s.visibility = 'public'`;
  // 전시관이 공개 보류면 그 시리즈 · 전시 화면은 주인 말고 열리지 않는다 (lib/creator-works shownCreator) — 연결도 내지 않는다
  if (viewerId !== ownerId && await held(ownerId)) return null;
  const [s] = await db.execute(sql`select s.id, s.title, (select cm.storage_key from media cm where cm.id = s.cover_media_id and cm.owner_id = s.owner_id) as cover
    from series s join series_works sw on sw.series_id = s.id
    where sw.project_id = ${workId} and s.owner_id = ${ownerId} and ${which} order by s.created_at, s.id limit 1`) as unknown as { id: string; title: string; cover: string | null }[];
  if (!s) return null;
  const works = await db.execute(sql`select pr.id, pr.title, extract(year from coalesce(pr.published_at, pr.created_at))::int as year, ${cover(liveCover)} as cover
    from series_works sw join projects pr on pr.id = sw.project_id
    where sw.series_id = ${s.id} and pr.owner_id = ${ownerId} and (pr.id = ${workId} or ${projectPublic()})${notBlocked(viewerId)} order by sw.position, pr.id`) as unknown as RelatedWork[];
  const at = works.findIndex((w) => w.id === workId);
  if (at < 0) return null;
  const shown = (w: RelatedWork | undefined): RelatedWork | null => (w ? { ...w, cover: w.cover ? mediaUrl(w.cover) : null } : null);
  const next = shown(works.length > 1 ? works[(at + 1) % works.length] : undefined);
  const prev = shown(at > 0 ? works[at - 1] : undefined);
  // 올린 표지가 없으면 다음 작품의 공개 표지
  const thumb = s.cover ? mediaUrl(s.cover) : next?.cover ?? shown(works[at])?.cover ?? null;
  return { series: { id: s.id, title: s.title, position: at + 1, count: works.length, cover: thumb }, prev, next };
}

/** 이 작품이 담긴 시리즈 (R09 — 작품 주소로 바로 들어온 사람): 전체 공개한 것만, 만든 순서. 자리 · 작품 수 · 표지는 seriesNav와 같이 센다 (비공개 · 차단 작품은 빠진다) */
export async function seriesOfWork(viewerId: string | null, workId: string, ownerId: string): Promise<SeriesNav['series'][]> {
  const rows = await db.execute(sql`select s.id from series s join series_works sw on sw.series_id = s.id
    where sw.project_id = ${workId} and s.owner_id = ${ownerId} and s.visibility = 'public' order by s.created_at, s.id limit ${CREATOR_SPACE_LIMITS.series.related}`) as unknown as { id: string }[];
  const found = await Promise.all(rows.map((s) => seriesNav(viewerId, workId, ownerId, s.id)));
  return found.flatMap((n) => (n ? [n.series] : []));
}

/** 시리즈의 이전 · 다음 작품 · 참여 전시: 전체 공개한 것만 (링크 공개 · 비공개 · 숨김 · 정지는 제목도 나가지 않는다). ?series=의 시리즈가 있으면 그것을 따른다 */
export async function storyRelated(viewerId: string | null, workId: string, ownerId: string, seriesId?: string): Promise<StoryRelated> {
  const nav = (seriesId ? await seriesNav(viewerId, workId, ownerId, seriesId) : null) ?? await seriesNav(viewerId, workId, ownerId);
  // 관련 시리즈 전부 (직접 들어온 사람도 고를 수 있게). 위의 것까지 합쳐 상한까지
  const max = CREATOR_SPACE_LIMITS.series.related;
  const ids = nav ? await db.execute(sql`select s.id from series s join series_works sw on sw.series_id = s.id
    where sw.project_id = ${workId} and s.owner_id = ${ownerId} and s.visibility = 'public' and s.id <> ${nav.series.id} order by s.created_at, s.id limit ${max - 1}`) as unknown as { id: string }[] : [];
  const more = await Promise.all(ids.map((s) => seriesNav(viewerId, workId, ownerId, s.id)));
  // 끝난 뒤 '안내만'인 전시는 작품과의 연결도 내보내지 않는다 (lib/exhibitions). 표지는 현장 사진(관람 페이지만 열린다), 없으면 참여 작품의 첫 표지
  const ex = await db.execute(sql`select e.id, e.title, e.starts_on::text as starts_on, e.ends_on::text as ends_on, e.mode = 'page' as page,
      coalesce(
        case when e.mode = 'page' then (select m.storage_key from media m where m.id = e.photo_media_ids[1] and m.owner_id = e.owner_id) end,
        (select cm.storage_key from exhibits x2 join projects pr on pr.id = x2.project_id join media cm on cm.id = pr.published_cover_media_id
          where x2.exhibition_id = e.id and pr.owner_id = e.owner_id and ${projectPublic()} order by x2.position limit 1)
      ) as cover
    from exhibitions e join exhibits x on x.exhibition_id = e.id join projects pr on pr.id = x.project_id
    where x.project_id = ${workId} and e.owner_id = ${ownerId} and e.visibility = 'public' and ${projectReachable()}${notBlocked(viewerId)}${viewerId === ownerId ? sql`` : sql` and not ${profileHeld(sql`e.owner_id`)}`}
      and not (e.mode = 'page' and e.ended_behavior = 'notice' and e.ends_on is not null and e.ends_on < ${today()})
    order by e.starts_on desc nulls last limit 3`) as unknown as { id: string; title: string; starts_on: string | null; ends_on: string | null; page: boolean; cover: string | null }[];
  return {
    series: nav?.series ?? null, prev: nav?.prev ?? null, next: nav?.next ?? null,
    moreSeries: more.flatMap((n) => (n ? [n.series] : [])),
    exhibitions: ex.map((e) => ({ id: e.id, title: e.title, startsOn: e.starts_on, endsOn: e.ends_on, cover: e.cover ? mediaUrl(e.cover) : null, page: e.page })),
  };
}

export type StoryViewpoint = { key: string; title: string; description: string; alt: string; mediaId: string; focus: StoryFocus | null; source: string };
export type StoryPost = { id: string; date: string; title: string; text: string; mediaId: string | null };

/** 이 작품에 이은 작업의 관람 포인트 (S03 "관람 포인트에서 가져오기"). Media Lab v2가 꺼져 있으면 없다 */
async function viewpointsFor(userId: string, workId: string): Promise<StoryViewpoint[]> {
  if (!mediaV2On()) return [];
  const projects = await db.execute(sql`select id, title, snapshot from media_projects where owner_id = ${userId} and work_id = ${workId} order by updated_at desc limit 10`) as unknown as { id: string; title: string; snapshot: unknown }[];
  const out: StoryViewpoint[] = [];
  for (const mp of projects) {
    const points = readViewpoints(mp.snapshot).filter((p) => p.file && isUuid(p.file));
    if (!points.length) continue;
    const ids = points.map((p) => p.file!);
    const files = await db.execute(sql`select coalesce(a.id, m.id) as ref, m.id as media from media m left join media_project_assets a on a.media_id = m.id and a.project_id = ${mp.id}
      where m.owner_id = ${userId} and m.kind in ('image', 'render', 'snapshot') and (a.id in (${inList(ids)}) or m.id in (${inList(ids)}))`) as unknown as { ref: string; media: string }[];
    for (const p of points) {
      const f = files.find((x) => x.ref === p.file || x.media === p.file);
      if (f) out.push({ key: `${mp.id}:${p.id}`, title: p.title, description: p.description, alt: p.alt ?? '', mediaId: f.media, focus: p.focus && p.focus.zoom > 1 ? p.focus : null, source: mp.title });
    }
  }
  return out;
}

export type StoryStudio = {
  work: { id: string; title: string; creator: string; year: number; cover: string | null; audience: 'public' | 'unlisted' | 'private' };
  draft: StoryDoc; version: number;
  publishedAt: string | null;
  /** 게시본과 지금 저장본이 다르다 */
  differs: boolean;
  files: StoryFiles;
  /** 고를 수 있는 사진 · 동영상 */
  library: string[];
  viewpoints: StoryViewpoint[];
  posts: StoryPost[];
};

/** S03 · S04. 작품 주인만 (Media Lab의 숨은 작품은 아니다) */
export async function storyStudio(userId: string, workId: string): Promise<StoryStudio | null> {
  if (!(await ownedWork(userId, workId))) return null;
  const [w] = await db.execute(sql`select pr.title, pr.status, pr.visibility, pr.hidden_at, pr.public_hold, extract(year from coalesce(pr.published_at, pr.created_at))::int as year,
      ${cover(sql`pr.cover_media_id`)} as cover, (select p.display_name from profiles p where p.user_id = pr.owner_id) as creator
    from projects pr where pr.id = ${workId}`) as unknown as { title: string; status: string; visibility: string; hidden_at: unknown; year: number; cover: string | null; creator: string | null; public_hold: boolean }[];
  const row = await storyRow(workId);
  const saved = row ? read(row.draft) : EMPTY_STORY;
  const draft = story3dOn() ? saved : withoutSpace(saved);
  const viewpoints = await viewpointsFor(userId, workId);
  const posts = await db.execute(sql`select po.id, to_char(po.created_at, 'YYYY-MM-DD') as date, po.body,
      (select pm.media_id from post_media pm join media m on m.id = pm.media_id where pm.post_id = po.id and m.owner_id = ${userId} and m.mime like 'image/%' order by pm.position limit 1) as media_id
    from posts po where po.project_id = ${workId} and po.author_id = ${userId} and po.hidden_at is null order by po.created_at desc limit 30`) as unknown as { id: string; date: string; body: string; media_id: string | null }[];
  const gallery = await db.execute(sql`select media_id as id from project_media where project_id = ${workId}
    union select cover_media_id from projects where id = ${workId} and cover_media_id is not null
    union select pm.media_id from post_media pm join posts po on po.id = pm.post_id where po.project_id = ${workId} and po.author_id = ${userId}`) as unknown as { id: string }[];
  const used = mediaRefs(draft);
  const ids = [...new Set([...gallery.map((g) => g.id), ...used.images, ...used.videos, ...viewpoints.map((v) => v.mediaId)])];
  const rows = (await mediaRows(ids, userId)).filter((r) => still(r) || r.mime.startsWith('video/'));
  return {
    work: { id: workId, title: w!.title, creator: w!.creator ?? '', year: w!.year, cover: w!.cover ? mediaUrl(w!.cover) : null, audience: w!.status !== 'published' || w!.visibility === 'private' || w!.hidden_at || w!.public_hold ? 'private' : w!.visibility === 'unlisted' ? 'unlisted' : 'public' },
    draft, version: row?.version ?? 0,
    publishedAt: row?.published && row.published_at ? new Date(row.published_at).toISOString() : null,
    differs: !!row?.published && await changeOf(userId, workId, row, db) === 'changed',
    // 3D 장면 캡처(scene-)는 사진 고르기에 넣지 않는다
    files: filesOf(rows), library: rows.filter((r) => !r.key.startsWith(`media/${userId}/scene-`)).map((r) => r.id), viewpoints,
    posts: posts.map((p) => { const [first = '', ...rest] = p.body.split('\n'); return { id: p.id, date: p.date, title: first.trim(), text: rest.join('\n').trim(), mediaId: p.media_id }; }),
  };
}
