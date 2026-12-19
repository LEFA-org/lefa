import type { T } from '@/lib/i18n';

// 통화는 그대로, 수의 모양만 화면 언어로
export const money = (n: number, cur: string, locale = 'en') => new Intl.NumberFormat(locale, { style: 'currency', currency: cur, maximumFractionDigits: cur === 'KRW' || cur === 'JPY' ? 0 : 2 }).format(n);
/**
 * 단가 표시 (PRD R3): USD 단가는 필요하면 소수 4자리까지 (0.0021 USD가 0.00으로 보이지 않게). 양수인데 최소 표시 단위보다 작으면 "<$0.0001".
 * 원화 · 엔은 1 미만 · 100 미만에서만 소수를 남긴다. 합계는 money()로 — 단가를 반올림해 수량에 다시 곱하지 않는다
 */
export const unitMoney = (n: number, cur: string, locale = 'en') => {
  const whole = cur === 'KRW' || cur === 'JPY'; const floor = whole ? 0.01 : 0.0001; const max = whole ? (n < 100 ? 2 : 0) : 4;
  const fmt = (v: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: cur, minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: max }).format(v);
  return n > 0 && n < floor ? `<${new Intl.NumberFormat(locale, { style: 'currency', currency: cur, minimumFractionDigits: whole ? 2 : 4, maximumFractionDigits: whole ? 2 : 4 }).format(floor)}` : fmt(n);
};
/** 시세 · 재고를 본 때: 날짜와 시각 (몇 시간 · 며칠 전인지는 옆에) */
export const stamp = (t: T, iso: string) => t.date(iso, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
/** 환율의 출처 (ECB 기준일 · 대략값) */
export const rateText = (t: T, cur: string, fx: { rate?: number; date: string | null; from: 'ecb' | 'builtin' }) => {
  const rate = fx.rate ? t('1 USD = {rate} {cur}', { rate: t.num(Math.round(fx.rate * 10000) / 10000), cur }) : t('US dollars to {cur}', { cur });
  return `${rate} · ${fx.from === 'ecb' && fx.date ? t('ECB reference rate of {date}', { date: fx.date }) : t('built-in approximate rate, not live')}`;
};
/** 환율을 거치기 전 금액(BrickLink가 주는 USD) — 합계를 계획의 통화 환율로 되돌린 어림값이라 "about"으로만 쓴다 */
export const usdBefore = (t: T, total: number | null, cur: string, fx: { rate?: number } | null | undefined) =>
  total !== null && cur !== 'USD' && fx?.rate ? t('BrickLink prices are in US dollars: about {usd} before converting', { usd: money(total / fx.rate, 'USD', t.locale) }) : null;
