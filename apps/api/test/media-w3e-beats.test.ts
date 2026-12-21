// ML-109 비트 마커: 합성 클릭 음원(여러 BPM)에서 비트 찾기 · 저장 모양 검증 · 타임라인 비트 프레임(되풀이 포함) · "Cut to the beat" 한도 (DB 없음)
import { describe, expect, it } from 'vitest';
import { SCENE_LIMITS } from '../src/lib/media-scene/schema';
import { beatSteps, detectBeats } from '../src/lib/media-scene/beat-detect';
import { BEAT_CONFIG, beatSnapFrames, clipBeatFrames, cutToBeat, parseAudioBeats, type AudioBeats } from '../src/lib/media-scene/beats';
import { createClip, createTrack, emptySnapshot, editMinSceneFrames, setSceneDuration, addScene, validateSnapshot, type ProjectSnapshot } from '../src/lib/media-scene';
import { rng } from './media-scene-fixture';

const opts = { minBpm: BEAT_CONFIG.minBpm, maxBpm: BEAT_CONFIG.maxBpm };

/** 클릭 음원: offset초부터 bpm으로 짧은 1 kHz 소리 (지수 감쇠) + 아주 작은 잡음 */
function clicks(bpm: number, seconds: number, o: { rate?: number; offset?: number; gain?: number; accent?: number } = {}): { samples: Float32Array; rate: number; times: number[] } {
  const rate = o.rate ?? 44100; const offset = o.offset ?? 0.25; const g = o.gain ?? 0.8;
  const samples = new Float32Array(Math.round(seconds * rate)); const r = rng(7);
  for (let i = 0; i < samples.length; i++) samples[i] = (r() - 0.5) * 0.002;
  const times: number[] = [];
  for (let k = 0; ; k++) {
    const t0 = offset + (k * 60) / bpm; if (t0 > seconds - 0.1) break;
    times.push(t0);
    const start = Math.round(t0 * rate); const amp = g * (o.accent && k % 4 === 0 ? 1 : (o.accent ?? 1));
    for (let i = 0; i < rate * 0.03 && start + i < samples.length; i++) samples[start + i]! += amp * Math.sin((2 * Math.PI * 1000 * i) / rate) * Math.exp(-i / (rate * 0.006));
  }
  return { samples, rate, times };
}

describe('beat detection (synthetic click tracks)', () => {
  for (const bpm of [60, 90, 100, 120, 128, 150, 174]) {
    it(`finds ${bpm} BPM and every click within 15 ms`, () => {
      const { samples, rate, times } = clicks(bpm, 20);
      const r = detectBeats(samples, rate, opts)!;
      expect(r).not.toBeNull();
      expect(Math.abs(r.bpm - bpm)).toBeLessThanOrEqual(1);
      expect(r.beats.length).toBe(times.length);
      r.beats.forEach((b, i) => expect(Math.abs(b - times[i]!), `beat ${i}`).toBeLessThan(0.015));
    });
  }

  it('is deterministic, does not depend on loudness, and works at 48 kHz', () => {
    const a = clicks(112, 15); const quiet = a.samples.map((v) => v * 0.1);
    const ra = detectBeats(a.samples, a.rate, opts); expect(ra).toEqual(detectBeats(a.samples, a.rate, opts));
    expect(detectBeats(quiet, a.rate, opts)).toEqual(ra);
    const soft = clicks(112, 15, { gain: 0.1 }); // 잡음은 그대로, 클릭만 작게
    detectBeats(soft.samples, soft.rate, opts)!.beats.forEach((x, i) => expect(Math.abs(x - soft.times[i]!)).toBeLessThan(0.015));
    const c = clicks(112, 15, { rate: 48000 }); const rc = detectBeats(c.samples, c.rate, opts)!;
    expect(Math.abs(rc.bpm - 112)).toBeLessThanOrEqual(1);
    rc.beats.forEach((x, i) => expect(Math.abs(x - c.times[i]!)).toBeLessThan(0.015));
  });

  it('accented bars do not halve the tempo', () => {
    const { samples, rate } = clicks(120, 16, { accent: 0.4 });
    expect(Math.abs(detectBeats(samples, rate, opts)!.bpm - 120)).toBeLessThanOrEqual(1);
  });

  it('leaves silence alone: nothing for silence or very short audio, no beats in a quiet tail', () => {
    expect(detectBeats(new Float32Array(44100 * 5), 44100, opts)).toBeNull();
    expect(detectBeats(clicks(120, 1.5).samples, 44100, opts)).toBeNull();
    const { samples, rate } = clicks(120, 10);
    const padded = new Float32Array(samples.length + rate * 4); padded.set(samples);
    const r = detectBeats(padded, rate, opts)!;
    expect(r.beats[r.beats.length - 1]!).toBeLessThan(10);
  });

  it('reports progress from 0 to 1 while it works', () => {
    const { samples, rate } = clicks(100, 12);
    const g = beatSteps(samples, rate, opts); const seen: number[] = [];
    for (let s = g.next(); !s.done; s = g.next()) seen.push(s.value);
    expect(seen.length).toBeGreaterThan(3);
    expect(seen.every((v, i) => v >= 0 && v <= 1 && (i === 0 || v >= seen[i - 1]!))).toBe(true);
    expect(seen[seen.length - 1]).toBe(1);
  });
});

describe('stored beats', () => {
  const ok: AudioBeats = { v: 1, bpm: 120, beats: [0.25, 0.75, 1.25], analysedSeconds: 20, fileSeconds: 20 };
  it('accepts the stored shape and refuses anything else', () => {
    expect(parseAudioBeats(ok)).toEqual(ok);
    expect(parseAudioBeats({ ...ok, fileSeconds: null })).toEqual({ ...ok, fileSeconds: null });
    for (const bad of [null, 'x', { ...ok, v: 2 }, { ...ok, bpm: 20 }, { ...ok, bpm: 900 }, { ...ok, beats: [1, 0.5] }, { ...ok, beats: [1, 1] }, { ...ok, beats: [-1] },
      { ...ok, beats: [0.5, 25] }, { ...ok, beats: 'x' }, { ...ok, analysedSeconds: 0 }, { ...ok, analysedSeconds: BEAT_CONFIG.analyseSeconds + 5 },
      { ...ok, fileSeconds: -1 }, { ...ok, beats: Array.from({ length: BEAT_CONFIG.maxBeats + 1 }, (_, i) => i * 0.01) }, { ...ok, beats: [0.5, Number.NaN] }, { ...ok, extra: 1 }]) {
      expect(parseAudioBeats(bad), JSON.stringify(bad)?.slice(0, 80)).toBeNull();
    }
  });
});

/** 10초 · 30fps · 장면 둘(4초 + 6초) · 음원 클립 하나 */
function withMusic(clip: Partial<Parameters<typeof createClip>[0]> = {}): ProjectSnapshot {
  let s = emptySnapshot({ aspect: '9:16', fps: 30, seconds: 4 });
  const a = addScene(s, { durationFrames: 180 }); s = a.ok ? a.snapshot : s;
  s = { ...s, assets: [{ id: 'song', kind: 'audio' }], tracks: [createTrack({ id: 'mus', type: 'audio', clips: [createClip({ id: 'c1', type: 'audio', startFrame: 0, durationFrames: s.durationFrames, assetId: 'song', ...clip })] })] };
  return s;
}

describe('beats on the timeline', () => {
  const beats = (list: number[], o: Partial<AudioBeats> = {}): AudioBeats => ({ v: 1, bpm: 120, beats: list, analysedSeconds: 30, fileSeconds: 30, ...o });

  it('maps file seconds to project frames through the clip start and its start point in the file', () => {
    const s = withMusic({ startFrame: 30, durationFrames: 120, inFrame: 15, outFrame: 135 });
    // 파일 0.5초 = 클립 안 0초 = 30 프레임; 1초 → 45; 4.5초 → 150은 클립 밖
    expect(clipBeatFrames(s, { song: beats([0.25, 0.5, 1, 2, 4.5]) })).toEqual({ c1: [30, 45, 75] });
    expect(clipBeatFrames(s, {})).toEqual({});
  });

  it('repeats the beats when the clip loops a short file, and not when looping is off or the file was not fully analysed', () => {
    const s = withMusic({ durationFrames: 300 });
    expect(clipBeatFrames(s, { song: beats([0, 1], { fileSeconds: 2, analysedSeconds: 2 }) }).c1).toEqual([0, 30, 60, 90, 120, 150, 180, 210, 240, 270]);
    expect(clipBeatFrames(withMusic({ durationFrames: 300, loop: false }), { song: beats([0, 1], { fileSeconds: 2, analysedSeconds: 2 }) }).c1).toEqual([0, 30]);
    expect(clipBeatFrames(s, { song: beats([0, 1], { fileSeconds: 60, analysedSeconds: 2 }) }).c1).toEqual([0, 30]);
  });

  it('hidden music rows give no snap points; snap points are sorted and unique', () => {
    const s = withMusic();
    expect(clipBeatFrames({ ...s, tracks: s.tracks.map((t) => ({ ...t, hidden: true })) }, { song: beats([1]) })).toEqual({});
    expect(beatSnapFrames({ a: [30, 60], b: [45, 30] })).toEqual([30, 45, 60]);
  });
});

describe('cut to the beat', () => {
  const fps = 30;
  it('moves each scene end to the nearest beat and keeps the project valid', () => {
    const s = withMusic(); // 장면 끝: 120 · 300
    const r = cutToBeat(s, [0, 25, 50, 75, 100, 125, 150, 175, 200, 225, 250, 275, 296]);
    expect(r.ok).toBe(true); if (!r.ok) return;
    expect(r.snapshot.scenes.map((x) => [x.startFrame, x.durationFrames])).toEqual([[0, 125], [125, 171]]);
    expect(r.moved).toBe(2);
    expect(validateSnapshot(r.snapshot).ok).toBe(true);
    // 음악 클립은 새 끝에 맞춰 잘린다
    expect(r.snapshot.tracks[0]!.clips[0]!.durationFrames).toBe(296);
  });

  it('never shifts an edge more than the limit, never makes a scene shorter than the minimum, never goes past the longest video', () => {
    const s = withMusic();
    const far = BEAT_CONFIG.cutMaxShiftSeconds * fps + 2;
    const r1 = cutToBeat(s, [120 + far, 300 - far]);
    expect(r1).toEqual({ ok: false, reason: 'no-beats-near' });
    // 첫 장면을 1초 밑으로 만드는 비트는 쓰지 않는다
    let short = withMusic(); const d = setSceneDuration(short, short.scenes[0]!.id, editMinSceneFrames(fps) + 3); short = d.ok ? d.snapshot : short;
    const r2 = cutToBeat(short, [editMinSceneFrames(fps) - 5]);
    expect(r2.ok).toBe(false);
    // 가장 긴 영상(한도)의 끝은 늘리지 않는다
    const limit = SCENE_LIMITS.maxTotalSeconds * fps;
    let long = emptySnapshot({ aspect: '9:16', fps, seconds: SCENE_LIMITS.maxTotalSeconds });
    long = { ...long };
    const r3 = cutToBeat(long, [limit + 5]);
    expect(r3.ok).toBe(false);
    const r4 = cutToBeat(long, [limit - 5]);
    expect(r4.ok && r4.snapshot.durationFrames).toBe(limit - 5);
  });

  it('does not make the whole video shorter than the minimum length', () => {
    const s = emptySnapshot({ aspect: '9:16', fps, seconds: 3 });
    expect(cutToBeat(s, [80]).ok).toBe(false);
    expect(cutToBeat(s, [100]).ok && (cutToBeat(s, [100]) as { snapshot: ProjectSnapshot }).snapshot.durationFrames).toBe(100);
  });

  it('is one pure step: the input snapshot is untouched and the same input gives the same output', () => {
    const s = withMusic(); const copy = JSON.parse(JSON.stringify(s));
    const a = cutToBeat(s, [0, 117, 290]); const b = cutToBeat(s, [0, 117, 290]);
    expect(a).toEqual(b); expect(s).toEqual(copy);
    expect(cutToBeat(s, []).ok).toBe(false);
  });
});
