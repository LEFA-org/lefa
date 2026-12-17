// 이벤트 효과음 합성의 순수 부분 (S8): 이벤트 하나 → 합성 파라미터, 고정 seed 잡음, 눌러 주는 곡선. Web Audio를 쓰지 않아 단위 테스트로 값을 직접 본다 (apps/api/test/media-sfx-synth).
// 같은 이벤트 = 같은 파라미터 (seed는 이벤트에서 와서 프레임에서만 정해진다) — 미리보기와 내보내기가 같은 소리를 낸다
import type { AudioEvent } from '@api/lib/media-scene/audio-events';
import { SFX_CONFIG, type SfxKind } from '@api/lib/media-sfx-config';
import { SFX_SYNTH as C } from './sfx-config';

/** [0, 1) 난수 (mulberry32) — 잡음 · 흔들림이 모두 이것 */
export function seededRandom(seed: number): () => number {
  let t = seed >>> 0;
  return () => { t = (t + 0x6d2b79f5) >>> 0; let r = Math.imul(t ^ (t >>> 15), t | 1); r ^= r + Math.imul(r ^ (r >>> 7), r | 61); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}

/** 흰 잡음 (−1..1) — 고정 seed라 늘 같다 */
export function noiseSamples(length: number, seed: number = C.noiseSeed): Float32Array<ArrayBuffer> {
  const r = seededRandom(seed); const out = new Float32Array(length);
  for (let i = 0; i < length; i++) out[i] = r() * 2 - 1;
  return out;
}

/** 눌러 주는 곡선: 입력 −1..1 → 위 한계(ceiling)를 넘지 않는 부드러운 포화 (원점에서 단조 증가 · 좌우 대칭) */
export function softClipCurve(points = 2048, ceiling: number = C.ceiling, drive: number = C.drive): Float32Array<ArrayBuffer> {
  const out = new Float32Array(points);
  for (let i = 0; i < points; i++) { const x = (i / (points - 1)) * 2 - 1; out[i] = ceiling * Math.tanh(x * drive); }
  return out;
}

export type Tone = { hz: number; toHz?: number; sweepS?: number; decayS: number; level: number; type: OscillatorType };
export type Hiss = { filter: 'highpass' | 'lowpass' | 'bandpass'; hz: number; toHz?: number; q?: number; decayS?: number; /** 종 모양(휙) — 있으면 길이 안에서 peakAt 지점에 정점 */ bell?: { peakAt: number }; level: number };
/** 소리 하나의 합성 파라미터. startS = 이벤트 시각에 더하는 어긋남 (없음), lengthS = 소리가 울리는 길이, noiseAt = 잡음 조각 안의 시작 비율 (0..1) */
export type Voice = { kind: SfxKind; lengthS: number; gain: number; pan: number; tones: Tone[]; hisses: Hiss[]; noiseAt: number };

/** 이벤트 → 합성 파라미터 (순수). 주파수 · 길이는 seed로 ±jitter, 세기는 이벤트 gain */
export function voiceOf(e: Pick<AudioEvent, 'kind' | 'gain' | 'pan' | 'seed' | 'durationS'>): Voice {
  const r = seededRandom(e.seed);
  const j = () => 1 + (r() * 2 - 1) * C.jitter;
  const noiseAt = r();
  const click = (boost: number): { tones: Tone[]; hisses: Hiss[] } => ({
    hisses: [{ filter: 'highpass', hz: C.click.noise.highpassHz * j(), decayS: C.click.noise.decayS, level: C.click.noise.level * boost }],
    tones: [
      { hz: C.click.tone.hz * j(), decayS: C.click.tone.decayS, level: C.click.tone.level * boost, type: 'sine' },
      { hz: C.click.tone.hz * C.click.tone.partial * j(), decayS: C.click.tone.decayS * 0.6, level: C.click.tone.partialLevel * boost, type: 'sine' },
      { hz: C.click.body.hz * j(), decayS: C.click.body.decayS, level: C.click.body.level * boost, type: 'triangle' },
    ],
  });
  const base = { kind: e.kind, gain: e.gain, pan: e.pan, noiseAt };
  switch (e.kind) {
    case 'click': return { ...base, lengthS: SFX_CONFIG.ring.click, ...click(1) };
    case 'final-click': {
      const c = click(1);
      return { ...base, lengthS: SFX_CONFIG.ring['final-click'], hisses: c.hisses, tones: [...c.tones, ...C.finalClick.ping.map((p): Tone => ({ hz: p.hz * j(), decayS: p.decayS, level: p.level, type: 'sine' }))] };
    }
    case 'impact': {
      const t = C.impact.thump;
      return {
        ...base, lengthS: SFX_CONFIG.ring.impact,
        tones: [{ hz: t.fromHz * j(), toHz: t.toHz * j(), sweepS: t.sweepS, decayS: t.decayS, level: t.level, type: 'sine' }],
        hisses: [
          { filter: 'lowpass', hz: C.impact.tail.lowpassFromHz, toHz: C.impact.tail.lowpassToHz, decayS: C.impact.tail.decayS, level: C.impact.tail.level },
          { filter: 'highpass', hz: C.impact.snap.highpassHz * j(), decayS: C.impact.snap.decayS, level: C.impact.snap.level },
        ],
      };
    }
    case 'whoosh': {
      const len = Math.min(SFX_CONFIG.ring.whoosh.max, Math.max(SFX_CONFIG.ring.whoosh.min, e.durationS ?? SFX_CONFIG.ring.whoosh.min));
      return { ...base, lengthS: len, tones: [], hisses: [{ filter: 'bandpass', hz: C.whoosh.fromHz * j(), toHz: C.whoosh.toHz * j(), q: C.whoosh.q, bell: { peakAt: C.whoosh.peakAt }, level: C.whoosh.level }] };
    }
  }
}
