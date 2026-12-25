// Fine-tune 슬라이스 D · 음악 줄의 볼륨 점 (DB 없음): 점 보간 · 페이드와 곱 · 소리 일정(미리보기와 내보내기가 같이 쓰는 한 곳) · 편집 규칙 · 자르기와 나누기에서 선이 끊기지 않는 것 · 옛 스냅샷 호환
import { describe, expect, it } from 'vitest';
import { AUDIO_KEY_CONFIG } from '../src/lib/media-ft-audio-config';
import {
  addGainKey, audioMix, levelAtFrame, volumeEnvelope, buildProjectFromTemplate, evaluate, flattenGainKeys, keyFactorAt, moveGainKey, remapFps, removeGainKey, rescaleGainKeys, sliceGainKeys, splitClip, trimClip, validateSnapshot,
  type Clip, type GainKey, type ProjectSnapshot,
} from '../src/lib/media-scene';
import { addAudioAsset, audioSchedule, clipGainAt, projectAudioSchedule } from '../src/lib/media-scene/audio-edit';
import { peakIndexAt, peaksOf } from '../src/lib/media-scene/waveform';
import { addQuickScene, duplicateQuickScene, removeQuickScene, setLength, setQuickSceneLength } from '../src/lib/media-quick';
import { sortedScenes } from '../src/lib/media-scene';
import { cutClip, duplicateClip } from '../src/lib/media-scene/timeline-ops';

const close = (a: number, b: number, d = 1e-9) => expect(Math.abs(a - b)).toBeLessThan(d);
const project = () => buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm' }).snapshot;
/** 20초 프로젝트에 30fps 음악 하나 (클립 길이 = 프로젝트 길이) */
function withMusic(): { s: ProjectSnapshot; id: string } {
  const r = addAudioAsset(project(), 'song'); if (!r.ok || !r.clipId) throw new Error('no clip');
  return { s: r.snapshot, id: r.clipId };
}
const clipOf = (s: ProjectSnapshot, id: string): Clip => s.tracks.flatMap((t) => t.clips).find((c) => c.id === id)!;
const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => { if (!r.ok) throw new Error(`refused: ${JSON.stringify(r)}`); return r as Extract<T, { ok: true }>; };

describe('volume point line', () => {
  const keys: GainKey[] = [{ frame: 30, gain: 1 }, { frame: 90, gain: 0.25 }, { frame: 150, gain: 1 }];
  it('is 1 with no points, and starts and ends at 1', () => {
    expect(keyFactorAt(undefined, 10, 300)).toBe(1); expect(keyFactorAt([], 10, 300)).toBe(1);
    expect(keyFactorAt(keys, 0, 300)).toBe(1); expect(keyFactorAt(keys, 300, 300)).toBe(1);
  });
  it('is a straight line between points, and holds the point value on it', () => {
    close(keyFactorAt(keys, 60, 300), 0.625); close(keyFactorAt(keys, 90, 300), 0.25); close(keyFactorAt(keys, 120, 300), 0.625);
    // one point makes a dip from the start to it and back to the end
    close(keyFactorAt([{ frame: 100, gain: 0.5 }], 50, 300), 0.75); close(keyFactorAt([{ frame: 100, gain: 0.5 }], 200, 300), 0.75);
    // a point on the first frame or the last frame
    expect(keyFactorAt([{ frame: 0, gain: 0.3 }], 0, 300)).toBe(0.3); expect(keyFactorAt([{ frame: 300, gain: 0.3 }], 300, 300)).toBe(0.3);
  });
});

describe('the sound schedule (preview and export read the same one)', () => {
  const item = { clipId: 'c', assetId: 'a', startS: 0, offsetS: 0, durationS: 10, gain: 0.8, fadeInS: 1, fadeOutS: 2, loop: true, keys: [{ at: 4, gain: 1 }, { at: 6, gain: 0.25 }] };
  it('multiplies volume × fade × points', () => {
    close(clipGainAt(item, 0.5), 0.8 * 0.5 * 1); // half way into the fade-in, before the first point
    close(clipGainAt(item, 5), 0.8 * 1 * keyFactorAtS(5)); // between the two points
    close(clipGainAt(item, 9), 0.8 * 0.5 * keyFactorAtS(9)); // in the fade-out
    close(clipGainAt({ ...item, keys: undefined }, 5), 0.8); // no points = the old formula
  });
  const keyFactorAtS = (t: number) => keyFactorAt(item.keys.map((k) => ({ frame: k.at * 100, gain: k.gain })), t * 100, 1000);

  it('is the old schedule exactly when a clip has no points', () => {
    const { keys: _k, ...plain } = item; void _k;
    expect(audioSchedule(plain, 0, 48)!.gains).toEqual([{ at: 0, value: 0, ramp: false }, { at: 1, value: 0.8, ramp: true }, { at: 8, value: 0.8, ramp: false }, { at: 10, value: 0, ramp: true }]);
  });

  it('puts a ramp point at every volume point and every level matches clipGainAt', () => {
    const p = audioSchedule(item, 0, 48)!;
    expect(p.gains[0]).toEqual({ at: 0, value: 0, ramp: false });
    for (const g of p.gains) close(g.value, clipGainAt(item, g.at), 1e-9);
    expect(p.gains.every((g, i) => i === 0 || g.ramp)).toBe(true);
    expect(p.gains.map((g) => g.at)).toEqual([...p.gains.map((g) => g.at)].sort((a, b) => a - b));
    // the points themselves and the ends are on the list
    for (const at of [1, 4, 6, 8, 10]) expect(p.gains.some((g) => Math.abs(g.at - at) < 1e-9), `at ${at}`).toBe(true);
    expect(p.gains.at(-1)).toEqual({ at: 10, value: 0, ramp: true });
  });

  it('cuts a fade that moves together with the line into small straight pieces, and not a flat one', () => {
    const p = audioSchedule({ ...item, keys: [{ at: 0.5, gain: 0.2 }] }, 0, 48)!;
    expect(p.gains.filter((g) => g.at > 0 && g.at <= 1).length).toBeGreaterThanOrEqual(2); // inside the fade-in, moving
    const flat = audioSchedule({ ...item, keys: [{ at: 4, gain: 1 }, { at: 6, gain: 1 }] }, 0, 48)!;
    expect(flat.gains.filter((g) => g.at > 1 && g.at < 8).length).toBe(2); // 4 and 6 only
  });

  it('starting in the middle starts at the right level and skips points already passed', () => {
    const p = audioSchedule(item, 5, 48)!;
    expect(p.when).toBe(0); close(p.duration, 5);
    close(p.gains[0]!.value, clipGainAt(item, 5));
    expect(p.gains.some((g) => Math.abs(g.at - 1) < 1e-9)).toBe(true); // the point at 6 s is 1 s from now
    expect(p.gains.every((g) => g.at >= 0)).toBe(true);
  });

  it('audioMix and projectAudioSchedule carry the points only for clips that have them', () => {
    const m = withMusic(); const plain = audioMix(m.s)[0]!; expect('keys' in plain).toBe(false);
    const s = ok(addGainKey(m.s, m.id, 90, 0.4)).snapshot;
    expect(audioMix(s)[0]!.keys).toEqual([{ at: 3, gain: 0.4 }]);
    const plan = projectAudioSchedule(s, 0, () => 60)[0]!;
    expect(plan.gains.some((g) => Math.abs(g.at - 3) < 1e-9 && Math.abs(g.value - 0.8 * 0.4) < 1e-9)).toBe(true); // audioGain 0.8 × 0.4
  });

  it('evaluate()’s per-frame gain follows the same points', () => {
    const m = withMusic(); const s = ok(addGainKey(m.s, m.id, 90, 0.5)).snapshot;
    const c = clipOf(s, m.id); const mid = evaluate(s, 90)!.audio[0]!.gain;
    close(mid, c.audioGain * 0.5); // fade-out is far away, no fade-in: volume × the point
    expect(mid).toBeLessThan(evaluate(withMusic().s, 90)!.audio[0]!.gain);
  });
});

describe('editing the points', () => {
  it('adds a point on the line (shape unchanged), keeps them in order, and refuses the ends, a neighbour’s frame and a 13th point', () => {
    const m = withMusic(); const dur = clipOf(m.s, m.id).durationFrames;
    let s = ok(addGainKey(m.s, m.id, 100, 0.3)).snapshot;
    const r = addGainKey(s, m.id, 50); // no gain given: the line’s height there
    expect(r.ok && r.index).toBe(0); s = ok(r).snapshot;
    expect(clipOf(s, m.id).gainKeys!.map((k) => k.frame)).toEqual([50, 100]);
    close(clipOf(s, m.id).gainKeys![0]!.gain, 1 + (0.3 - 1) * (50 / 100)); // on the straight line from the start to the first point… which was (100, 0.3)
    for (const f of [0, dur, -5, dur + 3]) expect(addGainKey(s, m.id, f).ok, `frame ${f}`).toBe(false);
    expect(addGainKey(s, m.id, 100).ok).toBe(false);
    let full = m.s; for (let i = 1; i <= AUDIO_KEY_CONFIG.maxPoints; i++) full = ok(addGainKey(full, m.id, i * 10, 0.5)).snapshot;
    expect(addGainKey(full, m.id, 255).ok).toBe(false);
    expect(validateSnapshot(full).ok).toBe(true);
  });

  it('moves a point but not past its neighbours or the ends, and clamps the level to 0..1', () => {
    const m = withMusic(); let s = m.s;
    for (const f of [60, 120, 180]) s = ok(addGainKey(s, m.id, f, 0.5)).snapshot;
    const mv = (i: number, to: { frame?: number; gain?: number }) => clipOf(ok(moveGainKey(s, m.id, i, to)).snapshot, m.id).gainKeys![i]!;
    expect(mv(1, { frame: 500 }).frame).toBe(179); expect(mv(1, { frame: 0 }).frame).toBe(61);
    expect(mv(0, { frame: -10 }).frame).toBe(1); expect(mv(2, { frame: 999999 }).frame).toBe(clipOf(s, m.id).durationFrames - 1);
    expect(mv(1, { gain: 3 }).gain).toBe(1); expect(mv(1, { gain: -2 }).gain).toBe(0);
    expect(moveGainKey(s, m.id, 9, { gain: 0.1 }).ok).toBe(false);
  });

  it('removes one point, and Flatten removes the field itself (the clip looks like an old one)', () => {
    const m = withMusic(); let s = ok(addGainKey(m.s, m.id, 60, 0.5)).snapshot; s = ok(addGainKey(s, m.id, 120, 0.5)).snapshot;
    s = ok(removeGainKey(s, m.id, 0)).snapshot; expect(clipOf(s, m.id).gainKeys!.map((k) => k.frame)).toEqual([120]);
    expect('gainKeys' in clipOf(ok(flattenGainKeys(s, m.id)).snapshot, m.id)).toBe(false);
    expect('gainKeys' in clipOf(ok(removeGainKey(s, m.id, 0)).snapshot, m.id)).toBe(false);
    expect(removeGainKey(s, m.id, 5).ok).toBe(false);
  });

  it('is refused on a locked clip or track, on a clip that is not music, and for a clip that is not there', () => {
    const m = withMusic();
    const lockedClip = { ...m.s, tracks: m.s.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === m.id ? { ...c, locked: true } : c)) })) };
    expect(addGainKey(lockedClip, m.id, 60, 0.5)).toMatchObject({ ok: false, reason: 'locked' });
    const lockedTrack = { ...m.s, tracks: m.s.tracks.map((t) => (t.type === 'audio' ? { ...t, locked: true } : t)) };
    expect(addGainKey(lockedTrack, m.id, 60, 0.5)).toMatchObject({ ok: false, reason: 'locked' });
    const text = m.s.tracks.find((t) => t.type === 'text')!.clips[0]!;
    expect(addGainKey(m.s, text.id, 60, 0.5)).toMatchObject({ ok: false, reason: 'out-of-range' });
    expect(addGainKey(m.s, 'nope', 60, 0.5)).toMatchObject({ ok: false, reason: 'not-found' });
  });
});

describe('the line survives the clip being cut, split, duplicated and rescaled', () => {
  const dipped = () => { const m = withMusic(); let s = ok(addGainKey(m.s, m.id, 120, 0.2)).snapshot; s = ok(addGainKey(s, m.id, 360, 0.9)).snapshot; return { ...m, s }; };

  it('trimming the end keeps the level at the cut (no jump) and drops points past it', () => {
    const { s, id } = dipped(); const c = clipOf(s, id); const before = keyFactorAt(c.gainKeys, 240, c.durationFrames);
    const t = clipOf(ok(trimClip(s, id, 'end', c.startFrame + 240)).snapshot, id);
    expect(t.gainKeys!.map((k) => k.frame)).toEqual([120, 240]); close(t.gainKeys!.at(-1)!.gain, before);
    expect(validateSnapshot(ok(trimClip(s, id, 'end', c.startFrame + 240)).snapshot).ok).toBe(true);
  });

  it('trimming the start moves the points so the same sound keeps the same level', () => {
    const { s, id } = dipped(); const c = clipOf(s, id);
    const t = clipOf(ok(trimClip(s, id, 'start', c.startFrame + 60)).snapshot, id);
    expect(t.gainKeys![0]).toEqual({ frame: 0, gain: keyFactorAt(c.gainKeys, 60, c.durationFrames) });
    expect(t.gainKeys!.slice(1).map((k) => k.frame)).toEqual([60, 300]);
    for (const f of [0, 40, 100, 200]) close(keyFactorAt(t.gainKeys, f, t.durationFrames), keyFactorAt(c.gainKeys, f + 60, c.durationFrames), 1e-9);
  });

  it('splitting gives each half its own line with the same level through the split', () => {
    const { s, id } = dipped(); const c = clipOf(s, id); const at = c.startFrame + 200;
    const r = ok(splitClip(s, id, at)); const left = clipOf(r.snapshot, id); const right = clipOf(r.snapshot, r.newClipId!);
    expect(validateSnapshot(r.snapshot).ok).toBe(true);
    for (const f of [0, 100, 150, 200]) close(keyFactorAt(left.gainKeys, f, left.durationFrames), f < 200 ? keyFactorAt(c.gainKeys, f, c.durationFrames) : keyFactorAt(c.gainKeys, 200, c.durationFrames), 1e-9);
    for (const f of [0, 100, 160]) close(keyFactorAt(right.gainKeys, f, right.durationFrames), keyFactorAt(c.gainKeys, f + 200, c.durationFrames), 1e-9);
  });

  it('cut before / after playhead and duplicate stay valid', () => {
    const { s, id } = dipped(); const c = clipOf(s, id);
    expect(validateSnapshot(ok(cutClip(s, id, 'before', c.startFrame + 200)).snapshot).ok).toBe(true);
    expect(validateSnapshot(ok(cutClip(s, id, 'after', c.startFrame + 200)).snapshot).ok).toBe(true);
    // a copy needs room: shorten the clip first, then duplicate (it goes on its own row)
    const short = ok(trimClip(s, id, 'end', c.startFrame + 200)).snapshot; // 14초(420프레임) 프로젝트라 복사본이 들어갈 만큼 (200 + 200)
    const d = ok(duplicateClip(short, id)); expect(validateSnapshot(d.snapshot).ok).toBe(true);
    expect(clipOf(d.snapshot, d.created!).gainKeys).toEqual(clipOf(short, id).gainKeys);
  });

  it('a new fps moves the points to the same times, with points that land on one frame merged', () => {
    const { s, id } = dipped();
    const r = remapFps(s, 24).snapshot; const c = clipOf(r, id);
    expect(c.gainKeys!.map((k) => k.frame)).toEqual([96, 288]); expect(validateSnapshot(r).ok).toBe(true);
    expect(rescaleGainKeys([{ frame: 10, gain: 1 }, { frame: 11, gain: 0.5 }], 0.25, 100)).toEqual([{ frame: 3, gain: 1 }]);
  });

  it('extending the start earlier keeps every point, including one on the last frame', () => {
    const keys: GainKey[] = [{ frame: 0, gain: 0.5 }, { frame: 100, gain: 0.7 }, { frame: 300, gain: 0.2 }];
    expect(sliceGainKeys(keys, 300, -30, 300)).toEqual([{ frame: 30, gain: 0.5 }, { frame: 130, gain: 0.7 }, { frame: 330, gain: 0.2 }]);
  });

  it('at the 12-point limit a cut drops the point that changes the line least and keeps both cut points', () => {
    const keys: GainKey[] = Array.from({ length: 12 }, (_, i) => ({ frame: (i + 1) * 20, gain: i === 5 ? 0.1 : 0.5 + i * 0.01 }));
    const part = sliceGainKeys(keys, 300, 30, 290)!;
    expect(part.length).toBeLessThanOrEqual(AUDIO_KEY_CONFIG.maxPoints);
    expect(part[0]!.frame).toBe(0); expect(part.at(-1)!.frame).toBe(260);
    expect(part.some((k) => k.gain === 0.1)).toBe(true); // the dip stays, a point on the straight part goes
    expect(part.map((k) => k.frame)).toEqual([...part.map((k) => k.frame)].sort((a, b) => a - b));
  });

  it('slicing with no points, or extending the clip, adds nothing', () => {
    expect(sliceGainKeys(undefined, 100, 0, 50)).toBeUndefined();
    expect(sliceGainKeys([{ frame: 40, gain: 0.5 }], 100, 0, 150)).toEqual([{ frame: 40, gain: 0.5 }]);
  });
});

describe('saved projects', () => {
  it('a project with no volume points is the same as before, and one with points validates', () => {
    const m = withMusic(); expect(validateSnapshot(m.s).ok).toBe(true);
    expect(JSON.stringify(clipOf(m.s, m.id))).not.toContain('gainKeys');
    expect(validateSnapshot(ok(addGainKey(m.s, m.id, 60, 0.5)).snapshot).ok).toBe(true);
  });

  it('rejects points out of order, twice on a frame, past the clip, above 1, or too many', () => {
    const m = withMusic(); const dur = clipOf(m.s, m.id).durationFrames;
    const set = (keys: unknown) => ({ ...m.s, tracks: m.s.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === m.id ? { ...c, gainKeys: keys as GainKey[] } : c)) })) });
    expect(validateSnapshot(set([{ frame: 60, gain: 0.5 }, { frame: 30, gain: 0.5 }])).ok).toBe(false);
    expect(validateSnapshot(set([{ frame: 60, gain: 0.5 }, { frame: 60, gain: 0.7 }])).ok).toBe(false);
    expect(validateSnapshot(set([{ frame: dur + 1, gain: 0.5 }])).ok).toBe(false);
    expect(validateSnapshot(set([{ frame: 60, gain: 1.5 }])).ok).toBe(false);
    expect(validateSnapshot(set([{ frame: 60, gain: -0.1 }])).ok).toBe(false);
    expect(validateSnapshot(set(Array.from({ length: AUDIO_KEY_CONFIG.maxPoints + 1 }, (_, i) => ({ frame: i + 1, gain: 0.5 })))).ok).toBe(false);
    expect(validateSnapshot(set('loud')).ok).toBe(false);
    // the first and the last frame are fine
    expect(validateSnapshot(set([{ frame: 0, gain: 0.5 }, { frame: dur, gain: 0.5 }])).ok).toBe(true);
  });
});

describe('waveform peaks', () => {
  const tone = (seconds: number, rate = 1000, amp = (t: number) => (t < seconds / 2 ? 0.2 : 0.8)) => Float32Array.from({ length: seconds * rate }, (_, i) => amp(i / rate) * Math.sin(i));
  it('keeps the loudest bucket of each stretch, normalised so the loudest is 1', () => {
    const p = peaksOf([tone(10)], 1000, { count: 10 })!;
    expect(p.peaks).toHaveLength(10); expect(Math.max(...p.peaks)).toBe(1);
    expect(p.peaks[0]!).toBeLessThan(p.peaks[9]!); close(p.peaks[0]! / p.peaks[9]!, 0.25, 0.05);
    expect([p.analysedSeconds, p.fileSeconds, p.silent]).toEqual([10, 10, false]);
  });
  it('takes the louder of the channels, and says so when the file is silent', () => {
    const p = peaksOf([new Float32Array(100), Float32Array.from({ length: 100 }, () => 0.5)], 100, { count: 4 })!;
    expect(p.peaks).toEqual([1, 1, 1, 1]);
    const s = peaksOf([new Float32Array(100)], 100, { count: 4 })!; expect(s.silent).toBe(true); expect(s.peaks).toEqual([0, 0, 0, 0]);
    expect(peaksOf([], 44100)).toBeNull(); expect(peaksOf([new Float32Array(0)], 44100)).toBeNull();
  });
  it('a very long file only covers its first seconds, and the bucket count is fixed', () => {
    const p = peaksOf([new Float32Array(1000 * 200).fill(0.3)], 1000, { count: 50, maxSeconds: 90 })!;
    expect([p.analysedSeconds, p.fileSeconds, p.peaks.length]).toEqual([90, 200, 50]);
  });
  it('maps a clip column to the part of the file the clip plays — start point, repeat, and the end of a short file', () => {
    const p = peaksOf([tone(10)], 1000, { count: 10 })!;
    // a 10 s clip of a 10 s file: column i of 10 sees bucket i
    expect([0, 4, 9].map((c) => peakIndexAt(p, c, 10, { inS: 0, durS: 10, loop: true }))).toEqual([0, 4, 9]);
    // start at 5 s: the first column is bucket 5
    expect(peakIndexAt(p, 0, 10, { inS: 5, durS: 5, loop: false })).toBe(5);
    // 20 s clip, repeat: the second half is the file again; no repeat: nothing past the end
    expect(peakIndexAt(p, 15, 20, { inS: 0, durS: 20, loop: true })).toBe(5);
    expect(peakIndexAt(p, 15, 20, { inS: 0, durS: 20, loop: false })).toBeNull();
    // only the first 5 s analysed: later parts have nothing to draw
    const half = peaksOf([tone(10)], 1000, { count: 10, maxSeconds: 5 })!;
    expect(peakIndexAt(half, 8, 10, { inS: 0, durS: 10, loop: false })).toBeNull();
  });
});

describe('the volume line the timeline draws', () => {
  const clip = (extra: Partial<Clip> = {}) => ({ durationFrames: 300, audioGain: 0.8, fadeInFrames: 30, fadeOutFrames: 60, ...extra }) as Pick<Clip, 'durationFrames' | 'audioGain' | 'fadeInFrames' | 'fadeOutFrames' | 'gainKeys'>;
  it('is flat with no fades and no points, and goes through the fade corners with only fades', () => {
    expect(volumeEnvelope(clip({ fadeInFrames: 0, fadeOutFrames: 0 }))).toEqual([{ frame: 0, level: 0.8 }, { frame: 300, level: 0.8 }]);
    expect(volumeEnvelope(clip())).toEqual([{ frame: 0, level: 0 }, { frame: 30, level: 0.8 }, { frame: 240, level: 0.8 }, { frame: 300, level: 0 }]);
  });
  it('shows the same level as the sound schedule at every drawn point', () => {
    const c = clip({ gainKeys: [{ frame: 15, gain: 0.5 }, { frame: 120, gain: 0.2 }, { frame: 270, gain: 0.9 }] });
    const env = volumeEnvelope(c);
    expect(env[0]!.frame).toBe(0); expect(env.at(-1)!.frame).toBe(300);
    expect(env.map((p) => p.frame)).toEqual([...env.map((p) => p.frame)].sort((a, b) => a - b));
    const item = { durationS: 10, gain: 0.8, fadeInS: 1, fadeOutS: 2, keys: c.gainKeys!.map((k) => ({ at: k.frame / 30, gain: k.gain })) };
    for (const p of env) { close(p.level, clipGainAt(item, p.frame / 30), 1e-9); close(p.level, levelAtFrame(c, p.frame), 1e-9); }
    expect(env.length).toBeGreaterThan(5); // the fade-in that moves together with a point is cut into pieces
  });
});

describe('Quick length changes keep the volume line valid (a point near the end must not break save and export)', () => {
  /** 점이 끝에서 1초 앞과 한가운데에 있는 음악 */
  const dipped = () => { const m = withMusic(); const c = clipOf(m.s, m.id); let s = ok(addGainKey(m.s, m.id, Math.floor(c.durationFrames / 2), 0.3)).snapshot; s = ok(addGainKey(s, m.id, c.durationFrames - 30, 0.9)).snapshot; return { s, id: m.id }; };
  const valid = (r: { ok: boolean }) => { const x = r as { ok: true; snapshot: ProjectSnapshot }; expect(x.ok).toBe(true); expect(validateSnapshot(x.snapshot).ok).toBe(true); return x.snapshot; };
  it('setLength (half), setQuickSceneLength, add / duplicate / remove scene all leave a valid project, and the line follows the clip', () => {
    const { s, id } = dipped(); const first = sortedScenes(s.scenes)[0]!;
    const half = valid(setLength(s, 10));
    expect(clipOf(half, id).gainKeys!.every((k) => k.frame <= clipOf(half, id).durationFrames)).toBe(true);
    for (const r of [setQuickSceneLength(s, first.id, 2), setQuickSceneLength(s, sortedScenes(s.scenes).at(-1)!.id, 2), addQuickScene(s), duplicateQuickScene(s, first.id), removeQuickScene(s, sortedScenes(s.scenes).at(-1)!.id)]) valid(r);
    // the music clip got shorter and still has a line that ends where the clip ends
    const short = valid(setLength(s, 10)); const c = clipOf(short, id);
    expect(c.gainKeys!.at(-1)!.frame).toBeLessThanOrEqual(c.durationFrames);
  });
});
