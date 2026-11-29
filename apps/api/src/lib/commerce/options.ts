// 견적 제안 (BrickLink에서 사는 견적) — 운영자가 넣은 장바구니 금액을 줄 가격으로 나눈다. DB를 모르는 순수 함수
import { PRICING, quoteMoney, roundUp10, type QuoteMoney } from './pricing';

export type OptionKey = 'cheap' | 'fast' | 'used';
export const OPTION_KEYS: OptionKey[] = ['cheap', 'fast', 'used'];
export const OPTION_LABEL: Record<OptionKey, string> = { cheap: 'Lowest price', fast: 'Fastest', used: 'Used parts OK' };
/** 처음 열었을 때의 값: 도착까지 걸리는 날 (해외 상점 · 국내 상점) */
export const OPTION_DEFAULT_DAYS: Record<OptionKey, number> = { cheap: 14, fast: 4, used: 14 };

export type PricedLine = { lineId: string; qty: number; weight: number };
export type OptionPrice = { lines: { lineId: string; sellUnitKrw: number; unitCostKrw: number }[]; money: QuoteMoney };

/**
 * 장바구니 + 집하 배송비에 마진을 붙인 금액을, 줄마다 (시세 × 수량) 비율로 나눈다.
 * 단가는 10원 단위로 올리므로 부품 합계는 목표보다 조금 클 수 있다 — 화면 · 결제는 줄 합계를 쓴다.
 * weight는 한 개당 상대 가격 (시세를 모르면 1).
 */
export function priceOption(lines: PricedLine[], cartKrw: number, inboundKrw: number): OptionPrice {
  const cost = cartKrw + inboundKrw;
  const target = roundUp10(cost * (1 + PRICING.markup));
  const total = lines.reduce((s, l) => s + Math.max(l.weight, 0) * l.qty, 0);
  const share = (l: PricedLine) => (total > 0 ? (Math.max(l.weight, 0) * l.qty) / total : 1 / lines.length);
  const priced = lines.map((l) => ({
    lineId: l.lineId,
    sellUnitKrw: Math.max(PRICING.minUnitKrw, roundUp10((target * share(l)) / l.qty)),
    unitCostKrw: Math.round((cost * share(l)) / l.qty),
  }));
  const byId = new Map(lines.map((l) => [l.lineId, l.qty]));
  return { lines: priced, money: quoteMoney(priced.map((p) => ({ qty: byId.get(p.lineId)!, sellUnitKrw: p.sellUnitKrw })), cost) };
}

/** 도착 예정: LEFA 도착 + 검수 · 포장 1일 + 국내 배송 1–2일. 늦는 쪽은 도착일의 절반만큼 여유를 둔다 */
export function arrival(leadDays: number, from = new Date()): { from: Date; to: Date; text: string } {
  const min = leadDays + 2; const max = min + Math.max(2, Math.ceil(leadDays / 2));
  const at = (d: number) => new Date(from.getTime() + d * 86_400_000);
  const text = max <= 10 ? `${min}–${max} days` : `${Math.max(1, Math.round(min / 7))}–${Math.max(2, Math.round(max / 7))} weeks`;
  return { from: at(min), to: at(max), text };
}
