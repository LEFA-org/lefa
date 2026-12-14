// 작품의 Build Log(진행 글 = posts.kind 'progress') 사진 (실물 창작자 P1 · D16): Media New의 "Build Log photos (n)" · 편집기의 "Choose photos"가 읽는다.
// 규칙
//  - 초안(visibility 'draft') 글은 뺀다 — 작품 페이지 Build Log 탭(postsForProject)과 같다
//  - 내 작품만 (남의 작품 · 없는 작품은 null — 있는지도 드러내지 않는다). 숨긴(hidden_at) · 운영자가 가린(moderation) 글의 사진은 뺀다
//  - 글 날짜순(오래된 것부터), 같은 글 안에서는 글에 놓인 순서. 날짜 = 가져온 글이면 원래 올린 날(origin.postedAt), 아니면 Lefa에 쓴 날 — YYYY-MM-DD, PHYSICAL_CONFIG.dateTimeZone(한국 기준, TBD) 시간대의 날짜. EXIF는 읽지 않는다 (올릴 때 이미 지웠다)
//  - 사진은 복사하지 않고 같은 media를 가리킨다 (media_project_assets 행 meta { from: 'buildlog', date }, uploaded 없음 → 프로젝트를 지워도 원본은 남는다)
//  - 한 번에 쓰는 사진은 PHYSICAL_CONFIG.maxPhotos까지 (한 장면의 한도 — 장면 수 한도와 별개)
import { sql } from 'drizzle-orm';
import { mediaProjectAssets } from '@lefa/db';
import { db } from './db';
import { PHYSICAL_CONFIG } from './media-physical-p1-config';
import { isDay } from './media-scene/photo-sequence';
import { mediaUrl } from './storage';
import { studioWork } from './visibility';

type Exec = Pick<typeof db, 'execute'>;
type Row = Record<string, unknown>;
export const BUILDLOG_MAX = PHYSICAL_CONFIG.maxPhotos;
export type BuildLogPhoto = { mediaId: string; url: string; date: string; postId: string; width: number | null; height: number | null; bytes: number };
export type BuildLogList = {
  /** 날짜순 사진 (숨긴 · 가린 글 제외, 한도 없이 전부 — 고르는 화면이 한도 밖을 잠근다) */
  photos: BuildLogPhoto[];
  /** 진행 글 수 (사진이 없는 글도 센다) · 작품 자체 사진 수 (진행 글이 없을 때 대신 쓰는 것) */
  posts: number; workPhotos: number;
};

/** 진행 글 사진의 행 (날짜순). ids를 주면 그 media만 */
async function rows(userId: string, workId: string, x: Exec, ids?: string[]): Promise<BuildLogPhoto[]> {
  const only = ids ? sql`and m.id in (${sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `)})` : sql``;
  const r = await x.execute(sql`
    select m.id as media_id, m.storage_key, m.width, m.height, m.bytes, po.id as post_id,
      to_char((coalesce(nullif(po.origin->>'postedAt', '')::timestamptz, po.created_at) at time zone ${PHYSICAL_CONFIG.dateTimeZone})::date, 'YYYY-MM-DD') as day
    from posts po join post_media pm on pm.post_id = po.id join media m on m.id = pm.media_id
    where po.project_id = ${workId} and po.author_id = ${userId} and po.kind = 'progress' and po.hidden_at is null and po.moderation is null and po.visibility <> 'draft' and m.kind = 'image' ${only}
    order by coalesce(nullif(po.origin->>'postedAt', '')::timestamptz, po.created_at), po.created_at, pm.position, m.id`) as unknown as Row[];
  const seen = new Set<string>();
  return r.flatMap((a) => {
    const id = a.media_id as string; if (seen.has(id)) return []; seen.add(id); // 같은 사진이 두 글에 있어도 한 번
    const day = a.day as string; if (!isDay(day)) return [];
    return [{ mediaId: id, url: mediaUrl(a.storage_key as string), date: day, postId: a.post_id as string, width: (a.width as number | null) ?? null, height: (a.height as number | null) ?? null, bytes: Number(a.bytes) }];
  });
}

/** 내 작품의 Build Log 사진. 내 작품이 아니면(남의 것 · 없는 것) null */
export async function buildLogPhotos(userId: string, workId: string, x: Exec = db): Promise<BuildLogList | null> {
  const [w] = await x.execute(sql`select pr.id,
      (select count(*)::int from posts po where po.project_id = pr.id and po.author_id = ${userId} and po.kind = 'progress' and po.hidden_at is null and po.moderation is null and po.visibility <> 'draft') as posts,
      (select count(*)::int from project_media pm join media m on m.id = pm.media_id where pm.project_id = pr.id and m.kind = 'image') as work_photos
    from projects pr where pr.id = ${workId} and pr.owner_id = ${userId} and ${studioWork()}`) as unknown as Row[];
  if (!w) return null;
  return { photos: await rows(userId, workId, x), posts: w.posts as number, workPhotos: w.work_photos as number };
}

/** 내 작품의 Build Log 사진 수 (숨긴 · 가린 글 제외) — 작품 페이지의 "Make a progress video" 입구를 그릴지만 알면 되니 사진 행을 읽지 않고 센다 */
export async function buildLogPhotoCount(userId: string, workId: string, x: Exec = db): Promise<number> {
  const [r] = await x.execute(sql`select count(distinct m.id)::int as n
    from posts po join post_media pm on pm.post_id = po.id join media m on m.id = pm.media_id
    where po.project_id = ${workId} and po.author_id = ${userId} and po.kind = 'progress' and po.hidden_at is null and po.moderation is null and po.visibility <> 'draft' and m.kind = 'image'`) as unknown as { n: number }[];
  return r?.n ?? 0;
}

export type BuildLogChoice = { ok: true; photos: BuildLogPhoto[] } | { ok: false; reason: 'not-found' | 'too-many' | 'unknown' };
/**
 * 고른 사진(media id)을 날짜순으로 돌려준다. 내 작품의 진행 글에 없는(남의 · 숨긴 · 지운) 사진이 하나라도 있으면 거절 — 화면이 고른 것과 다른 것이 담기지 않게.
 * ids = null이면 전부 (한도까지, 모자라지 않게 앞에서부터)
 */
export async function chooseBuildLog(userId: string, workId: string, ids: string[] | null, x: Exec = db): Promise<BuildLogChoice> {
  const [w] = await x.execute(sql`select 1 from projects pr where pr.id = ${workId} and pr.owner_id = ${userId} and ${studioWork()}`) as unknown as Row[];
  if (!w) return { ok: false, reason: 'not-found' };
  if (ids) {
    if (new Set(ids).size !== ids.length) return { ok: false, reason: 'unknown' };
    if (ids.length > BUILDLOG_MAX) return { ok: false, reason: 'too-many' };
    if (!ids.length) return { ok: true, photos: [] };
    const got = await rows(userId, workId, x, ids);
    return got.length === ids.length ? { ok: true, photos: got } : { ok: false, reason: 'unknown' };
  }
  return { ok: true, photos: (await rows(userId, workId, x)).slice(0, BUILDLOG_MAX) };
}

type AssetRow = typeof mediaProjectAssets.$inferInsert;
/** 프로젝트 파일 행: 같은 media를 가리키고(복사 없음) meta에 출처 · 날짜만 둔다 */
export const buildLogAsset = (p: BuildLogPhoto): Omit<AssetRow, 'projectId'> => ({ kind: 'image', name: '', mediaId: p.mediaId, bytes: p.bytes, status: 'ready', meta: { from: 'buildlog', date: p.date } });
