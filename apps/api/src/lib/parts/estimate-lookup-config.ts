// 창작자가 "가격 계산하기"를 눌렀을 때의 시세 조회 한도 (D32). TBD — 사람이 정하지 않은 임시값.
// BrickLink 하루 호출 한도(MARKET_DAILY_BUDGET)는 따로 있고, 아래는 한 작품이 그것을 혼자 태우지 않게 하는 안쪽 한도다.
export const ESTIMATE_LOOKUP = {
  /** 한 작품에서 조회를 시작할 수 있는 횟수와 그 기간. TBD */
  perProject: { limit: 3, windowMs: 60 * 60_000 },
  /** 한 번에 BrickLink에 물을 줄 수 (넘는 줄은 다음 조회로 — 수량이 많은 줄부터). TBD */
  maxLinesPerLookup: 400,
  /** 이 시간보다 오래된 시세는 다시 묻는다. 그보다 새것은 캐시를 그대로 쓴다. TBD */
  refreshAfterMs: 24 * 3600_000,
} as const;
