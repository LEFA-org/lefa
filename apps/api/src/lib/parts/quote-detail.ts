// 시세 한 칸의 "싼 매물 목록(상세)"을 어떻게 받았는지 (PRD 작업 04): 실패 · 한도 · 빈 응답 · 재고 없음을 가른다.
// ladder: []만으로는 상세를 받은 것이 아니다 — 이유를 같이 남겨서 다시 물을 때와 기다릴 때를 가른다.
//  ok: 매물 목록을 받았다 · empty: 물어봤는데 BrickLink가 목록을 주지 않았다(빈 응답 · 상세 경로 없음). 시세를 다시 묻는 때까지 기다린다
//  failed: 상세 조회가 오류로 끝났다 · limited: 하루 호출 한도가 끝나 상세를 묻지 않았다. 둘 다 retryAt 전에는 다시 묻지 않는다.
//  (전에 받은 목록을 지킨 칸은 status가 ok인 채 retryAt만 붙는다 — 그 시각까지 시세가 오래돼도 다시 묻지 않는다)
export type QuoteDetail = { status: 'ok' | 'empty' | 'failed' | 'limited'; /** 다시 물을 수 있는 시각 (ISO). failed · limited만 */ retryAt?: string };

/** 오늘(UTC) 하루 한도가 풀리는 시각 — market_calls가 UTC 날짜로 센다 */
export const nextUtcMidnight = (now = Date.now()): string => { const d = new Date(now); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)).toISOString(); };

/** 상세를 지금 다시 물어도 되나: 목록이 없고(옛 캐시) · 실패/한도로 못 받았고 retryAt이 지났을 때만 */
export function detailRetryable(q: { ladder?: unknown[]; detail?: QuoteDetail } | null | undefined, now = Date.now()): boolean {
  if (!q) return false;
  if (q.ladder === undefined) return true; // 아직 상세를 물은 적이 없다 (옛 캐시)
  if (q.ladder.length > 0) return false;
  const s = q.detail?.status;
  if (s !== 'failed' && s !== 'limited') return false; // 빈 응답 · 표시 없는 빈 목록은 시세를 다시 묻는 때(refreshAfterMs)까지 기다린다
  return !q.detail?.retryAt || Date.parse(q.detail.retryAt) <= now;
}
