// 작품 사진 다듬기 · 원본 복구 (Studio IA v2 · 0064). Studio 쪽이라 Media Lab 스위치와 상관없이 돈다 (MEDIA_LAB=0에서도).
// 다듬은 사진은 새 media 행 · 새 파일이다 (표지 · 카드 · og:image · Litor API는 그대로 media 하나를 읽는다). 원본은 지우지 않는다 — 그 원본이 공개 게시물 · 프로필 ·
// 공개본에도 쓰였으면 그곳에서 계속 보인다 (alsoUsedIn으로 미리 알린다. 크롭은 가리기 도구가 아니다).
// 규칙: kind · credit · origin은 최초 원본에서 물려받고(렌더를 크롭해도 렌더, CC 사진을 크롭해도 표기가 남는다), source_media_id는 늘 최초 원본, 주인이 같아야 한다.
// 쓰기는 고치는 쪽(project_media · cover_media_id)에만 — 공개본은 Publish changes가 옮긴다.
// 밀려난 파생본(다시 다듬기 · 복구)은 어디에도 안 쓰이면 같은 tx에서 지우고, 공개본에 남아 있으면 워커 정리(sweepSupersededMedia)에 맡긴다
import { sql, type SQL } from 'drizzle-orm';
import { media, type ImportOrigin, type MediaDerivation } from '@lefa/db';
import { isUuid } from './analytics-events';
import { db } from './db';
import { imageSize } from './image';
import { rateLimited, SLOW_DOWN } from './limits';
import { putImage } from './media';
import { stripImageMetadata } from './strip-meta';
import { DERIVE_CONFIG } from './media-derive-config';
import { swapGalleryMedia, type Tx } from './project-media';
import { remove } from './storage';

export type DeriveCode = 'NOT_FOUND' | 'BAD_INPUT' | 'TOO_LARGE' | 'RATE_LIMITED' | 'GALLERY_CHANGED';
export type DeriveError = { error: string; code: DeriveCode };
const NOT_FOUND: DeriveError = { error: 'That photo wasn’t found.', code: 'NOT_FOUND' };
const GALLERY_CHANGED: DeriveError = { error: 'The gallery changed. Reload and try again.', code: 'GALLERY_CHANGED' };
class GalleryChanged extends Error {}

/** 파일은 저장했고 행은 아직인 파생본 — 같은 tx에서 insertPrepared로 넣고, 못 넣으면 discardPrepared로 파일을 지운다 */
export type PreparedMedia = { key: string; values: typeof media.$inferInsert };

type Original = { id: string; owner_id: string; kind: string; credit: string | null; origin: ImportOrigin | null; source_media_id: string | null };
const STILL_KINDS = new Set(['image', 'render', 'snapshot']);

/**
 * 파생본 준비 (tx 밖): 파일을 확인하고 저장한다. 행은 아직 넣지 않는다.
 * crop: originalId = 갤러리에 있는 내 사진 (이미 다듬은 것이면 그 최초 원본에서 다시 시작한다 — source는 늘 최초 원본). kind · credit · origin은 최초 원본 것.
 * view: originalId = null, 작품 3D 화면을 뜬 렌더 (kind render). 버전이 이 작품의 것인지는 부르는 쪽이 본다.
 * 파일: JPEG · PNG만, maxBytes 이하, crop은 긴 변 maxLongSide 이하 (media-derive-config). crop은 횟수 한도가 있다
 */
export async function deriveMedia(ownerId: string, originalId: string | null, file: File, derivation: Extract<MediaDerivation, { kind: 'crop' | 'view' }>): Promise<{ ok: true; prepared: PreparedMedia } | DeriveError> {
  let root: Original | null = null;
  if (derivation.kind === 'crop') {
    if (!isUuid(originalId)) return NOT_FOUND;
    const [o] = await db.execute(sql`select id, owner_id, kind, credit, origin, source_media_id from media where id = ${originalId} and owner_id = ${ownerId}`) as unknown as Original[];
    if (!o) return NOT_FOUND;
    // 이미 다듬은 사진이면 최초 원본 (원본을 지웠으면 — 계정 삭제 말고는 없다 — 이 사진이 원본)
    const [first] = o.source_media_id ? await db.execute(sql`select id, owner_id, kind, credit, origin, source_media_id from media where id = ${o.source_media_id} and owner_id = ${ownerId}`) as unknown as Original[] : [];
    root = first ?? o;
    if (!STILL_KINDS.has(root.kind)) return { error: 'Only photos can be cropped.', code: 'BAD_INPUT' };
  } else if (originalId !== null) return { error: 'Could not read the image.', code: 'BAD_INPUT' };

  if (!(file instanceof File) || !file.size) return { error: 'Could not read the image.', code: 'BAD_INPUT' };
  if (file.size > DERIVE_CONFIG.maxBytes) return { error: 'This image is larger than 20 MB.', code: 'TOO_LARGE' };
  const bytes = Buffer.from(await file.arrayBuffer());
  const info = imageSize(bytes);
  if (!info || !info.width || !info.height || (info.mime !== 'image/jpeg' && info.mime !== 'image/png') || !stripImageMetadata(bytes, info.mime)) return { error: 'Could not read the image.', code: 'BAD_INPUT' };
  if (derivation.kind === 'crop' && Math.max(info.width, info.height) > DERIVE_CONFIG.maxLongSide) return { error: 'This image is too large.', code: 'TOO_LARGE' };
  if (derivation.kind === 'crop' && await rateLimited(`crop:${ownerId}`, DERIVE_CONFIG.cropsPerWindow, DERIVE_CONFIG.cropWindowMs)) return { error: SLOW_DOWN, code: 'RATE_LIMITED' };

  const put = await putImage(ownerId, { name: file.name, bytes, ...info });
  return { ok: true, prepared: { key: put.key, values: {
    ownerId, kind: root ? (root.kind as 'image' | 'render' | 'snapshot') : 'render', storageKey: put.key, mime: info.mime, width: info.width, height: info.height, bytes: put.bytes,
    credit: root?.credit ?? null, origin: root?.origin ?? null, sourceMediaId: root?.id ?? null, derivation,
  } } };
}

/** 준비한 파생본의 행을 넣는다 (부르는 쪽의 tx 안에서) */
export async function insertPrepared(tx: Tx, p: PreparedMedia): Promise<string> {
  const [m] = await tx.insert(media).values(p.values).returning({ id: media.id });
  return m!.id;
}

/** 넣지 못한 파생본의 파일을 지운다 (고아 파일을 남기지 않게) */
export const discardPrepared = (p: PreparedMedia) => remove(p.key).catch(() => {});

/** 검토 대기 · 승인 중인 공개 승인본이 쓰는 파일 (lib/publication) — 다른 곳에서 지워도 남긴다 */
export const inPublication = (m: SQL) => sql`exists (select 1 from publications pf where pf.status in ('pending', 'approved') and ${m} = any(pf.media_ids))`;

/** media 줄 m(별칭)이 어디엔가 쓰이는지 — 작품 갤러리 · 공개본 · 표지 · 게시물 · 프로필 · Media Lab 파일 · 브랜드 로고 · 완성 기록 · 단계 이미지 · 다른 media의 원본 · 포스터 ·
 * 설명서 PDF · 설명서 신고의 PDF · 창작자 피드백 스크린샷 · Photo Mode 촬영 결과 · 시리즈 표지 · 전시 사진 · 게시한 스토리 · 제작 일지 (파생본은 사진이라 대개 해당 없지만, 지우면 안 되는 곳은 모두 본다) */
export const inUse = (m: SQL) => sql`(exists (select 1 from project_media x where x.media_id = ${m}) or exists (select 1 from project_media_published x where x.media_id = ${m})
  or exists (select 1 from projects x where x.cover_media_id = ${m} or x.published_cover_media_id = ${m}) or exists (select 1 from post_media x where x.media_id = ${m})
  or exists (select 1 from profiles x where x.avatar_media_id = ${m} or x.cover_media_id = ${m}) or exists (select 1 from media_project_assets x where x.media_id = ${m})
  or exists (select 1 from brand_presets x where x.logo_media_id = ${m}) or exists (select 1 from build_record_media x where x.media_id = ${m}) or exists (select 1 from photo_results x where x.media_id = ${m})
  or exists (select 1 from revision_step_images x where x.media_id = ${m}) or exists (select 1 from media x where x.source_media_id = ${m} or x.poster_media_id = ${m})
  or exists (select 1 from projects x where x.instructions_media_id = ${m} or x.published_instructions_media_id = ${m})
  or exists (select 1 from instruction_pdfs x where x.media_id = ${m} or x.published_media_id = ${m}) or exists (select 1 from instruction_reports x where x.pdf_media_id = ${m})
  or exists (select 1 from creator_feedback x where x.screenshot_media_id = ${m})
  or exists (select 1 from series x where x.cover_media_id = ${m}) or exists (select 1 from portfolios x where x.published->'frozen'->'series' @> jsonb_build_array(jsonb_build_object('cover', ${m}))) or exists (select 1 from exhibitions x where ${m} = any(x.photo_media_ids)) or exists (select 1 from work_stories x where ${m} = any(x.published_media_ids) or strpos(x.draft::text, ${m}::text) > 0) or ${inJournal(m)} or ${inPublication(m)})`;

/** 제작 일지(원본 · 공개용 발췌)가 쓰는 파일 — 다른 곳에서 지워도 남긴다 */
export const inJournal = (m: SQL) => sql`exists (select 1 from journal_entries je where ${m} = any(je.media_ids) or ${m} = any(je.excerpt_media_ids))`;

/** 스토리(초안 · 게시본) · 공개 승인본이 쓰는 파일 — 작업을 지워도 남긴다 */
export const inStory = (m: SQL) => sql`(exists (select 1 from work_stories ws where ${m} = any(ws.published_media_ids) or strpos(ws.draft::text, ${m}::text) > 0) or ${inPublication(m)})`;

/** 밀려난 파생본 (source가 있는 것만 — 원본은 지우지 않는다) 가운데 어디에도 안 쓰이는 것의 행을 같은 tx에서 지운다. 지울 파일 키를 돌려준다 (tx 뒤에 지운다) */
async function dropSuperseded(tx: Tx, ownerId: string, id: string): Promise<string[]> {
  const gone = await tx.execute(sql`delete from media m where m.id = ${id} and m.owner_id = ${ownerId} and m.source_media_id is not null and not ${inUse(sql`m.id`)} returning m.storage_key`) as unknown as { storage_key: string }[];
  return gone.map((g) => g.storage_key);
}

/** 작품 줄을 잠근다: 내 작품(origin null — Media Lab의 숨은 작품은 아니다)일 때만 true */
async function lockWork(tx: Tx, ownerId: string, projectId: string): Promise<boolean> {
  const [p] = await tx.execute(sql`select 1 from projects where id = ${projectId} and owner_id = ${ownerId} and origin is null for update`) as unknown as unknown[];
  return !!p;
}

export type ReplaceResult = { ok: true; mediaId: string; alsoUsedIn: AlsoUsedIn } | DeriveError;

/**
 * 크롭 적용: 갤러리의 사진 fromMediaId를 같은 자리에서 준비한 파생본으로 바꾼다 (표지였으면 표지도). 한 tx: 작품 잠금 → 행 넣기 → swap.
 * swap이 0행이면 (다른 탭이 먼저 바꿨다) GALLERY_CHANGED이고 내 행 · 파일은 남지 않는다. 밀려난 것이 파생본이고 어디에도 안 쓰이면 지운다.
 * alsoUsedIn = 최초 원본이 아직 보이는 곳 (이 작품 공개본 · 다른 작품 · 게시물 · 프로필)
 */
export async function replaceGalleryPhoto(ownerId: string, projectId: string, fromMediaId: string, prepared: PreparedMedia): Promise<ReplaceResult> {
  const keys: string[] = [];
  let r: { mediaId: string } | DeriveError;
  try {
    r = await db.transaction(async (tx): Promise<{ mediaId: string } | DeriveError> => {
      if (!isUuid(projectId) || !isUuid(fromMediaId) || !(await lockWork(tx, ownerId, projectId))) return NOT_FOUND;
      // 준비한 파생본이 이 사진에서 나온 것인지 (같은 최초 원본)
      const [from] = await tx.execute(sql`select coalesce(source_media_id, id) as root from media where id = ${fromMediaId} and owner_id = ${ownerId}`) as unknown as { root: string }[];
      if (!from || from.root !== prepared.values.sourceMediaId || prepared.values.ownerId !== ownerId) return NOT_FOUND;
      const mediaId = await insertPrepared(tx, prepared);
      if (!(await swapGalleryMedia(tx, projectId, fromMediaId, mediaId))) throw new GalleryChanged(); // 넣은 행까지 되돌린다
      keys.push(...await dropSuperseded(tx, ownerId, fromMediaId));
      return { mediaId };
    });
  } catch (e) {
    await discardPrepared(prepared); // 되돌려졌으면 (다른 탭 · DB 오류) 올린 파일도 남기지 않는다
    if (e instanceof GalleryChanged) return GALLERY_CHANGED;
    throw e;
  }
  if (!('mediaId' in r)) { await discardPrepared(prepared); return r; }
  for (const k of keys) await remove(k).catch(() => {});
  return { ok: true, mediaId: r.mediaId, alsoUsedIn: (await alsoUsedIn(ownerId, prepared.values.sourceMediaId!, projectId)) ?? NOT_USED };
}

/**
 * 원본 복구: 갤러리의 파생본을 같은 자리에서 최초 원본으로 되돌린다 (표지였으면 표지도). 원본이 이미 갤러리에 있으면 파생본만 뺀다.
 * source가 없으면 (다듬은 사진이 아니다 — 화면은 복구 단추를 숨긴다) BAD_INPUT. 밀려난 파생본은 어디에도 안 쓰이면 지운다
 */
export async function restoreGalleryPhoto(ownerId: string, projectId: string, derivedId: string): Promise<{ ok: true; mediaId: string } | DeriveError> {
  const keys: string[] = [];
  const r = await db.transaction(async (tx): Promise<{ mediaId: string } | DeriveError> => {
    if (!isUuid(projectId) || !isUuid(derivedId) || !(await lockWork(tx, ownerId, projectId))) return NOT_FOUND;
    const [d] = await tx.execute(sql`select d.source_media_id from media d join media o on o.id = d.source_media_id and o.owner_id = d.owner_id where d.id = ${derivedId} and d.owner_id = ${ownerId}`) as unknown as { source_media_id: string }[];
    if (!d) return { error: 'This photo has no original to go back to.', code: 'BAD_INPUT' };
    if (!(await swapGalleryMedia(tx, projectId, derivedId, d.source_media_id))) return GALLERY_CHANGED;
    keys.push(...await dropSuperseded(tx, ownerId, derivedId));
    return { mediaId: d.source_media_id };
  });
  if (!('mediaId' in r)) return r;
  for (const k of keys) await remove(k).catch(() => {});
  return { ok: true, mediaId: r.mediaId };
}

/** 이 사진이 다른 곳에서도 보이는지 — 다듬기 전에 알린다 (다듬어도 그곳의 원본은 그대로다) */
export type AlsoUsedIn = { works: number; posts: number; profile: boolean; published: boolean; buildRecords: number; steps: number };
const NOT_USED: AlsoUsedIn = { works: 0, posts: 0, profile: false, published: false, buildRecords: 0, steps: 0 };

/**
 * mediaId(내 것)가 쓰인 다른 곳: works = 이 작품 말고 갤러리 · 표지(공개본 포함)에 둔 작품 수, posts = 게시물 수(공개 범위와 상관없이), profile = 프로필 사진 · 배경,
 * published = 이 작품의 공개본(갤러리 · 표지)에 있다 — Publish changes 전까지 방문자에게 보인다, buildRecords = 완성 기록 수, steps = 설명서 단계 이미지로 쓴 곳 수. 내 것이 아니면 null
 */
export async function alsoUsedIn(ownerId: string, mediaId: string, projectId: string | null = null): Promise<AlsoUsedIn | null> {
  if (!isUuid(mediaId)) return null;
  const p = projectId && isUuid(projectId) ? projectId : null;
  const [r] = await db.execute(sql`select
      (select count(*)::int from (select project_id as w from project_media where media_id = m.id union select project_id from project_media_published where media_id = m.id
        union select id from projects where cover_media_id = m.id or published_cover_media_id = m.id) u where u.w is distinct from ${p}::uuid) as works,
      (select count(distinct post_id)::int from post_media where media_id = m.id) as posts,
      exists (select 1 from profiles where avatar_media_id = m.id or cover_media_id = m.id) as profile,
      (select count(distinct record_id)::int from build_record_media where media_id = m.id) as "buildRecords",
      (select count(*)::int from revision_step_images where media_id = m.id) as steps,
      (exists (select 1 from project_media_published where project_id = ${p}::uuid and media_id = m.id) or exists (select 1 from projects where id = ${p}::uuid and published_cover_media_id = m.id)) as published
    from media m where m.id = ${mediaId} and m.owner_id = ${ownerId}`) as unknown as AlsoUsedIn[];
  return r ? { works: r.works, posts: r.posts, profile: r.profile, published: r.published, buildRecords: r.buildRecords, steps: r.steps } : null;
}

/**
 * 워커 정리 (apps/worker sweep이 5분마다): 밀려났지만 그때 공개본에 남아 지우지 못한 파생본 — 이제 어디에도 안 쓰이고 만든 지 sweepAfterDays가 지난 것 — 의 행 · 파일을 지운다.
 * 원본(source가 없는 것)은 지우지 않는다. 몇 번 돌아도 같다
 */
export async function sweepSupersededMedia(limit = 500): Promise<number> {
  const gone = await db.execute(sql`delete from media where id in (select m.id from media m where m.source_media_id is not null
      and m.created_at < now() - make_interval(days => ${DERIVE_CONFIG.sweepAfterDays}) and not ${inUse(sql`m.id`)} order by m.created_at limit ${limit})
    returning storage_key`) as unknown as { storage_key: string }[];
  for (const g of gone) await remove(g.storage_key).catch(() => {});
  return gone.length;
}
