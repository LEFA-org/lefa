// 견적을 어떻게 보여 줄지 (PRD P0): 완성 합계는 전량 확인일 때만. 일부만 확인했으면 "확인한 범위"로 — 부족한 수량이 완성 합계처럼 새지 않게.
// 가격 띠(PartsPrice) · 구매 계획의 어림값(CostBasis)이 같은 규칙을 쓴다. 의존성 없는 순수 함수라 서버 테스트가 그대로 부른다.
export type Coverage = 'none' | 'full' | 'partial';
export const coverageOf = (e: { total: number | null; calc: { fullPartsTotal: number | null } }): Coverage =>
  e.calc.fullPartsTotal !== null ? 'full' : e.total === null ? 'none' : 'partial';

/**
 * 늦게 도착한 응답이 더 최근의 선택을 덮지 않게 (T11): 요청을 보낼 때의 입력 해시와 응답이 왔을 때 화면의 입력 해시가 다르면
 * 그 사이 사용자가 기준 · 상태 · 줄 설정을 바꾼 것이다 — 응답의 안내(한도 · 남은 항목)는 지난 선택의 것이라 버린다.
 */
export const isStaleReply = (sentHash: string, currentHash: string): boolean => sentHash !== currentHash;
