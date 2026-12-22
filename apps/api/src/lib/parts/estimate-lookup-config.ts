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

// 가격 계산 필터 (D37): 줄마다 새것/중고. TBD — 사람이 정하지 않은 임시값. 시세 조회는 위 ESTIMATE_LOOKUP과 하루 한도(MARKET_DAILY_BUDGET)를 그대로 따른다
export const PRICE_PLAN = {
  /** 줄을 중고로 바꿀 때 그 줄의 중고 시세를 묻는 횟수와 그 기간 (작품마다). 새것 "다시 계산"의 한도(perProject)와 따로 센다. TBD */
  usedLookups: { limit: 12, windowMs: 60 * 60_000 },
  /** 새것/중고 설정을 바꿀 수 있는 횟수와 그 기간 (작품마다). TBD */
  writes: { limit: 120, windowMs: 60_000 },
  /** 한 작품에 줄별로 따로 고른 것의 최대 수. TBD */
  maxLineChoices: 5000,
} as const;

// 싼 매물 목록(상세) 조회의 재시도 (PRD 작업 04). TBD — 사람이 정하지 않은 임시값. 하루 한도로 못 받은 것은 한도가 풀리는 UTC 자정에 다시 묻는다
export const DETAIL_LOOKUP = {
  /** 상세 조회가 오류로 끝났을 때 이 시간 안에는 다시 묻지 않는다 (즉시 반복 호출 방지). TBD */
  failedRetryMs: 15 * 60_000,
} as const;

// 시세 새로고침 (2026-12-22): "내 구매 비용 보기" 옆의 새로고침 단추. 이미 받아 둔 시세도 다시 물어 값을 새로 계산한다 (24시간 안의 캐시도 무시).
// 작품마다 이 간격에 한 번만 — 서버가 센다(rate_hits, 키 estimate-refresh:<작품>). 단추를 눌러 BrickLink에 실제로 물을 때만 센다. TBD — 사람이 정하지 않은 임시값.
export const ESTIMATE_REFRESH = {
  refreshCooldownSeconds: 3600,
} as const;
