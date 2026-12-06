// 내보내기 어림 (MLX01 "About 24 MB" · "A 20 second video takes about 1½ minutes on a recent laptop").
// 측정이 아니라 ESTIMATE_HEURISTIC의 어림이다 — 결과에 basis: 'estimate'를 붙이고 화면도 "About"으로만 말한다
import type { MediaAspect } from '../media-config';
import type { Size } from '../media-layout';
import type { CopyParams } from './copy';
import { ESTIMATE_HEURISTIC, exportSize, type ExportQuality } from './config';

export type ExportEstimate = {
  basis: 'estimate';
  size: Size;
  frames: number;
  fps: number;
  /** 길이 (초) */
  seconds: number;
  /** 파일 크기 어림 (MB, 1 이상 정수) */
  sizeMB: number;
  /** 최근 노트북에서 걸리는 시간 어림 (초) */
  renderSeconds: number;
  /** "about {n} seconds on a recent laptop" 같은 문구 키 + params (copy.ts) */
  time: { text: string; params: CopyParams };
};

export type EstimateInput = { aspect: MediaAspect; durationFrames: number; fps: number; quality: ExportQuality };

const pos = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

export function estimateExport(i: EstimateInput): ExportEstimate {
  const size = exportSize(i.aspect, i.quality);
  const fps = pos(i.fps) || 30;
  const frames = Math.round(pos(i.durationFrames));
  const mp = (size.width * size.height) / 1e6;
  const bits = frames * size.width * size.height * ESTIMATE_HEURISTIC.bitsPerPixel;
  const sizeMB = Math.max(1, Math.round(bits / 8 / 1e6));
  const renderSeconds = frames ? ESTIMATE_HEURISTIC.fixedSeconds + (frames * mp * ESTIMATE_HEURISTIC.msPerMegapixelFrame) / 1000 : 0;
  return { basis: 'estimate', size, frames, fps, seconds: frames / fps, sizeMB, renderSeconds, time: timeCopy(renderSeconds) };
}

type TimeBucket = 'seconds' | 'minute' | 'minute_half' | 'minutes';
/** 어림 시간 → 둥근 값. 1분 안은 5초(30초 넘으면 10초) 단위로 올림, 2분 안은 1 · 1½, 그 위는 분 */
function bucket(sec: number): { b: TimeBucket; n: number } {
  if (sec < 60) { const step = sec < 30 ? 5 : 10; return { b: 'seconds', n: Math.max(5, Math.ceil(sec / step) * step) }; }
  if (sec < 75) return { b: 'minute', n: 1 };
  if (sec < 120) return { b: 'minute_half', n: 1.5 };
  return { b: 'minutes', n: Math.round(sec / 60) };
}
// 번역 키가 되도록 문장을 통째로 둔다 (조각을 이어 붙이지 않는다)
const TIME: Record<TimeBucket, string> = {
  seconds: 'about {n} seconds on a recent laptop', minute: 'about a minute on a recent laptop',
  minute_half: 'about 1½ minutes on a recent laptop', minutes: 'about {n} minutes on a recent laptop',
};
const NOTE: Record<TimeBucket, string> = {
  seconds: 'Keep this tab open while it works. A {seconds} second video takes about {n} seconds on a recent laptop.',
  minute: 'Keep this tab open while it works. A {seconds} second video takes about a minute on a recent laptop.',
  minute_half: 'Keep this tab open while it works. A {seconds} second video takes about 1½ minutes on a recent laptop.',
  minutes: 'Keep this tab open while it works. A {seconds} second video takes about {n} minutes on a recent laptop.',
};
export function timeCopy(sec: number): { text: string; params: CopyParams } {
  const { b, n } = bucket(sec);
  return { text: TIME[b], params: b === 'seconds' || b === 'minutes' ? { n } : {} };
}

/** "Made on this device" 상자 (MLX01 · MLM04). 휴대폰은 시간을 말하지 않는다 — 어림이 더 틀린다 */
export function localRenderNote(e: ExportEstimate, phone: boolean): { title: string; detail: string; params: CopyParams } {
  if (phone) return { title: 'Made on this device', detail: 'Keep this tab open while it works. It can take a few minutes on this device.', params: {} };
  const { b, n } = bucket(e.renderSeconds);
  return { title: 'Made on this device', detail: NOTE[b], params: { seconds: Math.round(e.seconds), ...(b === 'seconds' || b === 'minutes' ? { n } : {}) } };
}
