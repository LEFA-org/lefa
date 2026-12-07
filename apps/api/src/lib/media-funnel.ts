// Ops › Funnel의 Media Lab 부분 (E-18 · N-13): 열기 → 프로젝트 → 파일 → 미리보기 → 렌더 요청 → 렌더 성공, 날 · 주별, 렌더 성공률 · 걸린 시간 · 실패 코드 · 기기/브라우저 묶음.
// staff만 (loaders/ops-funnel이 requireStaff). 줄 단위(누가)는 내보내지 않는다 — 합계만. 정의는 docs/analytics-events.md "Ops › Funnel · Media Lab"
// - 단계 수는 그 기간에 그 일을 한 계정 수. Media Lab 이벤트는 모두 계정이 있어 앞 단계와 이어 볼 수 있다:
//   "이어 간 계정" = 앞 단계와 이 단계를 같은 기간에 모두 한 계정, 빠진 수 = 앞 단계 계정 − 이어 간 계정 (늘 0 이상)
// - 렌더 성공은 render_succeeded와 0059 전의 이름 media_rendered를 같이 센다 (걸린 시간은 작업 id가 있는 render_succeeded만)
// - 이름이 있는 칸(실패 코드 · 기기/브라우저)은 SMALL 미만이면 묶는다. 인덱스: (kind, day)로 두 기간 · Media Lab 종류만 읽는다
import { sql, type SQL } from 'drizzle-orm';
import { ANALYTICS_CLIENTS } from '@lefa/db';
import { SMALL, type Pair, type Period } from './analytics';
import { db } from './db';
import { rate, type Rate } from './funnel';

export const MEDIA_STEPS = ['opened', 'created', 'imported', 'previewed', 'requested', 'succeeded'] as const;
export type MediaStep = (typeof MEDIA_STEPS)[number];
const SUCCEEDED = sql`e.kind in ('render_succeeded', 'media_rendered')`;
const STEP_COND: Record<MediaStep, SQL> = {
  opened: sql`e.kind = 'media_opened'`, created: sql`e.kind = 'media_project_created'`, imported: sql`e.kind = 'asset_imported'`,
  previewed: sql`e.kind = 'preview_played'`, requested: sql`e.kind = 'render_requested'`, succeeded: SUCCEEDED,
};
const KINDS = sql`e.kind in ('media_opened', 'media_entry_clicked', 'media_project_created', 'asset_imported', 'preview_played', 'render_requested', 'render_succeeded', 'media_rendered', 'render_failed', 'project_reopened', 'media_project_archived')`;
export const SERIES_BY = ['day', 'week'] as const;
export type SeriesBy = (typeof SERIES_BY)[number];
/** 기본: 7일은 날별, 30 · 90일은 주별 */
export const seriesByOf = (v: unknown, days: number): SeriesBy => (SERIES_BY as readonly unknown[]).includes(v) ? v as SeriesBy : days <= 7 ? 'day' : 'week';

const both = (p: Period) => sql`e.day >= ${p.prevFrom} and e.day <= ${p.to}`;
const cur = (p: Period) => sql`e.day >= ${p.from}`;
const id = (s: string) => sql.identifier(s);

/** 단계마다 계정 수와 앞 단계에서 이어 간 계정 수 — 지금 · 앞 기간 */
async function steps(p: Period) {
  const flags = sql.join(MEDIA_STEPS.map((k) => sql`bool_or(${STEP_COND[k]}) as ${id(k)}`), sql`, `);
  const cols = sql.join(MEDIA_STEPS.flatMap((k, i) => {
    const prev = MEDIA_STEPS[i - 1];
    const n = sql`count(*) filter (where a.${id(k)})::int as ${id(k)}`;
    return prev ? [n, sql`count(*) filter (where a.${id(k)} and a.${id(prev)})::int as ${id(`${k}_from`)}`] : [n];
  }), sql`, `);
  const rows = await db.execute(sql`
    with a as (select e.owner_id, ${cur(p)} as cur, ${flags} from analytics_events e where ${KINDS} and e.owner_id is not null and ${both(p)} group by 1, 2)
    select a.cur, ${cols} from a group by a.cur`) as unknown as ({ cur: boolean } & Record<string, number>)[];
  const now = rows.find((r) => r.cur); const before = rows.find((r) => !r.cur);
  const v = (r: Record<string, number> | undefined, k: string) => r?.[k] ?? 0;
  return MEDIA_STEPS.map((key, i) => {
    const prevKey = MEDIA_STEPS[i - 1];
    if (!prevKey) return { key, n: v(now, key), prev: v(before, key), rate: null, drop: null };
    const from: Pair = { n: v(now, `${key}_from`), prev: v(before, `${key}_from`) };
    return {
      key, n: v(now, key), prev: v(before, key),
      /** 앞 단계 계정 중 이 단계도 한 비율 (%) */
      rate: { n: rate(from.n, v(now, prevKey)), prev: rate(from.prev, v(before, prevKey)) } as Rate,
      /** 앞 단계에서 이 단계로 오지 않은 계정 수 (지금 기간) */
      drop: v(now, prevKey) - from.n,
    };
  });
}

/** 날 · 주별 단계 계정 수 (지금 기간만). 주는 월요일에 시작한다 (UTC) */
async function series(p: Period, by: SeriesBy) {
  const bucket = by === 'day' ? sql`e.day` : sql`to_char(date_trunc('week', e.day::date), 'YYYY-MM-DD')`;
  const cols = sql.join(MEDIA_STEPS.map((k) => sql`count(distinct e.owner_id) filter (where ${STEP_COND[k]})::int as ${id(k)}`), sql`, `);
  const rows = await db.execute(sql`select ${bucket} as start, ${cols} from analytics_events e
    where ${KINDS} and e.owner_id is not null and e.day >= ${p.from} and e.day <= ${p.to} group by 1 order by 1`) as unknown as ({ start: string } & Record<MediaStep, number>)[];
  return { by, rows: rows.map((r) => ({ start: r.start, ...Object.fromEntries(MEDIA_STEPS.map((k) => [k, r[k]])) as Record<MediaStep, number> })) };
}

const median = (cond: SQL) => sql`round((percentile_cont(0.5) within group (order by extract(epoch from j.finished_at - j.created_at)) filter (where ${cond}))::numeric, 1)::float`;
/** 렌더 (이벤트 수): 요청 · 성공 · 실패, 성공률 = 성공 / (성공 + 실패), 걸린 시간의 가운데 값(초) — 요청부터 끝까지 */
async function renders(p: Period) {
  const [r] = await db.execute(sql`
    select count(*) filter (where e.kind = 'render_requested' and ${cur(p)})::int as requested, count(*) filter (where e.kind = 'render_requested' and not ${cur(p)})::int as requested_prev,
      count(*) filter (where ${SUCCEEDED} and ${cur(p)})::int as succeeded, count(*) filter (where ${SUCCEEDED} and not ${cur(p)})::int as succeeded_prev,
      count(*) filter (where e.kind = 'render_failed' and ${cur(p)})::int as failed, count(*) filter (where e.kind = 'render_failed' and not ${cur(p)})::int as failed_prev,
      ${median(sql`e.kind = 'render_succeeded' and ${cur(p)}`)} as median, ${median(sql`e.kind = 'render_succeeded' and not ${cur(p)}`)} as median_prev
    from analytics_events e left join media_jobs j on j.id = e.link_id and e.kind = 'render_succeeded' and j.finished_at is not null
    where e.kind in ('render_requested', 'render_succeeded', 'media_rendered', 'render_failed') and ${both(p)}`) as unknown as Record<string, number | null>[];
  const n = (k: string) => (r?.[k] as number | null) ?? 0;
  const pair = (k: string): Pair => ({ n: n(k), prev: n(`${k}_prev`) });
  const succeeded = pair('succeeded'), failed = pair('failed');
  return {
    requested: pair('requested'), succeeded, failed,
    successRate: { n: rate(succeeded.n, succeeded.n + failed.n), prev: rate(succeeded.prev, succeeded.prev + failed.prev) } as Rate,
    medianSeconds: { n: (r?.median as number | null) ?? null, prev: (r?.median_prev as number | null) ?? null },
  };
}

/** 이름이 있는 칸 묶기: n이 SMALL 이상인 것만 이름으로, 나머지는 한 줄(몇 칸인지 · 합) */
function group<T extends { n: number }>(rows: T[], add: (xs: T[]) => T) {
  const shown = rows.filter((x) => x.n >= SMALL).sort((a, b) => b.n - a.n);
  const rest = rows.filter((x) => x.n < SMALL);
  return { rows: shown, other: rest.length ? { ...add(rest), count: rest.length } : null };
}

/** 렌더 실패 코드별 (지금 기간). 코드는 대문자로 (UNSUPPORTED_CODEC · RENDER_OOM … · OTHER) */
async function failures(p: Period) {
  const rows = await db.execute(sql`select upper(coalesce(e.detail, 'other')) as code, count(*)::int as n from analytics_events e
    where e.kind = 'render_failed' and e.day >= ${p.from} and e.day <= ${p.to} group by 1`) as unknown as { code: string; n: number }[];
  return group(rows, (xs) => ({ code: null as unknown as string, n: xs.reduce((s, x) => s + x.n, 0) }));
}

type ClientRow = { key: string; n: number; requested: number; succeeded: number; failed: number; successRate: number | null; medianSeconds: number | null; topFailure: string | null };
/** 기기 · 브라우저 묶음별 (지금 기간): 요청 · 성공 · 실패 · 성공률 · 걸린 시간 · 가장 잦은 실패 코드(실패가 SMALL 이상일 때만). n = 요청 + 성공 + 실패, 이것이 SMALL 미만이면 묶는다 */
async function clients(p: Period) {
  const rows = await db.execute(sql`
    with ev as (select e.client, e.kind, e.detail, e.link_id from analytics_events e
      where e.kind in ('render_requested', 'render_succeeded', 'render_failed') and e.client is not null and e.day >= ${p.from} and e.day <= ${p.to})
    select ev.client as key, count(*) filter (where ev.kind = 'render_requested')::int as requested, count(*) filter (where ev.kind = 'render_succeeded')::int as succeeded,
      count(*) filter (where ev.kind = 'render_failed')::int as failed,
      round((percentile_cont(0.5) within group (order by extract(epoch from j.finished_at - j.created_at)) filter (where ev.kind = 'render_succeeded' and j.id is not null))::numeric, 1)::float as median,
      (select upper(coalesce(x.detail, 'other')) from ev x where x.client = ev.client and x.kind = 'render_failed' group by 1 order by count(*) desc, 1 limit 1) as top
    from ev left join media_jobs j on j.id = ev.link_id and ev.kind = 'render_succeeded' and j.finished_at is not null
    group by ev.client`) as unknown as { key: string; requested: number; succeeded: number; failed: number; median: number | null; top: string | null }[];
  const line = (x: Omit<ClientRow, 'n' | 'successRate' | 'topFailure'> & { top: string | null }): ClientRow => ({
    key: x.key, requested: x.requested, succeeded: x.succeeded, failed: x.failed, n: x.requested + x.succeeded + x.failed,
    successRate: rate(x.succeeded, x.succeeded + x.failed), medianSeconds: x.medianSeconds, topFailure: x.failed >= SMALL ? x.top : null,
  });
  const all = rows.filter((r) => (ANALYTICS_CLIENTS as readonly string[]).includes(r.key)).map((r) => line({ ...r, medianSeconds: r.median }));
  return group(all, (xs) => {
    const s = (k: 'requested' | 'succeeded' | 'failed') => xs.reduce((a, x) => a + x[k], 0);
    return line({ key: null as unknown as string, requested: s('requested'), succeeded: s('succeeded'), failed: s('failed'), medianSeconds: null, top: null });
  });
}

/** 그 밖의 수 (지금 · 앞 기간): 들어온 곳(이벤트 수) · 프로젝트에 다시 온 계정 · 보관한 프로젝트 */
async function extras(p: Period) {
  const [r] = await db.execute(sql`select
      count(*) filter (where e.kind = 'media_entry_clicked' and e.detail = 'work_page' and ${cur(p)})::int as work_page, count(*) filter (where e.kind = 'media_entry_clicked' and e.detail = 'work_page' and not ${cur(p)})::int as work_page_prev,
      count(*) filter (where e.kind = 'media_entry_clicked' and e.detail = 'work_editor' and ${cur(p)})::int as work_editor, count(*) filter (where e.kind = 'media_entry_clicked' and e.detail = 'work_editor' and not ${cur(p)})::int as work_editor_prev,
      count(*) filter (where e.kind = 'media_entry_clicked' and e.detail = 'hub' and ${cur(p)})::int as hub, count(*) filter (where e.kind = 'media_entry_clicked' and e.detail = 'hub' and not ${cur(p)})::int as hub_prev,
      count(distinct e.owner_id) filter (where e.kind = 'project_reopened' and ${cur(p)})::int as reopened, count(distinct e.owner_id) filter (where e.kind = 'project_reopened' and not ${cur(p)})::int as reopened_prev,
      count(*) filter (where e.kind = 'media_project_archived' and ${cur(p)})::int as archived, count(*) filter (where e.kind = 'media_project_archived' and not ${cur(p)})::int as archived_prev
    from analytics_events e where e.kind in ('media_entry_clicked', 'project_reopened', 'media_project_archived') and ${both(p)}`) as unknown as Record<string, number>[];
  const pair = (k: string): Pair => ({ n: r?.[k] ?? 0, prev: r?.[`${k}_prev`] ?? 0 });
  return { entries: { workPage: pair('work_page'), workEditor: pair('work_editor'), hub: pair('hub') }, reopened: pair('reopened'), archived: pair('archived') };
}

/** Ops › Funnel · Media Lab 한 덩어리 */
export async function mediaFunnel(p: Period, by: SeriesBy) {
  const [s, t, r, f, c, x] = await Promise.all([steps(p), series(p, by), renders(p), failures(p), clients(p), extras(p)]);
  return { steps: s, series: t, renders: r, failures: f, clients: c, ...x, empty: s.every((v) => v.n === 0 && v.prev === 0) && r.failed.n + r.failed.prev === 0 };
}
