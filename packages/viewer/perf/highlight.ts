// cinematic 하이라이트 확인 페이지 — scripts/highlight-look-frames.mjs가 번들해 브라우저(GPU)에 띄운다. 뷰어만 본다:
// 같은 모델 · 같은 부품을 예전 외곽선 look과 cinematic look으로 그려 PNG와 프레임당 비용(ms)을 남긴다
import type { Manifest, PartsFile, RigFile } from '@lefa/model-package';
import * as lib from '../src';

const host = document.getElementById('stage')!;
const frame = () => new Promise<number>((r) => requestAnimationFrame(r));
let v: lib.ModelViewer;
type H = lib.SceneHighlight | null;

const P = {
  async load(base: string) {
    const get = (f: string) => fetch(`${base}/${f}`).then((r) => r.json());
    const [manifest, parts, rig, analysis] = await Promise.all([get('manifest.json'), get('parts.json'), get('rig.json').catch(() => null), get('analysis.json').catch(() => null)]) as [Manifest, PartsFile, RigFile | null, { visibility?: { instances: Record<string, number> } } | null];
    v = new lib.ModelViewer(host); (window as unknown as { v: lib.ModelViewer }).v = v;
    await v.load(`${base}/model.glb`, manifest, parts, rig, undefined, analysis?.visibility?.instances ?? null);
    await P.settle();
    const gl = v.renderer.getContext(); const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    return { instances: v.instanceCount, triangles: manifest.counts.triangles, gpu: String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)), host: [host.clientWidth, host.clientHeight, v.renderer.getPixelRatio()] };
  },
  async settle(n = 8) { for (let i = 0; i < n; i++) await frame(); },
  /** 화면 가운데 근처의 부품 id n개 (고르기 — ID 버퍼) */
  pickIds(n: number, spread = 0.12) {
    const w = host.clientWidth, h = host.clientHeight; const ids: string[] = [];
    for (let i = 0; i < 60 && ids.length < n; i++) {
      const a = i * 2.399, r = spread * Math.min(w, h) * Math.sqrt(i / 6);
      const hit = v.pick(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); if (hit && !ids.includes(hit.id)) ids.push(hit.id);
    }
    return ids;
  },
  /** 화면 좌표(px)의 부품 id들 */
  idsAt(pts: [number, number][]) { const ids: string[] = []; for (const [x, y] of pts) { const h = v.pick(x, y); if (h && !ids.includes(h.id)) ids.push(h.id); } return ids; },
  setCamera(c: lib.CameraState) { v.setCamera(c); },
  cameraFor(): lib.CameraState { return v.getCamera(); },
  async show(h: H) { v.setInstanceStates(null, h); await P.settle(4); },
  async png() { await P.settle(3); const url = v.snapshot(); return url.slice(url.indexOf(',') + 1); },
  /** 하이라이트 상태를 매 프레임 다시 쓰며(진행 중인 amount) n프레임 그리는 데 걸리는 ms: setInstanceStates(CPU) · render + gl.finish(GPU까지) */
  async cost(h: H, n = 40) {
    const gl = v.renderer.getContext(); const px = new Uint8Array(4);
    const set: number[] = []; const draw: number[] = [];
    for (let i = 0; i < n; i++) {
      const hh = h ? { ...h, amount: 0.5 + 0.5 * Math.sin(i * 0.3) ** 2 } : null;
      const t0 = performance.now(); v.setInstanceStates(null, hh); const t1 = performance.now();
      v.renderFrame(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const t2 = performance.now();
      set.push(t1 - t0); draw.push(t2 - t1);
    }
    const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]!;
    const info = v.renderer.info;
    return { setMs: +med(set).toFixed(2), drawMs: +med(draw).toFixed(2), calls: info.render.calls, triangles: info.render.triangles };
  },
  /** 쌍둥이 개수: 예전 외곽선(hotLine) · cinematic 림 (내부 필드) */
  twins() { const x = v as unknown as { hotLine: { twins: Map<unknown, unknown[]> }; rimTwins: Map<unknown, unknown> }; let outline = 0; for (const [, p] of x.hotLine.twins) outline += p.filter((t) => (t as { visible: boolean }).visible).length; let rim = 0; for (const [, t] of x.rimTwins ?? new Map()) if ((t as { visible: boolean }).visible) rim++; return { outline, rim }; },
};
(window as unknown as { P: typeof P }).P = P;
document.documentElement.setAttribute('data-ready', '1');
