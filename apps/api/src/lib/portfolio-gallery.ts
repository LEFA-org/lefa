// 전시관(A01 · A02)이 읽는 것. 남에게 보이는 것만 모은다: 작품은 projectPublic, 시리즈 · 전시는 visibility = 'public' (링크 공개는 목록에 넣지 않는다).
// 주인이 정지됐는지 · 차단했는지는 부르는 쪽(프로필 로더)이 먼저 본다. 주인의 편집 미리보기도 같은 것을 쓴다 (방문자가 보는 모습)
import { eq, sql, getTableColumns } from 'drizzle-orm';
import { portfolios, type PortfolioContent, type PortfolioFrozen, type ProfileLink, type WebTourContent } from '@lefa/db';
import { exhibitionStatus } from './creator-series-rules';
import { CREATOR_SPACE_LIMITS } from './creator-space-config';
import { db } from './db';
import { today } from './exhibitions';
import { mediaV2On } from './media-v2';
import { byOrder } from './order';
import { liveCover } from './published-media';
import { mediaUrl } from './storage';
import { projectPublic } from './visibility';
import { normalizeContent, type GalleryBase, type GalleryScene } from './portfolio-content';

const L = CREATOR_SPACE_LIMITS.portfolio;
const key = (mediaId: ReturnType<typeof sql>) => sql`(select m.storage_key from media m where m.id = ${mediaId})`;
const url = (k: string | null) => (k ? mediaUrl(k) : null);

export async function portfolioRow(userId: string) {
  // version: 저장 · 게시 요청에 돌려보내는 판 (actions/portfolio)
  const [r] = await db.select({ ...getTableColumns(portfolios), version: sql<string>`${portfolios.updatedAt}::text` }).from(portfolios).where(eq(portfolios.userId, userId));
  return r ?? null;
}

/** 아직 저장한 적 없을 때의 초안: 지금 프로필에 고정한 작품을 대표작 모음으로 */
export const firstDraft = (featuredProjectIds: string[]): PortfolioContent => normalizeContent({ featuredIds: featuredProjectIds });

/** 지금의 프로필 · 공개 시리즈 — 게시할 때 이것을 게시본에 담는다 */
export async function freeze(ownerId: string): Promise<PortfolioFrozen> {
  const [p] = await db.execute(sql`select display_name as name, bio, links from profiles where user_id = ${ownerId}`) as unknown as { name: string; bio: string; links: ProfileLink[] }[];
  const series = await db.execute(sql`select s.id, s.title, s.intro, s.cover_media_id as cover,
      coalesce((select jsonb_agg(sw.project_id order by sw.position, sw.project_id) from series_works sw where sw.series_id = s.id), '[]') as works
    from series s where s.owner_id = ${ownerId} and s.visibility = 'public' order by s.created_at, s.id`) as unknown as PortfolioFrozen['series'];
  return { name: p!.name, bio: p!.bio, links: p!.links, series: [...series] };
}

/** jsonb는 키 순서를 바꾸므로 정해진 순서의 배열로 견준다 */
const frozenKey = (f: PortfolioFrozen) => JSON.stringify([f.name, f.bio, f.links.map((l) => [l.kind, l.label, l.url]), f.series.map((s) => [s.id, s.title, s.intro, s.cover, s.works])]);
/** 게시한 뒤 프로필 · 공개 시리즈가 달라졌는가. 얼려 둔 것이 없는 예전 게시본은 다시 게시하게 한다 */
export const frozenChanged = async (ownerId: string, frozen: PortfolioFrozen | undefined) => !frozen || frozenKey(frozen) !== frozenKey(await freeze(ownerId));

/** frozen = 게시본을 방문자에게 보여 줄 때: 시리즈는 게시할 때의 것. 그래도 지금 공개가 아닌 시리즈 · 작품은 빠진다 */
export async function galleryBase(ownerId: string, order: string[] | undefined, frozen?: PortfolioFrozen): Promise<GalleryBase> {
  const [rows, series, exhibitions] = await Promise.all([
    db.execute(sql`select pr.id, pr.title, pr.description, pr.category, extract(year from pr.published_at)::int as year, ${key(liveCover())} as cover,
        case when pr.permissions->>'viewParts' = 'everyone' then (select rv.part_count from revisions rv where rv.id = pr.current_revision_id) end as parts
      from projects pr where pr.owner_id = ${ownerId} and ${projectPublic()} order by pr.published_at desc nulls last limit ${L.works}`) as unknown as Promise<{ id: string; title: string; description: string; category: string; year: number | null; cover: string | null; parts: number | null }[]>,
    (frozen
      ? db.execute(sql`select s.id, f.value->>'title' as title, f.value->>'intro' as intro, ${key(sql`(f.value->>'cover')::uuid`)} as cover,
          coalesce((select jsonb_agg(jsonb_build_object('key', ${key(liveCover())}) order by w.n) from jsonb_array_elements_text(f.value->'works') with ordinality w(id, n)
            join projects pr on pr.id = w.id::uuid and pr.owner_id = ${ownerId} where ${projectPublic()}), '[]') as works
        from jsonb_array_elements(${JSON.stringify(frozen.series)}::jsonb) with ordinality f(value, n)
          join series s on s.id = (f.value->>'id')::uuid and s.owner_id = ${ownerId} and s.visibility = 'public' order by f.n`)
      : db.execute(sql`select s.id, s.title, s.intro, ${key(sql`s.cover_media_id`)} as cover,
          coalesce((select jsonb_agg(jsonb_build_object('key', ${key(liveCover())}) order by sw.position, sw.project_id) from series_works sw join projects pr on pr.id = sw.project_id
            where sw.series_id = s.id and ${projectPublic()}), '[]') as works
        from series s where s.owner_id = ${ownerId} and s.visibility = 'public' order by s.created_at, s.id`)
    ) as unknown as Promise<{ id: string; title: string; intro: string; cover: string | null; works: { key: string | null }[] }[]>,
    db.execute(sql`select e.id, e.title, e.starts_on::text as starts_on, e.ends_on::text as ends_on, e.venue, e.role, e.mode,
        -- 끝난 '안내만' 관람 페이지는 작품을 내보내지 않으니 수도 알리지 않는다 (lib/exhibitions)
        case when e.mode = 'page' and e.ended_behavior = 'notice' and e.ends_on < ${today()} then 0
          else (select count(*)::int from exhibits x join projects pr on pr.id = x.project_id where x.exhibition_id = e.id and ${projectPublic()}) end as works
      from exhibitions e where e.owner_id = ${ownerId} and e.visibility = 'public' order by e.starts_on desc nulls last, e.created_at desc`) as unknown as Promise<{ id: string; title: string; starts_on: string | null; ends_on: string | null; venue: string; role: string; mode: string; works: number }[]>,
  ]);
  const works = rows.map((r) => ({ id: r.id, title: r.title, description: r.description, category: r.category, year: r.year, parts: r.parts, coverUrl: url(r.cover) }));
  return {
    works: order ? byOrder(works, order) : works,
    latestId: works[0]?.id ?? null,
    scenes: await scenesOf(works.map((w) => w.id)),
    series: series.map((s) => {
      const thumbs = s.works.flatMap((w) => (w.key ? [mediaUrl(w.key)] : []));
      return { id: s.id, title: s.title, intro: s.intro, coverUrl: url(s.cover) ?? thumbs[0] ?? null, works: s.works.length, thumbs: thumbs.slice(0, L.thumbs) };
    }),
    exhibitions: exhibitions.map((e) => ({ id: e.id, title: e.title, startsOn: e.starts_on, venue: e.venue, role: e.role, works: e.works, status: exhibitionStatus(e.starts_on, e.ends_on, today()), page: e.mode === 'page' })),
  };
}

/** 관람 시작 장면: 그 작품에 게시한 웹 투어의 포인트 (게시본의 공개 사본만) */
async function scenesOf(workIds: string[]): Promise<Record<string, GalleryScene[]>> {
  if (!workIds.length || !mediaV2On()) return {};
  const tours = await db.execute(sql`select work_id, published from web_tours where status = 'published' and work_id in (${sql.join(workIds.map((i) => sql`${i}::uuid`), sql`, `)})`) as unknown as { work_id: string; published: WebTourContent }[];
  const ids = tours.flatMap((t) => t.published.images.map((i) => i.media));
  const keys = new Map(ids.length ? (await db.execute(sql`select id, storage_key from media where id in (${sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `)})`) as unknown as { id: string; storage_key: string }[]).map((m) => [m.id, mediaUrl(m.storage_key)]) : []);
  return Object.fromEntries(tours.map((t) => [t.work_id, t.published.points.map((p) => ({ id: p.id, title: p.title, description: p.description, imageUrl: keys.get(t.published.images[p.image]?.media ?? '') ?? null }))]));
}
