// 조립 덩어리(사용자가 정하는 조립 단위 — media-scene/assembly-sequence/groups.ts)의 숫자. 전부 임시값(TBD 2026-12-25)이에요. 순수 — 웹 · 서버가 함께 읽어요.
export const ASSEMBLY_GROUPS_CONFIG = {
  placeholder: true,
  /** 덩어리 수의 위쪽 (저장 검증 · 화면). 넘는 입력은 마지막 덩어리로 합쳐요 (TBD) */
  maxGroups: 24,
  /** 추천 덩어리 수의 목표 범위 — 화면에서 고르기 좋은 수 (TBD). 구역이 하나뿐인 모델은 서브모델이 이어진 구간으로 잘라 이 범위에 맞춰요 */
  recommend: { min: 2, max: 12, /** 이보다 작은 조각은 이웃에 붙여요 (모델 부품 수의 비율 · 부품 수) */ minShare: 0.08, minParts: 6 },
  /** 덩어리 속도의 선택지: 느리게 · 보통 · 빠르게 (TBD) */
  speeds: [0.5, 1, 2] as readonly number[],
  /** 글자 길이의 위쪽 (id · 이름 · 부품 id) · 덩어리에 적는 부품 id 수의 위쪽 (모든 덩어리의 합) */
  idMax: 40, nameMax: 60, partIdMax: 200, maxPartIds: 20000,
  /** 고정 각도의 범위 (도). 방위는 −180 ~ 180으로 접어 저장해요. 높이는 바닥 아래에서 올려다보는 각도 허용해요 (TBD) */
  elevationDeg: { min: -60, max: 85 },
  /**
   * 속도가 부품에 걸리는 방식: 시간 배율 = 1 ÷ 속도. 간격은 배율 그대로, 비행(운반 → 정렬 → 누르기)은 [min, max] 안에서만 늘이고 줄여요 (TBD) —
   * 너무 빨리 날면 끼우는 동작이 안 보여요. 위쪽 4 = 전체 속도의 가장 느린 칸(0.25×)에서 비행도 네 배 — 전체 0.25× × 덩어리 0.5×처럼 그보다 느린 조합은 간격만 더 늘어요
   */
  flightScale: { min: 0.6, max: 4 },
  /** 각도를 고정한 덩어리로 들어가기 전에 부품이 날지 않는 틈 (초, TBD): 카메라가 그 각도로 옮겨 가요. 모자라면 계획이 필요한 만큼 늘려요 (maxSeconds까지) */
  turn: { seconds: 1.6, maxSeconds: 4 },
  /** 추천 덩어리의 이름: 덩어리 부품의 이 비율 이상이 한 서브모델 계열이면 그 이름, 둘째 계열이 second 이상이면 "a + b" (TBD) */
  name: { share: 0.5, second: 0.25 },
} as const;
