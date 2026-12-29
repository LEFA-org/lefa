// 시리즈 · 전시 화면의 값 (개수 · 길이 한도는 creator-space-config). 전부 임시값(TBD — 주인이 정한다)
export const SERIES_SCREEN = {
  /** 전시 모드가 다음 작품으로 넘어가는 시간 */
  slideSeconds: 8, // TBD
  /** 전시의 예정 · 진행 · 종료를 가르는 "오늘"의 시간대 */
  timeZone: 'Asia/Seoul', // TBD
  /** 휴대폰 시리즈 화면이 처음에 보여 주는 작품 수 */
  phoneWorks: 4, // TBD
} as const;
