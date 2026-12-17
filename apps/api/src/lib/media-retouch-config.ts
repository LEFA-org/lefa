// Media Lab 이미지 모드 · 보정(Retouch)의 고정값 (계약안 LEFA_Media_ImageRetouch_Contract §2~§4).
// 웹도 이 파일을 읽는다 (DB · node 모듈 금지). TBD = 사람이 정하지 않은 임시값 — 컴포넌트와 계산 함수에 숫자를 박지 않는다.
// 밝기 · 대비 · 채도 · 색온도는 0이 "변화 없음"이다. Figma 타일(FT-MI-R1)은 일부러 1.3~1.7배 세게 그렸으니 실제 값은 더 절제한다.

export const RETOUCH_CONFIG = {
  /** 프리셋 id의 길이 한도 (소문자 · 숫자 · -) */
  presetIdMax: 24,
  /** 값의 범위 (검증이 본다). TBD */
  ranges: {
    amount: { min: 0, max: 1 },
    brightness: { min: -0.5, max: 0.5 },
    contrast: { min: -0.5, max: 0.5 },
    saturation: { min: -1, max: 0.5 },
    warmth: { min: -1, max: 1 },
    fade: { min: 0, max: 0.5 },
    vignette: { min: 0, max: 1 },
    spot: { x: { min: 0, max: 1 }, y: { min: 0, max: 1 }, size: { min: 0.2, max: 1 }, strength: { min: 0, max: 1 } },
  },
  /**
   * 그리는 곡선. TBD (눈으로 맞춘 값 — retouch_presets.png).
   * 거리는 모두 "짧은 변" 단위다 (가로 · 세로 중 짧은 쪽 = 1). 해상도 · 비율이 달라도 모양이 같다.
   */
  curve: {
    /** 밝기: 0..1 색에 더하는 양 = brightness × 이 값 */
    brightnessGain: 0.5,
    /** 색온도: 빨강은 곱하고 파랑은 나눈다 (warmth ±1일 때의 비율). 초록은 아주 조금 */
    warmthRed: 0.12, warmthGreen: 0.025, warmthBlue: 0.14,
    /** 채도 · 흑백의 밝기 가중치 (Rec.709) */
    luma: { r: 0.2126, g: 0.7152, b: 0.0722 },
    /** 비네팅: 가운데에서 inner까지는 그대로, outer에서 가장 어둡다 (smoothstep) */
    vignette: { inner: 0.25, outer: 0.9 },
    /** 스포트: size의 featherIn배 안은 그대로, featherOut배 밖은 가장 어둡다 (smoothstep) */
    spot: { featherIn: 0.7, featherOut: 1.5 },
  },
  /** 화면(Retouch 패널): 타일 · 세기 슬라이더. TBD */
  ui: {
    /** 타일 그림의 긴 변 (px) — 한 번 계산해 캐시한다. 작게 두어 프리셋 8개를 사진이 바뀔 때마다 다시 그려도 부담이 없다 */
    tileLongPx: 240,
    /** 타일 캐시에 기억하는 사진(키) 수 — 넘으면 오래된 것부터 버린다 */
    tileCacheMax: 6,
    /** 3D 모델 소스: 처음 몇 번의 그림(모델이 올라오는 중)까지 타일 바탕으로 다시 가져올지 */
    modelCaptures: 4,
    /** 세기 슬라이더 단계 (%) */
    amountStepPct: 1,
  },
  /** 프리셋 8개 (표시 순서 = 이 순서). 첫 번째 Original은 보정 없음 (필드를 지운다). 영어 이름이 번역 키 */
  presets: {
    original: null,
    vignette: { vignette: 0.5 },
    spotlight: { brightness: 0.03, vignette: 0.15, spot: { x: 0.5, y: 0.45, size: 0.55, strength: 0.55 } },
    warm: { warmth: 0.4, saturation: 0.08, brightness: 0.02, vignette: 0.12 },
    cool: { warmth: -0.45, contrast: 0.08, saturation: -0.04 },
    vivid: { contrast: 0.15, saturation: 0.22, vignette: 0.12 },
    matte: { fade: 0.12, contrast: -0.1, saturation: -0.12 },
    mono: { saturation: -1, contrast: 0.12, vignette: 0.25 },
  },
} as const;
