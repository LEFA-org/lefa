import { sql, type SQL } from 'drizzle-orm';
import { db } from './db';
import { mediaUrl } from './storage';
import { projectReachable, studioWork } from './visibility';
import { WORK_FEED } from './studio-feed-config';

// 작품 편집기 "Posts & log" 탭 (work-feed): 이 작품의 사진 · 제작 기록(progress 글) · 게시물(그 밖의 글)을 한 목록에 최신순으로 모은다. 읽기 전용.
// - 주인의 작품만 (남의 작품 · 없는 작품 = null → 404). 글은 글쓴이 = 나 · project_id = 이 작품인 것만 (남이 이 작품에 묶은 글은 나오지 않는다).
// - "남에게 보이는가"는 lib/visibility의 규칙을 그대로 따른다 (postVisible · postPublic · projectReachable · 공개본 갤러리 project_media_published):
//   글은 public이고 운영팀이 숨기지 않은 것만 방문자에게 (followers = 팔로워에게만, private · draft = 아무에게도).
//   작품 페이지의 Build Log(postsForProject)는 작품을 주소로 열 수 있을 때(projectReachable)만 보이므로, 공개 글이어도 작품이 아직 열려 있지 않으면 `waiting`이다.
//   사진은 project_media_published(공개본)에 있고 작품이 열려 있어야 방문자에게 보인다. 아직 아니면 `waiting`.
// - 요약(counts)은 겹치지 않게 나눈다: shown(지금 방문자에게 보임) · waiting(작품을 공개하면 보임) · followersOnly(팔로워에게만) · notShown(초안 · 나만 보기 · 숨김). 넷을 더하면 전체다.
export const FEED_FILTERS = ['all', 'photo', 'log', 'post', 'draft'] as const;
export type FeedFilter = (typeof FEED_FILTERS)[number];
export const feedFilterOf = (v: string | undefined): FeedFilter => (FEED_FILTERS as readonly string[]).includes(v ?? '') ? (v as FeedFilter) : 'all';

export type FeedItem = {
  key: string; kind: 'photo' | 'log' | 'post';
  id: string; at: string; title: string; thumb: string | null;
  /** 글: public · followers · private · draft. 사진: null */
  visibility: 'public' | 'followers' | 'private' | 'draft' | null;
  /** 운영팀이 숨긴 글 */
  hidden: boolean;
  /** 사진: 이 작품의 사진 순서 (1부터) · 표지 여부. 글: null / false */
  position: number | null; cover: boolean;
  /** 사진 줄인데 이미지가 아닌 파일 (영상 · PDF 등 — 사진 탭의 갤러리에 같이 있다). 이름만 'File'로 부른다 */
  file: boolean;
  /** 작품이 공개되면(또는 고친 것을 공개하면) 방문자에게 보이게 될 것 — 지금은 아직 안 보인다 */
  waiting: boolean;
  href: string | null;
};
export type FeedCounts = { photos: number; logs: number; posts: number; drafts: number; shown: number; waiting: number; followersOnly: number; notShown: number };
/** unpublished = 아직 공개 전(초안 · 보관) · private = 공개했지만 나만 보기 · live = 주소로 열 수 있다 */
export type WorkState = 'unpublished' | 'private' | 'live';
export type WorkFeed = { work: { id: string; reachable: boolean; state: WorkState }; filter: FeedFilter; counts: FeedCounts; items: FeedItem[]; total: number; nextOffset: number | null };

type Row = Record<string, unknown>;
const iso = (v: unknown) => new Date(v as string).toISOString();
const isPhotoMime = (m: unknown) => typeof m === 'string' && m.startsWith('image/');

/** 사진 줄 + 글 줄을 한 줄 모양으로 (CTE items). 순서는 at 최신순 */
function itemsCte(ownerId: string, projectId: string): SQL {
  return sql`items as (
    select 'photo'::text as kind, m.id as id, m.created_at as at, ''::text as body, null::text as visibility, false as hidden, m.storage_key as thumb_key, m.mime as mime,
      pm.position as position, (m.id = pr.cover_media_id) as cover,
      not (pp.media_id is not null and ${projectReachable('pr')}) as waiting
    from project_media pm join media m on m.id = pm.media_id join projects pr on pr.id = pm.project_id
      left join project_media_published pp on pp.project_id = pm.project_id and pp.media_id = pm.media_id
    where pm.project_id = ${projectId} and pr.owner_id = ${ownerId}
    union all
    select case when po.kind = 'progress' then 'log' else 'post' end, po.id, coalesce(po.edited_at, po.created_at), po.body, po.visibility::text, (po.hidden_at is not null),
      (select m.storage_key from post_media pmx join media m on m.id = pmx.media_id where pmx.post_id = po.id order by pmx.position limit 1), null::text,
      null::int, false,
      (po.visibility in ('public', 'followers') and po.hidden_at is null and not ${projectReachable('pr')})
    from posts po join projects pr on pr.id = po.project_id
    where po.project_id = ${projectId} and po.author_id = ${ownerId} and pr.owner_id = ${ownerId}
  )`;
}
const filterSql = (f: FeedFilter): SQL => f === 'photo' ? sql`kind = 'photo'` : f === 'log' ? sql`kind = 'log'` : f === 'post' ? sql`kind = 'post'` : f === 'draft' ? sql`visibility = 'draft'` : sql`true`;

export async function workFeed(ownerId: string, projectId: string, o: { filter?: string; offset?: string } = {}): Promise<WorkFeed | null> {
  if (!/^[0-9a-f-]{36}$/.test(projectId)) return null;
  const [work] = await db.execute(sql`select pr.id, pr.status::text as status, pr.visibility::text as visibility, ${projectReachable('pr')} as reachable from projects pr where pr.id = ${projectId} and pr.owner_id = ${ownerId} and ${studioWork('pr')}`) as unknown as Row[];
  if (!work) return null;
  const filter = feedFilterOf(o.filter);
  const asked = Math.floor(Number(o.offset ?? 0));
  const offset = Number.isFinite(asked) ? Math.min(Math.max(asked, 0), WORK_FEED.maxOffset) : 0;
  const [rows, [c]] = await Promise.all([
    db.execute(sql`with ${itemsCte(ownerId, projectId)} select *, count(*) over ()::int as total from items where ${filterSql(filter)} order by at desc, id limit ${WORK_FEED.pageSize} offset ${offset}`) as unknown as Promise<Row[]>,
    db.execute(sql`with ${itemsCte(ownerId, projectId)} select
        count(*) filter (where kind = 'photo')::int as photos, count(*) filter (where kind = 'log')::int as logs, count(*) filter (where kind = 'post')::int as posts,
        count(*) filter (where visibility = 'draft')::int as drafts,
        count(*) filter (where (kind = 'photo' or visibility = 'public') and not hidden and not waiting)::int as shown,
        count(*) filter (where (kind = 'photo' or visibility = 'public') and not hidden and waiting)::int as waiting,
        count(*) filter (where visibility = 'followers' and not hidden)::int as followers_only,
        count(*) filter (where hidden or visibility in ('draft', 'private'))::int as not_shown from items`) as unknown as Promise<Row[]>,
  ]);
  const counts: FeedCounts = { photos: c!.photos as number, logs: c!.logs as number, posts: c!.posts as number, drafts: c!.drafts as number, shown: c!.shown as number, waiting: c!.waiting as number, followersOnly: c!.followers_only as number, notShown: c!.not_shown as number };
  const items: FeedItem[] = rows.map((r) => {
    const kind = r.kind as FeedItem['kind'];
    const position = r.position === null ? null : (r.position as number) + 1;
    return {
      key: `${kind}:${r.id as string}`, kind, id: r.id as string, at: iso(r.at),
      title: kind === 'photo' ? '' : (r.body as string).split('\n')[0]!.trim(),
      thumb: r.thumb_key && (kind !== 'photo' || isPhotoMime(r.mime)) ? mediaUrl(r.thumb_key as string) : null,
      visibility: r.visibility as FeedItem['visibility'], hidden: !!r.hidden, position, cover: !!r.cover, file: kind === 'photo' && !isPhotoMime(r.mime), waiting: !!r.waiting,
      href: kind === 'photo' ? null : `/studio/posts/${r.id as string}`,
    };
  });
  const total = rows[0] ? (rows[0].total as number) : 0;
  return { work: { id: projectId, reachable: !!work.reachable, state: work.reachable ? 'live' : work.status === 'published' && work.visibility === 'private' ? 'private' : 'unpublished' }, filter, counts, items, total, nextOffset: offset + items.length < total ? offset + items.length : null };
}
