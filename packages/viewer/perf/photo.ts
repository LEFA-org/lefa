// Photo Mode 촬영 엔진 검증 페이지 (S-C) — scripts/photo-capture.mjs가 번들해서 브라우저(GPU)에 띄우고 window.P · window.v를 쓴다.
// 화면 코드가 아니라 뷰어만 본다: 같은 모델의 룩 · 직교 · 롤 · 접사 · 투명 · 화면비 · 타일 · 오류 코드를 그려 PNG와 숫자로 남긴다
import type { Manifest, PartsFile, RigFile } from '@lefa/model-package';
import * as lib from '../src';

const host = document.getElementById('stage')!;
const frame = () => new Promise<number>((r) => requestAnimationFrame(r));
let v: lib.ModelViewer;

// 환경 룩의 임시 값 (TBD — 정본은 S-A photo-look-config). Media Lab 조명 프리셋(studio-3-point · dramatic · soft)과 같은 색 · 세기, 방향은 영웅 각도(뷰어 기본 시점) 기준
const HERO = Math.atan2(1, 1.25);
const dir = (azDeg: number, elDeg: number): [number, number, number] => {
  const a = HERO + (azDeg * Math.PI) / 180, e = (elDeg * Math.PI) / 180;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
};
const rig = (name: 'bright' | 'dark' | 'soft'): { lights: import('../src').LightRig; background: import('../src').PhotoBackground } => {
  if (name === 'bright') return {
    lights: { hemisphere: { sky: '#ffffff', ground: '#3c3c46', intensity: 0.35 }, environment: 0.45, floor: { opacity: 0.22, color: '#1b1d22' },
      lights: [{ color: '#fff4e8', intensity: 1.9, direction: dir(35, 35) }, { color: '#e8f0ff', intensity: 0.55, direction: dir(-60, 15) }, { color: '#ffffff', intensity: 1.1, direction: dir(185, 40) }] },
    background: { type: 'radial', inner: '#fbfaf7', outer: '#e2ded6' },
  };
  if (name === 'dark') return {
    lights: { hemisphere: { sky: '#ffffff', ground: '#101014', intensity: 0.08 }, environment: 0.15, floor: { opacity: 0.6, color: '#000000' },
      lights: [{ color: '#ffe2c4', intensity: 2.6, direction: dir(85, 20) }, { color: '#bcd4ff', intensity: 1.6, direction: dir(205, 30) }] },
    background: { type: 'radial', inner: '#34343a', outer: '#0c0c0e' },
  };
  return {
    lights: { hemisphere: { sky: '#ffffff', ground: '#8a8a94', intensity: 0.8 }, environment: 0.9, floor: { opacity: 0.16, color: '#1b1d22' },
      lights: [{ color: '#ffffff', intensity: 0.85, direction: dir(35, 50) }, { color: '#ffffff', intensity: 0.55, direction: dir(-55, 20) }] },
    background: { type: 'linear', top: '#eef4fb', bottom: '#b8cbe4' },
  };
};

const P = {
  lib,
  rig,
  async load(base: string) {
    const get = (f: string) => fetch(`${base}/${f}`).then((r) => r.json());
    const [manifest, parts, rig, analysis] = await Promise.all([get('manifest.json'), get('parts.json'), get('rig.json').catch(() => null), get('analysis.json').catch(() => null)]) as [Manifest, PartsFile, RigFile | null, { visibility?: { instances: Record<string, number> } } | null];
    v = new lib.ModelViewer(host); (window as unknown as { v: lib.ModelViewer }).v = v;
    await v.load(`${base}/model.glb`, manifest, parts, rig, undefined, analysis?.visibility?.instances ?? null);
    await P.settle();
    const gl = v.renderer.getContext(); const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    return { instances: v.instanceCount, triangles: manifest.counts.triangles, gpu: String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)), host: [host.clientWidth, host.clientHeight, v.renderer.getPixelRatio()], limits: v.captureLimits() };
  },
  async settle(n = 8) { for (let i = 0; i < n; i++) await frame(); },
  /** 화면 캔버스의 지문 (같은 장면이면 같다) */
  async live() {
    await P.settle(3);
    const url = v.renderer.domElement.toDataURL('image/png');
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
  },
  async b64(blob: Blob) {
    const a = new Uint8Array(await blob.arrayBuffer()); let s = '';
    for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000));
    return btoa(s);
  },
  async sha(blob: Blob) {
    const buf = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
  },
  /** PNG → RGBA (읽기 · 비교용) */
  async pixels(blob: Blob) {
    const bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none' });
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(bmp, 0, 0);
    return { width: bmp.width, height: bmp.height, data: x.getImageData(0, 0, bmp.width, bmp.height).data };
  },
  /** 투명 PNG를 단색 위에 올린 PNG (바닥 잔상 · 테두리 확인) */
  async over(blob: Blob, color: string) {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    const x = c.getContext('2d')!; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0);
    return new Promise<Blob>((res) => c.toBlob((b) => res(b!), 'image/png'));
  },
  async frames(n: number) { for (let i = 0; i < n; i++) await frame(); },
  heapMB() { const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory; return m ? Math.round(m.usedJSHeapSize / 1e4) / 100 : null; },
};
(window as unknown as { P: typeof P }).P = P;
document.documentElement.dataset.ready = '1';
