// Media Lab 렌더 (S2 · MED-01 ~ 07): 작품의 3D 뷰어 화면에 배경 · 바닥 그림자 · 글자를 얹어 이미지 · 회전 영상을 만든다. 브라우저 전용.
// 미리보기와 파일은 같은 compose()를 쓴다 — 미리보기는 같은 그림을 작은 캔버스에 (미리보기 = 파일, MED-04).
// 영상: WebCodecs H.264 → MP4, 안 되면 WebCodecs VP9/VP8 → WebM, 그것도 안 되면 MediaRecorder WebM (실시간). 측정은 docs/media-lab-spike.md
import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH, WebMOutputFormat, canEncodeVideo, type VideoCodec } from 'mediabunny';
import { Vector3 } from 'three';
import type { CameraState, ModelViewer, Vec3 } from '@lefa/viewer';
import type { MediaBackground, MediaFormat, MediaSpeed, TextPosition } from '@api/lib/media-config';
import { MEDIA_CONFIG } from '@api/lib/media-config';
import { readMedia } from '@api/lib/media-files';
import { frameTime, textLayout, turntable, turntableAngle, viewShift, type Size } from '@api/lib/media-layout';

export type Bounds = { min: Vec3; max: Vec3 };
export type TextSettings = { title: boolean; byline: boolean; position: TextPosition };
export type Labels = { title: string; byline: string };
export type VideoPath = { format: 'mp4' | 'webm'; codec: VideoCodec | 'recorder' };

const FONT = '"Wanted Sans Variable", "Wanted Sans", system-ui, -apple-system, sans-serif';

/** 배경 프리셋의 색 (MO02 "Colours here are output colours" — 테마와 상관없이 파일 그대로) */
export const BACKGROUNDS: Record<MediaBackground, { swatch: string; dark: boolean; paint: (c: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, s: Size) => void }> = {
  studio_light: { swatch: 'radial-gradient(circle at 50% 40%, #fbfaf7, #e2ded6)', dark: false, paint: (c, s) => radial(c, s, '#fbfaf7', '#e2ded6') },
  studio_dark: { swatch: 'radial-gradient(circle at 50% 40%, #34343a, #0c0c0e)', dark: true, paint: (c, s) => radial(c, s, '#34343a', '#0c0c0e') },
  warm_paper: { swatch: '#f1e8d6', dark: false, paint: (c, s) => flat(c, s, '#f1e8d6') },
  brick_red: { swatch: 'linear-gradient(#cf3a2c, #8e1d16)', dark: true, paint: (c, s) => linear(c, s, '#cf3a2c', '#8e1d16') },
  sky: { swatch: 'linear-gradient(#eef4fb, #b8cbe4)', dark: false, paint: (c, s) => linear(c, s, '#eef4fb', '#b8cbe4') },
  transparent: { swatch: 'repeating-conic-gradient(#d9d9d9 0 25%, #ffffff 0 50%) 50% / 12px 12px', dark: false, paint: () => undefined },
};
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
function radial(c: Ctx, s: Size, inner: string, outer: string) {
  const g = c.createRadialGradient(s.width / 2, s.height * 0.42, 0, s.width / 2, s.height * 0.42, Math.hypot(s.width, s.height) * 0.62);
  g.addColorStop(0, inner); g.addColorStop(1, outer); c.fillStyle = g; c.fillRect(0, 0, s.width, s.height);
}
function linear(c: Ctx, s: Size, top: string, bottom: string) {
  const g = c.createLinearGradient(0, 0, 0, s.height); g.addColorStop(0, top); g.addColorStop(1, bottom); c.fillStyle = g; c.fillRect(0, 0, s.width, s.height);
}
function flat(c: Ctx, _s: Size, color: string) { c.fillStyle = color; c.fillRect(0, 0, _s.width, _s.height); }

/** 모델 바닥(상자 아랫면)이 화면에 놓인 자리 — 부드러운 그림자 타원. 출력 크기 기준 px */
export function floorEllipse(viewer: ModelViewer, b: Bounds, s: Size): { x: number; y: number; rx: number; ry: number } | null {
  const pts: Vector3[] = [];
  const cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2, r = Math.hypot(b.max[0] - b.min[0], b.max[2] - b.min[2]) / 2;
  for (let k = 0; k < 16; k++) pts.push(new Vector3(cx + Math.cos((k / 16) * Math.PI * 2) * r * 0.8, b.min[1], cz + Math.sin((k / 16) * Math.PI * 2) * r * 0.8));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) {
    const q = p.project(viewer.camera); if (q.z > 1) return null;
    const x = (q.x + 1) / 2 * s.width, y = (1 - q.y) / 2 * s.height;
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  const rx = (x1 - x0) / 2;
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, rx, ry: Math.max((y1 - y0) / 2, rx * 0.06) };
}

/** 화면 하나: 배경 → 그림자 → 3D → 글자. 미리보기와 파일이 모두 이 함수를 거친다 */
export function compose(c: Ctx, s: Size, gl: CanvasImageSource, bg: MediaBackground, shadow: ReturnType<typeof floorEllipse>, text: TextSettings, labels: Labels) {
  c.clearRect(0, 0, s.width, s.height);
  const preset = BACKGROUNDS[bg];
  preset.paint(c, s);
  if (shadow && bg !== 'transparent') {
    c.save(); c.translate(shadow.x, shadow.y); c.scale(1, shadow.ry / shadow.rx);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, shadow.rx);
    const a = preset.dark ? 0.5 : 0.22;
    g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(0.6, `rgba(0,0,0,${a * 0.45})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, shadow.rx, 0, Math.PI * 2); c.fill(); c.restore();
  }
  c.drawImage(gl, 0, 0, s.width, s.height);
  for (const l of textLayout(s, text)) {
    const value = l.role === 'title' ? labels.title : labels.byline;
    if (!value) continue;
    c.font = `${l.weight} ${l.size}px ${FONT}`;
    c.textAlign = l.align; c.textBaseline = 'alphabetic';
    c.fillStyle = preset.dark ? (l.role === 'title' ? '#ffffff' : 'rgba(255,255,255,0.78)') : (l.role === 'title' ? '#161616' : 'rgba(22,22,22,0.66)');
    c.fillText(fit(c, value, l.maxWidth), l.x, l.y);
  }
}
/** 넓이를 넘으면 끝을 …으로 */
function fit(c: Ctx, text: string, max: number) {
  if (c.measureText(text).width <= max) return text;
  let lo = 0, hi = text.length;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (c.measureText(`${text.slice(0, mid)}…`).width <= max) lo = mid; else hi = mid - 1; }
  return `${text.slice(0, lo).trimEnd()}…`;
}

/** 글자 쪽을 비우도록 화면을 민다 (미리보기 · 파일 모두 같은 카메라라 똑같이 밀린다). 끌기 · 고르기도 같은 투영을 쓴다 */
export function applyViewShift(viewer: ModelViewer, s: Size, text: TextSettings) {
  const f = viewShift(s, text); const cam = viewer.camera;
  // setViewOffset은 aspect도 full 크기로 바꾼다 — 출력 크기 그대로 넘겨 비율을 지킨다
  if (f === 0) cam.clearViewOffset(); else cam.setViewOffset(s.width, s.height, 0, Math.round(f * s.height), s.width, s.height);
  viewer.controls.dispatchEvent({ type: 'change' });
}

/** 글자를 그리기 전에 글꼴을 읽어 둔다 (첫 파일이 대체 글꼴로 나오지 않게) */
export async function loadFonts(labels: Labels) {
  try { await Promise.all([document.fonts.load(`700 72px ${FONT}`, labels.title || 'A'), document.fonts.load(`500 36px ${FONT}`, labels.byline || 'A')]); } catch { /* 대체 글꼴로 */ }
}

/**
 * 뷰어를 잠시 출력 크기로 그린다 — 미리보기 상자와 비율이 같으니 화면 구도는 그대로, 픽셀만 많아진다.
 * 끌기 · 자동 회전을 멈추고, 끝나면 원래 크기 · 배율로 되돌린다
 */
export async function atOutputSize<T>(viewer: ModelViewer, s: Size, run: () => Promise<T>): Promise<T> {
  const r = viewer.renderer; const ratio = r.getPixelRatio(); const host = viewer.host;
  const spin = viewer.autoRotate; viewer.autoRotate = false; viewer.controls.enabled = false;
  r.setPixelRatio(1); r.setSize(s.width, s.height, false);
  viewer.camera.aspect = s.width / s.height; viewer.camera.updateProjectionMatrix();
  try { return await run(); }
  finally {
    r.setPixelRatio(ratio); r.setSize(host.clientWidth || 1, host.clientHeight || 1, false);
    viewer.camera.aspect = (host.clientWidth || 1) / (host.clientHeight || 1); viewer.camera.updateProjectionMatrix();
    viewer.controls.enabled = true; viewer.autoRotate = spin;
    viewer.controls.dispatchEvent({ type: 'change' }); // 다음 프레임에 미리보기를 다시 그린다
  }
}

const canvasOf = (s: Size) => { const c = document.createElement('canvas'); c.width = s.width; c.height = s.height; return c; };

export type Still = { bounds: Bounds; size: Size; background: MediaBackground; text: TextSettings; labels: Labels; format: 'png' | 'jpg' };
/** 이미지 한 장 */
export async function renderImage(viewer: ModelViewer, o: Still): Promise<Blob> {
  await loadFonts(o.labels);
  return atOutputSize(viewer, o.size, async () => {
    viewer.renderer.render(viewer.scene, viewer.camera);
    // 투명 배경은 PNG만 (화면이 JPG · 영상에서는 고르지 못하게 한다). 나머지는 불투명 캔버스 — PNG가 RGB로 작아진다
    if (o.background === 'transparent' && o.format !== 'png') throw new Error('A transparent background needs PNG.');
    const out = canvasOf(o.size); const c = out.getContext('2d', { alpha: o.background === 'transparent' })!;
    compose(c, o.size, viewer.renderer.domElement, o.background, floorEllipse(viewer, o.bounds, o.size), o.text, o.labels);
    return blobOf(out, o.format === 'png' ? 'image/png' : 'image/jpeg', MEDIA_CONFIG.image.jpgQuality);
  });
}
const blobOf = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('The browser couldn’t make the image.'))), type, q));

/** 이 브라우저가 이 크기의 영상을 어떻게 만들 수 있는지. 아무것도 안 되면 null */
export async function videoPath(s: Size): Promise<VideoPath | null> {
  if (typeof VideoEncoder !== 'undefined') {
    for (const [codec, format] of [['avc', 'mp4'], ['vp9', 'webm'], ['vp8', 'webm']] as const) {
      try { if (await canEncodeVideo(codec, { width: s.width, height: s.height, bitrate: QUALITY_HIGH })) return { format, codec }; } catch { /* 다음 */ }
    }
  }
  if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/webm') && typeof HTMLCanvasElement.prototype.captureStream === 'function') return { format: 'webm', codec: 'recorder' };
  return null;
}

export type Turntable = Omit<Still, 'format'> & { speed: MediaSpeed; clockwise: boolean; path: VideoPath; start: CameraState };
export type Progress = { stage: 'frames' | 'encoding'; frame: number; frames: number };
export class Cancelled extends Error { constructor() { super('Cancelled'); this.name = 'Cancelled'; } }

/** 한 바퀴 영상. 시작 시점(start)에서 위쪽(+y) 축으로 한 바퀴 돈다. signal로 멈추면 Cancelled */
export async function renderTurntable(viewer: ModelViewer, o: Turntable, onProgress: (p: Progress) => void, signal?: AbortSignal): Promise<{ blob: Blob; format: MediaFormat; codec: string }> {
  await loadFonts(o.labels);
  const { frames, fps } = turntable(o.speed);
  const target = new Vector3(...o.start.target); const arm = new Vector3(...o.start.position).sub(target);
  const out = canvasOf(o.size); const c = out.getContext('2d', { alpha: false })!;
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
        for (let i = 0; i < frames; i++) {
          check();
          frame(i);
          await source.add(frameTime(i, fps), 1 / fps);
          onProgress({ stage: 'frames', frame: i + 1, frames });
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

/**
 * 만든 파일이 정말 그 형식 · 크기 · 길이인지 머리를 읽어 확인한다. 맞지 않으면 사유(실패로 돌린다 — 한도에 세지 않는다).
 * MediaRecorder는 그리기가 실시간보다 느리면 짧게 끊긴 파일을 만든다 (docs/media-lab-spike.md)
 */
export async function checkFile(blob: Blob, want: { format: MediaFormat; size: Size; seconds?: number }): Promise<string | null> {
  const head = new Uint8Array(await blob.slice(0, Math.min(blob.size, 4 * 1024 * 1024)).arrayBuffer());
  // MP4는 moov가 앞(fast start)이라 앞부분만 읽어도 된다. PNG의 끝(IEND)은 따로 본다
  const info = want.format === 'png' ? readMedia(new Uint8Array(await blob.arrayBuffer())) : readMedia(head);
  if (!info || info.format !== want.format) return `The file isn’t a valid ${want.format.toUpperCase()}.`;
  const dims = info.format === 'mp4' ? info.video : info;
  if (!dims || dims.width !== want.size.width || dims.height !== want.size.height) return `The file came out at the wrong size (${dims?.width ?? '?'}×${dims?.height ?? '?'}).`;
  if (info.format === 'png' && !info.complete) return 'The image file is incomplete.';
  const sec = info.format === 'mp4' ? info.durationSec : info.format === 'webm' ? info.durationSec : null;
  if (want.seconds && sec !== null && Math.abs(sec - want.seconds) > want.seconds * 0.15) return `This device couldn’t keep up — the video came out ${sec.toFixed(1)} s long instead of ${want.seconds} s.`;
  return null;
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
