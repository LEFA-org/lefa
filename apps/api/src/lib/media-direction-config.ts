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

/**
 * 디렉터 (계획 3.2 — media-scene/director.ts): 샷 계획 · 관심 영역(디테일) 고르기 · focus 카메라. 모두 TBD — 사람이 정하지 않은 임시값.
 * 레시피의 초는 문서 5장 그대로(A 18 · D 15 · E 25 · C 22초)이고 director.ts에 있다 — 길이가 다르면 같은 비율로 늘이고 줄인다
 */
export const DIRECTOR_CONFIG = {
  /** 전체 컷의 orbit: 초당 각도, 컷 하나의 최소 · 최대 (도). 문서: 2~4초에 15~35° */
  orbit: { degPerSecond: 7, minDeg: 15, maxDeg: 35 },
  /**
   * focus(디테일) 카메라: 컷 동안 도는 각 (도, 문서 15~35°)과 밀고 들어가는 정도 (5~12%). fill = 가장 가까운 끝에서 묶음이 안전영역을 채우는 비율 —
   * 멀리서 시작하는 첫 프레임도 fill.min(0.70) 아래로 내려가지 않게 전체 컷 목표(0.80)보다 조금 크게
   */
  focus: { degPerSecond: 7, minDeg: 15, maxDeg: 35, push: 0.08, elevationDeg: 22, fill: 0.83 },
  /** 부품 묶음 상자는 부품 원점으로 잰다 — 부품 크기만큼 넓힌다 (mm, 1.5스터드쯤 · 작은 모델은 모델 대각선의 padFraction까지) */
  groupPadMm: 12, padFraction: 0.05,
  /** 디테일 후보: 이보다 부품이 적거나, 모델의 이 비율보다 많거나, 묶음 상자 대각선이 모델의 이 비율보다 크거나, 가시성(알 때)이 이보다 낮으면(안에 숨은 부품) 디테일이 아니다 */
  candidate: { minParts: 3, maxShare: 0.4, maxSize: 0.6, minVisibility: 0.2 },
  /** 조립 단계 묶음은 서로 가까운 부품끼리 나눈다: 원점 사이가 모델 대각선의 이 비율 안이면 같은 곳 */
  clusterGap: 0.15,
  /** 점수의 무게 (합 1): 바깥쪽(실루엣 — analysis.json 가시성, 없으면 가운데에서 떨어진 정도) · 높이 끝 · 색 대비(모델의 주된 색과) · 부품 밀도 */
  weights: { outer: 0.35, height: 0.2, contrast: 0.25, density: 0.2 },
  /** 고른 디테일끼리 떨어진 거리의 최소 (모델 상자 대각선에 대한 비율) */
  minSeparation: 0.25,
  /** 디테일을 정면 쪽 3/4에서 보는 경우: 묶음이 모델 가운데에서 가로로 이 비율(모델 폭의)보다 가까울 때 */
  centreYawFraction: 0.1,
  /** 카메라가 모델 상자 안으로 들어가면 고도를 이만큼씩 올려 본다 (도, 최대) */
  liftDeg: { step: 12, max: 70 },
  /** 마지막 컷(엔딩)의 짧은 dolly-in */
  endingPush: 0.05,
} as const;
