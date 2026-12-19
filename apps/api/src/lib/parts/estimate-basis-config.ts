// 예상 비용의 가격 기준 (D33 · Phase A). TBD — 사람이 정하지 않은 임시값.
// average: 지금 파는 재고의 평균 가격(qty_avg_price) · lowest: 가장 싼 판매자 한 곳의 값(min_price)
export const PRICE_BASES = ['average', 'lowest'] as const;
export type PriceBasis = (typeof PRICE_BASES)[number];
export const PRICE_BASIS = {
  /** 고르지 않았을 때 쓰는 기준. TBD */
  default: 'average' as PriceBasis,
  /** 주소에 기준을 담는 이름 (?basis=lowest). 기본 기준일 때는 주소에 넣지 않는다 */
  param: 'basis',
} as const;
export const isBasis = (v: unknown): v is PriceBasis => (PRICE_BASES as readonly string[]).includes(v as string);
export const parseBasis = (v: unknown): PriceBasis => (isBasis(v) ? v : PRICE_BASIS.default);
