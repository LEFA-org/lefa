// 카메라 (ML-012 · ML-013 · PRD 4.2): 프리셋 경로를 모델 상자로 만들고(안전 프레이밍), 키프레임 사이를 보간한다.
// 방향은 quaternion slerp와 같은 구면 보간, 바라보는 점(target)과 거리 · FOV는 선형 — easing은 구간마다. 좌표는 모델 상자와 같은 공간, y가 위
import { CAMERA_TARGET, DEFAULT_CAMERA_OPTIONS, aspectRatio, type Bounds, type CameraPose, type CameraPreset, type CameraPresetOptions, type Easing, type Keyframe, type MediaAspect, type Quat, type Vec3 } from './schema';

// ── easing · 벡터 · quaternion ──
export function ease(e: Easing, t: number): number {
  const x = Math.max(0, Math.min(1, t));
  switch (e) {
    case 'linear': return x;
    case 'ease-in': return x * x * x;
    case 'ease-out': return 1 - (1 - x) ** 3;
    case 'ease-in-out': return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
  }
}
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export const normalize = (a: Vec3): Vec3 => { const l = length(a); return l > 1e-12 ? scale(a, 1 / l) : [0, 0, 0]; };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const lerpVec = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export const QUAT_IDENTITY: Quat = [0, 0, 0, 1];
export function quatFromAxisAngle(axis: Vec3, rad: number): Quat {
  const n = normalize(axis); const s = Math.sin(rad / 2);
  return [n[0] * s, n[1] * s, n[2] * s, Math.cos(rad / 2)];
}
export function quatMultiply(a: Quat, b: Quat): Quat {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
export function slerpQuat(a: Quat, b: Quat, t: number): Quat {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  let bb = b;
  if (d < 0) { d = -d; bb = [-b[0], -b[1], -b[2], -b[3]]; }
  if (d > 0.9995) {
    const r: Quat = [lerp(a[0], bb[0], t), lerp(a[1], bb[1], t), lerp(a[2], bb[2], t), lerp(a[3], bb[3], t)];
    const l = Math.hypot(...r); return [r[0] / l, r[1] / l, r[2] / l, r[3] / l];
  }
  const th = Math.acos(d), s = Math.sin(th), wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
  return [a[0] * wa + bb[0] * wb, a[1] * wa + bb[1] * wb, a[2] * wa + bb[2] * wb, a[3] * wa + bb[3] * wb];
}
export const isIdentityQuat = (q: Quat) => Math.abs(Math.abs(q[3]) - 1) < 1e-9;

/** 단위 벡터 두 개 사이의 구면 보간 (= 회전 quaternion의 slerp). 정반대면 수평으로 돈다 */
export function slerpDir(a: Vec3, b: Vec3, t: number): Vec3 {
  const d = Math.max(-1, Math.min(1, dot(a, b)));
  if (d > 0.9995) return normalize(lerpVec(a, b, t));
  let w: Vec3; let th: number;
  if (d < -0.9995) {
    w = normalize(cross([0, 1, 0], a)); if (length(w) < 1e-6) w = normalize(cross([1, 0, 0], a));
    th = Math.PI;
  } else { w = normalize(sub(b, scale(a, d))); th = Math.acos(d); }
  return add(scale(a, Math.cos(th * t)), scale(w, Math.sin(th * t)));
}

// ── 안전 프레이밍 ──
export function boundsSphere(b: Bounds): { center: Vec3; radius: number } {
  const center = lerpVec(b.min, b.max, 0.5);
  return { center, radius: Math.max(1e-6, length(sub(b.max, b.min)) / 2) };
}
/** 가로 · 세로 중 좁은 쪽 반 시야각 */
export function halfFov(fovDeg: number, aspect: MediaAspect): number {
  const v = (fovDeg * Math.PI) / 360;
  return Math.min(v, Math.atan(Math.tan(v) * aspectRatio(aspect)));
}
/** 경계구(반지름 radius)가 화면 안에 다 들어오는 거리 — 바라보는 점이 구의 중심일 때 */
export function safeDistance(radius: number, fovDeg: number, aspect: MediaAspect, margin = DEFAULT_CAMERA_OPTIONS.margin): number {
  return (radius * margin) / Math.sin(halfFov(fovDeg, aspect));
}
const dirFrom = (azDeg: number, elDeg: number): Vec3 => {
  const az = (azDeg * Math.PI) / 180, el = (elDeg * Math.PI) / 180;
  return [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)];
};
/** 기본 방향: 앞쪽 3/4 */
const AZ0 = 35;

/**
 * 프리셋 키프레임 (ML-012). 어느 프레임에서도 모델 상자 전체가 화면 안 — 거리는 모두 safeDistance 이상.
 * 도는 경로(orbit · top · fly-through)는 45°마다 키프레임을 두고 전체 easing을 키프레임 자리로 나눠 담는다 (구간은 linear)
 */
export function cameraPresetKeyframes(preset: CameraPreset, bounds: Bounds, aspect: MediaAspect, durationFrames: number, options: Partial<CameraPresetOptions> = {}): Keyframe[] {
  const o = { ...DEFAULT_CAMERA_OPTIONS, ...options };
  const { center: c, radius: r } = boundsSphere(bounds);
  const d = safeDistance(r, o.fov, aspect, o.margin);
  const last = Math.max(0, durationFrames - 1);
  const kf = (frame: number, pose: CameraPose, easing: Easing): Keyframe => ({ targetId: CAMERA_TARGET, property: 'pose', frame, value: pose, easing });
  const orbitPose = (az: number, el: number, dist: number, fov = o.fov): CameraPose => ({ position: add(c, scale(dirFrom(az, el), dist)), target: [...c], fov });
  const sampled = (sweepDeg: number, at: (p: number) => CameraPose): Keyframe[] => {
    const n = Math.min(Math.max(2, Math.ceil(Math.abs(sweepDeg) / 45) + 1), last + 1);
    if (n < 2) return [kf(0, at(0), 'linear')];
    const out: Keyframe[] = [];
    for (let i = 0; i < n; i++) { const u = i / (n - 1); out.push(kf(Math.round(u * last), at(ease(o.easing, u)), 'linear')); }
    return out;
  };
  const two = (a: CameraPose, b: CameraPose) => (last === 0 ? [kf(0, b, o.easing)] : [kf(0, a, o.easing), kf(last, b, o.easing)]);
  switch (preset) {
    case 'orbit': return sampled(o.turnDeg, (p) => orbitPose(AZ0 + o.turnDeg * p, o.elevationDeg, d));
    case 'top': { const sweep = o.turnDeg / 2; return sampled(sweep, (p) => orbitPose(AZ0 + sweep * p, 80, d)); }
    case 'fly-through': return sampled(140, (p) => orbitPose(AZ0 - 70 + 140 * p, lerp(5, 30, p), d * lerp(1, 1.2, p)));
    case 'dolly': return two(orbitPose(AZ0, o.elevationDeg, d * 1.5), orbitPose(AZ0, o.elevationDeg, d));
    case 'zoom': {
      // 넓게 시작해 좁아진다. 거리는 좁은 끝에서도 안전하게 — 넓은 쪽은 저절로 안전
      const wide = Math.min(100, o.fov * 1.35);
      return two(orbitPose(AZ0, o.elevationDeg, d, wide), orbitPose(AZ0, o.elevationDeg, d, o.fov));
    }
    case 'pan': {
      // 바라보는 점이 옆으로 s만큼 움직인다: 그 점을 중심으로 반지름 r + s인 구가 모델 구를 감싸니 그 구로 거리를 잡는다
      const dir = dirFrom(AZ0, o.elevationDeg); const right = normalize(cross([0, 1, 0], dir)); const s = r * 0.3;
      const dist = safeDistance(r + s, o.fov, aspect, o.margin);
      const at = (k: number): CameraPose => { const t = add(c, scale(right, s * k)); return { position: add(t, scale(dir, dist)), target: t, fov: o.fov }; };
      return two(at(-1), at(1));
    }
  }
}

/** 두 자세 사이: target · 거리 · FOV는 선형, 바라보는 방향은 구면 보간 (일정한 각속도로 돈다) */
export function interpolatePose(a: CameraPose, b: CameraPose, t: number): CameraPose {
  const oa = sub(a.position, a.target), ob = sub(b.position, b.target);
  const la = length(oa), lb = length(ob);
  const target = lerpVec(a.target, b.target, t);
  const dir = la < 1e-9 || lb < 1e-9 ? normalize(lerpVec(oa, ob, t)) : slerpDir(scale(oa, 1 / la), scale(ob, 1 / lb), t);
  return { position: add(target, scale(dir, lerp(la, lb, t))), target, fov: lerp(a.fov, b.fov, t) };
}

/** 키프레임(프레임 순)에서 그 프레임의 자세. 처음 앞 · 끝 뒤는 붙잡는다 */
export function cameraAt(keyframes: Keyframe[], frame: number): CameraPose | null {
  const ks = keyframes.filter((k) => k.property === 'pose');
  if (!ks.length) return null;
  const first = ks[0]!, lastK = ks[ks.length - 1]!;
  if (frame <= first.frame) return clonePose(first.value as CameraPose);
  if (frame >= lastK.frame) return clonePose(lastK.value as CameraPose);
  for (let i = 0; i < ks.length - 1; i++) {
    const a = ks[i]!, b = ks[i + 1]!;
    if (frame >= a.frame && frame < b.frame) return interpolatePose(a.value as CameraPose, b.value as CameraPose, ease(a.easing, (frame - a.frame) / (b.frame - a.frame)));
  }
  return clonePose(lastK.value as CameraPose);
}
const clonePose = (p: CameraPose): CameraPose => ({ position: [...p.position], target: [...p.target], fov: p.fov });

/** 화면을 자르는 앞 · 뒤 면 (mm). 모델 밖이면 모델 앞면 절반 거리, 안이면 1mm */
export function clipPlanes(pose: CameraPose, bounds: Bounds): { near: number; far: number } {
  const { center, radius } = boundsSphere(bounds);
  const dist = length(sub(center, pose.position));
  return { near: dist > radius ? Math.max(1, (dist - radius) * 0.5) : 1, far: (dist + radius) * 2 + 1 };
}

/**
 * 모델 상자의 여덟 꼭짓점이 화면 안에 있는지 (PRD 4.2 "모델 화면 밖 잘림 경고"). margin은 가장 가장자리에 가까운 꼭짓점의 남은 여백
 * (1 = 가운데, 0 = 가장자리, 음수 = 잘림). 카메라 뒤나 near 앞이면 -1
 */
export function boxInView(pose: CameraPose, bounds: Bounds, aspect: MediaAspect, near = 0): { inView: boolean; margin: number } {
  const f = normalize(sub(pose.target, pose.position));
  let r = cross(f, [0, 1, 0]); if (length(r) < 1e-6) r = [1, 0, 0]; r = normalize(r);
  const u = cross(r, f);
  const tv = Math.tan((pose.fov * Math.PI) / 360), th = tv * aspectRatio(aspect);
  let margin = Infinity;
  for (let i = 0; i < 8; i++) {
    const p: Vec3 = [i & 1 ? bounds.max[0] : bounds.min[0], i & 2 ? bounds.max[1] : bounds.min[1], i & 4 ? bounds.max[2] : bounds.min[2]];
    const v = sub(p, pose.position); const z = dot(v, f);
    if (z <= near) return { inView: false, margin: -1 };
    margin = Math.min(margin, 1 - Math.max(Math.abs(dot(v, r) / z) / th, Math.abs(dot(v, u) / z) / tv));
  }
  return { inView: margin >= -1e-9, margin };
}
