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
  /** 판매자의 배송 조건을 물어 두는 배송지 (TBD). 방문자가 배송지를 바꿔도 저장한 원자료로 다시 풀 수 있게 — 그 사람의 나라도 더해 묻는다 */
  shipDests: readonly string[];
  /** 판매자 인지 2단계 작업(S3): 동시에 묻는 호출 수 (TBD, 모사 서버는 어차피 750ms 간격으로 줄을 선다) */
  fetchParallel: number;
  /** 작업 하나가 판매자 조회에 쓸 수 있는 시간(ms). 넘으면 받은 만큼으로 푼다 (TBD) */
  jobMaxMs: number;
  /** 진행(progress)을 DB에 적는 최소 간격(ms) */
  progressEveryMs: number;
  /** 판매자 배송 조건을 메모리에 남기는 시간(ms) (TBD). lot 목록의 캐시는 part-price(15분)가 한다 */
  shipTtlMs: number;
  /** 부품 무게(BrickLink 카탈로그 weight)를 메모리에 남기는 시간(ms). 부품 무게는 거의 안 바뀐다 (TBD) */
  weightTtlMs: number;
  /** 한 사람이 판매자 인지 계획 조회를 시작할 수 있는 횟수: [횟수, 창 ms] (TBD, store-link의 askLimit과 같은 방식). 넘으면 상태 'limit' */
  askLimit: readonly [number, number];
  /** 소형 전수 검사(테스트)의 상한: 후보 판매자 수 · 그룹 수 (TBD) */
  /** 결과에 쓰인 판매자의 배송지 확인 → 못 보내는 곳을 빼고 다시 풀기를 최대 몇 번 되풀이하나 (finalShipQuotes는 한 번에 확인하는 판매자 수) (TBD) */
  shipVerifyRounds: number;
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
  shipDests: ['KR', 'US'],
  fetchParallel: 4,
  jobMaxMs: 20 * 60_000,
  progressEveryMs: 1000,
  shipTtlMs: 6 * 3600_000,
  weightTtlMs: 7 * 24 * 3600_000,
  askLimit: [6, 3_600_000],
  shipVerifyRounds: 3,
  exactMaxSellers: 12,
  exactMaxGroups: 8,
};

/** 판매자 인지 계획 켜짐 여부: 환경변수 SELLER_PLANS=1 (기본 꺼짐). 꺼지면 구매 계획은 지금과 100% 같다 */
export const sellerPlansEnabled = (env: Record<string, string | undefined> = process.env): boolean => env[SELLER_PLANS_FLAG] === '1' || env[SELLER_PLANS_FLAG] === 'true';
