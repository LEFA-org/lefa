// 조명 (ML-018): 장면의 lighting(프리셋 · 밝기 · 방향)을 실제 빛 목록으로 바꾼다. 순수 — evaluate()가 프레임마다 부르고, 미리보기 · Quick · 내보내기는
// 그 결과(SceneFrame.lights)를 뷰어 setLights에 그대로 넘긴다 (한 곳에서 정하니 화면과 파일이 같다).
// 빛은 영웅 각도의 카메라 기준: 방향 0°는 카메라 쪽에서, +는 카메라의 오른쪽으로 돈다. 영웅 각도(heroDeg)를 알려 주면 카메라가 그 둘레를 돌아도 빛은 월드에 가깝게 남아
// (light-follow.ts) 모델이 돌 때 면의 명암이 변한다 — 예전에는 빛이 카메라를 따라 돌아 늘 같은 쪽이 밝았다. 영웅 각도의 카메라에서는 예전과 같다
import { add, cross, length, normalize, scale, sub } from './camera';
import { cameraAzimuth, lightShiftDeg } from './light-follow';
import { DIRECTION_CONFIG } from '../media-direction-config';
import { LIGHT_KEY_CONFIG } from '../media-light-key-config';
import type { CameraPose, Environment, LightingPreset, MediaBackground, Vec3 } from './schema';

export type Lighting = Environment['lighting'];
/** 새 장면 · 초기화의 값 (템플릿 · 새 장면과 같다) */
export const DEFAULT_LIGHTING: Lighting = { preset: 'studio-3-point', intensity: 1, azimuthDeg: 35 };
/** 편집 범위: 밝기는 스키마(0..3) 안에서 사람이 쓸 만한 만큼, 방향은 한 바퀴 */
export const LIGHTING_LIMITS = { intensity: { min: 0.2, max: 2 }, azimuthDeg: { min: -180, max: 180 } } as const;
/** 이미지 모드의 편집 범위: 밝기는 스키마(0..3) 전체 (0%~300%) — 정지 사진이라 어둡게 · 아주 밝게도 고른다. 방향은 같다 */
export const IMAGE_LIGHTING_LIMITS = { intensity: { min: 0, max: 3 }, azimuthDeg: LIGHTING_LIMITS.azimuthDeg } as const;

/** 방향광 하나: direction은 모델 쪽에서 빛 쪽으로 (월드, 단위 벡터) */
export type DirectionalLightSpec = { color: string; intensity: number; direction: Vec3 };
/** 뷰어가 그리는 빛 전부: 하늘 · 땅 반구광 + 주변 반사(environment) 세기 + 방향광 */
export type LightRig = { hemisphere: { sky: string; ground: string; intensity: number }; environment: number; lights: DirectionalLightSpec[];
  /** 바닥(그림자만 받는 면)의 그림자: 불투명도 · 색. 없으면 뷰어의 기본 (0.22) — 어두운 배경에서는 짙게 (floorShadowOf) */
  floor?: { opacity: number; color: string } };

/** 어두운 배경 (글자색 · 그림자 세기가 이것으로 갈린다) */
export const DARK_BACKGROUNDS: readonly MediaBackground[] = ['studio_dark', 'brick_red'];
export const isDarkBackground = (bg: MediaBackground) => DARK_BACKGROUNDS.includes(bg);
/** 배경에 맞춘 바닥 그림자 (밝은 배경은 예전 그대로) */
export const floorShadowOf = (bg: MediaBackground): NonNullable<LightRig['floor']> => ({ ...DIRECTION_CONFIG.floor.surface[isDarkBackground(bg) ? 'dark' : 'light'] });

/** 프리셋 하나: 방향광은 카메라 기준 (az = 키 라이트 방향에 더하는 각, el = 올려 보는 각) */
type Spec = { hemisphere: LightRig['hemisphere']; environment: number; lights: { az: number; el: number; intensity: number; color: string }[] };
const RIGS: Record<LightingPreset, Spec> = {
  // 키 · 필 · 림 — 제품 사진의 기본
  'studio-3-point': {
    hemisphere: { sky: '#ffffff', ground: '#3c3c46', intensity: 0.35 }, environment: 0.45,
    lights: [{ az: 0, el: 35, intensity: 1.9, color: '#fff4e8' }, { az: -95, el: 15, intensity: 0.55, color: '#e8f0ff' }, { az: 150, el: 40, intensity: 1.1, color: '#ffffff' }],
  },
  // 넓고 부드럽게 — 그림자가 옅다
  soft: {
    hemisphere: { sky: '#ffffff', ground: '#8a8a94', intensity: 0.8 }, environment: 0.9,
    lights: [{ az: 0, el: 50, intensity: 0.85, color: '#ffffff' }, { az: -90, el: 20, intensity: 0.55, color: '#ffffff' }],
  },
  // 위에서 — 윗면이 밝고 옆이 눌린다
  top: {
    hemisphere: { sky: '#ffffff', ground: '#2a2a30', intensity: 0.3 }, environment: 0.4,
    lights: [{ az: 0, el: 80, intensity: 2.1, color: '#ffffff' }, { az: 180, el: 30, intensity: 0.5, color: '#ffffff' }],
  },
  // 옆에서 세게, 뒤에서 차갑게 — 어두운 배경용
  dramatic: {
    hemisphere: { sky: '#ffffff', ground: '#101014', intensity: 0.08 }, environment: 0.15,
    lights: [{ az: 50, el: 20, intensity: 2.6, color: '#ffe2c4' }, { az: 170, el: 30, intensity: 1.6, color: '#bcd4ff' }],
  },
  // 고르게 — 설명서처럼 색이 그대로 보인다
  flat: {
    hemisphere: { sky: '#ffffff', ground: '#c8c8c8', intensity: 1 }, environment: 1,
    lights: [{ az: 0, el: 10, intensity: 0.45, color: '#ffffff' }],
  },
};

const UP: Vec3 = [0, 1, 0];
const rad = (d: number) => (d * Math.PI) / 180;
const round = (v: Vec3): Vec3 => v.map((x) => Math.round(x * 1e6) / 1e6) as Vec3;

/** 그림자를 던지는 첫 방향광 (뷰어의 castShadow = 0번 빛): 카메라 기준 방향 · 올려 보는 각 — 구도가 그림자 쪽 여백을 남기는 데 쓴다 */
export function keyLight(lighting: Lighting): { azDeg: number; elDeg: number } {
  const spec = RIGS[lighting.preset] ?? RIGS[DEFAULT_LIGHTING.preset]; const key = spec.lights[0]!;
  const az = Number.isFinite(lighting.azimuthDeg) ? lighting.azimuthDeg : DEFAULT_LIGHTING.azimuthDeg;
  return { azDeg: az + key.az, elDeg: key.el };
}

/** 카메라 앞 방향을 수평으로 (위에서 똑바로 내려다보면 -z) */
function horizontalForward(pose: CameraPose | null): Vec3 {
  if (!pose) return [0, 0, -1];
  const f = sub(pose.target, pose.position);
  const h: Vec3 = [f[0], 0, f[2]];
  return length(h) < 1e-6 ? [0, 0, -1] : normalize(h);
}

/** 카메라 기준 (az, el) → 월드 방향 (모델 → 빛). az 0 = 카메라 쪽, + = 카메라 오른쪽 */
export function lightDirection(pose: CameraPose | null, azDeg: number, elDeg: number): Vec3 {
  const fwd = horizontalForward(pose);
  const back = scale(fwd, -1); // 모델에서 카메라 쪽
  const right = normalize(cross(fwd, UP));
  const a = rad(azDeg), e = rad(elDeg);
  const flat = add(scale(back, Math.cos(a)), scale(right, Math.sin(a)));
  return round(normalize(add(scale(flat, Math.cos(e)), scale(UP, Math.sin(e)))));
}

/**
 * 장면 조명 + 그 프레임의 카메라 → 빛 목록. 값이 범위를 벗어나도 그릴 수 있게 붙잡는다. heroDeg = 영웅 각도 (viewDir 방위) — 주면 빛이 카메라를 따라 도는 것을 줄여 월드에 가깝게 고정한다
 * (카메라가 영웅 각도에서 벗어난 만큼 빛을 되돌린다 — light-follow lightShiftDeg). 없으면 예전처럼 카메라 기준. background = 배경 — 주면 바닥 그림자(floor)도 배경에 맞춘다
 */
export function lightRig(lighting: Lighting & { warmth?: number }, pose: CameraPose | null, o: { heroDeg?: number | null; background?: MediaBackground } = {}): LightRig {
  const spec = RIGS[lighting.preset] ?? RIGS[DEFAULT_LIGHTING.preset];
  const k = Number.isFinite(lighting.intensity) ? Math.max(0, Math.min(3, lighting.intensity)) : 1;
  const az = Number.isFinite(lighting.azimuthDeg) ? lighting.azimuthDeg : DEFAULT_LIGHTING.azimuthDeg;
  const shift = pose ? lightShiftDeg(cameraAzimuth(pose.position, pose.target), o.heroDeg) : 0;
  const w = Number.isFinite(lighting.warmth) ? Math.max(-1, Math.min(1, lighting.warmth!)) : 0; // 조명 키프레임의 따뜻함 (없거나 0이면 색은 예전 그대로)
  return {
    hemisphere: { ...spec.hemisphere, ...(w ? { sky: tint(spec.hemisphere.sky, w) } : {}), intensity: spec.hemisphere.intensity * k },
    environment: spec.environment * k,
    lights: spec.lights.map((l) => ({ color: w ? tint(l.color, w) : l.color, intensity: l.intensity * k, direction: lightDirection(pose, az + shift + l.az, l.el) })),
    ...(o.background ? { floor: floorShadowOf(o.background) } : {}),
  };
}

/** 색에 따뜻함(-1 차가움 .. 1 따뜻함)을 곱한다: 따뜻하면 주황 쪽, 차가우면 파랑 쪽 색을 |w|만큼 섞어 곱한다 (밝기는 조금 줄 수 있다). 순수 */
export function tint(hex: string, warmth: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex); if (!m) return hex;
  const to = (warmth > 0 ? LIGHT_KEY_CONFIG.warmth.warm : LIGHT_KEY_CONFIG.warmth.cool).slice(1); const a = Math.abs(warmth);
  const ch = (i: number) => { const base = parseInt(m[1]!.slice(i, i + 2), 16), t = parseInt(to.slice(i, i + 2), 16); return Math.round(base * (1 + (t / 255 - 1) * a)).toString(16).padStart(2, '0'); };
  return `#${ch(0)}${ch(2)}${ch(4)}`;
}

/** 방향 숫자를 -180..180으로 (한 바퀴 넘게 적어도 같은 방향) */
export function wrapAzimuth(deg: number): number {
  const d = ((((deg + 180) % 360) + 360) % 360) - 180;
  return d === -180 ? 180 : d;
}

/** 기본값 그대로인지 (초기화 단추를 끈다) */
export const isDefaultLighting = (l: Lighting) => l.preset === DEFAULT_LIGHTING.preset && l.intensity === DEFAULT_LIGHTING.intensity && l.azimuthDeg === DEFAULT_LIGHTING.azimuthDeg;
