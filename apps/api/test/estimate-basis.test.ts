// 예상 비용의 가격 기준 (D33): 평균(기본) · 최저가, 최저가 값이 없으면 평균으로 대신한다. 값이 없는 기준 · 알 수 없는 값은 기본으로
import { describe, expect, it } from 'vitest';
import { unitFor } from '../src/lib/parts/estimate';
import { PRICE_BASIS, isBasis, parseBasis } from '../src/lib/parts/estimate-basis-config';

describe('unitFor', () => {
  const q = { unit: 0.25, min: 0.1 };
  it('uses the average by default and the cheapest seller’s price for the lowest basis', () => {
    expect(unitFor(q, 'average')).toEqual({ unit: 0.25, fellBack: false });
    expect(unitFor(q, 'lowest')).toEqual({ unit: 0.1, fellBack: false });
  });
  it('falls back to the average, and says so, when a line has no lowest price', () => {
    expect(unitFor({ unit: 0.25, min: null }, 'lowest')).toEqual({ unit: 0.25, fellBack: true });
    expect(unitFor({ unit: 0.25, min: null }, 'average')).toEqual({ unit: 0.25, fellBack: false }); // 평균 기준에서는 대신한 것이 아니다
  });
  it('the lowest of every line is never above its average sum when min ≤ unit', () => {
    const lines = [{ unit: 0.25, min: 0.1, n: 6 }, { unit: 1, min: null, n: 2 }, { unit: 3, min: 3, n: 1 }];
    const sum = (b: 'average' | 'lowest') => lines.reduce((s, l) => s + unitFor(l, b).unit * l.n, 0);
    expect(sum('lowest')).toBeLessThanOrEqual(sum('average')); expect(sum('lowest')).toBeCloseTo(0.6 + 2 + 3, 6);
  });
});

describe('parseBasis', () => {
  it('accepts the two bases and sends anything else to the default', () => {
    expect(parseBasis('lowest')).toBe('lowest'); expect(parseBasis('average')).toBe('average');
    for (const v of [undefined, '', 'cheapest', 'LOWEST', null, 1]) expect(parseBasis(v)).toBe(PRICE_BASIS.default);
    expect(isBasis('lowest')).toBe(true); expect(isBasis('x')).toBe(false);
  });
});
