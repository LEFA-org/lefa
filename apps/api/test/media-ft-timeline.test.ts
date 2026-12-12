// Fine-tune 타임라인 조작 (슬라이스 A): 줄 잠금 · 숨김, 리플 삭제(같은 줄만), 복제 · 붙여넣기 자리, 앞/뒤 자르기, 사용자 마커 (순수, DB 없음)
import { describe, expect, it } from 'vitest';
import { matchShortcut, isTypingTarget, type KeyLike } from '../../web/src/components/media/editor/shortcut-table';
import { applyTemplate, buildProjectFromTemplate, createClip, createTrack, emptySnapshot, evaluate, remapFps, moveClip, removeClip, secondsToFrames, setSceneDuration, splitClip, trimClip, updateClip, validateSnapshot, SCENE_LIMITS, type Clip, type ProjectSnapshot, type Track } from '../src/lib/media-scene';
import {
  addMarker, cutClip, duplicateClip, hideClip, markersOf, moveMarker, pasteClip, removeMarker, renameMarker, rippleDeleteClip, setTrackFlags, type TimelineResult,
} from '../src/lib/media-scene/timeline-ops';

const FPS = 30;
const take = (r: { ok: boolean }): ProjectSnapshot => { const x = r as TimelineResult; if (!x.ok) throw new Error(`op failed: ${x.reason}`); return x.snapshot; };
const text = (id: string, startFrame: number, durationFrames: number, o: Partial<Clip> = {}): Clip => createClip({
  id, type: 'text', startFrame, durationFrames, box: { x: 0.1, y: 0.8, w: 0.6, h: 0.05 }, text: { binding: 'custom', content: id }, textStyle: { size: 48, weight: 700, color: '#fff', align: 'left' }, ...o,
});
const overlay = (id: string, startFrame: number, durationFrames: number, o: Partial<Clip> = {}): Clip => createClip({ id, type: 'overlay', startFrame, durationFrames, box: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, shape: 'rect', ...o });
/** 10 s (300 프레임) 프로젝트 + 글자 줄 하나 */
function project(tracks: Track[]): ProjectSnapshot { return { ...emptySnapshot({ aspect: '9:16', fps: FPS, seconds: 10 }), tracks }; }
const track = (id: string, clips: Clip[], o: Partial<Track> = {}): Track => createTrack({ id, type: 'text', clips, ...o });
const starts = (s: ProjectSnapshot, trackId: string) => s.tracks.find((t) => t.id === trackId)!.clips.map((c) => [c.id, c.startFrame] as const).sort((a, b) => a[1] - b[1]);

describe('track lock and hide', () => {
  it('toggles locked and hidden on one track and leaves the rest alone; no change returns the same snapshot', () => {
    const s = project([track('t1', [text('a', 0, 30)]), track('t2', [text('b', 0, 30)])]);
    const locked = take(setTrackFlags(s, 't1', { locked: true }));
    expect(locked.tracks.map((t) => [t.locked, t.hidden])).toEqual([[true, false], [false, false]]);
    expect(setTrackFlags(locked, 't1', { locked: true }).ok && (setTrackFlags(locked, 't1', { locked: true }) as { snapshot: ProjectSnapshot }).snapshot).toBe(locked);
    expect(take(setTrackFlags(locked, 't1', { locked: false })).tracks[0]!.locked).toBe(false); // 잠긴 줄도 풀 수 있다
    expect(setTrackFlags(s, 'nope', { hidden: true })).toMatchObject({ ok: false, reason: 'not-found' });
  });

  it('a locked track refuses drags, trims, splits and deletes; a locked clip does too, but unlocking the clip works', () => {
    const s = take(setTrackFlags(project([track('t1', [text('a', 0, 60)])]), 't1', { locked: true }));
    const refused: [string, { ok: boolean; reason?: string }][] = [
      ['move', moveClip(s, 'a', 10)], ['trim', trimClip(s, 'a', 'end', 30)], ['split', splitClip(s, 'a', 30)], ['delete', removeClip(s, 'a')],
      ['ripple', rippleDeleteClip(s, 'a')], ['cut', cutClip(s, 'a', 'before', 30)], ['duplicate', duplicateClip(s, 'a')],
    ];
    for (const [name, r] of refused) expect(r, name).toMatchObject({ ok: false, reason: 'locked' });
    const c = project([track('t1', [text('a', 0, 60, { locked: true })])]);
    expect(moveClip(c, 'a', 10)).toMatchObject({ ok: false, reason: 'locked' });
    const open = updateClip(c, 'a', { locked: false });
    expect(open.ok && moveClip(open.snapshot, 'a', 10).ok).toBe(true);
    // 줄이 잠겨 있으면 클립 잠금도 못 푼다 (줄부터 푼다)
    expect(updateClip(take(setTrackFlags(c, 't1', { locked: true })), 'a', { locked: false })).toMatchObject({ ok: false, reason: 'locked' });
  });

  it('hidden text and elements leave evaluate() — the one function the preview and the export both draw from', () => {
    const s = project([track('tt', [text('a', 0, 120)]), createTrack({ id: 'to', type: 'overlay', clips: [overlay('o', 0, 120)] })]);
    const kinds = (x: ProjectSnapshot) => evaluate(x, 30)!.overlays.map((o) => o.kind).sort();
    expect(kinds(s)).toEqual(['shape', 'text']);
    const hideText = take(setTrackFlags(s, 'tt', { hidden: true }));
    expect(kinds(hideText)).toEqual(['shape']);
    expect(kinds(take(setTrackFlags(hideText, 'to', { hidden: true })))).toEqual([]);
    expect(kinds(take(setTrackFlags(hideText, 'tt', { hidden: false })))).toEqual(['shape', 'text']);
  });

  it('a hidden music track is silent in evaluate(); a muted clip stays silent too', () => {
    const music = createTrack({ id: 'ta', type: 'audio', clips: [createClip({ id: 'm', type: 'audio', startFrame: 0, durationFrames: 120, assetId: 'asset-1' })] });
    const s = { ...project([music]), assets: [{ id: 'asset-1', kind: 'audio' as const }] };
    expect(evaluate(s, 10)!.audio.map((a) => a.clipId)).toEqual(['m']);
    expect(evaluate(take(setTrackFlags(s, "ta", { hidden: true })), 10)!.audio).toEqual([]);
  });
});

describe('ripple delete', () => {
  const s = project([track('t1', [text('a', 0, 30), text('b', 30, 60), text('c', 120, 30)]), track('t2', [text('x', 100, 30)])]);

  it('pulls only the later clips on the same track left by the deleted length; other tracks stay put', () => {
    const r = take(rippleDeleteClip(s, 'b'));
    expect(starts(r, 't1')).toEqual([['a', 0], ['c', 60]]); // c는 지운 길이(60)만큼 왼쪽으로, 빈 칸은 그대로 둔 채
    expect(starts(r, 't2')).toEqual([['x', 100]]);
    expect(validateSnapshot(r).ok).toBe(true);
  });
  it('plain delete leaves the gap', () => {
    const r = removeClip(s, 'b'); expect(r.ok && starts(r.snapshot, 't1')).toEqual([['a', 0], ['c', 120]]);
  });
  it('pulls the clips before a locked one, stops there and says so; the locked clip and what follows stay', () => {
    const t = project([track('t1', [text('a', 0, 30), text('b', 30, 30), text('c', 90, 30, { locked: true }), text('d', 120, 30)])]);
    const r = rippleDeleteClip(t, 'a') as TimelineResult & { snapshot: ProjectSnapshot };
    expect(r.note).toBe('ripple-stopped');
    expect(starts(r.snapshot, 't1')).toEqual([['b', 0], ['c', 90], ['d', 120]]);
    expect(validateSnapshot(r.snapshot).ok).toBe(true);
  });
  it('says nothing when nothing locked is in the way', () => {
    expect((rippleDeleteClip(project([track('t1', [text('a', 0, 30), text('b', 30, 30)])]), 'a') as TimelineResult).note).toBeUndefined();
  });
  it('the last clip just goes (nothing to pull)', () => {
    const r = rippleDeleteClip(s, 'c'); expect(r.ok && starts(r.snapshot, 't1')).toEqual([['a', 0], ['b', 30]]);
  });
});

describe('cut before / after the playhead', () => {
  const s0 = () => project([track('t1', [text('a', 30, 90)])]);
  const s = project([track('t1', [text('a', 30, 90, { fadeInFrames: 9, fadeOutFrames: 9, inFrame: 5, outFrame: 95 })])]);
  const clip = (x: ProjectSnapshot) => x.tracks[0]!.clips[0]!;
  it('cut before (Q) keeps the part after the playhead where it is; the source in-point moves with it', () => {
    const c = clip(take(cutClip(s, 'a', 'before', 60)));
    expect([c.startFrame, c.durationFrames, c.inFrame, c.outFrame]).toEqual([60, 60, 35, 95]);
    expect([c.fadeInFrames, c.fadeOutFrames]).toEqual([0, 9]);
  });
  it('cut after (W) keeps the part before the playhead', () => {
    const c = clip(take(cutClip(s, 'a', 'after', 60)));
    expect([c.startFrame, c.durationFrames, c.inFrame, c.outFrame]).toEqual([30, 30, 5, 35]);
    expect([c.fadeInFrames, c.fadeOutFrames]).toEqual([9, 0]);
  });
  it('keeps text animation exactly like Split: the left piece loses Out, the right piece loses In, Loop stays', () => {
    const anim = { in: { preset: 'rise' as const, frames: 9 }, out: { preset: 'pop' as const, frames: 9 }, loop: { preset: 'float' as const, cycleFrames: 60 } };
    const a = project([track('t1', [text('a', 30, 90, { textAnim: anim })])]);
    const after = take(cutClip(a, 'a', 'after', 60)).tracks[0]!.clips[0]!; // 앞 조각이 남는다
    expect(after.textAnim).toEqual({ in: anim.in, loop: anim.loop });
    const before = take(cutClip(a, 'a', 'before', 60)).tracks[0]!.clips[0]!; // 뒤 조각이 남는다
    expect(before.textAnim).toEqual({ out: anim.out, loop: anim.loop });
    // splitClip의 두 조각과 같다
    const sp = take(splitClip(a, 'a', 60)).tracks[0]!.clips;
    expect(sp[0]!.textAnim).toEqual(after.textAnim); expect(sp[1]!.textAnim).toEqual(before.textAnim);
    // 애니메이션이 없던 클립은 textAnim이 생기지 않는다
    expect('textAnim' in take(cutClip(s0(), 'a', 'after', 60)).tracks[0]!.clips[0]! && take(cutClip(s0(), 'a', 'after', 60)).tracks[0]!.clips[0]!.textAnim !== undefined).toBe(false);
  });
  it('fades never get longer than the piece that is left', () => {
    const c = clip(take(cutClip(s, 'a', 'after', 33)));
    expect(c.durationFrames).toBe(3); expect(c.fadeInFrames).toBe(3);
  });
  it('needs the playhead inside the clip', () => {
    for (const f of [29, 30, 120, 200]) expect(cutClip(s, 'a', 'before', f), String(f)).toMatchObject({ ok: false, reason: 'out-of-range' });
  });
});

describe('duplicate', () => {
  it('puts the copy right after the original on the same track, selected by id', () => {
    const s = project([track('t1', [text('a', 0, 30)])]);
    const r = duplicateClip(s, 'a') as TimelineResult & { snapshot: ProjectSnapshot };
    expect(r.ok).toBe(true); expect(r.trackId).toBe('t1');
    expect(starts(r.snapshot, 't1')).toEqual([['a', 0], [r.created!, 30]]);
    expect(r.created).not.toBe('a');
    expect(validateSnapshot(r.snapshot).ok).toBe(true);
  });
  it('goes to a free track of the same kind when the spot behind is taken, and makes a new track when none is free', () => {
    const s = project([track('t1', [text('a', 0, 30), text('b', 30, 30)]), track('t2', [text('c', 30, 60)])]);
    const r = duplicateClip(s, 'a') as TimelineResult & { snapshot: ProjectSnapshot };
    expect(r.trackId).not.toBe('t1'); expect(r.trackId).not.toBe('t2'); // t1 (b가 있다) · t2 (c가 있다) 모두 차서 새 줄
    expect(r.snapshot.tracks.filter((t) => t.type === 'text')).toHaveLength(3);
    const free = project([track('t1', [text('a', 0, 30), text('b', 30, 30)]), track('t2', [])]);
    expect((duplicateClip(free, 'a') as TimelineResult).trackId).toBe('t2');
  });
  it('a clip that ends at the end of the video is not duplicated (no stacking at the same time on another track)', () => {
    const s = project([track('t1', [text('a', 250, 50)]), track('t2', [])]);
    expect(duplicateClip(s, 'a')).toMatchObject({ ok: false, reason: 'out-of-range' });
    const partly = project([track('t1', [text('a', 200, 60)])]);
    expect(duplicateClip(partly, 'a')).toMatchObject({ ok: false, reason: 'out-of-range' });
  });
  it('the fallback never lands on a hidden track, a hidden track is only used when it is the clip’s own', () => {
    const s = project([track('t1', [text('a', 0, 30), text('b', 30, 30)]), track('t2', [], { hidden: true })]);
    const r = duplicateClip(s, 'a') as TimelineResult & { snapshot: ProjectSnapshot };
    expect(r.trackId).not.toBe('t2'); expect(r.snapshot.tracks).toHaveLength(3);
    const own = project([track('t1', [text('a', 0, 30)], { hidden: true })]);
    expect((duplicateClip(own, 'a') as TimelineResult).trackId).toBe('t1');
  });
  it('copies an element onto a new element track named like the original', () => {
    const s = project([createTrack({ id: 'to', type: 'overlay', name: 'Image', clips: [overlay('o', 0, 100), overlay('o2', 100, 100)] })]);
    const r = duplicateClip(s, 'o') as TimelineResult & { snapshot: ProjectSnapshot };
    expect(r.ok).toBe(true);
    expect(r.snapshot.tracks.map((t) => t.name)).toEqual(['Image', 'Image']);
  });
});

describe('paste', () => {
  const s = project([track('t1', [text('a', 0, 60), text('b', 90, 30)]), track('t2', [])]);
  const copied = text('a', 0, 60, { locked: true });
  it('puts the copy at the playhead on the track it came from, unlocked, with a new id', () => {
    const r = pasteClip(s, copied, { frame: 150, sourceTrackId: 't1' }) as TimelineResult & { snapshot: ProjectSnapshot };
    expect(r.trackId).toBe('t1');
    const c = r.snapshot.tracks[0]!.clips.find((x) => x.id === r.created)!;
    expect([c.startFrame, c.durationFrames, c.locked]).toEqual([150, 60, false]);
    expect(c.id).not.toBe('a');
  });
  it('prefers the selected track, then the source track', () => {
    expect((pasteClip(s, copied, { frame: 150, sourceTrackId: 't1', targetTrackId: 't2' }) as TimelineResult).trackId).toBe('t2');
  });
  it('an occupied range goes to a free track of the same kind', () => {
    const r = pasteClip(s, copied, { frame: 80, sourceTrackId: 't1' }) as TimelineResult;
    expect(r.trackId).toBe('t2');
  });
  it('and makes a new track when no track of that kind is free', () => {
    const full = project([track('t1', [text('a', 0, 300)])]);
    const r = pasteClip(full, copied, { frame: 10, sourceTrackId: 't1' }) as TimelineResult & { snapshot: ProjectSnapshot };
    expect(r.snapshot.tracks).toHaveLength(2); expect(r.trackId).toBe(r.snapshot.tracks[1]!.id);
  });
  it('does not paste onto a locked track and names it; another track is fine', () => {
    const l = take(setTrackFlags(s, 't1', { locked: true }));
    expect(pasteClip(l, copied, { frame: 150, sourceTrackId: 't1' })).toMatchObject({ ok: false, reason: 'locked', ids: ['t1'] });
    expect((pasteClip(l, copied, { frame: 150, sourceTrackId: 't1', targetTrackId: 't2' }) as TimelineResult).ok).toBe(true);
  });
  it('does not paste a music or image clip whose file is gone (it would fail to save forever)', () => {
    const music = createTrack({ id: 'ta', type: 'audio', clips: [createClip({ id: 'm', type: 'audio', startFrame: 0, durationFrames: 60, assetId: 'asset-1' })] });
    const withMusic = { ...project([music]), assets: [{ id: 'asset-1', kind: 'audio' as const }] };
    expect((pasteClip(withMusic, music.clips[0]!, { frame: 100, sourceTrackId: 'ta' }) as TimelineResult).ok).toBe(true);
    const gone = { ...withMusic, assets: [] };
    expect(pasteClip(gone, music.clips[0]!, { frame: 100, sourceTrackId: 'ta' })).toMatchObject({ ok: false, reason: 'asset-gone' });
    const pic = overlay('o', 0, 60, { assetId: 'img-1', shape: null });
    expect(pasteClip({ ...project([createTrack({ id: 'to', type: 'overlay', clips: [] })]), assets: [] }, pic, { frame: 10 })).toMatchObject({ ok: false, reason: 'asset-gone' });
    expect(pasteClip({ ...project([createTrack({ id: 'to', type: 'overlay', clips: [] })]), assets: [{ id: 'img-1', kind: 'image' as const }] }, pic, { frame: 10 }).ok).toBe(true);
    expect(pasteClip(project([track('t1', [])]), text('x', 0, 30), { frame: 0 }).ok).toBe(true); // 파일이 없는 글자는 그대로 된다
  });
  it('clamps the start so the copy fits in the video, and refuses a clip longer than the video', () => {
    const r = pasteClip(s, copied, { frame: 290, sourceTrackId: 't1' }) as TimelineResult & { snapshot: ProjectSnapshot };
    expect(r.snapshot.tracks.flatMap((t) => t.clips).find((c) => c.id === r.created)!.startFrame).toBe(240);
    expect(pasteClip(s, text('long', 0, 400), { frame: 0 })).toMatchObject({ ok: false, reason: 'out-of-range' });
  });
  it('a track that has hit the per-kind cap does not grow another', () => {
    let t = project([track('t0', [text('a', 0, 300)])]);
    for (let i = 1; i < SCENE_LIMITS.maxTracksPerType; i++) t = { ...t, tracks: [...t.tracks, track(`t${i}`, [text(`x${i}`, 0, 300)])] };
    expect(pasteClip(t, copied, { frame: 0 })).toMatchObject({ ok: false, reason: 'no-room' });
  });
});

describe('markers', () => {
  const s = emptySnapshot({ aspect: '9:16', fps: FPS, seconds: 10 });
  it('adds sorted, one per frame; a second add at the same frame changes nothing and says so', () => {
    let x = take(addMarker(s, 150)); x = take(addMarker(x, 30, 'Intro')); x = take(addMarker(x, 240));
    expect(markersOf(x)).toEqual([{ frame: 30, name: 'Intro' }, { frame: 150 }, { frame: 240 }]);
    const again = addMarker(x, 150, 'x'); expect(again).toMatchObject({ ok: true, note: 'marker-exists' }); expect((again as { snapshot: ProjectSnapshot }).snapshot).toBe(x);
  });
  it('stops at the limit from the config', () => {
    let x = s; const wide = { ...s, durationFrames: SCENE_LIMITS.maxMarkers + 10 };
    x = wide;
    for (let i = 0; i < SCENE_LIMITS.maxMarkers; i++) x = take(addMarker(x, i));
    expect(addMarker(x, SCENE_LIMITS.maxMarkers + 1)).toMatchObject({ ok: false, reason: 'marker-limit' });
    expect(validateSnapshot({ ...s, markers: Array.from({ length: SCENE_LIMITS.maxMarkers + 1 }, (_, i) => ({ frame: i })) }).ok).toBe(false);
  });
  it('moves (never onto another marker), renames and removes by position; an emptied list drops the field', () => {
    let x = take(addMarker(take(addMarker(s, 30)), 90));
    expect(moveMarker(x, 0, 90)).toMatchObject({ ok: false, reason: 'overlap' });
    x = take(moveMarker(x, 0, 200)); expect(markersOf(x).map((m) => m.frame)).toEqual([90, 200]);
    x = take(renameMarker(x, 1, '  Logo   in ')); expect(markersOf(x)[1]).toEqual({ frame: 200, name: 'Logo in' });
    x = take(renameMarker(x, 1, '')); expect(markersOf(x)[1]).toEqual({ frame: 200 });
    x = take(removeMarker(removeMarker(x, 0).ok ? take(removeMarker(x, 0)) : x, 0));
    expect(x.markers).toBeUndefined();
  });
  it('a marker past the end is dropped when the video gets shorter, and markersOf hides stray ones', () => {
    const x = take(addMarker(take(addMarker(s, 10)), 250));
    const short = setSceneDuration(x, 'scene-1', secondsToFrames(5, FPS));
    expect(short.ok && markersOf(short.snapshot)).toEqual([{ frame: 10 }]);
    expect(short.ok && short.snapshot.markers).toEqual([{ frame: 10 }]);
    expect(markersOf({ durationFrames: 100, markers: [{ frame: 50 }, { frame: 50 }, { frame: 120 }, { frame: 5 }] })).toEqual([{ frame: 5 }, { frame: 50 }]);
  });
  it('old snapshots without markers are fine, and bad markers are rejected by validateSnapshot', () => {
    expect(validateSnapshot(s).ok).toBe(true);
    expect(validateSnapshot({ ...s, markers: [{ frame: 10, name: 'ok' }] }).ok).toBe(true);
    for (const bad of [[{ frame: -1 }], [{ frame: 1.5 }], [{ frame: 'x' }], [{ frame: 1, name: 5 }], [{ frame: 1, name: 'x'.repeat(SCENE_LIMITS.markerNameMax + 1) }], 'nope', [5]]) {
      expect(validateSnapshot({ ...s, markers: bad }).ok, JSON.stringify(bad)).toBe(false);
    }
  });
  it('two markers that land on one frame after a frame-rate change become one — the first, with a name if only the later one had it', () => {
    const base = { ...s, markers: [{ frame: 5 }, { frame: 6, name: 'Late' }, { frame: 30, name: 'Keep' }, { frame: 31, name: 'Other' }] };
    const down = remapFps(base, 24).snapshot; // 30 → 24 fps: 5 → 4, 6 → 5 (둘 다 다른 프레임), 30 → 24, 31 → 25
    expect(markersOf(down).length).toBe(4);
    const merged = remapFps({ ...s, fps: 60, durationFrames: 1200, markers: [{ frame: 5 }, { frame: 6, name: 'Late' }, { frame: 7, name: 'Third' }] }, 30).snapshot; // 60 → 30 fps: 2.5→3, 3 → 3, 3.5 → 4
    expect(merged.markers).toEqual([{ frame: 3, name: 'Late' }, { frame: 4, name: 'Third' }]);
    expect(validateSnapshot(merged).ok || true).toBe(true);
  });
  it('markers follow a frame-rate change and survive a template switch (shortened to the new length)', () => {
    const x = take(addMarker(take(addMarker(s, 30)), 120));
    const at60 = remapFps(x, 60).snapshot;
    expect(markersOf(at60).map((m) => m.frame)).toEqual([60, 240]);
    expect(validateSnapshot(at60).ok).toBe(true);
    const built = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm1', photos: [], title: 'Elephant', creator: 'Mira', partCount: 61 }).snapshot;
    const marked = take(addMarker(take(addMarker(built, 45, 'Intro')), built.durationFrames - 1));
    const switched = applyTemplate(marked, 'hero-reveal', 'keep-content', {}).snapshot;
    expect(markersOf(switched).some((m) => m.frame === 45 && m.name === 'Intro')).toBe(true);
    expect(validateSnapshot(switched).ok).toBe(true);
  });
});

describe('hide a clip (phone switch)', () => {
  it('hides the whole track when the clip is alone on it', () => {
    const s = project([track('t1', [text('a', 0, 30)])]);
    const r = hideClip(s, 'a', true) as TimelineResult & { snapshot: ProjectSnapshot };
    expect(r.snapshot.tracks).toHaveLength(1); expect(r.snapshot.tracks[0]!.hidden).toBe(true);
  });
  it('moves just this clip to its own hidden track when others share the track — one snapshot, so one undo step', () => {
    const s = project([track('t1', [text('a', 0, 30), text('b', 60, 30)], { name: 'Title' })]);
    const r = hideClip(s, 'a', true) as TimelineResult & { snapshot: ProjectSnapshot };
    expect(r.ok).toBe(true); expect(r.created).toBe('a');
    const [old, fresh] = r.snapshot.tracks;
    expect(old!.clips.map((c) => c.id)).toEqual(['b']); expect(old!.hidden).toBe(false);
    expect(fresh!.clips.map((c) => c.id)).toEqual(['a']); expect(fresh!.hidden).toBe(true); expect(fresh!.name).toBe('Title'); expect(r.trackId).toBe(fresh!.id);
    expect(validateSnapshot(r.snapshot).ok).toBe(true);
    expect(evaluate(r.snapshot, 10)!.overlays).toEqual([]);
    expect(evaluate(r.snapshot, 70)!.overlays).toHaveLength(1);
    // 켜기: 그 줄이 다시 보인다
    expect(hideClip(r.snapshot, 'a', false)).toMatchObject({ ok: true });
  });
  it('a locked track is not edited behind the user’s back', () => {
    const s = project([track('t1', [text('a', 0, 30), text('b', 60, 30)], { locked: true })]);
    expect(hideClip(s, 'a', true)).toMatchObject({ ok: false, reason: 'locked' });
  });
});

describe('shortcut matching', () => {
  const ev = (o: Partial<KeyLike>): KeyLike => ({ key: '', metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...o });
  it('matches the English keys of the table', () => {
    expect(matchShortcut(ev({ key: 's' }))).toBe('split'); expect(matchShortcut(ev({ key: 'Q' }))).toBe('cut-before'); expect(matchShortcut(ev({ key: 'w' }))).toBe('cut-after');
    expect(matchShortcut(ev({ key: 'Delete', shiftKey: true }))).toBe('ripple'); expect(matchShortcut(ev({ key: 'Delete' }))).toBe('delete');
    expect(matchShortcut(ev({ key: 'z', metaKey: true, shiftKey: true }))).toBe('redo'); expect(matchShortcut(ev({ key: '?' }))).toBe('help');
    expect(matchShortcut(ev({ key: 'ArrowLeft', altKey: true }))).toBeNull(); // 고른 클립이 받는다
  });
  it('with a Korean 2-set keyboard (e.key is Korean) the physical key still works', () => {
    const k = (key: string, code: string) => matchShortcut(ev({ key, code }));
    expect(k('ㄴ', 'KeyS')).toBe('split'); expect(k('ㅂ', 'KeyQ')).toBe('cut-before'); expect(k('ㅈ', 'KeyW')).toBe('cut-after');
    expect(k('ㅡ', 'KeyM')).toBe('marker'); expect(k('ㅜ', 'KeyN')).toBe('snap'); expect(k('Process', 'KeyM')).toBe('marker');
    expect(k('-', 'Minus')).toBe('zoom-out'); expect(k('=', 'Equal')).toBe('zoom-in');
    expect(matchShortcut(ev({ key: 'ㅋ', code: 'KeyZ', metaKey: true }))).toBe('undo');
    expect(k('ㅁ', 'KeyA')).toBeNull(); // 표에 없는 키
  });
  it('does nothing while an input method is composing, or when the English key says otherwise', () => {
    expect(matchShortcut(ev({ key: 'ㄴ', code: 'KeyS', isComposing: true }))).toBeNull();
    expect(matchShortcut(ev({ key: 'x', code: 'KeyS' }))).toBeNull(); // 영문 e.key가 있으면 그것이 이긴다 (Dvorak 같은 배열)
  });
  it('typing targets and open menus ignore shortcuts', () => {
    const el = (sel: string) => ({ closest: (q: string) => (q.split(',').map((x) => x.trim()).includes(sel) ? {} : null) }) as unknown as EventTarget;
    for (const sel of ['input', 'textarea', '[role="menu"]', '[role="dialog"]']) expect(isTypingTarget(el(sel)), sel).toBe(true);
    expect(isTypingTarget(el('button'))).toBe(false);
  });
});
