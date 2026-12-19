// 견적을 어떻게 보여 줄지 (PRD P0): 완성 합계는 전량 확인일 때만. 일부만 확인했으면 "확인한 범위"로 — 부족한 수량이 완성 합계처럼 새지 않게.
// 가격 띠(PartsPrice) · 구매 계획의 어림값(CostBasis)이 같은 규칙을 쓴다. 의존성 없는 순수 함수라 서버 테스트가 그대로 부른다.
export type Coverage = 'none' | 'full' | 'partial';
export const coverageOf = (e: { total: number | null; calc: { fullPartsTotal: number | null } }): Coverage =>
  e.calc.fullPartsTotal !== null ? 'full' : e.total === null ? 'none' : 'partial';
