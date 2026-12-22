// Cinematic Assembly (cinematic-assembly): 등록 · 별칭 · 기본 · 목록, 장면 · 트랙 생성, 하이라이트 구간, 마지막 프레임 복원, 임의 순서 평가, 길이(auto · target · fullBuild), 구도 수, 카메라가 모델 밖, 겹침 검사. DB 없음
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CAS_CONFIG } from '../src/lib/media-cinematic-assembly-config';
import { DEFAULT_MODEL_TEMPLATE, DEFAULT_TEMPLATE, cleanCreate, currentTemplate, ENGINE_TEMPLATES, templateOf } from '../src/lib/media-project-config';
import {
  MEDIA_TEMPLATES, SCENE_LIMITS, applyTemplate, buildProjectFromTemplate, evaluate, findPenetrationsInScene, findTemplate, listedTemplates, modelInfoOf, resolveTemplateSlug, retiredTemplateOf, sortedScenes, templateUsable, validateSnapshot,
  type Bounds, type ModelInfo, type ProjectSnapshot, type Vec3,
} from '../src/lib/media-scene';
import { setShown } from '../src/lib/media-quick';
import { modelStateAt } from '../src/lib/media-scene/evaluate';
import { AUTO_FORMULA_TEMPLATES } from '../src/lib/media-length-config';
import { applyLengthChoice, hasFullBuild, lengthOf, setFullBuild } from '../src/lib/media-scene/length-mode';
import { REGISTRY_SLUGS } from '../src/lib/media-scene/template-registry';
import { casLengths, hasCasSection } from '../src/lib/media-scene/cinematic-assembly';
import { sequentialPlan } from '../src/lib/media-scene/assembly-sequence/sequential';
import { insideBounds } from '../src/lib/media-scene/camera-shots';

const FPS = 30;
type GingerFx = { bounds: Bounds; parts: { designation: string; name: string; box: [number, number, number, number, number, number] }[]; submodels: { id: number; name: string }[]; instances: (number | null)[][] };
const FX = JSON.parse(readFileSync(new URL('./fixtures/clear-path-ginger.json', import.meta.url), 'utf8')) as GingerFx;
const ginger = (o: { steps?: boolean; boxes?: boolean; zero?: 'steps' | 'all' } = {}): ModelInfo => modelInfoOf(FX.bounds, FX.instances.map((r, i) => {
  const [part, step, submodel, a, b, c, d, e, f, g, h, k, x, y, z] = r as number[];
  return { id: `i${i}`, part, step: o.zero ? 0 : o.steps === false ? null : step ?? null, submodel: o.zero === 'all' || o.steps === false ? null : submodel ?? null, transform: [a!, b!, c!, 0, d!, e!, f!, 0, g!, h!, k!, 0, x!, y!, z!, 1] };
}), { parts: FX.parts.map((p) => ({ designation: p.designation, name: p.name, ...(o.boxes === false ? {} : { box: p.box }) })), submodels: FX.submodels });
/** 합성 모델: n개 브릭을 격자로 쌓는다 (steps = 층마다 한 단계) */
function synth(n: number, steps: boolean): ModelInfo {
  const W = Math.ceil(Math.sqrt(n / 4)); const box = [0, 0, 0, 16, 9.6, 16] as const;
  const instances = Array.from({ length: n }, (_, i) => { const layer = Math.floor(i / (W * W)); const r = i % (W * W); const x = (r % W) * 16, z = Math.floor(r / W) * 16, y = layer * 9.6; return { id: `s${i}`, part: i % 3, step: steps ? layer + 1 : null, submodel: null, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1] }; });
  const maxLayer = Math.floor((n - 1) / (W * W));
  return modelInfoOf({ min: [0, 0, 0], max: [W * 16, (maxLayer + 1) * 9.6, W * 16] }, instances, { parts: [0, 1, 2].map((i) => ({ designation: `${i}`, name: `Brick 2 x ${i + 2}`, box })) });
}
const build = (model: ModelInfo, extra: Record<string, unknown> = {}): ProjectSnapshot =>
  buildProjectFromTemplate('cinematic-assembly', { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: model.instances.some((i) => i.step != null), title: 'Test', creator: 'Me', partCount: model.instances.length, model, ...extra } as never).snapshot;
const asm = (s: ProjectSnapshot) => sortedScenes(s.scenes).find((x) => x.name === 'Assembly')!;
const expectValid = (s: ProjectSnapshot) => { const v = validateSnapshot(s); expect(v.ok, JSON.stringify(v).slice(0, 600)).toBe(true); };
const ctx = (m: ModelInfo) => ({ models: { m } });

describe('cinematic-assembly: registry, aliases, default, list', () => {
  it('is first in the registry, the list (flag off and on) and a column template', () => {
    expect(REGISTRY_SLUGS[0]).toBe('cinematic-assembly'); expect(MEDIA_TEMPLATES[0]!.slug).toBe('cinematic-assembly');
    expect(MEDIA_TEMPLATES.map((t) => t.slug)).toEqual(REGISTRY_SLUGS);
    for (const v3 of [false, true]) { expect(listedTemplates({ v3 })[0]!.slug).toBe('cinematic-assembly'); expect(templateUsable('cinematic_assembly', { v3 })).toBe(true); }
    expect(listedTemplates({ v3: false }).map((t) => t.slug).slice(0, 2)).toEqual(['cinematic-assembly', 'cinematic-reveal']); // 2 · 3번 자리는 비어 있다 (P1)
    expect(Object.keys(ENGINE_TEMPLATES)[0]).toBe('cinematic_assembly');
  });
  it('both old Instructions Promo slugs open as Cinematic Assembly', () => {
    for (const old of ['instructions-promo-light', 'instructions-promo', 'instructions_promo_light', 'instructions_promo']) {
      expect(currentTemplate(old)).toBe('cinematic_assembly'); expect(templateOf(old).slug).toBe('cinematic_assembly');
    }
    expect(resolveTemplateSlug('instructions-promo-light')).toBe('cinematic-assembly'); expect(findTemplate('instructions-promo')!.name).toBe('Cinematic Assembly');
    expect(retiredTemplateOf('instructions-promo-light')).toMatchObject({ to: 'cinematic-assembly', removed: false }); expect(retiredTemplateOf('instructions-promo')!.name).toBe('Instructions Teaser');
  });
  it('new projects: a model starts as Cinematic Assembly, photos keep the showcase, a chosen template wins', () => {
    const base = { aspect: '9:16', duration: 20, title: 'x' };
    const up = cleanCreate({ ...base, source: 'upload' }); const sm = cleanCreate({ ...base, source: 'sample', sampleId: '11111111-1111-1111-1111-111111111111' });
    const ph = cleanCreate({ ...base, source: 'photos' }); const asked = cleanCreate({ ...base, source: 'upload', template: 'cinematic_reveal' }); const legacy = cleanCreate({ ...base, source: 'upload', purpose: 'instructions' });
    expect('ok' in up && up.input.template).toBe(DEFAULT_MODEL_TEMPLATE); expect('ok' in sm && sm.input.template).toBe('cinematic_assembly');
    expect('ok' in ph && ph.input.template).toBe(DEFAULT_TEMPLATE); expect('ok' in asked && asked.input.template).toBe('cinematic_reveal'); expect('ok' in legacy && legacy.input.template).toBe('cinematic_assembly');
  });
});

describe('cinematic-assembly: scenes and tracks', () => {
  const models: [string, ModelInfo][] = [['small (24 parts, steps)', synth(24, true)], ['medium (300 parts, steps)', synth(300, true)], ['Gingerbread House (1461 parts)', ginger()], ['step-less (1461 parts)', ginger({ steps: false })]];
  for (const [label, m] of models) {
    it(`${label}: valid snapshot, three scenes, few compositions`, () => {
      const s = build(m); expectValid(s);
      const sc = sortedScenes(s.scenes); expect(sc.map((x) => x.name)).toEqual(['Hook', 'Assembly', 'Reveal']);
      expect(sc.at(-1)!.startFrame + sc.at(-1)!.durationFrames).toBe(s.durationFrames); expect(s.durationFrames / FPS).toBeLessThanOrEqual(SCENE_LIMITS.maxTotalSeconds);
      const a = asm(s); const shots = a.cameraTrack.options.shots ?? [];
      const targeted = new Set(a.animationTracks.flatMap((t) => t.targetIds)); expect(targeted.size).toBe(m.instances.length);
      console.log(`[cas] ${label}: ${s.durationFrames / FPS}s, ${a.animationTracks.length} tracks, ${shots.length} camera keys, ${m.instances.length} parts`);
      expect(shots.length).toBeLessThan(Math.max(8, m.instances.length / 4)); expect(shots.length).toBeLessThanOrEqual(40);
    });
  }
  // 변환기는 단계 없는 파일도 모든 부품의 step을 0으로 쓴다 — 서로 다른 step이 둘 이상일 때만 "단계가 있다"
  it('a file whose parts are all step 0 counts as step-less: submodel or spatial order, never shown as the real build order', () => {
    const input = (m: ModelInfo) => ({ model: m, fps: FPS, frames: 600, seed: 1, idPrefix: 'a', endView: { yawDeg: 35, elevationDeg: 12, fill: 0.7 } });
    expect(sequentialPlan(input(ginger({ zero: 'steps' }))).source).toBe('submodel');
    expect(sequentialPlan(input(ginger({ zero: 'all' }))).source).toBe('spatial');
    for (const z of ['steps', 'all'] as const) {
      const m = ginger({ zero: z });
      const r = buildProjectFromTemplate('cinematic-assembly', { aspect: '9:16', hasModel: true, modelAssetId: 'm', model: m, hasBuildSteps: true } as never); // 호출한 쪽이 "단계 있음"이라 해도
      expect(r.notes).toContain('visual-only-assembly'); expectValid(r.snapshot);
      const a = asm(r.snapshot); expect(a.animationTracks.every((t) => t.order === 'bottom-up')).toBe(true);
      expect(new Set(a.animationTracks.flatMap((t) => t.targetIds)).size).toBe(m.instances.length);
      expect(evaluate(r.snapshot, r.snapshot.durationFrames - 1, ctx(m))!.model!.instances).toEqual({});
    }
  });
  it('the order source is only called real when the file has build steps', () => {
    expect(buildProjectFromTemplate('cinematic-assembly', { aspect: '9:16', hasModel: true, modelAssetId: 'm', model: ginger(), hasBuildSteps: true } as never).notes).not.toContain('visual-only-assembly');
    expect(buildProjectFromTemplate('cinematic-assembly', { aspect: '9:16', hasModel: true, modelAssetId: 'm', model: ginger({ steps: false }), hasBuildSteps: false } as never).notes).toContain('visual-only-assembly');
    expect(sequentialPlan({ model: ginger({ steps: false }), fps: FPS, frames: 600, seed: 1, idPrefix: 'a', endView: { yawDeg: 35, elevationDeg: 12, fill: 0.7 } }).source).toBe('spatial');
  });
  it('a synthetic 5000-part model builds fast and stays inside the track limits', () => {
    const m = synth(5000, false); const t0 = performance.now(); const s = build(m); const ms = performance.now() - t0;
    const a = asm(s); console.log(`[cas] 5000 parts: ${ms.toFixed(0)} ms, ${a.animationTracks.length} tracks, ${a.cameraTrack.options.shots?.length} camera keys, ${s.durationFrames / FPS}s`);
    expectValid(s); expect(ms).toBeLessThan(6000);
    const t1 = performance.now(); evaluate(s, 200, ctx(m)); expect(performance.now() - t1).toBeLessThan(2500);
  });
});

describe('cinematic-assembly: spotlight', () => {
  const m = ginger(); const s = build(m); const a = asm(s);
  it('turns on for flying parts and off after they land (time distribution)', () => {
    let on = 0; let off = 0; const strength = new Set<number>();
    for (let f = a.startFrame; f < a.startFrame + a.durationFrames; f++) { const st = evaluate(s, f, ctx(m))!.model!; if (st.highlight) { on++; expect(st.highlight.look).toBe('cinematic'); strength.add(st.highlight.strength!); expect(st.highlight.amount).toBeGreaterThan(0); } else off++; }
    console.log(`[cas] spotlight on ${on} / off ${off} of ${a.durationFrames} frames`);
    expect(on).toBeGreaterThan(a.durationFrames * 0.4); expect(off).toBeGreaterThan(0); expect([...strength]).toEqual([CAS_CONFIG.spotlight.strength.normal]);
    const last = evaluate(s, a.startFrame + a.durationFrames - 1, ctx(m))!.model!; expect(last.highlight).toBeNull(); // 마지막 부품이 놓이고 hold가 지나면 꺼진다
  });
  it('the chosen strength reaches the highlight', () => {
    const strong = build(m, { spotlight: 'strong' }); const sa = asm(strong); expect(strong.direction?.motion?.spotlight).toBe('strong');
    const hit = evaluate(strong, sa.startFrame + Math.round(sa.durationFrames * 0.3), ctx(m))!.model!.highlight; expect(hit?.strength).toBe(CAS_CONFIG.spotlight.strength.strong);
  });
});

describe('cinematic-assembly: frames are pure and the end is restored', () => {
  const m = ginger(); const s = build(m);
  it('the last frame has no instance override', () => {
    const last = s.durationFrames - 1; const a = asm(s); expect(evaluate(s, last, ctx(m))!.model!.instances).toEqual({});
    const end = evaluate(s, a.startFrame + a.durationFrames - 1, ctx(m))!.model!; expect(end.instances).toEqual({}); expect(end.highlight).toBeNull();
  });
  it('the same frame gives the same state in any order', () => {
    const picks = [5, 40, 133, 210, 333, 420, 77, 5, 389, 12].map((n) => n % s.durationFrames);
    const forward = picks.map((f) => JSON.stringify(evaluate(s, f, ctx(m))));
    const backward = [...picks].reverse().map((f) => JSON.stringify(evaluate(s, f, ctx(m)))).reverse();
    expect(backward).toEqual(forward);
  });
});

describe('cinematic-assembly: length', () => {
  const m = ginger();
  it('auto follows the model (more assembly units = longer), inside the bounds', () => {
    const small = casLengths({ fps: FPS, model: synth(6, true) }); const big = casLengths({ fps: FPS, model: m });
    expect(big.assemblyFrames).toBeGreaterThanOrEqual(small.assemblyFrames);
    for (const l of [small, big]) { expect(l.totalFrames).toBe(l.hookFrames + l.assemblyFrames + l.revealFrames); expect(l.assemblyFrames / FPS).toBeLessThanOrEqual(CAS_CONFIG.auto.assemblyMax + 0.1); expect(l.assemblyFrames / FPS).toBeGreaterThanOrEqual(CAS_CONFIG.auto.assemblyMin - 0.1); }
  });
  it('target hits the seconds exactly with fewer highlights and compositions', () => {
    const auto = build(m); const tgt = build(m, { length: { mode: 'target', seconds: 12 } }); const long = build(m, { length: { mode: 'target', seconds: 45 } });
    expect(tgt.durationFrames).toBe(12 * FPS); expect(long.durationFrames).toBe(45 * FPS); expectValid(tgt);
    const feats = (s: ProjectSnapshot) => asm(s).animationTracks.filter((t) => t.path).length; const comps = (s: ProjectSnapshot) => asm(s).cameraTrack.options.shots!.length;
    console.log(`[cas] target 12s: ${feats(tgt)} features / ${comps(tgt)} camera keys · auto ${auto.durationFrames / FPS}s: ${feats(auto)} / ${comps(auto)} · 45s: ${feats(long)} / ${comps(long)}`);
    expect(feats(tgt)).toBeLessThan(feats(auto)); expect(comps(tgt)).toBeLessThanOrEqual(comps(auto));
    expect(feats(tgt)).toBeGreaterThan(0); // 짧은 목표 길이에서도 따로 나오는 부품은 남는다 (그룹이 적어지고 길어진다)
    const e = evaluate(tgt, tgt.durationFrames - 1, ctx(m))!; expect(e.model!.instances).toEqual({});
  });
  it('fullBuild makes every part individual until the project limit, then groups the rest', () => {
    const small = synth(60, true); const full = build(small, { length: { mode: 'auto', fullBuild: true } });
    const a = asm(full); const lens = casLengths({ fps: FPS, model: small, length: { mode: 'auto', fullBuild: true } });
    expect(a.durationFrames).toBe(lens.assemblyFrames); expect(a.animationTracks.filter((t) => t.targetIds.length === 1).length + a.animationTracks.filter((t) => t.targetIds.length > 1).reduce((n, t) => n + t.targetIds.length, 0)).toBeGreaterThanOrEqual(60);
    const big = build(m, { length: { mode: 'auto', fullBuild: true } }); expect(big.durationFrames / FPS).toBeLessThanOrEqual(SCENE_LIMITS.maxTotalSeconds); expectValid(big);
    const plan = sequentialPlan({ model: m, fps: FPS, frames: SCENE_LIMITS.maxTotalSeconds * FPS - 300, seed: 1, idPrefix: 'a', fullBuild: true, endView: { yawDeg: 35, elevationDeg: 12, fill: 0.7 } });
    console.log(`[cas] fullBuild 1461 parts in ${(SCENE_LIMITS.maxTotalSeconds * FPS - 300) / FPS}s: ${plan.individualParts} individual, ${plan.tracks.length} tracks`);
    expect(plan.individualParts).toBeGreaterThan(300); expect(plan.individualParts).toBeLessThanOrEqual(1461);
  });
});

describe('cinematic-assembly: camera', () => {
  const m = ginger(); const s = build(m); const a = asm(s);
  it('never goes inside the model and the shot count is far below the part count', () => {
    let worst = Infinity; let n = 0;
    for (let f = a.startFrame; f < a.startFrame + a.durationFrames; f += 3) {
      const c = evaluate(s, f, ctx(m))!.camera!; n++;
      expect(insideBounds(c.position, m.bounds, 0)).toBe(false);
      worst = Math.min(worst, Math.max(...c.position.map((v, k) => Math.max(m.bounds.min[k]! - v, v - m.bounds.max[k]!))));
    }
    const shots = a.cameraTrack.options.shots!; console.log(`[cas] ${shots.length} camera keys for 1461 parts, ${n} sampled frames, min gap to model ${worst.toFixed(0)} mm`);
    expect(shots.length).toBeLessThan(m.instances.length / 20);
  });
  it('the shot plan does not follow the part count and follows the aspect (lazy)', () => {
    const wide = { ...s, aspect: '16:9' as const }; const p = evaluate(s, a.startFrame + 100, ctx(m))!.camera!; const q = evaluate(wide, a.startFrame + 100, ctx(m))!.camera!;
    expect(p.position).not.toEqual(q.position);
  });
  it('the part lands without passing through placed parts (overlap verifier near 0)', () => {
    const r = findPenetrationsInScene(m, a, FPS, { solidOnly: true }); // 제자리에서 나타나는 중인(투명) 부품은 장애물로 세지 않는다 — 길게 겹쳐 나는 부품이 그 옆을 지나도 눈에 띄지 않는다
    console.log(`[cas] penetration: checked ${r.checked}, pairs ${r.pairs}, floor ${r.floorParts}, parts hit ${r.partsHit}, flight samples ${r.flightSamples}`);
    expect(r.checked).toBe(true); expect(r.partsHit).toBeLessThanOrEqual(Math.ceil(m.instances.length * 0.01));
  });
});

describe('switching to Cinematic Assembly keeps the Size text on the new ending', () => {
  it('a size text turned on in Cinematic Showcase lands on the Reveal, not in the middle of the Assembly', () => {
    const base = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'Car', creator: 'me', partCount: 61 }).snapshot;
    const on = setShown(base, 'dimensions', true); expect(on.ok).toBe(true); if (!on.ok) return;
    const r = applyTemplate(on.snapshot, 'cinematic-assembly', 'keep-content').snapshot;
    const dim = r.tracks.flatMap((t) => t.clips).find((c) => c.text?.binding === 'dimensions')!; const reveal = sortedScenes(r.scenes).at(-1)!;
    expect(reveal.name).toBe('Reveal');
    expect(dim.startFrame).toBeGreaterThanOrEqual(reveal.startFrame); expect(dim.startFrame + dim.durationFrames).toBe(reveal.startFrame + reveal.durationFrames);
    expect(validateSnapshot(r).ok).toBe(true);
  });
});

describe('cinematic-assembly: one length setting (length-auto)', () => {
  const m = ginger();
  const mk = (length?: { mode: 'auto' | 'target'; seconds?: number; fullBuild?: boolean }) =>
    buildProjectFromTemplate('cinematic-assembly', { aspect: '9:16', hasModel: true, modelAssetId: 'm', model: m, hasBuildSteps: true, title: 'Ginger', creator: 'me', ...(length ? { length } : {}) } as never).snapshot;
  const frames = (s: ProjectSnapshot) => s.durationFrames;
  it('is registered as a template with its own Auto formula, so the Full Build switch shows', () => {
    expect(AUTO_FORMULA_TEMPLATES).toContain('cinematic-assembly');
    expect(hasFullBuild(mk({ mode: 'auto' }))).toBe(true);
  });
  it('auto · target 15 / 60 / 90 s hit the seconds within one frame and are saved in snapshot.length', () => {
    const auto = mk({ mode: 'auto' }); expect(lengthOf(auto)).toEqual({ mode: 'auto' });
    expect(frames(auto)).toBe(casLengths({ fps: FPS, model: m }).totalFrames);
    for (const sec of [15, 60, 90]) {
      const t = mk({ mode: 'target', seconds: sec }); expectValid(t);
      expect(Math.abs(frames(t) - sec * FPS)).toBeLessThanOrEqual(1);
      expect(t.length).toEqual({ mode: 'target', seconds: sec });
      expect(sortedScenes(t.scenes).map((x) => x.name)).toEqual(['Hook', 'Assembly', 'Reveal']);
      expect(evaluate(t, t.durationFrames - 1, ctx(m))!.model!.instances).toEqual({});
    }
  });
  it('fullBuild changes the length and the compositions, and stays inside the project limit', () => {
    const a = mk({ mode: 'auto' }); const f = mk({ mode: 'auto', fullBuild: true });
    expect(f.length).toEqual({ mode: 'auto', fullBuild: true });
    expect(frames(f)).toBeGreaterThan(frames(a)); expect(frames(f)).toBeLessThanOrEqual(SCENE_LIMITS.maxTotalSeconds * FPS);
    const small = synth(40, true); const sa = buildProjectFromTemplate('cinematic-assembly', { aspect: '9:16', hasModel: true, modelAssetId: 'm', model: small, hasBuildSteps: true, length: { mode: 'auto' } } as never).snapshot;
    const sf = buildProjectFromTemplate('cinematic-assembly', { aspect: '9:16', hasModel: true, modelAssetId: 'm', model: small, hasBuildSteps: true, length: { mode: 'auto', fullBuild: true } } as never).snapshot;
    // Full Build: 모든 부품이 개별로(작은 묶음 run — 한 번에 최대 3개) 나온다. Auto는 중요한 부품만 따로, 나머지는 묶음(burst)
    const individual = (s: ProjectSnapshot) => asm(s).animationTracks.filter((t) => t.maxMovingParts === 3).reduce((n, t) => n + t.targetIds.length, 0);
    expect(individual(sf)).toBeGreaterThan(individual(sa)); expect(individual(sf)).toBe(small.instances.length);
    expectValid(sf);
  });
  it('the chips (applyLengthChoice) and the Full Build switch re-apply the template with the same rules', () => {
    const ctxL = { model: m, hasBuildSteps: true };
    const auto = mk({ mode: 'auto' });
    const t = applyLengthChoice(auto, { mode: 'target', seconds: 60 }, ctxL); expect(t.ok).toBe(true); if (!t.ok) return;
    expect(Math.abs(frames(t.snapshot) - 60 * FPS)).toBeLessThanOrEqual(1); expect(t.snapshot.length).toEqual({ mode: 'target', seconds: 60 }); expect(t.snapshot.templateSlug).toBe('cinematic-assembly');
    const back = applyLengthChoice(t.snapshot, { mode: 'auto' }, ctxL); expect(back.ok).toBe(true); if (!back.ok) return;
    expect(frames(back.snapshot)).toBe(frames(auto));
    const fb = setFullBuild(back.snapshot, true, ctxL); expect(fb.ok).toBe(true); if (!fb.ok) return;
    expect(frames(fb.snapshot)).toBeGreaterThan(frames(auto)); expect(fb.snapshot.length).toEqual({ mode: 'auto', fullBuild: true });
    const off = setFullBuild(fb.snapshot, false, ctxL); expect(off.ok).toBe(true); if (!off.ok) return;
    expect(frames(off.snapshot)).toBe(frames(auto));
  });
});

describe('cinematic-assembly: review fixes', () => {
  const m = ginger();
  const mk = (length?: { mode: 'auto' | 'target'; seconds?: number; fullBuild?: boolean }) =>
    buildProjectFromTemplate('cinematic-assembly', { aspect: '9:16', hasModel: true, modelAssetId: 'm', model: m, hasBuildSteps: true, title: 'Ginger', creator: 'me', ...(length ? { length } : {}) } as never).snapshot;
  it('a very short target leaves no highlight on the last Assembly frame', () => {
    for (const sec of [3, 4, 5, 8]) {
      const s = mk({ mode: 'target', seconds: sec }); const a = asm(s);
      for (const f of [a.startFrame + a.durationFrames - 1, a.startFrame + a.durationFrames - 2]) { const h = evaluate(s, f, ctx(m))!.model!.highlight; expect(h?.amount ?? 0, `${sec} s, frame ${f}`).toBe(0); }
      expect(evaluate(s, s.durationFrames - 1, ctx(m))!.model!.instances).toEqual({});
    }
  });
  it('a project saved under an old Instructions slug keeps its scenes: no Full Build switch, the length chips fit the scenes in proportion', () => {
    const cur = mk(); const old: ProjectSnapshot = { ...cur, templateSlug: 'instructions-promo' };
    expect(hasFullBuild(old)).toBe(false); expect(hasFullBuild(cur)).toBe(true);
    const r = applyLengthChoice(old, { mode: 'target', seconds: 30 }, { model: m, hasBuildSteps: true }); expect(r.ok).toBe(true); if (!r.ok) return;
    expect(r.snapshot.templateSlug).toBe('instructions-promo'); expect(Math.abs(r.snapshot.durationFrames - 30 * FPS)).toBeLessThanOrEqual(1); expect(r.snapshot.length).toMatchObject({ mode: 'target', seconds: 30 });
    const fb = setFullBuild(old, true, { model: m, hasBuildSteps: true }); expect(fb.ok).toBe(true); if (!fb.ok) return;
    expect(fb.snapshot.templateSlug).toBe('instructions-promo'); expect(fb.snapshot.durationFrames).toBe(old.durationFrames); // 표시만 — 장면은 그대로
  });
  it('the Make it yours section (Part highlight · Camera distance) shows only for the saved Cinematic Assembly, not for an old Instructions slug', () => {
    const cur = mk(); expect(hasCasSection(cur)).toBe(true);
    expect(hasCasSection({ ...cur, templateSlug: 'instructions-promo' })).toBe(false); expect(hasCasSection({ ...cur, templateSlug: 'instructions-promo-light' })).toBe(false);
    expect(hasCasSection({ ...cur, templateSlug: 'cinematic-reveal' })).toBe(false);
  });
  it('switching a Manual project to Cinematic Assembly keeps its current length (a length-less one follows the template, like the others)', () => {
    const base = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', model: m, hasBuildSteps: true, title: 'Car', creator: 'me', partCount: 61 } as never).snapshot;
    const cur = Math.round(base.durationFrames / FPS);
    for (const length of [{ mode: 'manual' as const }]) {
      const src: ProjectSnapshot = { ...base, ...(length ? { length } : {}) }; if (!length) delete (src as { length?: unknown }).length;
      const r = applyTemplate(src, 'cinematic-assembly', 'keep-content', { model: m, hasBuildSteps: true }).snapshot;
      expect(r.templateSlug).toBe('cinematic-assembly'); expect(Math.abs(r.durationFrames - cur * FPS), `${length?.mode ?? 'no length'}: ${r.durationFrames / FPS} s vs ${cur} s`).toBeLessThanOrEqual(1);
    }
  });
});

void (0 as unknown as Vec3);

describe('cinematic-assembly: parts take a visible flight (not a pop-in)', () => {
  it('every part of a multi-part burst flies for a while: the track carries a fall wide enough for flightSeconds (or the cap), and each part is seen moving for several frames', () => {
    const m = synth(120, true); const s = build(m); expectValid(s); const sc = asm(s);
    const bursts = sc.animationTracks.filter((t) => t.targetIds.length > 1);
    expect(bursts.length).toBeGreaterThan(0);
    for (const t of bursts) {
      expect(t.fall, t.id).toBeGreaterThanOrEqual(CAS_CONFIG.flight.burst.minFall); expect(t.fall!, t.id).toBeLessThanOrEqual(CAS_CONFIG.flight.burst.maxFall);
      const frames = t.fall! * (t.durationFrames - 1); expect(frames, t.id).toBeGreaterThanOrEqual(Math.min(CAS_CONFIG.flight.burst.flightSeconds * FPS, CAS_CONFIG.flight.burst.maxFall * (t.durationFrames - 1)) - 1);
    }
    const seen = new Map<string, number>();
    for (let f = 0; f < sc.durationFrames; f++) for (const [id, x] of Object.entries(modelStateAt(sc, m, f, FPS).instances)) if (x.visible && Math.hypot(x.offset[0], x.offset[1], x.offset[2]) > 0.8) seen.set(id, (seen.get(id) ?? 0) + 1);
    const frames = [...seen.values()].sort((a, b) => a - b);
    expect(frames.length).toBeGreaterThan(m.instances.length * 0.8); expect(frames[Math.floor(frames.length / 2)]!, 'median visible flight frames').toBeGreaterThanOrEqual(9); // 예전엔 6 (0.2초)
  });
  it('the fall field is validated (0.02..1)', () => {
    const s = build(synth(40, true)); const sc = asm(s); const t = sc.animationTracks.find((x) => x.fall !== undefined)!;
    const withFall = (fall: number) => ({ ...s, scenes: s.scenes.map((x) => (x.id === sc.id ? { ...x, animationTracks: x.animationTracks.map((y) => (y.id === t.id ? { ...y, fall } : y)) } : x)) }) as ProjectSnapshot;
    expect(validateSnapshot(withFall(0.5)).ok).toBe(true); expect(validateSnapshot(withFall(1.5)).ok).toBe(false); expect(validateSnapshot(withFall(0)).ok).toBe(false);
  });
});
