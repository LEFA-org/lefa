// 내보내기 어림 (MLX01 "About 24 MB" · "A 20 second video usually takes 5 to 15 seconds on a recent laptop, and longer on slower devices").
// 측정이 아니라 ESTIMATE_HEURISTIC의 어림이다 — 결과에 basis: 'estimate'를 붙이고 화면도 "About"과 범위로만 말한다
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
  /** 느린 기기까지 보는 시간 어림의 위쪽 (초) — 단조 증가 · 범위의 끝 */
  renderSeconds: number;
  /** 최근 노트북에서 걸리는 시간 어림 (초) — 범위의 처음 */
  typicalSeconds: number;
  /** "usually {from} to {to} seconds on a recent laptop, longer on slower devices" 문구 키 + params (copy.ts) */
  time: { text: string; params: CopyParams };
};

export type EstimateInput = { aspect: MediaAspect; durationFrames: number; fps: number; quality: ExportQuality };

const pos = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

export function estimateExport(i: EstimateInput): ExportEstimate {
  const size = exportSize(i.aspect, i.quality);
  const fps = pos(i.fps) || 30;
  const frames = Math.round(pos(i.durationFrames));
  const mp = (size.width * size.height) / 1e6;
  const H = ESTIMATE_HEURISTIC;
  const bits = frames * size.width * size.height * H.bitsPerPixel;
  const sizeMB = Math.max(1, Math.round(bits / 8 / 1e6));
  const seconds = (k: 'typical' | 'slow') => (frames ? H.fixedSeconds[k] + (frames * mp * H.msPerMegapixelFrame[k]) / 1000 : 0);
  const typicalSeconds = seconds('typical'); const renderSeconds = seconds('slow');
  return { basis: 'estimate', size, frames, fps, seconds: frames / fps, sizeMB, renderSeconds, typicalSeconds, time: timeCopy(typicalSeconds, renderSeconds) };
}

/** 어림 시간 → 둥근 범위: 처음은 5초 단위로 가까운 값 (최소 5), 끝은 5초 단위로 올림 (처음보다 크다) */
export function timeRange(typicalSeconds: number, slowSeconds: number): { from: number; to: number } {
  const from = Math.max(5, Math.round(typicalSeconds / 5) * 5);
  return { from, to: Math.max(from + 5, Math.ceil(slowSeconds / 5) * 5) };
}
// 번역 키가 되도록 문장을 통째로 둔다 (조각을 이어 붙이지 않는다)
const TIME = 'usually {from} to {to} seconds on a recent laptop, longer on slower devices';
const NOTE = 'Keep this tab open while it works. A {seconds} second video usually takes {from} to {to} seconds on a recent laptop, and longer on slower devices.';
export function timeCopy(typicalSeconds: number, slowSeconds: number): { text: string; params: CopyParams } {
  return { text: TIME, params: timeRange(typicalSeconds, slowSeconds) };
}

/** "Made on this device" 상자 (MLX01 · MLM04). 휴대폰은 시간을 말하지 않는다 — 어림이 더 틀린다 */
export function localRenderNote(e: ExportEstimate, phone: boolean): { title: string; detail: string; params: CopyParams } {
  if (phone) return { title: 'Made on this device', detail: 'Keep this tab open while it works. It can take a few minutes on this device.', params: {} };
  return { title: 'Made on this device', detail: NOTE, params: { seconds: Math.round(e.seconds), ...timeRange(e.typicalSeconds, e.renderSeconds) } };
}
