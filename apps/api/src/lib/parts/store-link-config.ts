// 구매 계획의 "가장 싼 판매자 매장으로" 링크의 숫자. 모두 TBD: 운영에서 값을 보며 정한다 (컴포넌트에 박지 않는다)
export const STORE_LINK = {
  /** 한 사람이 매장을 물을 수 있는 횟수 (TBD): [횟수, 창 ms]. BrickLink 하루 한도는 market.takeCall이 따로 센다 */
  askLimit: [60, 3_600_000] as const,
  /** 매장 이름 최대 길이 (TBD) */
  storeNameMax: 64,
  /** 화면이 응답을 기다리는 시간 (TBD, 첫 조회는 모사 서버가 3~9초 걸린다). 넘으면 그 부품 · 색 판매 목록으로 간다 */
  waitMs: 10_000,
} as const;
