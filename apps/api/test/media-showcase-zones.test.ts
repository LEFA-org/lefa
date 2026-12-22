// 쇼케이스 Build 장면의 서브 구역 나누기 (showcase-zones) + 구역 단위 카메라 · 하이라이트 (showcase-follow). DB 없음.
// 구역 = 도착 순서에서 이어지는 구간: 모든 부품이 정확히 한 구역에, 순서 그대로, 같은 입력이면 같은 결과. 신호(서브모델 · 단계)가 있으면 그 경계에서 자르고, 없으면 공간 · 시간으로.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildProjectFromTemplate, evaluate, modelInfoOf, sortedScenes, type Bounds, type ModelInfo, type ProjectSnapshot } from '../src/lib/media-scene';
import { assemblySlots, planFor, showcasePlanOf } from '../src/lib/media-scene/evaluate';
import { zoneHighlightAt } from '../src/lib/media-scene/showcase-follow';
import { atomsOf, splitZones, zoneMetrics, type ArrivalItem, type ZoneMethod } from '../src/lib/media-scene/showcase-zones';
import { SHOWCASE_FOLLOW_CONFIG as C } from '../src/lib/media-showcase-follow-config';

const FX = JSON.parse(readFileSync(new URL('./fixtures/clear-path-ginger.json', import.meta.url), 'utf8')) as { bounds: Bounds; parts: { designation: string; name: string; box: [number, number, number, number, number, number] }[]; submodels: { id: number; name: string }[]; instances: (number | null)[][] };
const ginger = (): ModelInfo => modelInfoOf(FX.bounds, FX.instances.map((r, i) => {
  const [part, step, submodel, a, b, c, d, e, f, g, h, k, x, y, z] = r as number[];
  return { id: `i${i}`, part, step: step ?? null, submodel: submodel ?? null, transform: [a!, b!, c!, 0, d!, e!, f!, 0, g!, h!, k!, 0, x!, y!, z!, 1] };
}), { parts: FX.parts.map((p) => ({ designation: p.designation, name: p.name, box: p.box })), submodels: FX.submodels });
type Sample = { bounds: Bounds; submodels: { id: number; name: string }[]; instances: [number, number, number, number, number][] };
const SAMPLES = JSON.parse(readFileSync(new URL('./fixtures/assembly-samples.json', import.meta.url), 'utf8')) as Record<'car' | 'ginger' | 'voltron', Sample>;
const sample = (n: 'car' | 'voltron'): ModelInfo => modelInfoOf(SAMPLES[n].bounds,
  SAMPLES[n].instances.map(([step, submodel, x, y, z], i) => ({ id: String(i), step, submodel, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1] })), { submodels: SAMPLES[n].submodels });
const BRICK = { parts: [0, 1, 2].map((i) => ({ designation: `${i}`, name: `Brick 2 x ${i + 2}`, box: [0, 0, 0, 16, 9.6, 16] })) };
/** 격자로 쌓은 합성 모델 (steps = 층마다 한 단계) */
function synth(n: number, steps: boolean): ModelInfo {
  const W = Math.ceil(Math.cbrt(n));
  const instances = Array.from({ length: n }, (_, i) => { const layer = Math.floor(i / (W * W)); const r = i % (W * W); return { id: `s${i}`, part: i % 3, step: steps ? layer + 1 : null, submodel: null, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, (r % W) * 16, layer * 9.6, Math.floor(r / W) * 16, 1] }; });
  return modelInfoOf({ min: [0, 0, 0], max: [W * 16, (Math.floor((n - 1) / (W * W)) + 1) * 9.6, W * 16] }, instances, BRICK);
}
/** 서로 멀리 떨어진 덩어리 여럿 (한 덩어리 = 5x6 부품 grid, n개, 덩어리 사이 gap mm). sub = 덩어리마다 서브모델 번호를 준다 */
function clusters(count: number, per: number, o: { sub: boolean; steps?: boolean; gap?: number; tower?: boolean } = { sub: false }): ModelInfo {
  const gap = o.gap ?? 400; const instances: { id: string; part: number; step: number | null; submodel: number | null; transform: number[] }[] = [];
  for (let c = 0; c < count; c++) for (let i = 0; i < per; i++) instances.push({ id: `c${c}-${i}`, part: 0, step: o.steps ? c * 10 + 1 + Math.floor(i / 6) : null, submodel: o.sub ? c : null, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, (o.tower ? 0 : (c % 2) * gap) + (i % 5) * 16, (o.tower ? c * gap : 0) + Math.floor(i / 30) * 9.6, (o.tower ? 0 : Math.floor(c / 2) * gap) + (Math.floor(i / 5) % 6) * 16, 1] });
  const xs = instances.map((i) => i.transform[12]!), zs = instances.map((i) => i.transform[14]!), ys = instances.map((i) => i.transform[13]!);
  return modelInfoOf({ min: [Math.min(...xs), 0, Math.min(...zs)], max: [Math.max(...xs) + 16, Math.max(...ys) + 9.6, Math.max(...zs) + 16] }, instances, { ...BRICK, ...(o.sub ? { submodels: Array.from({ length: count }, (_, i) => ({ id: i, name: `sub ${i}` })) } : {}) });
}
const show = (model: ModelInfo): ProjectSnapshot =>
  buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: model.instances.some((i) => i.step != null), title: 'T', creator: 'C', partCount: model.instances.length, model, buildFirst: true } as never).snapshot;
const buildScene = (s: ProjectSnapshot) => sortedScenes(s.scenes)[1]!;
function itemsOf(s: ProjectSnapshot, model: ModelInfo): ArrivalItem[] {
  const out: ArrivalItem[] = [];
  for (const a of buildScene(s).animationTracks) { if (a.kind !== 'assemble') continue; const span = Math.max(0, a.durationFrames - 1); for (const sl of assemblySlots(planFor(model, a), a)) out.push({ ids: sl.ids, start: a.startFrame + sl.start * span, arrive: a.startFrame + (sl.start + sl.fall) * span }); }
  return out;
}
const MODELS: Record<string, () => ModelInfo> = {
  'ginger 1461': ginger, 'car 61': () => sample('car'), 'voltron 2317': () => sample('voltron'),
  'cube 24 (steps)': () => synth(24, true), 'cube 300 (no signal)': () => synth(300, false), 'cube 300 (steps)': () => synth(300, true), 'cube 5000 (no signal)': () => synth(5000, false),
  '4 submodels': () => clusters(4, 60, { sub: true }), '2 far clusters, no signal': () => clusters(2, 90, { sub: false, tower: true }),
};
const METHODS: ZoneMethod[] = ['signal', 'spatial', 'mixed', 'hierarchy'];

describe('showcase zones: split', () => {
  for (const [name, make] of Object.entries(MODELS)) for (const method of METHODS) {
    it(`${name} · ${method}: every part is in exactly one zone, in the arrival order, and the result is deterministic`, () => {
      const m = make(); const s = show(m); const items = itemsOf(s, m); const dur = buildScene(s).durationFrames;
      const a = splitZones(m, items, s.fps, dur, method); const b = splitZones(m, items, s.fps, dur, method);
      expect(b.cuts).toEqual(a.cuts); expect(b.zones.map((z) => z.ids)).toEqual(a.zones.map((z) => z.ids));
      const order = atomsOf(m, items).flatMap((t) => t.ids);
      expect(a.zones.flatMap((z) => z.ids), 'concatenated zones = arrival order').toEqual(order);
      expect(new Set(order).size).toBe(order.length); expect(order.length).toBe(m.instances.length);
      expect(a.zones.length).toBeGreaterThanOrEqual(1); expect(a.zones.length).toBeLessThanOrEqual(C.zones.max);
      a.zones.forEach((z, i) => { expect(z.first).toBeLessThanOrEqual(z.last); if (i) expect(z.first).toBeGreaterThanOrEqual(a.zones[i - 1]!.last); });
    });
  }
  it('the chosen method (hierarchy) keeps 3 to 8 zones on models with room, none shorter than 0.75 × the sub-zone minimum, and big models stay fast', () => {
    for (const [name, make] of Object.entries(MODELS)) {
      const m = make(); const s = show(m); const items = itemsOf(s, m); const dur = buildScene(s).durationFrames;
      const t0 = performance.now(); const r = splitZones(m, items, s.fps, dur); const ms = performance.now() - t0;
      const x = zoneMetrics(m, r.atoms, r.zones, s.fps);
      expect(r.zones.length, name).toBeGreaterThanOrEqual(3); expect(r.zones.length, name).toBeLessThanOrEqual(C.zones.max);
      expect(x.durMin, `${name} shortest zone ${x.durMin.toFixed(2)} s`).toBeGreaterThanOrEqual(Math.min(C.zones.minSeconds, C.zones.hierarchy.minSecondsIntra) * C.zones.hardMinShare - 0.05);
      expect(ms, `${name} ${ms.toFixed(0)} ms`).toBeLessThan(500);
      console.log(`ZONES ${name}: ${r.zones.length} zones [${r.zones.map((z) => z.parts).join(',')}] spread ${x.spreadMean.toFixed(2)} overlap ${x.overlapMean.toFixed(2)} cutInside ${x.cutInside.toFixed(2)} ${ms.toFixed(0)} ms`);
    }
  });
  it('submodels first: zones are cut only where the submodel changes (neighbours fly in overlapped, so a few edge parts may cross), and each submodel sits almost wholly in one zone', () => {
    const m = clusters(4, 60, { sub: true }); const s = show(m); const r = splitZones(m, itemsOf(s, m), s.fps, buildScene(s).durationFrames, 'mixed'); const x = zoneMetrics(m, r.atoms, r.zones, s.fps);
    expect(x.cutInside).toBe(0); expect(r.zones.length).toBeGreaterThanOrEqual(3);
    for (let c = 0; c < 4; c++) { const per = r.zones.map((z) => z.ids.filter((id) => id.startsWith(`c${c}-`)).length); expect(Math.max(...per) / 60, `submodel ${c} per zone ${per}`).toBeGreaterThanOrEqual(0.85); }
  });
  it('build steps next: without submodels the zones are cut between build steps, never inside one', () => {
    for (const make of [() => synth(300, true), () => synth(24, true), () => clusters(4, 60, { sub: false, steps: true })]) {
      const m = make(); const s = show(m); const r = splitZones(m, itemsOf(s, m), s.fps, buildScene(s).durationFrames, 'mixed'); const x = zoneMetrics(m, r.atoms, r.zones, s.fps);
      expect(x.cutInside, `${m.instances.length} parts`).toBe(0);
    }
  });
  it('no signal at all: the zones follow space and time — two far-apart clusters are cut between the clusters, and a plain cube gets evenly sized zones', () => {
    const m = clusters(2, 90, { sub: false, tower: true }); const s = show(m); const r = splitZones(m, itemsOf(s, m), s.fps, buildScene(s).durationFrames, 'mixed');
    const inA = (z: (typeof r.zones)[number]) => z.ids.filter((id) => id.startsWith('c0-')).length;
    for (const z of r.zones) expect(Math.min(inA(z), z.ids.length - inA(z)), 'a zone straddles both clusters').toBeLessThanOrEqual(Math.ceil(z.ids.length * 0.1));
    const c = synth(300, false); const sc = show(c); const rc = splitZones(c, itemsOf(sc, c), sc.fps, buildScene(sc).durationFrames, 'mixed'); const xc = zoneMetrics(c, rc.atoms, rc.zones, sc.fps);
    expect(xc.sizeRatio).toBeLessThanOrEqual(3);
  });
  it('tiny pieces merge: many 4-part submodels do not become 4-part zones', () => {
    const m = clusters(12, 4, { sub: true, gap: 90 }); const s = show(m); const r = splitZones(m, itemsOf(s, m), s.fps, buildScene(s).durationFrames, 'mixed');
    expect(r.zones.length).toBeLessThanOrEqual(8); for (const z of r.zones) expect(z.parts).toBeGreaterThanOrEqual(C.zones.minParts);
  });
  it('a model whose parts are bounds-only (no boxes) still splits (positions plus a small margin)', () => {
    const m = sample('voltron'); expect(m.parts).toBeUndefined(); const s = show(m); const r = splitZones(m, itemsOf(s, m), s.fps, buildScene(s).durationFrames);
    expect(r.zones.length).toBeGreaterThanOrEqual(3);
  });
});

/** 서브모델 A (큰 것: 위아래 두 덩어리 · 150부품) 다음 서브모델 B (작은 것: 30부품, 멀리) — 계층형이 A는 안쪽에서 쪼개고 B는 한 구도로 두는지 */
function bigThenSmall(): ModelInfo {
  const instances: { id: string; part: number; step: null; submodel: number; transform: number[] }[] = [];
  for (let i = 0; i < 150; i++) instances.push({ id: `a${i}`, part: 0, step: null, submodel: 0, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, (i % 5) * 16, (i < 75 ? 0 : 300) + Math.floor((i % 75) / 25) * 9.6, (Math.floor(i / 5) % 5) * 16, 1] });
  for (let i = 0; i < 30; i++) instances.push({ id: `b${i}`, part: 0, step: null, submodel: 1, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 600 + (i % 5) * 16, 700 + Math.floor(i / 25) * 9.6, (Math.floor(i / 5) % 5) * 16, 1] });
  return modelInfoOf({ min: [0, 0, 0], max: [700, 720, 80] }, instances, { ...BRICK, submodels: [{ id: 0, name: 'big' }, { id: 1, name: 'small' }] });
}
describe('showcase zones: hierarchy (submodels first, then inside)', () => {
  it('a big submodel is split inside (sub-zones share a parent), a small one is one zone, and no zone mixes the two', () => {
    const m = bigThenSmall(); const s = show(m); const r = splitZones(m, itemsOf(s, m), s.fps, buildScene(s).durationFrames, 'hierarchy');
    const subOf = (z: (typeof r.zones)[number]) => new Set(z.ids.map((id) => id[0]));
    for (const z of r.zones) { const n = z.ids.filter((id) => id[0] === z.ids[0]![0]).length; expect(n / z.ids.length, `zone ${z.a}-${z.b} mixes submodels (${[...subOf(z)]})`).toBeGreaterThanOrEqual(0.85); } // 이웃 서브모델은 겹쳐 날아와 경계의 몇 부품은 넘나든다
    const major = (z: (typeof r.zones)[number]) => (z.ids.filter((id) => id[0] === 'a').length >= z.ids.length / 2 ? 'a' : 'b'); const aZones = r.zones.filter((z) => major(z) === 'a'), bZones = r.zones.filter((z) => major(z) === 'b');
    expect(aZones.length, 'big submodel is split inside').toBeGreaterThanOrEqual(2); expect(new Set(aZones.map((z) => z.parent)).size).toBe(1);
    expect(bZones.length, 'small submodel is a single zone').toBe(1); expect(bZones[0]!.parent).not.toBe(aZones[0]!.parent);
    expect(r.zones.length).toBeLessThanOrEqual(C.zones.max);
  });
  it('without submodels (or with a single one) it falls back to the flat split: every zone is its own group', () => {
    for (const make of [() => synth(300, true), () => synth(300, false), () => clusters(1, 40, { sub: true })]) {
      const m = make(); const s = show(m); const dur = buildScene(s).durationFrames; const items = itemsOf(s, m);
      const h = splitZones(m, items, s.fps, dur, 'hierarchy'); const f = splitZones(m, items, s.fps, dur, 'mixed');
      expect(h.cuts).toEqual(f.cuts); expect(h.zones.map((z) => z.parent)).toEqual(h.zones.map((_, i) => i));
    }
  });
  it('very many tiny submodels are grouped (zones stay at the cap, each with the minimum parts), and the groups keep submodels whole', () => {
    const m = clusters(30, 5, { sub: true, gap: 60 }); const s = show(m); const r = splitZones(m, itemsOf(s, m), s.fps, buildScene(s).durationFrames, 'hierarchy');
    expect(r.zones.length).toBeLessThanOrEqual(C.zones.max); for (const z of r.zones) expect(z.parts).toBeGreaterThanOrEqual(C.zones.minParts);
    expect(zoneMetrics(m, r.atoms, r.zones, s.fps).cutInside).toBe(0);
  });
  it('the camera moves shorter between sub-zones of one submodel group than between groups', () => {
    const m = bigThenSmall(); const s = show(m); const b = buildScene(s); const plan = showcasePlanOf(s, b, m.bounds)!; const r = splitZones(m, itemsOf(s, m), s.fps, b.durationFrames);
    const intraMax = Math.round(C.travelSecondsIntra * s.fps); let intra = 0, inter = 0, interLonger = false;
    r.zones.forEach((z, i) => { if (i + 1 >= r.zones.length) return; const t = plan.shots[i]!.travelFrames ?? 0; if (r.zones[i + 1]!.parent === z.parent) { intra++; expect(t, `intra transition ${i}`).toBeLessThanOrEqual(intraMax); } else { inter++; if (t > intraMax) interLonger = true; } });
    expect(intra).toBeGreaterThanOrEqual(1); expect(inter).toBeGreaterThanOrEqual(1); expect(interLonger, 'a transition between groups is longer than the sub-zone one').toBe(true);
  });
});

describe('showcase zones: camera and highlight follow the zones', () => {
  for (const [name, make] of Object.entries({ 'ginger 1461': ginger, '4 submodels': MODELS['4 submodels']!, 'cube 300 (steps)': MODELS['cube 300 (steps)']!, 'car 61': MODELS['car 61']! })) {
    it(`${name}: one shot per zone, the highlight is on while its zone builds and off between zones and on the last frame`, () => {
      const m = make(); const s = show(m); const b = buildScene(s); const plan = showcasePlanOf(s, b, m.bounds)!; const ctx = { models: { m } };
      expect(plan.zones.length).toBe(plan.compositions); expect(plan.shots.length).toBe(plan.compositions + 1); // 구역마다 구도 + 마지막 와이드
      const hl = (lf: number) => evaluate(s, b.startFrame + lf, ctx)!.model!.highlight;
      plan.comps.forEach((c, i) => {
        expect(plan.shots[i]!.frame, `shot ${i} is set before its zone's first part lands`).toBeLessThanOrEqual(Math.round(c.start));
        const mid = Math.round((c.start + c.end) / 2); const h = hl(mid);
        expect(h, `zone ${i} lit at its middle (${mid})`).not.toBeNull(); expect(h!.look).toBe('cinematic'); expect(h!.amount).toBeGreaterThan(0.9); expect(h!.amount).toBeLessThanOrEqual(1);
        expect(h!.ids.length, `zone ${i} lights its ${c.parts} parts`).toBe(c.parts);
        if (i) { // 이웃 구역 사이에서 값이 0을 지나간다 (구역이 바뀔 때 ids가 튀지 않는다)
          const gap = Math.round((plan.comps[i - 1]!.end + c.start) / 2); const g = hl(gap); expect(g === null || g.amount < 0.2, `between zones ${i - 1} and ${i}: ${g?.amount}`).toBe(true);
        }
      });
      expect(hl(b.durationFrames - 1), 'no highlight on the last frame').toBeNull();
      for (let lf = 0; lf < b.durationFrames; lf += 5) { const h = hl(lf); if (h) { expect(h.amount).toBeGreaterThan(0); expect(h.amount).toBeLessThanOrEqual(1); expect(h.dimOthers).toBeCloseTo(C.highlight.dim, 6); } }
      // 프레임 하나의 값은 그 프레임만으로 정해진다 (역재생 · 임의 프레임)
      const f = Math.round((plan.comps[0]!.start + plan.comps[0]!.end) / 2); const a = hl(f); hl(b.durationFrames - 3); hl(1); expect(hl(f)).toEqual(a);
    });
  }
  it('zone windows never overlap and are 0 at both edges (pure function)', () => {
    const m = ginger(); const s = show(m); const b = buildScene(s); const plan = showcasePlanOf(s, b, m.bounds)!;
    plan.zones.forEach((z, i) => { expect(zoneHighlightAt([z], z.s)).toBeNull(); expect(zoneHighlightAt([z], z.e)).toBeNull(); if (i) expect(z.s).toBeGreaterThanOrEqual(plan.zones[i - 1]!.e); });
    expect(zoneHighlightAt(plan.zones, -5)).toBeNull(); expect(zoneHighlightAt(plan.zones, b.durationFrames + 5)).toBeNull();
  });
  it('a model with a single zone has no highlight (nothing to tell apart), and the old showcase (v1) never highlights', () => {
    const m = clusters(1, 6, { sub: false }); const s = show(m); const plan = showcasePlanOf(s, buildScene(s), m.bounds);
    expect(plan, 'a model with part boxes gets a plan').not.toBeNull();
    expect(plan!.zones.length, 'one zone window means no highlight is scheduled').toBeLessThanOrEqual(1);
    expect(plan!.compositions, 'one zone → one shot for it + the final wide shot').toBe(1);
    expect(plan!.shots.length).toBe(2);
    const b1 = buildScene(s); for (let lf = 0; lf < b1.durationFrames; lf += 7) expect(evaluate(s, b1.startFrame + lf, { models: { m } })!.model!.highlight, `frame ${lf}`).toBeNull();
    const g = ginger(); const old: ProjectSnapshot = { ...show(g), templateSlug: 'cinematic-reveal-v1' }; const bo = buildScene(old);
    for (let lf = 0; lf < bo.durationFrames; lf += 9) expect(evaluate(old, bo.startFrame + lf, { models: { m: g } })!.model!.highlight).toBeNull();
  });
  it('the highlight does not reach the other scenes (Opening, Reveal)', () => {
    const m = ginger(); const s = show(m); const sc = sortedScenes(s.scenes);
    for (const x of [sc[0]!, sc[2]!]) for (let lf = 0; lf < x.durationFrames; lf += 11) expect(evaluate(s, x.startFrame + lf, { models: { m } })!.model!.highlight).toBeNull();
  });
  it('yawOffsetDeg is part of the plan cache key: same tracks, different offset → different camera', () => {
    const m = ginger(); const s = show(m); const b = buildScene(s);
    const withOffset = (deg: number): ProjectSnapshot => ({ ...s, scenes: s.scenes.map((x) => x.id === b.id ? { ...x, cameraTrack: { ...x.cameraTrack, options: { ...x.cameraTrack.options, yawOffsetDeg: deg } } } : x) });
    const s0 = withOffset(0), s60 = withOffset(60); const b0 = buildScene(s0), b60 = buildScene(s60);
    expect(b0.animationTracks, 'same track array (the cache is keyed on it)').toBe(b60.animationTracks);
    const p0 = showcasePlanOf(s0, b0, m.bounds)!, p60 = showcasePlanOf(s60, b60, m.bounds)!;
    expect(p60).not.toBe(p0);
    expect(p60.shots.map((x) => x.yawDeg), 'the offset turns the shots').not.toEqual(p0.shots.map((x) => x.yawDeg));
    expect(showcasePlanOf(withOffset(0), buildScene(withOffset(0)), m.bounds)).toBe(p0); // 같은 값이면 기억한 계획을 그대로
  });
});
