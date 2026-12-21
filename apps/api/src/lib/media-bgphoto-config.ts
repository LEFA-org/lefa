// 배경 사진 (Media Lab — 장면 환경의 선택 필드 environment.backgroundImage)의 숫자를 한 곳에 둔다. 웹도 이 파일을 그대로 읽는다 — DB · node 모듈을 들이지 않는다.
// "TBD"가 붙은 값은 아직 사람이 정하지 않은 임시값이다. 정해지면 이 파일만 바꾼다. 올리기 한도 · 형식은 새로 만들지 않고 다른 사진과 같은 규칙(media-project-config)을 쓴다
export const BACKGROUND_PHOTO_FITS = ['cover', 'contain'] as const;
export type BackgroundPhotoFit = (typeof BACKGROUND_PHOTO_FITS)[number];

export const BACKGROUND_PHOTO_CONFIG = {
  /** 처음 고른 사진의 맞춤. cover = 화면을 가득 (넘치는 곳은 자름), contain = 사진 전체 (남는 곳은 배경 색) */
  defaultFit: 'cover' as BackgroundPhotoFit,
  /** 확대 (1 = cover / contain이 정한 크기 그대로, 확대만). TBD — 범위 · 슬라이더 간격 */
  scale: { default: 1, min: 1, max: 3, step: 0.05 },
  /** 위치: 확대로 넘치는 여유(또는 contain의 남는 칸) 대비 비율 (-1..1, 0 = 가운데). TBD — 슬라이더 간격 */
  offset: { default: 0, min: -1, max: 1, step: 0.05 },
  /** 밝기 · 채도 · 대비 (1 = 그대로). TBD — 범위 · 간격 */
  brightness: { default: 1, min: 0, max: 2, step: 0.05 },
  saturation: { default: 1, min: 0, max: 2, step: 0.05 },
  contrast: { default: 1, min: 0, max: 2, step: 0.05 },
  /** 흐림: 0..1 → 화면 짧은 변 × maxShortSideRatio 만큼의 번짐(px로 환산해 그린다). TBD — 최댓값 비율 · 간격 */
  blur: { default: 0, min: 0, max: 1, step: 0.05, maxShortSideRatio: 0.03 },
  /** 사진을 어둡게 해서 모델이 읽히게 하는 정도 (검은 겹의 불투명도, 0 = 그대로). TBD — 기본값 · 범위 · 슬라이더 간격 */
  dim: { default: 0.25, min: 0, max: 0.8, step: 0.05 },
} as const;
