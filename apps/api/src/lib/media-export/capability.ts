// 이 브라우저가 무엇을 만들 수 있는지 (ML-026 "코덱/브라우저 capability 검사 필수" · MLX02 · MLM04 · MLST "Browser can't make the video").
// 순수한 부분만 여기 둔다: probeCapability는 전역 대신 넘겨받은 env만 읽고, decideCapability는 조사 결과 → 결론.
// 웹의 lib/media/capability.ts가 진짜 전역(VideoEncoder · MediaRecorder · navigator · WebGL2)과 mediabunny 검사를 넘긴다 — 테스트는 가짜를 넘긴다
import type { MediaAspect } from '../media-config';
import { exportSize, type ExportQuality } from './config';
import type { Size } from '../media-layout';

export type EncodeCodec = 'avc' | 'vp9' | 'vp8';
/** 음원 코덱 (mediabunny 이름). 영상 상자마다 넣을 수 있는 것을 이 순서로 고른다 — web lib/media/scene-render가 같은 순서로 인코딩한다 */
export type AudioEncodeCodec = 'aac' | 'opus' | 'vorbis';
export const AUDIO_CODEC_ORDER: Record<'mp4' | 'webm', AudioEncodeCodec[]> = { mp4: ['aac', 'opus'], webm: ['opus', 'vorbis'] };
export type CapabilityReason =
  | 'no_webcodecs' | 'no_avc' | 'no_avc_1080p' | 'no_mp4_mux' | 'no_webm'
  | 'no_webgl2' | 'low_memory' | 'mobile';

export type ExportCapability = {
  mp4: { max: ExportQuality | 'none' };
  /** WebM으로는 만들 수 있다 (WebCodecs VP9/VP8) */
  webm: boolean;
  /** 이미지 한 장은 늘 된다 (WebGL2가 없으면 reasons에 no_webgl2 — 그래도 사진 · 글자만의 스틸은 된다) */
  still: true;
  /** 휴대폰 · 태블릿 — 문구가 "This device"가 된다 (iPad도 들어가서 "phone"이라고 하지 않는다) */
  mobile: boolean;
  /** 음악을 그 형식의 영상에 넣을 수 있는지 (WebCodecs AudioEncoder — Safari 26 전에는 없다). 음악을 쓰는 프로젝트만 본다 */
  audio: { mp4: boolean; webm: boolean };
  reasons: CapabilityReason[];
};

/** 조사 결과 (사실만). decideCapability가 결론을 낸다 */
export type CapabilityProbe = {
  webCodecs: boolean;
  /** H.264를 이 크기로 인코딩할 수 있는지 */
  avc: Record<ExportQuality, boolean>;
  /** MP4로 묶을 수 있는지 (mediabunny를 불러올 수 있는지) */
  mp4Mux: boolean;
  /** WebCodecs로 VP9 · VP8을 (720p 이상) 인코딩할 수 있는지 */
  webmEncode: boolean;
  /** MediaRecorder로 캔버스를 WebM으로 녹화할 수 있는지 (사실만 — v2 내보내기는 이 길을 쓰지 않아 결론에 넣지 않는다) */
  recorderWebm: boolean;
  /** WebCodecs AudioEncoder로 그 상자의 음원 코덱(AUDIO_CODEC_ORDER 중 하나)을 인코딩할 수 있는지. MediaRecorder 소리는 v2가 쓰지 않는다 */
  audioEncode: { mp4: boolean; webm: boolean };
  webgl2: boolean;
  /** navigator.deviceMemory (GB, Chrome 계열만). 모르면 null */
  deviceMemoryGB: number | null;
  mobile: boolean;
};

/** 이보다 메모리가 적다고 알리는 기기는 1080p를 맡기지 않는다 (RENDER_OOM). TBD — 스파이크에서 1080p 영상의 브라우저 RSS ≈ 0.8 ~ 2.5GB */
export const LOW_MEMORY_GB = 2;

export function decideCapability(p: CapabilityProbe): ExportCapability {
  const reasons: CapabilityReason[] = [];
  let max: ExportQuality | 'none' = 'none';
  if (!p.webgl2) reasons.push('no_webgl2');
  if (!p.webCodecs) reasons.push('no_webcodecs');
  else if (!p.mp4Mux) reasons.push('no_mp4_mux');
  else if (p.avc['1080p']) max = '1080p';
  else if (p.avc['720p']) { max = '720p'; reasons.push('no_avc_1080p'); }
  else reasons.push('no_avc');
  // 3D를 그릴 수 없으면 영상은 없다
  if (!p.webgl2) max = 'none';
  if (max === '1080p' && p.mobile) { max = p.avc['720p'] ? '720p' : 'none'; reasons.push('mobile'); }
  if (max === '1080p' && p.deviceMemoryGB !== null && p.deviceMemoryGB < LOW_MEMORY_GB) { max = p.avc['720p'] ? '720p' : 'none'; reasons.push('low_memory'); }
  // v2 내보내기(web lib/media/scene-render)는 WebCodecs로만 인코딩한다 — MediaRecorder 실시간 녹화(recorderWebm)로는 만들지 않으므로 WebM이 된다고 하지 않는다
  const webm = p.webgl2 && p.webCodecs && p.webmEncode;
  if (!webm) reasons.push('no_webm');
  // 음악은 영상을 만들 수 있는 상자에만 (소리만 넣을 수 있어도 영상이 없으면 소용없다)
  const audio = { mp4: max !== 'none' && p.audioEncode.mp4, webm: webm && p.audioEncode.webm };
  return { mp4: { max }, webm, still: true, mobile: p.mobile, audio, reasons };
}

// ── 조사: 전역 대신 env를 받는다
type EncoderLike = { isConfigSupported(c: { codec: string; width: number; height: number; bitrate?: number; framerate?: number }): Promise<{ supported?: boolean }> };
type AudioEncoderLike = { isConfigSupported(c: { codec: string; sampleRate: number; numberOfChannels: number; bitrate?: number }): Promise<{ supported?: boolean }> };
export type CapabilityEnv = {
  VideoEncoder?: EncoderLike;
  MediaRecorder?: { isTypeSupported(type: string): boolean };
  /** HTMLCanvasElement.prototype.captureStream이 있는지 */
  canvasCaptureStream?: boolean;
  /** WebGL2 문맥을 만들 수 있는지 (웹은 캔버스를 하나 만들어 본다) */
  webgl2?: () => boolean;
  navigator?: { userAgent?: string; maxTouchPoints?: number; deviceMemory?: number; userAgentData?: { mobile?: boolean } };
  /** MP4 묶기(mediabunny)를 불러올 수 있는지. 없으면 된다고 본다 */
  mp4Mux?: () => Promise<boolean>;
  /** 코덱 · 크기 검사. 웹은 mediabunny의 canEncodeVideo(지금 영상 만들기와 같은 검사)를 넘긴다. 없으면 VideoEncoder.isConfigSupported를 직접 */
  canEncode?: (codec: EncodeCodec, size: Size) => Promise<boolean>;
  AudioEncoder?: AudioEncoderLike;
  /** 음원 코덱 검사. 웹은 mediabunny의 canEncodeAudio(내보내기와 같은 검사 — 2채널 48 kHz)를 넘긴다. 없으면 AudioEncoder.isConfigSupported를 직접 */
  canEncodeAudio?: (codec: AudioEncodeCodec) => Promise<boolean>;
};

/** VideoEncoder.isConfigSupported에 넘길 코덱 문자열 — canEncode가 없을 때만 (H.264 High 4.0은 1080×1920까지) */
const CODEC_STRING: Record<EncodeCodec, string> = { avc: 'avc1.640028', vp9: 'vp09.00.40.08', vp8: 'vp8' };
const AUDIO_CODEC_STRING: Record<AudioEncodeCodec, string> = { aac: 'mp4a.40.2', opus: 'opus', vorbis: 'vorbis' };

/** 내보내기 전에 미리 알리는 한 줄 (막지 않는다): 휴대폰 · 태블릿은 늘 720p까지 (decideCapability) — 새 프로젝트 마지막 단계도 이 문장을 쓴다 */
export const DEVICE_720P_NOTE = 'This device can make videos up to 720p.';
/** 영상이 720p까지만 될 때의 한 줄. 휴대폰 · 태블릿 · 메모리가 적은 기기는 "This device", 그 밖은 브라우저 탓이라 "This browser". 1080p가 되거나 영상이 아예 안 되면 null (그때는 확인 목록이 말한다) */
export function maxQualityNote(c: ExportCapability): string | null {
  if (c.mp4.max !== '720p') return null;
  return c.mobile || c.reasons.includes('low_memory') ? DEVICE_720P_NOTE : 'This browser can make videos up to 720p.';
}

/** 휴대폰 · 태블릿인지: UA-CH가 있으면 그것, 없으면 UA. 터치되는 "Macintosh"는 iPadOS */
export function isMobile(nav: CapabilityEnv['navigator']): boolean {
  if (!nav) return false;
  if (typeof nav.userAgentData?.mobile === 'boolean' && nav.userAgentData.mobile) return true;
  const ua = nav.userAgent ?? '';
  if (/Android|iPhone|iPad|iPod|Mobile|Silk|Kindle/i.test(ua)) return true;
  return /Macintosh/.test(ua) && (nav.maxTouchPoints ?? 0) > 1;
}

/** env를 조사한다. 검사가 던지면 "안 된다"로 */
export async function probeCapability(env: CapabilityEnv, aspect: MediaAspect = '9:16'): Promise<CapabilityProbe> {
  const webCodecs = !!env.VideoEncoder;
  const can = async (codec: EncodeCodec, size: Size): Promise<boolean> => {
    if (!webCodecs) return false;
    try {
      if (env.canEncode) return await env.canEncode(codec, size);
      const r = await env.VideoEncoder!.isConfigSupported({ codec: CODEC_STRING[codec], width: size.width, height: size.height, bitrate: 8_000_000, framerate: 30 });
      return r?.supported === true;
    } catch { return false; }
  };
  const hi = exportSize(aspect, '1080p'), lo = exportSize(aspect, '720p');
  const [avc1080, avc720, vp9, vp8, mp4Mux] = await Promise.all([
    can('avc', hi), can('avc', lo), can('vp9', lo), can('vp8', lo),
    // MP4 묶기는 우리가 싣는 JS(mediabunny)라 검사를 넘기지 않으면 된다고 본다 — 웹은 그 조각을 불러와 본다
    !webCodecs ? Promise.resolve(false) : env.mp4Mux ? env.mp4Mux().catch(() => false) : Promise.resolve(true),
  ]);
  // 음원: AudioEncoder가 없으면 (Safari 26 전) 어느 상자에도 음악을 넣을 수 없다
  const canAudio = async (codec: AudioEncodeCodec): Promise<boolean> => {
    if (!env.AudioEncoder && !env.canEncodeAudio) return false;
    try {
      if (env.canEncodeAudio) return await env.canEncodeAudio(codec);
      const r = await env.AudioEncoder!.isConfigSupported({ codec: AUDIO_CODEC_STRING[codec], sampleRate: 48000, numberOfChannels: 2 });
      return r?.supported === true;
    } catch { return false; }
  };
  const anyOf = async (list: AudioEncodeCodec[]) => (await Promise.all(list.map(canAudio))).some(Boolean);
  const [audioMp4, audioWebm] = await Promise.all([anyOf(AUDIO_CODEC_ORDER.mp4), anyOf(AUDIO_CODEC_ORDER.webm)]);
  let recorderWebm = false;
  try { recorderWebm = !!env.MediaRecorder?.isTypeSupported('video/webm') && env.canvasCaptureStream === true; } catch { /* 없음 */ }
  let webgl2 = false;
  try { webgl2 = env.webgl2 ? env.webgl2() : false; } catch { /* 없음 */ }
  const mem = env.navigator?.deviceMemory;
  return {
    webCodecs, avc: { '1080p': avc1080, '720p': avc720 || avc1080 }, mp4Mux, webmEncode: vp9 || vp8, recorderWebm, audioEncode: { mp4: audioMp4, webm: audioWebm }, webgl2,
    deviceMemoryGB: typeof mem === 'number' && Number.isFinite(mem) && mem > 0 ? mem : null, mobile: isMobile(env.navigator),
  };
}

/** 영상 만들기 순서 (lib/media/video.ts videoPath와 같은 순서): H.264 → MP4, VP9 → WebM, VP8 → WebM, 그다음 MediaRecorder */
export const VIDEO_CODEC_ORDER = [['avc', 'mp4'], ['vp9', 'webm'], ['vp8', 'webm']] as const;
