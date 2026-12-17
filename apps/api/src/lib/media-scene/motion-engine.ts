// 모션 엔진 (템플릿 개편 S7): 조립 · 분해 트랙의 선택 필드(curve · path · speedVar · stepHz · maxMovingParts)가 쓰는 순수 계산.
// evaluate.ts가 가져다 쓴다 (이 파일은 evaluate를 가져오지 않는다 — 순환 없음). 필드가 없는 트랙은 여기를 거치지 않아 예전 결과와 비트 단위로 같다.
import { ease, add, cross, normalize, scale } from './camera';
import { MOTION_CONFIG, type MotionCurve } from '../media-motion-config';
import type { FeelSlug } from '../media-template-v3-config';
import type { AnimationTrack, Vec3 } from './schema';

// ── 곡선 ──
/** 0..1 → 0..1 (0과 1에서 정확히 0 · 1). 옛 네 곡선은 camera.ts ease와 같은 식 그대로라 결과가 같다 */
export function easeCurve(c: MotionCurve, t: number): number {
  const x = Math.max(0, Math.min(1, t));
  switch (c) {
    case 'linear': case 'ease-in': case 'ease-out': case 'ease-in-out': return ease(c, x);
    case 'back-out': { if (x >= 1) return 1; if (x <= 0) return 0; const c1 = MOTION_CONFIG.curve.backOvershoot, y = x - 1; return 1 + (c1 + 1) * y * y * y + c1 * y * y; }
    case 'expo-out': return x >= 1 ? 1 : x <= 0 ? 0 : 1 - 2 ** (-10 * x);
    case 'quint-out': return 1 - (1 - x) ** 5;
  }
}
/** 트랙의 이징: curve가 있으면 그것, 없으면 옛 easing (식이 같아 curve가 옛 이름이어도 같은 값) */
export const trackEase = (a: Pick<AnimationTrack, 'curve' | 'easing'>, x: number): number => (a.curve ? easeCurve(a.curve, x) : ease(a.easing, x));
/** 오버슈트(left < 0)가 지나쳐 가는 길이를 한도(mm)까지만 — curve가 있는 트랙만. dist = 이동 거리(mm) */
export const overshootFloor = (a: Pick<AnimationTrack, 'curve'>, left: number, dist: number): number =>
  a.curve && left < 0 && dist > 0 ? Math.max(left, -MOTION_CONFIG.curve.overshootMaxMm / dist) : left;

// ── 곡선 경로 ──
const UP: Vec3 = [0, 1, 0];
/**
 * 호가 부푸는 쪽: 옆으로 오는 부품은 (방향 × 위) 수평, 위 · 아래에서 오는 부품은 모델 가운데에서 그 부품으로 가는 수평 방향의 접선(같은 쪽으로 돈다).
 * 못 정하면 x축. 크기 1
 */
export function arcSide(dir: Vec3, radial: Vec3 | null): Vec3 {
  const side = cross(dir, UP);
  if (Math.hypot(side[0], side[1], side[2]) > 1e-6) return normalize(side);
  const tan = radial ? cross(UP, [radial[0], 0, radial[2]]) : null;
  return tan && Math.hypot(tan[0], tan[1], tan[2]) > 1e-6 ? normalize(tan) : [1, 0, 0];
}
/**
 * 곡선 경로의 offset: 직선(dir × dist × left)에 2차 곡선의 부푼 만큼 (옆 × bulge × dist × 2 × left × (1 − left))을 더한다 —
 * 출발(left = 1)과 도착(left = 0)에서는 정확히 직선과 같고 가운데에서 가장 부푼다. 분해는 left 자리에 나간 정도(amount)를 쓴다 (나갔다 돌아오는 호)
 */
export function arcOffset(base: Vec3, side: Vec3, bulge: number, dist: number, left: number): Vec3 {
  return add(base, scale(side, bulge * dist * 2 * left * (1 - left)));
}

// ── 스톱모션 ──
/** stepHz가 있으면 프레임을 "움직임이 바뀌는 프레임"으로 내림 — 끝 프레임(트랙 마지막)은 그대로라 제자리에 놓인다. 없으면 입력 그대로 */
export function steppedFrame(a: Pick<AnimationTrack, 'startFrame' | 'durationFrames' | 'stepHz'>, localFrame: number, fps: number): number {
  if (!a.stepHz) return localFrame;
  const rel = localFrame - a.startFrame;
  if (rel <= 0 || rel >= a.durationFrames - 1) return localFrame;
  const hold = Math.max(1, Math.round(fps / a.stepHz));
  return a.startFrame + Math.floor(rel / hold) * hold;
}

// ── 부품별 비행 시간 (speedVar) · 동시에 나는 수 (maxMovingParts) ──
export type SlotInput = { key: string; weight: number; count: number };
export type Timing = { start: number; fall: number };

/** 크기 순위 0..1 (같은 크기는 평균 순위, 하나뿐이면 0.5) */
export function sizeRanks(weights: readonly number[]): number[] {
  const n = weights.length; if (n <= 1) return weights.map(() => 0.5);
  const order = weights.map((_, i) => i).sort((x, y) => weights[x]! - weights[y]! || x - y);
  const out = new Array<number>(n).fill(0);
  for (let i = 0; i < n;) {
    let j = i; while (j + 1 < n && weights[order[j + 1]!] === weights[order[i]!]) j++;
    const r = (i + j) / 2 / (n - 1); for (let k = i; k <= j; k++) out[order[k]!] = r;
    i = j + 1;
  }
  return out;
}
/** 비행 시간 배수: 크기 순위 z에서 작으면 짧게 (1 − fastCut × v), 크면 길게 (1 + slowGain × v), 같은 크기끼리는 jitter(0..1)로 흔든다 */
export function flightFactor(v: number, z: number, jitter: number): number {
  const S = MOTION_CONFIG.speedVar;
  return (1 - v * S.fastCut) + z * (v * S.slowGain + v * S.fastCut) + (jitter - 0.5) * S.jitter * v;
}

/** 동시에 나는 부품 수의 최댓값 (가중 — 슬롯 하나가 count개) */
export function peakInFlight(t: readonly Timing[], w: readonly number[]): number {
  const ev: [number, number][] = [];
  t.forEach((x, i) => { ev.push([x.start, w[i]!], [x.start + x.fall, -w[i]!]); });
  // 같은 시각이면 끝나는 것(−)을 먼저: [start, start + fall) 반열린 구간
  ev.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  let cur = 0, peak = 0;
  for (const [, d] of ev) { cur += d; if (cur > peak) peak = cur; }
  return peak;
}
/**
 * 동시에 나는 수가 limit 안이 되도록 비행 시간을 같은 비율로 줄인다 (시작은 그대로 — 먼저 시작한 것이 먼저 붙는 순서 유지).
 * 아래 끝 minFall(트랙 비율) 밑으로는 줄이지 않는다 — 그러면 limit을 넘을 수 있다
 */
export function shrinkToCap(t: Timing[], w: readonly number[], limit: number, minFall: number): Timing[] {
  if (peakInFlight(t, w) <= limit) return t;
  const at = (k: number) => t.map((x) => ({ start: x.start, fall: Math.min(x.fall, Math.max(x.fall * k, minFall)) }));
  let lo = 0, hi = 1; // hi = 안 줄임(넘침), lo = 가장 줄임
  if (peakInFlight(at(0), w) > limit) return at(0);
  for (let i = 0; i < 16; i++) { const mid = (lo + hi) / 2; if (peakInFlight(at(mid), w) <= limit) lo = mid; else hi = mid; }
  return at(lo);
}

// ── Feel ──
export type MotionFields = Partial<Pick<AnimationTrack, 'curve' | 'path' | 'speedVar' | 'stepHz' | 'maxMovingParts'>>;
/**
 * Feel(Calm · Balanced · Bold)이 고르는 조립 트랙의 모션 값. feel이 없으면 {} — 트랙에 아무것도 더하지 않아 예전 모습 그대로.
 * 값은 media-motion-config의 feel (TBD)
 */
export function motionFeel(feel: FeelSlug | undefined): MotionFields {
  if (!feel) return {};
  const f = MOTION_CONFIG.feel[feel];
  return { curve: f.curve, ...(f.path ? { path: { kind: f.path.kind, bulge: f.path.bulge } } : {}), speedVar: f.speedVar, maxMovingParts: f.maxMovingParts };
}
/** 트랙에 Feel의 모션 값을 입힌다 (먼저 Feel이 고르는 필드를 벗긴다 — Feel을 바꿀 때 앞 Feel의 값이 남지 않게). stepHz는 Variant의 몫이라 건드리지 않는다. feel이 없으면 벗기기만 */
export function withMotionFeel<T extends AnimationTrack>(track: T, feel: FeelSlug | undefined): T {
  const { curve: _c, path: _p, speedVar: _s, maxMovingParts: _m, ...rest } = track;
  void _c; void _p; void _s; void _m;
  return { ...rest, ...motionFeel(feel) } as T;
}
