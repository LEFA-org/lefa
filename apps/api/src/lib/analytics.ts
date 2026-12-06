// Studio › Analytics (S3 · Figma AN01 ~ AN09 · ANM01): 창작자 한 사람의 숫자. 이벤트 · 개인정보 정책은 docs/analytics-events.md
// - 날은 UTC. 기간은 오늘까지 N일(7 · 30 · 90), 견줌은 바로 앞 N일뿐
// - Views = work_view + post_view + profile_view (새 이벤트). 예전 page_views는 그대로 두고, 두 수가 크게 다를 때 메모로만 보여 준다
// - 소량 집계 보호: 이름이 있는 칸(나라 · 사이트 · 캠페인)이 SMALL 미만이면 API 밖으로 내보내지 않는다 — 모아서 한 줄로, 그 줄도 SMALL 미만이면
//   목록 · 합계에서 뺀다. 앞 기간 값도 SMALL 미만이면 주지 않는다(화면은 "New"). Direct · 미확인 유입 · 나라 모름은 장소 · 사이트를 가리키지 않아 그대로
// - 숫자는 주인만 본다 (로더가 requireViewer로 부르고, 작품 하나는 주인 것인지 확인한다)
import { sql, type SQL } from 'drizzle-orm';
import type { ExternalLinkKind, ExternalLinkSaleStatus, ProfileLink } from '@lefa/db';
import { dayKey, hostOf, suppressSmall } from './analytics-normalize';
import { db } from './db';
import { linesNeedingCheck } from './queries/part-checks';
import { totals } from './stats';
import { mediaUrl } from './storage';
import { studioWork } from './visibility';

export const SMALL = 5;
export const PERIODS = [7, 30, 90] as const;
export type PeriodDays = (typeof PERIODS)[number];
export type Period = { days: PeriodDays; from: string; to: string; prevFrom: string; prevTo: string };
/** 지금 기간과 앞 기간의 값 */
export type Pair = { n: number; prev: number };

const DAY = 86_400_000;
const shift = (d: string, n: number) => dayKey(new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY));
const iso = (d: string) => `${d}T00:00:00.000Z`;
/** 오늘(UTC)까지 N일과 그 앞 N일 */
export function periodOf(days: PeriodDays, now = new Date()): Period {
  const to = dayKey(now); const from = shift(to, -(days - 1));
  return { days, from, to, prevFrom: shift(from, -days), prevTo: shift(from, -1) };
}

const VIEW = sql`e.kind in ('work_view', 'post_view', 'profile_view')`;
const METRICS = {
  views: VIEW,
  linkClicks: sql`e.kind = 'external_link_clicked'`,
  linkClicksWork: sql`e.kind = 'external_link_clicked' and e.target_kind = 'project'`,
  linkClicksProfile: sql`e.kind = 'external_link_clicked' and e.target_kind = 'profile'`,
  shares: sql`e.kind = 'share_clicked'`,
  partsOpened: sql`e.kind = 'parts_viewed'`,
  partsExports: sql`e.kind = 'parts_exported'`,
  partsXml: sql`e.kind = 'parts_exported' and e.detail = 'xml'`,
  partsCsv: sql`e.kind = 'parts_exported' and e.detail = 'csv'`,
} satisfies Record<string, SQL>;
export type Metric = keyof typeof METRICS;

/** 이 창작자의 두 기간 이벤트 (작품 하나로 좁힐 수 있다) */
const scope = (ownerId: string, p: Period, project?: string) =>
  sql`e.owner_id = ${ownerId} and e.day >= ${p.prevFrom} and e.day <= ${p.to}${project ? sql` and e.target_kind = 'project' and e.target_id = ${project}` : sql``}`;
const cur = (p: Period) => sql`e.day >= ${p.from}`;
const pairCols = (p: Period, cond: SQL) => sql`count(*) filter (where ${cond} and ${cur(p)})::int as n, count(*) filter (where ${cond} and not ${cur(p)})::int as prev`;

async function kpis(ownerId: string, p: Period, project?: string): Promise<Record<Metric, Pair>> {
  const cols = sql.join(Object.entries(METRICS).map(([k, c]) => sql`count(*) filter (where ${c} and ${cur(p)})::int as ${sql.identifier(k)}, count(*) filter (where ${c} and not ${cur(p)})::int as ${sql.identifier(`${k}_prev`)}`), sql`, `);
  const [r] = await db.execute(sql`select ${cols} from analytics_events e where ${scope(ownerId, p, project)}`) as unknown as Record<string, number>[];
  return Object.fromEntries(Object.keys(METRICS).map((k) => [k, { n: r?.[k] ?? 0, prev: r?.[`${k}_prev`] ?? 0 }])) as Record<Metric, Pair>;
}

/** 날마다: 지금 기간 · 앞 기간을 같은 자리(i번째 날)끼리 */
async function series(ownerId: string, p: Period, cond: SQL, project?: string) {
  const rows = await db.execute(sql`select e.day, count(*)::int as n from analytics_events e where ${scope(ownerId, p, project)} and ${cond} group by e.day`) as unknown as { day: string; n: number }[];
  const by = new Map(rows.map((r) => [r.day, r.n]));
  return Array.from({ length: p.days }, (_, i) => { const day = shift(p.from, i); return { day, n: by.get(day) ?? 0, prev: by.get(shift(p.prevFrom, i)) ?? 0 }; });
}

type Bucket = { key: string | null; n: number; prev: number };
/** 이름이 있는 칸의 소량 집계 보호. 앞 기간 값도 SMALL 미만이면 null ("New") */
export function protect(rows: readonly Bucket[]) {
  const { shown, other, suppressed } = suppressSmall(rows.filter((r) => r.n > 0), SMALL);
  return {
    rows: shown.sort((a, b) => b.n - a.n || String(a.key).localeCompare(String(b.key))).map((r) => ({ key: r.key!, n: r.n, prev: r.prev >= SMALL ? r.prev : null })),
    /** SMALL 미만인 칸을 모은 한 줄 (모아도 SMALL 미만이면 null — 목록 · 합계에서 뺐다) */
    grouped: other === null ? null : { n: other, count: suppressed },
    /** 모아도 작아서 뺀 것이 있는지 (몇인지는 알려 주지 않는다) */
    hidden: suppressed > 0 && other === null,
  };
}
const sum = (xs: readonly { n: number }[]) => xs.reduce((s, x) => s + x.n, 0);

async function buckets(ownerId: string, p: Period, key: SQL, project?: string): Promise<Bucket[]> {
  return await db.execute(sql`select ${key} as key, ${pairCols(p, sql`true`)} from analytics_events e where ${scope(ownerId, p, project)} and ${VIEW} group by 1`) as unknown as Bucket[];
}

/**
 * 같은 곳의 여러 이름을 하나로 (화면에서 합쳐 셀 때만 — 저장한 값은 그대로): utm_source=instagram과 instagram.com · l.instagram.com은 모두 instagram.
 * Tag a link가 쓰는 utm_source 이름(instagram · youtube · reddit · x · facebook · rebrickable)에 맞춘다
 */
export const SOURCE_KEY = (c: SQL) => sql`case
  when ${c} ~ '(^|\.)instagram\.com$' then 'instagram' when ${c} ~ '(^|\.)google\.[a-z.]+$' then 'google'
  when ${c} ~ '(^|\.)(youtube\.com|youtu\.be)$' then 'youtube' when ${c} ~ '(^|\.)reddit\.com$' then 'reddit'
  when ${c} ~ '(^|\.)(x\.com|twitter\.com|t\.co)$' then 'x' when ${c} ~ '(^|\.)facebook\.com$' then 'facebook'
  when ${c} ~ '(^|\.)rebrickable\.com$' then 'rebrickable' when ${c} ~ '(^|\.)(pinterest\.[a-z.]+|pin\.it)$' then 'pinterest'
  else ${c} end`;

/** 유입처: 사이트 · utm_source · From Lefa(lefa)는 이름이 있는 칸이라 보호, Direct와 미확인(null)은 따로 */
export async function sources(ownerId: string, p: Period, project?: string) {
  const all = await buckets(ownerId, p, SOURCE_KEY(sql`e.source`), project);
  const pick = (k: string | null): Pair => { const r = all.find((x) => x.key === k); return { n: r?.n ?? 0, prev: r?.prev ?? 0 }; };
  const named = protect(all.filter((r) => r.key !== null && r.key !== 'direct'));
  const direct = pick('direct'); const unknown = pick(null);
  return { ...named, direct, unknown, total: sum(named.rows) + (named.grouped?.n ?? 0) + direct.n + unknown.n };
}

/** 나라: ISO-2만 (CF-IPCountry), 모름(null)은 따로. 지금 기간에 나라가 하나도 없으면 available = false */
export async function countries(ownerId: string, p: Period) {
  const all = await buckets(ownerId, p, sql`e.country`);
  const known = protect(all.filter((r) => r.key !== null));
  const r = all.find((x) => x.key === null); const notKnown = { n: r?.n ?? 0, prev: r?.prev ?? 0 };
  return { ...known, notKnown, total: sum(known.rows) + (known.grouped?.n ?? 0) + notKnown.n, available: all.some((x) => x.key !== null && x.n > 0) };
}

/** 캠페인(utm_campaign · 유입처 · utm_medium)도 이름이 있는 칸이라 보호. 태그 없는 방문은 한 줄 */
export async function campaigns(ownerId: string, p: Period) {
  const all = await db.execute(sql`select e.campaign, ${SOURCE_KEY(sql`e.source`)} as source, e.medium, ${pairCols(p, sql`true`)} from analytics_events e where ${scope(ownerId, p)} and ${VIEW} group by 1, 2, 3`) as unknown as { campaign: string | null; source: string | null; medium: string | null; n: number; prev: number }[];
  const tagged = protect(all.filter((r) => r.campaign).map((r) => ({ key: JSON.stringify([r.campaign, r.source, r.medium]), n: r.n, prev: r.prev })));
  const none = all.filter((r) => !r.campaign);
  return {
    rows: tagged.rows.map((r) => { const [campaign, source, medium] = JSON.parse(r.key) as [string, string | null, string | null]; return { campaign, source, medium, n: r.n, prev: r.prev }; }),
    grouped: tagged.grouped, hidden: tagged.hidden,
    untagged: { n: sum(none), prev: none.reduce((s, x) => s + x.prev, 0) },
  };
}

/** 저장 · 좋아요 · 댓글 · 새 팔로워 (stats.ts와 같은 규칙, UTC 날 경계) */
async function reactions(ownerId: string, p: Period) {
  const [c, b] = await Promise.all([totals(ownerId, iso(p.from), iso(shift(p.to, 1))), totals(ownerId, iso(p.prevFrom), iso(p.from))]);
  const k = ['saves', 'likes', 'comments', 'followers'] as const;
  return { ...Object.fromEntries(k.map((x) => [x, { n: c[x], prev: b[x] }])) as Record<(typeof k)[number], Pair>, legacyViews: c.views };
}

export type Item = { kind: 'project' | 'post'; id: string; title: string; thumb: string | null; views: Pair; linkClicks: number; shares: number; partsExports: number; saves: number };
/** 작품 (공개한 것 전부) · 게시물 (이 기간에 무언가 있었던 것)마다 */
async function items(ownerId: string, p: Period, only?: 'project'): Promise<Item[]> {
  const rows = await db.execute(sql`
    with ev as (
      select e.target_kind as kind, e.target_id as id, ${pairCols(p, VIEW)},
        count(*) filter (where e.kind = 'external_link_clicked' and ${cur(p)})::int as clicks,
        count(*) filter (where e.kind = 'share_clicked' and ${cur(p)})::int as shares,
        count(*) filter (where e.kind = 'parts_exported' and ${cur(p)})::int as exports
      from analytics_events e where ${scope(ownerId, p)} and e.target_kind in ('project', 'post') group by 1, 2
    ), x as (
      select 'project'::text as kind, pr.id, pr.title, (select storage_key from media where id = coalesce(pr.published_cover_media_id, pr.cover_media_id)) as thumb
        from projects pr where pr.owner_id = ${ownerId} and pr.status = 'published'
      ${only ? sql`` : sql`union all
      select 'post', po.id, coalesce(nullif(left(split_part(po.body, E'\\n', 1), 60), ''), ''),
        (select m.storage_key from post_media pm join media m on m.id = pm.media_id where pm.post_id = po.id order by pm.position limit 1)
        from posts po where po.author_id = ${ownerId} and po.visibility <> 'draft'`}
    )
    select x.kind, x.id, x.title, x.thumb, coalesce(ev.n, 0) as n, coalesce(ev.prev, 0) as prev, coalesce(ev.clicks, 0) as clicks, coalesce(ev.shares, 0) as shares, coalesce(ev.exports, 0) as exports,
      (select count(*)::int from saves s where s.target_kind::text = x.kind and s.target_id = x.id and s.user_id <> ${ownerId} and s.created_at >= ${iso(p.from)}) as saves
    from x left join ev on ev.kind = x.kind and ev.id = x.id`) as unknown as { kind: 'project' | 'post'; id: string; title: string; thumb: string | null; n: number; prev: number; clicks: number; shares: number; exports: number; saves: number }[];
  return rows
    .filter((r) => r.kind === 'project' || r.n || r.prev || r.saves || r.shares)
    .map((r) => ({ kind: r.kind, id: r.id, title: r.title, thumb: r.thumb ? mediaUrl(r.thumb) : null, views: { n: r.n, prev: r.prev }, linkClicks: r.clicks, shares: r.shares, partsExports: r.exports, saves: r.saves }))
    .sort((a, b) => b.views.n - a.views.n || b.saves - a.saves || a.title.localeCompare(b.title));
}

export type LinkRow = { id: string; label: string; host: string | null; on: { kind: 'project' | 'profile'; id: string; title: string | null }; status: 'free' | 'paid' | 'other' | 'sold_out' | 'not_for_sale' | 'profile' | 'removed'; n: number; prev: number; allTime: number | null };
const linkStatus = (kind: ExternalLinkKind, sale: ExternalLinkSaleStatus): LinkRow['status'] => (sale === 'not_for_sale' ? 'not_for_sale' : sale === 'sold_out' ? 'sold_out' : kind);

/** 링크마다 누른 수: 작품 링크는 link_id로(누적은 external_links.clicks), 프로필 링크는 도착지 호스트로 (누적은 이벤트 전부) */
async function linkRows(ownerId: string, p: Period, project?: string): Promise<LinkRow[]> {
  const work = await db.execute(sql`
    with ev as (select e.link_id, ${pairCols(p, sql`true`)} from analytics_events e where ${scope(ownerId, p, project)} and e.kind = 'external_link_clicked' and e.link_id is not null group by 1)
    select coalesce(l.id, ev.link_id) as id, l.label, l.url, l.kind, l.sale_status, l.clicks, pr.id as project_id, pr.title, coalesce(ev.n, 0) as n, coalesce(ev.prev, 0) as prev
    from ev full join (select l.* from external_links l join projects pr on pr.id = l.project_id where pr.owner_id = ${ownerId} and ${studioWork()}${project ? sql` and pr.id = ${project}` : sql``}) l on l.id = ev.link_id
    left join projects pr on pr.id = l.project_id`) as unknown as { id: string; label: string | null; url: string | null; kind: ExternalLinkKind | null; sale_status: ExternalLinkSaleStatus | null; clicks: number | null; project_id: string | null; title: string | null; n: number; prev: number }[];
  const rows: LinkRow[] = work.map((r) => r.label
    ? { id: r.id, label: r.label, host: hostOf(r.url), on: { kind: 'project', id: r.project_id!, title: r.title }, status: linkStatus(r.kind!, r.sale_status!), n: r.n, prev: r.prev, allTime: r.clicks ?? 0 }
    : { id: r.id, label: '', host: null, on: { kind: 'project', id: '', title: null }, status: 'removed', n: r.n, prev: r.prev, allTime: null }); // 지운 링크: 이 기간 숫자만 남는다
  if (!project) {
    const prof = await db.execute(sql`select e.detail as host, ${pairCols(p, sql`e.day >= ${p.prevFrom}`)}, count(*)::int as all_time
      from analytics_events e where e.owner_id = ${ownerId} and e.kind = 'external_link_clicked' and e.target_kind = 'profile' group by 1`) as unknown as { host: string | null; n: number; prev: number; all_time: number }[];
    const [pf] = await db.execute(sql`select links from profiles where user_id = ${ownerId}`) as unknown as { links: ProfileLink[] }[];
    for (const r of prof.filter((x) => x.n || x.prev)) {
      const l = (pf?.links ?? []).find((x) => hostOf(x.url) === r.host);
      rows.push({ id: `profile:${r.host ?? ''}`, label: l?.label ?? r.host ?? '', host: r.host, on: { kind: 'profile', id: ownerId, title: null }, status: 'profile', n: r.n, prev: r.prev, allTime: r.all_time });
    }
  }
  return rows.sort((a, b) => b.n - a.n || (b.allTime ?? 0) - (a.allTime ?? 0) || a.label.localeCompare(b.label));
}

async function sharesByMethod(ownerId: string, p: Period, project?: string) {
  const rows = await db.execute(sql`select coalesce(e.detail, 'other') as method, count(*)::int as n from analytics_events e where ${scope(ownerId, p, project)} and e.kind = 'share_clicked' and ${cur(p)} group by 1 order by 2 desc`) as unknown as { method: string; n: number }[];
  return rows;
}

/** 처음 조회가 남은 날 ("Nothing to compare yet — first view …") */
async function firstView(ownerId: string, project?: string): Promise<string | null> {
  const [r] = await db.execute(sql`select min(e.day) as d from analytics_events e where e.owner_id = ${ownerId} and ${VIEW}${project ? sql` and e.target_kind = 'project' and e.target_id = ${project}` : sql``}`) as unknown as { d: string | null }[];
  return r?.d ?? null;
}

/** 공개한 작품이나 게시물이 있는지 (없으면 "Your numbers start when you publish") */
async function hasPublished(ownerId: string): Promise<boolean> {
  const [r] = await db.execute(sql`select exists (select 1 from projects where owner_id = ${ownerId} and status = 'published') or exists (select 1 from posts where author_id = ${ownerId} and visibility <> 'draft') as ok`) as unknown as { ok: boolean }[];
  return !!r?.ok;
}

/** 예전 조회 수(page_views: 작품 · 게시물)와 새 수가 크게 다르면 견줌 메모 — 같으면 null */
function legacyNote(legacy: number, current: number, since: string | null) {
  const gap = Math.abs(legacy - current);
  return gap >= 10 && gap >= 0.2 * Math.max(legacy, current) ? { legacy, current, since } : null;
}

export async function overview(ownerId: string, p: Period) {
  const [k, s, src, ctr, r, list, first, published, worksPosts] = await Promise.all([
    kpis(ownerId, p), series(ownerId, p, VIEW), sources(ownerId, p), countries(ownerId, p), reactions(ownerId, p), items(ownerId, p), firstView(ownerId), hasPublished(ownerId),
    db.execute(sql`select count(*)::int as n from analytics_events e where e.owner_id = ${ownerId} and e.kind in ('work_view', 'post_view') and e.day >= ${p.from} and e.day <= ${p.to}`).then((x) => (x as unknown as { n: number }[])[0]?.n ?? 0),
  ]);
  const { legacyViews, ...reacts } = r;
  return { kpis: k, series: s, sources: src, countries: ctr, reactions: reacts, items: list.slice(0, 8), firstView: first, published, legacy: legacyNote(legacyViews, worksPosts, first) };
}

export async function works(ownerId: string, p: Period) {
  const [list, published] = await Promise.all([items(ownerId, p, 'project'), hasPublished(ownerId)]);
  return { items: list, published };
}

/** 작품 하나 (AN02). 주인의 것이 아니면 null */
export async function workDetail(ownerId: string, p: Period, projectId: string) {
  const [w] = await db.execute(sql`select pr.id, pr.title, pr.status, pr.visibility, pr.published_at from projects pr where pr.id = ${projectId} and pr.owner_id = ${ownerId}`) as unknown as { id: string; title: string; status: string; visibility: string; published_at: string | Date | null }[];
  if (!w) return null;
  const [k, s, links, shares, src, first, check] = await Promise.all([kpis(ownerId, p, w.id), series(ownerId, p, VIEW, w.id), linkRows(ownerId, p, w.id), sharesByMethod(ownerId, p, w.id), sources(ownerId, p, w.id), firstView(ownerId, w.id), linesNeedingCheck(w.id)]);
  return {
    work: { id: w.id, title: w.title, status: w.status, visibility: w.visibility, publishedAt: w.published_at ? new Date(w.published_at).toISOString() : null },
    kpis: k, series: s, links, shares, sources: src, firstView: first,
    // Lines that need a check: 확인하지 않은 줄 수 / 전체 줄 (부품 목록이 없으면 null)
    check,
  };
}

export async function linkClicks(ownerId: string, p: Period) {
  const [k, s, rows, first] = await Promise.all([kpis(ownerId, p), series(ownerId, p, METRICS.linkClicks), linkRows(ownerId, p), firstView(ownerId)]);
  return { kpis: k, series: s, links: rows, firstView: first };
}

export async function partsStats(ownerId: string, p: Period) {
  const [k, rows] = await Promise.all([kpis(ownerId, p), db.execute(sql`
    with ev as (select e.target_id as id,
      count(*) filter (where e.kind = 'parts_viewed' and ${cur(p)})::int as opened,
      count(*) filter (where e.kind = 'parts_exported' and e.detail = 'xml' and ${cur(p)})::int as xml,
      count(*) filter (where e.kind = 'parts_exported' and e.detail = 'csv' and ${cur(p)})::int as csv,
      ${pairCols(p, sql`e.kind = 'parts_exported'`)}
      from analytics_events e where ${scope(ownerId, p)} and e.target_kind = 'project' and e.kind in ('parts_viewed', 'parts_exported') group by 1)
    select pr.id, pr.title, (select storage_key from media where id = coalesce(pr.published_cover_media_id, pr.cover_media_id)) as thumb,
      coalesce(ev.opened, 0) as opened, coalesce(ev.xml, 0) as xml, coalesce(ev.csv, 0) as csv, coalesce(ev.n, 0) as n, coalesce(ev.prev, 0) as prev
    from projects pr left join ev on ev.id = pr.id
    where pr.owner_id = ${ownerId} and pr.status = 'published'
      and (ev.id is not null or exists (select 1 from revisions rv where rv.id = pr.current_revision_id and rv.status = 'ready' and coalesce(rv.part_count, 0) > 0))
    order by coalesce(ev.opened, 0) desc, pr.title`)]);
  const works = (rows as unknown as { id: string; title: string; thumb: string | null; opened: number; xml: number; csv: number; n: number; prev: number }[])
    .map((r) => ({ id: r.id, title: r.title, thumb: r.thumb ? mediaUrl(r.thumb) : null, opened: r.opened, xml: r.xml, csv: r.csv, exports: { n: r.n, prev: r.prev } }));
  // Make the list easier to buy from: 공개 부품 목록에 아직 확인하지 않은 줄이 있는 작품 (많은 순)
  const checks = await Promise.all(works.map(async (w) => ({ id: w.id, title: w.title, check: await linesNeedingCheck(w.id) })));
  const toCheck = checks.flatMap((c) => (c.check && c.check.need > 0 ? [{ id: c.id, title: c.title, need: c.check.need, total: c.check.total }] : [])).sort((a, b) => b.need - a.need);
  return { kpis: k, works, toCheck };
}

export async function sourcesTab(ownerId: string, p: Period) {
  const [src, camp] = await Promise.all([sources(ownerId, p), campaigns(ownerId, p)]);
  return { sources: src, campaigns: camp };
}
