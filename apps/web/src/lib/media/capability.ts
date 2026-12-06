// 이 브라우저가 무엇을 만들 수 있는지 (ML-026 · MLX02 · MLM04): 진짜 전역을 모아 @api/lib/media-export의 순수한 조사 · 결론에 넘긴다.
// 코덱 검사는 지금 영상 만들기와 같은 것 — ./video의 canEncodeAt · canEncodeAudioCodec · recorderWebm (mediabunny canEncodeVideo · canEncodeAudio → VideoEncoder · AudioEncoder.isConfigSupported).
// ./video는 늘 import()로 (mediabunny · three를 첫 번들에 넣지 않는다). 브라우저 전용
import type { MediaAspect } from '@api/lib/media-config';
import { decideCapability, probeCapability, type CapabilityEnv, type ExportCapability } from '@api/lib/media-export';

function webgl2(): boolean {
  const c = document.createElement('canvas');
  const gl = c.getContext('webgl2');
  if (!gl) return false;
  gl.getExtension('WEBGL_lose_context')?.loseContext(); // 문맥 수에 한도가 있다 — 바로 돌려준다
  return true;
}

/** 진짜 전역 → env. 테스트는 이 대신 가짜 env를 probeCapability에 넘긴다 (apps/api/test/media-export-capability) */
export async function browserEnv(): Promise<CapabilityEnv> {
  const v = await import('./video').catch(() => null);
  const g = globalThis as typeof globalThis & { VideoEncoder?: CapabilityEnv['VideoEncoder'] };
  return {
    VideoEncoder: typeof VideoEncoder !== 'undefined' ? g.VideoEncoder : undefined,
    MediaRecorder: typeof MediaRecorder !== 'undefined' ? MediaRecorder : undefined,
    canvasCaptureStream: !!v && typeof HTMLCanvasElement !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function',
    webgl2,
    navigator: typeof navigator !== 'undefined' ? navigator as CapabilityEnv['navigator'] : undefined,
    // MP4 묶기는 ./video와 같이 오는 mediabunny — 그 조각을 받지 못하면 영상은 없다
    mp4Mux: async () => !!v,
    canEncode: v ? v.canEncodeAt : async () => false,
    // 음악: 내보내기와 같은 mediabunny 검사 (AudioEncoder가 없으면 안 된다 — Safari 26 전)
    AudioEncoder: typeof AudioEncoder !== 'undefined' ? AudioEncoder as unknown as CapabilityEnv['AudioEncoder'] : undefined,
    canEncodeAudio: v ? v.canEncodeAudioCodec : async () => false,
  };
}

const cache = new Map<MediaAspect, Promise<ExportCapability>>();
/** 이 브라우저가 만들 수 있는 것 (비율마다 한 번 조사해 둔다) */
export function detectCapability(aspect: MediaAspect = '9:16'): Promise<ExportCapability> {
  let p = cache.get(aspect);
  if (!p) {
    p = browserEnv().then((env) => probeCapability(env, aspect)).then(decideCapability);
    cache.set(aspect, p);
    p.catch(() => cache.delete(aspect));
  }
  return p;
}
