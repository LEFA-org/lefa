import { money, unitMoney } from '@/components/plan/format';
import type { T } from '@/lib/i18n';
import type { CostEstimate } from '@api/lib/queries/part-checks';

// Studio 부품 탭의 금액 글자 (D38): 한국어 화면은 원화(참고 환율)를 크게, 그 밖은 BrickLink가 주는 USD 그대로.
// 같은 환율을 요약 · 표 · 줄 펼침이 쓴다 — 줄마다 다른 환율을 쓰지 않는다. 가격 요약은 PriceSummary.tsx

/** 원화로 보여 줄 때의 참고 환율 (한국어 화면만). null이면 USD */
export type Fx = { rate: number } | null;
export const fxOf = (t: T, e: CostEstimate): Fx => (t.locale === 'ko' && e.krw ? { rate: e.krw.rate } : null);

const num = (t: T, n: number, max: number) => new Intl.NumberFormat(t.locale === 'ko' ? 'ko-KR' : t.locale, { maximumFractionDigits: max }).format(n);
/** 98,400원 — 합계는 원 단위로 한 번만 반올림한다 */
export const won = (t: T, krw: number) => `${num(t, Math.round(krw), 0)}원`;
/** 단가(원): 100원 미만은 소수 둘째 자리까지, 0.01원 미만이면 "<0.01원" */
export const wonUnit = (t: T, krw: number) => (krw > 0 && krw < 0.01 ? `<0.01원` : `${num(t, krw, krw < 100 ? 2 : 0)}원`);

/** 줄의 합계. 값이 없으면 0이 아니라 — */
export const priceText = (t: T, n: number | null, fx: Fx = null) => (n === null ? '—' : fx ? won(t, n * fx.rate) : money(n, 'USD', t.locale));
/** 줄의 단가: USD는 소수 4자리까지, 양수 단가가 0.00으로 보이지 않게 */
export const unitText = (t: T, n: number | null, fx: Fx = null) => (n === null ? '—' : fx ? wonUnit(t, n * fx.rate) : unitMoney(n, 'USD', t.locale));
/** 요약의 큰 금액: 확인한 수량의 합. 원화는 반올림하기 전 마이크로 단위 합에 환율을 곱해 마지막에 한 번만 반올림한다 */
export const totalText = (t: T, e: CostEstimate, fx: Fx = fxOf(t, e)): string => {
  if (e.total === null) return '—';
  const exact = e.calc.pricedSubtotalMicro !== null ? e.calc.pricedSubtotalMicro / 1_000_000 : e.total;
  return fx ? won(t, exact * fx.rate) : money(e.total, 'USD', t.locale);
};
