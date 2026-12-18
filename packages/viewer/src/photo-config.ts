// Photo Mode 촬영 엔진의 숫자 (PRD v1 §2). 모두 TBD — 기기 · 모델별 측정 뒤 확정한다. 코드에는 숫자를 박지 않고 여기서만 읽는다.
// 렌즈 3종의 정본 값은 앱의 photo-look-config(S-A)다 — 뷰어는 렌즈 이름만 받는 setLens의 임시 기본값으로만 쓴다 (합치기 전에 맞춘다).

export const PHOTO_CONFIG = {
  /** TBD: 광각 · 표준 · 망원의 세로 시야각 (도). 표준은 뷰어의 기본 시야각과 같다 */
  lens: { wide: 60, standard: 40, tele: 22 },
  /** 시야각 한계 (도) — setHome이 받는 범위와 같다 */
  fov: { min: 10, max: 100 },
  /** TBD: 접사 — 거리 = 부품 대각선 × factor (하한은 카메라 near × nearFactor). 기존 focus()와 같은 값에서 시작 */
  focus: { diagonalFactor: 3, nearFactor: 20, ms: 450 },
  /** TBD: 이전 구도 스택 깊이 */
  viewStack: 20,
  /** TBD: 직교 확대율 범위 (1 = 원근에서 바꿀 때와 같은 크기) */
  ortho: { zoomMin: 0.1, zoomMax: 20 },
  /** TBD: 촬영 출력 한도 — 한 번에 그릴 수 있는 최대 화소 · 타일 한 변 · 출력 전체 한도 · 한 변 한도 (2D 캔버스가 이보다 크면 브라우저마다 실패한다) */
  capture: { maxSinglePixels: 16_777_216, tilePx: 2048, maxTotalPixels: 100_000_000, maxSide: 16384 },
} as const;
