// 검색의 시리즈 · 전시 (E02, CREATOR_SPACE_ENABLED): 전체 공개만. 비공개 · 링크 공개는 검색에 나오지 않고, 전시는 관람 페이지만.
// 정지된 작가 · 차단한 사이도 나오지 않는다. 담긴 작품 수 · 표지는 지금 공개된 작품에서만
import { sql, type SQL } from 'drizzle-orm';
import { exhibitionStatus, type ExhibitionStatus } from '../creator-series-rules';
import { db } from '../db';
import { today } from '../exhibitions';
import { mediaUrl } from '../storage';
import { profileHref, type CreatorRef } from '../view';
import { blockedBetween, profileHeld, projectPublic, suspended } from '../visibility';
import { creatorJson, toCreator } from './shared';

const like = (q: string) => `%${q.replace(/[%_\\]/g, '')}%`;
const shown = (viewerId: string | null, owner: SQL) => sql`exists (select 1 from profiles me where me.user_id = ${owner}) and not ${suspended(owner)} and not ${profileHeld(owner)}${viewerId ? sql` and not ${blockedBetween(viewerId, owner)}` : sql``}`;
/** 담긴 작품 중 지금 공개된 것의 첫 표지 */
const firstCover = (join: SQL, owner: SQL) => sql`(select cm.storage_key from ${join} join media cm on cm.id = pr.published_cover_media_id where pr.owner_id = ${owner} and ${projectPublic()} order by x.position limit 1)`;

export type SearchSeries = { id: string; title: string; href: string; creator: CreatorRef; works: number; cover: string | null };
export type SearchExhibition = { id: string; title: string; href: string; creator: CreatorRef; startsOn: string | null; endsOn: string | null; venue: string; status: ExhibitionStatus | null; cover: string | null };

// 지금 공개된 작품이 하나도 없는 시리즈는 내지 않는다
const seriesWhere = (viewerId: string | null, q: string) => sql`s.visibility = 'public' and ${shown(viewerId, sql`s.owner_id`)}
  and exists (select 1 from series_works x join projects pr on pr.id = x.project_id where x.series_id = s.id and pr.owner_id = s.owner_id and ${projectPublic()})
  and (s.title ilike ${like(q)} or s.intro ilike ${like(q)} or s.world ilike ${like(q)})`;
// 끝난 뒤 '안내만'인 전시는 소개가 나가지 않으니 소개로는 찾지 않는다 (찾아지면 감춘 글을 짐작할 수 있다)
const closed = () => sql`(e.ended_behavior = 'notice' and e.ends_on is not null and e.ends_on < ${today()}::date)`;
const exhibitionWhere = (viewerId: string | null, q: string) => sql`e.visibility = 'public' and e.mode = 'page' and ${shown(viewerId, sql`e.owner_id`)}
  and (e.title ilike ${like(q)} or e.venue ilike ${like(q)} or (not ${closed()} and e.intro ilike ${like(q)}))`;

const count = async (from: SQL) => ((await db.execute(sql`select count(*)::int as n from ${from}`)) as unknown as { n: number }[])[0]!.n;
export const searchSeriesCount = (viewerId: string | null, q: string) => count(sql`series s where ${seriesWhere(viewerId, q)}`);
export const searchExhibitionCount = (viewerId: string | null, q: string) => count(sql`exhibitions e where ${exhibitionWhere(viewerId, q)}`);

export async function searchSeries(viewerId: string | null, q: string, limit = 40): Promise<SearchSeries[]> {
  const rows = await db.execute(sql`select s.id, s.title, ${creatorJson(sql`s.owner_id`)} as creator,
      (select count(*)::int from series_works x join projects pr on pr.id = x.project_id where x.series_id = s.id and pr.owner_id = s.owner_id and ${projectPublic()}) as works,
      coalesce((select m.storage_key from media m where m.id = s.cover_media_id and m.owner_id = s.owner_id), ${firstCover(sql`series_works x join projects pr on pr.id = x.project_id and x.series_id = s.id`, sql`s.owner_id`)}) as cover
    from series s where ${seriesWhere(viewerId, q)} order by s.updated_at desc, s.id limit ${limit}`) as unknown as { id: string; title: string; creator: Parameters<typeof toCreator>[0]; works: number; cover: string | null }[];
  return [...rows].map((r) => {
    const creator = toCreator(r.creator);
    return { id: r.id, title: r.title, href: `${profileHref(creator)}/series/${r.id}`, creator, works: r.works, cover: r.cover ? mediaUrl(r.cover) : null };
  });
}

export async function searchExhibitions(viewerId: string | null, q: string, limit = 40): Promise<SearchExhibition[]> {
  const rows = await db.execute(sql`select e.id, e.title, e.venue, e.starts_on::text as starts_on, e.ends_on::text as ends_on, ${creatorJson(sql`e.owner_id`)} as creator,
      case when ${closed()} then null else coalesce((select m.storage_key from media m where m.id = e.photo_media_ids[1] and m.owner_id = e.owner_id),
        ${firstCover(sql`exhibits x join projects pr on pr.id = x.project_id and x.exhibition_id = e.id`, sql`e.owner_id`)}) end as cover
    from exhibitions e where ${exhibitionWhere(viewerId, q)} order by e.starts_on desc nulls last, e.id limit ${limit}`) as unknown as
    { id: string; title: string; venue: string; starts_on: string | null; ends_on: string | null; creator: Parameters<typeof toCreator>[0]; cover: string | null }[];
  const now = today();
  return [...rows].map((r) => ({
    id: r.id, title: r.title, href: `/exhibitions/${r.id}`, creator: toCreator(r.creator), startsOn: r.starts_on, endsOn: r.ends_on, venue: r.venue,
    status: exhibitionStatus(r.starts_on, r.ends_on, now), cover: r.cover ? mediaUrl(r.cover) : null,
  }));
}
