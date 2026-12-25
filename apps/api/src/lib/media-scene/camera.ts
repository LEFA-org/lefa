// 카메라 (ML-012 · ML-013 · PRD 4.2): 프리셋 경로를 모델 상자로 만들고(안전 프레이밍), 키프레임 사이를 보간한다.
// 방향은 quaternion slerp와 같은 구면 보간, 바라보는 점(target)과 거리 · FOV는 선형 — easing은 구간마다. 좌표는 모델 상자와 같은 공간, y가 위
import { DIRECTION_CONFIG, DIRECTOR_CONFIG } from '../media-direction-config';
import { MEDIA_CONFIG } from '../media-config';
import { CAMERA_TARGET, DEFAULT_CAMERA_OPTIONS, aspectRatio, type Bounds, type Box, type CameraPose, type CameraPreset, type CameraShot, type CameraPresetOptions, type Easing, type Keyframe, type MediaAspect, type Quat, type Vec3 } from './schema';
import { safeZoneRect } from './text';
import { NO_ARC, sceneArc, turntableArcAt } from './camera-arc';
import { cameraAzimuth, lightShiftDeg } from './light-follow';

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
/** 방위각 · 고도(도) → 바라보는 점에서 카메라 쪽 단위 벡터 (y 위, 방위 0 = +z) */
export const viewDir = (azDeg: number, elDeg: number): Vec3 => dirFrom(azDeg, elDeg);
const dirFrom = (azDeg: number, elDeg: number): Vec3 => {
  const az = (azDeg * Math.PI) / 180, el = (elDeg * Math.PI) / 180;
  return [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)];
};
/** 기본 방향: 앞쪽 3/4 — 정면을 고르지 않은 프로젝트의 영웅 각도(direction.ts heroAzimuth)와 같다 */
const LEGACY_AZ0 = 35;

/**
 * 프리셋 키프레임 (ML-012). 어느 프레임에서도 모델 상자 전체가 화면 안 — 거리는 모두 safeDistance 이상.
 * 시작 방위각은 framing.azimuthDeg (= heroAzimuth, 없으면 35°). options.fill이 있으면 상자 기준 맞춤(fittedKeyframes), 없으면 예전 경계구 맞춤 그대로.
 * 도는 경로(orbit · top · fly-through)는 45°마다 키프레임을 두고 전체 easing을 키프레임 자리로 나눠 담는다 (구간은 linear)
 */
export function cameraPresetKeyframes(preset: CameraPreset, bounds: Bounds, aspect: MediaAspect, durationFrames: number, options: Partial<CameraPresetOptions> = {}, framing: CameraFraming = {}): Keyframe[] {
  const o = { ...DEFAULT_CAMERA_OPTIONS, ...options };
  if (o.fill !== undefined) return fittedKeyframes(preset, bounds, aspect, durationFrames, { ...o, fill: o.fill }, framing);
  const AZ0 = framing.azimuthDeg ?? LEGACY_AZ0;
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
    // focus는 늘 상자 기준 맞춤 (예전 경계구 경로가 없다)
    case 'focus': return fittedKeyframes(preset, bounds, aspect, durationFrames, { ...o, fill: DIRECTION_CONFIG.fill.target }, framing);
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

// ── 매끈한 곡선 (curve: 'smooth') ──
/** 자세를 곡선으로 이을 값 일곱: 바라보는 점 3, FOV, 거리, 방위각(도), 고도(도) */
type Chan = [number, number, number, number, number, number, number];
const chanOf = (p: CameraPose): Chan => {
  const v = sub(p.position, p.target); const d = Math.max(1e-9, length(v));
  return [p.target[0], p.target[1], p.target[2], p.fov, d, (Math.atan2(v[0], v[2]) * 180) / Math.PI, (Math.asin(Math.max(-1, Math.min(1, v[1] / d))) * 180) / Math.PI];
};
const poseOfChan = (c: Chan): CameraPose => {
  const az = (c[5] * Math.PI) / 180, el = (c[6] * Math.PI) / 180; const t: Vec3 = [c[0], c[1], c[2]];
  return { position: add(t, scale([Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)], c[4])), target: t, fov: c[3] };
};
/** 단조 3차 곡선(Fritsch-Butland)의 점 i 기울기: 이웃과 같은 방향으로 늘거나 줄 때만, 아니면 0 (키프레임 사이에서 이웃 값 밖으로 넘치지 않는다). 끝은 안쪽 구간의 기울기 */
function pchipSlope(t: number[], y: number[], i: number): number {
  const n = t.length; const d = (k: number) => (y[k + 1]! - y[k]!) / Math.max(1e-9, t[k + 1]! - t[k]!);
  if (i === 0) return d(0); if (i === n - 1) return d(n - 2);
  const d0 = d(i - 1), d1 = d(i); if (d0 * d1 <= 0) return 0;
  const h0 = t[i]! - t[i - 1]!, h1 = t[i + 1]! - t[i]!; const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
  return (w1 + w2) / (w1 / d0 + w2 / d1);
}
/** 일곱 값 안의 방위각을 앞 값에 이어지게 (±180° 건너뛰기 없이) */
const unwrapAz = (c: Chan, prevAz: number): Chan => { let a = c[5]; while (a - prevAz > 180) a -= 360; while (a - prevAz < -180) a += 360; const o = [...c] as Chan; o[5] = a; return o; };
/** a ~ b 사이 frame의 자세와 그 자리의 기울기: 두 키프레임의 값 · 기울기(tan)로만 정해지는 3차 에르미트 곡선 — 그 자리에 키프레임을 더해도(값 · 기울기를 그대로 담아) 곡선이 그대로다 */
export function smoothSample(a: Keyframe, b: Keyframe, frame: number): { pose: CameraPose; tan: number[] } {
  const ya = chanOf(a.value as CameraPose), yb = unwrapAz(chanOf(b.value as CameraPose), chanOf(a.value as CameraPose)[5]);
  const h = b.frame - a.frame; const u = (frame - a.frame) / h; const u2 = u * u, u3 = u2 * u;
  const out = [0, 0, 0, 0, 0, 0, 0] as Chan; const tan: number[] = [];
  for (let c = 0; c < 7; c++) {
    const m0 = a.tan![c]!, m1 = b.tan![c]!;
    out[c] = (2 * u3 - 3 * u2 + 1) * ya[c]! + (u3 - 2 * u2 + u) * h * m0 + (-2 * u3 + 3 * u2) * yb[c]! + (u3 - u2) * h * m1;
    tan.push(((6 * u2 - 6 * u) / h) * ya[c]! + (3 * u2 - 4 * u + 1) * m0 + ((-6 * u2 + 6 * u) / h) * yb[c]! + (3 * u2 - 2 * u) * m1);
  }
  return { pose: poseOfChan(out), tan };
}
/** 자세 키프레임들(프레임 순)에 기울기를 단 복사본 (단조 3차 곡선). wrap이 있으면 닫힌 궤도 — 끝과 처음을 한 주기(frames 프레임 · azDeg도)로 이어, 이음매에서도 기울기가 같다 */
export function withSmoothTangents(keys: Keyframe[], wrap?: { frames: number; azDeg: number }): Keyframe[] {
  const ch: Chan[] = [];
  keys.forEach((k, i) => ch.push(i ? unwrapAz(chanOf(k.value as CameraPose), ch[i - 1]![5]) : chanOf(k.value as CameraPose)));
  let t = keys.map((k) => k.frame); let rows = ch; let off = 0;
  if (wrap && keys.length > 3) {
    const n = keys.length; off = 1; const az = (ch[n - 1]![5] >= ch[0]![5] ? 1 : -1) * wrap.azDeg;
    const shift = (q: Chan, d: number): Chan => { const o = [...q] as Chan; o[5] = q[5] + d; return o; };
    t = [keys[n - 2]!.frame - wrap.frames, ...t, keys[1]!.frame + wrap.frames];
    rows = [shift(ch[n - 2]!, -az), ...ch, shift(ch[1]!, az)];
  }
  const slopes = Array.from({ length: 7 }, (_, c) => { const y = rows.map((q) => q[c]!); return keys.map((_, i) => pchipSlope(t, y, i + off)); });
  return keys.map((k, i) => ({ ...k, tan: slopes.map((sl) => sl[i]!) }));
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
    if (frame >= a.frame && frame < b.frame) {
      if (a.tan && b.tan) return smoothSample(a, b, frame).pose;
      return interpolatePose(a.value as CameraPose, b.value as CameraPose, ease(a.easing, (frame - a.frame) / (b.frame - a.frame)));
    }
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
 * 모델 상자의 여덟 꼭짓점(윤곽 bounds.hull이 있으면 그 점들)이 화면 안에 있는지 (PRD 4.2 "모델 화면 밖 잘림 경고"). margin은 가장 가장자리에 가까운 꼭짓점의 남은 여백
 * (1 = 가운데, 0 = 가장자리, 음수 = 잘림). 카메라 뒤나 near 앞이면 -1
 */
export function boxInView(pose: CameraPose, bounds: Bounds, aspect: MediaAspect, near = 0): { inView: boolean; margin: number } {
  const f = normalize(sub(pose.target, pose.position));
  let r = cross(f, [0, 1, 0]); if (length(r) < 1e-6) r = [1, 0, 0]; r = normalize(r);
  const u = cross(r, f);
  const tv = Math.tan((pose.fov * Math.PI) / 360), th = tv * aspectRatio(aspect);
  let margin = Infinity;
  for (const p of fitPoints(bounds)) {
    const v = sub(p, pose.position); const z = dot(v, f);
    if (z <= near) return { inView: false, margin: -1 };
    margin = Math.min(margin, 1 - Math.max(Math.abs(dot(v, r) / z) / th, Math.abs(dot(v, u) / z) / tv));
  }
  return { inView: margin >= -1e-9, margin };
}

// ── 상자 기준 맞춤 (계획 3.1 — 선택 필드 options.fill이 있는 장면만) ──
/**
 * 프리셋 경로를 만들 때 장면에서 오는 것: 시작 방위각(heroAzimuth), 모델 자리(글자를 피한 안전영역), 맞출 상자(분해처럼 부품이 나가는 장면은 넓힌 상자),
 * reference = 채우는 비율의 기준 (없으면 안전영역 — 키 큰 모델은 위 · 아래로 넓힌 자리, evaluate cameraFraming · CAMERA_VIEW_CONFIG.tall)
 */
export type CameraFraming = {
  azimuthDeg?: number; region?: Box | null; fitBounds?: Bounds | null; shadow?: ShadowLight | null; reference?: Box | null;
  /** 턴테이블(options.turntable)의 방위각 범위 (도 — 영상 전체에서 이어진 장면들이 도는 처음 ~ 끝, evaluate cameraFraming): 거리는 이 범위에서 방위각만의 함수로 정한다 (turntableDistance) */
  turntable?: { fromDeg: number; toDeg: number } | null;
  /** 조립 컷의 따라가기 (build-follow.ts): 키프레임을 둘 장면 안 프레임, 그 프레임의 바라보는 점(지금까지 놓인 부품의 윤곽 가운데를 시간으로 번지게 한 것), 턴테이블 거리에 곱할 비율 (≤ 1) */
  build?: BuildFollow | null;
  /** 'scene' = 장면 안에서 고도 · 거리가 완만하게 변한다 (camera-arc sceneArc — 쇼케이스처럼 장면마다 따로 도는 orbit, evaluate modelFraming이 정한다). 턴테이블은 options.turntable + turntable 범위가 정한다 */
  arc?: 'scene';
  /** 구도 계획 (showcase-follow.ts): 쇼케이스 Build 장면이 지금 조립되는 부품을 따라간다 — evaluate cameraFraming이 계산해 둔 객체를 그대로 돌려준다 (장면의 options.shots가 없을 때만 쓴다) */
  shots?: CameraShot[] | null;
  /** 구도 계획의 첫 구도만 이 자리 · 기준으로 맞춘다 (앞 장면의 끝 자세와 이어 붙이려고 — 조립 Reveal. evaluate modelFraming이 앞 장면의 자리를 읽어 준다). 나머지 구도는 region · reference */
  start?: { region: Box | null; reference?: Box | null } | null;
};
/** floor: (Build Story) 그 키프레임의 방위에서 완성 모델이 자리 안에 드는 거리 — 턴테이블 거리가 이보다 가까우면(긴 모델이 옆으로 설 때) 이 거리에서 비율을 곱한다 */
/** exact: (Build Story · Diorama) 턴테이블 거리 대신 floor × zoom을 그대로 거리로 쓴다 — 지금 만드는 부분에 바짝 다가갈 수 있게 */
export type BuildFollow = { frames: number[]; targets: Vec3[]; zoom: number[]; floor?: number[]; exact?: true };
/** 그림자를 던지는 키 라이트: 카메라 기준 방향(도, + = 카메라 오른쪽)과 올려 보는 각 (lighting.ts keyLight) */
export type ShadowLight = { azDeg: number; elDeg: number; /** 빛을 월드에 가깝게 고정하는 기준 방위 = 영웅 각도 (light-follow.ts) — 카메라가 영웅에서 벗어난 만큼 그림자 방향도 되돌린다. 없으면 카메라 기준 그대로 */ heroDeg?: number };

const corners = (b: Bounds): Vec3[] => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]] as Vec3);
/** 구도 맞춤 · 투영이 보는 점들: 윤곽(bounds.hull)이 있으면 그것, 없으면 상자 여덟 꼭짓점 */
const fitPoints = (b: Bounds): Vec3[] => (b.hull?.length ? b.hull : corners(b));

/**
 * 윤곽 (bounds.hull): 부품 위치(transform의 이동 열)로 본 모델의 바깥 점들 (부품이 원점 밖으로 뻗은 만큼은 상자 면까지의 간격으로 재서 더한다). 상자 여덟 꼭짓점은 3/4 각도에서 모델보다 훨씬 넓게 투영된다 —
 * 집처럼 귀퉁이가 빈 모델은 상자 기준으로 맞추면 화면에서 가로 40%대로 작게 그려진다. 여러 방향(구 위에 고르게)마다 가장 바깥 부품을 골라 부품이 뻗은 만큼 부풀리고 상자 안으로 붙잡는다.
 * 부품이 네 개 미만이면(윤곽을 알 수 없다) 그대로 돌려준다
 */
export function withSilhouette(bounds: Bounds, instances: readonly { transform?: readonly number[] | null }[], o: { padFraction: number; directions: number; pad?: number } = DIRECTION_CONFIG.hull): Bounds {
  const pts: Vec3[] = [];
  for (const i of instances) { const t = i.transform; if (t && t.length >= 15 && Number.isFinite(t[12]) && Number.isFinite(t[13]) && Number.isFinite(t[14])) pts.push([t[12]!, t[13]!, t[14]!]); }
  const base: Bounds = { min: bounds.min, max: bounds.max };
  if (pts.length < 4) return base;
  // 여유(모든 축 · 방향에 같게): 상자 면과 가장 바깥 부품 원점 사이의 간격 중 가장 큰 것 = 가장 바깥 부품이 원점 밖으로 뻗은 만큼 (큰 베이스플레이트 · 한쪽 끝이 원점인 긴 부품은 크다 — 그러면 윤곽이 상자에 가까워져 잘리지 않는다. 축마다 따로 두면 낮은 곳의 모서리가 빠진다).
  // 상한은 두지 않는다 (상자 안으로 붙잡는다). 작으면 상자 반지름의 padFraction. 반복문으로 잰다 (부품이 수십만 개여도 인자 전개로 호출 스택이 넘치지 않게)
  const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of pts) for (let a = 0; a < 3; a++) { if (p[a]! < lo[a]!) lo[a] = p[a]!; if (p[a]! > hi[a]!) hi[a] = p[a]!; }
  const floor = o.padFraction * boundsSphere(bounds).radius;
  const pad = o.pad ?? [0, 1, 2].reduce((m, a) => Math.max(m, lo[a]! - bounds.min[a]!, bounds.max[a]! - hi[a]!), floor);
  const out = new Map<string, Vec3>(); const golden = Math.PI * (3 - Math.sqrt(5));
  for (let k = 0; k < o.directions; k++) {
    const y = 1 - (2 * (k + 0.5)) / o.directions; const r = Math.sqrt(1 - y * y); const th = golden * k;
    const d: Vec3 = [Math.cos(th) * r, y, Math.sin(th) * r];
    let best = pts[0]!; let bv = -Infinity;
    for (const p of pts) { const v = dot(p, d); if (v > bv) { bv = v; best = p; } }
    const q = [0, 1, 2].map((a) => Math.min(bounds.max[a]!, Math.max(bounds.min[a]!, best[a]! + Math.sign(d[a]!) * pad))) as Vec3;
    out.set(q.map((v) => v.toFixed(2)).join(','), q);
  }
  return { ...base, hull: [...out.values()] };
}
/**
 * 모델의 윤곽 여유 (withSilhouette가 정하는 pad): 상자 면과 가장 바깥 부품 원점의 간격 중 가장 큰 것, 작으면 상자 반지름의 padFraction.
 * 부품 일부만 보일 때(조립 중)도 같은 여유를 쓰려고 따로 뺐다 — 부품 몇 개의 윤곽은 모델 전체에서 잰 여유로 부풀린다
 */
export function silhouettePad(bounds: Bounds, instances: readonly { transform?: readonly number[] | null }[], padFraction: number = DIRECTION_CONFIG.hull.padFraction): number {
  const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const i of instances) { const t = i.transform; if (t && t.length >= 15) for (let a = 0; a < 3; a++) { const v = t[12 + a]!; if (v < lo[a]!) lo[a] = v; if (v > hi[a]!) hi[a] = v; } }
  return [0, 1, 2].reduce((m, a) => (Number.isFinite(lo[a]!) ? Math.max(m, lo[a]! - bounds.min[a]!, bounds.max[a]! - hi[a]!) : m), padFraction * boundsSphere(bounds).radius);
}
/**
 * 보이는 부품만의 윤곽: 부품 위치의 상자를 pad만큼 부풀리고 모델 상자(within) 안으로 붙잡은 상자 안에서 withSilhouette — 모델 전체 윤곽과 같은 방법이라 부품이 다 놓이면 그 윤곽과 거의 같다.
 * 부품이 하나도 없으면 null
 */
export function contentBounds(instances: readonly { transform?: readonly number[] | null }[], pad: number, within: Bounds): Bounds | null {
  const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity]; let n = 0;
  for (const i of instances) { const t = i.transform; if (!t || t.length < 15) continue; n++; for (let a = 0; a < 3; a++) { const v = t[12 + a]!; if (v < lo[a]!) lo[a] = v; if (v > hi[a]!) hi[a] = v; } }
  if (!n) return null;
  const box: Bounds = { min: lo.map((v, a) => Math.max(within.min[a]!, v - pad)) as Vec3, max: hi.map((v, a) => Math.min(within.max[a]!, v + pad)) as Vec3 };
  return withSilhouette(box, instances, { ...DIRECTION_CONFIG.hull, pad });
}
/** 카메라 기준 축 (boxInView · projectPoint와 같은 것): f = 앞, r = 오른쪽, u = 위 */
function basis(f: Vec3): { r: Vec3; u: Vec3 } {
  let r = cross(f, [0, 1, 0]); if (length(r) < 1e-6) r = [1, 0, 0]; r = normalize(r);
  return { r, u: cross(r, f) };
}

/** 모델 상자의 여덟 꼭짓점을 화면(0..1, 왼쪽 위 0)에 투영한 상자. 꼭짓점이 카메라 뒤나 near 앞이면 null */
export function projectBox(pose: CameraPose, bounds: Bounds, aspect: MediaAspect, near = 0): Box | null {
  const f = normalize(sub(pose.target, pose.position)); const { r, u } = basis(f);
  const tv = Math.tan((pose.fov * Math.PI) / 360), th = tv * aspectRatio(aspect);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of fitPoints(bounds)) {
    const v = sub(p, pose.position); const z = dot(v, f);
    if (z <= Math.max(near, 1e-9)) return null;
    const x = (dot(v, r) / z / th + 1) / 2, y = (1 - dot(v, u) / z / tv) / 2;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** 상자가 자리를 채우는 비율: 가로 · 세로 중 먼저 닿는 쪽 (1 = 딱 맞음) */
export const fillOf = (box: Box, region: Box) => Math.max(box.w / region.w, box.h / region.h);

/** 그 방향에서 본 모델 상자의 가로 : 세로 (원근 없이, 장면 길이의 비율) */
export function projectedAspect(bounds: Bounds, dir: Vec3): number {
  const { r, u } = basis(scale(normalize(dir), -1));
  const cs = fitPoints(bounds); const xs = cs.map((p) => dot(p, r)), ys = cs.map((p) => dot(p, u));
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  return h > 1e-9 ? w / h : 1;
}

/**
 * 상자 기준 맞춤: 방향(dir: 바라보는 점 → 카메라)과 FOV가 정해졌을 때, 모델 상자의 여덟 꼭짓점을 실제 자세 · 비율 · FOV로 투영해
 * 그 상자가 reference(없으면 region)의 fill만큼을 채우고(가로 · 세로 중 먼저 닿는 쪽 — 보통 reference = 안전영역) region(0..1, 없으면 안전영역) 가운데에 오게
 * 거리와 바라보는 점을 푼다. region이 reference보다 좁으면(글자 띠를 뺀 자리) 상자는 region의 fill.regionMax를 넘지 않는다.
 * 바라보는 점은 화면과 나란히만 옮긴다(카메라가 같이 평행 이동) — 모델이 화면 가운데가 아니라 region 가운데에 놓인다.
 * distance를 주면 거리는 그대로 두고 가운데만 맞춘다. 카메라는 늘 모델 경계구 밖
 */
export function fitToBox(bounds: Bounds, dir: Vec3, fov: number, aspect: MediaAspect, o: { fill: number; region?: Box | null; reference?: Box | null; distance?: number; shadow?: ShadowLight | null; /** 모델 자리에 세로 여유가 있을 때 가운데에서 아래쪽으로 옮기는 정도 (여유 절반에 대한 비율, 0 = 가운데 — DIRECTION_CONFIG.vertical.lowerBias) */ lowerBias?: number }): { pose: CameraPose; distance: number; box: Box; /** 가운데 · 거리가 풀렸는지 (false = 풀리지 않아 모델 상자 가운데로 물러난 자세) */ ok: boolean } {
  const R = o.region ?? safeZoneRect(aspect); const S = o.reference ?? R; const cap = Math.max(o.fill, DIRECTION_CONFIG.fill.regionMax);
  const { center: c, radius } = boundsSphere(bounds);
  const d0 = normalize(dir); const f = scale(d0, -1); const { r, u } = basis(f);
  const toCam = (P: Vec3[]) => P.map((p) => { const v = sub(p, c); return [dot(v, r), dot(v, u), dot(v, f)] as const; });
  const pts = toCam(fitPoints(bounds));
  const tv = Math.tan((fov * Math.PI) / 360), th = tv * aspectRatio(aspect);
  const minD = radius * 1.02 + 1;
  const bboxOf = (P: typeof pts, d: number, a: number, b: number): Box => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    // 안쪽 반복이라 구조분해 · Math.min/max 없이 (같은 값, 더 빠르다)
    for (let i = 0; i < P.length; i++) {
      const q = P[i]!; const z = q[2] + d; const x = 0.5 + (0.5 * (q[0] - a)) / (z * th), y = 0.5 - (0.5 * (q[1] - b)) / (z * tv);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  };
  const bbox = (d: number, a: number, b: number) => bboxOf(pts, d, a, b);
  const rcx = R.x + R.w / 2, rcy = R.y + R.h / 2;
  const d00 = Math.max(minD, o.distance ?? safeDistance(radius, fov, aspect, 1));
  /**
   * 거리 · 가운데 풀기. 가운데 맞추기는 거리 d에서 선형으로 본 걸음이다 — 원근이 센 경우(긴 모델을 끝에서 볼 때) 걸음이 지나쳐 갈수록 커져 흩어질 수 있다.
   * 예전 걸음으로 먼저 풀고, 맞지 않으면(흩어짐) 어긋남이 커질 때마다 걸음을 반으로 줄여 다시 푼다 — 예전에 풀리던 경우는 같은 답 그대로
   */
  const solve = (careful: boolean) => {
    let d = d00, a = 0, b = 0, step = 1, pa = 0, pb = 0, prev = Infinity, err = Infinity;
    for (let i = 0; i < (careful ? 400 : 100); i++) {
      const bb = bbox(d, a, b);
      const ex = bb.x + bb.w / 2 - rcx, ey = rcy - (bb.y + bb.h / 2);
      err = Math.abs(ex) + Math.abs(ey);
      if (careful && !(err <= prev) && step > 1e-3) { step /= 2; a = pa + (a - pa) / 2; b = pb + (b - pb) / 2; continue; }
      pa = a; pb = b; prev = err;
      const da = ex * 2 * d * th * step, db = ey * 2 * d * tv * step;
      a += da; b += db;
      let k = 1;
      if (o.distance === undefined) { k = Math.max(fillOf(bb, S) / o.fill, fillOf(bb, R) / cap); d = Math.max(minD, d * k); }
      if (Math.abs(k - 1) < 1e-7 && (careful ? err < 1e-9 : Math.abs(da) + Math.abs(db) < radius * 1e-7)) break;
    }
    // 흩어졌는지: 값이 끝없이 커졌거나 바라보는 점이 모델에서 멀리 나갔거나 가운데가 화면의 5% 넘게 어긋난 채 끝났다
    return { d, a, b, ok: [d, a, b, err].every(Number.isFinite) && Math.abs(a) + Math.abs(b) <= 4 * radius && err < 0.05 };
  };
  let fit = solve(false);
  if (!fit.ok) fit = solve(true);
  // 그래도 흩어지면 가운데로 (바라보는 점 = 상자 가운데, 경계구가 다 들어오는 거리) — 카메라가 모델 밖에 있고 모델이 화면 안에 있는 것이 먼저다
  if (!fit.ok) fit = { d: Math.max(d00, safeDistance(radius, fov, aspect)), a: 0, b: 0, ok: false };
  const { d } = fit; let { a, b } = fit;
  // 가운데에서 더 옮기기 (거리는 그대로): ① 긴 그림자가 눕는 쪽 가장자리에서 잘리지 않게, 그림자 끝까지 넣은 폭의 가운데가 자리 가운데에 오도록 모델을 반대쪽으로 (s2, 가로)
  // ② 자리에 세로 여유가 있으면 가운데가 아니라 여유의 lowerBias만큼 아래쪽으로 (sy) — 안전영역 아래 SNS 가림 띠가 비어 보이는 것을 덜고 (모델은 늘 자리 안, 글자와의 틈은 자리가 이미 지킨다)
  let s2 = 0, sy = 0;
  if (fit.ok) {
    const hb = bbox(d, a, b);
    if ((o.lowerBias ?? 0) > 0) sy = Math.max(0, (Math.min(1, o.lowerBias!) * (R.h - hb.h)) / 2);
    const sp = o.shadow ? shadowPoints(bounds, f, o.shadow, radius) : [];
    if (sp.length) {
      const sc = toCam(sp); const sb = bboxOf(sc, d, a, b);
      const ux = (Math.min(hb.x, sb.x) + Math.max(hb.x + hb.w, sb.x + sb.w)) / 2 - (hb.x + hb.w / 2);
      const lim = DIRECTION_CONFIG.shadow.maxShift;
      // 모델(윤곽)은 글자를 피한 자리(R) 안에 둔다 (R은 안전영역 안) — 옮긴 뒤 hb.x - s ≥ R.x, hb.x + hb.w - s ≤ R.x + R.w. 이미 R을 넘었으면(채움 상한 때문에) 더 넘지는 않는다
      const lowest = Math.min(0, hb.x + hb.w - (R.x + R.w)), highest = Math.max(0, hb.x - R.x);
      s2 = Math.max(lowest, Math.min(highest, Math.max(-lim, Math.min(lim, ux))));
    }
  }
  for (let tries = 0; tries < 4 && (Math.abs(s2) > 1e-4 || sy > 1e-4); tries++) {
    let aa = a, bb2 = b;
    for (let i = 0; i < 80; i++) {
      const q = bbox(d, aa, bb2); const ex = q.x + q.w / 2 - (rcx - s2), ey = rcy + sy - (q.y + q.h / 2);
      aa += ex * 2 * d * th * 0.7; bb2 += ey * 2 * d * tv * 0.7;
      if (Math.abs(ex) + Math.abs(ey) < 1e-10) break;
    }
    const q = bbox(d, aa, bb2);
    if (Math.abs(q.x + q.w / 2 - (rcx - s2)) < 1e-4 && Math.abs(rcy + sy - (q.y + q.h / 2)) < 1e-4) { a = aa; b = bb2; break; }
    s2 /= 2; sy /= 2; // 원근이 센 경우 걸음이 맞지 않으면 반으로 줄여 다시
  }
  const t = add(c, add(scale(r, a), scale(u, b)));
  return { pose: { position: add(t, scale(d0, d)), target: t, fov }, distance: d, box: bbox(d, a, b), ok: fit.ok };
}

/**
 * 바닥 그림자 끝의 점들 (모델 좌표): 점마다 키 라이트 반대쪽 수평으로 높이 / tan(빛 고도)만큼 — reach(상자 반지름의 비율)에서 끊는다.
 * view = 카메라가 보는 방향 (빛은 카메라 기준 — lighting.ts lightDirection과 같은 식). 위에서 곧게 내려다보면 그림자 방향을 모른다 → 없음
 */
function shadowPoints(bounds: Bounds, view: Vec3, light: ShadowLight, radius: number): Vec3[] {
  const fh: Vec3 = [view[0], 0, view[2]]; if (length(fh) < 1e-6) return [];
  const fwd = normalize(fh); const right = normalize(cross(fwd, [0, 1, 0]));
  // 빛은 영웅 각도에 가깝게 고정된다 (lighting.ts lightRig와 같은 식): 카메라 기준 방향에 영웅에서 벗어난 만큼의 보정을 더한다
  const az = ((light.azDeg + lightShiftDeg(cameraAzimuth([-view[0], 0, -view[2]], [0, 0, 0]), light.heroDeg)) * Math.PI) / 180;
  const away = add(scale(fwd, Math.cos(az)), scale(right, -Math.sin(az))); // 빛(뒤 cos · 오른쪽 sin)의 반대
  const tanEl = Math.tan((Math.max(5, Math.min(85, light.elDeg)) * Math.PI) / 180);
  const reach = DIRECTION_CONFIG.shadow.reach * radius; const floor = bounds.min[1];
  return fitPoints(bounds).map((p) => { const t = Math.min(Math.max(0, p[1] - floor) / tanEl, reach); return [p[0] + away[0] * t, floor, p[2] + away[2] * t] as Vec3; });
}

/**
 * 모델 자리 (0..1): 안전영역에서 글자 상자가 차지하는 띠를 뺀 곳. 글자마다 위 · 아래 · 왼쪽 · 오른쪽 중 모델(가로 : 세로 = modelAspect)을
 * 가장 크게 그릴 수 있는 쪽을 남긴다 — 세로형은 보통 제목 띠 위, 가로형은 띠 위 또는 옆. 남은 곳이 너무 좁으면 안전영역 전체 (글자를 피할 수 없다).
 * zone = 시작 자리 (없으면 안전영역 — 키 큰 모델은 위 · 아래로 넓힌 자리)
 */
export function regionAvoiding(aspect: MediaAspect, textBoxes: Box[], modelAspect: number, zone: Box = safeZoneRect(aspect)): Box {
  const safe = zone; const [W, H] = MEDIA_CONFIG.image.size[aspect];
  const gy = DIRECTION_CONFIG.textGap, gx = gy * (H / W); // 틈은 가로 · 세로 같은 px
  const size = (b: Box) => Math.min((b.w * W) / Math.max(1e-6, modelAspect), b.h * H);
  let R = safe;
  for (const t of [...textBoxes].sort((p, q) => q.w * q.h - p.w * p.h)) {
    if (t.x >= R.x + R.w || t.x + t.w <= R.x || t.y >= R.y + R.h || t.y + t.h <= R.y) continue;
    const cands: Box[] = [
      { x: R.x, y: R.y, w: R.w, h: t.y - gy - R.y },
      { x: R.x, y: t.y + t.h + gy, w: R.w, h: R.y + R.h - (t.y + t.h + gy) },
      { x: R.x, y: R.y, w: t.x - gx - R.x, h: R.h },
      { x: t.x + t.w + gx, y: R.y, w: R.x + R.w - (t.x + t.w + gx), h: R.h },
    ].filter((b) => b.w > 0 && b.h > 0);
    if (!cands.length) return safe;
    R = cands.reduce((best, b) => (size(b) > size(best) ? b : best));
  }
  const m = DIRECTION_CONFIG.minRegionFraction;
  return R.w < safe.w * m || R.h < safe.h * m ? safe : R;
}

/**
 * 턴테이블의 카메라 거리 (방위각 → 거리): from~to를 1°씩 재어, 각 방위에서 거리가 가질 수 있는 띠를 만든다 — 아래 끝 = 그 방위에서 모델이 자리를 fill만큼 채우는 거리(fit(az, fill), 더 가까우면 자리를 넘는다),
 * 위 끝 = 채우는 비율이 fill.min + 0.05(맞춤이 가운데 맞추기로 정한 거리라 풀어 둔 여유)까지 내려가는 거리 (fit(az, 그 비율)). 그 띠 안에서 거리를 가능한 한 움직이지 않는다 —
 * 가장 넓게 보이는 방향이 요구하는 거리에서 시작해 띠가 허락하는 동안은 그대로 있다가 띠 끝에 닿을 때만 따라간다 (앞에서 · 뒤에서 한 번씩 훑어 평균).
 * 모델이 돌며 넓어지는 정도가 띠 안이면 거리는 하나다
 */
export function turntableDistance(fromDeg: number, toDeg: number, fit: (az: number, fill: number) => number, fill: number): (az: number) => number {
  const floor = DIRECTION_CONFIG.fill.min + 0.05;
  const n = Math.max(1, Math.ceil(Math.abs(toDeg - fromDeg)));
  const near: number[] = [], far: number[] = [];
  for (let i = 0; i <= n; i++) { const az = lerp(fromDeg, toDeg, i / n); near.push(fit(az, fill)); far.push(Math.max(near[i]!, fit(az, Math.min(fill, floor)))); }
  const top = Math.max(...near);
  const hold = (order: number[]) => { const out: number[] = []; let d = top; for (const i of order) { d = Math.min(far[i]!, Math.max(near[i]!, d)); out[i] = d; } return out; };
  const idx = Array.from({ length: n + 1 }, (_, i) => i);
  const a = hold(idx), b = hold([...idx].reverse());
  const D = a.map((x, i) => (x + b[i]!) / 2);
  return (az) => { const t = Math.max(0, Math.min(n, ((az - fromDeg) / (toDeg - fromDeg || 1)) * n)); const i = Math.min(n - 1, Math.floor(t)); return lerp(D[i]!, D[i + 1]!, t - i); };
}

/**
 * 진행 곡선 (프레임 → 0..1): 각도로 고르게 10°마다 둔 마디(진행 u = k / (n - 1)가 되는 프레임을 easing을 거꾸로 풀어 구한 것)를 지나는 단조 3차 곡선 (Fritsch-Butland).
 * easing이 linear면 마디가 한 직선 위라 그대로 직선이다. 마디 사이를 linear로 이으면 속도가 마디마다 계단으로 뛴다 — 이 곡선은 속도도 이어진다
 */
function progressWarp(e: Easing, sweepDeg: number, last: number): (f: number) => number {
  const n = Math.max(2, Math.ceil(sweepDeg / 10) + 1);
  const xs: number[] = [], ys: number[] = [];
  for (let k = 0; k < n; k++) {
    const u = k / (n - 1); let lo = 0, hi = 1; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (ease(e, m) < u) lo = m; else hi = m; }
    xs.push(k === n - 1 ? last : ((lo + hi) / 2) * last); ys.push(u);
  }
  const h = xs.slice(1).map((x, i) => x - xs[i]!); const d = h.map((hk, i) => (hk > 1e-12 ? (ys[i + 1]! - ys[i]!) / hk : 0));
  const m = xs.map((_, k) => {
    if (k === 0) return d[0]!; if (k === n - 1) return d[n - 2]!;
    if (d[k - 1]! * d[k]! <= 0) return 0;
    const w1 = 2 * h[k]! + h[k - 1]!, w2 = h[k]! + 2 * h[k - 1]!; return (w1 + w2) / (w1 / d[k - 1]! + w2 / d[k]!);
  });
  return (f) => {
    if (f <= 0) return 0; if (f >= last) return 1;
    let k = 0; while (k < n - 2 && f > xs[k + 1]!) k++;
    const t = h[k]! > 1e-12 ? (f - xs[k]!) / h[k]! : 0, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[k]! + (t3 - 2 * t2 + t) * h[k]! * m[k]! + (-2 * t3 + 3 * t2) * ys[k + 1]! + (t3 - t2) * h[k]! * m[k + 1]!;
  };
}

/**
 * 방위각(도, 오름차순)을 따라 놓인 점들을 삼각 가중(반폭 halfDeg)으로 이어 평균. period가 있으면 그 둘레(도)로 이어진 주기 (한 바퀴 궤도), 없으면 양 끝을 끝값 기준으로 뒤집어 이어
 * 처음 · 끝 값과 직선 추세를 그대로 둔다. 가중은 방위각 간격(사다리꼴)이라 키프레임이 고르지 않아도 같은 곡선이다
 */
export function smoothAlong(az: number[], v: Vec3[], halfDeg: number, period: number | null): Vec3[] {
  const m = az.length; if (m < 3 || halfDeg <= 0) return v.map((p) => [...p] as Vec3);
  const reach = Math.min(m - 1, Math.max(2, m));
  const A: number[] = [], V: Vec3[] = [];
  for (let k = -reach; k <= m - 1 + reach; k++) {
    if (k >= 0 && k < m) { A.push(az[k]!); V.push(v[k]!); continue; }
    if (period !== null) { const q = Math.floor(k / m), r = k - q * m; A.push(az[r]! + q * period); V.push(v[r]!); continue; }
    const r = k < 0 ? -k : 2 * (m - 1) - k; if (r < 0 || r > m - 1) { continue; }
    if (k < 0) { A.push(2 * az[0]! - az[r]!); V.push([0, 1, 2].map((a) => 2 * v[0]![a]! - v[r]![a]!) as Vec3); }
    else { A.push(2 * az[m - 1]! - az[r]!); V.push([0, 1, 2].map((a) => 2 * v[m - 1]![a]! - v[r]![a]!) as Vec3); }
  }
  const W = A.map((_, k) => ((A[Math.min(A.length - 1, k + 1)]! - A[Math.max(0, k - 1)]!) / 2));
  return az.map((a0) => {
    let sw = 0; let x = 0, y = 0, z = 0;
    // A는 한쪽으로만 늘거나 줄므로 a0 ± halfDeg 안쪽 구간만 훑는다 (이분 탐색)
    const up = A[A.length - 1]! >= A[0]!; let lo = 0, hi = A.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (up ? A[mid]! < a0 - halfDeg : A[mid]! > a0 + halfDeg) lo = mid + 1; else hi = mid; }
    for (let k = lo; k < A.length; k++) { const dA = A[k]! - a0; if (up ? dA > halfDeg : dA < -halfDeg) break; const t = 1 - Math.abs(dA) / halfDeg; if (t <= 0) continue; const w = t * W[k]!; sw += w; x += w * V[k]![0]!; y += w * V[k]![1]!; z += w * V[k]![2]!; }
    return sw > 1e-12 ? ([x / sw, y / sw, z / sw] as Vec3) : ([...v[az.indexOf(a0)]!] as Vec3);
  });
}

/**
 * fill이 있는 장면의 프리셋 경로. 채우는 비율은 안전영역 기준, 모델은 글자를 피한 자리(region) 안.
 * 밀기 · 당기기(dolly · zoom · pan)는 거리 하나: 양 끝을 맞춰 보고 먼 쪽. 도는 경로(orbit · top · fly-through)는 10°마다 키프레임을 두고,
 * 키프레임마다 그 둘레(앞뒤 키프레임과의 가운데까지)를 1°쯤마다 맞춰 본 가장 먼 거리 — 방향에 따라 모델 폭이 달라도 채우는 비율이 고르고, 어느 프레임에서도 fill · 자리를 넘지 않는다.
 * 키프레임마다 바라보는 점은 그 방향에서 자리 가운데로 다시 맞춘다
 */
/**
 * 프리셋 카메라 키프레임은 (프리셋 · 모델 윤곽 · 비율 · 길이 · 옵션 · 구도)만으로 정해지는 순수 계산이고 한 번에 수십 ms가 든다 — 같은 입력이 되풀이되면(템플릿 바꾸기 · 길이 바꾸기 · 같은 모델의 다른 제목) 다시 풀지 않고 사본을 돌려준다.
 * 입력 전체를 키로 쓰니 값이 한 자리만 달라도 따로 푼다 (최근 것만 DIRECTION_CONFIG.orbitKeys.cacheSize개 남긴다)
 */
const fittedCache = new Map<string, Keyframe[]>();
function fittedKeyframes(preset: CameraPreset, bounds: Bounds, aspect: MediaAspect, durationFrames: number, o: CameraPresetOptions & { fill: number }, framing: CameraFraming): Keyframe[] {
  const key = JSON.stringify([preset, bounds, aspect, durationFrames, o, framing]);
  const hit = fittedCache.get(key);
  if (hit) { fittedCache.delete(key); fittedCache.set(key, hit); return structuredClone(hit); }
  const keys = solveFittedKeyframes(preset, bounds, aspect, durationFrames, o, framing);
  fittedCache.set(key, keys);
  while (fittedCache.size > DIRECTION_CONFIG.orbitKeys.cacheSize) fittedCache.delete(fittedCache.keys().next().value!);
  return structuredClone(keys);
}
function solveFittedKeyframes(preset: CameraPreset, bounds: Bounds, aspect: MediaAspect, durationFrames: number, o: CameraPresetOptions & { fill: number }, framing: CameraFraming): Keyframe[] {
  const az0 = framing.azimuthDeg ?? LEGACY_AZ0;
  const fb = framing.fitBounds ?? bounds;
  const R = framing.region ?? safeZoneRect(aspect);
  const last = Math.max(0, durationFrames - 1);
  /** k = 멀리서 시작하는 비율 (맞춤은 가장 가까운 끝에서), m = 카메라 호의 거리 곱 (맞춤 거리 위에 곱할 뿐 — 맞춘 거리보다 가까워지지 않는다) */
  type Step = { az: number; el: number; fov: number; k: number; m: number; region: Box; /** 카메라 호를 더하기 전의 고도 (호가 있을 때만) */ el0?: number };
  const at = (az: number, el: number, more: Partial<Step> = {}): Step => ({ az, el, fov: o.fov, k: 1, m: 1, region: R, ...more });
  let sweep = 0; let path: (p: number) => Step;
  switch (preset) {
    case 'orbit': {
      sweep = o.turnDeg;
      // 카메라 호 (camera-arc): 고도 · 거리가 시간(턴테이블은 영상 전체의 방위 범위, 그 밖은 장면 진행)에 따라 완만하게 변한다 — 거리 곱 k ≥ 1이라 맞춤 거리 안쪽으로는 오지 않는다
      const tt = o.turntable ? framing.turntable : null; const scene = !o.turntable && framing.arc === 'scene';
      path = (p) => { const az = az0 + o.turnDeg * p; const a = tt ? turntableArcAt(tt, az) : scene ? sceneArc(p) : NO_ARC; return at(az, o.elevationDeg + a.elevation, { m: a.distance, el0: o.elevationDeg }); };
      break;
    }
    case 'top': sweep = o.turnDeg / 2; path = (p) => at(az0 + sweep * p, 80); break;
    case 'fly-through': sweep = 140; path = (p) => at(az0 - 70 + 140 * p, lerp(5, 30, p), { k: lerp(1, 1.2, p) }); break;
    case 'dolly': { const push = o.push ?? 0.5; path = (p) => at(az0, o.elevationDeg, { k: lerp(1 + push, 1, p) }); break; }
    case 'zoom': { const push = o.push ?? 0.35; path = (p) => at(az0, o.elevationDeg, { fov: lerp(Math.min(100, o.fov * (1 + push)), o.fov, p) }); break; }
    case 'focus': {
      // 디테일 (계획 3.2): 묶음(framing.fitBounds) 쪽 방위각을 가운데로 작게 돌며(15~35°) 조금 다가간다(5~12%) — 둘 다 DIRECTOR_CONFIG 범위 안으로
      const f = DIRECTOR_CONFIG.focus;
      sweep = Math.sign(o.turnDeg || 1) * Math.min(f.maxDeg, Math.max(f.minDeg, Math.abs(o.turnDeg)));
      const push = Math.min(DIRECTION_CONFIG.push.max, Math.max(DIRECTION_CONFIG.push.min, o.push ?? f.push));
      path = (p) => at(az0 + sweep * (p - 0.5), o.elevationDeg, { k: lerp(1 + push, 1, p) });
      break;
    }
    case 'pan': {
      // 자리 안에서 모델이 옆으로 지나간다: 자리 폭의 push만큼 (없으면 15%)
      const push = Math.min(0.5, o.push ?? 0.15);
      path = (p) => at(az0, o.elevationDeg, { region: { ...R, x: R.x + R.w * push * p, w: R.w * (1 - push) } });
      break;
    }
  }
  const S = framing.reference ?? safeZoneRect(aspect);
  // k(멀리서 시작하는 비율): focus는 가장 가까운 끝(k = 1)을 맞추고 나머지는 그만큼 멀리 — 다가가는 정도가 그대로 남는다. 다른 경로는 예전 그대로
  const dist = (s: Step, fill = o.fill) => {
    // 카메라 호의 고도로 가운데가 풀리지 않으면(긴 모델의 끝쪽 방위) 풀리는 고도까지 호를 줄여 맞춘다 — pose()와 같은 순서. 안 그러면 풀리지 않은 자세의 먼 거리가 turntableDistance에 들어가 거리가 튄다
    let dir = dirFrom(s.az, s.el); let fit = fitToBox(fb, dir, s.fov, aspect, { fill, region: s.region, reference: S });
    if (!fit.ok && s.el0 !== undefined) for (const e of [(s.el + s.el0) / 2, s.el0]) { const t = fitToBox(fb, dirFrom(s.az, e), s.fov, aspect, { fill, region: s.region, reference: S }); if (t.ok) { dir = dirFrom(s.az, e); fit = t; break; } }
    let d = fit.distance;
    // 디테일은 낮고 얇은 모델에 바싹 붙어 카메라가 모델 상자 안으로 들어갈 수 있다 (안전영역이 위로 치우칠수록 가운데 맞춤이 카메라를 내린다) — 2mm 틈으로 밖에 나올 때까지 조금씩 물러난다
    if (preset === 'focus') for (let i = 0; i < 40; i++) {
      const p = fitToBox(fb, dir, s.fov, aspect, { fill: o.fill, region: s.region, reference: S, distance: d }).pose.position;
      if (!p.every((v, k) => v > bounds.min[k]! - 2 && v < bounds.max[k]! + 2)) break;
      d *= 1.04;
    }
    return d / (preset === 'focus' ? 1 : s.k);
  };
  /** p0..p1 사이 (경로 1°쯤마다)에서 가장 먼 거리 */
  const farthest = (p0: number, p1: number) => {
    const m = Math.max(1, Math.ceil(Math.abs(sweep * (p1 - p0)))); let D = 0;
    for (let i = 0; i <= m; i++) D = Math.max(D, dist(path(lerp(p0, p1, i / m))));
    return D;
  };
  const bias = preset === 'focus' ? 0 : DIRECTION_CONFIG.vertical.lowerBias; // 디테일(클로즈업)은 그대로
  /** 마지막 pose()의 가운데 맞춤이 풀렸는지 (false = 모델 상자 가운데로 물러난 자세 — 좁은 방위 구간에서만 생긴다) */
  let solved = true;
  const pose = (p: number, D: number): CameraPose => {
    const s = path(p);
    const go = (el: number, m: number) => fitToBox(fb, dirFrom(s.az, el), s.fov, aspect, { fill: o.fill, region: s.region, reference: S, distance: D * s.k * m, shadow: framing.shadow, lowerBias: bias });
    // 카메라 호(camera-arc)의 고도로 가운데가 풀리지 않으면(긴 모델의 가장자리 경우) 호를 줄여 가며 다시 — 끝내 안 풀리면 호 없이 (예전 고도)
    let el = s.el; let base = go(el, 1);
    if (!base.ok && s.el0 !== undefined) for (const e of [(s.el + s.el0) / 2, s.el0]) { const t = go(e, 1); if (t.ok) { el = e; base = t; break; } }
    solved = base.ok;
    if (s.m <= 1 || !base.ok) return base.pose;
    // 호의 거리 곱은 모델이 채우는 비율의 아래 끝(fill.min + 0.01)이 허락하는 만큼만 — 이미 멀리 맞춘 방향에서 더 작아지지 않게
    const room = fillOf(base.box, S) / (DIRECTION_CONFIG.fill.min + 0.01); const m = Math.max(1, Math.min(s.m, room));
    if (m <= 1 + 1e-6) return base.pose;
    const far = go(el, m);
    return far.ok ? far.pose : base.pose;
  };
  // 턴테이블: 카메라 거리는 방위각만의 함수 (영상 전체의 방위 범위에서 한 번 정한다) — 이어진 장면이 같은 방위에서 같은 거리라 컷에서 크기가 튀지 않고,
  // 모델이 돌며 넓어졌다 좁아져도 카메라는 가능한 한 앞뒤로 움직이지 않는다 (아래 turntableDistance). 가운데 맞춤(바라보는 점)은 방위마다
  const steady = preset === 'orbit' && o.turntable && framing.turntable
    ? turntableDistance(framing.turntable.fromDeg, framing.turntable.toDeg, (az, fill) => dist(at(az, o.elevationDeg + turntableArcAt(framing.turntable, az).elevation, { el0: o.elevationDeg }), fill), o.fill) : null;
  const kf = (frame: number, v: CameraPose, easing: Easing): Keyframe => ({ targetId: CAMERA_TARGET, property: 'pose', frame, value: v, easing });
  // 조립 컷: 키프레임마다 그 때까지 놓인 부품의 윤곽을 가운데에 맞추고, 거리는 턴테이블 거리 × 비율 (frames는 간격이 고르고 처음 · 끝을 포함한다)
  if (steady && framing.build && last > 0) {
    const B = framing.build;
    return B.frames.map((f, i) => { const s = path(f / last); const t = B.targets[i]!; return kf(f, { position: add(t, scale(dirFrom(s.az, s.el), Math.max(B.exact ? 0 : steady(s.az) * s.m, B.floor?.[i] ?? 0) * B.zoom[i]!)), target: [...t], fov: s.fov }, 'linear'); });
  }
  if (!sweep) { const D = farthest(0, 1); return last === 0 ? [kf(0, pose(1, D), o.easing)] : [kf(0, pose(0, D), o.easing), kf(last, pose(1, D), o.easing)]; }
  if (steady) {
    // 턴테이블(steady): 예전 그대로 — 각도로 고르게 10°마다 키프레임, 그 각도에 닿는 프레임은 전체 easing을 거꾸로 풀어 정한다 (구간은 linear — 속도 곡선은 easing을 따른다)
    const n = Math.min(Math.max(2, Math.ceil(Math.abs(sweep) / 10) + 1), last + 1);
    if (n < 2) return [kf(0, pose(0, farthest(0, 0)), 'linear')];
    const frameOf = (p: number) => { let lo = 0, hi = 1; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (ease(o.easing, m) < p) lo = m; else hi = m; } return Math.round(((lo + hi) / 2) * last); };
    const ps: number[] = []; const frames: number[] = [];
    for (let i = 0; i < n; i++) {
      const p = i / (n - 1); const f = i === n - 1 ? last : frameOf(p);
      // 같은 프레임에 둘은 두지 않는다 (끝은 늘 남긴다)
      if (frames.length && f <= frames[frames.length - 1]!) { if (i < n - 1) continue; ps.pop(); frames.pop(); }
      ps.push(p); frames.push(f);
    }
    return ps.map((p, i) => kf(frames[i]!, pose(p, steady(az0 + sweep * p)), 'linear'));
  }
  // 도는 경로: 키프레임은 프레임으로 고르게 촘촘히 둔다 (orbitKeys — 가장 빠른 곳에서 키프레임 사이 방위 변화 ≤ maxStepDeg, 사이 프레임 ≤ maxGapFrames).
  // 예전에는 각도로 고르게 10°마다만 두고 그 사이를 linear로 이어, 도는 속도가 마디마다 계단으로 뛰고 거리 · 바라보는 점도 10°마다 꺾였다 (원이 아니라 다각형으로 보인다).
  // 속도 곡선은 예전 마디(각도 10°마다 easing을 거꾸로 푼 프레임)를 지나는 단조 3차 곡선으로 이어 그대로 둔다 — 마디 사이만 계단 없이 매끈하다
  const K = DIRECTION_CONFIG.orbitKeys;
  if (last === 0) return [kf(0, pose(0, farthest(0, 0)), 'linear')];
  const warp = progressWarp(o.easing, Math.abs(sweep), last); const sweepAbs = Math.abs(sweep);
  let peak = 0; for (let f = 0; f < last; f++) peak = Math.max(peak, sweepAbs * (warp(f + 1) - warp(f)));
  let acc = 0; for (let f = 1; f < last; f++) acc = Math.max(acc, Math.abs(sweepAbs * (warp(f + 1) - 2 * warp(f) + warp(f - 1))));
  const gap = Math.max(1, Math.min(K.maxGapFrames, Math.floor(K.maxStepDeg / Math.max(peak, 1e-6)), Math.floor(K.maxRateStepDeg / Math.max(acc, 1e-9))));
  const frames: number[] = []; for (let f = 0; f < last; f += gap) frames.push(f); frames.push(last);
  const ps = frames.map(warp);
  // 닫힌 궤도 (한 바퀴 − 한 칸, 무한 루프의 Orbit): 마지막 키프레임(예 358°)과 첫 키프레임(0°)은 각도로 한 칸 차이 — 거리를 360° 둘레의 주기 함수로 정해 이음새가 튀지 않게 한다. 한 바퀴가 아니면 열린 구간
  const stepDeg = Math.abs(sweep) / Math.max(1, last); const gapDeg = 360 - Math.abs(sweep);
  const closed = preset === 'orbit' && ps.length > 2 && Math.abs(sweep) > 300 && gapDeg > 0 && gapDeg <= 1.5 * stepDeg;
  // 거리: 방위각 1°마다 그 방향이 요구하는 거리 → 앞뒤 smoothDeg까지 가장 먼 값으로 넓힌 뒤 같은 폭으로 평균 (넓힌 값의 평균이라 요구 거리보다 가까워지지 않는다 — 모델이 fill · 자리를 넘지 않는다).
  // 그 결과는 위치 · 속도가 이어진 곡선이라 키프레임이 아무리 촘촘해도 마디가 없다. 바라보는 점은 키프레임마다 그 거리에서 자리 가운데로 다시 맞춘다
  let Dat: (p: number) => number = () => 0;
  {
    const span = closed ? 360 : Math.abs(sweep); const N = Math.max(1, Math.ceil(span / K.sampleDeg)); const n = closed ? N : N + 1;
    const req = Array.from({ length: n }, (_, j) => dist(path((j / N) * (span / Math.abs(sweep)))));
    const r = Math.max(0, Math.round(K.smoothDeg / (span / N)));
    const pick = (x: number[], i: number) => (closed ? x[((i % n) + n) % n]! : x[Math.max(0, Math.min(n - 1, i))]!);
    const widen = req.map((_, i) => { let m = 0; for (let k = -r; k <= r; k++) m = Math.max(m, pick(req, i + k)); return m; });
    const D = widen.map((_, i) => { let t = 0; for (let k = -r; k <= r; k++) t += pick(widen, i + k); return t / (2 * r + 1); });
    Dat = (p) => { const u = Math.max(0, Math.min(span / Math.abs(sweep), p)) * Math.abs(sweep) / (span / N); const i = Math.floor(u); const f = u - i; return lerp(pick(D, i), pick(D, i + 1), f); };
  }
  const solvedAt: boolean[] = [];
  const all = ps.map((p) => { const q = pose(p, Dat(p)); solvedAt.push(solved); return q; });
  // 맞춤이 풀리지 않은 키프레임은 좁은 방위 구간에서만 생기고 (10°마다 재던 예전에는 대부분 건너뛰었다) 가운데 · 거리가 물러난 값이라 촘촘하면 한 프레임에 튄다 — 처음 · 끝이 아니면 빼고 이웃에서 이어 간다
  const keep = all.map((_, i) => solvedAt[i]! || i === 0 || i === all.length - 1);
  const poses = all.filter((_, i) => keep[i]); const psK = ps.filter((_, i) => keep[i]); const framesK = frames.filter((_, i) => keep[i]);
  // 자세 이어 주기: 키프레임마다 자리 가운데로 맞춘 값(바라보는 점 · 풀리지 않을 때 물러나는 고도 · 거리)이 방위에 따라 갑자기 뛸 수 있다 (그림자 쪽 옮김이 영웅 반대편에서 뒤집히고, 긴 모델의 끝쪽 방위에서 맞춤이 풀리지 않는다).
  // 키프레임이 10°마다일 때는 선형 보간이 그 뛰기를 열 몇 프레임에 퍼뜨렸다 — 촘촘한 키프레임에서는 한 프레임에 뛰므로 방위각 smoothTargetDeg 안에서 삼각 가중 평균으로 이어 준다.
  // 방위(수평 방향)는 그대로 두고 고도 · 바라보는 점은 평균. 거리는 턴테이블(steady)만 이어 준다 (그 밖은 위에서 이미 요구 거리를 넓혀 평균한 곡선). 끝 · 이음새 바깥은 끝값 기준으로 뒤집어 이어 처음 · 끝 자세는 그대로
  const azs = psK.map((p) => Math.abs(sweep) * p); const W = K.smoothTargetDeg, WD = K.smoothDeg; const period = closed ? 360 : null;
  const offs = poses.map((q) => { const v = sub(q.position, q.target); const d = length(v); return { d, el: Math.asin(Math.max(-1, Math.min(1, v[1] / d))), hx: v[0], hz: v[2] }; });
  const targets = smoothAlong(azs, poses.map((q) => q.target), W, period);
  // 고도: 경로가 정한 고도(호 포함)는 그대로, 풀리지 않아 호를 줄인 만큼의 어긋남만 평균 (호의 꼭대기가 깎이지 않게)
  const wantEl = psK.map((p) => (path(p).el * Math.PI) / 180);
  const els = smoothAlong(azs, offs.map((o, i) => [o.el - wantEl[i]!, 0, 0] as Vec3), W, period);
  const dists = offs.map((o) => [o.d, 0, 0] as Vec3);
  const dense = poses.map((q, i) => {
    const o = offs[i]!; const h = Math.hypot(o.hx, o.hz) || 1; const el = wantEl[i]! + els[i]![0]!; const d = dists[i]![0]!;
    const dir: Vec3 = [(o.hx / h) * Math.cos(el), Math.sin(el), (o.hz / h) * Math.cos(el)];
    return kf(framesK[i]!, { position: add(targets[i]!, scale(dir, d)), target: targets[i]!, fov: q.fov }, 'linear');
  });
  return sparseSmooth(dense, Math.abs(sweep), closed ? { frames: last + 1, azDeg: 360 } : undefined);
}

/** 기울기(tan)가 달린 키프레임들의 곡선을 프레임마다 빠르게 재는 함수 (키프레임마다 일곱 값을 한 번만 구해 둔다 — cameraAt은 호출마다 다시 구한다). 값은 cameraAt과 같다 */
function smoothEvaluator(keys: Keyframe[]): (frame: number) => CameraPose {
  const n = keys.length; const ch: Chan[] = [];
  keys.forEach((k, i) => ch.push(i ? unwrapAz(chanOf(k.value as CameraPose), ch[i - 1]![5]) : chanOf(k.value as CameraPose)));
  return (frame) => {
    if (frame <= keys[0]!.frame) return poseOfChan(ch[0]!); if (frame >= keys[n - 1]!.frame) return poseOfChan(ch[n - 1]!);
    let lo = 0, hi = n - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (keys[mid]!.frame <= frame) lo = mid; else hi = mid; }
    const a = keys[lo]!, b = keys[hi]!; const ya = ch[lo]!, yb = ch[hi]!; const h = b.frame - a.frame; const u = (frame - a.frame) / h; const u2 = u * u, u3 = u2 * u;
    const out = [0, 0, 0, 0, 0, 0, 0] as Chan;
    for (let c = 0; c < 7; c++) out[c] = (2 * u3 - 3 * u2 + 1) * ya[c]! + (u3 - 2 * u2 + u) * h * a.tan![c]! + (-2 * u3 + 3 * u2) * yb[c]! + (u3 - u2) * h * b.tan![c]!;
    return poseOfChan(out);
  };
}

/**
 * 촘촘히 뽑은 매끈한 경로(dense)에서 듬성한 키프레임을 고른다 (curve 'smooth'로 이으면 거의 같은 경로): 처음 · 끝에서 시작해 곡선과 가장 어긋난 프레임에 키프레임을 하나씩 더한다 —
 * 어긋남 = 위치 · 바라보는 점의 거리 비율, 그리고 곡선이 요구 거리보다 가까워진 만큼 (모델이 fill을 넘지 않게 3배로). 한도(orbitKeys.fitTolerance)를 넘지 않거나 키프레임이 한 바퀴당 perTurn개(+2)에 이르면 멈춘다
 */
function sparseSmooth(dense: Keyframe[], sweepDeg: number, wrap?: { frames: number; azDeg: number }): Keyframe[] {
  const K = DIRECTION_CONFIG.orbitKeys; const n = dense.length; if (n <= 2) return withSmoothTangents(dense);
  const cap = Math.max(2, Math.min(n, Math.max(K.minKeys, Math.ceil((sweepDeg / 360) * K.perTurn) + 2)));
  const pick = new Set<number>([0, n - 1]);
  const err = (at: (frame: number) => CameraPose, k: Keyframe) => {
    const q = at(k.frame); const v = k.value as CameraPose; const d = Math.max(1e-9, length(sub(v.position, v.target)));
    const dq = length(sub(q.position, q.target));
    return Math.max(length(sub(q.position, v.position)) / d, length(sub(q.target, v.target)) / d, (3 * Math.max(0, d - dq)) / d);
  };
  const build = (set: Set<number>) => withSmoothTangents(dense.filter((_, i) => set.has(i)), wrap);
  /** 키프레임 집합의 가장 어긋난 프레임과 그 어긋남 */
  const worstOf = (set: Set<number>) => { const keys = build(set); const ev = smoothEvaluator(keys); let worst = 0, at = -1; dense.forEach((k, i) => { if (set.has(i)) return; const e = err(ev, k); if (e > worst) { worst = e; at = i; } }); return { keys, worst, at }; };
  for (;;) {
    const w = worstOf(pick);
    if (pick.size >= cap || w.at < 0 || w.worst <= K.fitTolerance) {
      // 개수를 채운 뒤: 키프레임을 하나씩 빼고 가장 어긋난 곳에 다시 두어 최악의 어긋남이 줄면 그대로 (K.refinePasses번)
      let best = w;
      for (let pass = 0; pass < K.refinePasses && pick.size >= cap && wrap; pass++) {
        let moved = false;
        for (const j of [...pick].filter((i) => i !== 0 && i !== n - 1)) {
          const t = new Set(pick); t.delete(j); const a = worstOf(t); if (a.at < 0) continue; t.add(a.at); const b = worstOf(t);
          if (b.worst < best.worst - 1e-9) { pick.delete(j); pick.add(a.at); best = b; moved = true; }
        }
        if (!moved) break;
      }
      return best.keys;
    }
    pick.add(w.at);
  }
}
