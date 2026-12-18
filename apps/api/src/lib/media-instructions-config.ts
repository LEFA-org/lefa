// Instructions Promo (템플릿 개편 S13, slug instructions-promo)의 고정값. 숫자는 모두 TBD(사람이 정하지 않은 임시값) — 로직 · 컴포넌트에 박지 않고 여기에만 둔다.
// 장면 엔진(media-scene/instructions)과 화면이 같이 읽으니 의존성이 없는 파일로 둔다 (media-scene 값 import 금지)

/** 점검 · 갤러리가 같이 읽는 템플릿 이름 (등록부와 같아야 한다 — media-tplmerge 테스트가 본다). 옛 Instructions Promo는 instructions-promo-light */
export const INSTRUCTIONS_SLUG = 'instructions-promo' as const;

/**
 * 끝맺는 문구 후보 (영상에는 영어 그대로 나간다 — 부품 수 · 크기 글자와 같다). 첫째가 기본.
 * 사람이 쓴 문구(Closing line)는 그대로 이긴다. 목록에 없는 문구도 된다
 */
export const INSTRUCTIONS_CTA_PRESETS = ['Get the instructions', 'Build it yourself', 'Available on Rebrickable', 'Free instructions available', 'Link in bio'] as const;
export const INSTRUCTIONS_DEFAULT_CTA = INSTRUCTIONS_CTA_PRESETS[0];

export const INSTRUCTIONS_CONFIG = {
  /**
   * 길이 15초의 구성 (초). 합 15 = hero 2 + detail 3 (1.5 × 2) + build 3 + cover 2 + facts 2 + closing 3.
   * 정보가 없는 구간(조립 단계 · 표지 · 크기 글자)은 같은 시간을 작품 디테일 컷으로 채운다 (지어낸 정보를 보이지 않는다)
   */
  seconds: { total: 15, hero: 2, detail: 1.5, build: 3, cover: 2, facts: 2, closing: 3 },
  /** 앞쪽 디테일 컷 수 (Hero 바로 뒤) */
  detailCuts: 2,
  /** 아주 짧은 길이에서 컷을 빼는 순서 (디테일은 뒤에서부터, 그다음 표지 · 크기 · 조립) */
  dropOrder: ['detail', 'detail', 'detail', 'detail', 'detail', 'cover', 'facts', 'build'] as const,
  fov: 35,
  /** 모델이 안전영역을 채우는 비율 (카메라가 맞춘다) */
  fill: { hero: 0.9, build: 0.82, facts: 0.82, closing: 0.86, close: 0.83 },
  /** 카메라 고도 (도) */
  elevationDeg: { hero: 14, build: 24, facts: 16, closing: 14, detail: 14 },
  /** 도는 각 (도, 부호 = 도는 쪽) · 시작 방위 (영웅 각도 기준) */
  turn: { hero: 24, build: 30, facts: -18, closing: -14, detail: 20 },
  yaw: { hero: 26, build: -40, facts: 20, closing: 26 },
  /** 밀고 들어가는 정도 (focus · dolly 컷) */
  push: { detail: 0.1 },
  /** 디테일 후보가 모자랄 때(서브모델 · 단계가 없는 모델) 컷마다 다른 쪽에서 보는 방위 (영웅 각도에서 도, 순환) */
  fallbackYaw: [-30, 60, -110, 150],
  /**
   * 실제 조립 과정의 일부 (조립 단계가 있을 때만): 마지막 단계들의 부품이 실제 단계 순서대로 붙는다. 앞 단계의 부품은 이미 놓여 있다.
   * share = 부품 수의 이 비율쯤 되는 마지막 단계들 (적어도 한 단계) · maxParts = 한 장면에서 움직이는 부품 수 상한 (넘으면 단계를 줄인다 — 큰 모델의 프레임 시간)
   * fromS · toS = 이 장면 안에서 조립이 시작해 끝나는 시각 (장면 길이의 비율)
   */
  build: { share: 0.2, maxParts: 120, from: 0.05, to: 0.9, distanceStuds: 40, dimOthers: 0 },
  /** 표지 장면의 느린 확대 (장면의 줌 시작 · 끝) */
  coverZoom: { from: 1, to: 1.06 },
  /** 효과음: 템플릿 기본 켬 (조립 장면에 결합음) */
  sfx: true,
  /** 끝맺는 문구가 이보다 길면 템플릿이 만들 때 잘라 쓴다 (코드포인트). 사람이 칸에 쓴 글은 ENDING_CONFIG.lineMaxChars가 따로 본다. TBD */
  ctaMaxChars: 48,
} as const;
