// 영상 연출(구도 · 정면 · 카메라 움직임)의 고정값 — 웹도 이 파일을 읽는다 (DB · node 모듈 금지).
// 기준: LEFA_Video_Creative_Direction.md 3장 · 5A장 · 6장, 계획 LEFA_Video_Direction_Plan.md 3.1 · 3.2. TBD = 사람이 정하지 않은 임시값
export const DIRECTION_CONFIG = {
  /** 영웅(3/4) 각도 = 정면 + 이 값 (도, 세로축 둘레 · orbit 방위각과 같은 방향). 정면을 고르지 않았으면 정면 = 0 → 예전 시작 각도(35°)와 같다. TBD */
  heroOffsetDeg: 35,
  /**
   * 전체 컷에서 모델을 투영한 상자가 채우는 비율 — 안전영역의 가로 · 세로 중 모델이 먼저 닿는 쪽 기준 (문서의 "긴 쪽 70~85%"를 모델이 잘리지 않는 쪽으로 읽었다).
   * target으로 맞추고 경로 어디서도 넘지 않게 거리를 잡는다. 글자를 피한 자리가 좁으면 그 자리의 regionMax까지만. min은 점검 · 측정의 아래 기준. TBD
   */
  fill: { min: 0.7, target: 0.8, max: 0.85, regionMax: 0.95 },
  /** 글자 상자와 모델 자리 사이의 틈 (화면 높이 · 너비에 대한 비율). TBD */
  textGap: 0.015,
  /** 모델 자리가 이보다 좁아지면(안전영역 대비 가로 · 세로) 글자를 피하지 않고 안전영역 전체를 쓴다 — 글자가 화면 가운데를 덮은 경우. TBD */
  minRegionFraction: 0.35,
  /** 새 템플릿의 orbit: 초당 각도, 장면 하나의 최소 · 최대 (도). 문서: 2~4초에 15~35°. TBD */
  orbit: { degPerSecond: 6, minDeg: 15, maxDeg: 60 },
  /** 마지막 장면의 기본: 영웅 각도에서 반대쪽 3/4까지 (= 2 × heroOffsetDeg), ease-in-out. 360° 회전은 쓰지 않는다. TBD */
  finalTurnDeg: 70,
  /** 영웅 장면의 작은 dolly-in (거리 비율). 문서: 5~12%. TBD */
  push: { min: 0.05, max: 0.12, hero: 0.08, detail: 0.1 },
  /** 글자-모델 겹침 점검: 장면마다 보는 프레임 수 (최대), 겹친 넓이가 글자 상자의 이 비율을 넘으면 경고. TBD */
  overlap: { samplesPerScene: 8, minFraction: 0.02 },
} as const;
