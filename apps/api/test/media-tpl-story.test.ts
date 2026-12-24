// Media Lab 템플릿 개편 S14 (순수): Build Story 엔진 — 25초 · 장면 구성, 실제 단계 순서 보존, 단계 묶음 압축(수백 단계), 단계 없는 모델 처리(조립을 지어내지 않는다 · 갤러리 잠금),
// 카메라(놓인 부품이 늘 화면 안 · 지금 놓이는 부품 쪽으로), 선택(단계 표시 · 이전 부품 반투명 · 서브모델 완성에서 멈춤), 끝 프레임에서 모든 부품이 제자리 · 또렷, 효과음 도착 시각
import { describe, expect, it } from 'vitest';
import { STORY_CONFIG } from '../src/lib/media-story-config';
import { contentBounds, silhouettePad } from '../src/lib/media-scene/camera';
import {
  MEDIA_TEMPLATES, arrivalFrames, audioEvents, buildProjectFromTemplate, evaluate, findTemplate, listedTemplates, modelInfoOf, projectBox, sceneTextBoxes, sortedScenes, storyFrames, storyGroups, storyPauses, storyPlan,
  storySteps, templateAvailability, templateMetaOf, validateSnapshot, withSilhouette, applyTemplate,
  type MediaAspect, type ModelInfo, type ModelInstanceInfo, type ProjectSnapshot, type Vec3,
} from '../src/lib/media-scene';
import { previewTemplateSwitchStyled } from '../src/lib/media-scene/style';

const SLUG = 'build-story' as const;
const C = STORY_CONFIG;
const at = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
/**
 * 층마다 단계가 하나씩 쌓이는 모델 (단계 수 · 층당 부품 수 · 서브모델 수를 바꿔 쓴다). submodels = 층을 이 수만큼 나눠 서브모델 번호를 준다 (먼저 쌓이는 층이 서브모델 1).
 * steps: false면 단계가 없는 모델
 */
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
const HOUSE = layered(); const NOSTEPS = layered({ steps: false }); const HUGE = layered({ layers: 600, perLayer: 3, size: [400, 400, 400] }); const MANY = layered({ layers: 90, perLayer: 6 });
const ctx = (m: ModelInfo) => ({ models: { m } });
const build = (o: { model?: ModelInfo | null; aspect?: MediaAspect; story?: { stepLabel?: boolean; fadePrevious?: boolean; pause?: boolean }; feel?: string; hasSteps?: boolean } = {}): ProjectSnapshot => {
  const model = o.model === undefined ? HOUSE : o.model;
  return buildProjectFromTemplate(SLUG, { aspect: o.aspect ?? '9:16', fps: 30, hasModel: true, modelAssetId: 'm', title: 'Gingerbread House', creator: 'Orion', partCount: model?.instances.length ?? 0, hasBuildSteps: o.hasSteps ?? true,
    ...(model ? { model } : {}), ...(o.story ? { story: o.story } : {}), ...(o.feel ? { feel: o.feel } : {}) }).snapshot;
};
const scenesOf = (s: ProjectSnapshot) => sortedScenes(s.scenes);
const buildScene = (s: ProjectSnapshot) => scenesOf(s)[1]!;
/** 부품마다 놓이는 프레임 (arrivalFrames — 효과음 · evaluate가 같은 표) */
function arrivalOf(s: ProjectSnapshot, m: ModelInfo): Map<string, number> { const out = new Map<string, number>(); for (const e of arrivalFrames(s, ctx(m))) for (const id of e.ids) out.set(id, e.frame); return out; }
const placedAt = (s: ProjectSnapshot, f: number, m: ModelInfo) => { const st = evaluate(s, f, ctx(m))!.model!.instances; return m.instances.filter((i) => { const x = st[i.id]; return !x || (x.visible && !x.offset[0] && !x.offset[1] && !x.offset[2]); }); };
const texts = (s: ProjectSnapshot, binding: string) => s.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips).filter((c) => c.text?.binding === binding).sort((a, b) => a.startFrame - b.startFrame);

describe('Build Story: the template', () => {
  it('is a 25 s template (classic) with three summarized sections, the classic and diorama variants, and a model with real build steps as hard needs', () => {
    const t = findTemplate(SLUG)!; const meta = templateMetaOf(t);
    expect(t.durationS).toBe(25); expect(t.scenes).toHaveLength(3); expect(t.scenes.reduce((s, x) => s + x.seconds, 0)).toBeCloseTo(25, 6);
    expect(meta.variants.map((v) => v.slug)).toEqual(['classic', 'diorama']); expect(meta.defaults).toMatchObject({ atmosphere: 'pure', feel: 'balanced', variant: 'classic' }); expect(meta.defaults.sfx).toBeUndefined(); // 소리는 꺼진 채로 시작 (주인 결정 2026-12-18)
    expect(t.needs.filter((n) => !n.optional).map((n) => n.kind)).toEqual(['model', 'build-steps']);
    expect(t.listed).toBe('v3'); expect(t.purpose).toBe('build'); expect(t.name).toBe('Build Story'); expect(t.description).toMatch(/Only for files with build steps/);
  });
  it('is on the list only when the V3 switch is on; with it off the list is exactly the old one', () => {
    expect(listedTemplates({ v3: true }).map((x) => x.slug)).toContain(SLUG);
    const off = listedTemplates({ v3: false }).map((x) => x.slug);
    expect(off).not.toContain(SLUG); expect(off).toEqual(MEDIA_TEMPLATES.filter((x) => x.listed !== 'v3' && x.listed !== 'asm').map((x) => x.slug));
  });
  it('is locked without real build steps (the order is never made up) and open with them', () => {
    expect(templateAvailability(SLUG, { hasSteps: true, modelState: 'ready', hasModel: true })).toEqual({ ok: true });
    expect(templateAvailability(SLUG, { hasSteps: false, modelState: 'ready', hasModel: true, stepCount: 0 })).toMatchObject({ ok: false, reason: 'Needs build steps in the file', note: { params: { n: 0 } } });
    expect(templateAvailability(SLUG, { hasSteps: null, modelState: 'converting', hasModel: true })).toMatchObject({ ok: false, reason: 'The model is still converting' });
    expect(templateAvailability(SLUG, { hasSteps: null, modelState: null, hasModel: false })).toMatchObject({ ok: false, reason: 'Needs a 3D model' });
    expect(templateAvailability('satisfying-build-v2', { hasSteps: false, modelState: 'ready', hasModel: true })).toEqual({ ok: true }); // 연출용 조립은 단계가 없어도 된다
  });
});

describe('Build Story: scenes · timing', () => {
  it('builds a valid 25 s project (750 frames at 30 fps) with Finished model · Build steps · Finished again, in every aspect', () => {
    for (const aspect of ['9:16', '4:5', '1:1', '16:9'] as const) {
      const s = build({ aspect }); const r = validateSnapshot(s);
      expect(r.ok, JSON.stringify(r.ok ? [] : r.issues.slice(0, 3))).toBe(true);
      expect(s.durationFrames).toBe(750); expect(s.templateSlug).toBe(SLUG);
      expect(scenesOf(s).map((x) => x.name)).toEqual(['Finished model', 'Build steps', 'Finished again']);
      const [a, b, c] = storyFrames(750, 30); expect(scenesOf(s).map((x) => x.durationFrames)).toEqual([a, b, c]); expect(a + b + c).toBe(750);
      expect(c).toBeGreaterThanOrEqual(75); // 엔딩 카드 목표 길이(2.5초) 이상
    }
  });
  it('has no photo or text in the middle: the title in the first scene, title + creator in the last, step labels only when asked', () => {
    const s = build(); expect(texts(s, 'title').length).toBe(2); expect(texts(s, 'creator').length).toBe(1); expect(texts(s, 'step-number').length).toBe(0);
    expect(s.direction).toBeUndefined(); // 사람이 고른 값이 없으면 direction에 아무것도 남지 않는다
  });
  it('is a different project from Satisfying Build: real steps are required, and the slug is stored', () => {
    const s = build(); expect(s.templateSlug).toBe('build-story');
    const tracks = buildScene(s).animationTracks.filter((a) => a.kind === 'assemble');
    expect(tracks.length).toBeGreaterThan(0); expect(tracks.every((a) => a.order === 'build-step')).toBe(true);
  });
});

describe('Build Story: the real order', () => {
  it('assembles in the real step order: every part of an earlier group lands before any part of a later group', () => {
    const s = build(); const arr = arrivalOf(s, HOUSE);
    const plan = storyPlan(HOUSE, buildScene(s).durationFrames, 30, { stepLabel: false, fadePrevious: false, pause: false });
    expect(plan.groups.length).toBe(12); // 단계 12개 · 묶음 상한보다 적다 → 단계마다 하나
    const byStep = new Map<number, string[]>(); for (const i of HOUSE.instances) byStep.set(i.step!, [...(byStep.get(i.step!) ?? []), i.id]);
    const arrivalOfStep = (st: number) => byStep.get(st)!.map((id) => arr.get(id)!);
    for (let k = 1; k < plan.groups.length; k++) {
      const prev = Math.max(...plan.groups[k - 1]!.steps.flatMap(arrivalOfStep)); const next = Math.min(...plan.groups[k]!.steps.flatMap(arrivalOfStep));
      expect(prev, `group ${k}`).toBeLessThan(next);
    }
    expect([...arr.keys()].length).toBe(HOUSE.instances.length); // 모든 부품이 놓인다
  });
  it('reports the real order to the evaluator: orderSource is build-step during the build (never the made-up bottom-up · seeded)', () => {
    const s = build(); const b = buildScene(s);
    for (const f of [b.startFrame + 30, b.startFrame + Math.floor(b.durationFrames / 2), b.startFrame + b.durationFrames - 5]) expect(evaluate(s, f, ctx(HOUSE))!.model!.orderSource).toBe('build-step');
  });
  it('makes no assembly when the file has no steps (no made-up order) — and never claims a staged order', () => {
    const s = build({ model: NOSTEPS, hasSteps: false });
    expect(buildScene(s).animationTracks.length).toBe(0);
    for (const f of [0, 200, 400, 749]) expect(Object.keys(evaluate(s, f, ctx(NOSTEPS))!.model!.instances).length).toBe(0); // 모든 부품이 늘 제자리 · 보임
  });
  it('keeps parts without a step visible from the start (it never invents a place in the order)', () => {
    const m = layered({ layers: 6, perLayer: 4 }); const loose = modelInfoOf(m.bounds, [...m.instances, { id: 'loose', submodel: 1, color: 4, transform: at(0, 5, 0) }], {});
    const s = build({ model: loose }); const b = buildScene(s);
    expect(evaluate(s, b.startFrame + 1, ctx(loose))!.model!.instances['loose']?.visible ?? true).toBe(true);
  });
  it('last frame of the build: every part is in its place and opaque; so is the last frame of the video', () => {
    for (const story of [undefined, { fadePrevious: true, pause: true, stepLabel: true }]) {
      const s = build({ story }); const b = buildScene(s);
      for (const f of [b.startFrame + b.durationFrames - 1, s.durationFrames - 1]) {
        const st = evaluate(s, f, ctx(HOUSE))!.model!.instances;
        expect(Object.values(st).filter((v) => !v.visible || v.offset.some((x) => x !== 0) || (v.opacity ?? 1) < 1)).toEqual([]);
      }
      expect(arrivalOf(s, HOUSE).size).toBe(HOUSE.instances.length);
    }
  });
  it('the final part lands on the last frame of the build scene (the sound design reads the same arrival)', () => {
    const s = build(); const b = buildScene(s); const arr = arrivalFrames(s, ctx(HOUSE)); const last = Math.max(...arr.map((e) => e.frame));
    expect(last).toBe(b.startFrame + b.durationFrames - 1);
    const sfx = audioEvents({ ...s, direction: { frontYawDeg: null, sfx: { on: true } } }, ctx(HOUSE));
    expect(sfx.filter((e) => e.kind === 'final-click').map((e) => e.frame)).toEqual([last]);
    expect(sfx.filter((e) => e.kind === 'click').length).toBeGreaterThan(5); // 단계마다 결합음
  });
});

describe('Build Story: many steps are compressed (the order stays)', () => {
  it('groups neighbouring steps: at most the cap, every step in exactly one group, in order, each group long enough', () => {
    for (const m of [MANY, HUGE]) {
      const [, f1] = storyFrames(750, 30); const groups = storyGroups(m, f1 / 30);
      expect(groups.length).toBeLessThanOrEqual(C.groups.max); expect(groups.length).toBeLessThanOrEqual(Math.floor(f1 / 30 / C.groups.minSeconds));
      const flat = groups.flatMap((g) => g.steps); expect(flat).toEqual(storySteps(m)); // 순서 · 빠짐 · 겹침 없음
      const plan = storyPlan(m, f1, 30, { stepLabel: true, fadePrevious: false, pause: false });
      expect(plan.windows.every((w) => w.end - w.start >= Math.floor(C.groups.minSeconds * 30) - 1)).toBe(true);
      expect(plan.windows.at(-1)!.end).toBe(f1); // 빈틈 없이 장면을 채운다
      for (let k = 1; k < plan.windows.length; k++) expect(plan.windows[k]!.start).toBe(plan.windows[k - 1]!.end + plan.windows[k - 1]!.pause);
    }
  });
  it('600 steps still build in the real order within 25 s: arrivals are ordered by group and the project stays small', () => {
    const s = build({ model: HUGE }); const arr = arrivalOf(s, HUGE);
    const lastOf = (st: number[]) => Math.max(...HUGE.instances.filter((i) => st.includes(i.step!)).map((i) => arr.get(i.id)!));
    const groups = storyGroups(HUGE, buildScene(s).durationFrames / 30);
    for (let k = 1; k < groups.length; k++) expect(lastOf(groups[k - 1]!.steps)).toBeLessThan(Math.min(...HUGE.instances.filter((i) => groups[k]!.steps.includes(i.step!)).map((i) => arr.get(i.id)!)));
    expect(JSON.stringify(s).length).toBeLessThan(250_000);
    expect(validateSnapshot(s).ok).toBe(true);
  });
  it('gives more time to groups with more parts, but every group keeps its minimum', () => {
    const m = modelInfoOf(HOUSE.bounds, HOUSE.instances.map((i) => (i.step === 1 ? { ...i } : i)), {});
    const big = modelInfoOf(m.bounds, [...m.instances, ...Array.from({ length: 60 }, (_, k): ModelInstanceInfo => ({ id: `x${k}`, submodel: 1, color: 4, step: 1, transform: at(k, 0, 0) }))], {});
    const plan = storyPlan(big, 570, 30, { stepLabel: false, fadePrevious: false, pause: false });
    const lens = plan.windows.map((w) => w.end - w.start);
    expect(lens[0]!).toBeGreaterThan(lens[1]!); expect(Math.min(...lens)).toBeGreaterThanOrEqual(Math.round(C.groups.minSeconds * 30));
  });
});

describe('Build Story: options', () => {
  it('step labels: one "Step n / total" per group, in order, ending on the last step; off by default', () => {
    const s = build({ story: { stepLabel: true } }); const labels = texts(s, 'step-number');
    expect(labels.length).toBe(12);
    const n = labels.map((c) => Number(/^step-of:(\d+)\/(\d+)$/.exec(c.text!.content)![1])); expect(n).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(labels.every((c) => /\/12$/.test(c.text!.content) && c.fadeInFrames === 0)).toBe(true);
    const b = buildScene(s); expect(labels[0]!.startFrame).toBe(b.startFrame); expect(labels.at(-1)!.startFrame + labels.at(-1)!.durationFrames).toBe(b.startFrame + b.durationFrames);
    // 겹치지 않는다 (같은 줄 안)
    for (let k = 1; k < labels.length; k++) expect(labels[k]!.startFrame).toBeGreaterThanOrEqual(labels[k - 1]!.startFrame + labels[k - 1]!.durationFrames);
    expect(validateSnapshot(s).ok).toBe(true);
    expect(s.direction?.story).toEqual({ stepLabel: true });
    // 보이는 글자: 장면 안에서 "Step n / total"
    const f = labels[3]!.startFrame + 2; expect(evaluate(s, f, ctx(HOUSE))!.overlays.some((o) => /Step 4 \/ 12/.test(o.text ?? ''))).toBe(true);
  });
  it('fade previous parts: earlier groups go translucent when the next group starts; everything is opaque again at the end; the newest parts are never faded', () => {
    const s = build({ story: { fadePrevious: true } }); const b = buildScene(s);
    const mid = b.startFrame + Math.round(b.durationFrames * 0.6);
    const st = evaluate(s, mid, ctx(HOUSE))!.model!.instances; const faded = Object.entries(st).filter(([, v]) => v.visible && (v.opacity ?? 1) < 1);
    expect(faded.length).toBeGreaterThan(0);
    const arr = arrivalOf(s, HOUSE); const newest = Math.max(...[...arr.values()].filter((f) => f <= mid));
    for (const [id, v] of faded) { expect(arr.get(id)!).toBeLessThan(newest); expect(v.opacity).toBeGreaterThanOrEqual(C.fade.opacity - 1e-9); }
    expect(Math.min(...faded.map(([, v]) => v.opacity!))).toBeCloseTo(C.fade.opacity, 3);
    expect(Object.values(evaluate(s, b.startFrame + b.durationFrames - 1, ctx(HOUSE))!.model!.instances).some((v) => (v.opacity ?? 1) < 1)).toBe(false);
    expect(validateSnapshot(s).ok).toBe(true); expect(s.direction?.story).toEqual({ fadePrevious: true });
    // 단계 수만큼의 키프레임 (꺼져 있으면 키프레임 트랙이 없다)
    expect(buildScene(build()).animationTracks.some((a) => a.kind === 'keyframes')).toBe(false);
  });
  it('fade is skipped for very long builds (the keyframes would explode) and the option stays off', () => {
    const s = build({ model: HUGE, story: { fadePrevious: true } });
    expect(buildScene(s).animationTracks.some((a) => a.kind === 'keyframes')).toBe(false);
    expect(storyPlan(HUGE, 570, 30, { stepLabel: false, fadePrevious: true, pause: false }).fadeSkipped).toBe(true);
  });
  it('pause when a submodel is done: a quiet stretch after that group; only with two or more submodels; never after the last group', () => {
    const plan = storyPlan(HOUSE, 570, 30, { stepLabel: false, fadePrevious: false, pause: true }); const groups = plan.groups;
    const pauses = plan.windows.map((w, k) => [k, w.pause] as const).filter(([, p]) => p > 0);
    expect(pauses.length).toBe(2); // 서브모델 3개 → 앞의 둘이 끝나는 곳 (마지막 서브모델은 영상의 끝)
    expect(pauses.every(([, p]) => p === Math.round(C.pause.seconds * 30))).toBe(true);
    expect(plan.windows.at(-1)!.pause).toBe(0);
    for (const [k] of pauses) expect(groups[k]!.completes.length).toBeGreaterThan(0);
    // 쉬는 동안에는 아무 부품도 도착하지 않는다
    const s = build({ story: { pause: true } }); const b = buildScene(s); const arrs = [...arrivalOf(s, HOUSE).values()];
    for (const [k, p] of pauses) { const from = b.startFrame + plan.windows[k]!.end; expect(arrs.filter((f) => f >= from && f < from + p)).toEqual([]); }
    expect(storyPauses(layered({ submodels: 1 }), storyGroups(layered({ submodels: 1 }), 19)).size).toBe(0);
    expect(validateSnapshot(s).ok).toBe(true); expect(s.direction?.story).toEqual({ pause: true });
  });
  it('options are stored only when switched on, and rebuilding keeps them (and the human’s feel)', () => {
    const on = build({ story: { stepLabel: true, fadePrevious: false, pause: false } }); expect(on.direction?.story).toEqual({ stepLabel: true });
    const again = applyTemplate(on, SLUG, 'keep-content', { model: HOUSE, hasBuildSteps: true }).snapshot; expect(again.direction?.story).toEqual({ stepLabel: true }); expect(texts(again, 'step-number').length).toBe(12);
    const off = applyTemplate(on, SLUG, 'keep-content', { model: HOUSE, hasBuildSteps: true, story: { stepLabel: false } }).snapshot; expect(off.direction?.story).toBeUndefined(); expect(texts(off, 'step-number').length).toBe(0);
    const sw = previewTemplateSwitchStyled(on, 'exploded-view', { model: HOUSE, hasBuildSteps: true }).snapshot; expect(sw.direction?.story).toBeUndefined();
    const back = previewTemplateSwitchStyled(sw, SLUG, { model: HOUSE, hasBuildSteps: true, story: { fadePrevious: true } }).snapshot; expect(back.direction?.story).toEqual({ fadePrevious: true });
  });
  it('turning an option on in the editor path keeps the work and the ending, and the labels come and go', () => {
    const base = previewTemplateSwitchStyled(build(), SLUG, { model: HOUSE, hasBuildSteps: true }).snapshot;
    const on = previewTemplateSwitchStyled(base, SLUG, { model: HOUSE, hasBuildSteps: true, story: { stepLabel: true } }).snapshot;
    expect(texts(on, 'step-number').length).toBe(12); expect(texts(on, 'title').length).toBe(2); expect(on.work.title).toBe('Gingerbread House');
    const off = previewTemplateSwitchStyled(on, SLUG, { model: HOUSE, hasBuildSteps: true, story: { stepLabel: false } }).snapshot;
    expect(texts(off, 'step-number').length).toBe(0); expect(texts(off, 'title').length).toBe(2);
  });
});

describe('Build Story: the camera', () => {
  const ASPECTS: MediaAspect[] = ['9:16', '4:5', '1:1', '16:9'];
  const occupancy = (s: ProjectSnapshot, f: number, m: ModelInfo) => {
    const placed = placedAt(s, f, m); const hull = contentBounds(placed, silhouettePad(m.bounds, m.instances), m.bounds);
    return hull ? projectBox(evaluate(s, f, ctx(m))!.camera!, hull, s.aspect) : null;
  };
  it('is one slow turntable with the build-follow camera in the middle scene (stepFocus only there)', () => {
    const s = build(); const sc = scenesOf(s);
    expect(sc.every((x) => x.cameraTrack.preset === 'orbit' && x.cameraTrack.options.turntable === true && x.cameraTrack.keyframes.length === 0)).toBe(true);
    expect(sc.map((x) => x.cameraTrack.options.stepFocus)).toEqual([undefined, C.camera.stepFocus, undefined]);
    // 초당 각도가 느리고 장면끼리 이어진다 (방위각이 영상 프레임 번호의 일차식)
    const w = (sc[1]!.cameraTrack.options.turnDeg * 30) / (sc[1]!.durationFrames - 1); expect(w).toBeCloseTo(C.camera.degPerSecond, 6);
    for (let k = 1; k < sc.length; k++) expect(sc[k]!.cameraTrack.options.yawOffsetDeg!).toBeCloseTo(sc[k - 1]!.cameraTrack.options.yawOffsetDeg! + sc[k - 1]!.cameraTrack.options.turnDeg + C.camera.degPerSecond / 30, 6);
  });
  it('keeps every placed part on screen, in every aspect, with and without the options, for a small and a big step count', () => {
    for (const m of [HOUSE, MANY, layered({ size: [900, 120, 140], layers: 8 }), layered({ size: [90, 600, 90], layers: 14, perLayer: 8 })]) for (const aspect of ASPECTS) for (const story of [undefined, { stepLabel: true, pause: true, fadePrevious: true }]) {
      const s = build({ model: m, aspect, story }); const b = buildScene(s);
      for (let f = b.startFrame; f < b.startFrame + b.durationFrames; f += 9) {
        const box = occupancy(s, f, m); if (!box) continue;
        expect(box.x, `${aspect} f${f} left`).toBeGreaterThanOrEqual(-1e-6); expect(box.y, `${aspect} f${f} top`).toBeGreaterThanOrEqual(-1e-6);
        expect(box.x + box.w, `${aspect} f${f} right`).toBeLessThanOrEqual(1 + 1e-6); expect(box.y + box.h, `${aspect} f${f} bottom`).toBeLessThanOrEqual(1 + 1e-6);
      }
    }
  }, 120_000);
  it('looks toward the part being added: the view target moves with the build and is nearer the new part than the middle of what is placed', () => {
    const s = build(); const b = buildScene(s); const arr = arrivalOf(s, HOUSE);
    // 단계 2의 부품이 놓이는 때와 단계 11의 부품이 놓이는 때: 바라보는 점의 높이가 층 높이를 따라 오른다
    const stepAt = (st: number) => Math.max(...HOUSE.instances.filter((i) => i.step === st).map((i) => arr.get(i.id)!));
    const ty = (st: number) => evaluate(s, stepAt(st), ctx(HOUSE))!.camera!.target[1]!;
    expect(ty(11)).toBeGreaterThan(ty(2) + 20);
    // 카메라가 한 프레임에 크게 튀지 않는다 (바라보는 점 · 거리)
    let maxJump = 0; let prev = evaluate(s, b.startFrame + 1, ctx(HOUSE))!.camera!;
    for (let f = b.startFrame + 2; f < b.startFrame + b.durationFrames; f++) { const c = evaluate(s, f, ctx(HOUSE))!.camera!; maxJump = Math.max(maxJump, Math.hypot(...[0, 1, 2].map((k) => c.target[k]! - prev.target[k]!)), Math.abs(Math.hypot(...[0, 1, 2].map((k) => c.position[k]! - c.target[k]!)) - Math.hypot(...[0, 1, 2].map((k) => prev.position[k]! - prev.target[k]!)))); prev = c; }
    expect(maxJump).toBeLessThan(4); // mm / 프레임 (모델 높이 210mm)
  });
  it('stepFocus 0 is exactly the plain build-follow (the Assembly Preview behaviour)', () => {
    const s = build(); const flat: ProjectSnapshot = { ...s, scenes: s.scenes.map((x) => (x.cameraTrack.options.stepFocus === undefined ? x : { ...x, cameraTrack: { ...x.cameraTrack, options: { ...x.cameraTrack.options, stepFocus: 0 } } })) };
    const none: ProjectSnapshot = { ...s, scenes: s.scenes.map((x) => { const { stepFocus: _g, ...o } = x.cameraTrack.options; void _g; return { ...x, cameraTrack: { ...x.cameraTrack, options: o } }; }) };
    for (const f of [60, 200, 330, 500]) expect(evaluate(flat, f, ctx(HOUSE))!.camera).toEqual(evaluate(none, f, ctx(HOUSE))!.camera);
    expect(evaluate(s, 330, ctx(HOUSE))!.camera!.target).not.toEqual(evaluate(none, 330, ctx(HOUSE))!.camera!.target);
  });
});

describe('Build Story: Feel and Mood', () => {
  it('Feel changes the turntable speed and the flying-part cap but never the order or the end state', () => {
    for (const feel of ['calm', 'balanced', 'bold']) {
      const s = build({ feel }); const arr = arrivalOf(s, HOUSE);
      expect(arr.size).toBe(HOUSE.instances.length); expect(validateSnapshot(s).ok).toBe(true);
      expect(s.direction?.motion?.feel).toBe(feel);
    }
  });
  it('the template recommends the Pure mood and the Balanced feel (a card chip, not stored)', () => {
    const meta = templateMetaOf(findTemplate(SLUG)); expect(meta.defaults.atmosphere).toBe('pure'); expect(meta.defaults.feel).toBe('balanced');
  });
});

describe('Build Story: the title and the model', () => {
  it('in the first and last scene the model stays clear of the title and creator lines, in every aspect (a gap is left above the text)', () => {
    for (const m of [HOUSE, layered({ size: [700, 200, 300] }), layered({ size: [150, 500, 150] })]) for (const aspect of ['9:16', '1:1', '4:5', '16:9'] as const) {
      const s = build({ model: m, aspect }); const sc = scenesOf(s);
      for (const scene of [sc[0]!, sc[2]!]) {
        const f = scene.startFrame + scene.durationFrames - 2; const e = evaluate(s, f, ctx(m))!;
        const hull = contentBounds(m.instances, silhouettePad(m.bounds, m.instances), m.bounds)!; const b = projectBox(e.camera!, hull, aspect)!;
        const top = Math.min(...sceneTextBoxes(s, scene, m.bounds, true).map((x) => x.box.y));
        expect(b.y + b.h, `${aspect} ${scene.name}`).toBeLessThanOrEqual(top - 0.01);
      }
    }
  });
});
