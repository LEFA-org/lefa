// 이벤트 효과음 합성기(S8)의 순수 부분: 같은 이벤트 = 같은 파라미터 · 흔들림 폭 · 길이 · 잡음 · 눌러 주는 곡선 (Web Audio 없이)
import { describe, expect, it } from 'vitest';
import { SFX_CONFIG, SFX_KINDS, type SfxKind } from '../src/lib/media-sfx-config';
import { SFX_SYNTH } from '../../web/src/lib/media/sfx-config';
import { noiseSamples, seededRandom, softClipCurve, voiceOf } from '../../web/src/lib/media/sfx-params';

const ev = (kind: SfxKind, seed = 1234, extra: { durationS?: number } = {}) => ({ kind, gain: 0.7, pan: 0.1, seed, ...extra });

describe('media-sfx synth params', () => {
  it('is deterministic: the same event gives the same voice, a different seed shifts the pitch within the jitter', () => {
    for (const k of SFX_KINDS) expect(voiceOf(ev(k))).toEqual(voiceOf(ev(k)));
    const a = voiceOf(ev('click', 1)); const b = voiceOf(ev('click', 2));
    expect(a.tones[0]!.hz).not.toBe(b.tones[0]!.hz);
    for (const s of [1, 2, 3, 99, 12345]) {
      const hz = voiceOf(ev('click', s)).tones[0]!.hz;
      expect(hz / SFX_SYNTH.click.tone.hz).toBeGreaterThanOrEqual(1 - SFX_SYNTH.jitter - 1e-9);
      expect(hz / SFX_SYNTH.click.tone.hz).toBeLessThanOrEqual(1 + SFX_SYNTH.jitter + 1e-9);
    }
  });

  it('every kind has a voice that fits its ring length and carries the event gain and pan', () => {
    for (const k of SFX_KINDS) {
      const v = voiceOf(ev(k, 7, { durationS: 0.5 }));
      expect(v.kind).toBe(k); expect(v.gain).toBe(0.7); expect(v.pan).toBe(0.1);
      expect(v.tones.length + v.hisses.length).toBeGreaterThan(0);
      expect(v.noiseAt).toBeGreaterThanOrEqual(0); expect(v.noiseAt).toBeLessThan(1);
      for (const t of v.tones) expect(t.decayS).toBeLessThanOrEqual(v.lengthS);
      for (const h of v.hisses) expect(h.decayS ?? 0).toBeLessThanOrEqual(v.lengthS);
    }
    expect(voiceOf(ev('click')).lengthS).toBe(SFX_CONFIG.ring.click);
    expect(voiceOf(ev('final-click')).lengthS).toBe(SFX_CONFIG.ring['final-click']);
    expect(voiceOf(ev('impact')).lengthS).toBe(SFX_CONFIG.ring.impact);
  });

  it('final-click is the click plus resonant pings; impact is a falling thump; whoosh follows the transition length within its range', () => {
    const c = voiceOf(ev('click', 5)); const f = voiceOf(ev('final-click', 5));
    expect(f.tones.length).toBe(c.tones.length + SFX_SYNTH.finalClick.ping.length);
    const i = voiceOf(ev('impact'));
    expect(i.tones[0]!.toHz!).toBeLessThan(i.tones[0]!.hz);
    expect(voiceOf(ev('whoosh', 3, { durationS: 0.8 })).lengthS).toBeCloseTo(0.8, 9);
    expect(voiceOf(ev('whoosh', 3, { durationS: 0.05 })).lengthS).toBe(SFX_CONFIG.ring.whoosh.min);
    expect(voiceOf(ev('whoosh', 3, { durationS: 9 })).lengthS).toBe(SFX_CONFIG.ring.whoosh.max);
    const w = voiceOf(ev('whoosh', 3, { durationS: 0.8 })).hisses[0]!;
    expect(w.toHz!).toBeGreaterThan(w.hz); expect(w.bell).toBeTruthy();
  });

  it('noise is fixed-seed white noise in −1..1; the soft clip never passes the ceiling and is odd and monotonic', () => {
    const n = noiseSamples(4096); const m = noiseSamples(4096);
    expect(Array.from(n.slice(0, 16))).toEqual(Array.from(m.slice(0, 16)));
    expect(Math.max(...n)).toBeLessThanOrEqual(1); expect(Math.min(...n)).toBeGreaterThanOrEqual(-1);
    expect(Math.abs(n.reduce((a, b) => a + b, 0) / n.length)).toBeLessThan(0.05);
    const cv = softClipCurve(1025);
    expect(Math.max(...cv)).toBeLessThanOrEqual(SFX_SYNTH.ceiling + 1e-6);
    expect(Math.min(...cv)).toBeGreaterThanOrEqual(-SFX_SYNTH.ceiling - 1e-6);
    for (let i = 1; i < cv.length; i++) expect(cv[i]!).toBeGreaterThan(cv[i - 1]!);
    for (let i = 0; i < cv.length; i++) expect(cv[i]! + cv[cv.length - 1 - i]!).toBeCloseTo(0, 6);
    const r = seededRandom(42); const first = [r(), r(), r()]; const r2 = seededRandom(42);
    expect([r2(), r2(), r2()]).toEqual(first);
  });
});
