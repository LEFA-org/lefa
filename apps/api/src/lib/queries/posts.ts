import { sql, type SQL } from 'drizzle-orm';
import type { ImportOrigin } from '@lefa/db';
import { db } from '../db';
import type { FeedPostData } from '../view';
import { liveCover } from '../published-media';
import { creatorJson, mediaJson, postVisible, projectListedFor, toCreator, toMedia } from './shared';
import { projectChosen, projectListed, projectPublic } from '../visibility';

export type FeedTab = 'for-you' | 'following' | 'trending' | 'latest';

const postSelect = (viewerId: string | null) => sql`
  select po.id, po.kind, po.body, po.created_at, po.edited_at, po.origin,
    ${creatorJson(sql`po.author_id`)} as author,
    coalesce((select jsonb_agg(${mediaJson(sql`pm.media_id`)} order by pm.position) from post_media pm where pm.post_id = po.id), '[]') as media,
    case when pr.id is null or not (${projectListed()}${viewerId ? sql` or (pr.owner_id = ${viewerId} and ${projectChosen()})` : sql``}) then null else jsonb_build_object('id', pr.id, 'title', pr.title, 'kind', pr.kind, 'cover', ${mediaJson(liveCover())},
      'partCount', (select part_count from revisions where id = pr.current_revision_id), 'edges', case when pr.showcase->>'edges' in ('off', 'thin', 'bold') then pr.showcase->>'edges' else 'thin' end) end as project,
    case when rv.id is null then null else jsonb_build_object('id', rv.id, 'number', rv.number, 'label', rv.label, 'status', rv.status, 'capabilities', rv.capabilities,
      'isCurrent', rv.id = pr.current_revision_id, 'camera', coalesce(po.preset->'camera', rv.camera)) end as revision,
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

/**
 * 피드 노출 기준 (03-09, docs/discovery.md):
 *  - Following: 팔로우한 사람의 글, 최신순
 *  - Trending: 반응(좋아요 + 댓글×2 + 저장×3)을 시간으로 나눈 점수 — 새 글이 빨리 올라온다
 *  - For you: Trending 점수에 팔로우한 사람 ×2, 같은 사람은 한 화면에 두 개까지(다양성). 반응 · 팔로우가 없는 새 사람(콜드 스타트)은
 *    지난 7일의 반응 순으로 시작한다
 * 추천(For you · Trending)에서는 숨긴 것 · 정지된 사람 · 비공개 · 차단 외에, 검토를 기다리는 신고가 3건 이상인 글과 내가 신고한 글도 뺀다
 */
export type FeedFilters = { kind?: 'progress' | 'showcase' | 'general'; has3d?: boolean; category?: string; topic?: string; made?: string };
const engagement = sql`((select count(*) from likes l where l.post_id = po.id)
  + 2 * (select count(*) from comments c where c.target_kind = 'post' and c.target_id = po.id and c.deleted_at is null and c.hidden_at is null)
  + 3 * (select count(*) from saves sv where sv.target_kind = 'post' and sv.target_id = po.id))`;
const ageHours = sql`(extract(epoch from (now() - po.created_at)) / 3600)`;
export const FEED_RULES = { pendingReports: 3, perAuthor: 2, coldDays: 7, followedBoost: 2, interestBoost: 2 } as const;

/** 이 사람의 관심 분류 (가입 때 · 설정에서 고른 것) */
export async function interestsOf(viewerId: string | null): Promise<string[]> {
  if (!viewerId) return [];
  const [r] = await db.execute(sql`select interests from profiles where user_id = ${viewerId}`) as unknown as { interests: string[] | null }[];
  return r?.interests ?? [];
}
/** 관심 분류의 작품이면 boost배, 아니면 1 — 프로젝트 분류를 보는 식(project)을 받는다 */
export const interestFactor = (interests: string[], category: SQL) => (interests.length
  ? sql`(case when ${category} in (${sql.join(interests.map((c) => sql`${c}`), sql`, `)}) then ${FEED_RULES.interestBoost} else 1 end)`
  : sql`1`);

export async function feedPostsFiltered(viewerId: string | null, tab: FeedTab, f: FeedFilters = {}, limit = 20): Promise<FeedPostData[]> {
  const where = [postVisible(viewerId), sql`po.visibility <> 'draft'`];
  if (tab === 'following') {
    if (!viewerId) return [];
    where.push(sql`exists (select 1 from follows f where f.follower_id = ${viewerId} and f.followee_id = po.author_id)`);
  } else {
    where.push(sql`(select count(*) from reports r where r.target_kind = 'post' and r.target_id = po.id and r.status in ('open', 'reviewing')) < ${FEED_RULES.pendingReports}`);
    if (viewerId) where.push(sql`not exists (select 1 from reports r where r.reporter_id = ${viewerId} and r.target_kind = 'post' and r.target_id = po.id)`);
  }
  if (f.kind) where.push(sql`po.kind = ${f.kind}`);
  if (f.has3d) where.push(sql`exists (select 1 from revisions r where r.id = po.revision_id and r.status = 'ready')`);
  if (f.category) where.push(sql`exists (select 1 from projects pr where pr.id = po.project_id and pr.category = ${f.category})`);
  // 주제 · 제작 방식 (E01): 지금 목록에 나오는 작품의 것만 본다 — 비공개 작품의 값으로는 걸리지 않는다
  if (f.topic || f.made) where.push(sql`exists (select 1 from projects pr where pr.id = po.project_id and ${projectPublic()}
    ${f.topic ? sql`and ${f.topic} = any(pr.topics)` : sql``} ${f.made ? sql`and pr.production_method = ${f.made}` : sql``})`);
  if (tab === 'following' || tab === 'latest') {
    const rows = await db.execute(sql`${postSelect(viewerId)} where ${sql.join(where, sql` and `)} order by po.created_at desc limit ${limit}`);
    return (rows as unknown as Row[]).map(toPost);
  }
  const trending = sql`(${engagement} + 1) / power(${ageHours} + 2, 1.2)`;
  let score = trending; let cold = false;
  if (tab === 'for-you') {
    const [[warm], interests] = await Promise.all([
      viewerId ? db.execute(sql`select exists (select 1 from follows where follower_id = ${viewerId}) or exists (select 1 from likes where user_id = ${viewerId}) as warm`) as unknown as Promise<{ warm: boolean }[]> : Promise.resolve([{ warm: false }]),
      interestsOf(viewerId),
    ]);
    // 관심 분류의 프로젝트에 딸린 글은 boost배 (처음 온 사람도 — 가입 때 고른 것)
    const liked = interestFactor(interests, sql`(select pr.category from projects pr where pr.id = po.project_id)`);
    if (warm?.warm) score = sql`${trending} * (case when exists (select 1 from follows f where f.follower_id = ${viewerId} and f.followee_id = po.author_id) then ${FEED_RULES.followedBoost} else 1 end) * ${liked}`;
    else { cold = true; score = sql`${trending} * ${liked}`; where.push(sql`po.created_at > now() - make_interval(days => ${FEED_RULES.coldDays})`); }
  }
  // 다양성: 넉넉히 뽑아 같은 사람은 두 개까지 (For you)
  const rows = await db.execute(sql`${postSelect(viewerId)} where ${sql.join(where, sql` and `)} order by ${score} desc, po.created_at desc limit ${tab === 'for-you' ? limit * 3 : limit}`);
  // 프로필이 없는 작성자(지운 계정의 남은 행)는 건너뛴다
  let posts = (rows as unknown as Row[]).filter((r) => r.author).map(toPost);
  if (tab === 'for-you') {
    const per = new Map<string, number>();
    posts = posts.filter((p) => { const n = (per.get(p.author.id) ?? 0) + 1; per.set(p.author.id, n); return n <= FEED_RULES.perAuthor; }).slice(0, limit);
    // 새 사람의 첫 화면이 비지 않게: 7일 안에 글이 모자라면 기간 없이 채운다
    if (cold && posts.length < limit) {
      const seen = new Set(posts.map((p) => p.id));
      const more = await db.execute(sql`${postSelect(viewerId)} where ${sql.join(where.slice(0, -1), sql` and `)} order by ${trending} desc limit ${limit * 3}`);
      for (const p of (more as unknown as Row[]).filter((r) => r.author).map(toPost)) {
        if (posts.length >= limit) break;
        const n = (per.get(p.author.id) ?? 0) + 1;
        if (seen.has(p.id) || n > FEED_RULES.perAuthor) continue;
        per.set(p.author.id, n); posts.push(p);
      }
    }
  }
  return posts;
}

/** 필터 없는 피드 (예전 이름) */
export const feedPosts = (viewerId: string | null, tab: FeedTab, limit = 20) => feedPostsFiltered(viewerId, tab, {}, limit);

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

/** 글의 본문, 또는 딸린 작품의 제목 — 제목은 그 작품을 목록에서 볼 수 있는 사람만 (숨은 작품 제목을 검색으로 알아낼 수 없게) */
const postMatches = (viewerId: string | null, like: string) => sql`(po.body ilike ${like} or (pr.title ilike ${like} and ${projectListedFor(viewerId)}))`;

export async function searchPosts(viewerId: string | null, q: string, limit = 30): Promise<FeedPostData[]> {
  const like = `%${q.replace(/[%_]/g, '')}%`;
  const rows = await db.execute(sql`${postSelect(viewerId)} where ${postVisible(viewerId)} and po.visibility <> 'draft' and ${postMatches(viewerId, like)} order by po.created_at desc limit ${limit}`);
  return (rows as unknown as Row[]).map(toPost);
}

/** 검색 결과 수 (글) */
export async function searchPostCount(viewerId: string | null, q: string): Promise<number> {
  const like = `%${q.replace(/[%_]/g, '')}%`;
  const rows = await db.execute(sql`select count(*)::int as n from posts po left join projects pr on pr.id = po.project_id where ${postVisible(viewerId)} and po.visibility <> 'draft' and ${postMatches(viewerId, like)}`);
  return ((rows as unknown as Row[])[0]?.n as number) ?? 0;
}

export async function savedPosts(userId: string): Promise<FeedPostData[]> {
  const rows = await db.execute(sql`${postSelect(userId)} join saves sv on sv.target_kind = 'post' and sv.target_id = po.id and sv.user_id = ${userId}
    where ${postVisible(userId)} order by sv.created_at desc limit 100`);
  return (rows as unknown as Row[]).map(toPost);
}
