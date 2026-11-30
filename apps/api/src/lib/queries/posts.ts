import { sql } from 'drizzle-orm';
import type { ImportOrigin } from '@lefa/db';
import { db } from '../db';
import type { FeedPostData } from '../view';
import { liveCover } from '../published-media';
import { creatorJson, mediaJson, postVisible, toCreator, toMedia } from './shared';

export type FeedTab = 'for-you' | 'following' | 'trending';

const postSelect = (viewerId: string | null) => sql`
  select po.id, po.kind, po.body, po.created_at, po.edited_at, po.origin,
    ${creatorJson(sql`po.author_id`)} as author,
    coalesce((select jsonb_agg(${mediaJson(sql`pm.media_id`)} order by pm.position) from post_media pm where pm.post_id = po.id), '[]') as media,
    case when pr.id is null then null else jsonb_build_object('id', pr.id, 'title', pr.title, 'kind', pr.kind, 'cover', ${mediaJson(liveCover())},
      'partCount', (select part_count from revisions where id = pr.current_revision_id)) end as project,
    case when rv.id is null then null else jsonb_build_object('id', rv.id, 'number', rv.number, 'label', rv.label, 'status', rv.status, 'capabilities', rv.capabilities,
      'isCurrent', rv.id = pr.current_revision_id) end as revision,
    (select count(*)::int from likes l where l.post_id = po.id) as likes,
    (select count(*)::int from comments c where c.target_kind = 'post' and c.target_id = po.id and c.deleted_at is null) as comments,
    ${viewerId ? sql`exists (select 1 from likes l where l.post_id = po.id and l.user_id = ${viewerId})` : sql`false`} as liked,
    ${viewerId ? sql`exists (select 1 from saves s where s.target_kind = 'post' and s.target_id = po.id and s.user_id = ${viewerId})` : sql`false`} as saved,
    ${viewerId ? sql`exists (select 1 from follows f where f.follower_id = ${viewerId} and f.followee_id = po.author_id)` : sql`false`} as author_followed,
    (select jsonb_build_object('author', coalesce(p.handle, p.display_name), 'body', c.body) from comments c join profiles p on p.user_id = c.author_id
      where c.target_kind = 'post' and c.target_id = po.id and c.parent_id is null and c.deleted_at is null order by c.created_at limit 1) as top_comment
  from posts po
  left join projects pr on pr.id = po.project_id
  left join revisions rv on rv.id = po.revision_id`;

type Row = Record<string, unknown>;
/** 화면에 보일 원래 출처 — 내 파일에서 온 것은 "다른 곳에 올린 글"이 아니니 보이지 않는다 */
const originView = (o: ImportOrigin | null): FeedPostData['origin'] => (o && o.provider !== 'files' ? { provider: o.provider, url: o.url, postedAt: o.postedAt, account: o.account } : null);
function toPost(r: Row): FeedPostData {
  const rev = r.revision as FeedPostData['revision'];
  const project = r.project as (Omit<NonNullable<FeedPostData['project']>, 'cover'> & { cover: Parameters<typeof toMedia>[0] }) | null;
  return {
    id: r.id as string, kind: r.kind as FeedPostData['kind'], body: r.body as string,
    createdAt: new Date(r.created_at as string).toISOString(), editedAt: r.edited_at ? new Date(r.edited_at as string).toISOString() : null,
    origin: originView(r.origin as ImportOrigin | null),
    author: toCreator(r.author as Parameters<typeof toCreator>[0]),
    media: (r.media as Parameters<typeof toMedia>[0][]).map((m) => toMedia(m)!).filter(Boolean),
    project: project ? { ...project, cover: toMedia(project.cover) } : null,
    revision: rev, has3d: !!(rev && rev.status === 'ready' && rev.capabilities?.view3d),
    likes: r.likes as number, comments: r.comments as number, liked: r.liked as boolean, saved: r.saved as boolean, authorFollowed: r.author_followed as boolean,
    topComment: r.top_comment as FeedPostData['topComment'],
  };
}

export async function feedPosts(viewerId: string | null, tab: FeedTab, limit = 20, before?: string): Promise<FeedPostData[]> {
  const where = [postVisible(viewerId), sql`po.visibility <> 'draft'`];
  if (tab === 'following') {
    if (!viewerId) return [];
    where.push(sql`exists (select 1 from follows f where f.follower_id = ${viewerId} and f.followee_id = po.author_id)`);
  }
  if (before) where.push(sql`po.created_at < ${before}`);
  const order = tab === 'trending'
    ? sql`((select count(*) from likes l where l.post_id = po.id) + 1) / power(extract(epoch from (now() - po.created_at)) / 3600 + 2, 1.2) desc`
    : sql`po.created_at desc`;
  const rows = await db.execute(sql`${postSelect(viewerId)} where ${sql.join(where, sql` and `)} order by ${order} limit ${limit}`);
  return (rows as unknown as Row[]).map(toPost);
}

export type FeedFilters = { kind?: 'progress' | 'showcase' | 'general'; has3d?: boolean; category?: string };

/** 피드 거르기 (Explore의 필터 단추) — 글 종류 · 3D가 붙은 글 · 프로젝트 분류 */
export async function feedPostsFiltered(viewerId: string | null, tab: FeedTab, f: FeedFilters, limit = 20): Promise<FeedPostData[]> {
  if (!f.kind && !f.has3d && !f.category) return feedPosts(viewerId, tab, limit);
  const where = [postVisible(viewerId), sql`po.visibility <> 'draft'`];
  if (tab === 'following') {
    if (!viewerId) return [];
    where.push(sql`exists (select 1 from follows f where f.follower_id = ${viewerId} and f.followee_id = po.author_id)`);
  }
  if (f.kind) where.push(sql`po.kind = ${f.kind}`);
  if (f.has3d) where.push(sql`exists (select 1 from revisions r where r.id = po.revision_id and r.status = 'ready')`);
  if (f.category) where.push(sql`exists (select 1 from projects pr where pr.id = po.project_id and pr.category = ${f.category})`);
  const order = tab === 'trending'
    ? sql`((select count(*) from likes l where l.post_id = po.id) + 1) / power(extract(epoch from (now() - po.created_at)) / 3600 + 2, 1.2) desc`
    : sql`po.created_at desc`;
  const rows = await db.execute(sql`${postSelect(viewerId)} where ${sql.join(where, sql` and `)} order by ${order} limit ${limit}`);
  return (rows as unknown as Row[]).map(toPost);
}

export async function postById(viewerId: string | null, id: string): Promise<FeedPostData | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const rows = await db.execute(sql`${postSelect(viewerId)} where po.id = ${id} and ${postVisible(viewerId)} limit 1`);
  const r = (rows as unknown as Row[])[0];
  return r ? toPost(r) : null;
}

export async function postsByAuthor(viewerId: string | null, authorId: string, limit = 30): Promise<FeedPostData[]> {
  const rows = await db.execute(sql`${postSelect(viewerId)} where po.author_id = ${authorId} and ${postVisible(viewerId)} and po.visibility <> 'draft' order by po.created_at desc limit ${limit}`);
  return (rows as unknown as Row[]).map(toPost);
}

/** Build Log: 가져온 글은 원래 올린 날짜 자리에 (06-18) */
export async function postsForProject(viewerId: string | null, projectId: string): Promise<FeedPostData[]> {
  const rows = await db.execute(sql`${postSelect(viewerId)} where po.project_id = ${projectId} and ${postVisible(viewerId)} and po.visibility <> 'draft'
    order by coalesce((po.origin->>'postedAt')::timestamptz, po.created_at) desc`);
  return (rows as unknown as Row[]).map(toPost);
}

export async function searchPosts(viewerId: string | null, q: string, limit = 30): Promise<FeedPostData[]> {
  const like = `%${q.replace(/[%_]/g, '')}%`;
  const rows = await db.execute(sql`${postSelect(viewerId)} where ${postVisible(viewerId)} and po.visibility <> 'draft' and (po.body ilike ${like} or pr.title ilike ${like}) order by po.created_at desc limit ${limit}`);
  return (rows as unknown as Row[]).map(toPost);
}

/** 검색 결과 수 (글) */
export async function searchPostCount(viewerId: string | null, q: string): Promise<number> {
  const like = `%${q.replace(/[%_]/g, '')}%`;
  const rows = await db.execute(sql`select count(*)::int as n from posts po left join projects pr on pr.id = po.project_id where ${postVisible(viewerId)} and po.visibility <> 'draft' and (po.body ilike ${like} or pr.title ilike ${like})`);
  return ((rows as unknown as Row[])[0]?.n as number) ?? 0;
}

export async function savedPosts(userId: string): Promise<FeedPostData[]> {
  const rows = await db.execute(sql`${postSelect(userId)} join saves sv on sv.target_kind = 'post' and sv.target_id = po.id and sv.user_id = ${userId}
    where ${postVisible(userId)} order by sv.created_at desc limit 100`);
  return (rows as unknown as Row[]).map(toPost);
}
