// 수량 기준 부품가 (D37 · PRD R3): 정확히 채움 · 모자람 · 목록 없음 · 동수량 경계. 재고 부족을 목록 유무보다 먼저, 상세를 못 본 수량을 평균으로 잇지 않는다
import { describe, expect, it } from 'vitest';
import { fillUnit } from '../src/lib/parts/fill-price';
import { MICRO } from '../src/lib/parts/allocate';
import { convertQuote, fakeMarket, type Fx } from '../src/lib/parts/market';
import type { Quote } from '../src/lib/parts/optimize';

// 싼 lot 3개: 10개 × 0.10, 20개 × 0.20, 30개 × 0.50 — 전체 재고 100개 (본 60개), 평균 0.40
const Q: Quote = { unit: 0.4, min: 0.1, qty: 100, lots: 3, ladder: [[10, 0.1], [20, 0.2], [30, 0.5]] };
const cost = (r: ReturnType<typeof fillUnit>) => (r.costMicro ?? 0) / MICRO;

describe('fillUnit', () => {
  it('fills the needed quantity from the cheapest lot up and keeps the exact cost', () => {
    expect(fillUnit(Q, 10)).toMatchObject({ state: 'full', pricedQty: 10, unit: 0.1 });
    expect(cost(fillUnit(Q, 30))).toBeCloseTo(10 * 0.1 + 20 * 0.2, 9);
    expect(cost(fillUnit(Q, 40))).toBeCloseTo(1 + 4 + 10 * 0.5, 9);
    expect(fillUnit(Q, 60)).toMatchObject({ state: 'full' });
  });
  it('sorts the lots itself (the proxy orders by the price in the seller’s currency, so the order can be off)', () => {
    expect(fillUnit({ ...Q, ladder: [[30, 0.5], [10, 0.1], [20, 0.2]] }, 30)).toEqual(fillUnit(Q, 30));
  });
  it('does not continue with an average tail when the listed lots are not enough: the rest is detail unconfirmed', () => {
    const r = fillUnit(Q, 80); // 본 60개만 값을 안다. 나머지 20개는 시장에 있지만 단가를 모른다
    expect(r).toMatchObject({ state: 'partial', pricedQty: 60 });
    expect(r.missing).toMatchObject({ detail_unconfirmed: 20, out_of_stock: 0 });
    expect(cost(r)).toBeCloseTo(20, 9); // 평균으로 이은 20 + 20 × 0.5 가 아니다
  });
  it('PRD claim: a short market is recorded before the list is looked at — 3 in the whole market, empty list, 100 needed → 97 short, 3 unconfirmed, no cost', () => {
    const r = fillUnit({ unit: 10, min: 10, qty: 3, lots: 1, ladder: [] }, 100);
    expect(r.state).toBe('none'); expect(r.costMicro).toBeNull(); expect(r.unit).toBeNull();
    expect(r.missing).toMatchObject({ out_of_stock: 97, detail_unconfirmed: 3 });
  });
  it('a lowest price without a quantity list is only a reference (an old cache has no subtotal)', () => {
    const r = fillUnit({ unit: 0.4, min: 0.1, qty: 100, lots: 3 }, 30);
    expect(r.state).toBe('none'); expect(r.costMicro).toBeNull(); expect(r.missing.detail_unconfirmed).toBe(30);
  });
  it('says shortage only for what the whole market lacks; need 100 of 100 is not short', () => {
    expect(fillUnit(Q, 101).missing).toMatchObject({ out_of_stock: 1, detail_unconfirmed: 40 });
    expect(fillUnit(Q, 100).missing).toMatchObject({ out_of_stock: 0, detail_unconfirmed: 40 });
    expect(fillUnit(Q, 0).state).toBe('none');
    expect(fillUnit(null, 5).missing.out_of_stock).toBe(5);
    expect(fillUnit(undefined, 5).missing.not_looked_up).toBe(5);
  });
  it('handles a single lot and a lot bigger than the need', () => {
    expect(fillUnit({ unit: 0.3, min: 0.3, qty: 50, lots: 1, ladder: [[50, 0.3]] }, 7)).toMatchObject({ state: 'full', unit: 0.3 });
    expect(fillUnit({ unit: 0.3, min: 0.3, qty: 50, lots: 1, ladder: [[1, 0.3]] }, 1)).toMatchObject({ state: 'full', unit: 0.3 });
  });
  it('keeps the precision of a 0.0021 USD part (T07): 1000 × 0.0021 = 2.10 exactly', () => {
    const r = fillUnit({ unit: 0.0021, min: 0.0021, qty: 5000, lots: 1, ladder: [[5000, 0.0021]] }, 1000);
    expect(r.unit).toBe(0.0021); expect(r.costMicro).toBe(2_100_000);
  });
  it('average basis: the weighted average × the need, and a known shortage stays separate', () => {
    const r = fillUnit(Q, 80, 'average');
    expect(r).toMatchObject({ state: 'full', pricedQty: 80, unit: 0.4 });
    expect(fillUnit(Q, 120, 'average').missing.out_of_stock).toBe(20);
  });
  it('every need on the fake market adds up: priced + unpriced = need, and the cost is never below the cheapest × the priced qty', () => {
    for (const item of ['3001', '3023', '3648b', '93273']) for (const color of [5, 86, 11, 999]) for (const cond of ['N', 'U'] as const) {
      const q = fakeMarket.quote(item, color, cond, 'USD'); if (!q) continue;
      for (const need of [1, 7, 40, 500]) {
        const f = fillUnit(q, need); const unpriced = Object.values(f.missing).reduce((s, v) => s + v, 0);
        expect(f.pricedQty + unpriced).toBe(need);
        if (q.min !== null && f.pricedQty > 0) expect(cost(f)).toBeGreaterThanOrEqual(q.min * f.pricedQty - 1e-6);
      }
    }
  });
});

describe('convertQuote', () => {
  it('converts the lot prices together with the average and the lowest, and keeps the detail marker', () => {
    const fx: Fx = { rates: { USD: 1, KRW: 1000, EUR: 1, GBP: 1, JPY: 1, CAD: 1, AUD: 1 }, date: null, from: 'builtin' };
    const c = convertQuote({ ...Q, detail: { status: 'ok' } }, 'USD', 'KRW', fx);
    expect(c.ladder).toEqual([[10, 100], [20, 200], [30, 500]]); expect(c.unit).toBe(400); expect(c.detail).toEqual({ status: 'ok' });
    expect(convertQuote({ unit: 1, min: 1, qty: 1, lots: 1 }, 'USD', 'KRW', fx).ladder).toBeUndefined(); // 옛 캐시는 그대로 없음
  });
});
