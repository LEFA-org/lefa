// Ops › Funnel (GLB-10 · P0): 사이트 전체의 랜딩 → 가입 → 첫 작품 공개 → 공유. staff만 본다 (Studio › Analytics에는 넣지 않는다 — 거기는 창작자 한 사람의 숫자)
// - 단계마다 그 기간에 따로 센 수다. 랜딩 방문은 그날의 익명 키뿐이라 계정과 이어지지 않는다 — 전환율은 수의 비율이지 한 사람의 경로가 아니다
// - 줄 단위(누가)는 내보내지 않는다. 유입처별은 이름이 있는 칸이 5 미만이면 "Other"로 묶는다 (Studio의 SMALL과 같은 기준)
// - 인덱스: (kind, day)로 기간 · 종류를 좁히고, 첫 공개는 (owner_id, day, kind)로 그 전 공개가 있는지만 본다. 정의는 docs/analytics-events.md "Ops › Funnel"
import { sql, type SQL } from 'drizzle-orm';
import { SMALL, SOURCE_KEY, type Pair, type Period } from './analytics';
import { db } from './db';

export const FUNNEL_STEPS = ['landing', 'signups', 'firstWork', 'shared'] as const;
export type FunnelStep = (typeof FUNNEL_STEPS)[number];
/** 앞 단계에 대한 비율(%) — 앞 단계가 0이면 null (화면은 "—") */
export type Rate = { n: number | null; prev: number | null };
export const rate = (n: number, of: number): number | null => (of > 0 ? Math.round((n / of) * 1000) / 10 : null);

/** 단계마다 지금 · 앞 기간의 수. 랜딩 방문은 (날, 방문자 키)마다 한 줄이라 줄 수가 곧 "하루 한 브라우저" 수다 (DB의 하루 한 번 인덱스) */
async function counts(p: Period): Promise<Record<FunnelStep, Pair>> {
  const cur = sql`e.day >= ${p.from}`;
  const pair = (name: string, cond: SQL, agg: SQL) =>
    sql`${agg} filter (where ${cond} and ${cur})::int as ${sql.identifier(name)}, ${agg} filter (where ${cond} and not ${cur})::int as ${sql.identifier(`${name}_prev`)}`;
  const [r] = await db.execute(sql`
    select ${pair('landing', sql`e.kind = 'landing_view'`, sql`count(*)`)},
      ${pair('signups', sql`e.kind = 'signup_completed'`, sql`count(distinct e.owner_id)`)},
      ${pair('shared', sql`e.kind = 'share_clicked' and e.target_kind = 'project'`, sql`count(distinct e.owner_id)`)}
    from analytics_events e
    where e.kind in ('landing_view', 'signup_completed', 'share_clicked') and e.day >= ${p.prevFrom} and e.day <= ${p.to}`) as unknown as Record<string, number>[];
  // 첫 공개: 그 계정의 work_published 중 그보다 앞선 날의 것이 없는 날 (기록이 시작된 0042 이후만 안다 — 문서의 한계)
  const [f] = await db.execute(sql`
    select count(distinct e.owner_id) filter (where ${cur})::int as n, count(distinct e.owner_id) filter (where not ${cur})::int as prev
    from analytics_events e
    where e.kind = 'work_published' and e.owner_id is not null and e.day >= ${p.prevFrom} and e.day <= ${p.to}
      and not exists (select 1 from analytics_events x where x.owner_id = e.owner_id and x.day < e.day and x.kind = 'work_published')`) as unknown as { n: number; prev: number }[];
  const of = (k: string): Pair => ({ n: r?.[k] ?? 0, prev: r?.[`${k}_prev`] ?? 0 });
  return { landing: of('landing'), signups: of('signups'), firstWork: { n: f?.n ?? 0, prev: f?.prev ?? 0 }, shared: of('shared') };
}

type SourceRow = { key: string | null; landing: Pair; signups: Pair };
/** 유입처별 랜딩 방문 · 가입 (첫 공개 · 공유는 서버가 남겨 유입처가 없다). Direct · 미확인은 늘 따로, 이름이 있는 칸은 둘 다 5 미만이거나 10번째 밖이면 Other로 */
async function bySource(p: Period) {
  const rows = await db.execute(sql`
    select ${SOURCE_KEY(sql`e.source`)} as key,
      count(*) filter (where e.kind = 'landing_view' and e.day >= ${p.from})::int as landing, count(*) filter (where e.kind = 'landing_view' and e.day < ${p.from})::int as landing_prev,
      count(distinct e.owner_id) filter (where e.kind = 'signup_completed' and e.day >= ${p.from})::int as signups, count(distinct e.owner_id) filter (where e.kind = 'signup_completed' and e.day < ${p.from})::int as signups_prev
    from analytics_events e
    where e.kind in ('landing_view', 'signup_completed') and e.day >= ${p.prevFrom} and e.day <= ${p.to}
    group by 1`) as unknown as { key: string | null; landing: number; landing_prev: number; signups: number; signups_prev: number }[];
  const all: SourceRow[] = rows.map((r) => ({ key: r.key, landing: { n: r.landing, prev: r.landing_prev }, signups: { n: r.signups, prev: r.signups_prev } }));
  const pick = (k: string | null) => all.find((x) => x.key === k) ?? { key: k, landing: { n: 0, prev: 0 }, signups: { n: 0, prev: 0 } };
  const named = all.filter((x) => x.key !== null && x.key !== 'direct')
    .sort((a, b) => b.landing.n - a.landing.n || b.signups.n - a.signups.n || String(a.key).localeCompare(String(b.key)));
  const big = named.filter((x) => x.landing.n >= SMALL || x.signups.n >= SMALL).slice(0, 10);
  const rest = named.filter((x) => !big.includes(x));
  const add = (xs: SourceRow[], f: 'landing' | 'signups'): Pair => ({ n: xs.reduce((s, x) => s + x[f].n, 0), prev: xs.reduce((s, x) => s + x[f].prev, 0) });
  const line = (x: SourceRow) => ({ key: x.key, landing: x.landing, signups: x.signups, rate: { n: rate(x.signups.n, x.landing.n), prev: rate(x.signups.prev, x.landing.prev) } as Rate });
  const other = rest.length ? line({ key: null, landing: add(rest, 'landing'), signups: add(rest, 'signups') }) : null;
  const direct = pick('direct'); const unknown = pick(null);
  return {
    rows: big.map(line),
    /** 5 미만이거나 10번째 밖인 사이트를 모은 한 줄 (몇 곳인지 함께) */
    other: other && { ...other, count: rest.length },
    direct: line(direct),
    unknown: line(unknown),
  };
}

/** Ops › Funnel 한 화면: 단계 · 앞 단계에 대한 비율(지금 · 앞 기간) · 유입처별 */
export async function funnel(p: Period) {
  const [c, sources] = await Promise.all([counts(p), bySource(p)]);
  const steps = FUNNEL_STEPS.map((key, i) => {
    const before = i > 0 ? c[FUNNEL_STEPS[i - 1]!] : null;
    return { key, ...c[key], rate: before ? { n: rate(c[key].n, before.n), prev: rate(c[key].prev, before.prev) } : null };
  });
  return { steps, sources, empty: steps.every((s) => s.n === 0 && s.prev === 0) };
}
