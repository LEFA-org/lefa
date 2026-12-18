// 기준선 (origin/main의 뷰어): scripts/photo-capture.mjs --baseline이 그 소스를 packages/viewer/.baseline/src로 꺼내 이 페이지로 번들한다.
// 새 뷰어와 같은 호출만 해서(기존 API만) 화면 캔버스가 비트 단위로 같은지 본다
import type { Manifest, PartsFile, RigFile } from '@lefa/model-package';
import { ModelViewer } from '../.baseline/src';

const host = document.getElementById('stage')!;
const frame = () => new Promise<number>((r) => requestAnimationFrame(r));
let v: ModelViewer;

// 환경 룩의 임시 값 (TBD — 정본은 S-A photo-look-config). Media Lab 조명 프리셋(studio-3-point · dramatic · soft)과 같은 색 · 세기, 방향은 영웅 각도(뷰어 기본 시점) 기준
const HERO = Math.atan2(1, 1.25);
const dir = (azDeg: number, elDeg: number): [number, number, number] => {
  const a = HERO + (azDeg * Math.PI) / 180, e = (elDeg * Math.PI) / 180;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
};
const rig = (name: 'bright' | 'dark' | 'soft'): { lights: import('../.baseline/src').LightRig } => {
  if (name === 'bright') return {
    lights: { hemisphere: { sky: '#ffffff', ground: '#3c3c46', intensity: 0.35 }, environment: 0.45, floor: { opacity: 0.22, color: '#1b1d22' },
      lights: [{ color: '#fff4e8', intensity: 1.9, direction: dir(35, 35) }, { color: '#e8f0ff', intensity: 0.55, direction: dir(-60, 15) }, { color: '#ffffff', intensity: 1.1, direction: dir(185, 40) }] },
  };
  if (name === 'dark') return {
    lights: { hemisphere: { sky: '#ffffff', ground: '#101014', intensity: 0.08 }, environment: 0.15, floor: { opacity: 0.6, color: '#000000' },
      lights: [{ color: '#ffe2c4', intensity: 2.6, direction: dir(85, 20) }, { color: '#bcd4ff', intensity: 1.6, direction: dir(205, 30) }] },
  };
  return {
    lights: { hemisphere: { sky: '#ffffff', ground: '#8a8a94', intensity: 0.8 }, environment: 0.9, floor: { opacity: 0.16, color: '#1b1d22' },
      lights: [{ color: '#ffffff', intensity: 0.85, direction: dir(35, 50) }, { color: '#ffffff', intensity: 0.55, direction: dir(-55, 20) }] },
  };
};
const P = {
  rig,
  async load(base: string) {
    const get = (f: string) => fetch(`${base}/${f}`).then((r) => r.json());
    const [manifest, parts, rig, analysis] = await Promise.all([get('manifest.json'), get('parts.json'), get('rig.json').catch(() => null), get('analysis.json').catch(() => null)]) as [Manifest, PartsFile, RigFile | null, { visibility?: { instances: Record<string, number> } } | null];
    v = new ModelViewer(host); (window as unknown as { v: ModelViewer }).v = v;
    await v.load(`${base}/model.glb`, manifest, parts, rig, undefined, analysis?.visibility?.instances ?? null);
    await P.settle();
    return { instances: v.instanceCount };
  },
  async settle(n = 8) { for (let i = 0; i < n; i++) await frame(); },
  async live() {
    await P.settle(3);
    const url = v.renderer.domElement.toDataURL('image/png');
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
  },
  async snapshot() {
    const url = v.snapshot();
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
  },
};
(window as unknown as { P: typeof P }).P = P;
document.documentElement.dataset.ready = '1';
