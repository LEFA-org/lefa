// Media Lab 회전 영상 (S2 · MED-01 ~ 07): ./render의 compose로 그린 프레임을 인코딩한다. 브라우저 전용 — 늘 import()로 (mediabunny는 영상을 고를 때만 받는다).
// WebCodecs H.264 → MP4, 안 되면 WebCodecs VP9/VP8 → WebM, 그것도 안 되면 MediaRecorder WebM (실시간). 측정은 docs/media-lab-spike.md
import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH, WebMOutputFormat, canEncodeAudio, canEncodeVideo, type VideoCodec } from 'mediabunny';
import { Vector3 } from 'three';
import type { CameraState, ModelViewer, Vec3 } from '@lefa/viewer';
import type { MediaFormat, MediaSpeed } from '@api/lib/media-config';
import { frameTime, turntable, turntableAngle, type Size } from '@api/lib/media-layout';
import { VIDEO_CODEC_ORDER, type AudioEncodeCodec, type EncodeCodec } from '@api/lib/media-export/capability';
import { atOutputSize, canvasOf, compose, floorEllipse, loadFonts, type Still } from './render';

export type VideoPath = { format: 'mp4' | 'webm'; codec: VideoCodec | 'recorder' };

/** WebCodecs로 이 코덱 · 크기를 인코딩할 수 있는지. 내보내기 확인(./capability)도 이것을 쓴다 — "Your browser can make this video"와 실제 만들기가 어긋나지 않게 */
export async function canEncodeAt(codec: EncodeCodec, s: Size): Promise<boolean> {
  if (typeof VideoEncoder === 'undefined') return false;
  try { return await canEncodeVideo(codec, { width: s.width, height: s.height, bitrate: QUALITY_HIGH }); } catch { return false; }
}
/** WebCodecs로 이 음원 코덱을 인코딩할 수 있는지 — 내보내기(./scene-render)가 음악을 넣을 때와 같은 검사 (2채널 48 kHz). AudioEncoder가 없으면 false */
export async function canEncodeAudioCodec(codec: AudioEncodeCodec): Promise<boolean> {
  if (typeof AudioEncoder === 'undefined') return false;
  try { return await canEncodeAudio(codec, { numberOfChannels: 2, sampleRate: 48000 }); } catch { return false; }
}
/** WebCodecs가 없을 때의 마지막 길: MediaRecorder로 캔버스를 WebM으로 (실시간) */
export const recorderWebm = () =>
  typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/webm') && typeof HTMLCanvasElement !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function';

/** 이 브라우저가 이 크기의 영상을 어떻게 만들 수 있는지. 아무것도 안 되면 null */
export async function videoPath(s: Size, only?: 'mp4' | 'webm'): Promise<VideoPath | null> {
  for (const [codec, format] of VIDEO_CODEC_ORDER) if ((!only || only === format) && await canEncodeAt(codec, s)) return { format, codec };
  if (only === 'mp4') return null;
  if (recorderWebm()) return { format: 'webm', codec: 'recorder' };
  return null;
}

export type Turntable = Omit<Still, 'format'> & { speed: MediaSpeed; clockwise: boolean; path: VideoPath; start: CameraState; /** 프레임을 그릴 캔버스 (화면에 붙여 진행을 보인다). 없으면 새로 */ canvas?: HTMLCanvasElement };
export type Progress = { stage: 'frames' | 'encoding'; frame: number; frames: number };
export class Cancelled extends Error { constructor() { super('Cancelled'); this.name = 'Cancelled'; } }

/** 프레임 사이에 잠깐 쉬어 입력 · 화면 그리기에 차례를 준다. setTimeout은 숨은 탭에서 1초로 늘어나므로 MessageChannel로 */
const breathe = () => new Promise<void>((r) => { const ch = new MessageChannel(); ch.port1.onmessage = () => { ch.port1.close(); r(); }; ch.port2.postMessage(0); });

/** 한 바퀴 영상. 시작 시점(start)에서 위쪽(+y) 축으로 한 바퀴 돈다. signal로 멈추면 Cancelled */
export async function renderTurntable(viewer: ModelViewer, o: Turntable, onProgress: (p: Progress) => void, signal?: AbortSignal): Promise<{ blob: Blob; format: MediaFormat; codec: string }> {
  await loadFonts(o.labels);
  const { frames, fps } = turntable(o.speed);
  const target = new Vector3(...o.start.target); const arm = new Vector3(...o.start.position).sub(target);
  const out = o.canvas ?? canvasOf(o.size); out.width = o.size.width; out.height = o.size.height; const c = out.getContext('2d', { alpha: false })!;
  const frame = (i: number) => {
    const p = arm.clone().applyAxisAngle(new Vector3(0, 1, 0), turntableAngle(i, frames, o.clockwise)).add(target);
    viewer.setCamera({ position: p.toArray() as Vec3, target: o.start.target, fov: o.start.fov });
    viewer.renderer.render(viewer.scene, viewer.camera);
    compose(c, o.size, viewer.renderer.domElement, o.background, floorEllipse(viewer, o.bounds, o.size), o.text, o.labels);
  };
  const check = () => { if (signal?.aborted) throw new Cancelled(); };
  try {
    return await atOutputSize(viewer, o.size, async () => {
      if (o.path.codec === 'recorder') return await recordRealtime(out, frame, frames, fps, onProgress, check);
      const output = new Output({ format: o.path.format === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(), target: new BufferTarget() });
      const source = new CanvasSource(out, { codec: o.path.codec as VideoCodec, bitrate: QUALITY_HIGH, keyFrameInterval: 2 });
      output.addVideoTrack(source, { frameRate: fps });
      await output.start();
      try {
        let rest = performance.now();
        for (let i = 0; i < frames; i++) {
          check();
          frame(i);
          await source.add(frameTime(i, fps), 1 / fps);
          onProgress({ stage: 'frames', frame: i + 1, frames });
          if (performance.now() - rest > 32) { await breathe(); rest = performance.now(); }
        }
        check();
        onProgress({ stage: 'encoding', frame: frames, frames });
        await output.finalize();
      } catch (e) { await output.cancel().catch(() => undefined); throw e; }
      const type = o.path.format === 'mp4' ? 'video/mp4' : 'video/webm';
      return { blob: new Blob([output.target.buffer!], { type }), format: o.path.format, codec: o.path.codec };
    });
  } finally { viewer.setCamera(o.start); }
}

/** WebCodecs가 없는 브라우저: 캔버스를 실시간으로 녹화한다 (프레임마다 제 시각까지 기다린다) */
async function recordRealtime(out: HTMLCanvasElement, frame: (i: number) => void, frames: number, fps: number, onProgress: (p: Progress) => void, check: () => void) {
  const stream = out.captureStream(0); const track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
  const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t))!;
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8_000_000 });
  const chunks: Blob[] = []; rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((res) => (rec.onstop = () => res()));
  rec.start();
  const t0 = performance.now();
  try {
    for (let i = 0; i < frames; i++) {
      check();
      frame(i); track.requestFrame();
      onProgress({ stage: 'frames', frame: i + 1, frames });
      const wait = t0 + ((i + 1) * 1000) / fps - performance.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    }
  } finally { rec.stop(); stream.getTracks().forEach((t) => t.stop()); }
  await stopped; check();
  return { blob: new Blob(chunks, { type: 'video/webm' }), format: 'webm' as const, codec: 'recorder' };
}
