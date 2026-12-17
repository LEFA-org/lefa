// 템플릿 개편(MEDIA_TEMPLATES_V3, S1)의 고정값 · 한도. 숫자는 TBD(사람이 정하지 않은 임시값) — 컴포넌트나 로직에 박지 않고 여기에만 둔다.
// 장면 엔진(media-scene)도 읽으니 의존성이 없는 파일로 둔다

/**
 * Mood(분위기 — 코드 이름은 atmosphere: mood는 style.ts MOOD_SCENES가 이미 "움직이는 조립 장면"이라는 다른 뜻으로 쓴다).
 * 스냅샷 direction.atmosphere에 저장되는 값. 값 5개를 다 받는다(옛 코드 탭은 모르는 enum 값을 거절하므로 나중에 값을 더하지 않으려고) — 처음 공개하는 것은 앞의 셋
 * (Midnight · Pure · Motorsport: 지금 배경 7종 · 조명 5종 + 따뜻함으로 된다). Golden Hour · Industrial은 새 배경 그림이 필요해 후속
 */
export const ATMOSPHERE_SLUGS = ['midnight', 'pure', 'motorsport', 'golden-hour', 'industrial'] as const;
export type AtmosphereSlug = (typeof ATMOSPHERE_SLUGS)[number];
/** 처음 공개하는 Mood (S2가 화면에 내보낸다) */
export const ATMOSPHERES_FIRST_PUBLIC: readonly AtmosphereSlug[] = ['midnight', 'pure', 'motorsport'];
/** Feel 3단: Style의 카메라 값 위에 곱하는 배율의 단계 (Calm · Balanced · Bold) */
export const FEEL_SLUGS = ['calm', 'balanced', 'bold'] as const;
export type FeelSlug = (typeof FEEL_SLUGS)[number];

export const TEMPLATE_V3_CONFIG = {
  /** direction.motion.variant: 템플릿이 정한 목록 안의 이름. 저장 검증은 모양만 본다(어느 템플릿의 것인지는 템플릿 바꾸기가 판단) — 빈 글자 · 긴 글자 · 이상한 글자는 막는다 */
  variant: { maxLength: 40, pattern: /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/ },
  /** direction.sfx.volume: 0..1 (없으면 템플릿 · 설정 기본) */
  sfx: { volume: { min: 0, max: 1 } },
  /**
   * 크기 등급(small · medium · large): 부품 수 또는 상자 대각선(mm) 중 큰 쪽의 등급 (큰 모델이 느려지는 곳은 부품 수라서 둘 다 본다) — TBD.
   * 부품 수 기준은 STYLE_CONFIG.suggest(smallParts 300 · largeParts 2000)와 같은 값을 쓴다 (model-facts가 거기서 읽는다)
   */
  size: { diagMm: { medium: 160, large: 480 } },
  /** 주요 색: 비율이 이만큼 이상인 색만, 최대 이만큼 (색 코드 기준) — TBD */
  colors: { max: 5, minShare: 0.03 },
  /** 클로즈업 후보 접근 함수가 돌려주는 최대 수 (점수 순) — TBD */
  closeups: { max: 8 },
} as const;
