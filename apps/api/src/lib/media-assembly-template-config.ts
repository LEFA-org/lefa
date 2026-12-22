// 조립 템플릿 둘(Exploded Assembly · Dynamic Assembly)이 같이 쓰는 고정값: 배경 · 조명 · 가장자리 비네트 · 렌즈 · 9:16 모델 자리. 숫자는 모두 TBD(사람이 정하지 않은 임시값, 눈으로 맞출 것) — 로직 · 컴포넌트에 박지 않고 여기에만 둔다.
// 템플릿마다 다른 값(길이 · 구도 · 조명이 쓸고 가는 각)은 media-exploded-assembly-config · media-dynamic-assembly-config가 가진다. 장면 엔진과 화면이 같이 읽으니 의존성이 없는 파일로 둔다 (media-scene 값 import 금지 — 타입만).
import type { LightingPreset, MediaBackground } from './media-scene/schema';

export const ATPL_CONFIG = {
  /** 밝은 스튜디오 배경 (MEDIA_BACKGROUNDS 안에서 — 사진 배경은 Environment 필드가 얹는다) · 빛 · 가장자리 비네트. 어두운 배경 + 극적 조명은 부품이 칙칙해 보여 밝은 배경 + 스튜디오 3점 조명으로 했다 (2026-12-22 프레임 비교) */
  background: 'studio_light' as MediaBackground,
  lighting: { preset: 'studio-3-point' as LightingPreset, intensity: 1, azimuthDeg: 40 },
  post: { vignette: 0.3 },
  fov: 32,
  /** 초점 (Focus Pull): 조리개 0..1 · 초점은 지금 조립 중인 구도의 가운데로 옮겨 간다 */
  lens: { aperture: 0.55 },
  /** 조립이 끝나는 자리(영웅 3/4)의 높이(도) · 채움: 조립 구간의 마지막 구도가 Reveal의 처음과 이어진다 */
  end: { elevationDeg: 12, fill: 0.74 },
  /**
   * 9:16(세로) 글자 없는 장면(Hook · Assembly)의 모델 자리 (화면 비율 0..1): 안전영역의 아래 UI 띠(35%)를 일부 써서 위로 쏠리지 않게 가운데에 (화면 밖으로는 나가지 않는다 — 점검 model_clipped).
  
   */
  region916: { x: 0.04, y: 0.14, w: 0.92, h: 0.64 },
} as const;
