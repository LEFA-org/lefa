// 싼 매물부터 채운 단가 (D37): 정확히 채움 · 모자람 · lot 없음 · 동수량 경계 · 꼬리 잇기, 평균 ≥ 채우기 ≥ 최저가
import { describe, expect, it } from 'vitest';
import { fillUnit } from '../src/lib/parts/fill-price';
import { unitOfLine } from '../src/lib/parts/estimate';
import { convertQuote, fakeMarket, type Fx } from '../src/lib/parts/market';

// 싼 lot 3개: 10개 × 0.10, 20개 × 0.20, 30개 × 0.50 — 전체 재고 100개 평균 0.40 (본 60개의 합 = 1 + 4 + 15 = 20, 꼬리 40개 × 평균 0.50 = 20 → 총 40)
const Q = { unit: 0.4, min: 0.1, qty: 100, lots: 3, ladder: [[10, 0.1], [20, 0.2], [30, 0.5]] as [number, number][] };

describe('fillUnit', () => {
  it('fills the needed quantity from the cheapest lot up and divides the cost by the need', () => {
    expect(fillUnit(Q, 10)).toEqual({ state: 'full', unit: 0.1 });                    // 첫 lot 하나로 끝
    expect(fillUnit(Q, 30)).toEqual({ state: 'full', unit: Math.round((10 * 0.1 + 20 * 0.2) / 30 * 1e4) / 1e4 }); // 정확히 두 lot (경계: 두 번째 lot을 딱 다 씀)
    expect(fillUnit(Q, 40).unit).toBeCloseTo((1 + 4 + 10 * 0.5) / 40, 4);              // 세 번째 lot을 10개만
    expect(fillUnit(Q, 60)).toMatchObject({ state: 'full' });                          // 보인 lot을 정확히 다 씀
  });
  it('sorts the lots itself (the proxy orders by the price in the seller’s currency, so the order can be off)', () => {
    const shuffled = { ...Q, ladder: [[30, 0.5], [10, 0.1], [20, 0.2]] as [number, number][] };
    expect(fillUnit(shuffled, 30)).toEqual(fillUnit(Q, 30));
  });
  it('continues with the average of the lots it did not see when the listed lots are not enough', () => {
    const r = fillUnit(Q, 80); // 본 60개 = 0.1·10 + 0.2·20 + 0.5·30 = 20, 나머지 20개는 꼬리 평균 (100·0.4 − 20) / 40 = 0.5
    expect(r).toMatchObject({ state: 'tail', tailQty: 40 });
    expect(r.unit).toBeCloseTo((20 + 20 * 0.5) / 80, 4);
  });
  it('never prices the tail below the last cheap lot it saw', () => {
    const odd = { unit: 0.2, min: 0.1, qty: 100, ladder: [[10, 0.1], [10, 0.3]] as [number, number][] }; // 전체 평균이 꼬리를 말도 안 되게 싸게 만든다 (반올림 오차 같은 것)
    const r = fillUnit(odd, 50);
    expect(r.state).toBe('tail'); expect(r.unit).toBeGreaterThanOrEqual(0.1);
    expect(r.unit).toBeLessThanOrEqual(0.2);
  });
  it('says short when the whole market has fewer pieces than needed, and none when there is no lot list', () => {
    expect(fillUnit(Q, 101)).toEqual({ state: 'short', unit: 0.4, have: 100, need: 101 });
    expect(fillUnit(Q, 100)).toMatchObject({ state: 'tail' }); // 딱 전체 수량이면 모자라지 않다
    expect(fillUnit({ ...Q, ladder: undefined }, 5)).toEqual({ state: 'none', unit: 0.4 }); // 옛 캐시
    expect(fillUnit({ ...Q, ladder: [] }, 5)).toEqual({ state: 'none', unit: 0.4 });       // 물어봤는데 목록을 못 받음
    expect(fillUnit(Q, 0)).toEqual({ state: 'none', unit: 0.4 });
  });
  it('handles a single lot and a lot bigger than the need', () => {
    expect(fillUnit({ unit: 0.3, min: 0.3, qty: 50, ladder: [[50, 0.3]] }, 7)).toEqual({ state: 'full', unit: 0.3 });
    expect(fillUnit({ unit: 0.3, min: 0.3, qty: 50, ladder: [[1, 0.3]] }, 1)).toEqual({ state: 'full', unit: 0.3 });
  });
  it('keeps four decimals so a 0.002 USD part does not turn into zero', () => {
    expect(fillUnit({ unit: 0.004, min: 0.0021, qty: 900, ladder: [[100, 0.0021], [100, 0.0035]] }, 150).unit).toBeCloseTo((100 * 0.0021 + 50 * 0.0035) / 150, 4);
  });
  it('holds min ≤ fill ≤ average for every need, with and without the tail', () => {
    for (const need of [1, 5, 10, 11, 29, 30, 31, 59, 60, 61, 80, 99, 100]) {
      const r = fillUnit(Q, need); expect(r.unit).toBeLessThanOrEqual(Q.unit + 1e-9); expect(r.unit).toBeGreaterThanOrEqual(Q.min - 1e-9);
    }
    // 가짜 시장도 같은 모양: 모든 부품 · 색에서 불변식이 맞는다
    for (const item of ['3001', '3023', '3648b', '93273']) for (const color of [5, 86, 11, 999]) for (const cond of ['N', 'U'] as const) {
      const q = fakeMarket.quote(item, color, cond, 'USD'); if (!q) continue;
      for (const need of [1, 7, 40, 500]) { const f = fillUnit(q, need); expect(f.unit).toBeLessThanOrEqual(q.unit + 1e-9); if (q.min !== null) expect(f.unit).toBeGreaterThanOrEqual(q.min - 1e-9); }
    }
  });
});

describe('unitOfLine', () => {
  it('average ignores the lots; lowest fills; a short market falls back to the average and says how many it has', () => {
    expect(unitOfLine(Q, 'average', 30)).toEqual({ unit: 0.4, fellBack: false, short: null });
    expect(unitOfLine(Q, 'lowest', 10)).toEqual({ unit: 0.1, fellBack: false, short: null });
    expect(unitOfLine(Q, 'lowest', 120)).toEqual({ unit: 0.4, fellBack: true, short: { have: 100, need: 120 } });
  });
  it('falls back to the old cheapest-lot price when no lot list came (production without /lots)', () => {
    expect(unitOfLine({ unit: 0.4, min: 0.1, qty: 100, lots: 3 }, 'lowest', 30)).toMatchObject({ unit: 0.1, fellBack: false });
    expect(unitOfLine({ unit: 0.4, min: null, qty: 100, lots: 3 }, 'lowest', 30)).toMatchObject({ unit: 0.4, fellBack: true });
  });
  it('average ≥ fill ≥ lowest(min) for the same quote', () => {
    const f = (b: 'average' | 'lowest') => unitOfLine(Q, b, 45).unit;
    expect(f('average')).toBeGreaterThanOrEqual(f('lowest')); expect(f('lowest')).toBeGreaterThanOrEqual(Q.min);
  });
});

describe('convertQuote', () => {
  it('converts the lot prices together with the average and the lowest', () => {
    const fx: Fx = { rates: { USD: 1, KRW: 1000, EUR: 1, GBP: 1, JPY: 1, CAD: 1, AUD: 1 }, date: null, from: 'builtin' };
    const c = convertQuote({ ...Q }, 'USD', 'KRW', fx);
    expect(c.ladder).toEqual([[10, 100], [20, 200], [30, 500]]); expect(c.unit).toBe(400);
    expect(convertQuote({ unit: 1, min: 1, qty: 1, lots: 1 }, 'USD', 'KRW', fx).ladder).toBeUndefined(); // 옛 캐시는 그대로 없음
  });
});
