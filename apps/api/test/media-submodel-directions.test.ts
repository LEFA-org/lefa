// 서브모델별 조립 방향의 읽기 · 고치기 (submodel-directions): 목록 · 덮어쓰기 · Reset all · 트랙 방향이 바뀌어도 남는 덮어쓰기 · 날아오는 프레임.
// 실제 시드 샘플 셋(Sample Car · Gingerbread House · Voltron)의 서브모델로 본다 (순수, DB 없음)
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildDirectionsOf, buildFlightFrame, buildProjectFromTemplate, buildTargetsOf, evaluate, modelInfoOf, resetSubmodelDirectionsIn, setBuildDirectionIn, setSubmodelDirectionIn,
  type ModelInfo, type ProjectSnapshot,
} from '../src/lib/media-scene';

type Sample = { title: string; bounds: ModelInfo['bounds']; submodels: { id: number; name: string }[]; instances: [number, number, number, number, number][] };
const FX = JSON.parse(readFileSync(new URL('./fixtures/assembly-samples.json', import.meta.url), 'utf8')) as Record<'car' | 'ginger' | 'voltron', Sample>;
const sample = (n: 'car' | 'ginger' | 'voltron'): ModelInfo => modelInfoOf(FX[n].bounds,
  FX[n].instances.map(([step, submodel, x, y, z], i) => ({ id: String(i), step, submodel, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1] })), { submodels: FX[n].submodels });
const GINGER = sample('ginger'); const CAR = sample('car'); const VOLTRON = sample('voltron');
// 쇼케이스(옛 Satisfying Build를 합친 것 — 템플릿 통합 S2)의 실제 단계 조립
const satisfying = (model: ModelInfo) =>
  buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: true, partCount: model.instances.length, model }).snapshot;
const track = (s: ProjectSnapshot) => s.scenes.flatMap((x) => x.animationTracks).find((a) => a.kind === 'assemble')!;
const must = (r: ReturnType<typeof setSubmodelDirectionIn>) => { if (!r.ok) throw new Error(r.reason); return r.snapshot; };

describe('build directions: reading the list', () => {
  const s = satisfying(GINGER); const targets = buildTargetsOf(s);
  it('one target per assemble track; the list has one row per sub-model with parts, nothing set at first', () => {
    expect(targets).toHaveLength(1);
    const v = buildDirectionsOf(s, targets, GINGER)!;
    expect(v.rows).toHaveLength(53);
    expect(v).toMatchObject({ trackDirection: 'outward', autoDirection: 'outward', set: 0, stale: 0 });
    expect(v.rows[0]).toMatchObject({ id: 1, key: 'submodel:1', name: 'House', direction: null });
  });
  it('one sub-model or none → no list (the screen says why)', () => {
    expect(buildDirectionsOf(satisfying(CAR), buildTargetsOf(satisfying(CAR)), CAR)).toBeNull();
    expect(buildDirectionsOf(s, [], GINGER)).toBeNull();
  });
  it('no assemble track → no targets', () => {
    const hero = buildProjectFromTemplate('hero-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: false, partCount: 10, model: GINGER }).snapshot;
    expect(buildTargetsOf(hero)).toEqual([]);
  });
});

describe('build directions: editing', () => {
  const base = satisfying(GINGER); const targets = buildTargetsOf(base);
  it('a sub-model gets its own side and the row is marked set — even when it equals the track direction', () => {
    const a = must(setSubmodelDirectionIn(base, targets, 2, 'left'));
    const b = must(setSubmodelDirectionIn(a, targets, 3, 'outward'));
    const v = buildDirectionsOf(b, targets, GINGER)!;
    expect(v.rows.filter((r) => r.direction).map((r) => [r.id, r.direction])).toEqual([[2, 'left'], [3, 'outward']]);
    expect(v.set).toBe(2);
    expect(track(base).directions).toBeUndefined(); // the input is not changed
  });
  it('Default (null) removes just that one; the field goes away when the last one is gone', () => {
    const a = must(setSubmodelDirectionIn(must(setSubmodelDirectionIn(base, targets, 2, 'left')), targets, 3, 'above'));
    const b = must(setSubmodelDirectionIn(a, targets, 2, null));
    expect(track(b).directions).toEqual({ 'submodel:3': 'above' });
    expect('directions' in track(must(setSubmodelDirectionIn(b, targets, 3, null)))).toBe(false);
  });
  it('Reset all clears every override and leaves the track direction; with nothing set it changes nothing', () => {
    const a = must(setSubmodelDirectionIn(must(setSubmodelDirectionIn(setBuild(base, 'below'), targets, 2, 'left')), targets, 5, 'right'));
    const r = must(resetSubmodelDirectionsIn(a, targets));
    expect('directions' in track(r)).toBe(false);
    expect(track(r).direction).toBe('below');
    expect(must(resetSubmodelDirectionsIn(base, targets))).toEqual(base);
  });
  it('changing the track direction keeps the overrides, and Auto goes back to the template direction', () => {
    const a = must(setSubmodelDirectionIn(base, targets, 2, 'left'));
    const b = must(setBuildDirectionIn(a, targets, 'above', 'outward'));
    expect(track(b)).toMatchObject({ direction: 'above', directions: { 'submodel:2': 'left' } });
    const v = buildDirectionsOf(b, targets, GINGER)!;
    expect(v).toMatchObject({ trackDirection: 'above', set: 1 });
    expect(track(must(setBuildDirectionIn(b, targets, null, v.autoDirection))).direction).toBe('outward');
  });
  it('a locked track is refused and nothing changes', () => {
    const locked: ProjectSnapshot = { ...base, scenes: base.scenes.map((sc) => ({ ...sc, animationTracks: sc.animationTracks.map((a) => (a.kind === 'assemble' ? { ...a, locked: true } : a)) })) };
    expect(setSubmodelDirectionIn(locked, targets, 2, 'left')).toEqual({ ok: false, reason: 'locked' });
    expect(setBuildDirectionIn(locked, targets, 'left', 'outward')).toEqual({ ok: false, reason: 'locked' });
  });
  it('overrides for sub-models the model does not have are counted apart (stale), not as rows', () => {
    const a = must(setSubmodelDirectionIn(base, targets, 2, 'left'));
    const s2: ProjectSnapshot = { ...a, scenes: a.scenes.map((sc) => ({ ...sc, animationTracks: sc.animationTracks.map((x) => (x.kind === 'assemble' ? { ...x, directions: { ...x.directions, 'submodel:999': 'back' as const } } : x)) })) };
    expect(buildDirectionsOf(s2, targets, GINGER)).toMatchObject({ set: 1, stale: 1 });
  });
});

function setBuild(s: ProjectSnapshot, d: 'below'): ProjectSnapshot { return must(setBuildDirectionIn(s, buildTargetsOf(s), d, 'outward')); }

describe('build directions: what the preview shows', () => {
  /** 그 프레임에서 서브모델의 부품이 가진 offset (보이는 것만) */
  const offsets = (s: ProjectSnapshot, model: ModelInfo, frame: number, sub: number) => {
    const st = evaluate(s, frame, { models: { m: model } })!.model!.instances;
    return model.instances.filter((i) => i.submodel === sub).map((i) => st[i.id]).filter((x) => x && x.visible && Math.hypot(...x.offset) > 1e-6).map((x) => x!.offset);
  };
  it('the flight frame is inside the track and some part of that sub-model is in the air', () => {
    const s = satisfying(GINGER); const t = buildTargetsOf(s)[0]!; const a = track(s);
    const sc = s.scenes.find((x) => x.id === t.sceneId)!;
    for (const sub of [1, 2, 10, 30, 52]) {
      const f = buildFlightFrame(s, t, sub, GINGER)!;
      expect(f).toBeGreaterThanOrEqual(sc.startFrame + a.startFrame);
      expect(f).toBeLessThan(sc.startFrame + a.startFrame + a.durationFrames);
      expect(offsets(s, GINGER, f, sub).length, `sub-model ${sub}`).toBeGreaterThan(0);
    }
  });
  it('Left makes that sub-model arrive from the left (negative x), Right from the right, Above from above — and only that one changes', () => {
    const s = satisfying(VOLTRON); const t = buildTargetsOf(s); const sub = 1; const other = 2;
    const f = buildFlightFrame(s, t[0]!, sub, VOLTRON)!;
    const before = offsets(s, VOLTRON, f, other);
    for (const [d, axis, sign] of [['left', 0, -1], ['right', 0, 1], ['above', 1, 1], ['below', 1, -1], ['front', 2, 1], ['back', 2, -1]] as const) {
      const x = must(setSubmodelDirectionIn(s, t, sub, d));
      const moved = offsets(x, VOLTRON, f, sub);
      expect(moved.length, d).toBeGreaterThan(0);
      for (const o of moved) { expect(Math.sign(o[axis]), `${d} axis ${axis}`).toBe(sign); expect(Math.abs(o[axis])).toBeGreaterThan(Math.hypot(...o) * 0.99); }
      expect(offsets(x, VOLTRON, f, other)).toEqual(before);
    }
  });
  it('at the end of the track every part is back in place whatever the overrides say', () => {
    const s = satisfying(GINGER); const t = buildTargetsOf(s);
    const x = must(setSubmodelDirectionIn(must(setSubmodelDirectionIn(s, t, 2, 'left')), t, 3, 'below'));
    const sc = x.scenes.find((y) => y.id === t[0]!.sceneId)!; const a = track(x);
    const st = evaluate(x, sc.startFrame + a.startFrame + a.durationFrames - 1, { models: { m: GINGER } })!.model!.instances;
    for (const v of Object.values(st)) { expect(v.visible).toBe(true); expect(Math.hypot(...v.offset)).toBeLessThan(1e-6); }
  });
  it('a part-unit assemble track has no schedule: the frame is the middle of the track', () => {
    const s = satisfying(CAR); const t = buildTargetsOf(s)[0]!; const a = track(s);
    const sc = s.scenes.find((x) => x.id === t.sceneId)!;
    expect(buildFlightFrame(s, t, 0, CAR)).toBe(sc.startFrame + a.startFrame + Math.round(0.5 * (a.durationFrames - 1)));
  });
});

describe('build directions: files with real build steps', () => {
  const offsets = (s: ProjectSnapshot, model: ModelInfo, frame: number, sub: number) => {
    const st = evaluate(s, frame, { models: { m: model } })!.model!.instances;
    return model.instances.filter((i) => i.submodel === sub).map((i) => st[i.id]).filter((x) => x && x.visible && Math.hypot(...x.offset) > 1e-6).map((x) => x!.offset);
  };
  it.each([['ginger', GINGER, 1], ['voltron', VOLTRON, 1]] as const)('%s: the template track follows the steps by sub-model, and a direction still changes where that sub-model comes from', (_n, model, sub) => {
    const s = satisfying(model); const a = track(s); const t = buildTargetsOf(s);
    expect(a).toMatchObject({ unit: 'submodel', order: 'build-step', direction: 'outward' });
    const f = buildFlightFrame(s, t[0]!, sub, model)!;
    const before = offsets(s, model, f, sub);
    const left = offsets(must(setSubmodelDirectionIn(s, t, sub, 'left')), model, f, sub);
    expect(before.length).toBeGreaterThan(0);
    expect(left.length).toBeGreaterThan(0);
    for (const o of left) { expect(o[0]).toBeLessThan(0); expect(Math.abs(o[0])).toBeGreaterThan(Math.hypot(...o) * 0.99); }
    expect(JSON.stringify(left)).not.toBe(JSON.stringify(before));
  });
  it('Sample Car is one piece: no list, whatever the steps', () => {
    expect(track(satisfying(CAR)).unit).toBe('part');
    expect(buildDirectionsOf(satisfying(CAR), buildTargetsOf(satisfying(CAR)), CAR)).toBeNull();
  });
});

describe('build directions: the preview frame for a part-unit track (Fine-tune "Build up")', () => {
  /** Fine-tune의 새 애니메이션 기본: 부품 단위 · 단계 순서 */
  const partUnit = (model: ModelInfo, order: 'build-step' | 'seeded' | 'bottom-up'): ProjectSnapshot => {
    const s = satisfying(model);
    return { ...s, scenes: s.scenes.map((sc) => ({ ...sc, animationTracks: sc.animationTracks.map((a) => (a.kind === 'assemble' ? { ...a, unit: 'part' as const, order, direction: 'above' as const } : a)) })) };
  };
  it.each([['ginger', GINGER], ['voltron', VOLTRON]] as const)('%s: at the frame we move to, some part of every sub-model is in the air (offset not 0)', (_n, model) => {
    for (const order of ['build-step', 'seeded', 'bottom-up'] as const) {
      const s = partUnit(model, order); const t = buildTargetsOf(s)[0]!;
      const left = must(setSubmodelDirectionIn(s, [t], model.instances[0]!.submodel as number, 'left'));
      expect(track(left).unit).toBe('part');
      const subs = [...new Set(model.instances.map((i) => i.submodel).filter((x): x is number => typeof x === 'number'))];
      for (const sub of subs) {
        const f = buildFlightFrame(s, t, sub, model)!;
        const st = evaluate(s, f, { models: { m: model } })!.model!.instances;
        const air = model.instances.filter((i) => i.submodel === sub && st[i.id]?.visible && Math.hypot(...st[i.id]!.offset) > 1e-6).length;
        expect(air, `${order} sub-model ${sub} at frame ${f}`).toBeGreaterThan(0);
      }
    }
  });
});

describe('build directions: model version swap', () => {
  it('directions of sub-models the new version lacks are dropped and counted apart from lost parts', async () => {
    const { swapModel } = await import('../src/lib/media-scene');
    const s = satisfying(GINGER); const t = buildTargetsOf(s);
    const x = must(setSubmodelDirectionIn(must(setSubmodelDirectionIn(s, t, 2, 'left')), t, 3, 'right'));
    const next = { bounds: GINGER.bounds, instances: GINGER.instances.filter((i) => i.submodel !== 3) };
    const r = swapModel(x, 'm', 'm2', null, next);
    const a = r.snapshot.scenes.flatMap((sc) => sc.animationTracks).find((y) => y.kind === 'assemble')!;
    expect(a.directions).toEqual({ 'submodel:2': 'left' });
    expect(r.report.removed.find((y) => y.id === a.id)).toMatchObject({ directions: 1, whole: false });
    expect(swapModel(s, 'm', 'm2', null, { bounds: GINGER.bounds, instances: GINGER.instances }).report.removed).toEqual([]);
  });
});
