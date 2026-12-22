// 템플릿 개편 S2(화면 셸 · 카드 미리보기)의 설정. 숫자는 TBD(사람이 정하지 않은 임시값) — 컴포넌트나 로직에 박지 않고 여기에만 둔다.
// 장면 엔진(media-scene look-motion)도 읽으니 의존성이 없는 파일로 둔다 (media-template-v3-config와 같은 결)
import type { AtmosphereSlug, FeelSlug } from './media-template-v3-config';
import type { LightingPreset } from './media-scene/schema';
import type { MediaBackground } from './media-config';

export const TPLV3_SHELL_CONFIG = {
  /**
   * Mood가 바꾸는 것: 배경 · 조명(프리셋 · 세기 · 방위). 글자 · 카메라 · 리듬은 Style 몫이라 안 바꾼다 (계약서 4장). TBD.
   * (따뜻함 warmth는 Lighting에 필드가 없어 이번 조각에서는 안 바꾼다 — 스키마 변경 없음)
   * Golden Hour · Industrial은 새 배경 그림이 필요해 첫 공개에서 뺐다 (ATMOSPHERES_FIRST_PUBLIC) — 그래서 여기에 값이 없다
   */
  atmosphere: {
    midnight: { background: 'studio_dark', lighting: { preset: 'dramatic', intensity: 0.8, azimuthDeg: 35 }, swatch: '#10131f' },
    pure: { background: 'studio_light', lighting: { preset: 'soft', intensity: 1, azimuthDeg: 35 }, swatch: '#f5f5f4' },
    motorsport: { background: 'brick_red', lighting: { preset: 'dramatic', intensity: 1, azimuthDeg: 60 }, swatch: '#c8281e' },
  } as Partial<Record<AtmosphereSlug, { background: MediaBackground; lighting: { preset: LightingPreset; intensity: number; azimuthDeg: number }; swatch: string }>>,
  /** Feel: Style의 카메라 값(턴 각도 · 밀기) 위에 곱하는 배율 — Calm · Balanced · Bold. TBD */
  feel: {
    calm: { orbit: 0.7, push: 0.7 }, balanced: { orbit: 1, push: 1 }, bold: { orbit: 1.4, push: 1.4 },
  } as Record<FeelSlug, { orbit: number; push: number }>,
  /** 효과음 엔진(S8)이 생기기 전에는 효과음 줄을 숨긴다 (저장만 되는 스위치를 보이지 않는다). S8이 true로 바꾼다 */
  sfxEngineReady: false,
  /** 효과음 음량 기본(0..1) — 화면의 슬라이더 시작값. TBD */
  sfxDefaultVolume: 0.7,
  /** 갤러리 카드의 움직이는 미리보기 (계약서 6장): 칸 수 · 초당 칸 · 호버 뒤 시작까지(ms) — 모두 TBD */
  clip: { frames: 10, fps: 8, hoverDelayMs: 250 },
  /** 카드 미리보기 그림 캐시: 모델 하나 · 템플릿 하나의 칸 묶음을 몇 개까지 들고 있을지 — TBD */
  clipCacheMax: 6,
  /** 갤러리 카드: "Recommended" 칩을 다는 템플릿 하나 (3D 모델이 있는 새 프로젝트의 기본) — TBD */
  recommendedSlug: 'cinematic-assembly',
  /** 카드의 태그 칩 (영어 키 — 화면이 t()로). 없는 템플릿은 목적(Showcase · Build …) 이름 — TBD */
  cardTag: {
    'cinematic-assembly': 'Assembly', 'exploded-assembly': 'Assembly', 'dynamic-assembly': 'Assembly',
    'cinematic-reveal': 'Premium', 'assembly-preview': 'Assembly', 'satisfying-build-v2': 'Assembly', 'build-story': 'Assembly', 'exploded-view': 'Engineering', 'detail-edit': 'Fast-paced', 'infinite-loop': 'Seamless',
  } as Record<string, string>,
  /** Make it yours 묶음: 펼친 것을 템플릿마다 기억하는 키 (localStorage) */
  openKeyPrefix: 'lefa-makeit3-open',
  /** 비트 맞춤의 기본 박자 안내(S12가 쓴다) — TBD */
  defaultBpm: 120,
} as const;
