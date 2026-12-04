// Media Lab 사전 시험 (S2-00) — scripts/media-spike.mjs가 번들해서 브라우저에 띄우고 window.spike를 부른다.
// 앱과 같은 렌더 코드(src/lib/media/render.ts · video.ts)와 같은 뷰어로 이미지 · 영상을 만들어 시간을 재고, 파일을 측정 서버에 올린다
import type { Manifest, PartsFile } from '@lefa/model-package';
import { ModelViewer } from '@lefa/viewer';
import { outputSize } from '../../api/src/lib/media-layout';
import type { MediaAspect } from '../../api/src/lib/media-config';
import { renderImage, type Bounds } from '../src/lib/media/render';
import { renderTurntable, videoPath, type VideoPath } from '../src/lib/media/video';

const host = document.getElementById('stage')!;
let v: ModelViewer | null = null; let bounds: Bounds;
const text = { title: true, byline: true, position: 'bottom_left' as const };
const labels = { title: 'Voltron', byline: 'by Lefa Samples' };
const upload = async (name: string, b: Blob) => { await fetch(`/upload/${name}`, { method: 'POST', body: b }); return b.size; };
const gpu = () => {
  const gl = v!.renderer.getContext(); const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
};

(window as unknown as { spike: unknown }).spike = {
  /** 모델 불러오기: 미리보기 상자 크기(css px)는 비율에 맞춰 */
  async load(name: string, aspect: MediaAspect) {
    const s = outputSize('image', aspect); const w = 432; host.style.width = `${w}px`; host.style.height = `${Math.round((w * s.height) / s.width)}px`;
    v?.dispose();
    const t0 = performance.now();
    const get = async (f: string) => (await fetch(`/pkg/${name}/${f}`)).json();
    const manifest = (await get('manifest.json')) as Manifest; const parts = (await get('parts.json')) as PartsFile;
    const analysis = await get('analysis.json').catch(() => null) as { visibility?: { instances?: Record<string, number> } } | null;
    v = new ModelViewer(host);
    await v.load(`/pkg/${name}/model.glb`, manifest, parts, null, undefined, analysis?.visibility?.instances ?? null);
    v.resetCamera(0);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    bounds = manifest.model.bounds as Bounds;
    return { ms: Math.round(performance.now() - t0), parts: manifest.counts.instances, triangles: manifest.counts.triangles, glbMB: Math.round((manifest.files.find((f) => f.path === 'model.glb')!.bytes / 1e6) * 10) / 10, gpu: gpu() };
  },
  async image(aspect: MediaAspect, format: 'png' | 'jpg', file: string) {
    const size = outputSize('image', aspect);
    const t0 = performance.now();
    const blob = await renderImage(v!, { bounds, size, background: 'studio_light', text, labels, format });
    const ms = Math.round(performance.now() - t0);
    return { ms, bytes: await upload(file, blob), size };
  },
  async paths(aspect: MediaAspect) { return videoPath(outputSize('video', aspect)); },
  async video(aspect: MediaAspect, path: VideoPath, file: string, smaller = false) {
    const size = outputSize('video', aspect, smaller);
    const t0 = performance.now(); let firstEncode = 0;
    const r = await renderTurntable(v!, { bounds, size, background: 'studio_light', text, labels, speed: 'medium', clockwise: true, path, start: v!.getCamera() },
      (p) => { if (p.stage === 'encoding' && !firstEncode) firstEncode = performance.now(); });
    const ms = Math.round(performance.now() - t0);
    return { ms, framesMs: Math.round((firstEncode || performance.now()) - t0), finalizeMs: firstEncode ? Math.round(performance.now() - firstEncode) : 0, bytes: await upload(file, r.blob), size, format: r.format, codec: r.codec };
  },
};
document.documentElement.dataset.ready = '1';
