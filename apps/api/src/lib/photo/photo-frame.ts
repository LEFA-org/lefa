// 프레이밍 계산 (PM-02 · 03 · 04): 점 목록(모델 상자의 꼭짓점 · 윤곽)을 정해진 방향 · 시야각 · 프레임 비율에서 "각 변에 여백을 남기고" 화면에 맞추는 거리와 바라보는 점을 푼다.
// media-scene/camera의 fitToBox는 MediaAspect 4종과 안전영역(글자 자리)에 묶여 있어서 쓰지 않고, 임의 가로 / 세로 비율과 균일한 여백만 다루는 별도 구현이다 — 벡터 도우미만 공유한다.
// 좌표: 모델 공간 (mm, y 위). dir = 바라보는 점 → 카메라 쪽 단위 벡터. 카메라는 롤 0 (위 = 월드 y)을 가정하고 바라보는 점을 화면과 나란히만 옮긴다 (방향 · 시야각 유지)
import { add, cross, dot, length, normalize, scale, sub, viewDir } from '../media-scene/camera';
import type { Bounds, Vec3 } from '../media-scene/schema';

/** 모델이 실제로 닿는 점들: 윤곽(hull)이 있으면 그것, 없으면 상자 여덟 꼭짓점. 바닥 · 그림자 · 선택 윤곽은 넣지 않는다 (PRD §2.1-4) */
export function modelPoints(b: Bounds): Vec3[] {
  if (b.hull?.length) return b.hull;
  const out: Vec3[] = [];
  for (const x of [b.min[0], b.max[0]]) for (const y of [b.min[1], b.max[1]]) for (const z of [b.min[2], b.max[2]]) out.push([x, y, z]);
  return out;
}
export const centerOf = (pts: readonly Vec3[]): Vec3 => {
  const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of pts) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i]!, p[i]!); hi[i] = Math.max(hi[i]!, p[i]!); }
  return [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
};
/** 점들을 감싸는 구의 반지름 (중심 기준) */
const radiusOf = (pts: readonly Vec3[], c: Vec3) => Math.max(1e-6, ...pts.map((p) => length(sub(p, c))));

/** 카메라 기준 축: f = 앞(= -dir), r = 오른쪽, u = 위. 똑바로 위 · 아래에서 보면 r = +x (media-scene/camera basis와 같다) */
export function frameBasis(dir: Vec3): { f: Vec3; r: Vec3; u: Vec3 } {
  const f = scale(normalize(dir), -1);
  let r = cross(f, [0, 1, 0]); r = length(r) < 1e-6 ? [1, 0, 0] : normalize(r);
  return { f, r, u: cross(r, f) };
}

/** 가장자리에서 남은 여백 (프레임 변 길이의 비율): 가장 좁은 쪽이 min */
export type Margins = { left: number; right: number; top: number; bottom: number; min: number };
export type Fit = { position: Vec3; target: Vec3; distance: number; margins: Margins };
export type OrthoFit = { position: Vec3; target: Vec3; distance: number; height: number; margins: Margins };

const marginsOf = (xs: number[], ys: number[]): Margins => {
  const left = (1 + Math.min(...xs)) / 2, right = (1 - Math.max(...xs)) / 2, bottom = (1 + Math.min(...ys)) / 2, top = (1 - Math.max(...ys)) / 2;
  return { left, right, top, bottom, min: Math.min(left, right, top, bottom) };
};

/** minimize over s of max_i |a_i - s| / z_i (볼록 → 삼분 탐색). 반환: [최솟값, s] */
function minimax(a: number[], z: number[]): [number, number] {
  let lo = Math.min(...a), hi = Math.max(...a);
  const f = (s: number) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i]! - s) / z[i]!); return m; };
  for (let k = 0; k < 60; k++) { const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3; if (f(m1) < f(m2)) hi = m2; else lo = m1; }
  const s = (lo + hi) / 2; return [f(s), s];
}

export type FitOptions = {
  points: readonly Vec3[];
  /** 바라보는 점 → 카메라 쪽 (단위 벡터가 아니어도 된다) */
  dir: Vec3;
  /** 가로 / 세로 */
  ratio: number;
  /** 각 변에 남길 여백 (프레임 변의 비율, 0 .. 0.45) */
  margin: number;
  /** 점들의 가운데 (기본: 점들 상자의 가운데) — 이 점을 화면 가운데로 맞춘다 */
  center?: Vec3;
  /** 이 거리보다는 멀리 (접사가 너무 붙지 않게) */
  minDistance?: number;
};

/** 원근 맞춤: 세로 시야각 fovDeg에서 점들이 여백 안쪽에 다 들어오는 가장 가까운 거리 + 화면 가운데로 옮긴 바라보는 점. 카메라는 늘 점들의 경계구 밖 */
export function fitPerspective(o: FitOptions & { fovDeg: number }): Fit {
  const dir = normalize(o.dir); const { f, r, u } = frameBasis(dir);
  const C = o.center ?? centerOf(o.points);
  const tv = Math.tan((o.fovDeg * Math.PI) / 360), th = tv * o.ratio, L = 1 - 2 * Math.min(0.45, Math.max(0, o.margin));
  const rel = o.points.map((p) => sub(p, C));
  const a = rel.map((v) => dot(v, r)), b = rel.map((v) => dot(v, u)), w = rel.map((v) => dot(v, f));
  const dMin = Math.max(...w.map((x) => -x)) + 1e-6; // 모든 점이 카메라 앞 (z > 0)
  const solve = (d: number) => { const z = w.map((x) => x + d); const [mx, sx] = minimax(a, z), [my, sy] = minimax(b, z); return { worst: Math.max(mx / th, my / tv), sx, sy, z }; };
  let lo = dMin, hi = dMin + radiusOf(o.points, C) * 1e4 + 1;
  for (let k = 0; k < 80; k++) { const mid = (lo + hi) / 2; if (solve(mid).worst > L) lo = mid; else hi = mid; }
  const distance = Math.max(hi, o.minDistance ?? 0);
  const s = solve(distance);
  const target = add(add(C, scale(r, s.sx)), scale(u, s.sy));
  const xs = a.map((v, i) => (v - s.sx) / s.z[i]! / th), ys = b.map((v, i) => (v - s.sy) / s.z[i]! / tv);
  return { position: add(target, scale(dir, distance)), target, distance, margins: marginsOf(xs, ys) };
}

/** 직교 맞춤: 점들이 여백 안쪽에 다 들어오는 보이는 세로 길이(mm). 카메라는 경계구 밖 (거리는 보이는 크기에 영향이 없다) */
export function fitOrthographic(o: FitOptions): OrthoFit {
  const dir = normalize(o.dir); const { r, u } = frameBasis(dir);
  const C = o.center ?? centerOf(o.points);
  const L = 1 - 2 * Math.min(0.45, Math.max(0, o.margin));
  const rel = o.points.map((p) => sub(p, C));
  const a = rel.map((v) => dot(v, r)), b = rel.map((v) => dot(v, u));
  const sx = (Math.min(...a) + Math.max(...a)) / 2, sy = (Math.min(...b) + Math.max(...b)) / 2;
  const w = Math.max(...a) - Math.min(...a), h = Math.max(...b) - Math.min(...b);
  const height = Math.max(h / L, w / L / o.ratio, 1e-3);
  const target = add(add(C, scale(r, sx)), scale(u, sy));
  const distance = Math.max(o.minDistance ?? 0, radiusOf(o.points, C) * 3);
  const xs = a.map((v) => (v - sx) / (height * o.ratio / 2)), ys = b.map((v) => (v - sy) / (height / 2));
  return { position: add(target, scale(dir, distance)), target, distance, height, margins: marginsOf(xs, ys) };
}

/** 방위(도, 0 = +z, +는 +x) · 고도(도) → 바라보는 점에서 카메라 쪽 방향 */
export const dirOf = (azDeg: number, elDeg: number): Vec3 => viewDir(azDeg, elDeg);
/** 방향 → [방위, 고도] (도) */
export function anglesOf(dir: Vec3): { azDeg: number; elDeg: number } {
  const d = normalize(dir);
  return { azDeg: (Math.atan2(d[0], d[2]) * 180) / Math.PI, elDeg: (Math.asin(Math.max(-1, Math.min(1, d[1]))) * 180) / Math.PI };
}
/** 두 방향 사이 각 (도) */
export const angleBetween = (a: Vec3, b: Vec3): number => (Math.acos(Math.max(-1, Math.min(1, dot(normalize(a), normalize(b))))) * 180) / Math.PI;

/** 카메라가 점들을 화면 안에 담는지와 가장자리 여백 (원근, 롤 0). 후보 검증 · 테스트 · "잘림" 경고에 쓴다. 점이 카메라 뒤면 inView false */
export function marginsPerspective(position: Vec3, target: Vec3, fovDeg: number, ratio: number, pts: readonly Vec3[]): Margins & { inView: boolean } {
  const { f, r, u } = frameBasis(sub(position, target));
  const tv = Math.tan((fovDeg * Math.PI) / 360), th = tv * ratio;
  const xs: number[] = [], ys: number[] = []; let behind = false;
  for (const p of pts) { const v = sub(p, position); const z = dot(v, f); if (z <= 1e-9) { behind = true; continue; } xs.push(dot(v, r) / z / th); ys.push(dot(v, u) / z / tv); }
  if (behind || !xs.length) return { left: -1, right: -1, top: -1, bottom: -1, min: -1, inView: false };
  const m = marginsOf(xs, ys); return { ...m, inView: m.min >= -1e-9 };
}
/** 직교 카메라의 같은 점검 (height = 보이는 세로 길이) */
export function marginsOrthographic(position: Vec3, target: Vec3, height: number, ratio: number, pts: readonly Vec3[]): Margins & { inView: boolean } {
  const { r, u } = frameBasis(sub(position, target));
  const xs = pts.map((p) => dot(sub(p, target), r) / (height * ratio / 2)), ys = pts.map((p) => dot(sub(p, target), u) / (height / 2));
  const m = marginsOf(xs, ys); return { ...m, inView: m.min >= -1e-9 };
}
