// 수량 기준 부품가 (PRD R3): 필요한 수량을 단가가 싼 매물부터 채운 금액. 순수 함수 — 밖에 묻지 않는다.
// 한 줄만 따로 볼 때(줄 펼침의 새것/중고 비교)의 계산이고, 줄이 여럿 겹치는 작품 전체는 allocateFromLots가 같은 규칙으로 한다.
// 재고 부족을 목록 유무보다 먼저 기록하고, 상세를 못 본 수량을 평균 · 최저 단가로 채우지 않는다 (최저 단가는 참고값일 뿐이다).
import { allocateFromLots, MICRO, type AllocBasis, type MissingByReason } from './allocate';
import type { Quote } from './optimize';

export type FillResult = {
  /** full: 필요한 수량을 매물로 다 채웠다 · partial: 일부만 단가를 안다 · none: 단가를 아는 수량이 없다 */
  state: 'full' | 'partial' | 'none';
  pricedQty: number; missing: MissingByReason;
  /** 단가를 아는 수량의 금액 (마이크로). 아는 수량이 없으면 null */
  costMicro: number | null;
  /** 단가를 아는 수량의 가중 평균 단가 (통화 단위). 값이 없으면 null — 평균 단가에 수량을 다시 곱해 금액을 만들지 않는다 */
  unit: number | null;
};

function fillWith(qNew: Quote | null | undefined, qUsed: Quote | null | undefined, cond: 'new' | 'any', need: number, basis: AllocBasis): FillResult {
  const r = allocateFromLots([{ id: 'x', itemId: 'x', blColor: 0, cond, qty: need }], (_i, _c, c) => (c === 'N' ? qNew : qUsed), basis);
  const l = r.lines[0]!;
  const priced = l.pricedQty;
  return {
    state: priced <= 0 ? 'none' : l.unpricedQty === 0 ? 'full' : 'partial',
    pricedQty: priced, missing: l.missing, costMicro: l.costMicro,
    unit: priced > 0 && l.costMicro !== null ? Math.round(l.costMicro / priced) / MICRO : null,
  };
}

/** q: 시세 한 칸 (undefined = 안 물어봤다, null = 파는 곳 없음). need: 필요한 수량 */
export function fillUnit(q: Quote | null | undefined, need: number, basis: AllocBasis = 'lowest'): FillResult {
  return fillWith(q, null, 'new', need, basis);
}

/** 새것과 중고를 함께 보고 싼 매물부터 채운다 ("새것과 중고 포함"): 같은 수량이면 새것만 채운 값보다 늘 같거나 싸다 */
export function fillUnitAny(qNew: Quote | null | undefined, qUsed: Quote | null | undefined, need: number, basis: AllocBasis = 'lowest'): FillResult {
  return fillWith(qNew, qUsed, 'any', need, basis);
}
