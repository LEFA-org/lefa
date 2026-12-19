// 예상 비용의 가격 기준 (D33): 평균 · 최저가("수량 기준 부품가"). 알 수 없는 값은 기본으로
import { describe, expect, it } from 'vitest';
import { PRICE_BASIS, isBasis, parseBasis } from '../src/lib/parts/estimate-basis-config';

describe('parseBasis', () => {
  it('accepts the two bases (the URL values stay lowest and average) and sends anything else to the default', () => {
    expect(parseBasis('lowest')).toBe('lowest'); expect(parseBasis('average')).toBe('average');
    for (const v of [undefined, '', 'cheapest', 'LOWEST', null, 1]) expect(parseBasis(v)).toBe(PRICE_BASIS.default);
    expect(isBasis('lowest')).toBe(true); expect(isBasis('x')).toBe(false);
  });
});
