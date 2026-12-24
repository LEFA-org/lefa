// 구매 계획 3종 화면(S5)의 숫자. 모두 TBD — 사람이 정하지 않았다. 컴포넌트에 숫자를 박지 않는다.
export const SELLER_PLANS_VIEW = {
  /** 판매자 칸에서 처음 보이는 부품 줄 수. 넘으면 "부품 N종 더 보기" (TBD) */
  rowsShown: 3,
  /** 판매자 확인이 끝났는지 다시 읽는 간격(ms) (TBD) */
  pollMs: 2000,
  /** 계획이 끝난 직후 판매자 작업이 줄에 서기를 기다리며 다시 읽는 횟수 (TBD) */
  offRetries: 6,
  /** 한국 배송지의 화면 이름에 쓰는 나라 코드 두 글자 */
  kr: 'KR',
  us: 'US',
} as const;
