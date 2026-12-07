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

// 품질 점검 (계획 3.4 · 문서 8장 — media-scene/quality.ts). 점수는 권고일 뿐 내보내기를 막지 않는다. 모두 TBD = 사람이 정하지 않은 임시값
export const CHECK_CONFIG = {
  /** 문서 8장의 배점 (내부 제안 — 유저 테스트 전). 합 100. TBD */
  weights: { visibility: 25, delivery: 20, composition: 20, editing: 15, mobile: 15, cta: 5 },
  /** 문서의 "출력 승인 기본값" — 화면에 기준으로만 보인다 (막지 않는다). TBD */
  passMark: 80,
  /** 권고만 있는 규칙이 받는 몫 (0..1). 고칠 것(rework)이 있으면 0. TBD */
  adviceShare: 0.5,
  /** 모델 잘림: 장면마다 보는 프레임 수 (처음 · 끝 포함). TBD */
  clipSamplesPerScene: 6,
  /** 읽는 시간: 화면에 있어야 하는 시간 = baseSeconds + 낱말 수 / wordsPerSecond (한중일 글자는 글자 수 / cjkCharsPerSecond). TBD */
  reading: { baseSeconds: 0.5, wordsPerSecond: 3, cjkCharsPerSecond: 6 },
  /** 글자 크기 아래 기준 (짧은 변 1080 기준 px — 문서 3장: 제목 64~96, 보조 32~48). TBD */
  textSize: { headline: 64, secondary: 32 },
  /** 글자 · 배경 명암비 (WCAG: 보통 4.5, 큰 글자 3 — largeSize px 이상이면 큰 글자로 본다). TBD */
  contrast: { normal: 4.5, large: 3, largeSize: 48 },
  /** 엔딩: 마지막 장면 최소 길이 (초) · 행동 문구 최대 개수 (문서 3장 "2~3초 이상, CTA 한 개"). TBD */
  ending: { minSeconds: 2, maxCta: 1 },
  /** 컷 길이 (문서 3장: 정보 컷 2~4초, 분위기 컷 1~2초): 글자가 있는 장면이 이보다 짧거나, 글자 없는 장면(마지막 빼고)이 이보다 길면 권고. TBD */
  rhythm: { infoMinSeconds: 2, moodMaxSeconds: 4 },
  /** 조명 급변: 붙은 두 장면의 배경 밝기(상대 휘도) 차이 · 빛 세기 비가 이보다 크면 권고. TBD */
  lighting: { maxBackgroundJump: 0.45, maxIntensityRatio: 1.75 },
  /** 브라우저 표본 프레임 (내보내기 화면): 최대 장수 · 너비(px) · 같은 색으로 보는 차이(0..255) · 모델이 있다고 보는 알파. TBD */
  sample: { maxFrames: 6, width: 160, blankTolerance: 4, alphaMin: 24 },
} as const;
