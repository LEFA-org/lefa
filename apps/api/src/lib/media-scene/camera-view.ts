// Quick "Camera" 시점 계산 (편집기 D10 · CAM01~07): 사람이 정한 시작 · 끝 시점(CameraView — 방향 각 · 높이 · 크기 · 옮김 · 디테일)을 카메라 자세로, 자세를 시점 값으로.
// 순수 — evaluate steeredScene이 컷의 키프레임을 여기서 만든다 (미리보기 · 내보내기가 같은 길). 고치기 · 화면 읽기는 ./camera-view-edit
import { CAMERA_PATH_CONFIG, CAMERA_VIEW_CONFIG } from '../media-direction-config';
import { add, cameraAt, ease, fitToBox, lerp, lerpVec, length, projectBox, scale, sub, viewDir } from './camera';
import { normalizeYaw } from './direction';
import { CAMERA_TARGET, type Bounds, type Box, type CameraPose, type Easing, type Keyframe, type MediaAspect } from './schema';
import type { CameraView } from './camera-path-data';

/** 출력 화면 전체 (0..1) — 시점의 크기 · 점유율은 이것 기준 (사람이 보는 그대로) */
export const FULL_FRAME: Box = { x: 0, y: 0, w: 1, h: 1 };
const centerOf = (b: Box) => [b.x + b.w / 2, b.y + b.h / 2] as const;
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** 카메라가 모델 상자 안인지 — evaluate의 점검(cameraPathProblem · viewProblem)과 같은 여유(CAMERA_PATH_CONFIG.insideGapMm) */
export const insideBox = (p: readonly number[], b: Bounds) => { const g = CAMERA_PATH_CONFIG.insideGapMm; return p.every((x, k) => x > b.min[k]! - g && x < b.max[k]! + g); };

/** 화면 안으로: 상자가 화면에 들어갈 크기면 가장자리 여백(2%) 안쪽으로 옮겨야 하는 만큼 (들어갈 크기가 아니면 0) */
export function inwardNudge(b: Box): [number, number] {
  const m = 0.02;
  return [b.w <= 1 - 2 * m ? clamp(b.x, m, 1 - m - b.w) - b.x : 0, b.h <= 1 - 2 * m ? clamp(b.y, m, 1 - m - b.h) - b.y : 0];
}

/** 카메라 높이(도)를 바닥 높이 ~ 최대 사이로 (CAMERA_VIEW_CONFIG.height). 예전 프로젝트에 남은 바닥 밑 값(−8° 등)도 읽을 때 이 안으로 당긴다 */
export const clampHeightDeg = (deg: number): number => clamp(deg, CAMERA_VIEW_CONFIG.height.min, CAMERA_VIEW_CONFIG.height.max);

/** 자세의 방위각 · 고도 (도, 바라보는 점에서 카메라 쪽) · 거리 */
export function poseAngles(p: CameraPose): { az: number; el: number; dist: number } {
  const d = sub(p.position, p.target); const l = length(d);
  if (l < 1e-9) return { az: 0, el: 0, dist: 0 };
  return { az: (Math.atan2(d[0], d[2]) * 180) / Math.PI, el: (Math.asin(clamp(d[1] / l, -1, 1)) * 180) / Math.PI, dist: l };
}

/** 그 자세에서 맞출 것(fit)이 화면에서 차지하는 가로 · 세로 비율과 놓인 자리 (카메라 뒤 · 안이면 null) */
export function occupancy(p: CameraPose, fit: Bounds, aspect: MediaAspect): { w: number; h: number; box: Box } | null {
  const b = projectBox(p, fit, aspect);
  return b ? { w: b.w, h: b.h, box: b } : null;
}

/**
 * 자세 → 시점 값: 방향 각(정면 기준) · 높이 · 크기(가로 점유율) · 옮김(맞출 것의 가운데 − 자리 가운데). 자리(region)는 그 컷의 모델 자리 (글자를 피한 곳)
 */
export function readView(p: CameraPose, fit: Bounds, aspect: MediaAspect, front: number, region: Box): CameraView & { tall: number } {
  const { az, el } = poseAngles(p); const o = occupancy(p, fit, aspect);
  const [rx, ry] = centerOf(region); const [bx, by] = o ? centerOf(o.box) : [rx, ry];
  return { angleDeg: normalizeYaw(az - front), heightDeg: Math.round(el * 10) / 10, size: o?.w ?? 0, tall: o?.h ?? 0, pan: [bx - rx, by - ry] };
}

/**
 * 시점 → 자세: 정면 + 방향 각 · 높이에서, 맞출 것(fit — 모델 또는 디테일 묶음)이 화면 가로의 size를 차지하는 거리, 가운데는 자리 가운데 + 옮김.
 * 거리는 fitToBox(거리를 주면 가운데만 맞춘다)로 몇 번 고쳐 푼다 (가로 폭은 거리에 거의 반비례). 카메라는 늘 맞출 것의 경계구 밖 (fitToBox).
 * 맞출 것이 화면에 들어갈 크기면 가장자리 밖으로 나가지 않게 가운데를 안으로 당긴다 (Fill the frame · 옮기기가 모델을 자르지 않게)
 */
export function viewPose(v: CameraView, fit: Bounds, aspect: MediaAspect, front: number, fov: number, region: Box): CameraPose {
  const dir = viewDir(front + v.angleDeg, clampHeightDeg(v.heightDeg));
  const size = clamp(v.size, 0.01, 10);
  const [rx, ry] = centerOf(region);
  let cx = rx + (v.pan?.[0] ?? 0), cy = ry + (v.pan?.[1] ?? 0);
  const at = (x: number, y: number): Box => ({ x: x - 0.005, y: y - 0.005, w: 0.01, h: 0.01 });
  let d = fitToBox(fit, dir, fov, aspect, { fill: clamp(size, 0.05, 0.95), region: FULL_FRAME, reference: FULL_FRAME }).distance;
  let r = fitToBox(fit, dir, fov, aspect, { fill: 1, region: at(cx, cy), distance: d });
  for (let i = 0; i < 16 && r.box.w > 1e-6; i++) {
    const k = r.box.w / size; if (Math.abs(k - 1) < 1e-4) break;
    d *= clamp(k, 0.25, 4); r =fitToBox(fit, dir, fov, aspect, { fill: 1, region: at(cx, cy), distance: d });
    if (r.distance > d + 1e-6) break; // 경계구에 닿았다 (더 다가갈 수 없다)
  }
  // 화면 안으로 (들어갈 크기일 때만, 가장자리 여백 2%)
  const [nx, ny] = inwardNudge(r.box);
  if (Math.abs(nx) > 1e-6 || Math.abs(ny) > 1e-6) { cx += nx; cy += ny; r = fitToBox(fit, dir, fov, aspect, { fill: 1, region: at(cx, cy), distance: r.distance }); }
  return r.pose;
}

/**
 * Fill the frame의 크기: 맞출 것이 화면 가로 fillFrame.width 또는 세로 fillFrame.height에 먼저 닿는 가로 점유율 (키 큰 모델은 세로가 먼저).
 * 지금 자세의 가로 : 세로로 어림한 뒤 그 크기로 다시 재서 한 번 더 고친다
 */
export function fillFrameSize(v: CameraView, fit: Bounds, aspect: MediaAspect, front: number, fov: number, region: Box): number {
  const F = CAMERA_VIEW_CONFIG.fillFrame;
  let size = v.size;
  for (let i = 0; i < 3; i++) {
    const o = occupancy(viewPose({ ...v, size }, fit, aspect, front, fov, region), fit, aspect);
    if (!o || o.w < 1e-6 || o.h < 1e-6) break;
    const k = Math.min(F.width / o.w, F.height / o.h);
    size = size * k; if (Math.abs(k - 1) < 1e-3) break;
  }
  return size;
}

/**
 * 시작 · 끝 자세 사이의 키프레임: 방위각 · 고도 · 거리 · 바라보는 점 · FOV를 함께 옮긴다 (궤도를 따라 돈다 — 두 자세를 곧게 잇지 않는다).
 * 방위각은 가까운 쪽으로 돌고, 정반대(±180°)면 sweepHint(그 컷의 Auto가 돌던 쪽)로. 10°마다 키프레임, 전체 easing은 프레임 자리로 나눠 담는다 (camera.ts fittedKeyframes와 같은 방식)
 */
export function viewKeyframes(a: CameraPose, b: CameraPose, durationFrames: number, easing: Easing, sweepHint = 1): Keyframe[] {
  const last = Math.max(0, durationFrames - 1);
  const A = poseAngles(a), B = poseAngles(b);
  let dAz = normalizeYaw(B.az - A.az); if (Math.abs(Math.abs(dAz) - 180) < 1) dAz = Math.sign(sweepHint || 1) * 180;
  const pose = (p: number): CameraPose => {
    const target = lerpVec(a.target, b.target, p);
    return { position: add(target, scale(viewDir(A.az + dAz * p, lerp(A.el, B.el, p)), lerp(A.dist, B.dist, p))), target, fov: lerp(a.fov, b.fov, p) };
  };
  const kf = (frame: number, v: CameraPose, e: Easing): Keyframe => ({ targetId: CAMERA_TARGET, property: 'pose', frame, value: v, easing: e });
  if (last === 0) return [kf(0, pose(1), easing)];
  const turn = Math.max(Math.abs(dAz), Math.abs(B.el - A.el));
  const n = Math.min(Math.max(2, Math.ceil(turn / CAMERA_VIEW_CONFIG.keyEveryDeg) + 1), last + 1);
  if (n === 2) return [kf(0, pose(0), easing), kf(last, pose(1), easing)];
  const frameOf = (p: number) => { let lo = 0, hi = 1; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (ease(easing, m) < p) lo = m; else hi = m; } return Math.round(((lo + hi) / 2) * last); };
  const out: Keyframe[] = [];
  for (let i = 0; i < n; i++) {
    const p = i / (n - 1); const f = i === n - 1 ? last : frameOf(p);
    if (out.length && f <= out[out.length - 1]!.frame) { if (i < n - 1) continue; out.pop(); }
    out.push(kf(f, pose(p), 'linear'));
  }
  return out;
}

/** 키프레임의 처음 · 끝 자세 (없으면 null) */
export const endPoses = (keys: Keyframe[], durationFrames: number): [CameraPose, CameraPose] | null => {
  const a = cameraAt(keys, 0), b = cameraAt(keys, Math.max(0, durationFrames - 1));
  return a && b ? [a, b] : null;
};
