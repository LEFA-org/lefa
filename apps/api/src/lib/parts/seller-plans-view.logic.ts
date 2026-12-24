// 판매자 인지 구매 계획의 화면용 계약 (S4) — 순수 규칙. 저장된 원자료(market.sellers) + 지금의 수요 그룹 + 배송지 → 카드 3장 · 판매자 표 · 범위(coverage).
// 승인한 변경이 있으면 수요 그룹이 저장 당시와 다르다: 원자료에 없는 그룹은 'unreached'로 남고, 있는 그룹은 지금의 수량으로 다시 푼다. 네트워크 · DB 없음
import { COST_CONFIG } from './seller-plans-cost-config';
import { blStoreHref } from './store-link.logic';
import { balancedSameAsFewest, solveFromRaw, termsOf, type GroupInfo, type SellersRaw } from './seller-plans-job.logic';
import type { PlanId, PlanResult, SolveResult } from './seller-plans';
import type { VariantsState } from './seller-plans-job';

export const PLAN_ORDER: readonly PlanId[] = ['cheapest', 'fewest', 'balanced'];
/** 추천은 균형(C) */
export const RECOMMENDED: PlanId = 'balanced';
/** 배송지 선택에서 "그 밖의 나라" (배송 · 세금을 추정으로 푼다) */
export const OTHER_DEST = 'other';

export type SellerPlanCard = {
  id: PlanId; recommended: boolean;
  sellers: number; parcels: number;
  /** 금액은 계획의 통화 단위 */
  parts: number; fill: number; ship: number; fee: number; tax: number | null; total: number;
  /** 배송비가 추정인 판매자 수 (0이면 모두 판매자 견적) */
  shipEstimated: number;
  taxNote: 'not_included' | 'estimated' | 'estimated_origin' | null;
  /** 세금 표시의 근거 (taxNote와 같은 값, 없으면 'none'): 세금이 0이어도 이 값으로 "추정 0"인지 "세금 없음"인지 가린다.
   *  not_included = 세금 미포함인 판매자가 있다, estimated = 추정 세금, estimated_origin = 추정이고 판매자 국가를 원산지로 어림(근거가 약하다), none = 계산한 세금이 없다 */
  taxBasis: 'estimated' | 'estimated_origin' | 'not_included' | 'none';
  /** 결제 수수료가 가정값(설정의 assumption)으로 계산됐다 — fee > 0일 때. 사실처럼 보이면 안 된다 */
  feeEstimated: boolean;
  /** 못 산 줄(재고 없음 · 조회 범위 밖 · 조회하지 못함)과 그 개수 */
  short: { lines: number; pieces: number };
};
export type SellerPlanLot = { group: string; itemId: string; blColor: number; cond: 'N' | 'U' | 'X'; qty: number; unit: number; lot: number | null; href: string | null };
export type SellerPlanRow = {
  seller: string; country: string;
  parts: number; fill: number; ship: number; shipBasis: 'actual' | 'estimated'; shipRoute: 'verified' | 'partial' | 'unverified' | 'fallback' | null; fee: number; tax: number | null; total: number;
  lines: number; pieces: number;
  /** 이 배송지로 보내는지 판매자 조건을 읽어 확인했다 (false = 확인 못 함 — 조회 실패 · 한도 · 반복 한도 · 배송지가 other. 배송 · 세금은 추정) */
  shipsKnown: boolean;
  /** 그 판매자 매장 (모양이 안 맞는 이름이면 null) */
  href: string | null;
  lots: SellerPlanLot[];
};
export type SellerPlansViewState = VariantsState | 'queued';
export type SellerPlansView = {
  state: SellerPlansViewState;
  /** 풀이에 쓴 배송지 (null = 모름 · 그 밖의 나라) · 저장 당시(사람의 나라) 기본값 · 고를 수 있는 값 */
  dest: string | null; destDefault: string | null; destinations: string[];
  currency: string | null; checkedAt: string | null;
  progress: { asked: number; total: number; phase?: 'sellers' | 'shipping' | 'solve' } | null;
  coverage: {
    /** 판매자를 본 그룹 / 지금 계획의 전체 그룹 */
    groups: number; of: number;
    /** 원자료에 없는 그룹(승인으로 새로 생겼거나 조회 범위 밖)과 그 부품 금액 */
    unreached: { groups: number; parts: number };
    /** 이 배송지로 안 보내서 후보에서 뺀 판매자 · lot 수 (판매자가 알려 준 경우만) */
    shipsExcluded: { sellers: number; lots: number };
    /** 계획에 쓰였지만 이 배송지로 보내는지 확인하지 못한 판매자 수 (표의 shipsKnown = false) */
    shipsUnchecked: { sellers: number };
  };
  /** 균형(C)이 판매자 최소(B)와 판매자 집합 · 총액이 같은 계획이다 — 화면이 두 카드를 같다고 알릴 수 있다 */
  balancedSameAsFewest: boolean;
  /** 부품 무게를 아는 품목 수 / 판매할 lot이 있는 품목 수 (모르는 품목이 든 주문은 추정 배송) */
  weights: { known: number; of: number } | null;
  recommended: PlanId;
  /** 도착국별 면세 문턱 (설정의 값, USD) — 화면이 따로 숫자를 들고 있지 않게. 소포별 · 물품가격 기준, 넘으면 전체 과세 */
  taxThresholds: { KR: { usd: number; usOriginUsd: number } };
  plans: SellerPlanCard[];
  rows: Partial<Record<PlanId, SellerPlanRow[]>>;
};

const r6 = (micro: number) => Math.round(micro) / 1e6;

/** 배송지 값(쿼리) → 대문자 두 글자 나라 | null(그 밖의 나라) | undefined(없음 · 잘못됨 → 기본값) */
export function parseDest(v: string | null | undefined): string | null | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  if (v.toLowerCase() === OTHER_DEST) return null;
  return /^[A-Za-z]{2}$/.test(v) ? v.toUpperCase() : undefined;
}

/** 이 배송지로 안 보낸다고 알려 준 판매자와 그 판매자의 lot 수 (lot은 그룹마다 센다) */
export function shipsExcluded(raw: SellersRaw, dest: string | null): { sellers: number; lots: number } {
  if (!dest) return { sellers: 0, lots: 0 };
  const no = new Set(raw.sellers.filter((s) => termsOf(s.seller, s.country, s.ships[dest] ?? null).shipsTo === false).map((s) => s.seller));
  if (!no.size) return { sellers: 0, lots: 0 };
  let lots = 0;
  for (const g of raw.groups) for (const l of g.lots) if (no.has(l.seller)) lots++;
  return { sellers: no.size, lots };
}

function cardOf(id: PlanId, r: PlanResult): SellerPlanCard {
  const l = r.landed;
  const short = r.assignment.short;
  return {
    id, recommended: id === RECOMMENDED, sellers: l.sellers, parcels: r.perSeller.length,
    parts: r6(l.parts), fill: r6(l.fill), ship: r6(l.ship), fee: r6(l.fee), tax: l.tax === null ? null : r6(l.tax), total: r6(l.total),
    shipEstimated: l.shipEstimated, taxNote: l.taxNote, taxBasis: l.taxNote ?? 'none', feeEstimated: l.fee > 0 && COST_CONFIG.paymentFee.basis === 'assumption',
    short: { lines: short.length, pieces: short.reduce((n, s) => n + s.qty, 0) },
  };
}

function rowsOf(r: PlanResult, byGroup: ReadonlyMap<string, GroupInfo['group']>, known: ReadonlySet<string>): SellerPlanRow[] {
  const takes = new Map<string, SellerPlanLot[]>();
  for (const t of r.assignment.takes) {
    const g = byGroup.get(t.group);
    const list = takes.get(t.seller) ?? [];
    list.push({ group: t.group, itemId: g?.itemId ?? '', blColor: g?.blColor ?? 0, cond: g?.cond ?? 'X', qty: t.qty, unit: r6(t.unit), lot: t.lot ?? null, href: blStoreHref(t.seller, t.lot) });
    takes.set(t.seller, list);
  }
  return r.perSeller.map((s) => ({
    seller: s.seller, country: s.countryCode,
    parts: r6(s.parts), fill: r6(s.fill), ship: r6(s.ship), shipBasis: s.shipBasis, shipRoute: s.shipRoute ?? null, fee: r6(s.fee), tax: s.tax === null ? null : r6(s.tax), total: r6(s.total),
    lines: s.lines, pieces: s.pieces, shipsKnown: known.has(s.seller), href: blStoreHref(s.seller),
    lots: (takes.get(s.seller) ?? []).sort((a, b) => (a.group < b.group ? -1 : a.group > b.group ? 1 : (a.lot ?? 0) - (b.lot ?? 0))),
  }));
}

/** 저장된 원자료 + 지금의 수요 그룹 + 배송지로 푼 결과. 같은 입력이면 같은 결과 (작업이 푼 것과 같은 함수) */
export function solveView(raw: SellersRaw, groups: readonly GroupInfo[], dest: string | null): SolveResult {
  return solveFromRaw(raw, groups.map((g) => g.group), dest);
}

export type ViewInput = {
  state: SellerPlansViewState;
  currency: string | null; checkedAt: string | null; destDefault: string | null;
  progress: SellerPlansView['progress'];
  /** 저장된 원자료와 지금의 수요 그룹 (둘 다 있어야 푼다) */
  raw: SellersRaw | null; groups: readonly GroupInfo[];
  dest: string | null;
  /** 이미 푼 결과 (캐시) — 없으면 여기서 푼다 */
  solved?: SolveResult | null;
};

/** 화면용 계약 만들기. 풀 수 없는 상태(꺼짐 · 한도 · 실패 · 아직 진행 중)는 카드 · 표 없이 상태만 */
export function viewOf(i: ViewInput): SellerPlansView {
  const inRaw = new Set((i.raw?.groups ?? []).map((g) => g.group));
  const missing = i.groups.filter((g) => !inRaw.has(g.group.id));
  const base: SellerPlansView = {
    state: i.state, dest: i.dest, destDefault: i.destDefault,
    destinations: [...new Set([...(i.raw?.dests ?? []), ...(i.destDefault ? [i.destDefault] : [])])].sort().concat(OTHER_DEST),
    currency: i.currency, checkedAt: i.checkedAt, progress: i.progress,
    coverage: {
      groups: i.groups.length - missing.length, of: i.groups.length,
      unreached: { groups: missing.length, parts: Math.round(missing.reduce((n, g) => n + g.cost, 0) * 1e4) / 1e4 },
      shipsExcluded: i.raw ? shipsExcluded(i.raw, i.dest) : { sellers: 0, lots: 0 },
      shipsUnchecked: { sellers: 0 },
    },
    balancedSameAsFewest: false,
    weights: null, recommended: RECOMMENDED, taxThresholds: { KR: { usd: COST_CONFIG.tax.KR.dutyFreeUsd, usOriginUsd: COST_CONFIG.tax.KR.dutyFreeUsOriginUsd } }, plans: [], rows: {},
  };
  if (!i.raw || (i.state !== 'ready' && i.state !== 'partial')) return base;
  const solved = i.solved ?? solveView(i.raw, i.groups, i.dest);
  const byGroup = new Map(i.groups.map((g) => [g.group.id, g.group] as const));
  const withLots = new Set(i.raw.groups.filter((g) => g.lots.length > 0).map((g) => i.groups.find((x) => x.group.id === g.group)?.group.itemId).filter((x): x is string => !!x));
  // 이 배송지의 판매자 조건을 읽은 판매자 (null = 조회 실패, undefined = 묻지 않음, other = 없음)
  const known = new Set(i.dest ? i.raw.sellers.filter((x) => !!x.ships[i.dest!]).map((x) => x.seller) : []);
  const used = new Set(PLAN_ORDER.flatMap((id) => solved[id].perSeller.map((x) => x.seller)));
  return {
    ...base,
    coverage: { ...base.coverage, shipsUnchecked: { sellers: [...used].filter((x) => !known.has(x)).length } },
    balancedSameAsFewest: balancedSameAsFewest(solved),
    // 승인으로 그룹이 달라져 원자료에 없는 줄이 생기면 "ready"가 아니라 일부만 본 결과다
    state: i.state === 'ready' && missing.length > 0 ? 'partial' : i.state,
    weights: { known: [...withLots].filter((id) => i.raw!.weights?.[id] != null).length, of: withLots.size },
    plans: PLAN_ORDER.map((id) => cardOf(id, solved[id])),
    rows: Object.fromEntries(PLAN_ORDER.map((id) => [id, rowsOf(solved[id], byGroup, known)])),
  };
}

/** 작품 Parts 탭 요약 카드용: 세 합계 · 판매자 수 · 소포 수 · 추천 · 배송지 · 구매 계획으로 가는 링크용 id */
export type SellerPlansSummary = {
  listId: string; currency: string; state: SellerPlansViewState; dest: string | null; recommended: PlanId;
  balancedSameAsFewest: boolean;
  totals: Record<PlanId, number>; sellers: Record<PlanId, number>; parcels: Record<PlanId, number>;
  shipEstimated: Record<PlanId, number>; taxNote: SellerPlanCard['taxNote'];
};
/** 풀린 결과가 없으면(진행 중 · 꺼짐 · 실패) null — 카드를 그리지 않는다 */
export function summaryOf(listId: string, v: SellerPlansView): SellerPlansSummary | null {
  if (!v.currency || v.plans.length !== PLAN_ORDER.length) return null;
  const by = (f: (c: SellerPlanCard) => number) => Object.fromEntries(v.plans.map((c) => [c.id, f(c)])) as Record<PlanId, number>;
  return {
    listId, currency: v.currency, state: v.state, dest: v.dest, recommended: v.recommended, balancedSameAsFewest: v.balancedSameAsFewest,
    totals: by((c) => c.total), sellers: by((c) => c.sellers), parcels: by((c) => c.parcels), shipEstimated: by((c) => c.shipEstimated),
    taxNote: v.plans.find((c) => c.id === v.recommended)?.taxNote ?? null,
  };
}
