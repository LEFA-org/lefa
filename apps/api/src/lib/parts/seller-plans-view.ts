// 판매자 인지 구매 계획 → 화면용 계약 (S4). 저장된 원자료(market.sellers)에서 지금의 계획(승인 적용본) · 배송지로 순수 함수로 다시 푼다.
// 다시 푼 결과는 저장하지 않고 메모리에만 둔다 (같은 계획 · 원자료 · 수요 · 배송지면 같은 결과라 안전). 플래그가 꺼져 있으면 null — 화면 응답은 예전과 같다.
import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { jobs } from '@lefa/db';
import { db } from '../db';
import type { Plan } from './optimize';
import type { PlanRow } from './plan';
import { sellerPlansEnabled } from './seller-plans-config';
import type { Variants } from './seller-plans-job';
import { groupsOfPlan, type SellersRaw } from './seller-plans-job.logic';
import { parseDest, solveView, summaryOf, viewOf, type SellerPlansSummary, type SellerPlansView } from './seller-plans-view.logic';
import type { SolveResult } from './seller-plans';

const CACHE_MAX = 64;
const cache = new Map<string, SolveResult>();
export const clearSellerPlansViewCache = () => cache.clear();
export const sellerPlansViewCacheSize = () => cache.size;

async function jobPending(planId: string): Promise<boolean> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(jobs)
    .where(sql`${jobs.kind} = 'wanted_optimize_sellers' and ${jobs.payload}->>'planId' = ${planId} and ${jobs.status} in ('queued','running')`);
  return (r?.n ?? 0) > 0;
}

/**
 * 구매 계획 화면의 SellerPlans. row = 최근 계획 행(저장본), plan = 승인을 적용한 계획. 꺼져 있거나 ready인 계획이 없으면 null.
 * destParam: 쿼리의 배송지 (KR · US · 두 글자 나라 · 'other'). 없거나 잘못되면 저장 당시의 배송지
 */
export async function sellerPlansView(row: PlanRow | null, plan: Plan | null, destParam?: string | null): Promise<SellerPlansView | null> {
  if (!sellerPlansEnabled() || !row || row.status !== 'ready' || !plan) return null;
  const stored = (row.plan as { variants?: Variants } | null)?.variants;
  const rawAny = (row.market as { sellers?: SellersRaw } | null)?.sellers;
  const raw = rawAny && rawAny.v === 2 ? rawAny : null;
  const destDefault = stored?.dest ?? null;
  const asked = parseDest(destParam);
  const dest = asked === undefined ? destDefault : asked;
  const progress = row.progress ?? null;
  const groups = groupsOfPlan(plan);
  let state: SellerPlansView['state'];
  if (stored) state = stored.state;
  else if (progress?.phase || (await jobPending(row.id).catch(() => false))) state = 'queued';
  else state = 'off';
  const input = { state, currency: row.currency, checkedAt: stored?.checkedAt ?? null, destDefault, progress, raw, groups, dest };
  if (!raw || (state !== 'ready' && state !== 'partial')) return viewOf(input);
  // 같은 계획 · 같은 원자료 · 같은 수요 · 같은 배송지면 같은 결과
  const sig = createHash('sha1').update(groups.map((g) => `${g.group.id}=${g.group.qty}`).sort().join('|')).digest('hex');
  const key = `${row.id}|${raw.at}|${dest ?? '-'}|${sig}`;
  let solved = cache.get(key);
  if (!solved) { solved = solveView(raw, groups, dest); cache.set(key, solved); while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!); }
  return viewOf({ ...input, solved });
}

/** 작품 Parts 탭 요약: 풀린 결과가 없으면 null */
export async function sellerPlansSummary(row: PlanRow | null, plan: Plan | null, listId: string): Promise<SellerPlansSummary | null> {
  const v = await sellerPlansView(row, plan);
  return v ? summaryOf(listId, v) : null;
}
