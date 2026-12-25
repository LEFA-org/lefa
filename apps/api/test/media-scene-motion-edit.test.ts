// Media Lab v2 카메라 키프레임 (MLE02) · 모델 애니메이션 (MLE03) 편집: 프리셋을 굳혀도 그림이 그대로 · 이웃을 넘지 않는 옮기기 · 안전 프레이밍 · 장면 안 시간 (순수, DB 없음)
import { describe, expect, it } from 'vitest';
import {
  addAnimation, addCameraKeyframe, adjacentKeyframe, aimOf, aimPoint, animationKindPatch, buildProjectFromTemplate, buildStepCount, cameraPoseAt, createAnimationTrack,
  editableCameraKeyframes, evaluate, fitPose, moveAnimation, moveCameraKeyframe, parseStudPosition, poseFraming, positionInStuds, removeAnimation, removeCameraKeyframe,
  resolveTargets, setCameraKeyframe, trimAnimation, updateAnimation, updateScene, validateSnapshot,
  type CameraPose, type CameraTrack, type EvalContext, type ProjectSnapshot,
} from '../src/lib/media-scene';
import { gridModel } from './media-scene-fixture';

const project = () => buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: true, title: 'T', creator: 'C', partCount: 48 }).snapshot;
const model = gridModel();
const ctx: EvalContext = { models: { m: model } };
const put = (s: ProjectSnapshot, sceneId: string, cameraTrack: CameraTrack) => { const r = updateScene(s, sceneId, { cameraTrack }); if (!r.ok) throw new Error(r.reason); return r.snapshot; };
const valid = (s: ProjectSnapshot) => { const v = validateSnapshot(JSON.parse(JSON.stringify(s))); expect(v.ok ? [] : v.issues).toEqual([]); };
const close = (a: CameraPose, b: CameraPose) => { for (let i = 0; i < 3; i++) { expect(a.position[i]).toBeCloseTo(b.position[i]!, 6); expect(a.target[i]).toBeCloseTo(b.target[i]!, 6); } expect(a.fov).toBeCloseTo(b.fov, 6); };

describe('camera keyframe editing', () => {
  it('adding a keyframe at the playhead freezes the preset path without changing any frame of the preview', () => {
    const s = project(); const sc = s.scenes[1]!;
    expect(sc.cameraTrack.keyframes).toEqual([]);
    const r = addCameraKeyframe(s, sc.id, 77, model.bounds); if (!r.ok) throw new Error(r.reason);
    const t = put(s, sc.id, r.value);
    expect(r.value.keyframes.some((k) => k.frame === 77)).toBe(true);
    expect(r.value.keyframes.length).toBe(editableCameraKeyframes(s, sc, model.bounds).length + 1);
    for (let f = sc.startFrame; f < sc.startFrame + sc.durationFrames; f += 7) close(evaluate(t, f, ctx)!.camera!, evaluate(s, f, ctx)!.camera!);
    valid(t);
    // 같은 자리에 또 더하면 그대로
    const again = addCameraKeyframe(t, sc.id, 77, model.bounds); if (!again.ok) throw new Error(again.reason);
    expect(again.value.keyframes).toEqual(t.scenes[1]!.cameraTrack.keyframes);
  });

  it('stored keyframes drive the preview: changing one pose changes the frames around it and nowhere past its neighbours', () => {
    let s = project(); const sc = s.scenes[1]!;
    for (const f of [0, 100, 209]) { const r = addCameraKeyframe(s, sc.id, f, model.bounds); if (!r.ok) throw new Error(r.reason); s = put(s, sc.id, { ...r.value, keyframes: r.value.keyframes.filter((k) => [0, 100, 209].includes(k.frame)) }); }
    expect(s.scenes[1]!.cameraTrack.keyframes.map((k) => k.frame)).toEqual([0, 100, 209]);
    const before = evaluate(s, sc.startFrame + 100, ctx)!.camera!;
    const r = setCameraKeyframe(s, sc.id, 100, { pose: { fov: 70 } }, model.bounds); if (!r.ok) throw new Error(r.reason);
    const t = put(s, sc.id, r.value);
    expect(evaluate(t, sc.startFrame + 100, ctx)!.camera!.fov).toBe(70);
    expect(evaluate(t, sc.startFrame + 50, ctx)!.camera!.fov).not.toBeCloseTo(before.fov, 3);
    close(evaluate(t, sc.startFrame, ctx)!.camera!, evaluate(s, sc.startFrame, ctx)!.camera!);
    valid(t);
  });

  it('editing away from a keyframe adds one at the playhead; easing applies to the segment after it', () => {
    const s = project(); const sc = s.scenes[1]!;
    const r = setCameraKeyframe(s, sc.id, 33, { easing: 'ease-in' }, model.bounds); if (!r.ok) throw new Error(r.reason);
    const k = r.value.keyframes.find((x) => x.frame === 33)!;
    expect(k.easing).toBe('ease-in');
    close(k.value as CameraPose, cameraPoseAt(s, sc, 33, model.bounds));
    expect(setCameraKeyframe(s, sc.id, 33, { pose: { fov: 3 } }, model.bounds)).toEqual({ ok: false, reason: 'out-of-range' });
  });

  it('moving a keyframe stays between its neighbours and inside the scene', () => {
    let s = project(); const sc = s.scenes[1]!;
    const keys = editableCameraKeyframes(s, sc, model.bounds);
    s = put(s, sc.id, { ...sc.cameraTrack, keyframes: keys });
    const n = keys.length; expect(n).toBeGreaterThanOrEqual(2);
    const mid = moveCameraKeyframe(s, sc.id, 1, -50, model.bounds); if (!mid.ok) throw new Error(mid.reason);
    expect(mid.frame).toBe(keys[0]!.frame + 1);
    const last = moveCameraKeyframe(s, sc.id, n - 1, 10_000, model.bounds); if (!last.ok) throw new Error(last.reason);
    expect(last.frame).toBe(sc.durationFrames - 1);
    const first = moveCameraKeyframe(s, sc.id, 0, -10, model.bounds); if (!first.ok) throw new Error(first.reason);
    expect(first.frame).toBe(0);
    valid(put(s, sc.id, mid.value)); valid(put(s, sc.id, last.value));
    expect(moveCameraKeyframe(s, sc.id, 99, 3, model.bounds)).toEqual({ ok: false, reason: 'not-found' });
  });

  it('deletes keyframes but never the last one', () => {
    let s = project(); const sc = s.scenes[1]!;
    s = put(s, sc.id, { ...sc.cameraTrack, keyframes: editableCameraKeyframes(s, sc, model.bounds).slice(0, 2) });
    const r = removeCameraKeyframe(s, sc.id, 0, model.bounds); if (!r.ok) throw new Error(r.reason);
    expect(r.value.keyframes.length).toBe(1);
    expect(removeCameraKeyframe(put(s, sc.id, r.value), sc.id, 0, model.bounds)).toEqual({ ok: false, reason: 'too-short' });
  });

  it('fit keeps the viewing direction and frames the whole model for every aspect', () => {
    const tight: CameraPose = { position: [10, 40, 30], target: [0, 10, 0], fov: 35 };
    for (const aspect of ['9:16', '16:9', '1:1', '4:5'] as const) {
      expect(poseFraming(tight, model.bounds, aspect).inView).toBe(false);
      const f = fitPose(tight, model.bounds, aspect);
      expect(poseFraming(f, model.bounds, aspect).inView).toBe(true);
      expect(f.target).toEqual(aimPoint(model.bounds, 'centre'));
      const d0 = [tight.position[0] - tight.target[0], tight.position[1] - tight.target[1], tight.position[2] - tight.target[2]];
      const d1 = [f.position[0] - f.target[0], f.position[1] - f.target[1], f.position[2] - f.target[2]];
      const l0 = Math.hypot(...d0), l1 = Math.hypot(...d1);
      for (let i = 0; i < 3; i++) expect(d1[i]! / l1).toBeCloseTo(d0[i]! / l0, 9);
      expect(f.fov).toBe(35);
    }
  });

  it('target aims and stud positions round-trip', () => {
    for (const a of ['centre', 'top', 'base'] as const) expect(aimOf(aimPoint(model.bounds, a), model.bounds)).toBe(a);
    expect(aimOf([999, 0, 0], model.bounds)).toBe('custom');
    const pose: CameraPose = { position: [0 + 8 * 2.4, 14.4 + 8 * 1.1, 8 * 3], target: [0, 14.4, 0], fov: 35 };
    expect(positionInStuds(pose, model.bounds)).toEqual([2.4, 1.1, 3]);
    const p = parseStudPosition('2.4, 1.1, 3.0', model.bounds)!;
    for (let i = 0; i < 3; i++) expect(p[i]).toBeCloseTo(pose.position[i]!, 9);
    expect(parseStudPosition('2.4, x', model.bounds)).toBeNull();
    expect(parseStudPosition('1 2 3', null)).not.toBeNull();
  });

  it('finds the previous and next keyframe', () => {
    const ks = [{ frame: 0 }, { frame: 105 }, { frame: 209 }];
    expect(adjacentKeyframe(ks, 105, -1)).toBe(0);
    expect(adjacentKeyframe(ks, 105, 1)).toBe(209);
    expect(adjacentKeyframe(ks, 0, -1)).toBeNull();
    expect(adjacentKeyframe(ks, 209, 1)).toBeNull();
  });
});

describe('model animation editing', () => {
  it('adds an animation at the playhead, pulled back so it ends inside the scene', () => {
    const s = project(); const sc = s.scenes[0]!; // 2 s · 60 frames (쇼케이스 Opening)
    const r = addAnimation(s, sc.id, 'explode', 140); if (!r.ok) throw new Error(r.reason);
    const a = r.value.find((x) => x.id === r.id)!;
    expect(a.kind).toBe('explode'); expect(a.direction).toBe('outward');
    expect(a.startFrame + a.durationFrames).toBe(sc.durationFrames);
    expect(a.durationFrames).toBe(sc.durationFrames); // 장면이 기본 길이(90)보다 짧아 장면 끝까지
    const t = updateScene(s, sc.id, { animationTracks: r.value }); if (!t.ok) throw new Error(t.reason);
    valid(t.snapshot);
    // 다음 id는 겹치지 않는다
    const r2 = addAnimation(t.snapshot, sc.id, 'assemble', 0); if (!r2.ok) throw new Error(r2.reason);
    expect(r2.id).not.toBe(r.id);
  });

  it('keeps timing inside the scene: move clamps, trim keeps one frame, update rejects past the end', () => {
    const s = project(); const sc = s.scenes[1]!; const a = sc.animationTracks[0]!;
    const m = moveAnimation(s, sc.id, a.id, 10_000); if (!m.ok) throw new Error(m.reason);
    expect(m.value[0]!.startFrame + m.value[0]!.durationFrames).toBe(sc.durationFrames);
    const ts = trimAnimation(s, sc.id, a.id, 'start', 10_000); if (!ts.ok) throw new Error(ts.reason);
    expect(ts.value[0]!.durationFrames).toBe(1);
    expect(ts.value[0]!.startFrame + 1).toBe(a.startFrame + a.durationFrames);
    const te = trimAnimation(s, sc.id, a.id, 'end', 10_000); if (!te.ok) throw new Error(te.reason);
    expect(te.value[0]!.startFrame + te.value[0]!.durationFrames).toBe(sc.durationFrames);
    expect(updateAnimation(s, sc.id, a.id, { durationFrames: sc.durationFrames + 1 })).toEqual({ ok: false, reason: 'out-of-range' });
    expect(updateAnimation(s, sc.id, a.id, { startFrame: -1 })).toEqual({ ok: false, reason: 'out-of-range' });
    const locked = updateScene(s, sc.id, { animationTracks: [{ ...a, locked: true }] }); if (!locked.ok) throw new Error(locked.reason);
    expect(updateAnimation(locked.snapshot, sc.id, a.id, { seed: 3 })).toEqual({ ok: false, reason: 'locked' });
    expect(removeAnimation(locked.snapshot, sc.id, a.id)).toEqual({ ok: false, reason: 'locked' });
    const gone = removeAnimation(s, sc.id, a.id); if (!gone.ok) throw new Error(gone.reason);
    expect(gone.value).toEqual([]);
  });

  it('switching the type renames default names, picks the default direction and a highlight target', () => {
    const a = createAnimationTrack({ id: 'a', kind: 'assemble', durationFrames: 30 });
    expect(animationKindPatch(a, 'explode')).toEqual({ kind: 'explode', name: 'Explode', direction: 'outward' });
    expect(animationKindPatch({ ...a, name: 'My build' }, 'highlight', ['submodel:1'])).toEqual({ kind: 'highlight', targetIds: ['submodel:1'] });
    expect(animationKindPatch({ ...a, kind: 'explode', name: 'Explode', direction: 'outward' }, 'assemble')).toEqual({ kind: 'assemble', name: 'Build up', direction: 'above' });
  });

  it('build-step targets pick the parts of that step, and the edited assembly shows in evaluate', () => {
    expect(resolveTargets(model, ['step:2']).map((i) => i.step)).toEqual(Array(16).fill(2));
    expect(buildStepCount(model.instances)).toBe(3);
    const s = project(); const sc = s.scenes[1]!;
    const mid = sc.startFrame + 60;
    const base = evaluate(s, mid, ctx)!.model!;
    const r = updateAnimation(s, sc.id, sc.animationTracks[0]!.id, { targetIds: ['step:3'], direction: 'left' }); if (!r.ok) throw new Error(r.reason);
    const t = updateScene(s, sc.id, { animationTracks: r.value }); if (!t.ok) throw new Error(t.reason);
    const moved = evaluate(t.snapshot, mid, ctx)!.model!;
    expect(Object.keys(moved.instances).every((id) => id.startsWith('2'))).toBe(true); // step 3 = y 층 2
    expect(moved.instances).not.toEqual(base.instances);
    // 끝 프레임에서는 모두 원래 자리
    const a = r.value[0]!;
    expect(evaluate(t.snapshot, sc.startFrame + a.startFrame + a.durationFrames - 1, ctx)!.model!.instances).toEqual({});
  });
});
