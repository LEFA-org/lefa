// 창작자 통계 (04-10). 기준:
// - 조회: 한 사람(또는 브라우저)이 그날 처음 연 페이지 하나. 로그인했으면 사용자 id로, 아니면 IP · 브라우저로 만든 해시 — 해시의 소금은 날마다 바뀌어
//   다른 날과 이어지지 않고, IP · 브라우저 정보는 저장하지 않는다. 주인 본인 · 봇은 세지 않는다
// - 저장 · 좋아요 · 댓글 · 새 팔로워: 그 기간에 생긴 것 (주인 본인 것은 빼고, 지우거나 숨긴 댓글도 뺀다)
// - 다른 곳(Instagram 등)의 숫자는 더하지 않는다. 숫자는 주인만 본다
import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { pageViews } from '@lefa/db';
import { db } from './db';
import { headers } from '../request';

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse/i;
const day = (d = new Date()) => d.toISOString().slice(0, 10);
const salt = (d: string) => createHash('sha256').update(`${process.env.STATS_SALT ?? 'lefa-stats'}:${d}`).digest('hex');

/** 페이지 하나를 본 것으로 센다 (화면 데이터를 읽을 때). 실패해도 화면은 그대로 */
export async function recordView(kind: 'post' | 'project', targetId: string, ownerId: string, viewerId: string | null): Promise<void> {
  try {
    if (viewerId === ownerId) return;
    const h = await headers().catch(() => null);
    const ua = h?.get('user-agent') ?? '';
    if (!ua || BOT.test(ua)) return;
    const d = day();
    const who = viewerId ? `u:${viewerId}` : `a:${h?.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local'}|${ua}`;
    const visitor = createHash('sha256').update(`${salt(d)}|${who}`).digest('base64url').slice(0, 22);
    await db.insert(pageViews).values({ targetKind: kind, targetId, ownerId, day: d, visitor }).onConflictDoNothing();
  } catch { /* 세지 못해도 화면에는 상관없다 */ }
}

export type StatsPeriod = 7 | 30 | 90;
type Totals = { views: number; saves: number; likes: number; comments: number; followers: number };

async function totals(ownerId: string, from: string, to: string): Promise<Totals> {
  const [r] = await db.execute(sql`select
    (select count(*)::int from page_views where owner_id = ${ownerId} and day >= ${from.slice(0, 10)} and day < ${to.slice(0, 10)}) as views,
    (select count(*)::int from saves s where s.user_id <> ${ownerId} and s.created_at >= ${from} and s.created_at < ${to}
      and ((s.target_kind = 'project' and exists (select 1 from projects pr where pr.id = s.target_id and pr.owner_id = ${ownerId}))
        or (s.target_kind = 'post' and exists (select 1 from posts po where po.id = s.target_id and po.author_id = ${ownerId})))) as saves,
    (select count(*)::int from likes l join posts po on po.id = l.post_id where po.author_id = ${ownerId} and l.user_id <> ${ownerId} and l.created_at >= ${from} and l.created_at < ${to}) as likes,
    (select count(*)::int from comments c where c.author_id <> ${ownerId} and c.deleted_at is null and c.hidden_at is null and c.created_at >= ${from} and c.created_at < ${to}
      and ((c.target_kind = 'project' and exists (select 1 from projects pr where pr.id = c.target_id and pr.owner_id = ${ownerId}))
        or (c.target_kind = 'post' and exists (select 1 from posts po where po.id = c.target_id and po.author_id = ${ownerId})))) as comments,
    (select count(*)::int from follows f where f.followee_id = ${ownerId} and f.created_at >= ${from} and f.created_at < ${to}) as followers`) as unknown as Totals[];
  return r!;
}

/** Studio › Stats: 기간 합계와 그 앞 기간 견줌 · 날마다 조회 · 작품마다 */
export async function creatorStats(ownerId: string, days: StatsPeriod) {
  const now = new Date(); const start = new Date(now.getTime() - days * 86_400_000); const before = new Date(start.getTime() - days * 86_400_000);
  const end = new Date(now.getTime() + 86_400_000); // 오늘까지
  const [cur, prev] = await Promise.all([totals(ownerId, start.toISOString(), end.toISOString()), totals(ownerId, before.toISOString(), start.toISOString())]);
  const daily = await db.execute(sql`select day, count(*)::int as n from page_views where owner_id = ${ownerId} and day >= ${day(start)} group by day order by day`) as unknown as { day: string; n: number }[];
  const byDay = new Map(daily.map((d) => [d.day, d.n]));
  const series = Array.from({ length: days }, (_, i) => { const d = day(new Date(start.getTime() + (i + 1) * 86_400_000)); return { day: d, views: byDay.get(d) ?? 0 }; });
  const items = await db.execute(sql`
    select x.kind, x.id, x.title, x.views,
      (select count(*)::int from saves s where s.target_kind::text = x.kind and s.target_id = x.id and s.user_id <> ${ownerId} and s.created_at >= ${start.toISOString()}) as saves,
      (case when x.kind = 'post' then (select count(*)::int from likes l where l.post_id = x.id and l.user_id <> ${ownerId} and l.created_at >= ${start.toISOString()}) else
        (select count(*)::int from likes l join posts po on po.id = l.post_id where po.project_id = x.id and l.user_id <> ${ownerId} and l.created_at >= ${start.toISOString()}) end) as likes,
      (select count(*)::int from comments c where c.target_kind::text = x.kind and c.target_id = x.id and c.author_id <> ${ownerId} and c.deleted_at is null and c.hidden_at is null and c.created_at >= ${start.toISOString()}) as comments
    from (
      select 'project'::text as kind, pr.id, pr.title, (select count(*)::int from page_views v where v.target_kind = 'project' and v.target_id = pr.id and v.day >= ${day(start)}) as views
        from projects pr where pr.owner_id = ${ownerId} and pr.status = 'published'
      union all
      select 'post', po.id, coalesce(nullif(left(split_part(po.body, E'\\n', 1), 60), ''), 'Post') || ' (post)', (select count(*)::int from page_views v where v.target_kind = 'post' and v.target_id = po.id and v.day >= ${day(start)})
        from posts po where po.author_id = ${ownerId} and po.visibility <> 'draft'
    ) x order by x.views desc, x.title limit 20`) as unknown as { kind: 'post' | 'project'; id: string; title: string; views: number; saves: number; likes: number; comments: number }[];
  const change = (k: keyof Totals) => (prev[k] ? Math.round(((cur[k] - prev[k]) / prev[k]) * 100) : null);
  return {
    days, totals: cur,
    change: { views: change('views'), saves: change('saves'), likes: change('likes'), comments: change('comments'), followers: change('followers') },
    series, items: items.filter((i) => i.views || i.saves || i.likes || i.comments),
  };
}
