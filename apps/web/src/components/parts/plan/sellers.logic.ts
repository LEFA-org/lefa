// 구매 계획 3종 화면(S5)의 순수 규칙: 카드 순서 · 비교 문구의 값 · 못 산 줄 · 판매자별 목록 파일. 컴포넌트는 이 값만 그린다 (DOM · 네트워크 없음).
// 계약(SellerPlansView)은 API가 만든다 — 여기서는 모양만 읽고, 금액을 다시 계산하지 않는다 (카드의 합계가 유일한 원본).
import type { Plan } from '@api/lib/parts/optimize';
import { toBrickLinkXml, type BrickLinkItem } from '@api/lib/parts/io';
import type { PlanId } from '@api/lib/parts/seller-plans';
import type { SellerPlanCard, SellerPlanLot, SellerPlanRow, SellerPlansView } from '@api/lib/parts/seller-plans-view.logic';

/** 화면의 카드 순서: 최저가 · 균형(추천) · 판매자 최소. 계약의 순서(최저가 · 판매자 최소 · 균형)와 다르다 */
export const PLAN_ORDER: readonly PlanId[] = ['cheapest', 'balanced', 'fewest'];

/** 진행 중인 상태 (카드는 틀만 보이고, 한 문장짜리 진행 줄이 나온다) */
export const isBusy = (s: SellerPlansView['state']) => s === 'queued' || s === 'running';
/** 카드와 표가 있는 상태 */
export const hasResult = (v: SellerPlansView) => (v.state === 'ready' || v.state === 'partial') && v.plans.length === PLAN_ORDER.length;

export function cardsOf(v: SellerPlansView): SellerPlanCard[] {
  return PLAN_ORDER.map((id) => v.plans.find((c) => c.id === id)).filter((c): c is SellerPlanCard => !!c);
}

/** 쿼리 · 링크에 쓰는 배송지 값: 그 밖의 나라(null)는 other */
export const destParam = (dest: string | null) => dest ?? 'other';

/** 비교 문구: 가장 싼 카드면 "가장 낮아요", 아니면 기준(추천) 카드와의 차이. 같으면 둘 다 없다 */
export function compareOf(card: SellerPlanCard, cards: readonly SellerPlanCard[], recommended: PlanId): { lowest: boolean; more: number | null } {
  const min = Math.min(...cards.map((c) => c.total));
  const ref = cards.find((c) => c.id === recommended);
  const lowest = card.total === min;
  const more = !lowest && ref && card.id !== ref.id && card.total > ref.total ? Math.round((card.total - ref.total) * 100) / 100 : null;
  return { lowest, more };
}

/** 카드 한 장의 4줄: 부품(최소 주문을 채우려 더 산 금액 포함) · 배송 · 수수료 · 세금(null이면 미포함) */
export function breakdownOf(c: SellerPlanCard) {
  return {
    parts: Math.round((c.parts + c.fill) * 100) / 100, fill: c.fill,
    ship: c.ship, shipEstimated: c.shipEstimated, shipAll: c.shipEstimated >= c.sellers && c.sellers > 0,
    fee: c.fee, feeEstimated: c.feeEstimated, tax: c.tax, taxBasis: c.taxBasis,
    /** 세금이 0원이어도 근거가 추정이면 "추정" (0원이 사실처럼 보이면 안 된다) */
    taxEstimated: c.tax !== null && (c.taxBasis === 'estimated' || c.taxBasis === 'estimated_origin'),
  };
}

// ───────── 부품 이름: 계약의 lot은 품목 · 색 번호만 있어, 이름은 화면이 가진 계획에서 찾는다

export type PartInfo = { name: string; colourName: string; color: number; itemId: string; blColor: number | null };
/** 계획 줄의 구매 그룹 키 (API의 groupsOfPlan과 같다: 품목:BL 색:상태) */
export const groupKey = (b: { itemId: string; blColor: number | null; condition: string }) => `${b.itemId}:${b.blColor}:${b.condition}`;

export function partIndex(plan: Pick<Plan, 'lines'>): Map<string, PartInfo & { qty: number }> {
  const m = new Map<string, PartInfo & { qty: number }>();
  for (const l of plan.lines) {
    for (const b of l.buys) {
      if (!b.itemId || b.blColor === null || !(b.qty > 0)) continue;
      const k = groupKey(b);
      const cur = m.get(k);
      if (cur) cur.qty += b.qty;
      else m.set(k, { name: l.name, colourName: b.colorName, color: l.color, itemId: b.itemId, blColor: b.blColor, qty: b.qty });
    }
  }
  return m;
}

/** 이 계획(3종 중 하나)이 못 채운 줄: 필요한 수량에서 판매자 표에 배정된 수량을 뺀 것. 많이 못 산 줄부터 */
export function uncoveredOf(index: ReadonlyMap<string, PartInfo & { qty: number }>, rows: readonly SellerPlanRow[]): (PartInfo & { key: string; short: number; need: number })[] {
  const got = new Map<string, number>();
  for (const r of rows) for (const l of r.lots) got.set(l.group, (got.get(l.group) ?? 0) + l.qty);
  const out: (PartInfo & { key: string; short: number; need: number })[] = [];
  for (const [key, info] of index) {
    const short = info.qty - (got.get(key) ?? 0);
    if (short > 0) out.push({ ...info, key, short, need: info.qty });
  }
  return out.sort((a, b) => b.short - a.short || (a.key < b.key ? -1 : 1));
}

/** 못 산 줄이 있는가: 카드가 센 값(short.lines) 또는 판매자를 못 본 줄(coverage.unreached) */
export const hasGap = (v: SellerPlansView, card: SellerPlanCard | undefined) => !!card && (card.short.lines > 0 || v.coverage.unreached.groups > 0);

// ───────── 목록 복사: 기존 BrickLink Wanted List 파일 모양(toBrickLinkXml)을 그대로 쓴다 — 새 내보내기 모양은 만들지 않는다

const condOf = (c: SellerPlanLot['cond']): BrickLinkItem['condition'] => (c === 'N' ? 'new' : c === 'U' ? 'used' : 'any');

/** 같은 (품목 · 색 · 상태)의 lot을 한 줄로 합친다 (한 판매자의 lot이 여럿이어도 줄은 하나) */
export function itemsOf(lots: readonly SellerPlanLot[]): BrickLinkItem[] {
  const m = new Map<string, BrickLinkItem>();
  for (const l of lots) {
    if (!l.itemId || !(l.qty > 0)) continue;
    const k = `${l.itemId}:${l.blColor}:${l.cond}`;
    const cur = m.get(k);
    if (cur) cur.qty += l.qty;
    else m.set(k, { itemId: l.itemId, color: l.blColor, qty: l.qty, condition: condOf(l.cond) });
  }
  return [...m.values()].sort((a, b) => (a.itemId < b.itemId ? -1 : a.itemId > b.itemId ? 1 : (a.color ?? 0) - (b.color ?? 0)));
}
export const sellerXml = (r: SellerPlanRow) => toBrickLinkXml(itemsOf(r.lots));
export const planXml = (rows: readonly SellerPlanRow[]) => toBrickLinkXml(itemsOf(rows.flatMap((r) => r.lots)));
export const kindsOf = (r: SellerPlanRow) => itemsOf(r.lots).length;

/** 판매자 줄의 부품 금액(소계): 부품 + 최소 주문을 채운 금액 */
export const subtotalOf = (r: SellerPlanRow) => Math.round((r.parts + r.fill) * 100) / 100;
