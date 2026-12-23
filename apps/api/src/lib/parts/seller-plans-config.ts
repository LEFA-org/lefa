// 구매 계획 3종 (최저가 · 판매자 최소 · 균형)의 풀이기 설정. 모두 TBD — 사람이 정하지 않았다. 컴포넌트 · 풀이기에 숫자를 박지 않는다.

/** 기능 스위치 이름 (배포 변수 · .env). 이 슬라이스(S1·S2)에서는 읽지 않는다 — 읽는 곳은 판매자 인지 2단계 작업(S3)이다. 꺼져 있으면 지금처럼 계획 1개 */
export const SELLER_PLANS_FLAG = 'SELLER_PLANS' as const;

export type SellerPlansLimits = {
  /** K: 그룹(품목 · 색 · 상태) 하나마다 읽는 후보 lot 수. 모사 서버 한 번 최대(25)에 맞춘다 (TBD) */
  lotsPerGroup: number;
  /** 한 계획에서 판매자를 보는 그룹 수의 상한. 넘는 그룹은 "그 외 N줄"로 묶는다 (TBD, 처리량 약 0.67호출/초 기준) */
  maxGroups: number;
  /** 배송 견적을 묻는 후보 판매자 수 (TBD) */
  maxShipQuotes: number;
  /** 최종 판매자 재견적 수 (TBD) */
  finalShipQuotes: number;
  /** 균형 계획 탐색: 패스마다 새로 넣어 보는 판매자 후보 수 — 수요를 많이 덮는 순 (TBD) */
  addCandidates: number;
  /** 균형 계획 탐색: 바꿔치기(swap)에서 빼 보는 판매자 수 — 쓰임이 적은 순 (TBD) */
  swapDropCandidates: number;
  /** 균형 계획 탐색: 최대 패스 수 (TBD) */
  maxPasses: number;
  /** 면세 문턱 바로 위 판매자의 lot을 다른 판매자로 옮겨 보는 최대 횟수 (TBD) */
  cliffMoves: number;
  /** 문턱을 이 비율 넘게 넘은 판매자는 옮겨 보지 않는다: (부품 − 문턱) ≤ 문턱 × 이 값 (TBD) */
  cliffWindowRatio: number;
  /** 소형 전수 검사(테스트)의 상한: 후보 판매자 수 · 그룹 수 (TBD) */
  exactMaxSellers: number;
  exactMaxGroups: number;
};

export const SELLER_PLANS_LIMITS: SellerPlansLimits = {
  lotsPerGroup: 25,
  maxGroups: 120,
  maxShipQuotes: 40,
  finalShipQuotes: 15,
  addCandidates: 12,
  swapDropCandidates: 12,
  maxPasses: 20,
  cliffMoves: 6,
  cliffWindowRatio: 0.3,
  exactMaxSellers: 12,
  exactMaxGroups: 8,
};
