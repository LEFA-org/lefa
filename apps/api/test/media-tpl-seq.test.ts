// Exploded Assembly · Dynamic Assembly · 장면 시퀀스 바꾸기 (P1 템플릿): 등록 · 목록, 장면 구성, 길이(auto · target · fullBuild ±1프레임), 끝 상태, 통과 방지,
// Dynamic의 시퀀스 선택(레지스트리에 있는 종류만), 놓이지 않은 부품(장면 사이 상태 이어받기), 장면 시퀀스 바꾸기. DB 없음
import { describe, expect, it } from 'vitest';
import { DYA_CONFIG } from '../src/lib/media-dynamic-assembly-config';
import { EXA_CONFIG } from '../src/lib/media-exploded-assembly-config';
import { AUTO_FORMULA_TEMPLATES } from '../src/lib/media-length-config';
import { ENGINE_TEMPLATES } from '../src/lib/media-project-config';
import { SCENE_LIMITS, buildProjectFromTemplate, findPenetrationsInScene, listedTemplates, modelStateAt, sortedScenes, validateSnapshot, type ModelInfo, type ProjectSnapshot, type Scene } from '../src/lib/media-scene';
import { applyLengthChoice, setFullBuild } from '../src/lib/media-scene/length-mode';
import { ASSEMBLY_ENGINES } from '../src/lib/media-scene/templates';
import { REGISTRY_SLUGS } from '../src/lib/media-scene/template-registry';
import { listSequences, isSequenceKind } from '../src/lib/media-scene/assembly-sequence';
import { activeSlots, dynamicAssemblyScenes, modelShape, pickSequences, splitSegments } from '../src/lib/media-scene/dynamic-assembly';
import { explodeLayout, explodeOffsetAt } from '../src/lib/media-scene/assembly-sequence';
import { explodedAssemblyScenes } from '../src/lib/media-scene/exploded-assembly';
import { assemblyTracksOf, sceneSequenceOf, sceneScopeIds, setSceneSequence } from '../src/lib/media-scene/scene-sequence';
import { orderParts } from '../src/lib/media-scene/assembly-sequence';
import { big, car, cube, ginger } from './media-seq-fixtures';

const FPS = 30;
const MODELS: Record<string, () => ModelInfo> = { car, cube, ginger: () => ginger(), 'ginger (no steps)': () => ginger({ steps: 'zero' }) };
const build = (slug: string, m: ModelInfo, extra: Record<string, unknown> = {}): ProjectSnapshot =>
  buildProjectFromTemplate(slug as never, { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: m.instances.some((i) => (i.step ?? 0) > 0), title: 'Test', creator: 'Me', partCount: m.instances.length, model: m, ...extra }).snapshot;
const scenesOf = (s: ProjectSnapshot) => sortedScenes(s.scenes);
const expectValid = (s: ProjectSnapshot) => { const v = validateSnapshot(s); expect(v.ok, JSON.stringify(v).slice(0, 600)).toBe(true); };
const ctx = (m: ModelInfo) => ({ models: { m } });

describe('registry and list', () => {
  it('Exploded Assembly is 2nd (after Cinematic Showcase) and Dynamic Assembly 3rd; both show with the V3 flag off; photo-only projects do not get them', () => {
    expect(REGISTRY_SLUGS.slice(0, 3)).toEqual(['cinematic-reveal', 'exploded-assembly', 'dynamic-assembly']);
    for (const v3 of [false, true]) expect(listedTemplates({ v3 }).map((t) => t.slug).slice(0, 3)).toEqual(['cinematic-reveal', 'exploded-assembly', 'dynamic-assembly']);
    expect(Object.keys(ENGINE_TEMPLATES).slice(0, 2)).toEqual(['exploded_assembly', 'dynamic_assembly']);
  });
  it('both assembly templates have their own length formula', () => {
    expect([...AUTO_FORMULA_TEMPLATES].sort()).toEqual([...ASSEMBLY_ENGINES].sort());
  });
});

describe.each(['exploded-assembly', 'dynamic-assembly'])('%s: scenes, length, end state', (slug) => {
  for (const [name, mk] of Object.entries(MODELS)) {
    it(`${name}: valid, Hook first, Reveal last, the text on the last scene, auto length`, () => {
      const m = mk(); const s = build(slug, m); expectValid(s);
      const sc = scenesOf(s); expect(sc[0]!.name).toBe('Hook'); expect(sc[sc.length - 1]!.name).toBe('Reveal'); expect(sc.length).toBeGreaterThanOrEqual(3);
      expect(sc.every((x) => x.kind === 'model')).toBe(true);
      expect(s.templateSlug).toBe(slug); expect(s.durationFrames).toBe(sc.reduce((n, x) => n + x.durationFrames, 0));
      // 장면이 빈틈없이 이어진다
      sc.forEach((x, i) => expect(x.startFrame).toBe(i ? sc[i - 1]!.startFrame + sc[i - 1]!.durationFrames : 0));
    });
    it(`${name}: target length is exact (±1 frame), fullBuild is at least auto, the cap holds`, () => {
      const m = mk(); const auto = build(slug, m);
      for (const sec of [15, 30, 60]) { const s = build(slug, m, { length: { mode: 'target', seconds: sec } }); expect(Math.abs(s.durationFrames - sec * FPS), `${name} ${sec}s`).toBeLessThanOrEqual(1); expectValid(s); }
      const full = build(slug, m, { length: { mode: 'auto', fullBuild: true } });
      expect(full.durationFrames).toBeGreaterThanOrEqual(auto.durationFrames); expect(full.durationFrames).toBeLessThanOrEqual(SCENE_LIMITS.maxTotalSeconds * FPS); expectValid(full);
    });
    it(`${name}: after every assembly scene the moving parts are back at their original transform, and Reveal shows the whole model`, () => {
      const m = mk(); const s = build(slug, m); const sc = scenesOf(s);
      for (const scene of sc) {
        const last = modelStateAt(scene, m, scene.durationFrames - 1, FPS);
        const own = new Set(assemblyTracksOf(scene).flatMap((t) => t.targetIds));
        if (scene.name === 'Reveal' || scene.name === 'Hook') { expect(Object.keys(last.instances).length, `${scene.name}`).toBe(0); continue; }
        // 이 장면이 놓는 부품은 마지막 프레임에 제자리 (상태 없음), 뒤 장면의 부품만 가려져 있다
        const hidden = Object.entries(last.instances).filter(([, v]) => !v.visible).map(([k]) => k); const moved = Object.entries(last.instances).filter(([, v]) => v.visible);
        expect(moved.length, `${scene.name}: ${moved.length} parts not in place at the last frame`).toBe(0);
        if (scene === sc[sc.length - 2]) expect(hidden.length).toBe(0);
        void own;
      }
    });
  }
});

describe('Exploded Assembly: Make it yours', () => {
  it('distance level changes the spread and is saved only when chosen; end-with-disassembly turns Reveal into a reversed explode', () => {
    const m = cube(); const base = build('exploded-assembly', m); expect(base.direction?.motion).toBeUndefined();
    const far = build('exploded-assembly', m, { explode: 'far' }); const near = build('exploded-assembly', m, { explode: 'near' });
    expect(far.direction?.motion).toEqual({ explode: 'far' }); expect(near.direction?.motion).toEqual({ explode: 'near' });
    const dist = (s: ProjectSnapshot) => assemblyTracksOf(scenesOf(s)[1]!)[0]!.start?.distance;
    expect(dist(base)).toBeUndefined(); expect(dist(far)).toBe(EXA_CONFIG.distance.far); expect(dist(near)).toBe(EXA_CONFIG.distance.near);
    expect(build('exploded-assembly', m, { explode: 'normal' }).direction?.motion).toBeUndefined();
    const rev = build('exploded-assembly', m, { endReverse: true }); expectValid(rev);
    expect(rev.direction?.motion).toEqual({ endReverse: true });
    const sc = scenesOf(rev); const reveal = sc[sc.length - 1]!;
    expect(assemblyTracksOf(reveal).length).toBeGreaterThan(0); expect(assemblyTracksOf(reveal).every((t) => t.reverse === true)).toBe(true);
    // 첫 프레임은 완성 모델, 끝은 흩어진 모습
    expect(Object.keys(modelStateAt(reveal, m, 0, FPS).instances).length).toBe(0);
    expect(Object.keys(modelStateAt(reveal, m, reveal.durationFrames - 1, FPS).instances).length).toBeGreaterThan(m.instances.length * 0.5);
    expect(scenesOf(rev)[2]!.durationFrames).toBeGreaterThan(scenesOf(base)[2]!.durationFrames);
  });
  it('the choices follow a template switch and are dropped for other templates', () => {
    const m = cube(); const s = build('exploded-assembly', m, { explode: 'far', endReverse: true });
    const back = applyLengthChoice(s, { mode: 'auto' }, { model: m, hasBuildSteps: true }); expect(back.ok).toBe(true);
    if (back.ok) expect(back.snapshot.direction?.motion).toEqual({ explode: 'far', endReverse: true });
    const full = setFullBuild(s, true, { model: m, hasBuildSteps: true }); expect(full.ok && full.snapshot.direction?.motion).toEqual({ explode: 'far', endReverse: true });
  });
});

describe('Dynamic Assembly: choosing sequences', () => {
  const shape = (o: Partial<ReturnType<typeof modelShape>>) => ({ parts: 100, submodels: 0, steps: 0, hasSteps: false, layers: 5, ...o });
  it('uses only kinds the registry has, in the config order; falls back to Sequential', () => {
    const only = (...k: string[]) => (x: string) => k.includes(x);
    expect(pickSequences(shape({ submodels: 3 }), undefined, only('sequential', 'exploded')).map((p) => p.kind)).toEqual(['exploded', 'sequential', 'sequential']);
    expect(pickSequences(shape({ submodels: 3 }), undefined, only('sequential', 'exploded', 'submodel', 'wave', 'layer', 'directional')).map((p) => p.kind)).toEqual(['exploded', 'submodel', 'sequential']);
    expect(pickSequences(shape({ submodels: 0 }), undefined, only('sequential', 'exploded', 'submodel', 'layer', 'directional')).map((p) => p.kind)).toEqual(['exploded', 'layer', 'sequential']);
    expect(pickSequences(shape({ submodels: 0, layers: 2 }), undefined, only('sequential', 'exploded', 'submodel', 'layer', 'directional')).map((p) => p.kind)).toEqual(['exploded', 'directional', 'sequential']);
    expect(pickSequences(shape({ parts: 3 }), undefined, only('sequential', 'exploded')).map((p) => p.kind)[0]).toBe('sequential'); // 작은 모델은 Exploded 조건(minParts)이 안 맞는다
    expect(pickSequences(shape({}), undefined, () => false).map((p) => p.kind)).toEqual(['sequential', 'sequential', 'sequential']); // 레지스트리가 비어도 안전
    for (const p of pickSequences(shape({ submodels: 3 }))) expect(isSequenceKind(p.kind)).toBe(true);
  });
  it('the shape comes from the model (submodels, steps, layers, parts)', () => {
    expect(modelShape(car())).toMatchObject({ parts: 61, hasSteps: true }); expect(modelShape(ginger()).submodels).toBeGreaterThan(1);
    expect(modelShape(ginger({ steps: 'none' }))).toMatchObject({ submodels: 0, steps: 0, hasSteps: false });
    expect(modelShape(null).parts).toBe(0);
  });
  it('the number of build scenes follows the parts and the time; segments cover every part exactly once, in order', () => {
    expect(activeSlots(2).map((s) => s.id)).toEqual(['finale']); expect(activeSlots(7).map((s) => s.id)).toEqual(['opening', 'finale']); expect(activeSlots(100).map((s) => s.id)).toEqual(['opening', 'middle', 'finale']);
    for (const mk of Object.values(MODELS)) {
      const m = mk(); const ord = orderParts(m); const segs = splitSegments(ord.units, activeSlots(m.instances.length));
      const ids = segs.flatMap((sg) => sg.flatMap((u) => u.map((p) => p.inst.id))); expect(ids).toEqual(ord.units.flatMap((u) => u.map((p) => p.inst.id)));
      expect(segs.every((sg) => sg.length > 0)).toBe(true);
    }
  });
  it('each build scene is scoped; earlier parts stay, later parts are held back; the whole model is covered once', () => {
    for (const mk of [car, cube, () => ginger()]) {
      const m = mk(); const r = dynamicAssemblyScenes({ fps: FPS, aspect: '9:16', modelId: 'm', model: m, seed: 7 });
      const builds = r.scenes.filter((x) => assemblyTracksOf(x).length > 0); expect(builds.length).toBe(r.segments.length); expect(builds.length).toBeGreaterThanOrEqual(2);
      const seen = new Set<string>();
      builds.forEach((sc, i) => {
        const own = sceneScopeIds(sc); for (const id of own) { expect(seen.has(id)).toBe(false); seen.add(id); }
        expect(sceneSequenceOf(sc)!.scoped).toBe(true); expect(sc.sequence?.kind).toBe(r.segments[i]!.kind);
        const wait = sc.animationTracks.filter((t) => t.unplaced); expect(wait.length).toBe(i < builds.length - 1 ? 1 : 0);
        // 첫 프레임: 앞 부품은 보이고(상태 없음) 뒤 부품은 가려져 있다
        const st0 = modelStateAt(sc, m, 0, FPS).instances; for (const id of wait.flatMap((w) => w.targetIds)) expect(st0[id]?.visible).toBe(false);
        for (const done of [...seen].filter((id) => !own.includes(id))) expect(st0[done]).toBeUndefined();
      });
      const bound = m.instances.length; expect(seen.size).toBeGreaterThan(bound * 0.6); // 단계 없는 부품(step 0)은 처음부터 놓여 있어 센 것에서 빠질 수 있다
    }
  });
  it('a model with no steps (all step 0) and a tiny model still build', () => {
    const z = ginger({ steps: 'zero' }); const r = dynamicAssemblyScenes({ fps: FPS, aspect: '9:16', modelId: 'm', model: z, seed: 1 }); expect(r.segments.length).toBeGreaterThanOrEqual(2);
    const tiny = dynamicAssemblyScenes({ fps: FPS, aspect: '9:16', modelId: 'm', model: { ...cube(), instances: cube().instances.slice(0, 2) } as ModelInfo, seed: 1 }); expect(tiny.segments.length).toBe(1);
    const none = dynamicAssemblyScenes({ fps: FPS, aspect: '9:16', modelId: 'm', model: null, seed: 1 }); expect(none.scenes.length).toBe(3);
  });
});

describe('penetration (box overlaps counted frame by frame)', () => {
  for (const [name, mk] of [['cube', cube], ['ginger', () => ginger()], ['ginger (no steps)', () => ginger({ steps: 'zero' })]] as const) {
    it(`${name}: Exploded Assembly and Dynamic Assembly scenes do not pass through placed parts`, () => {
      const m = mk();
      for (const slug of ['exploded-assembly', 'dynamic-assembly']) {
        const s = build(slug, m); const rows: string[] = [];
        for (const sc of scenesOf(s)) { if (!assemblyTracksOf(sc).length) continue; const L = explodeLayout(m, {}); const idx = new Map(m.instances.map((i, k) => [i.id, k] as const)); const r = findPenetrationsInScene(m, sc, FPS, { everyFrames: 3, solidOnly: true, heldAt: (id) => explodeOffsetAt(L, idx.get(id)!) }); rows.push(`${sc.name} ${r.pairs} pairs / ${r.partsHit} parts / floor ${r.floorParts} / waiting ${r.heldPairs}`); expect(r.partsHit, `${slug} ${sc.name}`).toBeLessThanOrEqual(Math.ceil(m.instances.length * 0.02)); expect(r.floorParts).toBe(0); }
        console.log(`[tpl-seq] ${name} ${slug}: ${rows.join(' | ')}`);
      }
    });
  }
});

describe('big model (5000 parts)', () => {
  it('both templates build in a reasonable time and lengths are exact', () => {
    const m = big(); for (const slug of ['exploded-assembly', 'dynamic-assembly']) {
      const t0 = performance.now(); const s = build(slug, m, { length: { mode: 'target', seconds: 60 } }); const ms = performance.now() - t0;
      expect(Math.abs(s.durationFrames - 60 * FPS)).toBeLessThanOrEqual(1); expect(ms, `${slug} ${ms.toFixed(0)}ms`).toBeLessThan(15000); expectValid(s);
    }
  }, 120000);
});

describe('scene sequence: read and change', () => {
  it('Dynamic Assembly reads its stored kinds, Exploded Assembly reads as Exploded; the Showcase build scene is a legacy Sequential scene that needs no field', () => {
    const m = cube(); const exa = build('exploded-assembly', m); const dya = build('dynamic-assembly', m); const show = build('cinematic-reveal', m, { buildFirst: true });
    expect(sceneSequenceOf(scenesOf(exa)[1]!)).toMatchObject({ kind: 'exploded', stored: true });
    expect(sceneSequenceOf(scenesOf(exa)[0]!)).toBeNull(); // Hook은 조립 장면이 아니다
    const dyn = scenesOf(dya).filter((x) => sceneSequenceOf(x)); expect(dyn.length).toBeGreaterThanOrEqual(1); for (const x of dyn) expect(sceneSequenceOf(x)).toMatchObject({ stored: true });
    const a = scenesOf(show).find((x) => assemblyTracksOf(x).length)!; expect(a.sequence).toBeUndefined(); expect(sceneSequenceOf(a)).toMatchObject({ kind: 'sequential', stored: false, scoped: false });
  });
  it('changing the kind rebuilds only the assembly tracks and the camera plan of that scene', () => {
    const m = cube(); const s = build('exploded-assembly', m); const sc = scenesOf(s)[1]!;
    const next = setSceneSequence(sc, { kind: 'sequential' }, { model: m, fps: FPS })!; expect(next).not.toBeNull();
    expect(next.sequence?.kind).toBe('sequential'); expect(assemblyTracksOf(next).some((t) => t.start)).toBe(false);
    expect({ ...next, animationTracks: 0, cameraTrack: 0, lens: 0, sequence: 0 }).toEqual({ ...sc, animationTracks: 0, cameraTrack: 0, lens: 0, sequence: 0 }); // 이름 · 길이 · 환경 · 조명 키는 그대로
    expect(next.durationFrames).toBe(sc.durationFrames); expect(next.cameraTrack.options.shots?.length).toBeGreaterThan(0);
    const again = setSceneSequence(next, { kind: 'exploded' }, { model: m, fps: FPS })!; expect(again.sequence?.kind).toBe('exploded');
    expect(assemblyTracksOf(again).every((t) => t.start?.kind === 'explode')).toBe(true);
    const swapped: ProjectSnapshot = { ...s, scenes: s.scenes.map((x) => (x.id === sc.id ? next : x)) }; expectValid(swapped);
  });
  it('settings: speed, reverse and distance reach the tracks; kind-bound settings are dropped when the kind changes; unknown kinds change nothing', () => {
    const m = cube(); const sc = scenesOf(build('exploded-assembly', m))[1]!;
    const slow = setSceneSequence(sc, { settings: { speed: 2, distance: 1.5, reverse: true } }, { model: m, fps: FPS })!;
    expect(sceneSequenceOf(slow)!.settings).toMatchObject({ speed: 2, distance: 1.5, reverse: true }); expect(assemblyTracksOf(slow).every((t) => t.reverse === true && t.start?.distance === 1.5)).toBe(true);
    const seq = setSceneSequence(slow, { kind: 'sequential' }, { model: m, fps: FPS })!; expect(sceneSequenceOf(seq)!.settings).toMatchObject({ speed: 2, reverse: true }); expect(sceneSequenceOf(seq)!.settings.distance).toBeUndefined();
    expect(setSceneSequence(sc, { kind: 'no-such-kind' }, { model: m, fps: FPS })).toBeNull();
    expect(setSceneSequence(scenesOf(build('exploded-assembly', m))[0]!, { kind: 'exploded' }, { model: m, fps: FPS })).toBeNull(); // Hook
    expect(listSequences().map((x) => x.kind)).toContain('exploded');
  });
  it('a Dynamic scene keeps its part range and the held-back parts when its sequence changes', () => {
    const m = cube(); const r = dynamicAssemblyScenes({ fps: FPS, aspect: '9:16', modelId: 'm', model: m, seed: 3 }); const mid = r.scenes.find((x) => x.sequence?.scoped && x.animationTracks.some((t) => t.unplaced))!;
    const before = new Set(sceneScopeIds(mid)); const wait = mid.animationTracks.filter((t) => t.unplaced);
    const other = sceneSequenceOf(mid)!.kind === 'exploded' ? 'sequential' : 'exploded'; const next = setSceneSequence(mid, { kind: other }, { model: m, fps: FPS })!;
    expect(next.sequence).toMatchObject({ kind: other, scoped: true }); expect(new Set(sceneScopeIds(next))).toEqual(before);
    expect(next.animationTracks.filter((t) => t.unplaced)).toEqual(wait);
  });
});
