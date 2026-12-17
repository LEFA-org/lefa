// Media Lab v2 조명 (ML-018) · 뷰포트 도구 (ML-007 · R-02) · 부품 하나 강조 (ML-016): 빛 목록 · 손으로 옮긴 카메라 · Fit · 머리표 · 해상도 낮추기,
// 그리고 편집기 미리보기와 내보내기가 같은 프레임에 뷰어로 같은 것을 넘기는지 (순수, DB 없음)
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LIGHTING, LIGHTING_PRESETS, VIEWPORT_CONFIG, boxInView, editableCameraKeyframes, buildProjectFromTemplate, cameraPoseAt, createAnimationTrack, evaluate, fitCameraAtPlayhead, highlightPart,
  heroAzimuth, lightDirection, lightRig, modelInfoOf, previewBadge, previewTooSlow, sceneFrameView, updateScene, validateSnapshot, viewportCameraEdit, wrapAzimuth,
  type CameraPose, type EvalContext, type ModelInfo, type ProjectSnapshot, type Vec3,
} from '../src/lib/media-scene';
import { mediaW1a as ko } from '../../web/src/i18n/ko/media-w1a';
import { mediaW1a as ja } from '../../web/src/i18n/ja/media-w1a';
import { CATALOGS } from '../../web/src/i18n';
import { gridModel } from './media-scene-fixture';

const project = () => buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: true, title: 'T', creator: 'C', partCount: 48 }).snapshot;
const model = gridModel();
const ctx: EvalContext = { models: { m: model } };
const valid = (s: ProjectSnapshot) => { const v = validateSnapshot(JSON.parse(JSON.stringify(s))); expect(v.ok ? [] : v.issues).toEqual([]); };
const len = (v: Vec3) => Math.hypot(...v);
const close = (a: number[], b: number[], d = 6) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i]!, d));
const setScene = (s: ProjectSnapshot, i: number, patch: Parameters<typeof updateScene>[2]) => { const r = updateScene(s, s.scenes[i]!.id, patch); if (!r.ok) throw new Error(r.reason); return r.snapshot; };
const front: CameraPose = { position: [0, 0, 100], target: [0, 0, 0], fov: 35 };

describe('lighting', () => {
  it('every preset gives unit directions, and brightness scales every light', () => {
    for (const preset of LIGHTING_PRESETS) {
      const a = lightRig({ preset, intensity: 1, azimuthDeg: 35 }, front);
      const b = lightRig({ preset, intensity: 2, azimuthDeg: 35 }, front);
      expect(a.lights.length).toBeGreaterThan(0);
      for (const l of a.lights) expect(len(l.direction)).toBeCloseTo(1, 5);
      expect(b.lights.map((l) => l.intensity)).toEqual(a.lights.map((l) => l.intensity * 2));
      expect(b.hemisphere.intensity).toBeCloseTo(a.hemisphere.intensity * 2);
      expect(b.environment).toBeCloseTo(a.environment * 2);
    }
  });

  it('presets really differ (not one look under five names)', () => {
    const looks = LIGHTING_PRESETS.map((preset) => JSON.stringify(lightRig({ preset, intensity: 1, azimuthDeg: 0 }, front)));
    expect(new Set(looks).size).toBe(LIGHTING_PRESETS.length);
  });

  it('0° lights from the camera, + turns to the camera’s right, and the lights turn with the camera', () => {
    close(lightDirection(front, 0, 0), [0, 0, 1]);
    close(lightDirection(front, 90, 0), [1, 0, 0]);
    close(lightDirection(front, 0, 90), [0, 1, 0]);
    // 카메라가 +x 쪽에서 보면 0°는 +x
    const side: CameraPose = { position: [100, 20, 0], target: [0, 0, 0], fov: 35 };
    close(lightDirection(side, 0, 0), [1, 0, 0]);
    close(lightDirection(side, 90, 0), [0, 0, -1]);
    // 바로 위에서 내려다봐도 방향이 정해진다
    const top: CameraPose = { position: [0, 100, 0], target: [0, 0, 0], fov: 35 };
    expect(len(lightDirection(top, 35, 30))).toBeCloseTo(1, 5);
  });

  it('clamps odd values instead of drawing nothing', () => {
    const r = lightRig({ preset: 'soft', intensity: Number.NaN, azimuthDeg: Number.POSITIVE_INFINITY }, null);
    expect(r.lights.every((l) => Number.isFinite(l.intensity) && l.direction.every(Number.isFinite))).toBe(true);
    expect(wrapAzimuth(190)).toBe(-170); expect(wrapAzimuth(-180)).toBe(180); expect(wrapAzimuth(540)).toBe(180);
  });

  it('evaluate() puts the scene’s lights on every 3D frame (from that frame’s camera) and none on photo scenes', () => {
    const s = project();
    for (const f of [0, 75, 200, 400, 599]) {
      const fs = evaluate(s, f, ctx)!;
      const sc = s.scenes.find((x) => x.id === fs.sceneId)!;
      if (fs.kind !== 'model') { expect(fs.lights).toBeNull(); continue; }
      expect(fs.lights).toEqual(lightRig(sc.environment.lighting, fs.camera, { heroDeg: heroAzimuth(s), background: sc.environment.background }));
    }
    // 장면 조명을 바꾸면 그 장면의 빛만 바뀐다
    const t = setScene(s, 1, { environment: { ...s.scenes[1]!.environment, lighting: { preset: 'dramatic', intensity: 1.4, azimuthDeg: -60 } } });
    valid(t);
    const at = s.scenes[1]!.startFrame + 10;
    expect(evaluate(t, at, ctx)!.lights).not.toEqual(evaluate(s, at, ctx)!.lights);
    expect(evaluate(t, at, ctx)!.lights).toEqual(lightRig({ preset: 'dramatic', intensity: 1.4, azimuthDeg: -60 }, evaluate(t, at, ctx)!.camera, { heroDeg: heroAzimuth(t), background: t.scenes[1]!.environment.background }));
    expect(evaluate(t, 0, ctx)!.lights).toEqual(evaluate(s, 0, ctx)!.lights);
  });

  it('the schema takes the new flat preset, still reads the old ones and refuses unknown ones', () => {
    const s = project();
    valid(setScene(s, 0, { environment: { ...s.scenes[0]!.environment, lighting: { ...DEFAULT_LIGHTING, preset: 'flat' } } }));
    valid(setScene(s, 0, { environment: { ...s.scenes[0]!.environment, lighting: { ...DEFAULT_LIGHTING, preset: 'top' } } }));
    const bad = JSON.parse(JSON.stringify(s)); bad.scenes[0].environment.lighting.preset = 'disco';
    expect(validateSnapshot(bad).ok).toBe(false);
    expect(s.scenes.every((sc) => JSON.stringify(sc.environment.lighting) === JSON.stringify(DEFAULT_LIGHTING))).toBe(true);
  });
});

describe('preview and export agree', () => {
  // 미리보기: parts.json을 fetch해 JSON으로 받은 부품 (색 · 부품 번호가 더 있다). 내보내기: loadModel이 돌려준 부품 객체
  const partsJson = model.instances.map((i, k) => ({ ...i, color: 4, part: k % 3 }));
  const preview = (s: ProjectSnapshot, f: number) => evaluate(s, f, { models: { m: modelInfoOf(model.bounds, JSON.parse(JSON.stringify(partsJson))) } });
  const exporting = (s: ProjectSnapshot, f: number) => evaluate(s, f, { models: { m: modelInfoOf(model.bounds, partsJson) } });
  const withHighlight = (s: ProjectSnapshot) =>
    setScene(s, 0, { animationTracks: [createAnimationTrack({ id: 'hl', kind: 'highlight', startFrame: 10, durationFrames: 60, targetIds: ['112'], dimOthers: 0.6 })] });

  it('hands the viewer the same camera, lights, parts and highlight on every frame, transitions included', () => {
    const s = withHighlight(setScene(project(), 2, { environment: { ...project().scenes[2]!.environment, lighting: { preset: 'soft', intensity: 0.8, azimuthDeg: 120 } } }));
    let compared = 0;
    for (let f = 0; f < s.durationFrames; f += 3) {
      const a = preview(s, f)!, b = exporting(s, f)!;
      expect(sceneFrameView(a)).toEqual(sceneFrameView(b));
      if (a.transition?.from) expect(sceneFrameView(a.transition.from)).toEqual(sceneFrameView(b.transition!.from!));
      if (sceneFrameView(a)) compared++;
    }
    expect(compared).toBeGreaterThan(50);
  });

  it('the viewer frame carries near/far, the lights and a single-part highlight', () => {
    const s = withHighlight(project());
    const v = sceneFrameView(exporting(s, 40)!)!;
    expect(v.camera.near).toBeGreaterThan(0); expect(v.camera.far).toBeGreaterThan(v.camera.near);
    expect(v.lights!.lights.length).toBeGreaterThan(0);
    expect(v.highlight!.ids).toEqual(['112']);
    expect(v.highlight!.amount).toBeGreaterThan(0);
  });

  it('modelInfoOf keeps only what the scene needs, in the same order', () => {
    const m: ModelInfo = modelInfoOf(model.bounds, partsJson);
    expect(m.instances.map((i) => i.id)).toEqual(model.instances.map((i) => i.id));
    expect(Object.keys(m.instances[0]!).sort()).toEqual(['color', 'id', 'part', 'step', 'submodel', 'transform']);
    expect(modelInfoOf(model.bounds, [{ id: 'x' }]).instances[0]).toEqual({ id: 'x', step: null, submodel: null, transform: null, color: null, part: null });
  });
});

describe('viewport tools', () => {
  it('a hand-moved camera becomes the keyframe at the playhead, in one edit, and the frame shows it', () => {
    const s = project(); const sc = s.scenes[1]!; const local = 40;
    const pose: CameraPose = { position: [150, 80, 140], target: [0, 10, 0], fov: 35 };
    const r = viewportCameraEdit(s, sc.id, local, pose, model.bounds); if (!r.ok) throw new Error(r.reason);
    const t = setScene(s, 1, { cameraTrack: r.value });
    valid(t);
    const cam = evaluate(t, sc.startFrame + local, ctx)!.camera!;
    close(cam.position, pose.position, 3); close(cam.target, pose.target, 3);
    expect(r.value.keyframes.filter((k) => k.frame === local)).toHaveLength(1);
    // 다른 장면은 그대로
    expect(t.scenes[0]).toEqual(s.scenes[0]);
    expect(viewportCameraEdit(s, sc.id, local, { ...pose, position: [Number.NaN, 0, 0] }, model.bounds).ok).toBe(false);
  });

  it('Fit frames the whole model at the playhead and keeps the view direction', () => {
    const s = project(); const sc = s.scenes[0]!; const local = 30;
    const far: CameraPose = { position: [30, 15, 30], target: [0, 0, 0], fov: 35 };
    const moved = viewportCameraEdit(s, sc.id, local, far, model.bounds); if (!moved.ok) throw new Error(moved.reason);
    const t = setScene(s, 0, { cameraTrack: moved.value });
    expect(boxInView(cameraPoseAt(t, t.scenes[0]!, local, model.bounds), model.bounds, '9:16').inView).toBe(false);
    const r = fitCameraAtPlayhead(t, sc.id, local, model.bounds); if (!r.ok) throw new Error(r.reason);
    const u = setScene(t, 0, { cameraTrack: r.value });
    valid(u);
    const pose = cameraPoseAt(u, u.scenes[0]!, local, model.bounds);
    expect(boxInView(pose, model.bounds, '9:16').inView).toBe(true);
    const dir = (p: CameraPose) => { const d = p.position.map((x, i) => x - p.target[i]!); const l = Math.hypot(...d); return d.map((x) => x / l); };
    close(dir(pose), dir(far), 6);
    expect(fitCameraAtPlayhead(t, 'nope', 0, model.bounds).ok).toBe(false);
  });

  it('picking a part adds a highlight at the playhead, or retargets the highlight you have chosen', () => {
    // 30초 — 첫 장면(4.5초)에 새 강조(기본 길이)가 재생 헤드 20프레임부터 들어간다
    const s = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: true, title: 'T', creator: 'C', partCount: 48, durationS: 30 }).snapshot; const sc = s.scenes[0]!;
    const r = highlightPart(s, sc.id, 20, '201', null); if (!r.ok) throw new Error(r.reason);
    expect(r.added).toBe(true);
    const t = setScene(s, 0, { animationTracks: r.value });
    valid(t);
    const a = t.scenes[0]!.animationTracks.find((x) => x.id === r.id)!;
    expect(a.kind).toBe('highlight'); expect(a.targetIds).toEqual(['201']); expect(a.startFrame).toBe(20);
    const mid = evaluate(t, sc.startFrame + a.startFrame + Math.floor(a.durationFrames / 2), ctx)!;
    expect(mid.model!.highlight).toMatchObject({ ids: ['201'], amount: 1 });
    // 고른 강조가 있으면 새로 만들지 않고 대상만 바꾼다
    const again = highlightPart(t, sc.id, 50, '000', a.id); if (!again.ok) throw new Error(again.reason);
    expect(again.added).toBe(false);
    expect(again.value).toHaveLength(t.scenes[0]!.animationTracks.length);
    expect(again.value.find((x) => x.id === a.id)!.targetIds).toEqual(['000']);
    // 사진 장면에는 강조를 만들지 않는다
    const photo = s.scenes.find((x) => x.kind === 'media');
    if (photo) expect(highlightPart(s, photo.id, 0, '000', null).ok).toBe(false);
  });

  it('the preview badge names the keyframe under the playhead, or how much of the model is placed', () => {
    // 새 템플릿은 하드 컷 — 전환 중의 머리표를 보려고 디졸브를 넣는다
    const base = project();
    const s = { ...base, scenes: base.scenes.map((x, i) => (i === 1 ? { ...x, transition: { type: 'cross-dissolve' as const, durationFrames: 15 } } : x)) }; const sc = s.scenes[1]!;
    // 장면 첫 프레임은 전환 중이라 머리표가 없다 — 마지막 키프레임(장면 끝)에서
    expect(evaluate(s, sc.startFrame, ctx)!.transition).not.toBeNull();
    expect(previewBadge(s, evaluate(s, sc.startFrame, ctx)!, model.bounds)).toBeNull();
    const keys = editableCameraKeyframes(s, sc, model.bounds); const last = keys[keys.length - 1]!;
    expect(previewBadge(s, evaluate(s, sc.startFrame + last.frame, ctx)!, model.bounds)).toEqual({ kind: 'keyframe', index: keys.length, count: keys.length, frame: sc.startFrame + last.frame });
    const a = sc.animationTracks.find((x) => x.kind === 'assemble')!;
    let local = a.startFrame + Math.floor(a.durationFrames * 0.6);
    while (keys.some((k) => k.frame === local)) local++; // 키프레임 위면 키프레임이 먼저
    const fs = evaluate(s, sc.startFrame + local, ctx)!;
    const b = previewBadge(s, fs, model.bounds);
    expect(b).toEqual({ kind: 'assemble', placed: Math.floor(fs.model!.assembled! * 100) });
    expect(b && b.kind === 'assemble' && b.placed > 0 && b.placed < 100).toBe(true);
  });

  it('lowers the preview to half resolution only when playback is really slow', () => {
    const n = VIEWPORT_CONFIG.samples;
    expect(previewTooSlow(Array(n - 1).fill(200))).toBe(false);
    expect(previewTooSlow(Array(n).fill(17))).toBe(false);
    expect(previewTooSlow(Array(n).fill(70))).toBe(true);
    // 가끔 한 번 느린 것은 괜찮다
    expect(previewTooSlow([...Array(n - 3).fill(17), 300, 300, 300])).toBe(false);
  });
});

describe('W1A strings', () => {
  it('Korean and Japanese have the same keys, each with a real translation', () => {
    expect(Object.keys(ja).sort()).toEqual(Object.keys(ko).sort());
    for (const [k, v] of [...Object.entries(ko), ...Object.entries(ja)]) { expect(v.trim(), k).not.toBe(''); expect(v, k).not.toBe(k); }
  });

  it('every string the viewport, lighting and model panel show is in the catalogs, and keeps its placeholders', () => {
    const used = Object.keys(ko).concat(['That doesn’t fit there.', 'Explode']);
    for (const lang of ['ko', 'ja'] as const) for (const k of used) {
      const v = CATALOGS[lang][k]; expect(v, `${lang}: ${k}`).toBeTruthy();
      expect((v!.match(/\{\w+\}/g) ?? []).sort(), `${lang}: ${k}`).toEqual((k.split('|')[0]!.match(/\{\w+\}/g) ?? []).sort());
    }
  });
});
