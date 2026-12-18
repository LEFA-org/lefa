// 렌즈 효과 (템플릿 개편 S11): 피사계 심도(DOF — 근접 촬영 얕은 심도 · Rack Focus)와 속도 블러. 장면의 선택 필드 하나(Scene.lens) + 프레임 하나의 값을 내는 순수 함수들.
// 미리보기 · 내보내기 · 썸네일이 같은 evaluate()가 낸 CameraState.lens를 같은 뷰어 그리기(packages/viewer lens.ts)에 넘긴다 — 둘이 다른 값을 쓸 길이 없다 (CLAUDE.md "미리보기와 내보내기는 같은 순수 함수").
// 숫자는 모두 ../media-lens-config (TBD). 시간 · Math.random을 쓰지 않는다 — 같은 (장면, 프레임)은 늘 같은 값. 서버 전용 import 금지
import { LENS_CONFIG as C } from '../media-lens-config';
import { add, cross, dot, ease, lerpVec, normalize, sub } from './camera';
import type { Bounds, CameraPose, Easing, FocusKey, Scene, SceneLens, Vec3 } from './schema';

/** 한 프레임에 뷰어가 그릴 렌즈 값 (CameraState.lens). 둘 다 없으면 이 객체 자체가 없다 */
export type LensFrame = {
  /** 피사계 심도: focusDistance = 카메라에서 초점면까지의 깊이 (mm, 보는 방향 기준) · aperture 0..1 */
  dof?: { focusDistance: number; aperture: number };
  /** 속도 블러: strength 0..1 (속도가 문턱을 넘은 만큼) · prev = 바로 앞 프레임의 카메라 (화소마다 움직임을 이것으로 구한다) */
  motionBlur?: { strength: number; prev: CameraPose };
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const finite = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** 이 프레임의 초점 점 (세계 좌표 mm). 키가 없으면 카메라가 바라보는 점. 처음 키 앞 · 마지막 키 뒤는 붙잡고, 구간은 앞 키의 easing으로 잇는다 ('target' 키는 이 프레임의 target) */
export function focusPointAt(keys: readonly FocusKey[] | undefined, pose: Pick<CameraPose, 'target'>, frame: number): Vec3 {
  const at = (k: FocusKey): Vec3 => (k.at === 'target' ? pose.target : k.at);
  if (!keys || keys.length === 0) return pose.target;
  const first = keys[0]!, last = keys[keys.length - 1]!;
  if (!(frame > first.frame)) return at(first);
  if (frame >= last.frame) return at(last);
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i]!, b = keys[i + 1]!;
    if (frame >= a.frame && frame < b.frame) return lerpVec(at(a), at(b), ease(a.easing ?? C.defaultEasing, (frame - a.frame) / (b.frame - a.frame)));
  }
  return at(last);
}

/** 카메라에서 점까지의 깊이 (보는 방향 기준, mm). 카메라 뒤 · 너무 가까우면 1mm로 (0으로 나누지 않게) */
export function depthOf(pose: Pick<CameraPose, 'position' | 'target'>, point: Vec3): number {
  return Math.max(1, dot(sub(point, pose.position), normalize(sub(pose.target, pose.position))));
}

/** 이 프레임의 피사계 심도. 조리개가 0이거나 없으면 null (효과 없음) */
export function dofAt(lens: SceneLens | undefined, pose: CameraPose, frame: number): LensFrame['dof'] | null {
  const d = lens?.dof; const aperture = clamp01(finite(d?.aperture));
  if (!d || aperture <= 0) return null;
  return { focusDistance: depthOf(pose, focusPointAt(d.focus, pose, frame)), aperture };
}

/**
 * 카메라 속도: 두 자세 사이에 모델 상자 여덟 꼭짓점이 화면에서 움직인 가장 큰 거리 (화면 높이 = 1 단위, 한 프레임 동안). 카메라 뒤 · 앞면 밖인 꼭짓점은 건너뛴다.
 * 순수하고 대칭이다 (두 자세를 바꿔도 같다). 같은 자세면 0
 */
export function cameraSpeed(prev: CameraPose, cur: CameraPose, bounds: Bounds): number {
  const corners: Vec3[] = [];
  for (const x of [bounds.min[0], bounds.max[0]]) for (const y of [bounds.min[1], bounds.max[1]]) for (const z of [bounds.min[2], bounds.max[2]]) corners.push([x, y, z]);
  const screen = (pose: CameraPose, p: Vec3): [number, number] | null => {
    const f = normalize(sub(pose.target, pose.position)); let r = cross(f, [0, 1, 0]); r = normalize(Math.hypot(...r) < 1e-6 ? [1, 0, 0] : r); const u = cross(r, f);
    const v = sub(p, pose.position); const z = dot(v, f); if (z <= 1e-6) return null;
    const tv = Math.tan((pose.fov * Math.PI) / 360); const x = dot(v, r) / z / tv, y = dot(v, u) / z / tv; // 세로 시야 반 = 1
    return [x, y];
  };
  let best = 0;
  for (const p of corners) {
    const a = screen(prev, p), b = screen(cur, p);
    if (!a || !b) continue;
    best = Math.max(best, Math.hypot(b[0] - a[0], b[1] - a[1]) / 2); // 세로 반 = 1 → 화면 높이 단위는 반으로
  }
  return best;
}

/**
 * 속도 블러 세기 0..1: 카메라 속도(화면 높이 / 초 = 프레임당 이동 × fps)가 speedThreshold 아래면 0, speedFull 위면 amount, 그 사이는 부드럽게.
 * 느린 장면은 정확히 0이라 뷰어가 그 프레임은 렌즈 패스를 돌리지 않는다
 */
export function motionBlurStrength(perFrame: number, fps: number, amount: number): number {
  const a = clamp01(finite(amount)); if (a <= 0) return 0;
  const M = C.motionBlur;
  return a * smooth(M.speedThreshold, M.speedFull, finite(perFrame) * Math.max(1, fps));
}

/** 이 프레임의 속도 블러 (장면 안 프레임 f의 자세와 바로 앞 프레임의 자세). 문턱 아래면 null */
export function motionBlurAt(lens: SceneLens | undefined, prev: CameraPose | null, cur: CameraPose, bounds: Bounds, fps: number): LensFrame['motionBlur'] | null {
  const amount = clamp01(finite(lens?.motionBlur));
  if (amount <= 0 || !prev) return null;
  const s = motionBlurStrength(cameraSpeed(prev, cur, bounds), fps, amount);
  return s > 0 ? { strength: s, prev } : null;
}

/** 렌즈가 켜 둔 것이 하나도 없는가 (저장 · 보이기 · 건너뛰기 판단) */
export const isNeutralLens = (l: SceneLens | undefined | null): boolean => !l || (clamp01(finite(l.dof?.aperture)) <= 0 && clamp01(finite(l.motionBlur)) <= 0);
/** 이 장면에 렌즈가 켜져 있는가 (3D 장면이고 효과가 하나라도 있다) */
export const hasLens = (s: Pick<Scene, 'kind' | 'lens'>): boolean => s.kind === 'model' && !isNeutralLens(s.lens);

/** 렌즈를 넣거나(값) 지운다(null). 지울 때 필드 자체를 뺀다. 바꿀 것이 없으면 같은 객체 */
export function withLens<S extends { lens?: SceneLens }>(s: S, lens: SceneLens | null): S {
  if (lens === null) { if (s.lens === undefined) return s; const { lens: _drop, ...rest } = s; void _drop; return rest as S; }
  return { ...s, lens };
}

// ── 프리셋 헬퍼 (템플릿이 쓴다 — Cinematic Macro 컷 · Rack Focus). 결과는 Scene.lens 그대로 ──

/**
 * 근접 촬영의 얕은 심도: 한 점(세계 좌표 mm)에 초점을 두고 나머지는 흐리게. 점을 안 주면 카메라가 바라보는 점 ('target' — 근접 컷은 대개 그 부품을 본다).
 * aperture 0..1 (기본 LENS_CONFIG.dof.defaultAperture). 속도 블러는 건드리지 않는다 (withMotionBlur로 더한다)
 */
export function dofClose(focus: Vec3 | 'target' = 'target', o: { aperture?: number } = {}): SceneLens {
  return { dof: { aperture: clamp01(o.aperture ?? C.dof.defaultAperture), focus: [{ frame: 0, at: focus }] } };
}

/**
 * Rack Focus: 앞(전경) 점에서 뒤(후경) 점으로 초점이 옮겨 간다. 장면 안 startFrame ~ endFrame 동안 옮기고(기본 장면 전체 = 0 ~ durationFrames−1), 앞뒤는 붙잡는다.
 * 키는 늘 엄격히 늘어난다 (끝이 시작과 같거나 앞이면 시작 + 1)
 */
export function rackFocus(from: Vec3 | 'target', to: Vec3 | 'target', durationFrames: number, o: { aperture?: number; startFrame?: number; endFrame?: number; easing?: Easing } = {}): SceneLens {
  const last = Math.max(0, Math.floor(durationFrames) - 1);
  const start = Math.max(0, Math.min(last, Math.round(o.startFrame ?? 0)));
  const end = Math.max(Math.min(last, start + 1), Math.min(last, Math.round(o.endFrame ?? last)));
  const aperture = clamp01(o.aperture ?? C.dof.defaultAperture);
  if (end <= start) return { dof: { aperture, focus: [{ frame: start, at: to }] } }; // 장면이 1프레임
  return { dof: { aperture, focus: [{ frame: start, at: from, easing: o.easing ?? C.defaultEasing }, { frame: end, at: to }] } };
}

/** 렌즈에 속도 블러를 더한다 (amount 0..1, 기본 LENS_CONFIG.motionBlur.defaultAmount) — Whip Pan · 빠른 컷 · Speed Ramp 장면용 */
export function withMotionBlur(lens: SceneLens | undefined, amount: number = C.motionBlur.defaultAmount): SceneLens {
  return { ...(lens ?? {}), motionBlur: clamp01(amount) };
}

/** 초점 점이 되기 좋은 모델의 앞 · 뒤: 카메라 쪽에서 가장 가까운 상자 가운데(앞면)와 가장 먼 상자 가운데(뒷면) — Rack Focus 예시용. 방향은 카메라 → target */
export function frontBackPoints(pose: Pick<CameraPose, 'position' | 'target'>, bounds: Bounds): { front: Vec3; back: Vec3 } {
  const c: Vec3 = [(bounds.min[0] + bounds.max[0]) / 2, (bounds.min[1] + bounds.max[1]) / 2, (bounds.min[2] + bounds.max[2]) / 2];
  const dir = normalize(sub(pose.target, pose.position));
  const half = Math.hypot(bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1], bounds.max[2] - bounds.min[2]) / 4;
  return { front: sub(c, [dir[0] * half, dir[1] * half, dir[2] * half]), back: add(c, [dir[0] * half, dir[1] * half, dir[2] * half]) };
}
