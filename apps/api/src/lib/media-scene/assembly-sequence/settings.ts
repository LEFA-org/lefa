// 공통 설정(SequenceSettings)을 걸러 · 트랙에 걸어 주는 순수 도우미. 모듈(Sequential · Exploded …)이 같이 쓴다 — 설정의 뜻이 한 곳에 있다.
import { ASEQ_RANGES as R, ASEQ_SNAP_CURVES as SNAP } from '../../media-assembly-sequence-config';
import { CAS_SPOTLIGHT_LEVELS } from '../../media-cinematic-assembly-config';
import { ANIMATION_DIRECTIONS, MOTION_CURVES, type AnimationTrack, type MotionCurve } from '../schema';
import { sanitizeGroups } from './groups';
import type { SequenceSettings, SequenceSpec } from './types';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** snap 0..1 → 감속 곡선 (오버슈트 없이: 부드러운 감속 → 긴 감속 → 짧고 날카로운 감속) */
export function snapCurve(snap: number): MotionCurve { return snap < SNAP.easeOutBelow ? 'ease-out' : snap < SNAP.quintBelow ? 'quint-out' : 'expo-out'; }

/**
 * 설정을 spec에 맞게 거른다: 이 모듈이 읽지 않는 설정 · 모르는 값 · 숫자가 아닌 값은 버리고 숫자는 범위로 자른다 (신뢰할 수 없는 입력 — 저장된 값 · 화면 입력 — 에도 안전).
 * 반환은 새 객체 (입력을 바꾸지 않는다). 비어 있으면 {} — 모듈의 기본 동작 그대로
 */
export function sanitizeSettings(raw: unknown, spec: SequenceSpec): SequenceSettings {
  const out: SequenceSettings = {}; if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>; const ok = (k: keyof SequenceSettings) => spec.supports.includes(k);
  for (const k of ['speed', 'stagger', 'distance', 'rotation', 'concurrency', 'snap', 'angle', 'elevation', 'layers'] as const) {
    const range = spec.ranges[k]; const v = r[k];
    if (ok(k) && range && finite(v)) out[k] = k === 'concurrency' || k === 'layers' ? Math.round(clamp(v, range.min, range.max)) : clamp(v, range.min, range.max);
  }
  if (ok('start') && spec.startChoices.includes(r.start as never)) out.start = r.start as NonNullable<SequenceSettings['start']>;
  if (ok('direction') && spec.directionChoices.includes(r.direction as never) && (ANIMATION_DIRECTIONS as readonly unknown[]).includes(r.direction)) out.direction = r.direction as NonNullable<SequenceSettings['direction']>;
  if (ok('ease') && (MOTION_CURVES as readonly unknown[]).includes(r.ease) && r.ease !== 'back-out') out.ease = r.ease as MotionCurve;
  if (ok('spotlight') && (r.spotlight === 'off' || (CAS_SPOTLIGHT_LEVELS as readonly unknown[]).includes(r.spotlight))) out.spotlight = r.spotlight as NonNullable<SequenceSettings['spotlight']>;
  if (ok('reverse') && r.reverse === true) out.reverse = true;
  if (ok('targets') && Array.isArray(r.targets) && r.targets.every((t) => typeof t === 'string' && t.length > 0 && t.length <= 200)) out.targets = (r.targets as string[]).slice(0, 5000);
  if (ok('sweep') && r.sweep === true) out.sweep = true;
  if (ok('axis') && spec.axisChoices?.includes(r.axis as never)) out.axis = r.axis as NonNullable<SequenceSettings['axis']>;
  if (ok('origin') && spec.originChoices?.includes(r.origin as never)) out.origin = r.origin as NonNullable<SequenceSettings['origin']>;
  if (ok('groups')) { const groups = sanitizeGroups(r.groups); if (groups) out.groups = groups; }
  return out;
}

/** 트랙에 걸 곡선: ease가 이기고, 없으면 snap이 고른다, 둘 다 없으면 undefined (모듈의 기본) */
export const curveOf = (s: SequenceSettings): MotionCurve | undefined => s.ease ?? (s.snap !== undefined ? snapCurve(s.snap) : undefined);

/** 트랙 하나에 공통 설정 중 트랙 필드로 바로 옮겨지는 것(회전 · 동시 부품 수 · 곡선)을 건다. 없는 설정은 건드리지 않는다 */
export function withTrackSettings(t: AnimationTrack, s: SequenceSettings): AnimationTrack {
  const curve = curveOf(s);
  return { ...t, ...(s.rotation !== undefined ? { spinDeg: s.rotation } : {}), ...(s.concurrency !== undefined ? { maxMovingParts: s.concurrency } : {}), ...(curve ? { curve } : {}) };
}
export { R as SEQUENCE_RANGES };
