// Media Lab v2 편집기 Audio 패널(MLE05)의 순수 편집 + 소리 일정. 미리보기 재생과 내보내기 믹스가 같은 audioSchedule을 쓴다 —
// 음원은 클립 길이를 채울 때까지 되풀이한다 (MLE05 "It plays from 0:12 and repeats to fill 20 seconds"). 클립의 loop가 false면 한 번만 틀고 파일 끝에서 멈춘다
import { AUDIO_EDIT_CONFIG } from '../media-editor-text-config';
import { AUDIO_KEY_CONFIG } from '../media-ft-audio-config';
import { audioMix } from './evaluate';
import { keyFactorAtSeconds, type SecondsKey } from './gain-keys';
import { createClip, uniqueId, type OpResult } from './ops';
import { secondsToFrames, type ProjectSnapshot } from './schema';
import { addClipToFreeTrack } from './text-edit';

/** 음원을 놓을 자리: 재생 헤드부터 영상 끝까지. 끝 1초 안이면 처음부터 (한순간만 나는 음악을 만들지 않게) */
export function audioSpanAt(s: ProjectSnapshot, frame: number): { startFrame: number; durationFrames: number } {
  const f = Math.max(0, Math.min(s.durationFrames - 1, Math.round(frame)));
  const start = s.durationFrames - f < secondsToFrames(1, s.fps) ? 0 : f;
  return { startFrame: start, durationFrames: s.durationFrames - start };
}

/** 프로젝트 파일 중 음원 하나를 재생 헤드(frame, 없으면 처음)부터 끝까지 깐다 (스냅샷 자산에 없으면 더한다). 되돌리기 한 단계 */
export function addAudioAsset(s: ProjectSnapshot, assetId: string, frame = 0): OpResult & { clipId?: string; trackId?: string } {
  const known = s.assets.find((a) => a.id === assetId);
  if (known && known.kind !== 'audio') return { ok: false, reason: 'out-of-range' };
  const withAsset: ProjectSnapshot = known ? s : { ...s, assets: [...s.assets, { id: assetId, kind: 'audio' }] };
  const span = audioSpanAt(s, frame);
  const clip = createClip({
    id: uniqueId(withAsset, 'audio'), type: 'audio', ...span, assetId,
    audioGain: AUDIO_EDIT_CONFIG.gain, fadeOutFrames: Math.min(secondsToFrames(AUDIO_EDIT_CONFIG.fadeOutSeconds, s.fps), Math.floor(span.durationFrames / 2)),
  });
  return addClipToFreeTrack(withAsset, clip, 'Music');
}

/** 파일 안의 시작점 바꾸기 (MLE05 Trim · Start at). 영상 안의 자리와 길이는 그대로 */
export function setSourceIn(s: ProjectSnapshot, clipId: string, inFrame: number): OpResult {
  const t = s.tracks.find((x) => x.clips.some((c) => c.id === clipId)); const c = t?.clips.find((x) => x.id === clipId);
  if (!t || !c) return { ok: false, reason: 'not-found' };
  if (t.locked || c.locked) return { ok: false, reason: 'locked' };
  const i = Math.max(0, Math.round(inFrame));
  const next = { ...c, inFrame: i, outFrame: i + c.durationFrames };
  return { ok: true, snapshot: { ...s, tracks: s.tracks.map((x) => (x === t ? { ...x, clips: x.clips.map((y) => (y === c ? next : y)) } : x)) } };
}

/** "No sound": 음원 클립을 모두 뺀다 (빈 음원 트랙 · 쓰지 않는 음원 자산도). 되돌리기 한 단계 */
export function removeAllAudio(s: ProjectSnapshot): OpResult {
  const locked = s.tracks.some((t) => t.type === 'audio' && t.clips.length && (t.locked || t.clips.some((c) => c.locked)));
  if (locked) return { ok: false, reason: 'locked' };
  const tracks = s.tracks.filter((t) => t.type !== 'audio');
  const used = new Set(tracks.flatMap((t) => t.clips.map((c) => c.assetId)));
  return { ok: true, snapshot: { ...s, tracks, assets: s.assets.filter((a) => a.kind !== 'audio' || used.has(a.id)) } };
}

export type AudioPlanItem = ReturnType<typeof audioMix>[number];
/** 소리 크기 자동화: at(초, 일정 시작 기준)에 value, ramp면 앞 점에서 직선으로 */
export type GainPoint = { at: number; value: number; ramp: boolean };
export type AudioScheduleItem = {
  clipId: string; assetId: string;
  /** 일정 시작부터 이만큼 뒤에 소리를 시작 (초) */
  when: number;
  /** 파일 안의 시작점 (초, 되풀이 안으로 접은 값) */
  offset: number;
  /** 소리가 나는 길이 (초) */
  duration: number;
  /** 파일 끝에서 처음으로 되풀이한다 */
  loop: boolean;
  gains: GainPoint[];
};

/**
 * 소리가 실제로 나는 길이 (초): 되풀이하면 클립 길이 그대로, 끄면 파일 끝(fileS - 시작점)에서 멈춘다. 파일 길이를 모르면 클립 길이.
 * 패널의 "About this file" 문장 · 일정이 같이 쓴다
 */
export function audibleSeconds(p: Pick<AudioPlanItem, 'durationS' | 'offsetS' | 'loop'>, fileS = Infinity): number {
  if (p.loop || !Number.isFinite(fileS)) return p.durationS;
  return Math.max(0, Math.min(p.durationS, fileS - p.offsetS));
}

/**
 * 클립 안 t초의 소리 크기 (페이드 · 볼륨 점 — 내보내기와 미리보기가 같은 모양): 클립 볼륨 × 페이드 × 점 보간.
 * keyDurationS = 점의 끝(gain 1)이 놓이는 클립 길이 — 파일이 먼저 끝나 소리 길이가 줄어도 점의 선은 클립 길이 기준 그대로 (없으면 durationS)
 */
export function clipGainAt(p: Pick<AudioPlanItem, 'durationS' | 'gain' | 'fadeInS' | 'fadeOutS'> & { keys?: SecondsKey[]; keyDurationS?: number }, t: number): number {
  let k = 1;
  if (p.fadeInS > 0 && t < p.fadeInS) k = Math.min(k, Math.max(0, t) / p.fadeInS);
  if (p.fadeOutS > 0 && t > p.durationS - p.fadeOutS) k = Math.min(k, Math.max(0, p.durationS - t) / p.fadeOutS);
  return p.gain * k * keyFactorAtSeconds(p.keys, t, p.keyDurationS ?? p.durationS);
}

/**
 * 프로젝트 fromS초에서 재생을 시작할 때 클립 하나의 일정 (끝났으면 null). 내보내기는 fromS = 0.
 * fileS = 음원 파일 길이 (모르면 Infinity — 되풀이 없이)
 */
export function audioSchedule(item: AudioPlanItem, fromS: number, fileS = Infinity): AudioScheduleItem | null {
  // 되풀이를 끄면 파일이 끝나는 곳이 소리의 끝 (끝 페이드도 거기서)
  const p = { ...item, durationS: audibleSeconds(item, fileS), keyDurationS: item.durationS };
  const end = p.startS + p.durationS;
  if (fromS >= end - 1e-9 || p.durationS <= 1e-9) return null;
  const into = Math.max(0, fromS - p.startS);
  const when = Math.max(0, p.startS - fromS);
  const loop = item.loop && Number.isFinite(fileS) && fileS > 0;
  const raw = p.offsetS + into;
  const offset = loop ? raw % fileS : raw;
  const duration = p.durationS - into;
  const at = (t: number) => when + (t - into);
  const gains: GainPoint[] = [{ at: when, value: clipGainAt(p, into), ramp: false }];
  if (p.keys?.length) {
    // 볼륨 점이 있으면: 시작 · 점마다 · 페이드가 바뀌는 곳 · 끝을 직선으로 잇는다. 페이드와 점이 겹쳐 같이 움직이는 구간은 곱이 굽은 선이라 몇 조각으로 나눈다
    const marks = [...new Set([into, ...p.keys.map((k) => k.at), p.fadeInS, p.durationS - p.fadeOutS, p.durationS])]
      .filter((x) => x > into + 1e-9 && x < p.durationS - 1e-9).sort((a, b) => a - b);
    const times = [into, ...marks, p.durationS];
    for (let i = 1; i < times.length; i++) {
      const a = times[i - 1]!, b = times[i]!;
      const fading = (p.fadeInS > 0 && a < p.fadeInS - 1e-9) || (p.fadeOutS > 0 && b > p.durationS - p.fadeOutS + 1e-9);
      const moving = Math.abs(keyFactorAtSeconds(p.keys, a, p.keyDurationS) - keyFactorAtSeconds(p.keys, b, p.keyDurationS)) > 1e-9;
      const n = fading && moving ? AUDIO_KEY_CONFIG.blendSteps : 1;
      for (let j = 1; j <= n; j++) { const t = a + ((b - a) * j) / n; gains.push({ at: at(t), value: clipGainAt(p, t), ramp: true }); }
    }
    return { clipId: p.clipId, assetId: p.assetId, when, offset, duration, loop, gains };
  }
  // 페이드 점: 시작 · 페이드 인 끝 · 페이드 아웃 시작 · 끝 (지난 점은 빼고, 지금 크기에서 시작)
  if (p.fadeInS > 0 && into < p.fadeInS) gains.push({ at: at(Math.min(p.fadeInS, p.durationS)), value: clipGainAt(p, p.fadeInS), ramp: true });
  const outStart = p.durationS - p.fadeOutS;
  if (p.fadeOutS > 0) {
    if (into < outStart) gains.push({ at: at(outStart), value: clipGainAt(p, outStart), ramp: false });
    gains.push({ at: at(p.durationS), value: 0, ramp: true });
  }
  return { clipId: p.clipId, assetId: p.assetId, when, offset, duration, loop, gains };
}

/** 스냅샷 전체의 일정 (fileS: 음원 id → 파일 길이 초) */
export function projectAudioSchedule(s: ProjectSnapshot, fromS: number, fileS: (assetId: string) => number | undefined): AudioScheduleItem[] {
  return audioMix(s).map((p) => audioSchedule(p, fromS, fileS(p.assetId) ?? Infinity)).filter((x): x is AudioScheduleItem => !!x);
}
