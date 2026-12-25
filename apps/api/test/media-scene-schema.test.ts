// Media Lab v2 스냅샷 검증 · fps 바꾸기 · 편집 동작 (순수, DB 없음)
import { describe, expect, it } from 'vitest';
import { SCENE_LIMITS } from '../src/lib/media-scene/schema';
import {
  addClip, addScene, buildProjectFromTemplate, checkSnapshot, createClip, duplicateScene, emptySnapshot, framesToSeconds, materializeCamera, moveScene, remapFps,
  removeScene, secondsToFrames, setSceneDuration, splitClip, timelineTracks, trimClip, upsertKeyframe, validateSnapshot, moveClip, updateClip,
  type Keyframe, type ProjectSnapshot,
} from '../src/lib/media-scene';

const base = () => buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, hasBuildSteps: true, title: 'Steampunk Elephant', creator: 'FOXduFutur', musicAssetId: 'song' }).snapshot;
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const codes = (x: unknown) => { const r = validateSnapshot(x); return r.ok ? [] : r.issues.filter((i) => i.severity === 'error').map((i) => i.code); };
const kf = (frame: number, x = frame): Keyframe => ({ targetId: 'camera', property: 'pose', frame, value: { position: [x, 50, 400], target: [0, 50, 0], fov: 35 }, easing: 'linear' });

describe('media-scene schema', () => {
  it('accepts a template project and rejects non-objects', () => {
    const r = validateSnapshot(base());
    expect(r.ok).toBe(true);
    expect(codes(null)).toEqual(['type']);
    expect(codes({ ...base(), fps: 29 })).toContain('bad-fps');
    expect(codes({ ...base(), scenes: 'x' })).toContain('type');
  });

  it('rejects duplicate and out-of-order keyframes, and keyframes past the scene', () => {
    const s = base();
    const dup = clone(s); dup.scenes[0]!.cameraTrack.keyframes = [kf(0), kf(10), kf(10, 5)];
    expect(codes(dup)).toContain('duplicate-keyframe');
    const order = clone(s); order.scenes[0]!.cameraTrack.keyframes = [kf(0), kf(20), kf(10)];
    expect(codes(order)).toContain('keyframe-order');
    const range = clone(s); range.scenes[0]!.cameraTrack.keyframes = [kf(0), kf(s.scenes[0]!.durationFrames)];
    expect(codes(range)).toContain('keyframe-range');
    // 다른 속성 · 대상이면 같은 프레임이어도 된다
    const ok = clone(s); ok.scenes[1]!.animationTracks = [{ ...ok.scenes[1]!.animationTracks[0]!, kind: 'keyframes', keyframes: [
      { targetId: 'a', property: 'offset', frame: 0, value: [0, 0, 0], easing: 'linear' },
      { targetId: 'a', property: 'visible', frame: 0, value: true, easing: 'linear' },
      { targetId: 'b', property: 'offset', frame: 0, value: [0, 0, 0], easing: 'linear' },
    ] }];
    expect(codes(ok)).toEqual([]);
  });

  it('upsertKeyframe replaces the same frame and keeps frame order', () => {
    const list = upsertKeyframe(upsertKeyframe(upsertKeyframe([], kf(20)), kf(0)), kf(20, 99));
    expect(list.map((k) => k.frame)).toEqual([0, 20]);
    expect((list[1]!.value as { position: number[] }).position[0]).toBe(99);
  });

  it('rejects overlapping clips on one track, allows touching ones', () => {
    const s = base();
    const t = s.tracks[0]!;
    const touching = clone(s); touching.tracks[0]!.clips = [createClip({ id: 'x1', type: 'text', startFrame: 0, durationFrames: 30, text: { binding: 'title', content: '' } }), createClip({ id: 'x2', type: 'text', startFrame: 30, durationFrames: 30, text: { binding: 'title', content: '' } })];
    expect(codes(touching)).toEqual([]);
    const over = clone(touching); over.tracks[0]!.clips[1]!.startFrame = 29;
    expect(codes(over)).toContain('overlapping-clips');
    expect(t.type).toBe('text');
  });

  it('checks scene layout, lengths, transitions and assets', () => {
    const s = base();
    const gap = clone(s); gap.scenes[1]!.startFrame += 1; expect(codes(gap)).toContain('scene-gap');
    const short = clone(s); short.scenes[0]!.durationFrames = 10; expect(codes(short)).toEqual(expect.arrayContaining(['scene-too-short']));
    const long = clone(s); long.scenes[2]!.durationFrames += secondsToFrames(SCENE_LIMITS.maxTotalSeconds, 30); long.durationFrames = long.scenes.reduce((n, x) => n + x.durationFrames, 0);
    expect(codes(long)).toContain('total-too-long');
    const tr = clone(s); tr.scenes[1]!.transition = { type: 'fade', durationFrames: secondsToFrames(3, 30) }; expect(codes(tr)).toContain('transition-too-long');
    const asset = clone(s); asset.scenes[0]!.assetRefs = ['nope']; expect(codes(asset)).toContain('unknown-asset');
    const past = clone(s); past.tracks[0]!.clips[0]!.durationFrames = s.durationFrames + 5; past.tracks[0]!.clips[0]!.outFrame = s.durationFrames + 5;
    expect(codes(past)).toContain('clip-range');
  });

  it('warns (not fails) when text leaves the safe zone', () => {
    const s = clone(base()); s.tracks[0]!.clips[0]!.box = { x: 0.05, y: 0.9, w: 0.5, h: 0.08 };
    const r = validateSnapshot(s);
    expect(r.ok).toBe(true);
    expect(checkSnapshot(s).filter((i) => i.code === 'safe-zone')).toHaveLength(1);
  });

  it('remaps fps keeping seconds and contiguous scenes', () => {
    const s = base();
    const { snapshot: up, conflicts } = remapFps(s, 60);
    expect(conflicts).toEqual([]);
    expect(up.fps).toBe(60);
    expect(up.durationFrames).toBe(s.durationFrames * 2);
    expect(validateSnapshot(up).ok).toBe(true);
    for (const fps of [24, 25] as const) {
      const { snapshot: d } = remapFps(s, fps);
      expect(validateSnapshot(d).ok).toBe(true);
      d.scenes.forEach((sc, i) => expect(Math.abs(framesToSeconds(sc.durationFrames, fps) - framesToSeconds(s.scenes[i]!.durationFrames, 30))).toBeLessThanOrEqual(1 / fps));
      d.tracks.flatMap((t) => t.clips).forEach((c) => expect(c.outFrame - c.inFrame).toBe(c.durationFrames));
    }
    // 30 → 60 → 30은 그대로
    expect(remapFps(up, 30).snapshot).toEqual(s);
  });

  it('reports keyframes that collide after an fps change and keeps the later one', () => {
    const s = clone(base());
    s.scenes[0]!.cameraTrack.keyframes = [kf(0), kf(2, 2), kf(3, 3), kf(60)];
    const { snapshot, conflicts } = remapFps(s, 24);
    expect(conflicts).toEqual([expect.objectContaining({ kind: 'keyframe-collision', frame: 2, dropped: 2 })]);
    const ks = snapshot.scenes[0]!.cameraTrack.keyframes;
    expect(ks.map((k) => k.frame)).toEqual([0, 2, 47]); // 장면은 60프레임 — 24fps로 바꾸면 마지막 프레임은 47
    expect((ks[1]!.value as { position: number[] }).position[0]).toBe(3);
    expect(validateSnapshot(snapshot).ok).toBe(true);
  });

  it('derives timeline rows: scenes, camera, model, then stored tracks', () => {
    const rows = timelineTracks(base());
    expect(rows.map((r) => r.type).slice(0, 3)).toEqual(['scene', 'camera', 'model-animation']);
    expect(rows[0]!.clips.map((c) => c.durationFrames)).toEqual([60, 210, 150]); // 쇼케이스 2 / 7 / 5초 (SHOWCASE_PACE_CONFIG)
    expect(rows[2]!.clips).toHaveLength(1);
    expect(rows[2]!.clips[0]!.startFrame).toBe(60);
  });
});

describe('media-scene ops', () => {
  const ok = (r: { ok: boolean; snapshot?: ProjectSnapshot }) => { expect(r.ok).toBe(true); const s = r.snapshot!; expect(validateSnapshot(s).ok).toBe(true); return s; };

  it('adds, duplicates, moves and removes scenes, keeping the project valid', () => {
    let s = base();
    s = ok(addScene(s, { after: 'scene-1', durationFrames: 60 }));
    expect(s.scenes.map((x) => x.id)).toContain('scene-4');
    expect(s.scenes.find((x) => x.id === 'scene-4')!.startFrame).toBe(60);
    s = ok(duplicateScene(s, 'scene-2'));
    s = ok(moveScene(s, 'scene-3', 0));
    expect(s.scenes.find((x) => x.id === 'scene-3')!.startFrame).toBe(0);
    s = ok(removeScene(s, 'scene-4'));
    expect(s.durationFrames).toBe(s.scenes.reduce((n, x) => n + x.durationFrames, 0));
  });

  it('turns the last scene into an empty one instead of leaving no scenes', () => {
    let s = emptySnapshot({ aspect: '1:1', seconds: 4 });
    s = ok(addScene(s));
    s = ok(removeScene(s, 'scene-1'));
    s = ok(removeScene(s, 'scene-2'));
    expect(s.scenes).toHaveLength(1);
    expect(s.scenes[0]!.id).toBe('scene-1');
    expect(s.durationFrames).toBe(90);
  });

  it('changes scene length within limits, stretching keyframes end to end', () => {
    let s = ok(materializeCamera(base(), 'scene-1'));
    const before = s.scenes[0]!.cameraTrack.keyframes;
    expect(before.at(-1)!.frame).toBe(59);
    s = ok(setSceneDuration(s, 'scene-1', 300));
    expect(s.scenes[0]!.cameraTrack.keyframes.at(-1)!.frame).toBe(299);
    expect(s.scenes[1]!.startFrame).toBe(300);
    expect(setSceneDuration(s, 'scene-1', 5)).toEqual({ ok: false, reason: 'too-short' });
    expect(setSceneDuration(s, 'scene-1', secondsToFrames(SCENE_LIMITS.maxTotalSeconds, 30))).toEqual({ ok: false, reason: 'too-long' });
  });

  it('refuses to shrink the project under a text clip instead of dropping it', () => {
    const s = base();
    const r = removeScene(s, 'scene-3');
    expect(r).toEqual({ ok: false, reason: 'clips-past-end', ids: expect.arrayContaining(['text-title-2', 'text-sub-1']) });
  });

  it('splits, trims and moves clips without overlaps, and respects locks', () => {
    let s = base();
    const music = s.tracks.find((t) => t.type === 'audio')!.clips[0]!;
    const split = splitClip(s, music.id, 210);
    s = ok(split);
    const parts = s.tracks.find((t) => t.type === 'audio')!.clips;
    expect(parts.map((c) => [c.startFrame, c.durationFrames, c.inFrame])).toEqual([[0, 210, 0], [210, 210, 210]]);
    s = ok(trimClip(s, parts[1]!.id, 'start', 240));
    expect(s.tracks.find((t) => t.type === 'audio')!.clips[1]!.inFrame).toBe(240);
    expect(moveClip(s, parts[1]!.id, 200)).toMatchObject({ ok: false, reason: 'overlap' });
    s = ok(updateClip(s, parts[0]!.id, { locked: true }));
    expect(moveClip(s, parts[0]!.id, 10)).toEqual({ ok: false, reason: 'locked' });
    const t = s.tracks[0]!;
    expect(addClip(s, t.id, createClip({ id: 'new', type: 'text', startFrame: t.clips[0]!.startFrame, durationFrames: 10, text: { binding: 'custom', content: 'Hi' } }))).toMatchObject({ ok: false, reason: 'overlap' });
  });
});
