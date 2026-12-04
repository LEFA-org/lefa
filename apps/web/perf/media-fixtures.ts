// 테스트 파일 머리 검사용 작은 실제 파일 (apps/api/test/fixtures/media) — scripts/media-spike.mjs --fixtures가 Chromium에서 만든다
import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH, WebMOutputFormat } from 'mediabunny';

async function encode(format: 'mp4' | 'webm', codec: 'avc' | 'vp9', w: number, h: number, frames: number, fps: number) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d')!;
  const out = new Output({ format: format === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(), target: new BufferTarget() });
  const src = new CanvasSource(c, { codec, bitrate: QUALITY_HIGH }); out.addVideoTrack(src, { frameRate: fps }); await out.start();
  for (let i = 0; i < frames; i++) { x.fillStyle = `hsl(${(i * 36) % 360} 70% 50%)`; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.fillRect((i * 4) % w, h / 2, 8, 8); await src.add(i / fps, 1 / fps); }
  await out.finalize(); return new Blob([out.target.buffer!]);
}
const still = (type: string, w: number, h: number, alpha: boolean) => new Promise<Blob>((r) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { alpha })!; if (!alpha) { x.fillStyle = '#e2ded6'; x.fillRect(0, 0, w, h); } x.fillStyle = '#c8352b'; x.fillRect(10, 10, 20, 30); c.toBlob((b) => r(b!), type, 0.9); });
const put = (n: string, b: Blob) => fetch(`/upload/${n}`, { method: 'POST', body: b });
(window as unknown as { fixtures: () => Promise<void> }).fixtures = async () => {
  await put('still-4x5.png', await still('image/png', 40, 50, true));
  await put('still-4x5.jpg', await still('image/jpeg', 40, 50, false));
  await put('turn-9x16.mp4', await encode('mp4', 'avc', 72, 128, 15, 30));
  await put('turn-9x16.webm', await encode('webm', 'vp9', 72, 128, 15, 30));
  // MediaRecorder WebM (실시간 약 1초) — 크기를 모르는 Segment · Cluster로 쓴다
  const c = document.createElement('canvas'); c.width = 72; c.height = 128; const x = c.getContext('2d')!;
  const rec = new MediaRecorder(c.captureStream(30), { mimeType: 'video/webm;codecs=vp9' }); const ch: Blob[] = [];
  rec.ondataavailable = (e) => ch.push(e.data); const stopped = new Promise((d) => (rec.onstop = d)); rec.start();
  const t0 = performance.now();
  while (performance.now() - t0 < 1000) { x.fillStyle = `hsl(${Math.round((performance.now() - t0) / 3)} 70% 50%)`; x.fillRect(0, 0, 72, 128); await new Promise((q) => setTimeout(q, 33)); }
  rec.stop(); await stopped;
  await put('recorder.webm', new Blob(ch));
};
document.documentElement.dataset.ready = '1';
