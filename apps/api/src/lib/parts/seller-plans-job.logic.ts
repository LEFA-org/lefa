// 판매자 인지 계획 작업(S3)의 순수 규칙: 계획 → 수요 그룹, 그룹 고르기, 응답 → 풀이기 입력. 네트워크 · DB 없음
import type { SellerLot as ApiLot, SellerShipInfo } from '../bricklink';
import type { Plan } from './optimize';
import { makeCostModel } from './seller-plans-cost';
import { solve, type Group, type GroupLots, type SellerLot, type SellerTerms, type SolveResult } from './seller-plans';
import { isStoreName } from './store-link.logic';

/** 수요 그룹 + 풀이기에 안 들어가는 정보 (비용 비중 · 계획이 본 재고) */
export type GroupInfo = {
  group: Group;
  /** 계획이 확인한 금액 (계획의 통화) — 비용 큰 그룹부터 판매자를 본다 */
  cost: number;
  /** 계획이 판매 중이라고 본 그룹인가. false = 아무도 충분히 안 판다(단가 없음) → 판매자 조회 없이 no_stock */
  stocked: boolean;
  /** 계획이 본 시장 전체 재고(개). 모르면 null */
  supply: number | null;
};

/** 같은 (품목 · 색 · 상태)의 사려는 수량을 합친다 — allocate와 같은 그룹이다. 내 부품으로 채운 것은 이미 빠져 있다 (buys만 본다) */
export function groupsOfPlan(plan: Pick<Plan, 'lines'>): GroupInfo[] {
  const map = new Map<string, GroupInfo>();
  for (const line of plan.lines) {
    for (const b of line.buys) {
      if (!b.itemId || b.blColor === null || !(b.qty > 0)) continue;
      const id = `${b.itemId}:${b.blColor}:${b.condition}`;
      const g = map.get(id) ?? { group: { id, itemId: b.itemId, blColor: b.blColor, cond: b.condition, qty: 0, lineIds: [] }, cost: 0, stocked: false, supply: null };
      g.group.qty += b.qty;
      const lineId = `${line.part}:${line.color}`;
      if (!g.group.lineIds.includes(lineId)) g.group.lineIds.push(lineId);
      g.cost += b.cost ?? 0;
      if (b.unit !== null) g.stocked = true;
      if (b.supply !== null && (g.supply === null || b.supply > g.supply)) g.supply = b.supply;
      map.set(id, g);
    }
  }
  return [...map.values()].sort((a, b) => (a.group.id < b.group.id ? -1 : a.group.id > b.group.id ? 1 : 0));
}

/** 판매자를 볼 그룹: 판매 중인 그룹을 비용 큰 순(동률은 id)으로 maxGroups개. 나머지는 rest */
export function pickGroups(all: GroupInfo[], maxGroups: number): { picked: GroupInfo[]; rest: GroupInfo[] } {
  const stocked = all.filter((g) => g.stocked).sort((a, b) => b.cost - a.cost || (a.group.id < b.group.id ? -1 : 1));
  const picked = stocked.slice(0, Math.max(0, maxGroups));
  const keep = new Set(picked.map((g) => g.group.id));
  return { picked, rest: stocked.filter((g) => !keep.has(g.group.id)) };
}

/** 이 그룹이 허용하는 상태 (X는 둘 다) */
export const condsOfGroup = (c: Group['cond']): ('N' | 'U')[] => (c === 'N' ? ['N'] : c === 'U' ? ['U'] : ['N', 'U']);

/** 모사 서버의 lot 응답 → 풀이기 lot. 판매자 이름은 매장 링크에 쓸 수 있는 것만 (seller, 없으면 store) */
export function lotsFromApi(rows: ApiLot[], cond: 'N' | 'U'): SellerLot[] {
  const seen = new Set<string>();
  const out: SellerLot[] = [];
  rows.forEach((l, i) => {
    const seller = isStoreName(l.seller) ? l.seller : isStoreName(l.store) ? l.store : null;
    if (!seller) return;
    const key = `${seller}:${l.lot ?? `i${i}${cond}`}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ key, seller, ...(l.lot ? { lot: l.lot } : {}), cond, unit: Math.round(l.unit * 1e6), qty: l.qty, countryCode: l.countryCode === 'UK' || l.countryCode?.toUpperCase() === 'UK' ? 'GB' : l.countryCode, feedback: l.feedback });
  });
  return out;
}

/** 그룹 하나의 lot 응답들(상태별)을 합친다. totalListings: 응답이 말한 전체 판매 건수 (lot 수) */
export function groupLots(id: string, parts: { cond: 'N' | 'U'; rows: ApiLot[]; totalListings: number }[], supply: number | null): { group: string; lots: SellerLot[]; seenQty: number; marketQty: number | null } {
  const lots = parts.flatMap((p) => lotsFromApi(p.rows, p.cond));
  const seenQty = lots.reduce((n, l) => n + l.qty, 0);
  // 본 목록이 전체 판매 건수보다 짧으면 K 너머에 더 있다 — 시장 재고(계획이 본 수량)가 본 것보다 커 보이게 해서 beyond_lookup으로 가린다
  const truncated = parts.some((p) => p.totalListings > p.rows.length);
  return { group: id, lots, seenQty, marketQty: truncated ? Math.max(supply ?? 0, seenQty + 1) : seenQty };
}

/** 후보 판매자를 배송 견적 · 최소 구매를 물을 순서로: 수요를 많이 덮는 순 (동률은 id). limit개 */
export function rankSellers(groups: readonly Pick<Group, 'id' | 'qty'>[], lots: ReadonlyMap<string, { lots: SellerLot[] }>, limit: number): string[] {
  const cover = new Map<string, number>();
  for (const g of groups) {
    const per = new Map<string, number>();
    for (const l of lots.get(g.id)?.lots ?? []) per.set(l.seller, (per.get(l.seller) ?? 0) + l.qty);
    for (const [s, q] of per) cover.set(s, (cover.get(s) ?? 0) + Math.min(q, g.qty));
  }
  return [...cover].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, Math.max(0, limit)).map(([s]) => s);
}

/** 배송 조회 응답 → 풀이기의 판매자 조건. info가 null이면 (못 읽었다) 아는 것만: 국가, 배송 가능 여부 모름 → 추정으로 간다 */
export function termsOf(seller: string, country: string, info: SellerShipInfo | null): SellerTerms {
  if (!info) return { seller, country, shipsTo: null };
  const q = info.quote;
  // 공식(formula)인데 통화를 모르면 쓰지 않는다 — 추정으로
  const ok = (v: number | null | undefined) => v == null || (Number.isFinite(v) && v >= 0); // 음수 · 비정상 값이 하나라도 있으면 견적 전체를 쓰지 않는다 (저장된 원자료가 옛 값이어도)
  const usable = q && !(q.kind === 'formula' && !q.currency) && ok(q.base) && ok(q.per100g) && ok(q.maxG) && ok(q.freeOver) ? q : null;
  return {
    seller, country,
    shipsTo: info.closed ? false : info.shipsTo,
    ...(info.minBuy ? { minBuy: info.minBuy } : {}),
    ...(usable ? { quote: { kind: usable.kind, ...(usable.base != null ? { base: usable.base } : {}), ...(usable.per100g != null ? { per100g: usable.per100g } : {}), ...(usable.maxG != null ? { maxG: usable.maxG } : {}), ...(usable.freeOver != null ? { freeOver: usable.freeOver } : {}), currency: usable.currency ?? 'USD' } } : {}),
  };
}

/** market.fx(1 USD = rates[통화])를 풀이기의 환율표로: rates[c] = 통화 c 1단위가 계획의 통화로 얼마인가 */
export function solverFx(currency: string, usdRates: Readonly<Record<string, number>>): { base: string; rates: Record<string, number> } {
  const base = usdRates[currency] ?? 1;
  return { base: currency, rates: Object.fromEntries(Object.entries(usdRates).filter(([c, r]) => c !== currency && r > 0).map(([c, r]) => [c, base / r])) };
}

/** 도착국: 프로필의 나라(두 글자) → 없으면 계획의 통화로 어림(KRW → KR, JPY → JP) → 없음 */
export function destOf(profileCountry: string | null | undefined, currency: string): string | null {
  if (profileCountry && /^[A-Za-z]{2}$/.test(profileCountry)) return profileCountry.toUpperCase();
  return currency === 'KRW' ? 'KR' : currency === 'JPY' ? 'JP' : null;
}

/**
 * market.sellers: 작업이 받은 원자료. 배송지(도착국)에 의존하지 않는다 — lot 목록은 배송지로 거르지 않고, 판매자의 배송 조건은 배송지마다(기본 KR · US + 그 사람의 나라) 따로 담는다.
 * 그래서 방문자가 배송지를 바꿔도 (S4 loader가) 이 원자료로 solveFromRaw를 순수 함수로 다시 돌릴 수 있다. 배송지별 조건이 없는 나라(기타)는 추정 배송 · 세금 미포함으로 풀린다
 */
export type SellersRaw = {
  v: 2; at: string; currency: string;
  /** 1 USD = rates[통화] (계획이 읽은 환율) */
  usdRates: Record<string, number>;
  /** 배송 조건을 물어 둔 배송지 */
  dests: string[];
  /** 그룹마다 받은 lot (배송지와 무관). 판매 중이 아니라고 본 그룹은 lots가 빈 채로 있다 */
  groups: GroupLots[];
  /** 부품(품목)마다 무게(g, BrickLink 카탈로그). 모르는 부품은 없다 → 그 부품이 든 주문은 공식 배송 견적을 못 쓰고 추정으로 간다. 배송지와 무관하다 */
  weights?: Record<string, number>;
  /** lot에 나온 판매자 전부: 국가와 배송지별 배송 조건 (null = 못 읽었다, 비어 있으면 묻지 않았다 — 수요를 많이 덮는 상위 maxShipQuotes곳만 묻는다) */
  sellers: { seller: string; country: string; ships: Record<string, SellerShipInfo | null> }[];
};

/** 원자료 + 수요 그룹 + 배송지 → 계획 3종. 순수 함수 — 같은 입력이면 같은 결과 (작업도, 화면 loader도 같은 함수를 쓴다) */
export function solveFromRaw(raw: SellersRaw, groups: readonly Group[], dest: string | null): SolveResult {
  const lots = new Map(raw.groups.map((g) => [g.group, g] as const));
  const d = dest?.toUpperCase() ?? null;
  const terms = new Map(raw.sellers.map((s) => [s.seller, termsOf(s.seller, s.country, (d ? s.ships[d] : null) ?? null)] as const));
  const withWeight = groups.map((g) => (g.weightG == null && raw.weights?.[g.itemId] != null ? { ...g, weightG: raw.weights[g.itemId] } : g));
  return solve({ groups: withWeight, lots, sellers: terms, cost: makeCostModel({ dest: d, fx: solverFx(raw.currency, raw.usdRates) }) });
}

/** 균형(C)이 판매자 최소(B)와 같은 계획인가: 판매자 집합 · 총액이 같다 (화면이 "같은 계획"으로 합쳐 보여 줄 수 있게) */
export function balancedSameAsFewest(r: Pick<SolveResult, 'fewest' | 'balanced'>): boolean {
  const ids = (p: SolveResult['balanced']) => p.perSeller.map((s) => s.seller).sort().join('|');
  return ids(r.balanced) === ids(r.fewest) && r.balanced.landed.total === r.fewest.landed.total;
}
