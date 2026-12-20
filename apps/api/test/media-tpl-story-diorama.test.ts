// Build Story · Diorama Variant (순수): 서브어셈블리 묶음 · 쉼 · 박자(처음 느리게 → 점점 빠르게) · 길이 합 · 30초 · 카메라(한 바퀴 · 가까이 따라가다 쉼에서 물러남) · 빛 · 배경 · 렌즈 · 글자 ·
// Variant 저장(diorama만 · classic은 적지 않음)과 되돌리기(classic ↔ diorama가 서로의 흔적을 남기지 않음) · 점검. classic이 예전과 한 비트도 같은지는 media-story-classic-golden이 고정한다.
import { describe, expect, it } from 'vitest';
import { STORY_CONFIG, STORY_DEFAULT_VARIANT, STORY_VARIANTS } from '../src/lib/media-story-config';
import {
  applyTemplate, arrivalFrames, buildProjectFromTemplate, evaluate, findTemplate, modelInfoOf, projectBox, sortedScenes, storyFrames, storyGroups, storyPlan, templateMetaOf, validateSnapshot, withSilhouette,
  type MediaAspect, type ModelInfo, type ModelInstanceInfo, type ProjectSnapshot, type Vec3,
} from '../src/lib/media-scene';
import { dioramaAllocate, dioramaGroups, dioramaSegments } from '../src/lib/media-scene/build-story-diorama';
import { dioramaPost, storyVariantFrom, storyVariantOf } from '../src/lib/media-scene/build-story';
import { dioramaRegion, restGaps } from '../src/lib/media-scene/build-follow';
import { contentBounds, silhouettePad } from '../src/lib/media-scene/camera';
import { setVariant, variantOf, variantsOf } from '../src/lib/media-scene/look-motion';
import { runQualityCheck } from '../src/lib/media-scene/quality';
import { previewTemplateSwitchStyled, resetVariant } from '../src/lib/media-scene/style';

const SLUG = 'build-story' as const;
const C = STORY_CONFIG; const D = C.diorama;
const at = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
/** 층마다 단계 하나, 서브모델은 층을 `subs`등분 (먼저 쌓이는 층이 서브모델 1). steps:false = 단계 없음 */
function layered(o: { size?: Vec3; layers?: number; perLayer?: number; submodels?: number; steps?: boolean } = {}): ModelInfo {
  const [sx, sy, sz] = o.size ?? [310, 210, 240]; const L = o.layers ?? 12; const n = o.perLayer ?? 14; const subs = o.submodels ?? 3; const list: ModelInstanceInfo[] = [];
  for (let l = 0; l < L; l++) {
    const shrink = 1 - 0.5 * (l / Math.max(1, L - 1)); const g = Math.ceil(Math.sqrt(n));
    for (let i = 0; i < n; i++) {
      list.push({ id: String(list.length), submodel: 1 + Math.min(subs - 1, Math.floor((l * subs) / L)), color: 71, ...(o.steps === false ? {} : { step: l + 1 }),
        transform: at(((i % g) / Math.max(1, g - 1) - 0.5) * sx * 0.9 * shrink, (l / Math.max(1, L - 1)) * sy * 0.95, (Math.floor(i / g) / Math.max(1, g - 1) - 0.5) * sz * 0.9 * shrink) });
    }
  }
  return modelInfoOf(withSilhouette({ min: [-sx / 2, 0, -sz / 2], max: [sx / 2, sy, sz / 2] }, list), list, { submodels: Array.from({ length: subs }, (_, i) => ({ id: i + 1, name: `sub ${i + 1}` })) });
}
/** 서브어셈블리마다 모델의 다른 자리에 자라는 모델 (드래곤처럼 — 발 · 다리 · 몸통 …). 각 서브모델은 한 칸의 구역 */
function sections(o: { sections?: number; perSection?: number; stepsPer?: number } = {}): ModelInfo {
  const N = o.sections ?? 5; const P = o.perSection ?? 24; const S = o.stepsPer ?? 4; const list: ModelInstanceInfo[] = [];
  for (let k = 0; k < N; k++) for (let i = 0; i < P; i++) list.push({ id: String(list.length), submodel: k + 1, color: 71, step: k * S + 1 + Math.floor((i * S) / P), transform: at(k * 120 + (i % 4) * 12, Math.floor(i / 8) * 9, (Math.floor(i / 4) % 2) * 12) });
  return modelInfoOf(withSilhouette({ min: [-10, 0, -10], max: [N * 120 + 60, 40, 30] }, list), list, { submodels: Array.from({ length: N }, (_, i) => ({ id: i + 1, name: `part ${i + 1}` })) });
}
const HOUSE = layered(); const NOSTEPS = layered({ steps: false }); const ONE = layered({ submodels: 1 }); const MANY = layered({ layers: 90, perLayer: 6, submodels: 6 }); const HUGE = layered({ layers: 600, perLayer: 3, size: [400, 400, 400] });
const SECT = sections();
const ctx = (m: ModelInfo) => ({ models: { m } });
type Build = { model?: ModelInfo | null; aspect?: MediaAspect; story?: { stepLabel?: boolean; fadePrevious?: boolean; pause?: boolean }; feel?: string; variant?: string; hasSteps?: boolean };
const build = (o: Build = {}): ProjectSnapshot => {
  const model = o.model === undefined ? HOUSE : o.model;
  return buildProjectFromTemplate(SLUG, { aspect: o.aspect ?? '9:16', fps: 30, hasModel: true, modelAssetId: 'm', title: 'Gingerbread House', creator: 'Orion', partCount: model?.instances.length ?? 0, hasBuildSteps: o.hasSteps ?? true,
    ...(model ? { model } : {}), ...(o.story ? { story: o.story } : {}), ...(o.feel ? { feel: o.feel } : {}), ...(o.variant !== undefined ? { variant: o.variant } : {}) }).snapshot;
};
const dio = (o: Build = {}) => build({ ...o, variant: 'diorama' });
const scenesOf = (s: ProjectSnapshot) => sortedScenes(s.scenes);
const buildScene = (s: ProjectSnapshot) => scenesOf(s)[1]!;
const texts = (s: ProjectSnapshot, binding: string) => s.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips).filter((c) => c.text?.binding === binding).sort((a, b) => a.startFrame - b.startFrame);
const must = (r: { ok: true; snapshot: ProjectSnapshot } | { ok: false; reason: string }) => { if (!r.ok) throw new Error(r.reason); return r.snapshot; };
/** 두 스냅샷이 다른 줄 (같으면 빈 배열 — 실패했을 때 어디가 다른지 보인다) */
const diff = (a: unknown, b: unknown) => { const x = JSON.stringify(a, null, 1).split('\n'); const y = JSON.stringify(b, null, 1).split('\n'); return Array.from({ length: Math.max(x.length, y.length) }, (_, i) => (x[i] === y[i] ? '' : `${i}: ${x[i]} | ${y[i]}`)).filter(Boolean).slice(0, 6); };
const distOf = (c: { position: readonly number[]; target: readonly number[] }) => Math.hypot(...[0, 1, 2].map((k) => c.position[k]! - c.target[k]!));

describe('Diorama: variants and storage', () => {
  it('lists classic and diorama, classic is the default, and unknown names read as classic', () => {
    const meta = templateMetaOf(findTemplate(SLUG)!);
    expect(meta.variants.map((v) => v.slug)).toEqual([...STORY_VARIANTS]); expect(STORY_DEFAULT_VARIANT).toBe('classic'); expect(meta.defaults.variant).toBe('classic');
    expect(meta.variants.find((v) => v.slug === 'diorama')?.name).toBe('Diorama');
    for (const v of [undefined, null, '', 'classic', 'rain', 'Diorama', 'nope', 7]) expect(storyVariantFrom(v)).toBe('classic');
    expect(storyVariantFrom('diorama')).toBe('diorama');
    expect(storyVariantOf(undefined)).toBe('classic'); expect(storyVariantOf({ frontYawDeg: null, motion: { variant: 'diorama' } })).toBe('diorama');
  });
  it('saves only the diorama choice (direction.motion.variant); classic and foreign names leave direction empty like before', () => {
    expect(dio().direction).toEqual({ frontYawDeg: null, motion: { variant: 'diorama' } });
    expect(dio({ feel: 'calm' }).direction).toEqual({ frontYawDeg: null, motion: { feel: 'calm', variant: 'diorama' } });
    expect(dio({ story: { stepLabel: true } }).direction).toEqual({ frontYawDeg: null, motion: { variant: 'diorama' }, story: { stepLabel: true } });
    for (const v of ['classic', 'rain', 'wave', 'nope', '']) expect(build({ variant: v }).direction).toBeUndefined();
    expect(build().direction).toBeUndefined();
  });
  it('look-motion reads and writes the variant only for names in the template list (the editor row and the saved value agree)', () => {
    const s = dio(); expect(variantsOf(s).map((v) => v.slug)).toEqual(['classic', 'diorama']); expect(variantOf(s)).toBe('diorama');
    expect(variantOf(build())).toBeNull(); // 저장이 없으면 화면은 템플릿 기본(classic)을 고른 것으로 보인다
    expect(setVariant(build(), 'diorama')).toMatchObject({ ok: true }); expect(setVariant(build(), 'rain')).toEqual({ ok: false, reason: 'out-of-range' });
    expect(setVariant(dio(), null)).toMatchObject({ ok: true });
    // classic은 저장하지 않는다 (기본 모습 = 값 없음): 직접 'classic'을 불러도 direction에 남지 않는다
    expect(setVariant(build(), 'classic')).toMatchObject({ ok: true }); expect((setVariant(build(), 'classic') as { snapshot: ProjectSnapshot }).snapshot.direction).toBeUndefined();
    expect((setVariant(dio(), 'classic') as { snapshot: ProjectSnapshot }).snapshot.direction?.motion?.variant).toBeUndefined();
  });
  it('validateSnapshot accepts the diorama project; a messy or oversized variant name is rejected', () => {
    for (const aspect of ['9:16', '4:5', '1:1', '16:9'] as const) { const r = validateSnapshot(dio({ aspect })); expect(r.ok, JSON.stringify(r)).toBe(true); }
    const s = dio();
    for (const bad of ['Radial View', '', 'x'.repeat(41)]) expect(validateSnapshot({ ...s, direction: { frontYawDeg: null, motion: { variant: bad } } }).ok).toBe(false);
    const o = buildScene(s).cameraTrack.options; const withZoom = (v: unknown) => ({ ...s, scenes: s.scenes.map((x) => (x.id === buildScene(s).id ? { ...x, cameraTrack: { ...x.cameraTrack, options: { ...o, stepZoom: v } } } : x)) });
    expect(validateSnapshot(withZoom(0.5) as ProjectSnapshot).ok).toBe(true);
    for (const bad of [-0.1, 1.5, 'x']) expect(validateSnapshot(withZoom(bad) as ProjectSnapshot).ok).toBe(false);
  });
});

describe('Diorama: subassemblies', () => {
  it('splits at submodel changes in step order, covering every step once (3 submodels → 3 subassemblies)', () => {
    const segs = dioramaSegments(HOUSE);
    expect(segs).toHaveLength(3);
    expect(segs.flatMap((x) => x.steps)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
    expect(segs.map((x) => x.parts)).toEqual([56, 56, 56]); expect(segs.reduce((n, x) => n + x.parts, 0)).toBe(HOUSE.instances.length);
    const sec = dioramaSegments(SECT); expect(sec).toHaveLength(5); expect(sec.map((x) => x.steps.length)).toEqual([4, 4, 4, 4, 4]);
  });
  it('merges small subassemblies, never exceeds the cap, and falls back to equal-part pieces without usable submodels', () => {
    const ragged = layered({ layers: 40, perLayer: 6, submodels: 40 }); // 서브모델 40개(각 1층)
    const r = dioramaSegments(ragged); expect(r.length).toBeLessThanOrEqual(D.segments.max); expect(r.length).toBeGreaterThanOrEqual(D.segments.min);
    expect(r.flatMap((x) => x.steps)).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
    expect(Math.min(...r.map((x) => x.parts))).toBeGreaterThanOrEqual(ragged.instances.length * D.segments.minShare - 1e-9);
    expect(dioramaSegments(MANY, 4).length).toBeLessThanOrEqual(4);
    const one = dioramaSegments(ONE); expect(one).toHaveLength(D.segments.fallback); expect(one.flatMap((x) => x.steps)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
    expect(dioramaSegments(NOSTEPS)).toEqual([]); expect(dioramaSegments(layered({ layers: 1 }))).toEqual([]);
  });
  it('makes groups in real step order with a rest after every subassembly except the last', () => {
    const g = dioramaGroups(HOUSE, 19);
    expect(g.segments).toBe(3); expect(g.ends.size).toBe(2);
    expect(g.groups.flatMap((x) => x.steps)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
    expect(g.groups.reduce((n, x) => n + x.parts, 0)).toBe(HOUSE.instances.length);
    for (const e of g.ends) expect(e).toBeLessThan(g.groups.length - 1);
    // 서브어셈블리의 끝 그룹까지가 한 서브어셈블리: 쉼 뒤 그룹의 첫 단계는 다른 서브모델
    const sub = (step: number) => HOUSE.instances.find((i) => i.step === step)!.submodel;
    for (const e of g.ends) expect(sub(g.groups[e]!.steps.at(-1)!)).not.toBe(sub(g.groups[e + 1]!.steps[0]!));
    for (const seconds of [4, 10, 25]) { const x = dioramaGroups(MANY, seconds); expect(x.groups.length).toBeLessThanOrEqual(Math.max(1, Math.min(90, C.groups.max, Math.floor(seconds / C.groups.minSeconds)))); expect(x.groups.flatMap((y) => y.steps)).toEqual(Array.from({ length: 90 }, (_, i) => i + 1)); }
  });
  it('is empty for a model without usable steps (the order is never made up)', () => {
    expect(dioramaGroups(NOSTEPS, 20)).toEqual({ groups: [], ends: new Set(), segments: 0 });
  });
});

describe('Diorama: pacing', () => {
  const frames = 600; const fps = 30;
  it('allocates exactly the time given, at least the minimum per group, slow first and faster later (time per part shrinks)', () => {
    const g = dioramaGroups(MANY, frames / fps).groups; const min = Math.round(C.groups.minSeconds * fps);
    const lens = dioramaAllocate(g, frames - 100, min);
    expect(lens.reduce((a, b) => a + b, 0)).toBe(frames - 100); expect(Math.min(...lens)).toBeGreaterThanOrEqual(Math.min(min, Math.floor((frames - 100) / g.length)));
    const h = dioramaGroups(HOUSE, frames / fps).groups; const hl = dioramaAllocate(h, frames - 60, min);
    const perPart = hl.map((f, i) => f / h[i]!.parts); expect(perPart[0]!).toBeGreaterThan(perPart.at(-1)!); // 처음이 더 느리다
    expect(perPart[0]! / perPart.at(-1)!).toBeGreaterThan(1.3); expect(perPart[0]! / perPart.at(-1)!).toBeLessThan(D.pace.endSpeed / D.pace.startSpeed + 0.5);
    for (let k = 1; k < perPart.length; k++) expect(perPart[k]!).toBeLessThanOrEqual(perPart[k - 1]! + 1e-9);
  });
  it('lays the windows end to end: build time = group time + rests exactly, rests only after subassemblies, the last part lands on the last frame', () => {
    for (const m of [HOUSE, SECT, MANY, ONE]) {
      const s = dio({ model: m }); const b = buildScene(s); const p = storyPlan(m, b.durationFrames, 30, { stepLabel: false, fadePrevious: false, pause: false }, undefined, 42, true, 'scene-2', 'diorama');
      const rest = Math.round(D.rest.seconds * 30); expect(p.windows.length).toBe(p.groups.length);
      let at = 0; p.windows.forEach((w, k) => { expect(w.start).toBe(at); expect(w.end).toBeGreaterThan(w.start); at = w.end + w.pause; if (w.pause) expect(w.pause).toBe(rest); void k; });
      expect(at).toBe(b.durationFrames); expect(p.windows.at(-1)!.pause).toBe(0);
      expect(p.windows.filter((w) => w.pause > 0).length).toBe(dioramaGroups(m, b.durationFrames / 30).ends.size);
    }
    const s = dio(); const arr = arrivalFrames(s, ctx(HOUSE)); expect(Math.max(...arr.map((e) => e.frame))).toBe(buildScene(s).startFrame + buildScene(s).durationFrames - 1);
  });
  it('arrives in the real step order (earlier steps never land after later ones) and shows a rest with no flying part between subassemblies', () => {
    const s = dio({ model: SECT }); const b = buildScene(s); const land = new Map<string, number>();
    for (const e of arrivalFrames(s, ctx(SECT))) for (const id of e.ids) land.set(id, e.frame);
    expect(land.size).toBe(SECT.instances.length);
    const stepOf = (id: string) => SECT.instances.find((i) => i.id === id)!.step!;
    const ids = [...land.keys()].sort((x, y) => stepOf(x) - stepOf(y));
    for (let k = 1; k < ids.length; k++) expect(land.get(ids[k]!)!).toBeGreaterThanOrEqual(land.get(ids[k - 1]!)! - 0); // 단계 순서가 도착 순서
    const gaps = restGaps(b, 30); expect(gaps).toHaveLength(4); // 5 서브어셈블리 → 쉼 4
    for (const [a, z] of gaps) { expect((z - a) / 30).toBeGreaterThanOrEqual(D.camera.restSeconds); expect(b.animationTracks.some((t) => t.kind === 'assemble' && t.startFrame < z && t.startFrame + t.durationFrames > a)).toBe(false); }
  });
  it('keeps every rest from eating the build time on very short videos', () => {
    const m = MANY; const p = storyPlan(m, 90, 30, { stepLabel: false, fadePrevious: false, pause: false }, undefined, 42, true, 'scene-2', 'diorama');
    const total = p.windows.reduce((n, w) => n + (w.end - w.start) + w.pause, 0); expect(total).toBe(90);
    for (const w of p.windows) expect(w.end - w.start).toBeGreaterThanOrEqual(2);
  });
});

describe('Diorama: the project', () => {
  it('is 30 s (900 frames) with Finished model · Build steps · Finished again, the total of the three scenes', () => {
    for (const aspect of ['9:16', '16:9'] as const) {
      const s = dio({ aspect }); expect(s.durationFrames).toBe(30 * 30); expect(s.templateSlug).toBe(SLUG);
      const sc = scenesOf(s); expect(sc.map((x) => x.name)).toEqual(['Finished model', 'Build steps', 'Finished again']);
      expect(sc.reduce((n, x) => n + x.durationFrames, 0)).toBe(900); expect(sc[0]!.startFrame).toBe(0);
      expect(sc[1]!.startFrame).toBe(sc[0]!.durationFrames); expect(sc[2]!.startFrame).toBe(sc[1]!.startFrame + sc[1]!.durationFrames);
      expect([sc[0]!.durationFrames, sc[1]!.durationFrames, sc[2]!.durationFrames]).toEqual(storyFrames(900, 30, 'diorama'));
    }
    expect(D.seconds.total).toBeGreaterThan(C.seconds.total); expect(build().durationFrames).toBe(25 * 30);
  });
  it('is warm daylight: sunny background, a warm key light on every scene, a vignette, and depth of field on the build scene only', () => {
    const s = dio(); const sc = scenesOf(s);
    for (const x of sc) {
      expect(x.environment).toEqual({ background: D.background, lighting: { preset: D.lighting.preset, intensity: D.lighting.intensity, azimuthDeg: D.lighting.azimuthDeg } });
      expect(x.lightKeys).toEqual([{ frame: 0, intensity: D.lighting.intensity, azimuthDeg: D.lighting.azimuthDeg, warmth: D.lighting.warmth }]);
    }
    expect(s.post).toEqual(dioramaPost()); expect(s.post).toEqual({ vignette: D.post.vignette });
    expect(sc.map((x) => x.lens?.dof?.aperture)).toEqual([undefined, D.lens.aperture, undefined]); expect(sc[1]!.lens!.dof!.focus).toEqual([{ frame: 0, at: 'target' }]);
    const c = build(); expect(scenesOf(c).every((x) => x.lens === undefined && x.lightKeys === undefined && x.environment.background === 'studio_light')).toBe(true); expect(c.post).toBeUndefined();
  });
  it('the build scene has no assemble tracks outside the step windows and a flight that is short and drops from above', () => {
    const s = dio(); const b = buildScene(s); const tracks = b.animationTracks.filter((t) => t.kind === 'assemble');
    expect(tracks.length).toBe(dioramaGroups(HOUSE, b.durationFrames / 30).groups.length);
    for (const t of tracks) { expect(t.direction).toBe('above'); expect(t.curve).toBe(D.flight.curve); expect(t.distanceFit).toBe(D.flight.distanceFit); expect(t.durationFrames / 30).toBeLessThanOrEqual(D.flight.maxSeconds + 1e-9); expect(t.order).toBe('build-step'); }
    expect(tracks.map((t) => t.targetIds[0])).toEqual(dioramaGroups(HOUSE, b.durationFrames / 30).groups.map((g) => `step:${g.steps[0]}`));
  });
  it('shows the creator as a small credit line at the top of the build scene (first-line slot); the work name stays on the first and last scenes; ending card unchanged', () => {
    const s = dio(); const b = buildScene(s); const inB = (c: { startFrame: number }) => c.startFrame >= b.startFrame && c.startFrame < b.startFrame + b.durationFrames;
    const credit = texts(s, 'creator').filter(inB);
    expect(credit).toHaveLength(1); expect(texts(s, 'title').filter(inB)).toHaveLength(0);
    expect(credit[0]!.textStyle!.size).toBeLessThan(texts(s, 'title').find((c) => !inB(c))!.textStyle!.size);
    expect(credit[0]!.startFrame + credit[0]!.durationFrames).toBe(b.startFrame + b.durationFrames);
    const end = scenesOf(s)[2]!; expect(texts(s, 'title').some((c) => c.startFrame >= end.startFrame)).toBe(true); expect(texts(s, 'creator').some((c) => c.startFrame >= end.startFrame)).toBe(true);
    expect(texts(s, 'title').some((c) => c.startFrame < b.startFrame)).toBe(true);
    // 크레딧은 위쪽(첫 줄 자리) — 모델 자리(아래쪽)와 겹치지 않는다
    expect(credit[0]!.box!.y + credit[0]!.box!.h).toBeLessThan(D.camera.region.y + 0.02);
    // 단계 표시는 윗 자리를 쓴다 (크레딧 줄과 겹치지 않는다)
    const l = dio({ story: { stepLabel: true } }); const lb = buildScene(l); const lab = texts(l, 'step-number'); expect(lab.length).toBeGreaterThan(0);
    const cr = texts(l, 'creator').find((c) => c.startFrame >= lb.startFrame && c.startFrame < lb.startFrame + lb.durationFrames)!; expect(cr).toBeDefined();
    for (const x of lab) expect(Math.abs(x.box!.y - cr.box!.y) > 0.02).toBe(true);
    // classic에는 이 줄이 없다
    const c = build(); const cb = buildScene(c); expect(texts(c, 'creator').filter((x) => x.startFrame >= cb.startFrame && x.startFrame < cb.startFrame + cb.durationFrames)).toHaveLength(0);
  });
  it('without real build steps nothing is made up (no assemble track), same as classic', () => {
    expect(buildScene(dio({ model: NOSTEPS, hasSteps: false })).animationTracks).toEqual([]);
    const huge = dio({ model: HUGE }); expect(validateSnapshot(huge).ok).toBe(true);
  });
  it('step numbers and fading still work on top of the diorama timing; the submodel-pause switch changes nothing (rests are built in)', () => {
    const a = dio({ story: { fadePrevious: true, stepLabel: true } }); expect(validateSnapshot(a).ok).toBe(true);
    expect(buildScene(a).animationTracks.some((t) => t.kind === 'keyframes')).toBe(true);
    const tracksOf = (s: ProjectSnapshot) => JSON.stringify(buildScene(s).animationTracks);
    expect(tracksOf(dio({ story: { pause: true } }))).toBe(tracksOf(dio()));
  });
});

describe('Diorama: the camera', () => {
  it('turns one full circle over the whole video: the start and the end view the model from the same side', () => {
    const s = dio(); const sc = scenesOf(s); const K = D.camera; const w = K.totalTurnDeg / 30;
    expect(sc.map((x) => x.cameraTrack.options.stepFocus)).toEqual([undefined, K.stepFocus, undefined]); expect(sc.map((x) => x.cameraTrack.options.stepZoom)).toEqual([undefined, K.stepZoom, undefined]);
    expect(sc[0]!.cameraTrack.options.yawOffsetDeg).toBeCloseTo(K.startYawDeg, 9);
    for (let k = 1; k < 3; k++) expect(sc[k]!.cameraTrack.options.yawOffsetDeg!).toBeCloseTo(sc[k - 1]!.cameraTrack.options.yawOffsetDeg! + sc[k - 1]!.cameraTrack.options.turnDeg + w / 30, 6);
    const last = sc[2]!.cameraTrack.options; expect(last.yawOffsetDeg! + last.turnDeg + w / 30).toBeCloseTo(K.startYawDeg + K.totalTurnDeg, 6);
    const az = (f: number) => { const c = evaluate(s, f, ctx(HOUSE))!.camera!; return (Math.atan2(c.position[0] - c.target[0], c.position[2] - c.target[2]) * 180) / Math.PI; };
    const diff = (a: number, b: number) => Math.abs((((a - b) % 360) + 540) % 360 - 180);
    expect(diff(az(0), az(899))).toBeLessThan(w / 30 + 1.5); // 한 프레임 모자란 만큼만 다르다
    expect(Math.abs(diff(az(0), az(450)) - 180)).toBeLessThan(2); // 가운데는 반대편
  });
  it('follows closely: the subassembly being built fills more of the frame than at the rest after it (the camera steps back), and nearer than classic follow', () => {
    const s = dio({ model: SECT }); const b = buildScene(s); const pad = silhouettePad(SECT.bounds, SECT.instances);
    const flat: ProjectSnapshot = { ...s, scenes: s.scenes.map((x) => (x.cameraTrack.options.stepZoom === undefined ? x : { ...x, cameraTrack: { ...x.cameraTrack, options: { ...x.cameraTrack.options, stepZoom: undefined } } })) };
    const gaps = restGaps(b, 30); expect(gaps.length).toBe(4);
    const bounds = [0, ...gaps.map((g) => g[1])]; const ends = [...gaps.map((g) => g[0]), b.durationFrames];
    /** 그 서브어셈블리의 부품이 화면에서 차지하는 크기 (가로 · 세로 중 큰 쪽, 화면 대비) */
    const fill = (snap: ProjectSnapshot, f: number, sub: number) => {
      const c = evaluate(snap, b.startFrame + f, ctx(SECT))!.camera!; const box = projectBox(c, contentBounds(SECT.instances.filter((x) => x.submodel === sub), pad, SECT.bounds)!, s.aspect); return box ? Math.max(box.w, box.h) : 0;
    };
    let tighter = 0; let stepsBack = 0;
    for (let k = 0; k < 4; k++) {
      const mid = Math.round((bounds[k]! + ends[k]!) / 2); const rest = Math.round((gaps[k]![0] + gaps[k]![1]) / 2); // 서브어셈블리 k+1이 만들어지는 중 · 그 뒤의 쉼
      if (fill(s, mid, k + 1) > fill(flat, mid, k + 1) * 1.05) tighter++; // 클래식 따라가기보다 다가간다
      if (fill(s, mid, k + 1) > fill(s, rest, k + 1) * 1.1) stepsBack++; // 쉼에서는 물러난다
    }
    expect(tighter).toBe(4); expect(stepsBack).toBeGreaterThanOrEqual(2); // 첫 서브어셈블리의 쉼은 놓인 부품이 그것뿐이라 물러날 이유가 없다
  });
  it('may crop old parts by at most the configured margin while it comes close (the parts being placed now stay whole); rests show the model near the middle of the frame', () => {
    const s = dio({ model: SECT }); const b = buildScene(s); const pad = silhouettePad(SECT.bounds, SECT.instances); let worst = Infinity; let checked = 0;
    for (let f = b.startFrame + 5; f < b.startFrame + b.durationFrames; f += 7) {
      const e = evaluate(s, f, ctx(SECT))!; const st = e.model!.instances; const placed = SECT.instances.filter((i) => { const x = st[i.id]; return !x || (x.visible && !x.offset[0] && !x.offset[1] && !x.offset[2]); });
      const hull = placed.length ? contentBounds(placed, pad, SECT.bounds) : null; const box = hull ? projectBox(e.camera!, hull, s.aspect) : null; if (!box) continue;
      worst = Math.min(worst, box.x, box.y, 1 - (box.x + box.w), 1 - (box.y + box.h)); checked++;
    }
    expect(checked).toBeGreaterThan(40); expect(worst).toBeGreaterThan(D.camera.frameMargin - 0.04); // 오래전에 놓인 부품은 설정한 만큼까지만 잘린다 (번지는 오차 포함)
    // 쉼(물러난 모습): 놓인 부품 전체가 화면 세로 가운데 근처 (0.3~0.62)에 온다 — 위쪽 40%에 뜨지 않는다
    for (const g of restGaps(b, 30)) {
      const e = evaluate(s, b.startFrame + Math.round((g[0] + g[1]) / 2), ctx(SECT))!; const st = e.model!.instances;
      const placed = SECT.instances.filter((i) => { const x = st[i.id]; return !x || (x.visible && !x.offset[0] && !x.offset[1] && !x.offset[2]); });
      const box = projectBox(e.camera!, contentBounds(placed, pad, SECT.bounds)!, s.aspect)!; const mid = box.y + box.h / 2; expect(mid).toBeGreaterThan(0.3); expect(mid).toBeLessThan(0.62);
    }
  });
  it('the build scene of a 9:16 diorama gets its own model region (big, centred); other aspects, other scenes and classic keep the text-avoiding region', () => {
    const s = dio(); const sc = scenesOf(s); expect(dioramaRegion('9:16', sc[1]!)).toEqual(D.camera.region); expect(dioramaRegion('9:16', sc[0]!)).toBeNull(); expect(dioramaRegion('9:16', sc[2]!)).toBeNull();
    expect(dioramaRegion('16:9', sc[1]!)).toBeNull(); expect(dioramaRegion('9:16', scenesOf(build())[1]!)).toBeNull();
    const r = D.camera.region; expect(r.y + r.h / 2).toBeGreaterThan(0.42); expect(r.y + r.h / 2).toBeLessThan(0.5); expect(r.h).toBeGreaterThanOrEqual(0.55);
  });
  it('the camera never jumps between neighbouring frames (smooth follow)', () => {
    const s = dio({ model: SECT }); const b = buildScene(s); let prev = evaluate(s, b.startFrame + 1, ctx(SECT))!.camera!; let max = 0; let maxTurn = 0;
    for (let f = b.startFrame + 2; f < b.startFrame + b.durationFrames; f++) { const c = evaluate(s, f, ctx(SECT))!.camera!; max = Math.max(max, Math.abs(distOf(c) - distOf(prev)) / distOf(prev)); maxTurn = Math.max(maxTurn, Math.hypot(...[0, 1, 2].map((k) => c.target[k]! - prev.target[k]!)) / distOf(prev)); prev = c; }
    const cap = D.camera.maxChangePerSecond / 30 * 1.3; expect(max).toBeLessThan(cap); expect(maxTurn).toBeLessThan(cap);
  });
});

describe('Diorama: switching variants', () => {
  const to = (s: ProjectSnapshot, variant: string, extra: { story?: { stepLabel?: boolean } } = {}) => previewTemplateSwitchStyled(s, SLUG, { model: HOUSE, hasBuildSteps: true, variant, ...extra }).snapshot;
  it('classic → diorama → classic returns exactly to the classic project (no leftover background, light, vignette, lens, texts or length)', () => {
    // 기준 = 클래식을 클래식으로 다시 적용한 것 (템플릿 바꾸기가 스타일 · 정면 표시를 덧붙이는 것은 Diorama와 상관없다)
    const c0 = build(); const base = to(c0, 'classic'); const d1 = to(c0, 'diorama'); const c2 = to(d1, 'classic');
    expect(storyVariantOf(d1)).toBe('diorama'); expect(d1.durationFrames).toBe(900); expect(d1.post).toEqual(dioramaPost()); expect(scenesOf(d1).every((x) => x.environment.background === D.background)).toBe(true);
    expect(diff(c2, base)).toEqual([]); expect(c2.durationFrames).toBe(750); expect(c2.post).toBeUndefined(); expect(storyVariantOf(c2)).toBe('classic');
    expect(scenesOf(c2).every((x) => x.lens === undefined && x.lightKeys === undefined && x.environment.background === 'studio_light' && x.cameraTrack.options.stepZoom === undefined)).toBe(true);
  });
  it('diorama → diorama (same variant again, e.g. toggling step numbers) keeps the diorama and its own texts', () => {
    const d1 = to(build(), 'diorama'); const d2 = to(d1, 'diorama', { story: { stepLabel: true } });
    expect(storyVariantOf(d2)).toBe('diorama'); expect(d2.direction!.story).toEqual({ stepLabel: true }); expect(texts(d2, 'step-number').length).toBeGreaterThan(0);
    expect(texts(d2, 'title').filter((c) => c.text!.binding === 'title').length).toBe(texts(d1, 'title').length); // 제목 줄이 늘어나지 않는다
    const d3 = to(d2, 'diorama', { story: {} }); expect(texts(d3, 'step-number')).toHaveLength(0);
    expect(JSON.stringify(d3)).toBe(JSON.stringify(d1));
  });
  it('a background the person chose stays when switching; the template one does not', () => {
    const c = build(); const mine: ProjectSnapshot = { ...c, scenes: c.scenes.map((x) => ({ ...x, environment: { ...x.environment, background: 'brick_red' as const } })) };
    expect(scenesOf(to(mine, 'diorama')).every((x) => x.environment.background === 'brick_red')).toBe(true);
    const d = to(c, 'diorama'); const mineD: ProjectSnapshot = { ...d, scenes: d.scenes.map((x) => ({ ...x, environment: { ...x.environment, background: 'sky' as const } })) };
    expect(scenesOf(to(mineD, 'classic')).every((x) => x.environment.background === 'sky')).toBe(true);
  });
  it('a vignette the person set is kept; the baked diorama vignette is not', () => {
    const d = to(build(), 'diorama'); const mine: ProjectSnapshot = { ...d, post: { vignette: 0.6, grain: 0.1 } };
    expect(to(mine, 'classic').post).toEqual({ vignette: 0.6, grain: 0.1 });
    expect(to(d, 'classic').post).toBeUndefined();
  });
  it('leaving the template drops the variant (other templates have their own variant lists)', () => {
    const d = to(build(), 'diorama'); const x = previewTemplateSwitchStyled(d, 'satisfying-build-v2', { model: HOUSE, hasBuildSteps: true }).snapshot;
    expect(x.direction?.motion?.variant).toBeUndefined(); expect(x.post).toBeUndefined(); expect(validateSnapshot(x).ok).toBe(true);
    const y = applyTemplate(d, 'exploded-view', 'keep-content', { model: HOUSE, hasBuildSteps: true }).snapshot; expect(y.templateSlug).toBe('exploded-view'); expect(validateSnapshot(y).ok).toBe(true); expect(y.post).toBeUndefined();
  });
  it('another template\'s variant name coming into Build Story reads as classic', () => {
    const sb = buildProjectFromTemplate('satisfying-build-v2', { aspect: '9:16', fps: 30, hasModel: true, modelAssetId: 'm', title: 'T', creator: 'C', hasBuildSteps: true, model: HOUSE, variant: 'wave' }).snapshot;
    expect(sb.direction?.motion?.variant).toBe('wave');
    const s = previewTemplateSwitchStyled(sb, SLUG, { model: HOUSE, hasBuildSteps: true }).snapshot; expect(storyVariantOf(s)).toBe('classic'); expect(s.durationFrames).toBe(750); expect(s.direction?.motion?.variant).toBeUndefined();
  });
});

describe('Diorama: Reset in the editor', () => {
  const opts = { model: HOUSE, hasBuildSteps: true } as const;
  it('Reset from Diorama rebuilds the scenes as classic (length, background, vignette, lens, light), not just the chip', () => {
    const d = previewTemplateSwitchStyled(build(), SLUG, { ...opts, variant: 'diorama' }).snapshot; expect(d.durationFrames).toBe(900);
    const r = resetVariant(d, opts); expect(r.ok).toBe(true); const c = (r as { snapshot: ProjectSnapshot }).snapshot;
    expect(storyVariantOf(c)).toBe('classic'); expect(c.durationFrames).toBe(750); expect(c.post).toBeUndefined();
    expect(scenesOf(c).every((x) => x.environment.background === 'studio_light' && x.lens === undefined && x.lightKeys === undefined && x.cameraTrack.options.stepZoom === undefined)).toBe(true);
    expect(diff(c, previewTemplateSwitchStyled(build(), SLUG, { ...opts, variant: 'classic' }).snapshot)).toEqual([]);
    expect(validateSnapshot(c).ok).toBe(true);
  });
  it('keeps the person\'s step-number choice when resetting the variant', () => {
    const d = previewTemplateSwitchStyled(build(), SLUG, { ...opts, variant: 'diorama', story: { stepLabel: true } }).snapshot;
    const c = (resetVariant(d, opts) as { snapshot: ProjectSnapshot }).snapshot; expect(storyVariantOf(c)).toBe('classic'); expect(c.direction?.story).toEqual({ stepLabel: true }); expect(texts(c, 'step-number').length).toBeGreaterThan(0);
  });
  it('classic and other templates reset exactly as before (setVariant(null))', () => {
    const c = build(); expect(JSON.stringify((resetVariant(c, opts) as { snapshot: ProjectSnapshot }).snapshot)).toBe(JSON.stringify((setVariant(c, null) as { snapshot: ProjectSnapshot }).snapshot));
    const sb = buildProjectFromTemplate('satisfying-build-v2', { aspect: '9:16', fps: 30, hasModel: true, modelAssetId: 'm', title: 'T', creator: 'C', hasBuildSteps: true, model: HOUSE, variant: 'wave' }).snapshot;
    expect(sb.direction?.motion?.variant).toBe('wave');
    expect(JSON.stringify((resetVariant(sb, opts) as { snapshot: ProjectSnapshot }).snapshot)).toBe(JSON.stringify((setVariant(sb, null) as { snapshot: ProjectSnapshot }).snapshot));
  });
});

describe('Diorama: checks', () => {
  it('raises no rework-level quality item in any aspect (text stays inside the safe zone and long enough to read)', () => {
    for (const aspect of ['9:16', '4:5', '1:1', '16:9'] as const) {
      const s = dio({ aspect }); const r = runQualityCheck({ snapshot: s, aspect, bounds: HOUSE.bounds });
      expect(r.items.filter((i) => i.severity === 'rework').map((i) => `${i.rule}:${i.title}`), aspect).toEqual([]);
      expect(r.items.filter((i) => i.rule === 'text_safe_zone' || i.rule === 'text_size').map((i) => i.title), aspect).toEqual([]);
    }
  });
  it('is not worse than classic: the same rules are checked and the diorama adds no warning classic does not have', () => {
    const rule = (s: ProjectSnapshot) => runQualityCheck({ snapshot: s, aspect: '9:16', bounds: HOUSE.bounds });
    const a = rule(build()); const b = rule(dio());
    expect(b.checked).toEqual(a.checked);
    const key = (r: ReturnType<typeof rule>) => new Set(r.items.filter((i) => i.severity !== 'advice').map((i) => i.rule));
    for (const k of key(b)) expect(key(a).has(k), `diorama raises ${k}`).toBe(true);
  });
});

describe('Diorama: stays on its own side of classic', () => {
  it('classic and the diorama differ; groups for classic are the unchanged storyGroups', () => {
    expect(JSON.stringify(dio())).not.toBe(JSON.stringify(build()));
    const g = storyGroups(HOUSE, 19); expect(g.length).toBe(12);
    const p = storyPlan(HOUSE, 570, 30, { stepLabel: false, fadePrevious: false, pause: false }); expect(p.tracks.every((t) => t.curve === undefined)).toBe(true);
  });
});
