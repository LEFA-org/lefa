// 렌즈 효과(템플릿 개편 S11 — 피사계 심도 · 속도 블러)의 고정값. 숫자는 모두 TBD(사람이 정하지 않은 임시값) — 컴포넌트 · 계산 함수 · 셰이더에 박지 않고 여기에만 둔다.
// 웹 · 뷰어가 이 값을 읽는다 (DB · node 모듈 금지). 장면의 Scene.lens에 값이 없으면 이 효과는 한 줄도 돌지 않는다 (셰이더 패스 생략 — 비용 0)
export const LENS_CONFIG = {
  /** 장면 하나에 둘 수 있는 초점 키 개수 (저장 데이터 크기 상한) */
  maxFocusKeys: 12,
  /** 키 사이 곡선 (구간의 앞 키가 정한다 — 카메라 · 조명 키프레임과 같다) */
  defaultEasing: 'ease-in-out',
  /** 조리개 · 모션 블러 양의 저장 범위 (0 = 꺼짐) */
  range: { min: 0, max: 1 },
  /**
   * 피사계 심도. aperture 1일 때 가장 흐린 곳의 흐림 반경 = 짧은 변 × maxRadiusFrac (1080짜리 짧은 변에서 약 19화소).
   * 초점면과의 깊이 차이 비율 |z − 초점| / 초점이 inFocusFrac 안이면 또렷하고, rampFrac에서 가장 흐리다 (그 사이는 부드럽게).
   * 기본 조리개 = Scene.lens.dof.aperture를 안 정했을 때 (프리셋 헬퍼). taps = 한 화소가 모으는 표본 수 (많을수록 매끈하고 느리다)
   */
  dof: { maxRadiusFrac: 0.018, inFocusFrac: 0.03, rampFrac: 0.4, taps: 36, defaultAperture: 0.7 },
  /**
   * 속도 블러. 속도 = 카메라가 움직여 모델 윗부분 · 모서리가 화면에서 움직이는 빠르기 (화면 높이 / 초 — fps와 무관).
   * speedThreshold 아래는 0(또렷), speedFull 위는 최대 (그 사이는 부드럽게). 블러 길이 = 프레임 사이 이동 × shutter (0.5 = 180° 셔터), 최대 짧은 변 × maxRadiusFrac
   */
  motionBlur: { speedThreshold: 0.45, speedFull: 1.8, shutter: 0.5, maxRadiusFrac: 0.04, taps: 16, defaultAmount: 1 },
  /** 미리보기: 효과를 켜는 때. 'always' = 재생 중에도 · 'still' = 멈춰 있을 때만 (느린 기기에서 프레임 시간을 아끼려면). 내보내기는 늘 켠다. 측정 뒤 정한다 */
  preview: { mode: 'always' as 'always' | 'still' },
} as const;
