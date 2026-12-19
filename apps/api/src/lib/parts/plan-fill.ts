// 구매 계획의 수량 배정 (PRD v1 R1 · R2 · R3): Studio 견적과 같은 공통 배정 함수(allocate.ts)를 읽는다. 계획이 배정을 따로 만들지 않는다.
// 같은 품목 · 색 · 허용 상태의 자리(보이는/안 보이는, 여러 줄)를 합쳐 매물을 한 번씩만 깎고, 묶음의 결과를 자리 수량 비례로 나눈다.
// 금액은 정수 마이크로 단위로만 더한다 (평균 단가에 수량을 다시 곱하지 않는다).
import { allocateFromLots, apportion, type AllocBasis, type AllocDemand } from './allocate';
import type { Cond, Market } from './optimize';

export type Basis = AllocBasis;
export const MICRO = 1e6;
export const fromMicros = (m: number) => Math.round(m) / MICRO;
/** 채운 수량 · 금액으로 본 평균 단가 (표시용 — 합계는 이것에 수량을 다시 곱하지 않고 micros를 더한다) */
export const unitOfTakes = (qty: number, m: number): number => (qty > 0 ? Math.round(m / qty) / MICRO : 0);

/** 자리 하나: id는 부르는 쪽의 열쇠, conds는 허용한 상태 (하나면 그 상태로 정한 것) */
export type SlotDemand = { id: number; itemId: string; blColor: number; conds: Cond[]; qty: number };
export type Take = { cond: Cond; qty: number; micros: number };
/** blind: 매물은 있지만 단가별 수량을 보지 못한 수량(상세 미확인) · short: 시장에 없는 수량 (아직 안 물어본 것 포함) */
export type SlotFill = { takes: Take[]; blind: number; short: number };

/** 자리들을 한꺼번에 배정한다. 결과는 자리 id별 — 새것/중고 하나로 정한 자리가 먼저 채우고 둘 다 허용한 자리가 남은 매물을 쓴다 (allocateFromLots) */
export function fillSlots(slots: SlotDemand[], quote: Market['quote'], basis: Basis): Map<number, SlotFill> {
  const demands: AllocDemand[] = slots.map((s) => ({ id: String(s.id), itemId: s.itemId.toLowerCase(), blColor: s.blColor, cond: s.conds.length === 1 ? (s.conds[0] === 'N' ? 'new' : 'used') : 'any', qty: Math.floor(s.qty) }));
  const original = new Map(slots.map((s) => [s.itemId.toLowerCase(), s.itemId])); // 묶음은 소문자 품목으로, 시세는 원래 표기로 읽는다
  const res = allocateFromLots(demands, (item, color, cond) => quote(original.get(item) ?? item, color, cond), basis);
  const out = new Map<number, SlotFill>();
  // 묶음마다: 매물 묶음(allocations)을 자리의 값 아는 수량 비례로 나눈다 (행 합 = 자리 수량, 열 합 = 매물 수량)
  const byGroup = new Map<string, number[]>();
  res.lines.forEach((l, i) => { if (l.groupId) byGroup.set(l.groupId, [...(byGroup.get(l.groupId) ?? []), i]); });
  for (const g of res.groups) {
    const idx = byGroup.get(g.id) ?? [];
    const room = idx.map((i) => res.lines[i]!.pricedQty);
    const takes = idx.map((): Take[] => []);
    for (const a of g.allocations) {
      const part = apportion(a.qty, room, room);
      part.forEach((q, k) => {
        if (q <= 0) return; room[k]! -= q;
        const t = takes[k]!.find((x) => x.cond === a.cond); const m = q * a.unitMicro;
        if (t) { t.qty += q; t.micros += m; } else takes[k]!.push({ cond: a.cond, qty: q, micros: m });
      });
    }
    idx.forEach((i, k) => {
      const l = res.lines[i]!;
      // 줄의 금액은 묶음의 금액을 수량 비례로 나눈 값 (Studio 견적과 같다). 상태별 칸은 그 안에서 나눈다
      if (l.costMicro !== null && takes[k]!.length) { const m = apportion(l.costMicro, takes[k]!.map((t) => t.micros)); takes[k]!.forEach((t, j) => { t.micros = m[j]!; }); }
      out.set(Number(l.id), { takes: takes[k]!, blind: l.missing.detail_unconfirmed, short: l.missing.out_of_stock + l.missing.not_looked_up + l.missing.needs_mapping });
    });
  }
  for (const l of res.lines) if (!out.has(Number(l.id))) out.set(Number(l.id), { takes: [], blind: 0, short: l.qty });
  return out;
}

/** 한 후보(한 시세)를 혼자 샀을 때의 평균 단가 — 제안 비교용 (매물을 쓰지 않는다). 채울 수 없으면 null */
export function soloUnit(itemId: string, blColor: number, cond: Cond, q: NonNullable<ReturnType<Market['quote']>>, need: number, basis: Basis): number | null {
  const f = fillSlots([{ id: 0, itemId, blColor, conds: [cond], qty: need }], () => q, basis).get(0)!;
  const t = f.takes[0];
  return t ? unitOfTakes(t.qty, t.micros) : null;
}
