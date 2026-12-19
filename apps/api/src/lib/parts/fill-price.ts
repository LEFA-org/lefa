// 싼 매물부터 채운 단가 (D37 · "최저가" 기준의 새 정의): 필요한 수량을 단가가 싼 lot부터 채웠을 때의 총액 ÷ 필요한 수량. 순수 함수 — 밖에 묻지 않는다.
// min ≤ 채우기 단가 ≤ 평균. 본 lot만으로 모자라면 보지 못한 꼬리를 "꼬리 평균"으로 이어서 채운다 (진짜 값의 상한이라 조금 비싸게 나오는 쪽으로만 틀린다)
import type { Quote } from './optimize';

export type FillResult =
  | { state: 'full'; unit: number }                                  // 본 lot만으로 필요한 수량을 채웠다
  | { state: 'tail'; unit: number; tailQty: number }                 // 꼬리를 평균으로 이어서 채웠다 (상한값)
  | { state: 'short'; unit: number; have: number; need: number }     // 시장에 있는 전체 수량이 필요한 수량보다 적다 — unit은 전체 평균. 부르는 쪽이 "평균으로 계산"으로 보여 준다
  | { state: 'none'; unit: number };                                 // lot 목록이 없다 (옛 캐시 · 목록을 못 받음) — unit은 평균. 부르는 쪽이 min_price 방식으로 떨어진다

/** 소수 넷째 자리까지 (한 개에 1센트 아래인 부품이 0으로 사라지지 않게) */
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;

/**
 * q.ladder: 싼 lot 몇 개 [수량, 단가] (최대 25칸, 순서는 상관없다 — 다시 정렬한다). 빈 배열 = 물어봤는데 목록을 못 받았다. 없음(undefined) = 옛 캐시
 * q.unit: 전체 수량 가중 평균, q.qty: 전체 수량 — 꼬리 평균이 여기서 나온다
 */
export function fillUnit(q: Pick<Quote, 'unit' | 'min' | 'qty' | 'ladder'>, need: number): FillResult {
  const lots = (q.ladder ?? []).filter(([n, u]) => n > 0 && u > 0).map(([n, u]) => [n, u] as const).sort((a, b) => a[1] - b[1]);
  if (!lots.length || need <= 0) return { state: 'none', unit: q.unit };
  if (q.qty < need) return { state: 'short', unit: q.unit, have: q.qty, need };
  let left = need; let cost = 0; let seen = 0;
  for (const [n, u] of lots) { seen += n; if (left <= 0) continue; const take = Math.min(n, left); cost += take * u; left -= take; }
  if (left <= 0) return { state: 'full', unit: clamp(q, r4(cost / need)) };
  // 본 lot이 모자란다: 꼬리(보지 못한 lot들)의 평균 단가로 남은 수량을 채운다. 꼬리는 본 lot보다 비싸므로 마지막 본 단가보다 싸게 쳐지지 않게 한다
  const sold = lots.reduce((s, [n, u]) => s + n * u, 0);
  const tailQty = Math.max(0, q.qty - seen);
  const last = lots[lots.length - 1]![1];
  const tailUnit = tailQty > 0 ? Math.max(last, (q.qty * q.unit - sold) / tailQty) : q.unit;
  return { state: 'tail', unit: clamp(q, r4((cost + left * tailUnit) / need)), tailQty };
}

/** 부호 · 반올림 오차로 평균보다 비싸거나 최저가보다 싸게 나오지 않게 */
const clamp = (q: Pick<Quote, 'unit' | 'min'>, v: number) => Math.min(q.unit, q.min === null ? v : Math.max(q.min, v));
