// Media Lab v2 장면 평가기: 결정성 · 스크럽 동일성 · 안전 프레이밍 · 조립/분해 후 원래 transform (순수, DB 없음)
import { describe, expect, it } from 'vitest';
import {
  CAMERA_PRESETS, MEDIA_ASPECTS, audioMix, boxInView, buildProjectFromTemplate, cameraAt, cameraPresetKeyframes, createAnimationTrack, ease, evaluate,
  evaluateScene, materializeCamera, trackProgress, type Bounds, type CameraPose, type EvalContext, type ProjectSnapshot, type Scene,
} from '../src/lib/media-scene';
import { gridModel, rng } from './media-scene-fixture';

const project = (slug: Parameters<typeof buildProjectFromTemplate>[0] = 'cinematic-reveal', steps = true) =>
  buildProjectFromTemplate(slug, { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: steps, title: 'Steampunk Elephant', creator: 'FOXduFutur', partCount: 48 }).snapshot;
const ctxFor = (steps = true): EvalContext => ({ models: { m: gridModel({ steps }) } });
const withAnim = (s: ProjectSnapshot, sceneIndex: number, a: Parameters<typeof createAnimationTrack>[0]): ProjectSnapshot => ({
  ...s, scenes: s.scenes.map((sc, i) => (i === sceneIndex ? { ...sc, animationTracks: [createAnimationTrack(a)] } : sc)),
});

describe('media-scene evaluate', () => {
  it('is deterministic: same snapshot, frame and seed give the same state, even with a fresh model object', () => {
    const s = project();
    for (const f of [0, 100, 200, 260, 599]) expect(evaluate(s, f, ctxFor())).toEqual(evaluate(JSON.parse(JSON.stringify(s)), f, ctxFor()));
  });

  it('scrubbing to any frame equals playing from the start (property over random frames)', () => {
    for (const slug of ['cinematic-reveal', 'instructions-promo-light', 'technical-showcase-light'] as const) { // 옛 Technical Showcase(분해 · 강조)도 다시 만든다
      const s = project(slug); const ctx = ctxFor();
      const played = Array.from({ length: s.durationFrames }, (_, f) => JSON.stringify(evaluate(s, f, ctx)));
      const r = rng(7);
      for (let i = 0; i < 300; i++) {
        const f = Math.floor(r() * s.durationFrames);
        // 새 맥락(캐시 없음) · 같은 맥락 모두 같아야 한다
        expect(JSON.stringify(evaluate(s, f, r() < 0.5 ? ctx : ctxFor()))).toBe(played[f]);
      }
    }
  });

  it('a different seed changes the assembly order, the same seed never does', () => {
    const s = withAnim(project(), 1, { id: 'a', kind: 'assemble', order: 'seeded', durationFrames: 200, seed: 1 });
    const t = withAnim(project(), 1, { id: 'a', kind: 'assemble', order: 'seeded', durationFrames: 200, seed: 2 });
    const f = 150 + 80;
    expect(evaluate(s, f, ctxFor())!.model).toEqual(evaluate(s, f, ctxFor())!.model);
    expect(evaluate(s, f, ctxFor())!.model!.instances).not.toEqual(evaluate(t, f, ctxFor())!.model!.instances);
  });

  it('assembles in build-step order and every brick is back in place at the end', () => {
    const s = project(); const ctx = ctxFor();
    const sc = s.scenes[1]!; const a = sc.animationTracks[0]!;
    expect(a.kind).toBe('assemble');
    const start = evaluate(s, sc.startFrame + a.startFrame, ctx)!;
    expect(start.model!.orderSource).toBe('build-step');
    let last = -1;
    for (let f = sc.startFrame; f < sc.startFrame + sc.durationFrames; f++) {
      const st = evaluate(s, f, ctx)!; const m = st.model!;
      expect(m.assembled).not.toBeNull();
      expect(m.assembled!).toBeGreaterThanOrEqual(last); last = m.assembled!;
      // 2층 부품이 하나라도 놓였으면 1층은 모두 놓였다
      const placed = (id: string) => !(id in m.instances);
      const ids = ctx.models!.m!.instances.map((i) => i.id);
      if (ids.filter((id) => id[0] === '1').some(placed)) expect(ids.filter((id) => id[0] === '0').every(placed)).toBe(true);
    }
    const end = sc.startFrame + a.startFrame + a.durationFrames - 1;
    for (let f = end; f < sc.startFrame + sc.durationFrames; f++) { expect(evaluate(s, f, ctx)!.model!.instances).toEqual({}); expect(evaluate(s, f, ctx)!.model!.assembled).toBe(1); }
    // 시작에는 아무것도 놓이지 않았다
    expect(Object.values(start.model!.instances).filter((x) => x.visible)).toHaveLength(1);
  });

  it('falls back to a visual order without build steps and says so', () => {
    // 보여주기용 조립을 켠 것 (기본은 외관 몽타주 — 영상 연출 3.5)
    const s = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: false, buildFirst: true, title: 'Steampunk Elephant' }).snapshot;
    const st = evaluate(s, 150 + 50, ctxFor(false))!;
    expect(st.model!.orderSource).toBe('bottom-up');
    expect(st.model!.assembled!).toBeGreaterThan(0);
  });

  it('explodes outward, then returns every part to its original transform', () => {
    const s = project('technical-showcase-light'); const ctx = ctxFor();
    const sc = s.scenes[1]!; const a = sc.animationTracks[0]!;
    expect(a.kind).toBe('explode');
    const mid = evaluate(s, sc.startFrame + a.startFrame + Math.floor(a.durationFrames / 2), ctx)!.model!;
    expect(Object.keys(mid.instances).length).toBe(48);
    expect(Object.values(mid.instances).every((x) => x.visible)).toBe(true);
    for (let f = sc.startFrame + a.startFrame + a.durationFrames - 1; f < sc.startFrame + sc.durationFrames; f++) expect(evaluate(s, f, ctx)!.model!.instances).toEqual({});
  });

  it('keyframed part motion and spins also end at the original transform', () => {
    const s = withAnim(project(), 0, {
      id: 'k', kind: 'keyframes', startFrame: 10, durationFrames: 40, targetIds: ['submodel:1'], // 첫 장면(2초 = 60프레임) 안에서
      keyframes: [
        { targetId: 'submodel:1', property: 'offset', frame: 0, value: [0, 0, 0], easing: 'ease-in-out' },
        { targetId: 'submodel:1', property: 'offset', frame: 20, value: [0, 80, 0], easing: 'linear' },
        { targetId: 'submodel:1', property: 'rotation', frame: 20, value: [0, 0.3826834, 0, 0.9238795], easing: 'linear' },
      ],
    });
    const mid = evaluate(s, 30, ctxFor())!.model!;
    expect(Object.keys(mid.instances)).toHaveLength(24);
    expect(Object.values(mid.instances)[0]!.offset[1]).toBeCloseTo(80);
    expect(evaluate(s, 49, ctxFor())!.model!.instances).toEqual({});
    const spin = withAnim(project(), 1, { id: 'a', kind: 'assemble', durationFrames: 150, spinDeg: 90 });
    const at = spin.scenes[1]!.startFrame;
    expect(evaluate(spin, at + 100, ctxFor())!.model!.instances).not.toEqual({});
    expect(evaluate(spin, at + 149, ctxFor())!.model!.instances).toEqual({});
  });

  it('highlights a target and fades back to normal', () => {
    const s = project('technical-showcase-light');
    const sc = s.scenes[2]!;
    expect(evaluate(s, sc.startFrame + 90, ctxFor())!.model!.highlight).toBeNull(); // 대상을 고르기 전
    const t = { ...s, scenes: s.scenes.map((x) => (x === sc ? { ...x, animationTracks: [{ ...x.animationTracks[0]!, targetIds: ['submodel:2'] }] } : x)) };
    const h = evaluate(t, sc.startFrame + 90, ctxFor())!.model!.highlight!;
    expect(h.ids).toHaveLength(24); expect(h.amount).toBe(1); expect(h.dimOthers).toBe(0.7);
    expect(evaluate(t, sc.startFrame + sc.durationFrames - 1, ctxFor())!.model!.highlight).toBeNull();
  });

  it('highlight look / strength are passed through only when the track has them (old tracks give the same object as before)', () => {
    const s = project('technical-showcase-light');
    const sc = s.scenes[2]!;
    const mk = (extra: object) => ({ ...s, scenes: s.scenes.map((x) => (x === sc ? { ...x, animationTracks: [{ ...x.animationTracks[0]!, targetIds: ['submodel:2'], ...extra }] } : x)) });
    const at = sc.startFrame + 90;
    const old = evaluate(mk({}), at, ctxFor())!.model!.highlight!;
    expect(Object.keys(old).sort()).toEqual(['amount', 'dimOthers', 'ids']);
    const c = evaluate(mk({ look: 'cinematic' }), at, ctxFor())!.model!.highlight!;
    expect(c).toEqual({ ...old, look: 'cinematic' });
    const c2 = evaluate(mk({ look: 'cinematic', strength: 0.4 }), at, ctxFor())!.model!.highlight!;
    expect(c2).toEqual({ ...old, look: 'cinematic', strength: 0.4 });
  });

  it('trackProgress hits exactly 1 on the last frame of a track', () => {
    expect(trackProgress({ startFrame: 10, durationFrames: 21 }, 30)).toBe(1);
    expect(trackProgress({ startFrame: 10, durationFrames: 21 }, 10)).toBe(0);
    expect(trackProgress({ startFrame: 0, durationFrames: 1 }, 0)).toBe(1);
  });
});

describe('media-scene camera', () => {
  const shapes: Bounds[] = [gridModel().bounds, { min: [-20, 0, -20], max: [20, 400, 20] }, { min: [-500, 0, -60], max: [500, 40, 60] }, gridModel({ offset: [300, -50, 120] }).bounds];

  it('every preset keeps the whole bounding box in frame on every frame, for every aspect and model shape', () => {
    const r = rng(3);
    for (const preset of CAMERA_PRESETS) for (const aspect of MEDIA_ASPECTS) for (const b of shapes) {
      const ks = cameraPresetKeyframes(preset, b, aspect, 150);
      for (let i = 0; i < 40; i++) {
        const f = Math.floor(r() * 150);
        const v = boxInView(cameraAt(ks, f)!, b, aspect);
        expect(v.inView, `${preset} ${aspect} frame ${f}`).toBe(true);
      }
      expect(boxInView(cameraAt(ks, 0)!, b, aspect).inView).toBe(true);
      expect(boxInView(cameraAt(ks, 149)!, b, aspect).inView).toBe(true);
    }
  });

  it('template scenes frame the actual model in the evaluator, including materialized keyframes', () => {
    for (const aspect of MEDIA_ASPECTS) {
      const s = buildProjectFromTemplate('cinematic-reveal', { aspect, hasModel: true, modelAssetId: 'm' }).snapshot;
      const ctx: EvalContext = { models: { m: gridModel({ offset: [100, 0, 0] }) } };
      for (let f = 0; f < s.durationFrames; f += 7) {
        const c = evaluate(s, f, ctx)!.camera!;
        expect(c.framing).toBe('model');
        expect(boxInView(c, ctx.models!.m!.bounds, aspect, c.near).inView).toBe(true);
      }
      const m = materializeCamera(s, 'scene-1', ctx.models!.m!.bounds);
      expect(m.ok).toBe(true);
      if (m.ok) for (const f of [0, 33, 149]) expect(evaluate(m.snapshot, f, ctx)!.camera).toEqual(evaluate(s, f, ctx)!.camera);
    }
  });

  it('flags a keyframe that cuts the model off', () => {
    const b = gridModel().bounds;
    const pose: CameraPose = { position: [0, 14, 40], target: [0, 14, 0], fov: 35 };
    expect(boxInView(pose, b, '9:16').inView).toBe(false);
  });

  it('interpolates keyframes with easing and returns keyframe values on keyframe frames', () => {
    const a: CameraPose = { position: [0, 0, 100], target: [0, 0, 0], fov: 30 }, b: CameraPose = { position: [100, 0, 0], target: [0, 0, 0], fov: 50 };
    const ks = [{ targetId: 'camera', property: 'pose' as const, frame: 0, value: a, easing: 'ease-in' as const }, { targetId: 'camera', property: 'pose' as const, frame: 100, value: b, easing: 'linear' as const }];
    expect(cameraAt(ks, 0)).toEqual(a); expect(cameraAt(ks, 100)).toEqual(b); expect(cameraAt(ks, 500)).toEqual(b);
    const mid = cameraAt(ks, 50)!;
    // 거리는 그대로 (원호), FOV는 ease-in으로 아직 앞쪽
    expect(Math.hypot(...mid.position)).toBeCloseTo(100);
    expect(mid.fov).toBeCloseTo(30 + 20 * ease('ease-in', 0.5));
    for (const e of ['linear', 'ease-in', 'ease-out', 'ease-in-out'] as const) { expect(ease(e, 0)).toBe(0); expect(ease(e, 1)).toBe(1); }
  });
});

describe('media-scene frame state', () => {
  it('shows bound text, hides missing data instead of inventing it, and tracks build progress', () => {
    const s = buildProjectFromTemplate('satisfying-build', { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: true, title: 'Moon base' }).snapshot; // 옛 Satisfying Build: 끝 장면 = 제목 + 부품 수
    const ctx = ctxFor();
    const spin = s.scenes[2]!;
    const texts = evaluate(s, spin.startFrame + spin.durationFrames - 1, ctx)!.overlays.map((o) => o.text);
    expect(texts).toEqual(['Moon base']); // 부품 수가 없으니 숨김
    const withCount = { ...s, work: { ...s.work, partCount: 1234 } };
    expect(evaluate(withCount, spin.startFrame + spin.durationFrames - 1, ctx)!.overlays.map((o) => o.text)).toEqual(['Moon base', '1,234 parts']);
    const build = s.scenes[1]!;
    const p = evaluate(s, build.startFrame + 200, ctx)!.overlays.find((o) => o.text?.endsWith('built'));
    expect(p?.text).toMatch(/^\d+% built$/);
    // 모델 정보가 없으면 진행률을 모르니 숨긴다
    expect(evaluate(s, build.startFrame + 200, {})!.overlays.some((o) => o.text?.endsWith('built'))).toBe(false);
  });

  it('reports transitions with the previous scene frozen on its last frame', () => {
    // 새 템플릿은 하드 컷 (계획 3.2) — 전환 동작을 보려고 디졸브를 넣는다
    const base = project(); const ctx = ctxFor();
    const s = { ...base, scenes: base.scenes.map((x, i) => (i === 1 ? { ...x, transition: { type: 'cross-dissolve' as const, durationFrames: 15 } } : x)) };
    const sc = s.scenes[1]!;
    const st = evaluate(s, sc.startFrame, ctx)!;
    expect(st.transition).toMatchObject({ type: 'cross-dissolve', progress: 0 });
    expect(st.transition!.from).toEqual(evaluateScene(s, s.scenes[0]!, s.scenes[0]!.durationFrames - 1, ctx));
    expect(evaluate(s, sc.startFrame + sc.transition.durationFrames, ctx)!.transition).toBeNull();
    expect(evaluate(s, 0, ctx)!.transition).toBeNull();
  });

  it('mixes audio from clips and stays silent without music', () => {
    const silent = project();
    expect(evaluate(silent, 10, ctxFor())!.audio).toEqual([]);
    expect(audioMix(silent)).toEqual([]);
    const s = buildProjectFromTemplate('cinematic-reveal', { aspect: '1:1', hasModel: true, modelAssetId: 'm', musicAssetId: 'song' }).snapshot;
    expect(evaluate(s, 30, ctxFor())!.audio).toEqual([{ clipId: 'music-1', trackId: 'track-audio-music', assetId: 'song', gain: 0.8, sourceFrame: 30 }]);
    expect(evaluate(s, 599, ctxFor())!.audio[0]!.gain).toBeLessThan(0.05);
    expect(audioMix(s)).toEqual([expect.objectContaining({ assetId: 'song', startS: 0, durationS: 14, fadeOutS: 1 })]);
  });

  it('gives photo scenes a gentle zoom and no camera', () => {
    const s = buildProjectFromTemplate('cinematic-reveal', { aspect: '4:5', hasModel: false, photos: ['p1', 'p2'] }).snapshot;
    const first = evaluate(s, 0, {})!, last = evaluate(s, s.scenes[0]!.durationFrames - 1, {})!;
    expect(first.camera).toBeNull(); expect(first.media).toEqual({ assetId: 'p1', zoom: 1, fit: 'fill', video: null });
    expect(last.media!.zoom).toBeCloseTo(1.08);
    expect(evaluate(s, s.scenes[1]!.startFrame, {})!.media!.assetId).toBe('p2');
  });

  it('clamps frames outside the project and uses default bounds without model data', () => {
    const s = project();
    expect(evaluate(s, -5, {})!.frame).toBe(0);
    expect(evaluate(s, 10_000, {})!.frame).toBe(s.durationFrames - 1);
    expect(evaluate(s, 0, {})!.camera!.framing).toBe('default-bounds');
    const none = { ...s, scenes: [] as Scene[] };
    expect(evaluate(none, 0, {})).toBeNull();
  });
});
