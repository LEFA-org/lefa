// 조립 컷의 카메라 따라가기 (build-follow, 순수 — evaluate()만): 조립 미리보기의 바닥 · 조립 컷은 완성 모델 전체가 아니라 지금까지 놓인 부품에 맞춰 거리를 정하고, 부품이 놓이는 만큼 서서히 물러난다.
// 이전: 컷 2(바닥)에서 모델이 화면의 8 ~ 20%로 작게 떠 있었다. 지키는 것: 놓인 부품은 어느 프레임에서도 화면 안, 컷 2 · 3 · 4 사이와 컷 안에서 거리가 튀지 않는다
// (media-smooth-motion.test.ts의 기준은 그대로 — 컷 1 → 2(글자 컷)만 아래에서 명시한 예외), 조립 컷이 아닌 곳은 예전 그대로.
import { describe, expect, it } from 'vitest';
import { DIRECTION_CONFIG } from '../src/lib/media-direction-config';
import { applyStyle } from '../src/lib/media-scene/style';
import { setLength } from '../src/lib/media-quick';
import { blur, buildSampleFrames, dilate, limitRate, smooth } from '../src/lib/media-scene/build-follow';
import { contentBounds, silhouettePad } from '../src/lib/media-scene/camera';
import {
  MEDIA_ASPECTS, buildProjectFromTemplate, cameraFraming, evaluate, modelInfoOf, projectBox, sortedScenes, validateSnapshot, withSilhouette,
  type MediaAspect, type MediaTemplateSlug, type ModelInfo, type ModelInstanceInfo, type ProjectSnapshot, type Vec3,
} from '../src/lib/media-scene';

const C = DIRECTION_CONFIG.buildFollow;
const at = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
/** 층마다 단계가 하나씩 쌓이는 모델 — 크기 · 단계 수를 바꿔 쓴다. 기본은 바닥이 가장 넓고, grow = 작은 중심에서 바깥으로 자란다 (Icarus처럼 첫 단계가 모델의 작은 부분). 키 큰 모델 · 긴 모델 · 단계가 많은 모델 */
function layered(o: { size: Vec3; layers?: number; perLayer?: number; grow?: boolean }): ModelInfo {
  const [sx, sy, sz] = o.size; const L = o.layers ?? 8; const n = o.perLayer ?? 40; const list: ModelInstanceInfo[] = [];
  for (let l = 0; l < L; l++) {
    const u = l / Math.max(1, L - 1); const shrink = o.grow ? 0.25 + 0.75 * u : 1 - 0.6 * u; const g = Math.ceil(Math.sqrt(n));
    for (let i = 0; i < n; i++) list.push({ id: String(list.length), submodel: 1, color: 71, step: l + 1, transform: at(((i % g) / Math.max(1, g - 1) - 0.5) * sx * 0.9 * shrink, (l / Math.max(1, L - 1)) * sy * 0.95, (Math.floor(i / g) / Math.max(1, g - 1) - 0.5) * sz * 0.9 * shrink) });
  }
  // 상자에 윤곽을 붙여 준다 (앱이 모델을 읽을 때와 같이)
  return modelInfoOf(withSilhouette({ min: [-sx / 2, 0, -sz / 2], max: [sx / 2, sy, sz / 2] }, list), list, { submodels: [{ id: 1, name: 'Body' }] });
}
const MODELS: [string, ModelInfo][] = [
  ['house', layered({ size: [310, 210, 240] })], ['long', layered({ size: [900, 120, 140], layers: 6 })], ['tall', layered({ size: [90, 600, 90], layers: 12, perLayer: 24 })], ['many steps', layered({ size: [300, 300, 300], layers: 24, perLayer: 20 })],
  ['core', layered({ size: [700, 400, 180], layers: 9, perLayer: 60, grow: true })], ['wide core', layered({ size: [1200, 300, 600], layers: 6, perLayer: 50, grow: true })],
];
/** 처음 단계가 모델의 작은 부분인 모델 (따라가기가 가장 달라지는 모델) */
const GROWING = new Set(['core', 'wide core']);
const build = (model: ModelInfo, aspect: MediaAspect, seconds = 22, slug: MediaTemplateSlug = 'assembly-preview'): ProjectSnapshot =>
  buildProjectFromTemplate(slug, { aspect, durationS: seconds, fps: 30, hasModel: true, modelAssetId: 'model', model, hasBuildSteps: true, title: 'Winter Cabin', creator: 'Mira Kim', partCount: model.instances.length }).snapshot;
const ctx = (model: ModelInfo) => ({ models: { model } });
const dist = (s: ProjectSnapshot, f: number, model: ModelInfo) => { const c = evaluate(s, f, ctx(model))!.camera!; return Math.hypot(...[0, 1, 2].map((k) => c.position[k]! - c.target[k]!)); };
/** 그 프레임에 제자리에 놓인 부품 (날아오는 중 · 숨은 것은 뺀다) */
function placedAt(s: ProjectSnapshot, f: number, model: ModelInfo) {
  const st = evaluate(s, f, ctx(model))!.model!.instances;
  return model.instances.filter((i) => { const x = st[i.id]; return !x || (x.visible && !x.offset[0] && !x.offset[1] && !x.offset[2]); });
}
/** 놓인 부품이 화면에 차지하는 상자 (카메라가 맞추는 것과 같은 윤곽) */
function occupancy(s: ProjectSnapshot, f: number, model: ModelInfo) {
  const placed = placedAt(s, f, model); const hull = contentBounds(placed, silhouettePad(model.bounds, model.instances), model.bounds);
  return hull ? projectBox(evaluate(s, f, ctx(model))!.camera!, hull, s.aspect) : null;
}
const buildScenes = (s: ProjectSnapshot) => sortedScenes(s.scenes).filter((sc) => sc.animationTracks.some((a) => a.kind === 'assemble'));
/** 조립 컷 따라가기를 끈 예전 구도 (비율의 아래 끝을 1로) — 전후 비교 */
function withoutFollow<T>(fn: () => T): T { const c = C as { minDistanceRatio: number }; const was = c.minDistanceRatio; c.minDistanceRatio = 1; try { return fn(); } finally { c.minDistanceRatio = was; } }

describe('limitRate', () => {
  const t = [0, 0.5, 1, 1.5, 2, 2.5, 3]; const L = C.maxChangePerSecond;
  it('never goes below the measured ratio, never above 1, and neither rises nor falls faster than the limit', () => {
    for (const raw of [[0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 1], [1, 1, 1, 0.6, 0.6, 1, 1], [0.6, 0.9, 0.7, 1, 0.65, 0.6, 0.62], [0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6]]) {
      const z = limitRate(t, raw, L);
      z.forEach((v, k) => { expect(v).toBeGreaterThanOrEqual(raw[k]! - 1e-12); expect(v).toBeLessThanOrEqual(1 + 1e-12); });
      for (let k = 1; k < z.length; k++) { const f = Math.exp(-L * (t[k]! - t[k - 1]!)); expect(z[k]!).toBeGreaterThanOrEqual(z[k - 1]! * f - 1e-9); expect(z[k - 1]!).toBeGreaterThanOrEqual(z[k]! * f - 1e-9); }
    }
  });
  it('backs off ahead of a jump in the ratio (the camera is already further out when the parts arrive) and leaves a smooth curve alone', () => {
    const z = limitRate(t, [0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 1], L);
    expect(z[5]!).toBeGreaterThan(0.6); expect(z[5]!).toBeLessThan(1); expect(z[0]!).toBeLessThan(z[3]!);
    const smooth = t.map((x) => 0.6 + 0.4 * (x / 3) * 0.2);
    expect(limitRate(t, smooth, L)).toEqual(smooth);
  });
});

describe('blur · smooth · dilate', () => {
  const t = Array.from({ length: 80 }, (_, k) => k * 0.1);
  it('never leaves the range of its input, keeps a constant, and spreads a step over the width', () => {
    const step = t.map((x) => (x < 4 ? 0.6 : 1)); const z = smooth(t, step, 0.5);
    for (const v of z) { expect(v).toBeGreaterThanOrEqual(0.6 - 1e-12); expect(v).toBeLessThanOrEqual(1 + 1e-12); }
    for (const v of smooth(t, t.map(() => 0.8), 0.5)) expect(v).toBeCloseTo(0.8, 12);
    // 한 걸음이 앞 · 뒤 2 × half초(여기서 ±1초) 안에서만 번진다
    expect(z[t.findIndex((x) => x >= 2.9)]!).toBeCloseTo(0.6, 9); expect(z[t.findIndex((x) => x >= 5.1)]!).toBeCloseTo(1, 9);
    expect(blur(t, step, 0)).toEqual(step);
  });
  it('is continuous in slope: a rate-limited hinge no longer jumps in speed from one frame to the next', () => {
    const hinge = t.map((x) => Math.min(1, 0.6 + 0.2 * Math.max(0, x - 3))); // 기울기가 0 → 0.2/초로 한 번에 바뀐다
    const slope = (v: number[]) => v.slice(1).map((x, i) => (x - v[i]!) / 0.1);
    const jump = (v: number[]) => Math.max(...slope(v).slice(1).map((x, i) => Math.abs(x - slope(v)[i]!)));
    expect(jump(hinge)).toBeGreaterThan(0.15); expect(jump(smooth(t, hinge, 0.35))).toBeLessThan(0.05);
  });
  it('a dilated then smoothed curve is never below the original (so the camera is never closer than the parts need)', () => {
    for (const raw of [t.map((x) => 0.6 + 0.4 * Math.abs(Math.sin(x * 1.7))), t.map((x) => (Math.floor(x * 3) % 7 === 0 ? 1 : 0.6)), t.map((x) => (x > 5 ? 1 : 0.6))]) {
      const R = 0.7; const z = smooth(t, dilate(t, raw, R), R / 2);
      z.forEach((v, k) => { expect(v).toBeGreaterThanOrEqual(raw[k]! - 1e-12); expect(v).toBeLessThanOrEqual(1 + 1e-12); });
    }
  });
});

describe('buildSampleFrames', () => {
  it('starts at 0, ends on the last frame, and keeps the spacing within the sample step', () => {
    const step = Math.round(C.sampleSeconds * 30);
    for (const d of [2, 10, 54, 81, 120]) { const f = buildSampleFrames(d, 30); expect(f[0]).toBe(0); expect(f.at(-1)).toBe(d - 1); f.slice(1).forEach((x, i) => { expect(x).toBeGreaterThan(f[i]!); expect(x - f[i]!).toBeLessThanOrEqual(step); }); }
    expect(buildSampleFrames(1, 30)).toEqual([0]);
  });
});

describe.each([['9:16'], ['16:9']] as [MediaAspect][])('assembly preview %s: the camera follows what has been built', (aspect) => {
  for (const [name, model] of MODELS) {
    const s = build(model, aspect); const scenes = buildScenes(s);
    it(`${name}: the three build cuts follow, nothing else does`, () => {
      expect(scenes.length).toBe(3);
      const all = sortedScenes(s.scenes).filter((sc) => sc.kind === 'model');
      for (const sc of all) expect(!!cameraFraming(s, sc, model.bounds).build, sc.name).toBe(scenes.includes(sc));
      for (const sc of scenes) { const b = cameraFraming(s, sc, model.bounds).build!; expect(b.frames[0]).toBe(0); expect(b.frames.at(-1)).toBe(sc.durationFrames - 1); expect(b.zoom.every((z) => z >= C.minDistanceRatio - 1e-9 && z <= 1 + 1e-9)).toBe(true); }
    });
    it(`${name}: every placed part is inside the frame at every frame of the build cuts (no worse than the old camera)`, () => {
      // 놓인 부품의 윤곽은 모델 전체 윤곽(상자 안으로 붙잡은 것)보다 조금 클 수 있어 예전 카메라에서도 아주 조금 넘는다 — 그보다 더 넘지 않는다
      const excess = (o: { x: number; y: number; w: number; h: number }) => Math.max(0, -o.x, -o.y, o.x + o.w - 1, o.y + o.h - 1);
      const old = withoutFollow(() => build(model, aspect));
      for (const sc of scenes) for (let lf = 0; lf < sc.durationFrames; lf += 3) {
        const f = sc.startFrame + lf; const o = occupancy(s, f, model); if (!o) continue;
        expect(excess(o), `${sc.name} ${lf}`).toBeLessThan(Math.max(0.02, excess(withoutFollow(() => occupancy(old, f, model)!)) + 0.01));
      }
    });
    it(`${name}: the distance moves smoothly through the build cuts and across the cuts between them, and the last build frame is back to the old distance`, () => {
      const f0 = scenes[0]!.startFrame, f1 = scenes.at(-1)!.startFrame + scenes.at(-1)!.durationFrames - 1;
      // 컷 안 · 컷 2 → 3 → 4 사이: 프레임 사이 거리 변화 1% 미만 (smooth-motion의 기준 그대로 — 컷 사이도 같은 기준)
      for (let f = f0 + 1; f <= f1; f++) expect(Math.abs(dist(s, f, model) / dist(s, f - 1, model) - 1), `frame ${f}`).toBeLessThan(0.01);
      // 모델이 다 놓인 마지막 컷 끝은 예전 거리 그대로 (이어지는 완성 컷으로 넘어갈 때 따라가기가 남기는 차이 없음).
      // 예전 키프레임은 10°마다라 그 사이 거리를 직선으로 이었고 지금은 0.35초(약 2°)마다 정확한 값이라 그 보간 오차 안에서 같다
      const old = withoutFollow(() => dist(build(model, aspect), f1, model));
      expect(Math.abs(dist(s, f1, model) / old - 1)).toBeLessThan(0.05);
    });
    it(`${name}: the first build cut is no smaller than before${GROWING.has(name) ? ', and clearly bigger' : ''}`, () => {
      const first = scenes[0]!; const f = first.startFrame + Math.round(first.durationFrames * 0.45);
      const now = occupancy(s, f, model)!; const was = withoutFollow(() => occupancy(build(model, aspect), f, model)!);
      const size = (o: { w: number; h: number }) => Math.max(o.w, o.h);
      expect(size(now)).toBeGreaterThanOrEqual(size(was) - 1e-9);
      if (GROWING.has(name)) expect(size(now)).toBeGreaterThan(size(was) * 1.3);
    });
  }
});

/** 프레임마다의 거리(로그) · 모델 위의 고정점이 화면에서 차지하는 자리 — 컷 2 · 3 · 4를 지나며 속도가 바뀌는 크기(3차 차분)를 잰다 */
function lurch(s: ProjectSnapshot, model: ModelInfo) {
  const scenes = buildScenes(s); const f0 = scenes[0]!.startFrame, f1 = scenes.at(-1)!.startFrame + scenes.at(-1)!.durationFrames - 1;
  const c: Vec3 = [(model.bounds.min[0] + model.bounds.max[0]) / 2, (model.bounds.min[1] + model.bounds.max[1]) / 2, (model.bounds.min[2] + model.bounds.max[2]) / 2];
  const pts: Vec3[] = [c, [c[0], model.bounds.min[1], c[2]], [c[0], model.bounds.max[1], c[2]]];
  const series: number[][] = [[], [], [], [], [], [], []];
  for (let f = f0; f <= f1; f++) {
    const cam = evaluate(s, f, ctx(model))!.camera!; series[0]!.push(Math.log(Math.hypot(...[0, 1, 2].map((k) => cam.position[k]! - cam.target[k]!))));
    pts.forEach((p, i) => { const b = projectBox(cam, { min: p, max: p }, s.aspect)!; series[1 + 2 * i]!.push(b.x); series[2 + 2 * i]!.push(b.y); });
  }
  const jerk = (v: number[]) => Math.max(...v.slice(3).map((_, i) => Math.abs(v[i + 3]! - 3 * v[i + 2]! + 3 * v[i + 1]! - v[i]!)));
  return { dist: jerk(series[0]!), screen: Math.max(...series.slice(1).map(jerk)) };
}

describe.each([['9:16'], ['16:9']] as [MediaAspect][])('assembly preview %s: the camera does not lurch while it follows', (aspect) => {
  for (const [name, model] of MODELS) {
    it(`${name}: the speed of the distance and of a fixed point on the screen changes gently at every frame of the build cuts (also across the cuts between them)`, () => {
      const { dist: d, screen: sc } = lurch(build(model, aspect), model);
      // 이전(키프레임 0.35초마다 직선 보간, 비율 · 바라보는 점이 뚝뚝): 거리 0.39 ~ 0.88%, 화면의 고정점 0.7 ~ 12.4‰ (화면 한 변의 천분율, 프레임³). 지금은 0.03 ~ 0.23%, 0.3 ~ 3.7‰
      expect(d, `${name} ${aspect}: distance`).toBeLessThan(0.003); expect(sc, `${name} ${aspect}: fixed point on screen`).toBeLessThan(0.0045);
    });
  }
});

describe('the cut from the finished model into the base is the one allowed jump', () => {
  it('the camera is closer by at most 1 − minDistanceRatio there (a text cut: the finished model has the title), the same as before when the base is already the whole width', () => {
    for (const [name, model] of MODELS) for (const aspect of MEDIA_ASPECTS) {
      const s = build(model, aspect); const [first] = buildScenes(s); const cut = first!.startFrame;
      const now = dist(s, cut, model) / dist(s, cut - 1, model);
      const was = withoutFollow(() => { const o = build(model, aspect); return dist(o, cut, model) / dist(o, cut - 1, model); });
      // 예전에도 글자를 피한 자리가 바뀌는 컷이라 거리가 달랐다 (키 큰 모델 9:16은 26%) — 따라가기는 거기에 더하지 않고 그 안에서 줄인다
      expect(now, `${name} ${aspect}`).toBeLessThanOrEqual(was + 0.02); expect(now, `${name} ${aspect}`).toBeGreaterThanOrEqual(C.minDistanceRatio * was - 0.02);
      if (GROWING.has(name)) expect(now, `${name} ${aspect}`).toBeLessThan(was * 0.9);
    }
  });
});

describe('everything else is untouched', () => {
  it('a model with no parts (bounds only) and the other templates keep their camera: no follow', () => {
    const [, model] = MODELS[0]!; const bare = modelInfoOf({ ...model.bounds }, []);
    const s = build(model, '9:16');
    for (const sc of sortedScenes(s.scenes)) if (sc.kind === 'model') expect(cameraFraming(s, sc, bare.bounds).build, sc.name).toBeUndefined();
    for (const slug of ['instructions-promo-light', 'cinematic-reveal', 'hero-reveal'] as const) {
      const t = build(model, '9:16', 20, slug);
      for (const sc of sortedScenes(t.scenes)) if (sc.kind === 'model') expect(cameraFraming(t, sc, model.bounds).build, `${slug} ${sc.name}`).toBeUndefined();
    }
  });
  it('a model whose parts have no positions is not followed (the placed part cannot be measured)', () => {
    const blind = modelInfoOf({ min: [-100, 0, -100], max: [100, 200, 100] }, Array.from({ length: 30 }, (_, i) => ({ id: String(i), step: 1 + (i % 4), transform: null })));
    const s = build(blind, '9:16');
    for (const sc of buildScenes(s)) expect(cameraFraming(s, sc, blind.bounds).build).toBeUndefined();
  });
  it('preview and export read the same frame: evaluating a copy of the project gives the same camera', () => {
    const [, model] = MODELS[1]!; const s = build(model, '16:9'); const copy = JSON.parse(JSON.stringify(s)) as ProjectSnapshot;
    for (const f of [0, 100, 160, 250, 330, 480, 600]) expect(evaluate(copy, f, ctx(model))!.camera).toEqual(evaluate(s, f, ctx(model))!.camera);
  });
  it('stays valid and follows through a style change and a length change', () => {
    const [, model] = MODELS[0]!; const s0 = build(model, '9:16');
    const r = applyStyle(s0, 'playful-build'); expect(r.ok).toBe(true); if (!r.ok) return;
    for (const sc of buildScenes(r.snapshot)) expect(cameraFraming(r.snapshot, sc, model.bounds).build).toBeDefined();
    const l = setLength(s0, 30); expect(l.ok).toBe(true); if (!l.ok) return;
    for (const sc of buildScenes(l.snapshot)) expect(cameraFraming(l.snapshot, sc, model.bounds).build).toBeDefined();
    expect(validateSnapshot(JSON.parse(JSON.stringify(l.snapshot))).ok).toBe(true);
  });
});
