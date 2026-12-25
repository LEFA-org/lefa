// Cinematic (템플릿 개편 S9, slug cinematic)의 고정값. 숫자는 모두 TBD(사람이 정하지 않은 임시값) — 로직 · 컴포넌트에 박지 않고 여기에만 둔다.
// 장면 엔진(media-scene/cinematic)과 화면이 같이 읽으니 의존성이 없는 파일로 둔다 (media-scene 값 import 금지 — 타입만)
import type { LightingPreset, MediaBackground } from './media-scene/schema';
import type { AtmosphereSlug } from './media-template-v3-config';
import { INSTRUCTIONS_CONFIG, INSTRUCTIONS_SLUG } from './media-instructions-config';
import { SHOWCASE_TOTAL_SECONDS } from './media-showcase-pace-config';

/** 처음 공개하는 Mood 셋 (ATMOSPHERES_FIRST_PUBLIC과 같다). Golden Hour · Industrial은 새 배경 그림이 필요해 후속 */
export const CINEMATIC_MOODS = ['midnight', 'pure', 'motorsport'] as const satisfies readonly AtmosphereSlug[];
export type CinematicMood = (typeof CINEMATIC_MOODS)[number];
export const CINEMATIC_DEFAULT_MOOD: CinematicMood = 'midnight';
export const isCinematicMood = (v: unknown): v is CinematicMood => (CINEMATIC_MOODS as readonly unknown[]).includes(v);

/** 장면 하나(역할)의 빛: 프리셋 · 밝기(from → to, 같으면 키 없이 정적) · 방위(도) · 따뜻함(-1..1) */
export type CinematicLight = { preset: LightingPreset; from: number; to: number; azimuthDeg: number; warmth?: number };
/** 장면 역할 — 컷 구성 (계약서 3장 ① Cinematic): First Glimpse → Macro → Silhouette → Tracking → Detail 1~3 → Hero Reveal → Signature */
export const CINEMATIC_ROLES = ['glimpse', 'macro', 'silhouette', 'tracking', 'detail', 'hero', 'signature'] as const;
export type CinematicRole = (typeof CINEMATIC_ROLES)[number];

export type CinematicMoodSpec = {
  background: MediaBackground;
  /** 역할별 빛 (밝기는 절대값 — 앞 장면 끝 → 이 장면 처음의 비가 점검 lighting_jump 한도 1.75 안이어야 한다) */
  light: Record<CinematicRole, CinematicLight>;
  /** 카메라 속도: 도는 각 · 지나가는 각에 곱한다 (Motorsport는 빠르게) */
  speed: number;
  /** 프레임 후처리 기본값 (ProjectSnapshot.post — 비네트 · 그레인, 0~1. 그레인은 mp4 크기를 키운다: 0.5 이하) */
  post: { vignette: number; grain: number };
  /** 카메라 고도 보정 (도) — 낮을수록 영웅적 */
  elevationShift: number;
};

export const CINEMATIC_CONFIG = {
  /** 기본 길이 (초): 컷마다 이 비율로 나눈다 — 합 18. detail은 컷 하나의 길이 (최대 maxDetails개) */
  seconds: { total: 18, glimpse: 1.5, macro: 2.5, silhouette: 2, tracking: 2.5, detail: 1.5, hero: 2.5, signature: 2.5 },
  /** 아주 짧은 길이에서 컷을 빼는 순서 (디테일은 뒤에서부터 하나씩, 그다음 Silhouette · Macro · First glimpse · Tracking) */
  dropOrder: ['detail', 'detail', 'detail', 'silhouette', 'macro', 'glimpse', 'tracking'] as const,
  /** 디테일 컷 수의 위쪽 끝 (후보가 모자라면 그만큼만 — 줄어든 시간은 Macro · Tracking이 나눠 갖는다) */
  maxDetails: 3,
  fov: 35,
  /** 모델이 안전영역을 채우는 비율 (카메라가 맞춘다) */
  fill: { glimpse: 0.9, silhouette: 0.88, tracking: 0.9, hero: 0.88, signature: 0.86, close: 0.83 },
  /** 카메라 고도 (도) */
  elevationDeg: { glimpse: 8, silhouette: 5, tracking: 3, hero: 16, signature: 14, macro: 12, detail: 14 },
  /**
   * 카메라 움직임 (도 · 비율, speed 곱하기 전). 영웅 각도에서 yaw = 장면 시작 방위. 정면 = −heroOffset, 옆 = 정면 + 90.
   * tracking.turnDeg: 지나가는 각 — 가로로 긴 모델(가로 ÷ 높이가 wide 이상)은 wide, 아니면 narrow (키 큰 모델은 차 옆을 훑는 맛이 없어 작게)
   */
  turn: { glimpse: 14, silhouette: 12, macro: 22, detail: 20, hero: 26, signature: 12, tracking: { wide: 80, narrow: 44, wideAspect: 1.4 } },
  yaw: { glimpse: -52, silhouette: -64, hero: 26 },
  /** 밀고 들어가는 정도 (focus 컷 — DIRECTOR_CONFIG.focus.push와 같은 범위) */
  push: { macro: 0.14, detail: 0.1 },
  /** 첫 장면(First Glimpse) 구간: 어둠에서 빛이 켜지는 비율 — 시간 전체에 걸쳐 올라간다 */
  /** 전환: Tracking으로 들어오는 push (휙 소리) · Hero Reveal로 들어오는 flash (임팩트 소리). 초 */
  transition: { trackingPushS: 0.3, heroFlashS: 0.5 },
  /** Tracking의 빛이 모델 옆면을 따라 쓸고 지나가는 방위 (도, 시작 → 끝) */
  sweepDeg: { from: -75, to: 75 },
  /** 디테일 후보가 모자랄 때(서브모델 · 조립 단계가 없는 모델) 모델 부품을 칸으로 나눠 고르는 값 — S12(공간 기반 후보)가 오면 그쪽으로 바꾼다 */
  space: { gridXZ: 3, gridY: 2, minParts: 3, maxIds: 300, minSeparation: 0.2 },
  /**
   * Macro · 디테일의 클로즈업 후보를 모델의 특징으로 다시 매긴다 (director의 점수는 바깥 · 높이 · 밀도라 바닥의 작은 소품이 먼저 뽑혔다 — Gingerbread의 Lorry · Train, Voltron의 Jaws). TBD.
   * weights(합 1): size = 묶음 상자가 모델에서 차지하는 크기(작은 소품은 낮게) · visible = 밖에서 보이는 정도 · contrast = 모델의 주된 색과 다른 정도 · density = 부품 밀도 · core = 모델의 몸통(부품 무게중심)에 가까운 정도.
   * size: 묶음 상자 대각선 ÷ 모델 대각선이 min이면 0점, ideal 이상이면 만점. min보다 작은 묶음은 다른 후보가 모자랄 때만 쓴다. coreRadius = 부품 무게중심에서 이 거리(모델 대각선 비율)만큼 떨어지면 core 0점
   */
  closeup: { weights: { size: 0.3, visible: 0.15, contrast: 0.1, density: 0.05, core: 0.4 }, size: { min: 0.06, ideal: 0.2 }, coreRadius: 0.3 },
  /** 효과음: 템플릿 기본 켬 (Hero Reveal의 flash 전환에 impact) */
  sfx: true,
} as const;

/** 같은 분량의 밝기(`from === to`)는 키 없이 정적 빛으로 둔다. 밝기 비(앞 장면 끝 → 다음 장면 처음)는 1.75 이하 */
export const CINEMATIC_MOOD_SPECS: Record<CinematicMood, CinematicMoodSpec> = {
  // Silhouette는 세 Mood 모두 역광: dramatic 프리셋(키 +50° · 림 +170°)을 방위 0° (카메라가 영웅 각도에서 벗어난 만큼 빛이 따라 돌아 — light-follow 약 +66° — 두 빛이 카메라 기준 ±120° 뒤로 간다) — 앞면은 어둡고 가장자리만 빛난다. 밝기는 Mood마다 따로 (Midnight 0.9: 어두운 배경에서 가장자리가 보이게 · Motorsport 0.76 · Pure 0.6: 밝은 배경에 어두운 몸통), 앞 · 뒤 컷과는 점검 한도(1.75배) 안. TBD (사람이 보고 정할 것)
  // Midnight: 검은 배경 · 강한 림. 어둠에서 모서리에만 빛이 스치다 Hero에서 스튜디오 빛이 켜진다
  midnight: {
    background: 'studio_dark', speed: 1, post: { vignette: 0.35, grain: 0.1 }, elevationShift: 0,
    light: {
      glimpse: { preset: 'dramatic', from: 0.05, to: 0.35, azimuthDeg: 25, warmth: -0.2 },
      macro: { preset: 'dramatic', from: 0.35, to: 0.9, azimuthDeg: 25, warmth: -0.1 },
      silhouette: { preset: 'dramatic', from: 0.9, to: 0.9, azimuthDeg: 0 },
      tracking: { preset: 'dramatic', from: 0.9, to: 0.9, azimuthDeg: 0 },
      detail: { preset: 'dramatic', from: 0.95, to: 0.95, azimuthDeg: 20 },
      hero: { preset: 'studio-3-point', from: 0.6, to: 1.4, azimuthDeg: 35, warmth: 0 },
      signature: { preset: 'studio-3-point', from: 1.4, to: 1.4, azimuthDeg: 35 },
    },
  },
  // Pure: 밝은 화이트 스튜디오 · 부드러운 그림자 (어둠이 아니라 흐린 빛에서 켜진다)
  pure: {
    background: 'studio_light', speed: 0.85, post: { vignette: 0.1, grain: 0 }, elevationShift: 4,
    light: {
      glimpse: { preset: 'soft', from: 0.1, to: 0.8, azimuthDeg: 20 },
      macro: { preset: 'soft', from: 0.8, to: 1, azimuthDeg: 20 },
      silhouette: { preset: 'dramatic', from: 0.6, to: 0.6, azimuthDeg: 0 },
      tracking: { preset: 'soft', from: 1, to: 1, azimuthDeg: 0 },
      detail: { preset: 'soft', from: 1, to: 1, azimuthDeg: 20 },
      hero: { preset: 'soft', from: 0.7, to: 1.15, azimuthDeg: 30 },
      signature: { preset: 'soft', from: 1.15, to: 1.15, azimuthDeg: 30 },
    },
  },
  // Motorsport: 강한 대비 · 빠른 카메라. 따뜻한 하드 라이트가 처음부터 끝까지, 낮은 시점
  motorsport: {
    background: 'studio_dark', speed: 1.5, post: { vignette: 0.5, grain: 0.18 }, elevationShift: -3,
    light: {
      glimpse: { preset: 'dramatic', from: 0.06, to: 0.75, azimuthDeg: 40, warmth: 0.25 },
      macro: { preset: 'dramatic', from: 0.75, to: 1.25, azimuthDeg: 40, warmth: 0.25 },
      silhouette: { preset: 'dramatic', from: 0.76, to: 0.76, azimuthDeg: 0, warmth: 0.2 },
      tracking: { preset: 'dramatic', from: 1.3, to: 1.3, azimuthDeg: 10, warmth: 0.25 },
      detail: { preset: 'dramatic', from: 1.3, to: 1.3, azimuthDeg: 35, warmth: 0.25 },
      hero: { preset: 'dramatic', from: 0.9, to: 1.7, azimuthDeg: 45, warmth: 0.15 },
      signature: { preset: 'dramatic', from: 1.7, to: 1.7, azimuthDeg: 45, warmth: 0.15 },
    },
  },
};

/**
 * 새 프로젝트 마법사의 길이 칩은 10 · 20 · 30초뿐이라 템플릿 자신의 기본 길이가 반영되지 않았다 (S9 후속):
 * 이 표에 든 템플릿은 마법사가 그 길이 칩을 더 보이고, 편집기에서 템플릿을 고를 때도 사람이 길이를 정하지 않았으면(옛 템플릿의 기본 길이 그대로) 이 길이를 따른다
 */
/** 새 프로젝트 마법사가 처음 고르는 길이 (초) — 사람이 따로 정하지 않은 길이로 본다 */
export const WIZARD_DEFAULT_LENGTH_S = 20;
export const TEMPLATE_OWN_LENGTH_S: Readonly<Record<string, number>> = { cinematic: CINEMATIC_CONFIG.seconds.total, 'cinematic-reveal': SHOWCASE_TOTAL_SECONDS, [INSTRUCTIONS_SLUG]: INSTRUCTIONS_CONFIG.seconds.total };
export const templateOwnLengthS = (slug: string | null | undefined): number | null => (slug ? TEMPLATE_OWN_LENGTH_S[slug] ?? null : null);
