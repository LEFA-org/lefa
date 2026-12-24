// 판매자 인지 구매 계획 2단계 (워커 · wanted_optimize_sellers). 계획 A(runPlan)가 ready가 된 뒤 따로 돈다 — 설계: ~/Downloads/LEFA-3plan-알고리즘-설계.md 1.1 · 2절.
//   1) 수요 그룹 만들기(품목 · 색 · 상태) → 비용 큰 그룹부터 maxGroups개  2) 그룹마다 판매자 lot K개  3) 후보 판매자의 배송 조건  4) solve(A · B · C)  5) 저장
// 저장: market.sellers = 받은 원자료(lot · 판매자 조건 · 환율), plan.variants = 상태 · 진행 · 풀이 결과. 새 컬럼 · 테이블 없음 (jsonb의 키만).
// 모든 호출은 시세와 같은 하루 호출 한도(takeCall/unCall)를 쓴다. 던지지 않는다 — 실패는 variants.state로 남긴다. 켜짐: 환경변수 SELLER_PLANS=1 + 판매자 조회가 되는 출처(fake · 모사 서버)만
import { eq, sql } from 'drizzle-orm';
import { profiles, wantedPlans } from '@lefa/db';
import { partWeight, partWeightAvailable, sellerShipping, type SellerLot as ApiLot, type SellerShipInfo } from '../bricklink';
import { db } from '../db';
import { fxRates, marketSource, takeCall, unCall, type Currency, type Source } from './market';
import type { Cond, Plan } from './optimize';
import { BudgetUsedUp, partSellers } from './part-price';
import { fakeShipInfo, fakeWeightG } from './seller-plans-fake';
import { SELLER_PLANS_LIMITS, sellerPlansEnabled, type SellerPlansLimits } from './seller-plans-config';
import { balancedSameAsFewest, condsOfGroup, destOf, groupLots, groupsOfPlan, pickGroups, rankSellers, solveFromRaw, type SellersRaw } from './seller-plans-job.logic';
import type { GroupLots, SolveResult } from './seller-plans';
import { storeLinkAvailable } from './store-link';

/** limit: 이 사람이 한 시간에 시작할 수 있는 판매자 조회 횟수를 넘었다 (askLimit) */
export type VariantsState = 'running' | 'ready' | 'partial' | 'off' | 'failed' | 'limit';
/** plan.variants: 화면(S4)이 읽는다. result는 solve의 결과 그대로 */
export type Variants = {
  v: 1; state: VariantsState; reason?: string; error?: string;
  dest?: string | null; currency?: string; checkedAt?: string;
  /** groups: 판매자를 본(또는 아무도 안 판다고 안) 그룹 수 / of: 계획의 전체 그룹 수 */
  coverage?: { groups: number; of: number; /** 이 배송지로 보내는지 확인하지 못한 채 계획에 쓰인 판매자 수 (조회 실패 · 한도 · 반복 한도) */ shipsUnchecked?: number };
  /** 균형(C)이 판매자 최소(B)와 판매자 집합 · 총액이 같다 */
  balancedSameAsFewest?: boolean;
  /** 판매자를 못 본 그룹(maxGroups 너머)의 수와 그 부품 금액(계획의 통화) — 합계에 "그 외 N줄"로 넣는다 */
  rest?: { groups: number; parts: number };
  /** lots/shipping: 받은 수, failed: 못 받은 lot 조회, shipFailed: 못 받은 배송 조회 (그 판매자는 추정으로 — 계획을 partial로 만들지 않는다) */
  calls?: { lots: number; shipping: number; failed: number; shipFailed: number; limited: boolean; timedOut: boolean; /** 받은 부품 무게 · 무게를 못 얻은 부품(그 부품이 든 주문은 추정 배송) */ weights?: number; weightsMissing?: number };
  result?: SolveResult;
};

// ── 배송 조건 조회 (판매자 · 도착국 · 통화마다 6시간 캐시). 못 읽으면 null → 풀이기가 추정으로 처리 ──
const shipCache = new Map<string, { at: number; value: Promise<SellerShipInfo> }>();
const SHIP_CACHE_MAX = 2000;
export const clearShipCache = () => shipCache.clear();
export async function sellerShipInfo(source: Source, seller: string, shipTo: string, currency: string): Promise<SellerShipInfo | null> {
  if (source === 'fake') { try { return fakeShipInfo(seller, shipTo); } catch { return null; } }
  const key = `${seller}|${shipTo}|${currency}`;
  const hit = shipCache.get(key);
  if (hit && Date.now() - hit.at < SELLER_PLANS_LIMITS.shipTtlMs) return hit.value.catch(() => null);
  if (!(await takeCall(source))) throw new BudgetUsedUp();
  const value = sellerShipping(seller, shipTo, currency);
  shipCache.set(key, { at: Date.now(), value });
  if (shipCache.size > SHIP_CACHE_MAX) shipCache.delete(shipCache.keys().next().value!);
  try { return await value; }
  catch { await unCall(source).catch(() => {}); if (shipCache.get(key)?.value === value) shipCache.delete(key); return null; } // 못 읽었으면 호출 셈에서 거둔다
}

// ── 부품 무게 (BrickLink 카탈로그 /items/PART/{no} · 공식 API 경로라 운영에서도 읽힌다). 품목마다 메모리 캐시, 없는 값(null)도 캐시한다 — 실패는 캐시하지 않는다 ──
const weightCache = new Map<string, { at: number; value: number | null }>();
const WEIGHT_CACHE_MAX = 5000;
export const clearWeightCache = () => weightCache.clear();
/** 부품 하나의 무게(g). null = 카탈로그에 무게가 없다. 호출은 하루 한도(takeCall)를 쓰고, 한도가 다 찼으면 BudgetUsedUp, 그 밖의 실패는 던진다 */
export async function partWeightG(source: Source, itemId: string): Promise<number | null> {
  if (source === 'fake') return fakeWeightG(itemId);
  const hit = weightCache.get(itemId);
  if (hit && Date.now() - hit.at < SELLER_PLANS_LIMITS.weightTtlMs) return hit.value;
  if (!(await takeCall(source))) throw new BudgetUsedUp();
  let value: number | null;
  try { value = await partWeight(itemId); }
  catch (e) { await unCall(source).catch(() => {}); throw e; }
  weightCache.set(itemId, { at: Date.now(), value });
  if (weightCache.size > WEIGHT_CACHE_MAX) weightCache.delete(weightCache.keys().next().value!);
  return value;
}

/** n개씩 동시에 돌린다 (순서는 보장하지 않는다) */
async function pool<T>(items: readonly T[], n: number, fn: (x: T) => Promise<void>): Promise<void> {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(Math.max(1, n), queue.length) }, async () => { for (let x = queue.shift(); x !== undefined; x = queue.shift()) await fn(x); }));
}

/** 워커: 판매자 인지 계획 하나. 던지지 않는다 */
/** opts: 테스트용 — 한도를 바꾸고(limits), 진행이 적힐 때마다 알림(onProgress) */
export async function runSellerPlans(planId: string, opts: { limits?: Partial<SellerPlansLimits>; onProgress?: (p: { asked: number; total: number; phase: 'sellers' | 'shipping' | 'solve' }) => void } = {}): Promise<void> {
  if (!sellerPlansEnabled()) return;
  const cfg = { ...SELLER_PLANS_LIMITS, ...opts.limits };
  const [p] = await db.select().from(wantedPlans).where(eq(wantedPlans.id, planId));
  if (!p || p.status !== 'ready' || !p.plan) return;
  const currency = p.currency as Currency;
  /** variants (와 원자료)만 jsonb 병합으로 쓴다 — 계획 본문 · 시세 스냅은 건드리지 않는다 */
  const save = (v: Variants, sellers?: unknown) => db.update(wantedPlans).set({
    plan: sql`jsonb_set(coalesce(${wantedPlans.plan}, '{}'::jsonb), '{variants}', ${JSON.stringify(v)}::jsonb)`,
    ...(sellers !== undefined ? { market: sql`jsonb_set(coalesce(${wantedPlans.market}, '{}'::jsonb), '{sellers}', ${JSON.stringify(sellers)}::jsonb)` } : {}),
  }).where(eq(wantedPlans.id, planId)); // updatedAt은 올리지 않는다 — 절약 제안의 캐시 열쇠이고, 계획 본문은 그대로다
  let lastTick = 0;
  const tick = async (phase: 'sellers' | 'shipping' | 'solve', asked: number, total: number, force = false) => {
    if (!force && Date.now() - lastTick < cfg.progressEveryMs) return;
    lastTick = Date.now();
    await db.update(wantedPlans).set({ progress: { asked, total, phase } }).where(eq(wantedPlans.id, planId));
    opts.onProgress?.({ asked, total, phase });
  };
  const source = marketSource();
  if (!source || !storeLinkAvailable(source)) { await save({ v: 1, state: 'off', reason: 'seller lookup is not available here' }); return; }

  const t0 = Date.now();
  try {
    const [prof] = await db.select({ c: profiles.country }).from(profiles).where(eq(profiles.userId, p.ownerId)).limit(1);
    const dest = destOf(prof?.c, currency);
    const all = groupsOfPlan(p.plan as Plan);
    const { picked, rest } = pickGroups(all, cfg.maxGroups);
    const head = { v: 1 as const, dest, currency };
    await save({ ...head, state: 'running', coverage: { groups: 0, of: all.length } });

    // ── 2) 그룹마다 lot K개 (상태가 X면 새것 · 중고 둘) ──
    type Part = { cond: 'N' | 'U'; rows: ApiLot[]; totalListings: number };
    const parts = new Map<string, Part[]>();
    const tasks = picked.flatMap((g) => condsOfGroup(g.group.cond).map((cond) => ({ g, cond })));
    const calls = { lots: 0, shipping: 0, failed: 0, shipFailed: 0, limited: false, timedOut: false, weights: 0, weightsMissing: 0 };
    let done = 0;
    await tick('sellers', 0, tasks.length, true);
    await pool(tasks, cfg.fetchParallel, async ({ g, cond }) => {
      if (calls.limited) return;
      if (Date.now() - t0 > cfg.jobMaxMs) { calls.timedOut = true; return; }
      try {
        const r = await partSellers(source, currency, g.group.itemId, g.group.blColor, cond as Cond, null, cfg.lotsPerGroup); // 배송지로 거르지 않는다 — 원자료는 배송지와 무관하다 (배송 가능은 판매자 조건이 가린다)
        calls.lots++;
        parts.set(g.group.id, [...(parts.get(g.group.id) ?? []), { cond, rows: r?.lots ?? [], totalListings: r?.total ?? 0 }]);
      } catch (e) { if (e instanceof BudgetUsedUp) calls.limited = true; else calls.failed++; }
      await tick('sellers', ++done, tasks.length);
    });

    const lots = new Map<string, GroupLots>();
    for (const g of all) if (!g.stocked) lots.set(g.group.id, { group: g.group.id, lots: [], seenQty: 0, marketQty: 0 }); // 아무도 충분히 안 판다고 계획이 이미 봤다
    for (const g of picked) { const ps = parts.get(g.group.id); if (ps?.length) lots.set(g.group.id, groupLots(g.group.id, ps, g.supply)); }

    // ── 3) 후보 판매자의 배송 조건: 수요를 많이 덮는 상위 maxShipQuotes곳 × 배송지(KR · US + 이 사람의 나라) ──
    const country = new Map<string, string>();
    for (const e of lots.values()) for (const l of e.lots) if (!country.has(l.seller)) country.set(l.seller, l.countryCode);
    const dests = [...new Set([...cfg.shipDests, ...(dest ? [dest] : [])])];
    const ranked = rankSellers(picked.map((g) => g.group), lots, cfg.maxShipQuotes);
    const ships = new Map<string, Record<string, SellerShipInfo | null>>(ranked.map((s) => [s, Object.fromEntries(dests.map((d) => [d, null]))]));
    const askShip = ranked.flatMap((seller) => dests.map((d) => ({ seller, d })));
    // 부품 무게: 판매할 lot이 있는 품목만 (같은 품목은 한 번)
    const weights: Record<string, number> = {};
    const items = source !== 'fake' && !partWeightAvailable() ? [] : [...new Set(picked.filter((g) => (lots.get(g.group.id)?.lots.length ?? 0) > 0).map((g) => g.group.itemId))].sort(); // 공식 경로가 없는 환경(모사 서버만)은 묻지 않는다 — 그 부품은 추정 배송
    let askTotal = items.length + askShip.length;
    done = 0;
    await tick('shipping', 0, askTotal, true);
    await pool(items, cfg.fetchParallel, async (itemId) => {
      if (calls.limited) return;
      if (Date.now() - t0 > cfg.jobMaxMs) { calls.timedOut = true; return; }
      try {
        const w = await partWeightG(source, itemId);
        if (w !== null) { weights[itemId] = w; calls.weights++; } else calls.weightsMissing++;
      } catch (e) { if (e instanceof BudgetUsedUp) calls.limited = true; else calls.weightsMissing++; } // 무게를 못 읽은 부품은 추정 배송 — 계획을 partial로 만들지 않는다
      await tick('shipping', ++done, askTotal);
    });
    await pool(askShip, cfg.fetchParallel, async ({ seller, d }) => {
      if (calls.limited) return;
      if (Date.now() - t0 > cfg.jobMaxMs) { calls.timedOut = true; return; }
      try {
        const info = await sellerShipInfo(source, seller, d, currency);
        if (info) { calls.shipping++; ships.get(seller)![d] = info; } else calls.shipFailed++;
      } catch (e) { if (e instanceof BudgetUsedUp) calls.limited = true; else calls.shipFailed++; }
      await tick('shipping', ++done, askTotal);
    });

    // ── 4) 풀이 (원자료에서 순수 함수로 — 화면이 다른 배송지로 다시 풀 때와 같은 함수) ──
    await tick('solve', 0, 1, true);
    const checkedAt = new Date().toISOString();
    const raw: SellersRaw = {
      v: 2, at: checkedAt, currency, usdRates: (await fxRates(source, true)).rates, dests,
      weights: Object.fromEntries(Object.entries(weights).sort(([a], [b]) => (a < b ? -1 : 1))),
      groups: [...lots.values()].sort((a, b) => (a.group < b.group ? -1 : 1)),
      sellers: [...country].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([seller, c]) => ({ seller, country: c, ships: ships.get(seller) ?? {} })),
    };
    // ── 4b) 결과에 쓰인 판매자 중 이 배송지의 조건을 아직 안 물은 곳을 물어 확인하고, 못 보내는 곳을 빼고 다시 푼다 — 배송지마다 따로, 수렴하거나 shipVerifyRounds번까지.
    //        조회에 실패한 판매자는 null(추정 + 화면에 "확인 못 함"), 한도가 다 찬 판매자는 묻지 않은 채로 남는다. 원자료는 배송지별 ships 맵이라 배송지 독립 원칙은 그대로다 ──
    const groupsAll = all.map((g) => g.group);
    const rawBy = new Map(raw.sellers.map((s) => [s.seller, s] as const));
    const usedBy = (r: SolveResult) => [...new Set((['cheapest', 'fewest', 'balanced'] as const).flatMap((id) => r[id].perSeller.map((s) => s.seller)))].sort();
    for (const d of dests) {
      for (let round = 0; round < cfg.shipVerifyRounds && !calls.limited && !calls.timedOut; round++) {
        const todo = usedBy(solveFromRaw(raw, groupsAll, d)).filter((s) => rawBy.get(s)?.ships[d] === undefined).slice(0, cfg.finalShipQuotes);
        if (!todo.length) break;
        askTotal += todo.length;
        await pool(todo, cfg.fetchParallel, async (seller) => {
          if (calls.limited) return;
          if (Date.now() - t0 > cfg.jobMaxMs) { calls.timedOut = true; return; }
          try {
            const info = await sellerShipInfo(source, seller, d, currency);
            if (info) { calls.shipping++; rawBy.get(seller)!.ships[d] = info; } else { calls.shipFailed++; rawBy.get(seller)!.ships[d] = null; }
          } catch (e) { if (e instanceof BudgetUsedUp) calls.limited = true; else { calls.shipFailed++; rawBy.get(seller)!.ships[d] = null; } }
          await tick('shipping', ++done, askTotal);
        });
      }
    }
    const result: SolveResult = solveFromRaw(raw, groupsAll, dest);
    const shipsUnchecked = dest ? usedBy(result).filter((s) => !rawBy.get(s)?.ships[dest]).length : usedBy(result).length;

    await save({ ...head, state: 'running', checkedAt, coverage: { groups: lots.size, of: all.length } }, raw);
    const incomplete = calls.limited || calls.timedOut || calls.failed > 0 || rest.length > 0 || lots.size < all.length;
    await save({
      ...head, state: incomplete ? 'partial' : 'ready', checkedAt, coverage: { groups: lots.size, of: all.length, shipsUnchecked }, balancedSameAsFewest: balancedSameAsFewest(result),
      rest: { groups: rest.length, parts: Math.round(rest.reduce((n, g) => n + g.cost, 0) * 1e4) / 1e4 }, calls, result,
    });
    await db.update(wantedPlans).set({ progress: null }).where(eq(wantedPlans.id, planId));
  } catch (e) {
    console.error('[plan-sellers]', (e as Error).message);
    await save({ v: 1, state: 'failed', error: (e as Error).message.slice(0, 300) }).catch(() => {});
    await db.update(wantedPlans).set({ progress: null }).where(eq(wantedPlans.id, planId)).catch(() => {});
  }
}
