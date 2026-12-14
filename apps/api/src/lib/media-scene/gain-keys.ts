// 음악 클립의 볼륨 점 (Fine-tune 슬라이스 D — Clip.gainKeys, 선택 필드 · 판 그대로). 순수 — 미리보기 재생 · 내보내기 믹스 · 패널 · 타임라인 줄이 같은 식을 쓴다.
// 점 = 클립 시작 기준 frame(0..길이)과 gain(0..1). gain은 클립 볼륨(audioGain)에 대한 비율이라 Volume 칸을 바꾸면 모양이 그대로 따라 커지고 작아진다.
// 선의 양 끝은 저장하지 않는다 — 처음과 끝은 gain 1이고(점이 없으면 평평한 선), 페이드(fadeInFrames · fadeOutFrames)는 따로 곱한다: 소리 크기 = audioGain × 페이드 × 점 보간
import { AUDIO_KEY_CONFIG } from '../media-ft-audio-config';
import type { Clip, GainKey, ProjectSnapshot } from './schema';
import type { OpError, OpResult } from './ops';

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
export const gainKeysOf = (c: Pick<Clip, 'gainKeys'>): GainKey[] => c.gainKeys ?? [];

/** 클립 안 frame에서의 점 보간 (0..1). 점이 없으면 1. 양 끝은 1에서 시작해 1로 끝난다 (직선) */
export function keyFactorAt(keys: readonly GainKey[] | undefined, frame: number, durationFrames: number): number {
  if (!keys?.length) return 1;
  let prevF = 0, prevG = 1;
  for (const k of keys) {
    if (frame === k.frame) return k.gain;
    if (frame < k.frame) return k.frame === prevF ? k.gain : prevG + ((k.gain - prevG) * (frame - prevF)) / (k.frame - prevF);
    prevF = k.frame; prevG = k.gain;
  }
  return durationFrames <= prevF ? prevG : prevG + ((1 - prevG) * (frame - prevF)) / (durationFrames - prevF);
}

/** 초 단위 점 (audioMix → clipGainAt · audioSchedule이 쓴다) */
export type SecondsKey = { at: number; gain: number };
export function keyFactorAtSeconds(keys: readonly SecondsKey[] | undefined, t: number, durationS: number): number {
  if (!keys?.length) return 1;
  let prevT = 0, prevG = 1;
  for (const k of keys) {
    if (t === k.at) return k.gain;
    if (t < k.at) return k.at === prevT ? k.gain : prevG + ((k.gain - prevG) * (t - prevT)) / (k.at - prevT);
    prevT = k.at; prevG = k.gain;
  }
  return durationS <= prevT ? prevG : prevG + ((1 - prevG) * (t - prevT)) / (durationS - prevT);
}

/** 점이 있는 클립에만 gainKeys를 쓴다 (없으면 필드 자체를 뺀다 — 옛 클립과 같은 모양) */
export function withGainKeys<T extends Clip>(c: T, keys: GainKey[] | undefined): T {
  const { gainKeys: _g, ...rest } = c; void _g;
  return (keys?.length ? { ...rest, gainKeys: keys } : rest) as T;
}

/**
 * 클립의 [from, to) 구간만 남길 때(나누기 · 앞뒤 자르기 · 끝을 줄이기 · 시작을 앞으로 늘리기)의 점: 구간 안의 점을 구간 시작 기준으로 옮기고,
 * 잘려 나간 쪽에 이어지던 선이 끊겨 소리가 갑자기 커지지 않게 자른 자리(0 · 끝)에 그 순간의 값을 점으로 둔다. from < 0이거나 to가 클립 끝 이상이면(늘리기) 그쪽에는 경계 점을 두지 않고, 클립 끝(frame == 길이)의 점도 그대로 옮긴다.
 * 경계 점이 더해져 한도(AUDIO_KEY_CONFIG.maxPoints)를 넘으면 경계가 아닌 점 중에서 이웃을 잇는 직선에서 가장 덜 벗어난 것부터 뺀다 — 선 모양이 가장 덜 바뀌는 순서이고, 경계 점은 늘 남는다
 */
export function sliceGainKeys(keys: readonly GainKey[] | undefined, durationFrames: number, from: number, to: number): GainKey[] | undefined {
  if (!keys?.length) return undefined;
  const len = to - from; const cutStart = from > 0; const cutEnd = to < durationFrames;
  const out: GainKey[] = [];
  if (cutStart) out.push({ frame: 0, gain: keyFactorAt(keys, from, durationFrames) });
  for (const k of keys) if (k.frame >= (cutStart ? from + 1 : from) && k.frame <= (cutEnd ? to - 1 : to)) out.push({ frame: k.frame - from, gain: k.gain });
  if (cutEnd) out.push({ frame: len, gain: keyFactorAt(keys, to, durationFrames) });
  while (out.length > AUDIO_KEY_CONFIG.maxPoints) {
    let drop = -1, least = Infinity;
    for (let i = cutStart ? 1 : 0; i < out.length - (cutEnd ? 1 : 0); i++) {
      const a = out[i - 1], b = out[i + 1], k = out[i]!;
      const line = a && b ? a.gain + ((b.gain - a.gain) * (k.frame - a.frame)) / (b.frame - a.frame) : k.gain;
      if (Math.abs(k.gain - line) < least) { least = Math.abs(k.gain - line); drop = i; }
    }
    if (drop < 0) { out.pop(); break; }
    out.splice(drop, 1);
  }
  return out;
}

/** 클립 길이가 바뀐 뒤의 클립 (앞은 그대로, 길이만 prev → next.durationFrames): 점을 새 길이에 맞춘다. 길이를 바꾸는 곳(Quick 길이 · 장면 길이 · 템플릿 · 스타일)이 같이 쓴다 */
export function withResizedKeys<T extends Clip>(prev: Pick<Clip, 'gainKeys' | 'durationFrames'>, next: T): T {
  return withGainKeys(next, sliceGainKeys(prev.gainKeys, prev.durationFrames, 0, next.durationFrames));
}

/** fps가 바뀔 때 (frame × k) — 같은 프레임으로 모인 점은 앞의 것 하나만 */
export function rescaleGainKeys(keys: readonly GainKey[] | undefined, k: number, durationFrames: number): GainKey[] | undefined {
  if (!keys?.length) return undefined;
  const out: GainKey[] = [];
  for (const x of keys) { const f = clamp(Math.round(x.frame * k), 0, durationFrames); if (!out.length || f > out[out.length - 1]!.frame) out.push({ frame: f, gain: x.gain }); }
  return out;
}

// ── 편집 (되돌리기 한 단계씩 — 부르는 쪽이 update-clip으로 넣는다. 모두 규칙을 어기면 { ok: false }) ──
const find = (s: ProjectSnapshot, clipId: string) => {
  for (const t of s.tracks) { const c = t.clips.find((x) => x.id === clipId); if (c) return { t, c }; }
  return null;
};
const put = (s: ProjectSnapshot, clipId: string, keys: GainKey[] | undefined): OpResult => {
  const at = find(s, clipId); if (!at) return { ok: false, reason: 'not-found' };
  return { ok: true, snapshot: { ...s, tracks: s.tracks.map((t) => (t === at.t ? { ...t, clips: t.clips.map((x) => (x === at.c ? withGainKeys(x, keys) : x)) } : t)) } };
};
const editable = (s: ProjectSnapshot, clipId: string): { err: OpError; c?: undefined } | { err?: undefined; c: Clip } => {
  const at = find(s, clipId); if (!at) return { err: 'not-found' };
  if (at.t.locked || at.c.locked) return { err: 'locked' };
  if (at.c.type !== 'audio') return { err: 'out-of-range' };
  return { c: at.c };
};

/** 점 더하기: frame은 클립 시작 기준, 처음 · 끝 위가 아니고 다른 점과 겹치지 않게. gain을 주지 않으면 그 자리 선의 높이 (모양은 그대로) */
export function addGainKey(s: ProjectSnapshot, clipId: string, frame: number, gain?: number): OpResult & { index?: number } {
  const e = editable(s, clipId); if (e.err) return { ok: false, reason: e.err };
  const c = e.c; const f = Math.round(frame); const keys = gainKeysOf(c);
  if (f <= 0 || f >= c.durationFrames) return { ok: false, reason: 'out-of-range' };
  if (keys.length >= AUDIO_KEY_CONFIG.maxPoints) return { ok: false, reason: 'too-long' };
  if (keys.some((k) => Math.abs(k.frame - f) < AUDIO_KEY_CONFIG.minGapFrames)) return { ok: false, reason: 'overlap' };
  const next = [...keys, { frame: f, gain: clamp(gain ?? keyFactorAt(keys, f, c.durationFrames), 0, 1) }].sort((a, b) => a.frame - b.frame);
  const r = put(s, clipId, next);
  return r.ok ? { ...r, index: next.findIndex((k) => k.frame === f) } : r;
}

/** 점 옮기기 · 크기 바꾸기: 이웃 점을 넘지 못하고(간격 minGapFrames) 처음 · 끝 위가 아니다. gain은 0..1. index는 앞에서부터 */
export function moveGainKey(s: ProjectSnapshot, clipId: string, index: number, to: { frame?: number; gain?: number }): OpResult {
  const e = editable(s, clipId); if (e.err) return { ok: false, reason: e.err };
  const c = e.c; const keys = gainKeysOf(c); const k = keys[index]; if (!k) return { ok: false, reason: 'not-found' };
  const gap = AUDIO_KEY_CONFIG.minGapFrames;
  const lo = (keys[index - 1]?.frame ?? 0) + gap - (index === 0 ? gap - 1 : 0); const hi = (keys[index + 1]?.frame ?? c.durationFrames) - gap + (index === keys.length - 1 ? gap - 1 : 0);
  const next = keys.map((x, i) => (i === index ? { frame: to.frame === undefined ? x.frame : clamp(Math.round(to.frame), Math.max(1, lo), Math.min(c.durationFrames - 1, hi)), gain: to.gain === undefined ? x.gain : clamp(to.gain, 0, 1) } : x));
  return put(s, clipId, next);
}

export function removeGainKey(s: ProjectSnapshot, clipId: string, index: number): OpResult {
  const e = editable(s, clipId); if (e.err) return { ok: false, reason: e.err };
  const keys = gainKeysOf(e.c); if (!keys[index]) return { ok: false, reason: 'not-found' };
  return put(s, clipId, keys.filter((_, i) => i !== index));
}

/** Flatten: 점을 모두 지운다 (선은 평평한 Volume 하나) */
export function flattenGainKeys(s: ProjectSnapshot, clipId: string): OpResult {
  const e = editable(s, clipId); if (e.err) return { ok: false, reason: e.err };
  return put(s, clipId, undefined);
}

/** 그리기용 한 점: 클립 시작 기준 frame의 실제 소리 크기 level (0..1 = 클립 볼륨 × 페이드 × 점) */
export type EnvelopePoint = { frame: number; level: number };

/** frame에서의 실제 소리 크기 — audioSchedule의 clipGainAt과 같은 식 (페이드는 프레임 비율, 점은 보간) */
export function levelAtFrame(c: Pick<Clip, 'durationFrames' | 'audioGain' | 'fadeInFrames' | 'fadeOutFrames' | 'gainKeys'>, frame: number): number {
  let k = 1;
  if (c.fadeInFrames > 0 && frame < c.fadeInFrames) k = Math.min(k, Math.max(0, frame) / c.fadeInFrames);
  if (c.fadeOutFrames > 0 && frame > c.durationFrames - c.fadeOutFrames) k = Math.min(k, Math.max(0, c.durationFrames - frame) / c.fadeOutFrames);
  return c.audioGain * k * keyFactorAt(c.gainKeys, frame, c.durationFrames);
}

/**
 * 타임라인 음악 줄이 그리는 볼륨 선 (꺾은선): 시작 · 페이드 끝 · 점마다 · 페이드 시작 · 끝. 페이드와 점이 같이 움직이는 구간은 소리 일정과 같은 조각 수로 나눠 굽은 곳도 같은 모양이다.
 * 점이 없고 페이드도 없으면 평평한 두 점
 */
export function volumeEnvelope(c: Pick<Clip, 'durationFrames' | 'audioGain' | 'fadeInFrames' | 'fadeOutFrames' | 'gainKeys'>): EnvelopePoint[] {
  const d = c.durationFrames;
  const marks = [...new Set([0, c.fadeInFrames, ...gainKeysOf(c).map((k) => k.frame), d - c.fadeOutFrames, d])].filter((f) => f >= 0 && f <= d).sort((a, b) => a - b);
  const out: EnvelopePoint[] = [{ frame: marks[0]!, level: levelAtFrame(c, marks[0]!) }];
  for (let i = 1; i < marks.length; i++) {
    const a = marks[i - 1]!, b = marks[i]!;
    const fading = (c.fadeInFrames > 0 && a < c.fadeInFrames) || (c.fadeOutFrames > 0 && b > d - c.fadeOutFrames);
    const moving = Math.abs(keyFactorAt(c.gainKeys, a, d) - keyFactorAt(c.gainKeys, b, d)) > 1e-9;
    const n = fading && moving ? AUDIO_KEY_CONFIG.blendSteps : 1;
    for (let j = 1; j <= n; j++) { const f = a + ((b - a) * j) / n; out.push({ frame: f, level: levelAtFrame(c, f) }); }
  }
  return out;
}
