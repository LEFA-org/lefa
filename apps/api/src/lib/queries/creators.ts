import { sql } from 'drizzle-orm';
import type { ProfileLink } from '@lefa/db';
import { db } from '../db';
import { foundingBadgeSql } from '../founding-badge';
import { profileLinksFrom } from '../link-policy';
import { mediaUrl } from '../storage';
import { toneFor, type CreatorRef, type MediaRef } from '../view';
import { blockedBetween, postPublic, projectPublic, suspended, toMedia } from './shared';

export type CreatorSummary = CreatorRef & { bio: string; followers: number; projects: number; following: boolean; works: MediaRef[]; topCategory: string | null };
export type CreatorSort = 'recommended' | 'popular' | 'new';

const summarySelect = (viewerId: string | null) => sql`
  select p.user_id as id, p.handle, p.display_name, p.bio, (select storage_key from media where id = p.avatar_media_id) as avatar_key,
    (select count(*)::int from follows f where f.followee_id = p.user_id) as followers,
    (select count(*)::int from projects pr where pr.owner_id = p.user_id and ${projectPublic()}) as projects,
    ${viewerId ? sql`exists (select 1 from follows f where f.follower_id = ${viewerId} and f.followee_id = p.user_id)` : sql`false`} as following,
    coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'key', m.storage_key, 'width', m.width, 'height', m.height, 'kind', m.kind, 'credit', m.credit))
      from (select pr.published_cover_media_id as cid from projects pr where pr.owner_id = p.user_id and ${projectPublic()} and pr.published_cover_media_id is not null order by pr.published_at desc limit 3) c
      join media m on m.id = c.cid), '[]') as works,
    (select category from projects pr where pr.owner_id = p.user_id and ${projectPublic()} and pr.category <> '' group by category order by count(*) desc limit 1) as top_category,
    (select min(u.created_at) from users u where u.id = p.user_id) as joined
  from profiles p`;

type Row = Record<string, unknown>;
const toSummary = (r: Row): CreatorSummary => ({
  id: r.id as string, handle: r.handle as string | null, displayName: r.display_name as string, avatarUrl: r.avatar_key ? mediaUrl(r.avatar_key as string) : null, tone: toneFor(r.id as string),
  bio: r.bio as string, followers: r.followers as number, projects: r.projects as number, following: r.following as boolean,
  works: (r.works as Parameters<typeof toMedia>[0][]).map((m) => toMedia(m)!).filter(Boolean), topCategory: r.top_category as string | null,
});

// 창작자 목록에 나오는 사람: 핸들이 있고, 운영 계정이 아니고, 공개한 프로젝트가 하나 이상
function directoryWhere(viewerId: string | null, q?: string) {
  const where = [sql`p.handle is not null`, sql`not exists (select 1 from users u where u.id = p.user_id and u.role = 'staff')`, sql`not ${suspended(sql`p.user_id`)}`, sql`not p.public_hold`, // 공개 보류한 전시관은 목록 · 검색에 없다
    sql`exists (select 1 from projects pr where pr.owner_id = p.user_id and ${projectPublic()})`];
  if (viewerId && !q) where.push(sql`p.user_id <> ${viewerId}`);
  if (viewerId) where.push(sql`not ${blockedBetween(viewerId, sql`p.user_id`)}`);
  if (q) { const like = `%${q.replace(/[%_]/g, '')}%`; where.push(sql`(p.handle ilike ${like} or p.display_name ilike ${like} or p.bio ilike ${like})`); }
  return sql.join(where, sql` and `);
}

export async function creators(viewerId: string | null, sort: CreatorSort, q?: string, limit = 30): Promise<CreatorSummary[]> {
  const order = sort === 'new' ? sql`joined desc` : sort === 'popular' ? sql`followers desc, projects desc` : sql`(followers + projects * 3) desc, joined desc`;
  const rows = await db.execute(sql`select * from (${summarySelect(viewerId)} where ${directoryWhere(viewerId, q)}) s order by ${order} limit ${limit}`);
  return (rows as unknown as Row[]).map(toSummary);
}

/** 목록에 나오는 창작자 수 (검색어가 있으면 맞는 사람만) */
export async function creatorCount(viewerId: string | null, q?: string): Promise<number> {
  const rows = await db.execute(sql`select count(*)::int as n from profiles p where ${directoryWhere(viewerId, q)}`);
  return ((rows as unknown as Row[])[0]?.n as number) ?? 0;
}

/** blockedByMe: 내가 이 사람을 차단함 · blocksMe: 이 사람이 나를 차단함 (02-06) */
export type Profile = CreatorSummary & { location: string; country: string | null; links: ProfileLink[]; cover: MediaRef | null; posts: number; followingCount: number; isMe: boolean; featuredIds: string[]; blockedByMe: boolean; blocksMe: boolean };

export async function profileByHandle(viewerId: string | null, handle: string): Promise<Profile | null> {
  const isId = handle.startsWith('~');
  const by = isId ? sql`p.user_id::text = ${handle.slice(1)}` : sql`lower(p.handle) = lower(${handle})`;
  // 정지된 사람의 프로필은 본인 말고는 볼 수 없다 (13-04)
  const cond = sql`${by} and (${viewerId ? sql`p.user_id = ${viewerId} or ` : sql``}not ${suspended(sql`p.user_id`)})`;
  const rows = await db.execute(sql`select s.*, p2.location, p2.country, p2.links, p2.featured_project_ids, ${sql`(select jsonb_build_object('id', m.id, 'key', m.storage_key, 'width', m.width, 'height', m.height, 'kind', m.kind, 'credit', m.credit) from media m where m.id = p2.cover_media_id)`} as cover,
      (select count(*)::int from posts po where po.author_id = s.id and ${postPublic()}) as posts,
      (select count(*)::int from follows f where f.follower_id = s.id) as following_count,
      ${viewerId ? sql`exists (select 1 from blocks b where b.blocker_id = ${viewerId} and b.blocked_id = s.id)` : sql`false`} as blocked_by_me,
      ${viewerId ? sql`exists (select 1 from blocks b where b.blocker_id = s.id and b.blocked_id = ${viewerId})` : sql`false`} as blocks_me,
      ${foundingBadgeSql(sql`s.id`)} as founding
    from (${summarySelect(viewerId)} where ${cond}) s join profiles p2 on p2.user_id = s.id limit 1`);
  const r = (rows as unknown as Row[])[0];
  if (!r) return null;
  return { ...toSummary(r), location: r.location as string, country: (r.country as string | null) ?? null, links: profileLinksFrom(r.links, true), cover: toMedia(r.cover as Parameters<typeof toMedia>[0]), posts: r.posts as number, followingCount: r.following_count as number, isMe: viewerId === r.id, featuredIds: (r.featured_project_ids as string[] | null) ?? [], blockedByMe: r.blocked_by_me as boolean, blocksMe: r.blocks_me as boolean, ...(r.founding ? { founding: true } : {}) };
}
