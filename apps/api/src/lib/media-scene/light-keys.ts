// 조명 키프레임 (템플릿 개편 S5): 장면 안에서 빛이 시간에 따라 변한다 — Hero Reveal의 "어두운 데서 켜지는" 빛, Light Sweep(방위가 흐르며 돈다), Light Loop.
// 키는 Scene.lightKeys (선택 필드 — 없으면 장면의 정적 environment.lighting 그대로, 예전과 비트까지 같다). frame은 장면 안 상대 프레임.
// 키 값은 절대값이다: 밝기(0..3) · 방위(도, 카메라 기준 — lighting.ts와 같은 뜻, 안 접는다: 0 → 360이면 한 바퀴) · 따뜻함(-1..1). 프리셋(빛의 배치)은 장면 것을 쓴다.
// 구간 곡선(easing)은 카메라 키프레임처럼 그 구간의 앞 키가 정하고, 처음 키 앞 · 마지막 키 뒤는 붙잡는다. 순수 — evaluate()가 프레임마다 부르고, 미리보기 · 내보내기가 같은 값을 쓴다
import { LIGHT_KEY_CONFIG as C } from '../media-light-key-config';
import { ease } from './camera';
import { DEFAULT_LIGHTING, type Lighting } from './lighting';
import type { Easing, LightKey, Scene } from './schema';

/** 그 프레임의 빛: 장면의 lighting + 따뜻함 (키가 따뜻함을 안 정하면 없다) */
export type LightingNow = Lighting & { warmth?: number };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 프레임 하나의 빛. 키가 없으면 장면의 lighting 그 객체 그대로 (예전과 같다) */
export function lightingAt(scene: Pick<Scene, 'environment' | 'lightKeys'>, frame: number): LightingNow {
  const base = scene.environment.lighting; const ks = scene.lightKeys;
  if (!ks || ks.length === 0) return base;
  const at = (k: LightKey): LightingNow => ({ preset: base.preset, intensity: k.intensity, azimuthDeg: k.azimuthDeg, ...(k.warmth !== undefined ? { warmth: k.warmth } : {}) });
  const first = ks[0]!, last = ks[ks.length - 1]!;
  if (!(frame > first.frame)) return at(first);
  if (frame >= last.frame) return at(last);
  for (let i = 0; i < ks.length - 1; i++) {
    const a = ks[i]!, b = ks[i + 1]!;
    if (frame >= a.frame && frame < b.frame) {
      const t = ease(a.easing ?? C.defaultEasing, (frame - a.frame) / (b.frame - a.frame));
      const w = a.warmth !== undefined || b.warmth !== undefined ? { warmth: lerp(a.warmth ?? 0, b.warmth ?? 0, t) } : {};
      return { preset: base.preset, intensity: lerp(a.intensity, b.intensity, t), azimuthDeg: lerp(a.azimuthDeg, b.azimuthDeg, t), ...w };
    }
  }
  return at(last);
}

/** 빛이 시간에 따라 바뀌는 장면인가 (키가 두 개 이상이고 값이 다른 것이 있다) */
export function lightMoves(scene: Pick<Scene, 'lightKeys'>): boolean {
  const ks = scene.lightKeys; if (!ks || ks.length < 2) return false;
  const f = ks[0]!; return ks.some((k) => k.intensity !== f.intensity || k.azimuthDeg !== f.azimuthDeg || (k.warmth ?? 0) !== (f.warmth ?? 0));
}

const round = (v: number) => Math.round(v * 1e4) / 1e4;
const lastOf = (durationFrames: number) => Math.max(0, Math.floor(durationFrames) - 1);

/**
 * Light Sweep: 방위가 fromDeg에서 toDeg로 흐르며 돈다 (키 둘 — 장면 처음과 끝). 밝기 · 따뜻함은 그대로. 한 바퀴(0 → 360)도 된다.
 * 장면이 1프레임이면 키 하나 (끝 값)
 */
export function lightSweep(durationFrames: number, o: { fromDeg?: number; toDeg?: number; intensity?: number; warmth?: number; easing?: Easing } = {}): LightKey[] {
  const end = lastOf(durationFrames); const intensity = o.intensity ?? DEFAULT_LIGHTING.intensity;
  const key = (frame: number, azimuthDeg: number): LightKey => ({ frame, intensity, azimuthDeg, ...(o.warmth !== undefined ? { warmth: o.warmth } : {}), easing: o.easing ?? C.defaultEasing });
  const to = key(end, o.toDeg ?? C.sweep.toDeg);
  return end === 0 ? [to] : [key(0, o.fromDeg ?? C.sweep.fromDeg), to];
}

/**
 * Hero Reveal의 빛: 어둡게 시작해 startFrame부터 켜진다 (키 둘 — 어두운 쪽 · 켜진 쪽). 켜지는 데 쓰는 프레임은 revealFrames (기본 장면 길이의 share).
 * 방위는 azimuthDeg 그대로 (안 정하면 기본). 따뜻함은 차갑게 시작해 중립(0)으로 — fromWarmth · toWarmth로 바꾼다. 켜진 뒤는 끝까지 그대로
 */
export function lightReveal(durationFrames: number, o: { startFrame?: number; revealFrames?: number; fromIntensity?: number; toIntensity?: number; azimuthDeg?: number; fromWarmth?: number; toWarmth?: number; easing?: Easing } = {}): LightKey[] {
  const end = lastOf(durationFrames);
  const start = Math.max(0, Math.min(end, Math.round(o.startFrame ?? 0)));
  const span = Math.max(1, Math.round(o.revealFrames ?? (end + 1) * C.reveal.share));
  const lit = Math.min(end, start + span);
  const az = o.azimuthDeg ?? DEFAULT_LIGHTING.azimuthDeg;
  const to: LightKey = { frame: lit, intensity: round(o.toIntensity ?? DEFAULT_LIGHTING.intensity), azimuthDeg: az, warmth: o.toWarmth ?? 0, easing: o.easing ?? C.defaultEasing };
  if (lit <= start) return [to];
  return [{ frame: start, intensity: round(o.fromIntensity ?? C.reveal.fromIntensity), azimuthDeg: az, warmth: o.fromWarmth ?? C.reveal.fromWarmth, easing: o.easing ?? C.defaultEasing }, to];
}
