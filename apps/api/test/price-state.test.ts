// 가격 상태 두 가지 (2026-12-22): "새것"과 "새것과 중고 포함"(저장값 used). 중고만 고르는 선택지는 없다 — 중고 포함은 싼 매물부터 채우니 합계가 늘 새것만보다 같거나 싸다.
// 순수 함수라 DB 없이 돈다 (수량 채움 · 단가 · 저장값 해석 · 기본 기준 · 새로고침 간격 설정)
import { describe, expect, it } from 'vitest';
import { allocateFromLots, MICRO, type AllocBasis } from '../src/lib/parts/allocate';
import { fillUnit, fillUnitAny } from '../src/lib/parts/fill-price';
import { PRICE_BASES, PRICE_BASIS, parseBasis } from '../src/lib/parts/estimate-basis-config';
import { ESTIMATE_REFRESH } from '../src/lib/parts/estimate-lookup-config';
import { priceCondOf } from '../src/lib/parts/price-cond';
import type { Quote } from '../src/lib/parts/optimize';

// 새것: 싼 lot 10개 × 0.10, 20개 × 0.20, 30개 × 0.50 (전체 60개, 평균 0.30)
const NEW: Quote = { unit: 0.3, min: 0.1, qty: 60, lots: 3, ladder: [[10, 0.1], [20, 0.2], [30, 0.5]] };
// 얇은 중고: 2개 × 0.05 뒤로는 비싼 4개 × 0.90 — 중고만 쓰면 6개를 채울 때 새것보다 비싸다 ("새것이 중고보다 싸다")
const THIN_USED: Quote = { unit: 0.6, min: 0.05, qty: 6, lots: 2, ladder: [[2, 0.05], [4, 0.9]] };
// 두꺼운 중고: 싼 lot이 많다
const THICK_USED: Quote = { unit: 0.12, min: 0.03, qty: 100, lots: 5, ladder: [[40, 0.03], [60, 0.2]] };

const total = (qty: number, cond: 'new' | 'used' | 'any', used: Quote | null, basis: AllocBasis) => allocateFromLots([{ id: 'a', itemId: 'x', blColor: 5, cond, qty }], (_i, _c, c) => (c === 'N' ? NEW : used), basis).subtotalMicro! / MICRO;

describe('saved price state → the cond the estimate uses', () => {
  it('new stays new, and the saved “used” means new and used together (never used only)', () => {
    expect(priceCondOf('new')).toBe('new'); expect(priceCondOf('used')).toBe('any');
    expect(priceCondOf(null)).toBe('new'); expect(priceCondOf(undefined)).toBe('new');
  });
});

describe('new and used together is never above new only', () => {
  it('thin used stock: used only is dearer than new (the cause of “new is cheaper than used”), new and used together is cheaper than both', () => {
    const usedOnly = total(6, 'used', THIN_USED, 'lowest'); const newOnly = total(6, 'new', THIN_USED, 'lowest'); const both = total(6, 'any', THIN_USED, 'lowest');
    expect(usedOnly).toBeCloseTo(2 * 0.05 + 4 * 0.9, 9); expect(newOnly).toBeCloseTo(6 * 0.1, 9);
    expect(usedOnly).toBeGreaterThan(newOnly); // 중고만 고르게 두면 이렇게 거꾸로 나온다
    expect(both).toBeCloseTo(2 * 0.05 + 4 * 0.1, 9); expect(both).toBeLessThanOrEqual(newOnly); expect(both).toBeLessThan(usedOnly);
  });
  it('thick used stock: it takes the cheap used lots first', () => {
    const newOnly = total(50, 'new', THICK_USED, 'lowest'); const both = total(50, 'any', THICK_USED, 'lowest');
    expect(both).toBeCloseTo(40 * 0.03 + 10 * 0.1, 9); expect(both).toBeLessThanOrEqual(newOnly);
  });
  it('holds for the average basis too (one lot at the average unit per condition)', () => {
    for (const used of [THIN_USED, THICK_USED]) for (const qty of [1, 6, 50]) expect(total(qty, 'any', used, 'average')).toBeLessThanOrEqual(total(qty, 'new', used, 'average') + 1e-9);
  });
  it('with no used listing it is exactly the new price', () => {
    expect(total(30, 'any', null, 'lowest')).toBeCloseTo(total(30, 'new', null, 'lowest'), 9);
  });
  it('the one-line compare (fillUnitAny) gives the same unit the whole-work allocation does, and is ≤ the new unit', () => {
    for (const used of [THIN_USED, THICK_USED]) {
      const a = fillUnitAny(NEW, used, 6); const n = fillUnit(NEW, 6);
      expect(a.state).toBe('full'); expect(a.unit! * 6).toBeCloseTo(total(6, 'any', used, 'lowest'), 4); expect(a.unit!).toBeLessThanOrEqual(n.unit!);
    }
  });
});

describe('default price basis', () => {
  it('is the lowest (parts price by quantity); the old average stays a choice, and the old ?basis= values still mean the same', () => {
    expect(PRICE_BASIS.default).toBe('lowest'); expect(PRICE_BASES).toEqual(['lowest', 'average']);
    expect(parseBasis(undefined)).toBe('lowest'); expect(parseBasis('average')).toBe('average'); expect(parseBasis('lowest')).toBe('lowest'); expect(parseBasis('nonsense')).toBe('lowest');
  });
});

describe('refresh interval setting', () => {
  it('is one hour per work (TBD value in the config file)', () => { expect(ESTIMATE_REFRESH.refreshCooldownSeconds).toBe(3600); });
});
