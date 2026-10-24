import { Badge } from './Badge';

export type PriceStatus = 'confirmed' | 'estimated' | 'unknown';
export interface Price { status: PriceStatus; amount?: number; currency?: string }

/**
 * Price display rule (가격 원칙): only `confirmed` renders as a plain amount.
 * `estimated` is always prefixed with "약" + an 추정 badge; `unknown` never shows a number.
 */
export function PriceTag({ price, label }: { price: Price; label?: string }) {
  const fmt = (n: number) => new Intl.NumberFormat('ko-KR', { style: 'currency', currency: price.currency ?? 'KRW' }).format(n);
  return (
    <span className="lefa-price" aria-label={label}>
      {price.status === 'confirmed' && price.amount != null && <><strong>{fmt(price.amount)}</strong><Badge tone="success">확정</Badge></>}
      {price.status === 'estimated' && price.amount != null && <><span className="lefa-price__amount--estimated">약 {fmt(price.amount)}</span><Badge tone="warning">추정</Badge></>}
      {(price.status === 'unknown' || price.amount == null) && <Badge>미확인</Badge>}
    </span>
  );
}
