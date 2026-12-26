// 카메라 시작 · 끝 지점 (Template 편집기 장면 줄 아래): 키프레임 둘로 굳는다 — 하나만 정해도 다른 쪽은 자동, 부드럽게 한 번에 가고, 길이 · 속도 · 되돌리기 · 자동으로 되돌리기가 맞는다
import { describe, expect, it } from 'vitest';
import {
  buildProjectFromTemplate, cameraEndPose, cameraEndsEligible, cameraEndsScene, cameraEndsSet, cameraPoseAt, orbitPose, evaluate, setCameraEnd, setSceneCameraEnd, setSceneDuration, sortedScenes, validateSnapshot,
  type CameraPose, type EvalContext, type ModelInfo, type ProjectSnapshot,
} from '../src/lib/media-scene';
import { ASM_SLUG } from '../src/lib/media-assembly-config';
import { setAsmSpeed } from '../src/lib/media-scene/assembly-speed';
import { ginger } from './media-seq-fixtures';

const build = (m: ModelInfo): ProjectSnapshot =>
  buildProjectFromTemplate(ASM_SLUG, { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: true, title: 'Test', creator: 'Me', partCount: m.instances.length, model: m } as never).snapshot;
const m = ginger(); const bounds = m.bounds; const ctx: EvalContext = { models: { m } };
const valid = (s: ProjectSnapshot) => { const v = validateSnapshot(JSON.parse(JSON.stringify(s))); expect(v.ok ? [] : v.issues).toEqual([]); };
const apply = (s: ProjectSnapshot, id: string, side: 'start' | 'end', pose: CameraPose | null) => { const r = setSceneCameraEnd(s, id, side, pose, bounds); if (!r.ok) throw new Error(r.reason); return r.snapshot; };
const scene = (s: ProjectSnapshot, i: number) => sortedScenes(s.scenes)[i]!;
const POSE: CameraPose = { position: [900, 400, 900], target: [0, 100, 0], fov: 35 };
const POSE2: CameraPose = { position: [-700, 200, 600], target: [0, 100, 0], fov: 50 };
const near = (a: CameraPose, b: CameraPose) => { for (let i = 0; i < 3; i++) { expect(a.position[i]).toBeCloseTo(b.position[i]!, 4); expect(a.target[i]).toBeCloseTo(b.target[i]!, 4); } expect(a.fov).toBeCloseTo(b.fov, 4); };

describe('camera start and end points', () => {
  it('are for model scenes without an assembly track (hook and reveal), not the assembly scene', () => {
    const s = build(m); const sc = sortedScenes(s.scenes);
    expect(cameraEndsEligible(sc[0]!)).toBe(true); expect(cameraEndsEligible(sc[1]!)).toBe(false); expect(cameraEndsEligible(sc[2]!)).toBe(true);
    expect(setCameraEnd(s, sc[1]!.id, 'start', POSE, bounds).ok).toBe(false);
  });

  it('setting both goes from the start to the end in one ease-in-out move that is the same in the preview frames and the export frames', () => {
    let s = build(m); const id = scene(s, 2).id;
    s = apply(apply(s, id, 'start', POSE), id, 'end', POSE2); valid(s);
    const sc = scene(s, 2); const ks = sc.cameraTrack.keyframes;
    expect(ks.map((k) => k.frame)).toEqual([0, sc.durationFrames - 1]); expect(ks.every((k) => k.easing === 'ease-in-out' && !k.tan)).toBe(true);
    expect(cameraEndsSet(sc)).toEqual({ start: true, end: true });
    near(evaluate(s, sc.startFrame, ctx)!.camera!, POSE); near(evaluate(s, sc.startFrame + sc.durationFrames - 1, ctx)!.camera!, POSE2);
    // 한 번에: 거리 · 시야각이 처음부터 끝까지 한쪽으로만 간다 (튀거나 되돌아오지 않는다), 가운데는 이징 때문에 절반
    const fovs = Array.from({ length: sc.durationFrames }, (_, f) => evaluate(s, sc.startFrame + f, ctx)!.camera!.fov);
    for (let i = 1; i < fovs.length; i++) expect(fovs[i]!).toBeGreaterThanOrEqual(fovs[i - 1]! - 1e-9);
    expect(fovs[Math.floor(fovs.length / 2)]!).toBeCloseTo(42.5, 0);
  });

  it('setting one leaves the other at the automatic pose of that moment', () => {
    const s0 = build(m); const id = scene(s0, 0).id; const sc0 = scene(s0, 0);
    const autoEnd = cameraPoseAt(s0, sc0, sc0.durationFrames - 1, bounds);
    const s = apply(s0, id, 'start', POSE); const sc = scene(s, 0);
    expect(cameraEndsSet(sc)).toEqual({ start: true, end: false });
    near(cameraEndPose(sc, 'start')!, POSE); expect(cameraEndPose(sc, 'end')).toBeNull();
    near(cameraPoseAt(s, sc, sc.durationFrames - 1, bounds), autoEnd);
    const e = apply(s0, id, 'end', POSE2); near(cameraPoseAt(e, scene(e, 0), 0, bounds), cameraPoseAt(s0, sc0, 0, bounds));
  });

  it('Auto brings one side back, and both back means the old camera exactly', () => {
    const s0 = build(m); const id = scene(s0, 2).id;
    const both = apply(apply(s0, id, 'start', POSE), id, 'end', POSE2);
    const noStart = apply(both, id, 'start', null); expect(cameraEndsSet(scene(noStart, 2))).toEqual({ start: false, end: true }); near(cameraEndPose(scene(noStart, 2), 'end')!, POSE2);
    const none = apply(noStart, id, 'end', null);
    expect(scene(none, 2).cameraTrack).toEqual(scene(s0, 2).cameraTrack); expect(none.scenes).toEqual(s0.scenes);
  });

  it('survive a scene length change, an assembly speed change and a rebuild of the assembly scene', () => {
    let s = build(m); const hook = scene(s, 0).id; const reveal = scene(s, 2).id;
    s = apply(apply(apply(s, hook, 'start', POSE), hook, 'end', POSE2), reveal, 'end', POSE);
    const r = setSceneDuration(s, reveal, scene(s, 2).durationFrames + 30); if (!r.ok) throw new Error(r.reason);
    expect(scene(r.snapshot, 2).cameraTrack.keyframes.map((k) => k.frame)).toEqual([0, scene(r.snapshot, 2).durationFrames - 1]); expect(cameraEndsSet(scene(r.snapshot, 2))).toEqual({ start: false, end: true });
    const f = setAsmSpeed(s, 1.5, { model: m, hasBuildSteps: true }); if (!f.ok) throw new Error(f.reason);
    for (const i of [0, 2]) {
      const sc = scene(f.snapshot, i); expect(cameraEndsSet(sc)).toEqual(cameraEndsSet(scene(s, i)));
      expect(sc.cameraTrack.keyframes.map((k) => k.frame)).toEqual([0, sc.durationFrames - 1]);
    }
    near(cameraEndPose(scene(f.snapshot, 0), 'start')!, POSE); valid(f.snapshot);
    const back = setAsmSpeed(f.snapshot, 1, { model: m, hasBuildSteps: true }); if (!back.ok) throw new Error(back.reason);
    near(cameraEndPose(scene(back.snapshot, 0), 'end')!, POSE2); near(cameraEndPose(scene(back.snapshot, 2), 'end')!, POSE);
  });

  it('refuse a pose the camera cannot take', () => {
    const s = build(m); const id = scene(s, 0).id;
    expect(setCameraEnd(s, id, 'start', { ...POSE, fov: 5 }, bounds).ok).toBe(false);
    expect(setCameraEnd(s, id, 'start', { ...POSE, position: [Number.NaN, 0, 0] }, bounds).ok).toBe(false);
  });
});

describe('free look on the hook and reveal', () => {
  const still = { az: 0, el: 0, zoom: 0, pan: [0, 0] as [number, number] };
  const dist = (p: CameraPose) => Math.hypot(...p.position.map((v, i) => v - p.target[i]!));
  it('takes over only in an assembly-template project', () => {
    const s = build(m); const [hook, asm, reveal] = sortedScenes(s.scenes);
    expect([hook, asm, reveal].map((x) => cameraEndsScene(s, x!))).toEqual([true, false, true]);
    const other = { scenes: s.scenes.map((x) => ({ ...x, sequence: undefined })) };
    expect(cameraEndsScene(other, hook!)).toBe(false);
  });
  it('no move keeps the pose; turning keeps the distance and the target; zoom scales the distance', () => {
    near(orbitPose(POSE, still, 9 / 16), POSE);
    const turned = orbitPose(POSE, { ...still, az: 90 }, 9 / 16);
    expect(dist(turned)).toBeCloseTo(dist(POSE), 4); expect(turned.target).toEqual(POSE.target); expect(turned.position[0]).toBeCloseTo(900, 4); expect(turned.position[2]).toBeCloseTo(-900, 4);
    expect(dist(orbitPose(POSE, { ...still, zoom: Math.log(0.5) }, 9 / 16))).toBeCloseTo(dist(POSE) / 2, 4);
  });
  it('does not go under the floor or over the top, and a pan moves the camera and the target together', () => {
    expect(orbitPose(POSE, { ...still, el: -500 }, 1).position[1]).toBeCloseTo(100, 4);
    const panned = orbitPose(POSE, { ...still, pan: [0.1, 0] }, 1);
    expect(dist(panned)).toBeCloseTo(dist(POSE), 4);
    expect(panned.target[0]).toBeLessThan(POSE.target[0]); expect(panned.target[2]).toBeGreaterThan(POSE.target[2]); // 모델이 오른쪽으로 = 카메라는 왼쪽으로
  });
});
