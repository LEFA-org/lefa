// 도는 카메라가 한 장면 안에서 매끈한가 (카메라 궤도 다각형 문제): 방위각 속도 · 거리 · 바라보는 점 · 모델 위 점의 화면 좌표를 프레임마다 evaluate()로 뽑아
// 2차 차분에서 완만한 변화(이동 중앙값)를 뺀 "꺾임"의 크기를 잰다. 예전에는 도는 경로가 10°마다만 키프레임을 두고 그 사이를 linear로 이어, 속도 · 거리 · 바라보는 점이 10°마다 꺾였다.
import { describe, expect, it } from 'vitest';
import { DIRECTION_CONFIG } from '../src/lib/media-direction-config';
import { buildProjectFromTemplate, cameraAt, cameraPresetKeyframes, evaluate, modelInfoOf, projectBox, sortedScenes, validateSnapshot, type ModelInfo, type ModelInstanceInfo, type Vec3 } from '../src/lib/media-scene';
import { smoothAlong } from '../src/lib/media-scene/camera';
import { editableCameraKeyframes, moveCameraKeyframe, removeCameraKeyframe, setCameraKeyframe } from '../src/lib/media-scene/motion-edit';

const at = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
/** 합성 모델 (mm): 가로로 긴 몸통 · 탑 · 바퀴 · 손잡이 — media-tpl-cinematic과 같은 모양 */
function synthetic(): ModelInfo {
  const list: ModelInstanceInfo[] = [];
  const add = (n: number, sub: number, p: (i: number) => [number, number, number]) => { for (let i = 0; i < n; i++) list.push({ id: String(list.length), submodel: sub, color: 71, part: 0, step: 1, transform: at(...p(i)) }); };
  add(96, 1, (i) => [-140 + (i % 12) * 25, 10 + Math.floor(i / 48) * 20, -40 + (Math.floor(i / 12) % 4) * 25]);
  add(12, 2, (i) => [0, 60 + i * 8, 0]); add(8, 3, (i) => [-150 + (i % 2) * 300, 5, 70 + (i % 4) * 2]); add(6, 5, (i) => [150, 70, -55 + i * 4]);
  return modelInfoOf({ min: [-150, 0, -60], max: [160, 160, 80] }, list, { submodels: [{ id: 1, name: 'body' }, { id: 2, name: 'tower' }, { id: 3, name: 'wheel' }, { id: 5, name: 'handle' }] });
}
const MODEL = synthetic();
const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)] ?? 0; };
const d2 = (a: number[]) => a.slice(1, -1).map((_, i) => a[i + 2]! - 2 * a[i + 1]! + a[i]!);
/** 2차 차분에서 이동 중앙값(창 9)을 뺀 나머지의 최대 — 속도가 갑자기 바뀌는 크기 */
const kink = (a: number[]) => { const m = d2(a); return Math.max(0, ...m.map((x, i) => Math.abs(x - med(m.slice(Math.max(0, i - 4), i + 5))))); };

type Series = { az: number[]; dist: number[]; sx: number[]; sy: number[]; radius: number };
function series(slug: 'cinematic' | 'hero-reveal' | 'infinite-loop', sceneName: string | null, aspect: '9:16' | '16:9' = '9:16'): Series {
  const s = buildProjectFromTemplate(slug, { aspect, hasModel: true, modelAssetId: 'm', model: MODEL, title: 'x', creator: 'y', partCount: 122, hasBuildSteps: true, ...(slug === 'infinite-loop' ? { variant: 'orbit' } : {}) }).snapshot;
  expect(validateSnapshot(JSON.parse(JSON.stringify(s))).ok).toBe(true);
  const sc = sortedScenes(s.scenes).find((x) => (sceneName ? x.name === sceneName : x.kind === 'model'))!;
  const corner: Vec3 = [MODEL.bounds.max[0], MODEL.bounds.min[1], MODEL.bounds.max[2]]; // 모델 위 한 점 (바퀴 쪽 모서리)
  const out: Series = { az: [], dist: [], sx: [], sy: [], radius: 0 };
  for (let f = 0; f < sc.durationFrames; f++) {
    const c = evaluate(s, sc.startFrame + f, { models: { m: MODEL } })!.camera!; const v = [0, 1, 2].map((k) => c.position[k]! - c.target[k]!) as Vec3;
    let a = (Math.atan2(v[0], v[2]) * 180) / Math.PI; if (out.az.length) { while (a - out.az.at(-1)! > 180) a -= 360; while (a - out.az.at(-1)! < -180) a += 360; }
    out.az.push(a); out.dist.push(Math.hypot(...v));
    const b = projectBox(c, { min: corner, max: corner }, aspect, 0); out.sx.push(b?.x ?? NaN); out.sy.push(b?.y ?? NaN);
  }
  out.radius = Math.hypot(MODEL.bounds.max[0] - MODEL.bounds.min[0], MODEL.bounds.max[1] - MODEL.bounds.min[1], MODEL.bounds.max[2] - MODEL.bounds.min[2]) / 2;
  return out;
}
const screenKink = (x: Series) => Math.max(kink(x.sx), kink(x.sy));

describe('orbit camera: no corners inside a scene', () => {
  // 한계는 예전(10° 키프레임 + linear) 값과 지금 값 사이 (합성 모델 9:16, 예전 → 지금):
  // Loop Orbit 방위 속도 꺾임 0.50 → 0, 거리 1.6e-2 → 9.8e-3, 화면 1.8e-2 → 7.0e-3 / Cinematic Tracking 방위 1.33 → 0.26, 거리 3.6e-2 → 6.1e-3, 화면 2.1e-2 → 4.0e-3 / 짧은 도는 장면 방위 0.30~0.46 → ≤ 0.03
  it('Infinite Loop Orbit: constant turning speed, distance and the on-screen path of a point have no corners (the old 10° keyframes)', () => {
    const x = series('infinite-loop', null);
    expect(kink(x.az), 'a constant turning speed').toBeLessThan(1e-6);
    expect(kink(x.dist) / med(x.dist), 'distance').toBeLessThan(0.0125);
    expect(screenKink(x), 'screen path').toBeLessThan(0.01);
  });
  it('Cinematic Tracking (80° with ease-in-out): the turning speed changes smoothly — no staircase', () => {
    const x = series('cinematic', 'Tracking');
    expect(kink(x.az)).toBeLessThan(0.4); // 곡선 자체의 가속이 0.3°/프레임² 안팎 — 계단이면 마디마다 그 몇 배가 뛴다 (예전 1.33)
    expect(kink(x.dist) / med(x.dist)).toBeLessThan(0.012); // 예전 3.6e-2
    expect(screenKink(x)).toBeLessThan(0.008); // 예전 2.1e-2
  });
  it('Model Tour and Cinematic short orbits are smooth too', () => {
    for (const [slug, scene] of [['hero-reveal', 'Silhouette'], ['hero-reveal', 'Other side'], ['cinematic', 'Signature'], ['cinematic', 'Hero reveal']] as const) {
      const x = series(slug, scene);
      expect(kink(x.az), `${slug} ${scene} turning speed`).toBeLessThan(0.15); // 예전 0.30 ~ 0.46 (듬성한 키프레임: 0.05 → 0.15)
      expect(kink(x.dist) / med(x.dist), `${slug} ${scene} distance`).toBeLessThan(0.0005); // 예전 1.5e-3 ~ 3.5e-3
    }
  });
  it('still turns the whole sweep, starts and ends where the scene says, and the easing is kept (slow start, fast middle)', () => {
    const x = series('cinematic', 'Tracking'); const rate = x.az.slice(1).map((v, i) => Math.abs(v - x.az[i]!));
    expect(Math.abs(x.az.at(-1)! - x.az[0]!)).toBeCloseTo(80, 0);
    expect(Math.max(...rate)).toBeGreaterThan(2 * (80 / (x.az.length - 1))); // 가운데는 평균의 두 배 넘게 빠르다
  });
});

describe('orbit keyframes: few, and a smooth curve through them', () => {
  const kf = (turn: number, frames: number) => cameraPresetKeyframes('orbit', MODEL.bounds, '9:16', frames, { turnDeg: turn, fill: 0.9, elevationDeg: 20, fov: 35, margin: 1.1, easing: 'ease-in-out' } as never, { azimuthDeg: 35 });
  it('has few keyframes: at most max(orbitKeys.minKeys, perTurn per full turn + 2), always with the first and last frame and a slope on each', () => {
    for (const [turn, frames] of [[358, 180], [80, 75], [26, 75], [12, 60]] as const) {
      const k = kf(turn, frames); const fr = k.map((x) => x.frame);
      expect(fr[0]).toBe(0); expect(fr.at(-1)).toBe(frames - 1);
      expect(k.length, `${turn}°`).toBeLessThanOrEqual(Math.max(DIRECTION_CONFIG.orbitKeys.minKeys, Math.ceil((turn / 360) * DIRECTION_CONFIG.orbitKeys.perTurn) + 2));
      expect(k.every((x) => x.tan?.length === 7)).toBe(true);
    }
  });
  it('is deterministic: the same input gives the same keyframes', () => { expect(JSON.stringify(kf(60, 90))).toBe(JSON.stringify(kf(60, 90))); });
  it('a repeated input is answered from the cache with a copy: editing what you got back never changes the next answer, and a different input is solved on its own', () => {
    const first = kf(60, 90); const want = JSON.stringify(first);
    (first[0]!.value as { position: number[] }).position[0] = 1e9; first.pop(); first.length = 0;
    expect(JSON.stringify(kf(60, 90))).toBe(want);
    expect(JSON.stringify(kf(61, 90))).not.toBe(want);
  });
  it('keeps the model in the frame on every frame between keyframes', () => {
    const k = kf(80, 75);
    for (let f = 0; f < 75; f++) { const p = cameraAt(k, f)!; const b = projectBox(p, MODEL.bounds, '9:16', 0)!; expect(b).not.toBeNull(); expect(b.x).toBeGreaterThan(0); expect(b.x + b.w).toBeLessThan(1); expect(b.y).toBeGreaterThan(0); expect(b.y + b.h).toBeLessThan(1); }
  });
  it('is C1: the position and its speed are continuous at every keyframe', () => {
    const k = kf(80, 75); const at = (f: number) => cameraAt(k, f)!.position; const e = 1e-3;
    for (const key of k.slice(1, -1)) {
      const f = key.frame; const vel = (x: number) => [0, 1, 2].map((c) => (at(x + e)[c]! - at(x - e)[c]!) / (2 * e));
      const va = vel(f - 2 * e), vb = vel(f + 2 * e); const speed = Math.hypot(...va);
      for (let c = 0; c < 3; c++) {
        expect(Math.abs(at(f - e)[c]! - at(f + e)[c]!)).toBeLessThan(speed * 4 * e); // 위치가 이어진다
        expect(Math.abs(va[c]! - vb[c]!)).toBeLessThan(speed * 0.01); // 속도도 이어진다 (선형 이음이면 마디마다 그 몇 배가 뛴다)
      }
    }
  });
});

describe('smoothAlong', () => {
  const pts = (n: number, f: (a: number) => number) => Array.from({ length: n }, (_, i) => [f(i * 2), 0, 0] as Vec3);
  const az = Array.from({ length: 30 }, (_, i) => i * 2);
  it('keeps a straight line exactly, including both ends (the ends are mirrored, not averaged inward)', () => {
    const v = smoothAlong(az, pts(30, (a) => 3 + 0.5 * a), 12, null);
    v.forEach((p, i) => expect(p[0]).toBeCloseTo(3 + 0.5 * az[i]!, 9));
  });
  it('spreads a one-step jump over about the half-width and does not move far-away points', () => {
    const v = smoothAlong(az, pts(30, (a) => (a < 30 ? 0 : 40)), 12, null);
    expect(v[0]![0]).toBeCloseTo(0, 6); expect(v[29]![0]).toBeCloseTo(40, 6);
    const steps = v.slice(1).map((p, i) => p[0] - v[i]![0]); expect(Math.max(...steps)).toBeLessThan(40 / 6);
  });
  it('wraps around for a closed orbit', () => {
    const closed = Array.from({ length: 36 }, (_, i) => i * 10); const v = smoothAlong(closed, closed.map((a) => [Math.cos((a * Math.PI) / 180), 0, 0] as Vec3), 20, 360);
    expect(v[0]![0]).toBeGreaterThan(0.9); expect(v[0]![0]).toBeLessThan(1); expect(v[18]![0]).toBeLessThan(-0.9);
  });
});

describe('editing a smooth preset path by hand keeps it smooth', () => {
  const sc = () => buildProjectFromTemplate('infinite-loop', { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: false, title: 'T', creator: 'C', partCount: 48 }).snapshot;
  it('freezing keeps the short key list; removing or moving one keeps the slopes (still a smooth curve), choosing an easing drops that key\'s slope only', () => {
    const s = sc(); const scene = s.scenes.find((x) => x.cameraTrack.preset === 'orbit')!;
    const keys = editableCameraKeyframes(s, scene, MODEL.bounds);
    expect(keys.length).toBeLessThanOrEqual(Math.ceil((358 / 360) * DIRECTION_CONFIG.orbitKeys.perTurn) + 2); expect(keys.length).toBeLessThanOrEqual(8); // 한 바퀴 6~8개 (주인 결정)
    expect(keys.every((k) => k.tan?.length === 7)).toBe(true);
    const r = removeCameraKeyframe(s, scene.id, 1, MODEL.bounds); if (!r.ok) throw new Error(r.reason);
    expect(r.value.keyframes.length).toBe(keys.length - 1); expect(r.value.keyframes.every((k) => k.tan?.length === 7)).toBe(true);
    const mv = moveCameraKeyframe(s, scene.id, 1, keys[1]!.frame + 2, MODEL.bounds); if (!mv.ok) throw new Error(mv.reason);
    expect(mv.value.keyframes.every((k) => k.tan?.length === 7)).toBe(true);
    const e = setCameraKeyframe(s, scene.id, keys[2]!.frame, { easing: 'ease-in' }, MODEL.bounds); if (!e.ok) throw new Error(e.reason);
    expect(e.value.keyframes.filter((k) => !k.tan).map((k) => k.frame)).toEqual([keys[2]!.frame]);
  });
});
