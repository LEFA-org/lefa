// Quick "Camera" 직접 조작 (media-scene/camera-orbit · camera-view-edit orbitStart): three.js OrbitControls와 같은 몸짓의 계산 — 순수, DB 없음.
// 반지름이 그대로인 채 도는 것, 가로 · 세로 같은 속도, 높이 · 옮김 · 크기 한계, 모델 속으로 못 들어가기, 시점(CameraView)으로 저장했다 다시 읽기, 관성(damping) · 휠 · 핀치 · 키
import { describe, expect, it } from 'vitest';
import { CAMERA_ORBIT_CONFIG, CAMERA_VIEW_CONFIG } from '../src/lib/media-direction-config';
import {
  NO_MOVE, buildProjectFromTemplate, cameraCutState, dampen, insideBox, keyMove, modelInfoOf, orbitAdd, orbitRested, orbitStart, orbitStateOf, orbitSum, orbitView, panMove, pinchMove,
  projectBox, rotateMove, safeZoneRect, setCameraView, sortedScenes, validateSnapshot, viewNow, viewPose, viewPoseOf, wheelMove, withSilhouette,
  type Bounds, type ModelInfo, type ModelInstanceInfo, type OrbitBase, type OrbitPending, type ProjectSnapshot,
} from '../src/lib/media-scene';

const must = (r: { ok: true; snapshot: ProjectSnapshot } | { ok: false; reason: string }) => { if (!r.ok) throw new Error(r.reason); return r.snapshot; };
const at = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];

/** 부품을 상자 안에 고르게 놓은 합성 모델 (w × h × d mm, 바닥 y = 0) */
function boxModel(w: number, h: number, d: number): ModelInfo {
  const list: ModelInstanceInfo[] = []; const vis: Record<string, number> = {};
  for (let i = 0; i < 420; i++) {
    const u = (i % 7) / 6, v = Math.floor(i / 7) / 59, q = (i % 5) / 4;
    list.push({ id: String(i), submodel: 1 + (i % 4), color: i % 3 ? 71 : 4, part: 0, step: 1 + Math.floor(i / 55), transform: at(-w / 2 + u * w, v * h, -d / 2 + q * d) });
    vis[String(i)] = 0.3 + (i % 10) / 15;
  }
  const b = withSilhouette({ min: [-w / 2, 0, -d / 2], max: [w / 2, h, d / 2] }, list);
  return modelInfoOf(b, list, {
    colors: [{ code: 71, name: 'Light Bluish Grey', rgb: '#A0A5A9' }, { code: 4, name: 'Red', rgb: '#C91A09' }],
    submodels: [0, 1, 2, 3, 4].map((id) => ({ id, name: id ? `Robot - part${id}` : 'Robot.ldr' })), visibility: vis,
  });
}
/** 자동차처럼 앞에서 보면 좁고 옆에서 보면 긴 모델 */
const car = boxModel(300, 140, 120);
const build = (m: ModelInfo) => buildProjectFromTemplate('hero-reveal', { aspect: '9:16', hasModel: true, model: m, title: 'Car', creator: 'mira', partCount: m.instances.length, hasBuildSteps: true }).snapshot;
const cutOf = (s: ProjectSnapshot) => sortedScenes(s.scenes).filter((x) => x.kind === 'model')[0]!;
const dist = (p: { position: readonly number[]; target: readonly number[] }) => Math.hypot(p.position[0]! - p.target[0]!, p.position[1]! - p.target[1]!, p.position[2]! - p.target[2]!);

const s0 = build(car); const id0 = cutOf(s0).id; const B = car.bounds;
const start = orbitStart(s0, id0, 'start', B)!;

describe('camera orbit: starting a gesture', () => {
  it('starts from the picture on screen: the view it rebuilds is the one shown (Auto too)', () => {
    const now = viewNow(s0, id0, 'start', B)!;
    const out = orbitView(start.base, start.state);
    expect(out.view.angleDeg).toBeCloseTo(now.angleDeg, 5); expect(out.view.heightDeg).toBeCloseTo(now.heightDeg, 5);
    expect(out.view.size).toBeCloseTo(now.size, 2);
    expect(out.view.pan[0]).toBeCloseTo(now.pan![0], 2); expect(out.view.pan[1]).toBeCloseTo(now.pan![1], 2);
    // 거리 = 그 시점을 그리는 카메라가 모델 가운데 쪽 바라보는 점에서 떨어진 거리
    expect(start.state.radius).toBeCloseTo(dist(viewPoseOf(s0, id0, 'start', B)!), 1);
  });

  it('a cut that is not a 3D model cut has nothing to orbit', () => {
    expect(orbitStart(s0, 'nope', 'start', B)).toBeNull();
    const photo = sortedScenes(s0.scenes).find((x) => x.kind !== 'model');
    if (photo) expect(orbitStart(s0, photo.id, 'start', B)).toBeNull();
  });
});

describe('camera orbit: a real orbit — the radius stays while the model turns', () => {
  it('turning 90° keeps the camera distance, and the model fills a different share of the width (it is not held at one size)', () => {
    const turned = orbitView(start.base, orbitAdd(start.state, { ...NO_MOVE, az: 90 }));
    expect(turned.state.radius).toBeCloseTo(start.state.radius, 6);
    // 저장했다가 다시 그린 카메라도 같은 거리
    const set = must(setCameraView(s0, id0, 'start', turned.view, B));
    expect(Math.abs(dist(viewPoseOf(set, id0, 'start', B)!) / start.state.radius - 1)).toBeLessThan(0.01); // 크기 0.001 · 각 0.1° 반올림 안
    // 앞에서는 좁고 옆에서는 넓다 — 예전처럼 같은 크기로 붙잡으면 카메라가 오락가락한다
    expect(Math.abs(turned.view.size - orbitView(start.base, start.state).view.size)).toBeGreaterThan(0.1);
  });

  it('a stored view read back gives the same orbit position (save → read round trip to CameraPath)', () => {
    const moved = orbitView(start.base, orbitAdd(start.state, { az: -37, el: 14, zoom: Math.log(0.8), pan: [0.04, -0.03] }));
    const set = must(setCameraView(s0, id0, 'start', moved.view, B));
    expect(validateSnapshot(set).ok).toBe(true);
    const path = set.scenes.find((x) => x.id === id0)!.cameraTrack.options.path!;
    expect(path.start!.angleDeg).toBeCloseTo(moved.state.az, 0); expect(path.start!.heightDeg).toBeCloseTo(moved.state.el, 0);
    expect(path.end).toBeUndefined();
    const again = orbitStart(set, id0, 'start', B)!;
    expect(again.state.az).toBeCloseTo(moved.state.az, 0); expect(again.state.el).toBeCloseTo(moved.state.el, 0);
    expect(again.state.radius / moved.state.radius).toBeCloseTo(1, 1);
    expect(again.state.pan[0]).toBeCloseTo(moved.state.pan[0], 2); expect(again.state.pan[1]).toBeCloseTo(moved.state.pan[1], 2);
    // 정한 시점은 Needs a look이 아니라 Custom
    expect(cameraCutState(set, id0, B)!.state).toBe('custom');
  });

  it('turning all the way around and a little more lands on the same side (the angle wraps in the saved view, not in the gesture)', () => {
    const full = orbitView(start.base, orbitAdd(start.state, { ...NO_MOVE, az: 360 + 20 }));
    expect(full.state.az).toBeCloseTo(start.state.az + 380, 6); // 몸짓 안에서는 이어서 센다 (끝에서 훌쩍 뒤집히지 않게)
    const set = must(setCameraView(s0, id0, 'start', full.view, B));
    expect(set.scenes.find((x) => x.id === id0)!.cameraTrack.options.path!.start!.angleDeg).toBeCloseTo(((start.state.az + 20 + 540) % 360) - 180, 0);
  });
});

describe('camera orbit: dragging', () => {
  it('turns at the same speed across and up the preview, 360° per preview height', () => {
    const a = rotateMove(100, 0, 600), b = rotateMove(0, 100, 600);
    expect(Math.abs(a.az)).toBeCloseTo(Math.abs(b.el), 9);
    expect(Math.abs(a.az)).toBeCloseTo((100 / 600) * CAMERA_ORBIT_CONFIG.rotateDegPerHeight, 9);
    expect(rotateMove(0, 600, 600).el).toBeCloseTo(CAMERA_ORBIT_CONFIG.rotateDegPerHeight, 9);
  });

  it('dragging right turns the model with the hand (the camera goes left: smaller angle); dragging down raises the camera', () => {
    expect(rotateMove(40, 0, 600).az).toBeLessThan(0);
    expect(rotateMove(0, 40, 600).el).toBeGreaterThan(0);
  });

  it('the camera stops at the floor and at the top: no flip over the pole, and a pull past the floor does not need undoing first', () => {
    const lo = orbitView(start.base, orbitAdd(start.state, { ...NO_MOVE, el: -500 }));
    expect(lo.view.heightDeg).toBe(CAMERA_VIEW_CONFIG.height.min); expect(lo.state.el).toBe(CAMERA_VIEW_CONFIG.height.min);
    const hi = orbitView(start.base, orbitAdd(start.state, { ...NO_MOVE, el: 500 }));
    expect(hi.view.heightDeg).toBe(CAMERA_VIEW_CONFIG.height.max);
    // 바닥에 닿은 채 끈 만큼은 쌓이지 않아서 되돌리면 바로 올라온다
    const up = orbitView(start.base, orbitAdd(lo.state, { ...NO_MOVE, el: 5 }));
    expect(up.state.el).toBeCloseTo(CAMERA_VIEW_CONFIG.height.min + 5, 6);
    // 높이는 바닥 아래로 가지 않는다 — 카메라 위치도 모델 바닥 위
    expect(viewPose({ ...lo.view }, start.base.fit, '9:16', start.base.front, start.base.fov, start.base.region).position[1]).toBeGreaterThanOrEqual(B.min[1] - 1e-6);
  });
});

describe('camera orbit: zoom (wheel · pinch · keys)', () => {
  it('scrolling up goes closer, down goes farther, 100px = 0.95 (OrbitControls); ctrl+wheel (trackpad pinch) is ten times that', () => {
    expect(wheelMove(-100).zoom).toBeCloseTo(Math.log(CAMERA_ORBIT_CONFIG.zoomBase), 9);
    expect(wheelMove(100).zoom).toBeCloseTo(-Math.log(CAMERA_ORBIT_CONFIG.zoomBase), 9);
    expect(wheelMove(-10, true).zoom).toBeCloseTo(wheelMove(-100).zoom, 9);
    const closer = orbitAdd(start.state, wheelMove(-100));
    expect(closer.radius / start.state.radius).toBeCloseTo(CAMERA_ORBIT_CONFIG.zoomBase, 9);
  });

  it('spreading two fingers goes closer, pinching goes farther, the same amount back and forth', () => {
    expect(pinchMove(200, 100).zoom).toBeLessThan(0); expect(pinchMove(100, 200).zoom).toBeGreaterThan(0);
    expect(pinchMove(200, 100).zoom).toBeCloseTo(-pinchMove(100, 200).zoom, 9);
    expect(pinchMove(0, 100).zoom).toBe(0);
    expect(orbitAdd(start.state, pinchMove(150, 100)).radius).toBeCloseTo(start.state.radius * (100 / 150), 6);
  });

  it('zooming out stops where the model is the smallest the camera allows, and zooming in never enters the model', () => {
    const far = orbitView(start.base, orbitAdd(start.state, { ...NO_MOVE, zoom: 5 }));
    expect(far.view.size).toBeCloseTo(CAMERA_VIEW_CONFIG.size.min, 6);
    // 멈춘 거리에서 다시 가까이 가면 바로 움직인다 (한계 밖으로 쌓이지 않는다)
    const back = orbitView(start.base, orbitAdd(far.state, { ...NO_MOVE, zoom: Math.log(0.9) }));
    expect(back.view.size).toBeGreaterThan(far.view.size);
    const near = orbitView(start.base, orbitAdd(start.state, { ...NO_MOVE, zoom: -6 }));
    expect(near.view.size).toBeLessThanOrEqual(CAMERA_VIEW_CONFIG.size.max + 1e-9);
    const set = must(setCameraView(s0, id0, 'start', near.view, B));
    expect(insideBox(viewPoseOf(set, id0, 'start', B)!.position, B)).toBe(false);
    expect(cameraCutState(set, id0, B)!.state).toBe('custom');
  });

  it('keeps the camera out of the model when the thing it orbits sits inside it (a detail): it slides out instead of passing through', () => {
    // 모델 한가운데의 작은 상자(디테일)를 맞추는 시점
    const detail: Bounds = { min: [-20, 40, -20], max: [20, 80, 20] };
    const base: OrbitBase = { ...start.base, fit: detail, whole: B };
    const st = orbitStateOf(base, { angleDeg: 30, heightDeg: 10, size: 0.6 });
    const pushed = orbitView(base, { ...st, radius: 40 });
    const p = viewPose({ ...pushed.view }, detail, '9:16', base.front, base.fov, base.region);
    expect(insideBox(p.position, B)).toBe(false);
    expect(pushed.state.radius).toBeGreaterThan(40);
    // 밖으로 나온 자리는 그대로 이어진다 (다음 프레임에 다시 밀려나지 않는다)
    expect(orbitView(base, pushed.state).state.radius).toBeCloseTo(pushed.state.radius, 3);
  });
});

describe('camera orbit: moving (right-drag · Shift+drag · two fingers)', () => {
  it('follows the pointer by the same share of the frame, and stops at panMax when the model does not fit the frame', () => {
    const big = orbitAdd(start.state, { ...NO_MOVE, zoom: -2 });
    const a = orbitView(start.base, orbitAdd(big, panMove(0.1, -0.05)));
    const z = orbitView(start.base, big);
    if (z.view.size > 0.96) { expect(a.view.pan[0] - z.view.pan[0]).toBeCloseTo(0.1, 5); expect(a.view.pan[1] - z.view.pan[1]).toBeCloseTo(-0.05, 5); }
    const far = orbitView(start.base, orbitAdd(big, panMove(3, -3)));
    expect(Math.abs(far.view.pan[0])).toBeLessThanOrEqual(CAMERA_VIEW_CONFIG.panMax + 1e-9);
    expect(Math.abs(far.view.pan[1])).toBeLessThanOrEqual(CAMERA_VIEW_CONFIG.panMax + 1e-9);
  });

  it('a model that fits the frame cannot be dragged out of it, and a drag past that does not pile up', () => {
    const small = orbitAdd(start.state, { ...NO_MOVE, zoom: Math.log(1.6) });
    const out = orbitView(start.base, orbitAdd(small, panMove(0.35, 0.35)));
    const set = must(setCameraView(s0, id0, 'start', out.view, B));
    const box = projectBox(viewPoseOf(set, id0, 'start', B)!, B, '9:16')!;
    expect(box.x).toBeGreaterThanOrEqual(0.019); expect(box.x + box.w).toBeLessThanOrEqual(0.981);
    expect(box.y).toBeGreaterThanOrEqual(0.019); expect(box.y + box.h).toBeLessThanOrEqual(0.981);
    // 되돌리는 끌기는 바로 반대로 움직인다
    const back = orbitView(start.base, orbitAdd(out.state, panMove(-0.02, 0)));
    expect(back.state.pan[0]).toBeCloseTo(out.state.pan[0] - 0.02, 6);
  });
});

describe('camera orbit: damping (the movement keeps going after you let go, then settles)', () => {
  const total: OrbitPending = { az: -40, el: 12, zoom: -0.3, pan: [0.08, -0.05] };
  const add = (a: OrbitPending, b: OrbitPending) => orbitSum(a, b);

  it('hands out a share of what is left each frame and never loses any: step + rest = the pending movement', () => {
    const { step, rest } = dampen(total, 16.7, 0.1);
    expect(add(step, rest)).toEqual({ az: total.az, el: total.el, zoom: total.zoom, pan: [total.pan[0], total.pan[1]] });
    expect(step.az / total.az).toBeCloseTo(0.1, 2);
    expect(step.az).toBeLessThan(0); expect(rest.az).toBeLessThan(0); // 같은 방향으로 줄어든다
  });

  it('is the same at 30, 60 or 144 frames a second: the same time hands out the same amount', () => {
    const run = (ms: number, n: number) => { let rest = total; let got = NO_MOVE; for (let i = 0; i < n; i++) { const d = dampen(rest, ms, 0.1); got = add(got, d.step); rest = d.rest; } return got; };
    const a = run(1000 / 30, 15), b = run(1000 / 60, 30), c = run(1000 / 144, 72);
    expect(a.az).toBeCloseTo(b.az, 6); expect(c.az).toBeCloseTo(b.az, 6);
    expect(a.pan[0]).toBeCloseTo(b.pan[0], 8);
  });

  it('settles: after about half a second at 60 fps the rest is too small to see, and what was handed out adds up to the whole drag', () => {
    let rest = total; let got = NO_MOVE; let frames = 0;
    while (!orbitRested(rest) && frames < 600) { const d = dampen(rest, 1000 / 60); got = add(got, d.step); rest = d.rest; frames++; }
    expect(frames).toBeLessThan(120); expect(frames).toBeGreaterThan(15);
    expect(got.az + rest.az).toBeCloseTo(total.az, 9);
    expect(Math.abs(got.az - total.az)).toBeLessThan(CAMERA_ORBIT_CONFIG.rest.deg);
  });

  it('hands out everything at once when damping is off (reduced motion), and nothing when no time has passed', () => {
    const all = dampen(total, 16.7, 1); expect(all.step.az).toBe(total.az); expect(all.rest.az).toBe(0);
    expect(dampen(total, 0, 0.1).step.az).toBeCloseTo(0, 12);
  });

  it('a small movement counts as rested, a visible one does not', () => {
    expect(orbitRested(NO_MOVE)).toBe(true);
    expect(orbitRested({ ...NO_MOVE, az: CAMERA_ORBIT_CONFIG.rest.deg / 2 })).toBe(true);
    expect(orbitRested({ ...NO_MOVE, az: 1 })).toBe(false);
    expect(orbitRested({ ...NO_MOVE, zoom: 0.01 })).toBe(false);
    expect(orbitRested({ ...NO_MOVE, pan: [0, 0.01] })).toBe(false);
  });
});

describe('camera orbit: keyboard', () => {
  it('arrows turn the camera the way a drag in that direction would, Shift+arrows move it, plus and minus zoom, anything else is left alone', () => {
    expect(keyMove('ArrowRight', false)!.az).toBeLessThan(0); expect(Math.sign(keyMove('ArrowRight', false)!.az)).toBe(Math.sign(rotateMove(10, 0, 500).az));
    expect(keyMove('ArrowLeft', false)!.az).toBeGreaterThan(0);
    expect(Math.sign(keyMove('ArrowDown', false)!.el)).toBe(Math.sign(rotateMove(0, 10, 500).el));
    expect(keyMove('ArrowUp', false)!.el).toBeLessThan(0);
    expect(keyMove('ArrowRight', true)!.pan[0]).toBeCloseTo(CAMERA_ORBIT_CONFIG.key.pan, 9); expect(keyMove('ArrowRight', true)!.az).toBe(0);
    expect(keyMove('+', false)!.zoom).toBeLessThan(0); expect(keyMove('=', false)!.zoom).toBeLessThan(0);
    expect(keyMove('-', false)!.zoom).toBeGreaterThan(0);
    expect(keyMove('+', false)!.zoom + keyMove('-', false)!.zoom).toBeCloseTo(0, 12);
    expect(Math.abs(keyMove('ArrowLeft', false)!.az)).toBe(CAMERA_ORBIT_CONFIG.key.turnDeg);
    expect(keyMove('a', false)).toBeNull(); expect(keyMove('Enter', false)).toBeNull();
  });
});
