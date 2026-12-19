// 공통 배정 (PRD R1 · R3 · 인수 테스트 T01~T04 · T07 · T08 · T12): 같은 매물을 두 번 쓰지 않고, 모자란 수량은 이유별로 한 번씩만, 금액은 정수 마이크로 단위
import { describe, expect, it } from 'vitest';
import { allocateFromLots, apportion, MICRO, settleMoney, type AllocDemand } from '../src/lib/parts/allocate';
import type { Cond, Quote } from '../src/lib/parts/optimize';

const q = (qty: number, unit: number, ladder?: [number, number][], min: number | null = unit): Quote => ({ unit, min, qty, lots: ladder?.length ?? 1, ...(ladder ? { ladder } : {}) });
const market = (m: Record<string, Quote | null>) => (i: string, c: number, cond: Cond) => (m[`${i}:${c}:${cond}`] as Quote | null | undefined);
const d = (id: string, qty: number, cond: AllocDemand['cond'] = 'new', itemId: string | null = 'A', blColor: number | null = 1): AllocDemand => ({ id, itemId, blColor, cond, qty });
const units = (m: number | null) => (m === null ? null : m / MICRO);

describe('allocateFromLots', () => {
  it('T03: two source lines with the same item, colour and condition share each lot once (1×10 and 2×145 → 155, not 20)', () => {
    const r = allocateFromLots([d('x', 1), d('y', 1)], market({ 'A:1:N': q(3, 100, [[1, 10], [2, 145]]) }));
    expect(units(r.subtotalMicro)).toBe(155);
    expect(r.lines.map((l) => units(l.costMicro))).toEqual([77.5, 77.5]); // 배정 수량 비례로 나눠도 합이 같다
    expect(r.pricedQty).toBe(2); expect(r.fullTotalMicro).toBe(155 * MICRO);
  });
  it('T02: 100 needed, 3 in the whole market, no lot detail → 97 short + 3 unconfirmed, no 1,000 and no full total', () => {
    const r = allocateFromLots([d('x', 100)], market({ 'A:1:N': q(3, 10, undefined, 10) }));
    expect(r.missingByReason).toEqual({ out_of_stock: 97, detail_unconfirmed: 3, not_looked_up: 0, needs_mapping: 0 });
    expect(r.pricedQty).toBe(0); expect(r.subtotalMicro).toBeNull(); expect(r.fullTotalMicro).toBeNull();
    const empty = allocateFromLots([d('x', 100)], market({ 'A:1:N': q(3, 10, [], 10) })); // 목록이 빈 배열이어도 같다
    expect(empty.missingByReason.out_of_stock).toBe(97); expect(empty.subtotalMicro).toBeNull();
  });
  it('T08: the 25 listed lots cover 80 of 100 and the whole market has 200 → 80 priced + 20 detail unconfirmed, not out of stock', () => {
    const ladder: [number, number][] = Array.from({ length: 25 }, (_, i) => [i < 20 ? 3 : 4, 1 + i / 100]);
    const have = ladder.reduce((s, [n]) => s + n, 0); // 3×20 + 4×5 = 80
    expect(have).toBe(80);
    const r = allocateFromLots([d('x', 100)], market({ 'A:1:N': q(200, 1.5, ladder) }));
    expect(r.pricedQty).toBe(80); expect(r.missingByReason).toMatchObject({ detail_unconfirmed: 20, out_of_stock: 0 });
    expect(r.fullTotalMicro).toBeNull(); expect(r.subtotalMicro).not.toBeNull();
  });
  it('T04: used 60 × 50 + new 40 × 100 with either allowed → 7,000; used only → 40 short and 3,000 confirmed', () => {
    const m = market({ 'A:1:U': q(60, 50, [[60, 50]]), 'A:1:N': q(40, 100, [[40, 100]]) });
    const any = allocateFromLots([d('x', 100, 'any')], m);
    expect(units(any.fullTotalMicro)).toBe(7000);
    const used = allocateFromLots([d('x', 100, 'used')], m);
    expect(used.missingByReason.out_of_stock).toBe(40); expect(units(used.subtotalMicro)).toBe(3000); expect(used.fullTotalMicro).toBeNull();
  });
  it('T01: 100 needed with new 220 × 120 and used 150 · 199 · 200 × 50 → 5,000 whatever the used stock; new only is 12,000', () => {
    for (const used of [150, 199, 200]) {
      const m = market({ 'A:1:N': q(220, 120, [[220, 120]]), 'A:1:U': q(used, 50, [[used, 50]]) });
      const r = allocateFromLots([d('x', 100, 'any')], m);
      expect(units(r.fullTotalMicro)).toBe(5000); // 중고 재고가 150 · 199 · 200 어느 쪽이든 새것(120원)을 섞지 않는다
      expect(r.groups[0]!.allocations).toEqual([{ cond: 'U', qty: 100, unitMicro: 50 * MICRO, costMicro: 5000 * MICRO, kind: 'lot' }]);
      expect(units(allocateFromLots([d('x', 100, 'new')], m).fullTotalMicro)).toBe(12000);
    }
  });
  it('new-only and used-only demand take their lots first; an either-allowed demand only gets what is left', () => {
    const m = market({ 'A:1:N': q(10, 5, [[10, 5]]), 'A:1:U': q(10, 2, [[10, 2]]) });
    const r = allocateFromLots([d('any', 10, 'any'), d('u', 8, 'used')], m);
    const u = r.lines[1]!; const a = r.lines[0]!;
    expect(units(u.costMicro)).toBe(16);          // 중고 전용이 싼 중고 8개를 먼저
    expect(units(a.costMicro)).toBe(2 * 2 + 8 * 5); // 둘 다 허용은 남은 중고 2개와 새것 8개
  });
  it('T07: 1000 × 0.0021 USD → unit 0.0021 and subtotal 2.10, with integer micro maths', () => {
    const r = allocateFromLots([d('x', 1000)], market({ 'A:1:N': q(5000, 0.0021, [[5000, 0.0021]]) }));
    expect(r.subtotalMicro).toBe(2_100_000); expect(r.groups[0]!.allocations[0]!.unitMicro).toBe(2100);
  });
  it('the price of a lot is never rounded to a unit price first (1000 × 0.0049 + 1 × 0.0151 adds the exact micro cost)', () => {
    const r = allocateFromLots([d('x', 1001)], market({ 'A:1:N': q(2000, 0.01, [[1000, 0.0049], [1, 0.0151]]) }));
    expect(r.subtotalMicro).toBe(1000 * 4900 + 15100);
  });
  it('average basis: weighted average × demand, and the known shortage stays shown instead of counting as bought', () => {
    const r = allocateFromLots([d('x', 100)], market({ 'A:1:N': q(30, 0.5, [[10, 0.1]]) }), 'average');
    expect(units(r.subtotalMicro)).toBe(15); expect(r.missingByReason.out_of_stock).toBe(70); expect(r.fullTotalMicro).toBeNull();
    expect(r.groups[0]!.allocations[0]!.kind).toBe('average');
  });
  it('splits the reasons: not looked up, no stock, mapping missing — each piece once', () => {
    const r = allocateFromLots([d('a', 4, 'new', 'A', 1), d('b', 3, 'new', 'B', 1), d('c', 2, 'new', null, null), d('e', 5, 'new', 'D', 1)],
      market({ 'B:1:N': null, 'D:1:N': q(5, 1, [[5, 1]]) }));
    expect(r.missingByReason).toEqual({ out_of_stock: 3, detail_unconfirmed: 0, not_looked_up: 4, needs_mapping: 2 });
    expect(r.requiredQty).toBe(14); expect(r.pricedQty).toBe(5);
    expect(r.lines.every((l) => l.pricedQty + l.unpricedQty === l.qty)).toBe(true);
  });
  it('T12: all owned (nothing to buy) has no demand and no unconfirmed; nothing looked up has no total', () => {
    const none = allocateFromLots([], market({}));
    expect(none.requiredQty).toBe(0); expect(none.unpricedQty).toBe(0);
    expect(none.fullTotalMicro).toBe(0); // 살 것이 없으면 0원 (보유 완료) — 미조회(null)와 같지 않다
    expect(allocateFromLots([d('x', 0)], market({})).fullTotalMicro).toBe(0);
    const unknown = allocateFromLots([d('x', 7)], market({}));
    expect(unknown.subtotalMicro).toBeNull(); expect(unknown.fullTotalMicro).toBeNull(); expect(unknown.missingByReason.not_looked_up).toBe(7);
  });
  it('keeps line costs summing to the group cost and the qty identity for odd splits', () => {
    const r = allocateFromLots([d('a', 1), d('b', 1), d('c', 1)], market({ 'A:1:N': q(3, 1, [[1, 0.3333], [2, 0.3334]]) }));
    expect(r.lines.reduce((s, l) => s + (l.costMicro ?? 0), 0)).toBe(r.subtotalMicro);
  });
});

describe('settleMoney / apportion', () => {
  it('rounds the total once and makes the row subtotals add up to it (largest remainder)', () => {
    const { rows, total } = settleMoney([1_004_000, 1_004_000, 1_004_000], 2); // 각 1.004 → 합 3.012 → 3.01
    expect(total).toBe(3.01); expect(Math.round(rows.reduce((s, v) => s + v, 0) * 100) / 100).toBe(3.01);
  });
  it('apportions whole numbers without losing or inventing a piece', () => {
    expect(apportion(5, [1, 1, 1])).toEqual([2, 2, 1]); expect(apportion(0, [3, 3])).toEqual([0, 0]);
    expect(apportion(4, [2, 2], [2, 2]).reduce((s, v) => s + v, 0)).toBe(4);
  });
});
