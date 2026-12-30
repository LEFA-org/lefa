// 시리즈 · 전시가 함께 쓰는 것: 담긴 작품 읽기 · 내 작품 목록 · 받은 값 다듬기.
// 남에게 보이는 쪽은 늘 지금 목록에 나오는 공개 작품(projectPublic)만 — 비공개 · 링크 공개 · 초안 · 숨김 · 정지는 제목 · 표지 · id가 나가지 않는다
import { sql, type SQL, type AnyColumn } from 'drizzle-orm';
import { contentError } from './content-filter';
import { CREATOR_SPACE_LIMITS } from './creator-space-config';
import { db } from './db';
import { rateLimited } from './limits';
import { creatorJson, mediaJson, toCreator, toMedia } from './queries/shared';
import { mediaUrl } from './storage';
import type { CreatorRef, MediaRef } from './view';
import { blockedBetween, projectPublic, studioWork, suspended } from './visibility';

export const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
export const text = (v: unknown, max: number) => String(v ?? '').replace(/\r\n?/g, '\n').trim().slice(0, max);
/** 폼의 JSON 칸: 배열이 아니면 빈 배열 */
export function list(v: unknown): Record<string, unknown>[] {
  try { const a: unknown = JSON.parse(String(v ?? '[]')); return Array.isArray(a) ? a.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []; } catch { return []; }
}
/** 시리즈 표지 · 전시 사진 한 장을 올리기 전에 센다 */
export const uploadLimited = (ownerId: string) => rateLimited(`creator-upload:${ownerId}`, CREATOR_SPACE_LIMITS.upload.perOwner, CREATOR_SPACE_LIMITS.upload.windowMs);
export const rude = (...values: string[]) => contentError(...values.filter(Boolean));

const has3d = sql`exists (select 1 from revisions r3 where r3.id = pr.current_revision_id and r3.status = 'ready' and coalesce((r3.capabilities->>'view3d')::boolean, false))`;

export type ShownWork = { id: string; title: string; note: string; year: number | null; has3d: boolean; cover: MediaRef | null };

/** 남에게 보이는 담긴 작품, 작가가 정한 순서대로. from은 (project_id, position, note)를 주는 조각 */
export async function shownWorks(ownerId: string, from: SQL): Promise<ShownWork[]> {
  const rows = await db.execute(sql`select pr.id, pr.title, x.note, extract(year from pr.published_at)::int as year, ${has3d} as has3d, ${mediaJson(sql`pr.published_cover_media_id`)} as cover
    from (${from}) x join projects pr on pr.id = x.project_id where pr.owner_id = ${ownerId} and ${projectPublic()} order by x.position`) as unknown as (Omit<ShownWork, 'cover'> & { cover: Parameters<typeof toMedia>[0] })[];
  return rows.map((r) => ({ id: r.id, title: r.title, note: r.note, year: r.year, has3d: r.has3d, cover: toMedia(r.cover) }));
}

export type MyWork = { id: string; title: string; year: number | null; has3d: boolean; coverUrl: string | null; public: boolean };

/** 내 작품 (편집 화면의 고르기 · 순서 목록). public = 지금 방문자에게도 보이는가. 주인에게만 준다 */
export async function myWorks(ownerId: string): Promise<MyWork[]> {
  const rows = await db.execute(sql`select pr.id, pr.title, extract(year from coalesce(pr.published_at, pr.created_at))::int as year, ${has3d} as has3d, ${projectPublic()} as public,
      (select m.storage_key from media m where m.id = coalesce(pr.published_cover_media_id, pr.cover_media_id)) as cover
    from projects pr where pr.owner_id = ${ownerId} and pr.status <> 'archived' and ${studioWork()} order by coalesce(pr.published_at, pr.updated_at) desc limit 500`) as unknown as (Omit<MyWork, 'coverUrl'> & { cover: string | null })[];
  return rows.map(({ cover, ...r }) => ({ ...r, coverUrl: cover ? mediaUrl(cover) : null }));
}

/** 받은 작품 id가 모두 내 작품인가 (Media Lab의 숨은 작품은 아니다) */
export async function allMine(ownerId: string, ids: string[]): Promise<boolean> {
  if (!ids.length) return true;
  if (!ids.every(isUuid)) return false;
  const [r] = await db.execute(sql`select count(*)::int as n from projects pr where pr.owner_id = ${ownerId} and ${studioWork()} and pr.id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})`) as unknown as { n: number }[];
  return r!.n === ids.length;
}
export const NOT_YOURS = 'You can only add your own works.';

export type ShownCreator = CreatorRef & { bio: string };

/**
 * 만든 사람 — 이 사람에게 보여 줄 수 있으면. 주인이 아니면 정지된 작가 · 차단한 사이에는 없는 것처럼(null).
 * handle을 주면 주소의 핸들(또는 ~id)과도 맞아야 한다
 */
export async function shownCreator(viewerId: string | null, ownerId: string, handle?: string): Promise<ShownCreator | null> {
  const mine = viewerId === ownerId;
  // 바깥 별칭은 me — creatorJson의 안쪽 별칭 p와 겹치지 않게
  const by = handle === undefined ? sql`true` : handle.startsWith('~') ? sql`me.user_id::text = ${handle.slice(1)}` : sql`lower(me.handle) = lower(${handle})`;
  const gate = mine ? sql`true` : sql`not me.public_hold and not ${suspended(sql`me.user_id`)} and ${viewerId ? sql`not ${blockedBetween(viewerId, sql`me.user_id`)}` : sql`true`}`;
  const [r] = await db.execute(sql`select ${creatorJson(sql`me.user_id`)} as creator, me.bio from profiles me where me.user_id = ${ownerId} and ${by} and ${gate}`) as unknown as { creator: Parameters<typeof toCreator>[0]; bio: string }[];
  return r ? { ...toCreator(r.creator), bio: r.bio } : null;
}

export const STALE = 'This changed in another tab. Reload the page and save again.';
/** 화면이 읽어 둔 판(updated_at을 글자 그대로)과 같은 행만 고치고 지운다 — 두 탭에서 고칠 때 나중 것이 먼저 것을 덮지 않게 */
export const unchanged = (updatedAt: AnyColumn, version: string) => sql`${updatedAt}::text = ${version}`;
/** 지울 때 그 대상의 짧은 주소도 (target_id에는 FK가 없다) */
export const dropShortLink = (tx: Pick<typeof db, 'execute'>, kind: 'series' | 'exhibition', id: string) =>
  tx.execute(sql`delete from short_links where target_kind = ${kind} and target_id = ${id}`);
