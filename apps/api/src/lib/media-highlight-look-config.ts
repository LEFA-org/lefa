// highlight 트랙의 cinematic look (부품 하이라이트를 촬영 조명처럼) 한도. 숫자는 모두 TBD(사람이 보고 정하지 않은 첫 값).
// 뷰어가 그리는 실제 밝기 · 림 라이트 값은 packages/viewer/src/highlight-look.ts의 HIGHLIGHT_LOOK에 있다 (여기는 저장 검증의 한도만)

export const HIGHLIGHT_LOOK_CONFIG = {
  /** 효과 세기 strength 0..1 (없으면 1): 0이면 효과 없음, 1이면 뷰어 설정 그대로 */
  strength: { min: 0, max: 1 },
} as const;
