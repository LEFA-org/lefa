import type { T } from '@/lib/i18n';

// 통화는 그대로, 수의 모양만 화면 언어로
export const money = (n: number, cur: string, locale = 'en') => new Intl.NumberFormat(locale, { style: 'currency', currency: cur, maximumFractionDigits: cur === 'KRW' || cur === 'JPY' ? 0 : 2 }).format(n);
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
