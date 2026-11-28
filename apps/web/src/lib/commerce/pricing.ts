// 가격 · 견적 규칙 (KRW 정수). 실제 숫자는 사업 결정 전 임시값 — 한 곳에서만 바꾼다
export const PRICING = {
  markup: 0.35,               // 매입 단가 대비
  minUnitKrw: 10,
  shippingKrw: 3500,          // 고객 배송비 (합배송 1박스)
  freeShippingFromKrw: 50000,
  pgFeeRate: 0.033,           // 내부 원가 추정용
  quoteValidHours: 24,
} as const;

export const roundUp10 = (n: number) => Math.ceil(n / 10) * 10;
/** 판매 단가: 매입 단가 × (1 + markup), 10원 단위 올림 */
export const sellUnit = (costUnit: number) => Math.max(PRICING.minUnitKrw, roundUp10(costUnit * (1 + PRICING.markup)));
export const shippingFor = (partsKrw: number) => (partsKrw >= PRICING.freeShippingFromKrw || partsKrw === 0 ? 0 : PRICING.shippingKrw);

export type QuoteMoney = { partsKrw: number; shippingKrw: number; totalKrw: number; costKrw: number; pgFeeKrw: number; marginKrw: number };
/** lines: 판매 수량 · 단가, cost: 매입 + 집하 배송(내부) */
export function quoteMoney(lines: { qty: number; sellUnitKrw: number }[], costKrw: number): QuoteMoney {
  const partsKrw = lines.reduce((s, l) => s + l.qty * l.sellUnitKrw, 0);
  const shippingKrw = shippingFor(partsKrw); const totalKrw = partsKrw + shippingKrw;
  const pgFeeKrw = Math.round(totalKrw * PRICING.pgFeeRate);
  return { partsKrw, shippingKrw, totalKrw, costKrw, pgFeeKrw, marginKrw: totalKrw - costKrw - shippingKrw - pgFeeKrw };
}

export const krw = (n: number) => `₩${n.toLocaleString('en')}`;
