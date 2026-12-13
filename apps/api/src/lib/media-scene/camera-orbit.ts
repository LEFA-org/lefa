// Quick "Camera" 직접 조작의 계산 — three.js OrbitControls와 같은 몸짓: 맞출 것(모델 또는 고른 디테일)의 가운데를 반지름 그대로 돌고(끌기: 가로 · 세로 같은 속도),
// 휠 · 핀치는 반지름, 오른쪽 끌기 · Shift + 끌기 · 두 손가락은 화면과 나란히 옮기기, 놓은 뒤에도 남은 움직임이 서서히 멎는다 (damping).
// 순수 — 화면(CameraStage)이 포인터 · 휠 · 키를 아래 "움직임"으로 모으고, 프레임마다 dampen으로 덜어 OrbitState에 더한 뒤 orbitView를 CameraView(저장 모양)로 쓴다.
// 저장은 그대로 CameraView (방향 각 · 높이 · 크기(가로 점유율) · 옮김) — 거리(반지름)는 저장하지 않고, 시점을 읽을 때 viewPose가 푼 거리에서 다시 시작한다
import { CAMERA_ORBIT_CONFIG, CAMERA_VIEW_CONFIG } from '../media-direction-config';
import { fitToBox, length, sub, viewDir } from './camera';
import type { CameraView } from './camera-path-data';
import { clampHeightDeg, inwardNudge, insideBox, viewPose } from './camera-view';
import type { Bounds, Box, MediaAspect } from './schema';

const C = CAMERA_VIEW_CONFIG, O = CAMERA_ORBIT_CONFIG;
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const center = (b: Box) => [b.x + b.w / 2, b.y + b.h / 2] as const;
/** 화면 한 점(0..1)을 가운데로 하는 아주 작은 자리 (viewPose와 같은 방법 — 맞출 것의 가운데가 그 점에 오게) */
const spot = (x: number, y: number): Box => ({ x: x - 0.005, y: y - 0.005, w: 0.01, h: 0.01 });

/** 한 번의 몸짓 동안 바뀌지 않는 것: 맞출 것 · 모델 전체 · 비율 · 정면 · 시야각 · 모델 자리 (camera-view-edit orbitBase가 시점에서 읽는다) */
export type OrbitBase = { fit: Bounds; whole: Bounds; aspect: MediaAspect; front: number; fov: number; region: Box };
/** 카메라 자리: 정면 기준 방위각(도, 오른쪽 +, 감기지 않는다) · 높이(도) · 맞출 것에서 카메라까지 거리(mm) · 옮김(화면 비율, 모델 자리 가운데 기준) */
export type OrbitState = { az: number; el: number; radius: number; pan: [number, number] };
/** 아직 반영하지 않은 움직임 (OrbitControls의 sphericalDelta · scale · panOffset): 방위각 · 높이(도) · 반지름(ln 배율, 음수 = 가까이) · 옮김(화면 비율) */
export type OrbitPending = { az: number; el: number; zoom: number; pan: [number, number] };
export const NO_MOVE: OrbitPending = { az: 0, el: 0, zoom: 0, pan: [0, 0] };

/** 저장된(또는 Auto에서 읽은) 시점에서 출발: 거리는 그 크기가 되는 viewPose의 거리 */
export function orbitStateOf(base: OrbitBase, v: CameraView): OrbitState {
  const p = viewPose(v, base.fit, base.aspect, base.front, base.fov, base.region);
  return { az: v.angleDeg, el: clampHeightDeg(v.heightDeg), radius: length(sub(p.position, p.target)), pan: [v.pan?.[0] ?? 0, v.pan?.[1] ?? 0] };
}

/** 상태에 움직임을 더한다 */
export const orbitAdd = (st: OrbitState, m: OrbitPending): OrbitState => ({ az: st.az + m.az, el: st.el + m.el, radius: st.radius * Math.exp(m.zoom), pan: [st.pan[0] + m.pan[0], st.pan[1] + m.pan[1]] });
export const orbitSum = (a: OrbitPending, b: OrbitPending): OrbitPending => ({ az: a.az + b.az, el: a.el + b.el, zoom: a.zoom + b.zoom, pan: [a.pan[0] + b.pan[0], a.pan[1] + b.pan[1]] });

/**
 * 상태 → 저장할 시점. 한계는 모두 여기서 맞춘다 (돌려주는 상태가 실제로 놓인 자리 — 화면은 이것으로 이어 간다):
 *  - 높이는 바닥 높이 ~ 최대 (CAMERA_VIEW_CONFIG.height), 옮김은 panMax, 크기는 size 범위 — 한계에서 멈춘다 (한계 밖으로 쌓이지 않는다)
 *  - 카메라는 맞출 것의 경계구 안으로 못 들어가고 (fitToBox), 모델 상자 안이면 밖으로 밀려난다
 *  - 모델이 화면에 들어갈 크기면 가장자리 밖으로 나가지 않는다 (viewPose와 같은 여백)
 */
export function orbitView(base: OrbitBase, st: OrbitState): { view: Required<Pick<CameraView, 'angleDeg' | 'heightDeg' | 'size' | 'pan'>>; state: OrbitState } {
  const el = clamp(st.el, C.height.min, C.height.max);
  let pan: [number, number] = [clamp(st.pan[0], -C.panMax, C.panMax), clamp(st.pan[1], -C.panMax, C.panMax)];
  const [rx, ry] = center(base.region);
  const dir = viewDir(base.front + st.az, el);
  const solve = (radius: number, p: readonly [number, number]) => fitToBox(base.fit, dir, base.fov, base.aspect, { fill: 1, region: spot(rx + p[0], ry + p[1]), distance: radius });
  let r = solve(st.radius, pan); let radius = r.distance;
  if (insideBox(r.pose.position, base.whole)) {
    // 모델 속으로 들어가려 하면 밖으로 밀어낸다 (안인 거리에서 밖인 거리를 찾아 그 사이를 반으로 좁힌다)
    let lo = radius, hi = radius * 1.5 + 1;
    for (let i = 0; i < 16 && insideBox(solve(hi, pan).pose.position, base.whole); i++) { lo = hi; hi *= 1.6; }
    for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (insideBox(solve(m, pan).pose.position, base.whole)) lo = m; else hi = m; }
    radius = hi; r = solve(radius, pan);
  }
  const [nx, ny] = inwardNudge(r.box);
  if (Math.abs(nx) > 1e-6 || Math.abs(ny) > 1e-6) { pan = [pan[0] + nx, pan[1] + ny]; r = solve(radius, pan); }
  let size = r.box.w;
  if (size < C.size.min || size > C.size.max) {
    // 크기 한계: 한계 크기가 되는 거리로 되돌린다 (이어지는 몸짓은 이 거리에서)
    size = clamp(size, C.size.min, C.size.max);
    const p = viewPose({ angleDeg: st.az, heightDeg: el, size, pan }, base.fit, base.aspect, base.front, base.fov, base.region);
    radius = length(sub(p.position, p.target));
  }
  return { view: { angleDeg: st.az, heightDeg: el, size, pan }, state: { az: st.az, el, radius, pan } };
}

// ── 움직임 모으기 (OrbitControls의 rotateLeft · rotateUp · dolly · pan) ──

/** 끌기 dx · dy(px) → 돈다. 미리보기 높이(px)만큼 끌면 rotateDegPerHeight (가로 · 세로 같은 속도). 오른쪽으로 끌면 카메라가 왼쪽으로 돌아 모델이 손을 따라 돈다, 아래로 끌면 카메라가 올라간다 */
export function rotateMove(dx: number, dy: number, heightPx: number): OrbitPending {
  const k = O.rotateDegPerHeight / Math.max(1, heightPx);
  return { az: -dx * k, el: dy * k, zoom: 0, pan: [0, 0] };
}
/** 화면과 나란히 옮기기: 끈 만큼 모델이 따라온다 (화면 비율) */
export const panMove = (dxFrac: number, dyFrac: number): OrbitPending => ({ az: 0, el: 0, zoom: 0, pan: [dxFrac, dyFrac] });
/** 휠 deltaY(px)(위로 굴리면 음수 = 가까이) → 반지름 ln 배율. 휠 100px = zoomBase, ctrl + 휠(트랙패드 벌리기)은 pinchBoost배 */
export const wheelMove = (deltaPx: number, ctrl = false): OrbitPending => ({ az: 0, el: 0, zoom: (deltaPx / 100) * (ctrl ? O.pinchBoost : 1) * -Math.log(O.zoomBase), pan: [0, 0] });
/** 두 손가락 사이가 prev에서 now(px)로 — 벌리면 가까이 */
export const pinchMove = (now: number, prev: number): OrbitPending => ({ az: 0, el: 0, zoom: now > 0 && prev > 0 ? -Math.log(now / prev) : 0, pan: [0, 0] });

/** 키: 화살표 = 돌리기 (Shift = 옮기기), + · = · − · _ = 가까이 · 멀리. 그 밖의 키는 null */
export function keyMove(key: string, shift: boolean): OrbitPending | null {
  const K = O.key;
  if (key === '+' || key === '=') return { ...NO_MOVE, zoom: Math.log(K.zoom) };
  if (key === '-' || key === '_') return { ...NO_MOVE, zoom: -Math.log(K.zoom) };
  const d = key === 'ArrowLeft' ? [-1, 0] : key === 'ArrowRight' ? [1, 0] : key === 'ArrowUp' ? [0, -1] : key === 'ArrowDown' ? [0, 1] : null;
  if (!d) return null;
  // 오른쪽 화살표 = 오른쪽으로 끈 것 (rotateMove와 같은 방향)
  return shift ? panMove(d[0]! * K.pan, d[1]! * K.pan) : { ...NO_MOVE, az: -d[0]! * K.turnDeg, el: d[1]! * K.turnDeg };
}

// ── 관성 (damping) ──
const FRAME_MS = 1000 / 60;
/**
 * 남은 움직임에서 이번 프레임에 반영할 몫 (OrbitControls: 매 update마다 남은 것의 dampingFactor만큼 반영하고 줄인다). 프레임 속도와 상관없이 같은 시간에 같은 만큼 —
 * factor는 1/60초 기준이고 dt(ms)만큼 지나면 1 − (1 − factor)^(dt/16.7). factor 1 이상이면 전부 (관성 없음). step + rest = 남은 움직임
 */
export function dampen(m: OrbitPending, dtMs: number, factor: number = O.damping): { step: OrbitPending; rest: OrbitPending } {
  const k = factor >= 1 ? 1 : clamp(1 - Math.pow(1 - Math.max(0, factor), Math.max(0, dtMs) / FRAME_MS), 0, 1);
  const step: OrbitPending = { az: m.az * k, el: m.el * k, zoom: m.zoom * k, pan: [m.pan[0] * k, m.pan[1] * k] };
  const rest: OrbitPending = { az: m.az - step.az, el: m.el - step.el, zoom: m.zoom - step.zoom, pan: [m.pan[0] - step.pan[0], m.pan[1] - step.pan[1]] };
  return { step, rest };
}
/** 남은 움직임이 눈에 안 띄게 작은가 (멈춰도 되는가) */
export const orbitRested = (m: OrbitPending): boolean => {
  const R = O.rest;
  return Math.abs(m.az) < R.deg && Math.abs(m.el) < R.deg && Math.abs(m.zoom) < R.ln && Math.abs(m.pan[0]) < R.pan && Math.abs(m.pan[1]) < R.pan;
};
