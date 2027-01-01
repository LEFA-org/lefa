// 개인정보 보관 기간(일). 처리방침(/privacy)에 적은 값과 같아야 해요 — 고치면 routes/privacy.tsx와 docs/policies/privacy.md도 고쳐요 (2027-01-01 주인 결정)
export const RETENTION = {
  /** 방문자 구분 값(visitor)을 되돌릴 수 없는 값으로 바꾸기까지 */
  visitorDays: 90,
  /** 처리가 끝난 문의 · 의견 */
  supportDays: 365,
  /** 처리가 끝난 신고 · 이의 제기 */
  reportDays: 3 * 365,
  /** 운영 감사 로그 */
  auditDays: 3 * 365,
  /** 클로즈 베타가 끝난 뒤 참여 기록 */
  cbtAfterEndDays: 90,
};
