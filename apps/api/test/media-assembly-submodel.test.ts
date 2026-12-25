// 서브모델 단위 조립 (슬라이스 S3 · 항목 9 · 10의 엔진): 템플릿 기본값 · 서브모델이 한 덩어리로 차례로 · 서브모델마다 다른 방향 · 서브모델별 방향 덮어쓰기 ·
// 끝에서 원래 모습 · 예전 트랙은 그대로. 실제 시드 샘플 세 개(Sample Car · Gingerbread House · Voltron)의 단계 · 서브모델 · 부품 자리로 본다 (순수, DB 없음)
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  animationKindPatch, assemblyMotionOf, buildProjectFromTemplate, createAnimationTrack, createScene, emptySnapshot, evaluate, modelInfoOf, setSubmodelDirection,
  submodelChoices, submodelsInUse, swapModel, validateSnapshot, type AnimationTrack, type ModelInfo, type ProjectSnapshot, type Vec3,
} from '../src/lib/media-scene';
import { setBuildFirst } from '../src/lib/media-scene/visual-build';
import { gridModel } from './media-scene-fixture';

type Sample = { title: string; bounds: ModelInfo['bounds']; submodels: { id: number; name: string }[]; instances: [number, number, number, number, number][] };
const FX = JSON.parse(readFileSync(new URL('./fixtures/assembly-samples.json', import.meta.url), 'utf8')) as Record<'car' | 'ginger' | 'voltron', Sample>;
const sample = (n: 'car' | 'ginger' | 'voltron'): ModelInfo => modelInfoOf(FX[n].bounds,
  FX[n].instances.map(([step, submodel, x, y, z], i) => ({ id: String(i), step, submodel, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1] })), { submodels: FX[n].submodels });
const SAMPLES = { car: sample('car'), ginger: sample('ginger'), voltron: sample('voltron') };

/** 장면 하나 · 트랙 하나 (장면 = 트랙 길이) */
const oneTrack = (a: Partial<AnimationTrack> & Pick<AnimationTrack, 'kind'>, frames = 120): ProjectSnapshot => {
  const sc = createScene({ id: 's', name: 'S', order: 0, startFrame: 0, durationFrames: frames, kind: 'model', assetRefs: ['m'], animationTracks: [createAnimationTrack({ id: 'a', durationFrames: frames, ...a })] });
  return { ...emptySnapshot({ aspect: '1:1', seconds: frames / 30 }), assets: [{ id: 'm', kind: 'model' }], scenes: [sc] };
};
// 쇼케이스(템플릿 통합 S2 — 옛 Satisfying Build를 합친 것)의 조립 장면
const satisfying = (model: ModelInfo | null) =>
  buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: true, partCount: model?.instances.length ?? null, durationS: 20, ...(model ? { model } : {}) }).snapshot; // 20초: Build 10초 안에서 서브모델 순서를 본다 (기본 14초의 Build 7초는 115개 서브모델이 한 프레임도 안 걸리는 것이 생긴다)
const assembleScene = (s: ProjectSnapshot) => s.scenes.find((sc) => sc.animationTracks.some((a) => a.kind === 'assemble'))!;

/** 트랙을 처음부터 끝까지 돌려 부품마다 처음 보이는 프레임 · 처음 움직인 방향 (단위 벡터) */
function trace(s: ProjectSnapshot, model: ModelInfo) {
  const sc = assembleScene(s); const a = sc.animationTracks.find((x) => x.kind === 'assemble')!;
  const appear = new Map<string, number>(); const dir = new Map<string, Vec3>();
  /** 프레임마다 날아오는 중인 서브모델 수 · 서브모델마다 날아온 첫 · 끝 프레임 */
  const inAir: number[] = []; const flying = new Map<number, [number, number]>();
  const subOf = new Map(model.instances.map((i) => [i.id, i.submodel ?? -1]));
  for (let f = a.startFrame; f < a.startFrame + a.durationFrames; f++) {
    const st = evaluate(s, sc.startFrame + f, { models: { m: model } })!.model!.instances;
    const now = new Set<number>();
    for (const [id, x] of Object.entries(st)) if (x.visible && Math.hypot(...x.offset) > 1e-9) now.add(subOf.get(id)!);
    inAir.push(now.size);
    for (const k of now) { const r = flying.get(k); if (r) r[1] = f; else flying.set(k, [f, f]); }
    for (const i of model.instances) {
      if (appear.has(i.id)) continue;
      const x = st[i.id];
      if (x && !x.visible) continue;
      appear.set(i.id, f);
      const L = x ? Math.hypot(...x.offset) : 0;
      if (x && L > 1e-6) dir.set(i.id, x.offset.map((v) => v / L) as Vec3);
    }
  }
  return { sc, a, appear, dir, inAir, flying };
}

describe('assembly by sub-model: template defaults', () => {
  it('two or more sub-models with parts → sub-model unit from outside; one or none → parts from above (and no model → as before)', () => {
    expect(submodelsInUse(SAMPLES.car)).toEqual([0]);
    expect(submodelsInUse(SAMPLES.ginger).length).toBe(53); // 54 in the list, main.ldr holds no parts directly
    expect(submodelsInUse(SAMPLES.voltron).length).toBe(115);
    expect(assemblyMotionOf(SAMPLES.car)).toEqual({ unit: 'part', direction: 'above' });
    expect(assemblyMotionOf(SAMPLES.ginger)).toEqual({ unit: 'submodel', direction: 'outward' });
    expect(assemblyMotionOf(null)).toEqual({ unit: 'part', direction: 'above' });
    for (const [model, unit, direction] of [[SAMPLES.car, 'part', 'above'], [SAMPLES.ginger, 'submodel', 'outward'], [SAMPLES.voltron, 'submodel', 'outward'], [null, 'part', 'above']] as const) {
      expect(assembleScene(satisfying(model)).animationTracks[0]).toMatchObject({ kind: 'assemble', order: 'build-step', unit, direction });
      const cine = buildProjectFromTemplate('cinematic-reveal', { aspect: '16:9', hasModel: true, modelAssetId: 'm', hasBuildSteps: true, ...(model ? { model } : {}) }).snapshot;
      expect(assembleScene(cine).animationTracks[0]).toMatchObject({ unit, direction });
    }
  });

  it('Assembly Preview (director) builds each cut by sub-model when there are two or more', () => {
    for (const [model, unit, direction] of [[SAMPLES.voltron, 'submodel', 'outward'], [SAMPLES.car, 'part', 'above'], [gridModel(), 'submodel', 'outward']] as const) {
      const s = buildProjectFromTemplate('assembly-preview', { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: true, model }).snapshot;
      expect(s.templateSlug).toBe('assembly-preview');
      const builds = s.scenes.flatMap((sc) => sc.animationTracks.filter((a) => a.kind === 'assemble'));
      expect(builds.length).toBeGreaterThan(0);
      for (const a of builds) expect(a).toMatchObject({ unit, direction });
    }
  });

  it('the visual build (no steps) stacks by sub-model too when the model is given', () => {
    const s = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: false, model: SAMPLES.voltron }).snapshot; // 단계가 없으면 기본은 짧은 컷
    const on = setBuildFirst(s, true, { model: SAMPLES.voltron }); if (!on.ok) throw new Error(on.reason);
    expect(assembleScene(on.snapshot).animationTracks[0]).toMatchObject({ order: 'bottom-up', unit: 'submodel', direction: 'outward' });
    expect(on.snapshot.scenes).toEqual(buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', model: SAMPLES.voltron, buildFirst: true }).snapshot.scenes);
    const plain = setBuildFirst(s, true); if (!plain.ok) throw new Error(plain.reason);
    expect(assembleScene(plain.snapshot).animationTracks[0]).toMatchObject({ order: 'bottom-up', unit: 'part', direction: 'above' });
  });

  it('turning a sub-model build into an explode and back keeps it coming from outside (part builds go back to above)', () => {
    const a = createAnimationTrack({ id: 'a', kind: 'explode', durationFrames: 10, unit: 'submodel', direction: 'outward' });
    expect(animationKindPatch(a, 'assemble').direction).toBeUndefined();
    expect(animationKindPatch({ ...a, unit: 'part' }, 'assemble').direction).toBe('above');
  });
});

describe('assembly by sub-model: the three seeded samples', () => {
  for (const name of ['ginger', 'voltron'] as const) {
    it(`${FX[name].title}: one sub-model after another — at most two in the air at any frame, in first-step order, parts inside by step`, () => {
      const model = SAMPLES[name]; const s = satisfying(model);
      const { appear, a, inAir, flying } = trace(s, model);
      expect(appear.size).toBe(model.instances.length);
      // 실제 겹침: 프레임마다 날아오는 중인(보이고 · 자리에서 떨어진) 부품의 서브모델 수
      const most = Math.max(...inAir);
      expect(most).toBeLessThanOrEqual(2);
      expect(most).toBe(2); // 이웃한 서브모델은 조금 겹친다 (뚝 끊기지 않게)
      expect(inAir.filter((n) => n === 0).length).toBeLessThan(inAir.length * 0.05); // 빈 틈 없이 이어진다
      // 서브모델마다 날아오는 프레임 구간: 셋째는 첫째가 다 붙은 뒤에 시작한다 · 시작 순서는 첫 단계 순
      const subs = [...flying.keys()].sort((x, y) => flying.get(x)![0] - flying.get(y)![0] || flying.get(x)![1] - flying.get(y)![1]);
      expect(subs.length).toBe(submodelsInUse(model).length);
      for (let i = 2; i < subs.length; i++) expect(flying.get(subs[i]!)![0]).toBeGreaterThan(flying.get(subs[i - 2]!)![1]);
      const minStep = (k: number) => Math.min(...model.instances.filter((i) => i.submodel === k).map((i) => i.step!));
      for (let i = 1; i < subs.length; i++) if (flying.get(subs[i]!)![0] > flying.get(subs[i - 1]!)![0]) expect(minStep(subs[i]!)).toBeGreaterThanOrEqual(minStep(subs[i - 1]!));
      // 서브모델 안: 단계가 늦은 부품이 앞 단계 부품보다 먼저 보이지 않는다
      for (const k of subs) {
        const parts = model.instances.filter((i) => i.submodel === k);
        for (const p of parts) for (const q of parts) if (p.step! < q.step!) expect(appear.get(p.id)!).toBeLessThanOrEqual(appear.get(q.id)!);
      }
      // 장면 안에서 끝난다
      expect(Math.max(...appear.values())).toBeLessThan(a.startFrame + a.durationFrames);
    });

    it(`${FX[name].title}: the sub-models come from different sides — never from below, the main body from above`, () => {
      const model = SAMPLES[name]; const { dir } = trace(satisfying(model), model);
      const bySub = new Map<number, Vec3>();
      for (const i of model.instances) { const d = dir.get(i.id); if (d && !bySub.has(i.submodel!)) bySub.set(i.submodel!, d); }
      const keys = new Set([...bySub.values()].map((d) => d.map((v) => v.toFixed(2)).join(',')));
      expect(keys.size).toBeGreaterThan(bySub.size * 0.8);
      for (const d of bySub.values()) expect(d[1]).toBeGreaterThanOrEqual(-1e-9);
      // 모든 부품이 한 서브모델 안에서는 같은 쪽에서 온다
      for (const i of model.instances) { const d = dir.get(i.id); if (d) expect(d.map((v) => v.toFixed(6))).toEqual(bySub.get(i.submodel!)!.map((v) => v.toFixed(6))); }
    });
  }

  it('Gingerbread House: the house body (it covers the middle of the model) comes from above; a window piece from its own side', () => {
    const model = SAMPLES.ginger; const { dir } = trace(satisfying(model), model);
    const house = model.instances.find((i) => i.submodel === 1)!; // "10267 - house"
    expect(dir.get(house.id)).toEqual([0, 1, 0]);
    const piece = model.instances.find((i) => i.submodel === 12)!; // "house-step36"
    expect(dir.get(piece.id)![1]).toBe(0);
  });

  it('Sample Car (one sub-model) is unchanged: part by part, from above', () => {
    const model = SAMPLES.car; const { dir, appear } = trace(satisfying(model), model);
    expect(appear.size).toBe(model.instances.length);
    for (const d of dir.values()) expect(d).toEqual([0, 1, 0]);
  });

  for (const name of ['car', 'ginger', 'voltron'] as const) {
    it(`${FX[name].title}: at the end of the build every part is back in place (the model is never changed)`, () => {
      const model = SAMPLES[name]; const s = satisfying(model); const sc = assembleScene(s); const a = sc.animationTracks[0]!;
      const end = evaluate(s, sc.startFrame + a.startFrame + a.durationFrames - 1, { models: { m: model } })!.model!;
      expect(end.instances).toEqual({}); expect(end.assembled).toBe(1);
      const after = evaluate(s, sc.startFrame + sc.durationFrames - 1, { models: { m: model } })!.model!;
      expect(after.instances).toEqual({});
      // 중간에는 실제로 움직인다 · 진행률이 0 → 1로 늘기만 한다
      let prev = -1;
      for (let f = a.startFrame; f < a.startFrame + a.durationFrames; f += 13) {
        const m = evaluate(s, sc.startFrame + f, { models: { m: model } })!.model!;
        expect(m.assembled!).toBeGreaterThanOrEqual(prev); prev = m.assembled!;
      }
      expect(Object.keys(evaluate(s, sc.startFrame + a.startFrame + Math.round(a.durationFrames / 2), { models: { m: model } })!.model!.instances).length).toBeGreaterThan(0);
    });
  }

  it('Voltron (115 sub-models): the measured overlap stays at two in a 9:16 Satisfying Build and in a short 3-second track', () => {
    const model = SAMPLES.voltron;
    for (const s of [satisfying(model), oneTrack({ kind: 'assemble', unit: 'submodel', direction: 'outward', order: 'build-step' }, 90)]) {
      const { inAir } = trace(s, model);
      expect(Math.max(...inAir)).toBeLessThanOrEqual(2);
    }
    // 처음 프레임에는 첫 서브모델의 첫 부품만 날아오고 나머지는 숨는다
    const s = oneTrack({ kind: 'assemble', unit: 'submodel', direction: 'outward', order: 'build-step' }, 300);
    const f0 = evaluate(s, 0, { models: { m: model } })!.model!.instances;
    expect(Object.values(f0).filter((x) => x.visible).length).toBe(1);
  });
});

describe('per-sub-model direction (AnimationTrack.directions)', () => {
  const model = gridModel(); // 서브모델 1 = 앞 반쪽(z < 0), 2 = 뒤 반쪽
  const offsets = (s: ProjectSnapshot, f: number) => evaluate(s, f, { models: { m: model } })!.model!.instances;
  const dirOf = (s: ProjectSnapshot, sub: number) => {
    for (let f = 0; f < 120; f++) {
      const st = offsets(s, f);
      const hit = model.instances.find((i) => i.submodel === sub && st[i.id]?.visible && Math.hypot(...st[i.id]!.offset) > 1e-6);
      if (hit) { const o = st[hit.id]!.offset; const L = Math.hypot(...o); return o.map((v) => Math.round((v / L) * 1e6) / 1e6); }
    }
    return null;
  };

  it('an override wins over the track direction for that sub-model only (sub-model and part units, assemble and explode)', () => {
    for (const unit of ['submodel', 'part'] as const) for (const kind of ['assemble', 'explode'] as const) {
      const s = oneTrack({ kind, unit, direction: 'above', directions: { 'submodel:2': 'left' } });
      expect(dirOf(s, 1)).toEqual([0, 1, 0]);
      expect(dirOf(s, 2)).toEqual([-1, 0, 0]);
    }
  });

  it('setSubmodelDirection sets, replaces and clears one key; the last clear removes the field; locked · highlight · unknown are refused', () => {
    const s = oneTrack({ kind: 'assemble', unit: 'submodel', direction: 'outward' });
    const r1 = setSubmodelDirection(s, 's', 'a', 2, 'left'); if (!r1.ok) throw new Error(r1.reason);
    expect(r1.value[0]!.directions).toEqual({ 'submodel:2': 'left' });
    const s1 = { ...s, scenes: [{ ...s.scenes[0]!, animationTracks: r1.value }] };
    const r2 = setSubmodelDirection(s1, 's', 'a', 1, 'front'); if (!r2.ok) throw new Error(r2.reason);
    expect(r2.value[0]!.directions).toEqual({ 'submodel:2': 'left', 'submodel:1': 'front' });
    const r3 = setSubmodelDirection(s1, 's', 'a', 2, 'below'); if (!r3.ok) throw new Error(r3.reason);
    expect(r3.value[0]!.directions).toEqual({ 'submodel:2': 'below' });
    const r4 = setSubmodelDirection(s1, 's', 'a', 2, null); if (!r4.ok) throw new Error(r4.reason);
    expect('directions' in r4.value[0]!).toBe(false);
    expect(r4.value[0]).toEqual(s.scenes[0]!.animationTracks[0]);
    expect(setSubmodelDirection(s, 's', 'nope', 1, 'left')).toEqual({ ok: false, reason: 'not-found' });
    expect(setSubmodelDirection(s, 'nope', 'a', 1, 'left')).toEqual({ ok: false, reason: 'not-found' });
    expect(setSubmodelDirection(s, 's', 'a', -1, 'left')).toEqual({ ok: false, reason: 'out-of-range' });
    expect(setSubmodelDirection(s, 's', 'a', 1, 'sideways' as 'left')).toEqual({ ok: false, reason: 'out-of-range' });
    const locked = oneTrack({ kind: 'assemble', locked: true });
    expect(setSubmodelDirection(locked, 's', 'a', 1, 'left')).toEqual({ ok: false, reason: 'locked' });
    const hl = oneTrack({ kind: 'highlight', targetIds: ['submodel:1'] });
    expect(setSubmodelDirection(hl, 's', 'a', 1, 'left')).toEqual({ ok: false, reason: 'out-of-range' });
    // 편집한 스냅샷은 검증을 지난다
    expect(validateSnapshot({ ...s, scenes: [{ ...s.scenes[0]!, animationTracks: r2.value }] }).ok).toBe(true);
  });

  it('the schema takes the optional field and checks keys and values; a snapshot without it is valid as before', () => {
    const base = oneTrack({ kind: 'assemble' });
    expect(validateSnapshot(base).ok).toBe(true);
    const put = (directions: unknown) => ({ ...base, scenes: [{ ...base.scenes[0]!, animationTracks: [{ ...base.scenes[0]!.animationTracks[0]!, directions }] }] });
    expect(validateSnapshot(put({ 'submodel:0': 'outward', 'submodel:12': 'back' })).ok).toBe(true);
    expect(validateSnapshot(put({})).ok).toBe(true);
    for (const bad of [{ 'step:1': 'left' }, { 'submodel:x': 'left' }, { 'submodel:1': 'sideways' }, { submodel: 'left' }, ['left'], 'left', null]) {
      const r = validateSnapshot(put(bad));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.issues.some((x) => x.path.includes('directions'))).toBe(true);
    }
  });

  it('a model swap drops the overrides of sub-models the new version doesn’t have and lists them', () => {
    const s = oneTrack({ kind: 'assemble', unit: 'submodel', direction: 'outward', directions: { 'submodel:1': 'left', 'submodel:2': 'right' } });
    const to = { bounds: model.bounds, instances: model.instances.filter((i) => i.submodel === 1) };
    const { snapshot, report } = swapModel(s, 'm', 'm2', { bounds: model.bounds, instances: model.instances }, to);
    expect(snapshot.scenes[0]!.animationTracks[0]!.directions).toEqual({ 'submodel:1': 'left' });
    expect(report.removed).toEqual([expect.objectContaining({ kind: 'animation', id: 'a', targets: ['submodel:2'], whole: false })]);
    const gone = swapModel(s, 'm', 'm2', null, { bounds: model.bounds, instances: model.instances.map((i) => ({ ...i, submodel: 7 })) });
    expect('directions' in gone.snapshot.scenes[0]!.animationTracks[0]!).toBe(false);
    // 새 버전에 서브모델 정보가 없으면 부품 단위 · 위에서로 되돌린다 (방향 덮어쓰기는 빠지고 목록에 보인다). 분해는 바깥쪽 그대로
    const flat = { bounds: model.bounds, instances: model.instances.map((i) => ({ ...i, submodel: null })) };
    const none = swapModel(s, 'm', 'm2', null, flat);
    expect(none.snapshot.scenes[0]!.animationTracks[0]).toMatchObject({ unit: 'part', direction: 'above' });
    expect('directions' in none.snapshot.scenes[0]!.animationTracks[0]!).toBe(false);
    expect(none.report.removed[0]).toMatchObject({ targets: ['submodel:1', 'submodel:2'], whole: false });
    const ex = oneTrack({ kind: 'explode', unit: 'submodel', direction: 'outward' });
    expect(swapModel(ex, 'm', 'm2', null, flat).snapshot.scenes[0]!.animationTracks[0]).toMatchObject({ unit: 'part', direction: 'outward' });
    expect(swapModel(ex, 'm', 'm2', null, { bounds: model.bounds, instances: model.instances }).snapshot.scenes[0]!.animationTracks[0]).toMatchObject({ unit: 'submodel' });
    const same = swapModel(s, 'm', 'm2', null, { bounds: model.bounds, instances: model.instances });
    expect(same.report.removed).toEqual([]);
    expect(same.snapshot.scenes[0]!.animationTracks[0]!.directions).toEqual({ 'submodel:1': 'left', 'submodel:2': 'right' });
  });

  it('sub-model names for showing them: the shared "10267 - " head and file endings go, sub-models without parts are left out', () => {
    const list = submodelChoices(SAMPLES.ginger);
    expect(list.length).toBe(53);
    expect(list[0]).toEqual({ id: 1, key: 'submodel:1', name: 'House', parts: FX.ginger.instances.filter((x) => x[1] === 1).length });
    expect(list.find((x) => x.id === 2)!.name).toBe('Christmas tree');
    expect(submodelChoices(SAMPLES.car)).toEqual([{ id: 0, key: 'submodel:0', name: 'Model', parts: 61 }]);
    expect(submodelChoices(SAMPLES.voltron).find((x) => x.id === 1)!.name).toBe('Black Lion');
  });
});

describe('saved projects without the new field move exactly as before', () => {
  // 바꾸기 전 main(2c6a82d)의 evaluate로 잰 값: 부품 단위 조립(위 · 바깥 · 왼쪽 / 단계 · 무작위 · 아래 → 위) · 분해(부품 · 서브모델) × 샘플 셋, 여섯 프레임의
  // 부품 번호로 무게를 둔 offset 합 · 숨은 부품 · 회전 · 진행률 (scratch 측정 스크립트와 같은 식)
  const GOLDEN = JSON.parse(readFileSync(new URL('./fixtures/assembly-legacy-digest.json', import.meta.url), 'utf8')) as Record<string, number[]>;
  const TRACKS: Partial<AnimationTrack>[] = [
    { kind: 'assemble', unit: 'part', direction: 'above', order: 'build-step', distanceStuds: 30 },
    { kind: 'assemble', unit: 'part', direction: 'outward', order: 'seeded', spinDeg: 90 },
    { kind: 'assemble', unit: 'part', direction: 'left', order: 'bottom-up' },
    { kind: 'explode', unit: 'part', direction: 'outward', order: 'build-step', distanceFit: 0.35, distanceStuds: 24 },
    { kind: 'explode', unit: 'submodel', direction: 'outward', order: 'seeded' },
  ];
  it('matches the values measured with the code before this change', () => {
    let n = 0;
    for (const [name, model] of Object.entries(SAMPLES)) TRACKS.forEach((t, k) => {
      const s = oneTrack(t as Partial<AnimationTrack> & Pick<AnimationTrack, 'kind'>);
      const d: number[] = [];
      for (const f of [0, 13, 37, 60, 88, 119]) {
        const m = evaluate(s, f, { models: { m: model } })!.model!;
        let sx = 0, sy = 0, sz = 0, hid = 0, rot = 0;
        for (const [id, st] of Object.entries(m.instances)) { const w = Number(id) + 1; sx += st.offset[0] * w; sy += st.offset[1] * w; sz += st.offset[2] * w; if (!st.visible) hid += w; rot += st.rotation[1] * w; }
        d.push(sx, sy, sz, hid, rot, m.assembled ?? -1);
      }
      const want = GOLDEN[`${name}:${k}`]!;
      expect(d.length).toBe(want.length);
      d.forEach((v, i) => expect(Math.abs(v - want[i]!)).toBeLessThan(0.01));
      n++;
    });
    expect(n).toBe(15);
  });
});
