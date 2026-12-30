import { INTEREST_CATEGORIES } from '../categories';
import { sql, type SQL } from 'drizzle-orm';
import { db } from '../db';
import type { ProjectCardData } from '../view';
import { liveCover } from '../published-media';
import { facetWhere, type WorkFacets } from './work-facets';
import { spreadByOwner } from '../spread';
import { FEED_RULES, interestFactor, interestsOf } from './posts';
import { blockedBetween, buildableReady, creatorJson, mediaJson, projectListedFor, projectPublic, projectReachable, toCreator, toMedia } from './shared';

export type GalleryFilters = { category?: string; has3d?: boolean; buildable?: boolean; sort?: 'recommended' | 'recent' | 'popular'; q?: string; ownerId?: string; savedBy?: string; collectionId?: string; order?: string[]; topic?: string; made?: string; facets?: WorkFacets;
  /** R11: 같은 작가가 줄줄이 나오지 않게 순서를 바꾼다 (둘러보기 갤러리) */
  spread?: boolean };
/** spread일 때 순서를 바꿀 후보 수. 보여 주는 수와 상관없이 늘 같아야 '더 보기'에서 앞쪽이 움직이지 않는다 (갤러리는 300점까지 보여 준다). TBD */
export const SPREAD_POOL = 600;

const cardSelect = (viewerId: string | null) => sql`
  select pr.id, pr.title, pr.category, case when ${buildableReady()} then 'buildable' else 'showcase' end as kind, pr.status, pr.visibility, pr.updated_at,
    ${mediaJson(liveCover())} as cover, ${creatorJson(sql`pr.owner_id`)} as owner,
    coalesce((select rv.status = 'ready' and (rv.capabilities->>'view3d')::boolean from revisions rv where rv.id = pr.current_revision_id), false) as has3d,
    ${viewerId ? sql`exists (select 1 from saves s where s.target_kind = 'project' and s.target_id = pr.id and s.user_id = ${viewerId})` : sql`false`} as saved
  from projects pr`;

type Row = Record<string, unknown>;
const toCard = (r: Row): ProjectCardData => ({
  id: r.id as string, title: r.title as string, category: r.category as string, kind: r.kind as ProjectCardData['kind'], status: r.status as string, visibility: r.visibility as ProjectCardData['visibility'],
  updatedAt: new Date(r.updated_at as string).toISOString(),
  cover: toMedia(r.cover as Parameters<typeof toMedia>[0]), owner: toCreator(r.owner as Parameters<typeof toCreator>[0]),
  has3d: r.has3d as boolean, saved: r.saved as boolean,
});

export async function galleryProjects(viewerId: string | null, f: GalleryFilters, limit = 30): Promise<{ items: ProjectCardData[]; total: number }> {
  // 한 사람의 목록(프로필)은 주인에게 자기 것 전부, 저장한 것(내 Library)은 링크 공개도 — 주소를 받아 저장한 것이다. 나머지 목록은 public만
  const where = [f.ownerId ? projectListedFor(viewerId) : f.savedBy ? projectReachable() : projectPublic()];
  if (f.ownerId) where.push(sql`pr.owner_id = ${f.ownerId}`);
  if (viewerId && !f.ownerId) where.push(sql`not ${blockedBetween(viewerId, sql`pr.owner_id`)}`);
  // 추천 · 인기 목록 (03-09): 검토를 기다리는 신고가 3건 이상이거나 내가 신고한 프로젝트는 빼고 보여 준다
  if (!f.ownerId && !f.savedBy && !f.collectionId && !f.q && f.sort !== 'recent') {
    where.push(sql`(select count(*) from reports r where r.target_kind = 'project' and r.target_id = pr.id and r.status in ('open', 'reviewing')) < 3`);
    if (viewerId) where.push(sql`not exists (select 1 from reports r where r.reporter_id = ${viewerId} and r.target_kind = 'project' and r.target_id = pr.id)`);
  }
  if (f.savedBy) where.push(sql`exists (select 1 from saves s where s.target_kind = 'project' and s.target_id = pr.id and s.user_id = ${f.savedBy})`);
  if (f.collectionId) where.push(sql`exists (select 1 from collection_items ci where ci.collection_id = ${f.collectionId} and ci.project_id = pr.id)`);
  if (f.category) where.push(sql`lower(pr.category) = lower(${f.category})`);
  if (f.buildable) where.push(buildableReady());
  if (f.topic) where.push(sql`${f.topic} = any(pr.topics)`);
  if (f.made) where.push(sql`pr.production_method = ${f.made}`);
  if (f.has3d) where.push(sql`exists (select 1 from revisions rv where rv.id = pr.current_revision_id and rv.status = 'ready' and (rv.capabilities->>'view3d')::boolean)`);
  if (f.facets) where.push(...facetWhere(viewerId, f.facets));
  if (f.q) { const like = `%${f.q.replace(/[%_]/g, '')}%`; where.push(sql`(pr.title ilike ${like} or pr.description ilike ${like} or exists (select 1 from unnest(pr.tags) t where t ilike ${like}))`); }
  const popularity = sql`((select count(*) from saves s where s.target_kind = 'project' and s.target_id = pr.id) * 2 + (select count(*) from posts po join likes l on l.post_id = po.id where po.project_id = pr.id))`;
  const order = f.collectionId ? sql`(select added_at from collection_items ci where ci.collection_id = ${f.collectionId} and ci.project_id = pr.id) desc`
    : f.savedBy ? sql`(select created_at from saves s where s.target_kind = 'project' and s.target_id = pr.id and s.user_id = ${f.savedBy}) desc`
    // 프로필 주인이 정한 작품 순서 (Studio › Portfolio): 순서에 없는 것(고정한 것 · 새로 공개한 것)이 앞에 최신순, 그 뒤로 정한 순서
    : f.sort === 'recent' && f.ownerId && f.order?.length ? sql`array_position(${sql`array[${sql.join(f.order.map((id) => sql`${id}::uuid`), sql`, `)}]`}, pr.id) nulls first, coalesce(pr.published_at, pr.updated_at) desc`
    : f.sort === 'recent' ? sql`coalesce(pr.published_at, pr.updated_at) desc`
    : f.sort === 'popular' ? sql`${popularity} desc, pr.published_at desc`
    : sql`(${popularity} + 1) / power(extract(epoch from (now() - coalesce(pr.published_at, pr.updated_at))) / 86400 + 2, 0.8) * ${interestFactor(viewerId ? await interestsOf(viewerId) : [], sql`pr.category`)} desc`;
  const cond = sql.join(where, sql` and `);
  // 최신순은 섞지 않는다
  const rows = f.spread && f.sort !== 'recent' ? await spreadRows(viewerId, cond, order, limit)
    : await db.execute(sql`${cardSelect(viewerId)} where ${cond} order by ${order} limit ${limit}`);
  const [t] = await db.execute(sql`select count(*)::int as n from projects pr where ${cond}`) as unknown as { n: number }[];
  // 프로필이 없는 주인(지운 계정의 남은 행)의 프로젝트는 건너뛴다 — 피드와 같게
  return { items: (rows as unknown as Row[]).filter((r) => r.owner).map(toCard), total: t?.n ?? 0 };
}

/** 순위(id · 주인만)를 먼저 읽어 같은 주인이 둘을 넘겨 잇지 않게 섞은 뒤, 보여 줄 만큼의 카드만 읽는다. 작품은 빼지도 더하지도 않는다 */
async function spreadRows(viewerId: string | null, cond: SQL, order: SQL, limit: number): Promise<Row[]> {
  const ranked = await db.execute(sql`select pr.id, pr.owner_id from projects pr where ${cond} order by ${order}, pr.id limit ${Math.max(limit, SPREAD_POOL)}`) as unknown as { id: string; owner_id: string }[];
  const ids = spreadByOwner(ranked, (r) => r.owner_id, FEED_RULES.perAuthor).slice(0, limit).map((r) => r.id);
  if (!ids.length) return [];
  const rows = await db.execute(sql`${cardSelect(viewerId)} where pr.id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})`) as unknown as Row[];
  const byId = new Map(rows.map((r) => [r.id as string, r]));
  return ids.flatMap((id) => { const r = byId.get(id); return r ? [r] : []; });
}

export async function categories(): Promise<{ name: string; count: number }[]> {
  const rows = await db.execute(sql`select category as name, count(*)::int as count from projects pr where ${projectPublic()} and category <> '' group by category order by count desc, category`) as unknown as { name: string; count: number }[];
  // 작품이 모자라도 고를 수 있게: 쓰인 분류가 앞(많은 순), 기본 분류 중 아직 안 쓰인 것을 뒤에 (수 0)
  const used = new Set(rows.map((r) => r.name));
  return [...rows, ...INTEREST_CATEGORIES.filter((c) => !used.has(c)).map((name) => ({ name, count: 0 }))];
}

/** 고른 순서대로 카드 (프로필의 Featured). 볼 수 없는 것은 빠진다 */
export async function projectCardsByIds(viewerId: string | null, ids: string[]): Promise<ProjectCardData[]> {
  const valid = ids.filter((id) => /^[0-9a-f-]{36}$/.test(id));
  if (!valid.length) return [];
  const rows = await db.execute(sql`${cardSelect(viewerId)} where pr.id in (${sql.join(valid.map((id) => sql`${id}::uuid`), sql`, `)}) and ${projectPublic()}`);
  const byId = new Map((rows as unknown as Row[]).map((r) => [r.id as string, toCard(r)]));
  return valid.map((id) => byId.get(id)).filter((c): c is ProjectCardData => !!c);
}

/** 프로필 머리 배경이 없을 때 쓸 사진: 가장 최근에 공개한 프로젝트 표지 */
export async function latestCover(ownerId: string): Promise<ProjectCardData['cover']> {
  const rows = await db.execute(sql`select ${mediaJson(sql`pr.published_cover_media_id`)} as cover from projects pr where pr.owner_id = ${ownerId} and ${projectPublic()} and pr.published_cover_media_id is not null order by pr.published_at desc nulls last limit 1`);
  return toMedia((rows as unknown as Row[])[0]?.cover as Parameters<typeof toMedia>[0]);
}
