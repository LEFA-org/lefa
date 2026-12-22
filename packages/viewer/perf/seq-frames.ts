// 조립 시퀀스 코어 정지 프레임 확인 페이지 — scripts/seq-core-frames.mts가 번들해 브라우저(GPU)에 띄운다. 뷰어만 본다: 서버가 평가한 장면 프레임(카메라 · 부품 상태 · 강조)을 showSceneFrame으로 그려 PNG로 남긴다
import type { Manifest, PartsFile, RigFile } from '@lefa/model-package';
import * as lib from '../src';

const host = document.getElementById('stage')!;
const frame = () => new Promise<number>((r) => requestAnimationFrame(r));
let v: lib.ModelViewer;
const P = {
  async load(base: string) {
    const get = (f: string) => fetch(`${base}/${f}`).then((r) => r.json());
    const [manifest, parts, rig, analysis] = await Promise.all([get('manifest.json'), get('parts.json'), get('rig.json').catch(() => null), get('analysis.json').catch(() => null)]) as [Manifest, PartsFile, RigFile | null, { visibility?: { instances?: Record<string, number> } } | null];
    v = new lib.ModelViewer(host);
    await v.load(`${base}/model.glb`, manifest, parts, rig, undefined, analysis?.visibility?.instances ?? null);
    await P.settle();
    return { instances: v.instanceCount, host: [host.clientWidth, host.clientHeight] };
  },
  async settle(n = 6) { for (let i = 0; i < n; i++) await frame(); },
  async show(f: Parameters<lib.ModelViewer['showSceneFrame']>[0]) { v.showSceneFrame(f); await P.settle(4); const url = v.snapshot(); return url.slice(url.indexOf(',') + 1); },
};
(window as unknown as { P: typeof P }).P = P;
document.documentElement.setAttribute('data-ready', '1');
