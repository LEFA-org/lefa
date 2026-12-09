// 큰 모델 성능 측정 (05-11 · 05-12) — scripts/perf-viewer.mjs가 번들해서 브라우저에 띄우고 window.perf를 부른다
import { Vector3, type InstancedMesh, type Mesh, type BufferGeometry } from 'three';
import type { Manifest, PartsFile, RigFile } from '@lefa/model-package';
import { ModelViewer, type Pin, type ScreenPin } from '../src';

const host = document.getElementById('stage')!;
let v: ModelViewer;
let last: ScreenPin[] = [];
let frames = 0;

const frame = () => new Promise<number>((r) => requestAnimationFrame(r));
const stats = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const at = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0;
  const r = (x: number) => Math.round(x * 100) / 100;
  return { n: s.length, avg: r(s.reduce((a, b) => a + b, 0) / (s.length || 1)), p95: r(at(0.95)), max: r(s[s.length - 1] ?? 0) };
};
// 같은 점을 고르도록 고정 난수
const rng = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** 그리는 데 쓰는 버퍼 크기 (형상 · 인스턴스 행렬 · 색) — GPU 메모리의 대부분 */
function bufferBytes(): number {
  const seen = new Set<unknown>(); let n = 0;
  const add = (a: { array: ArrayLike<number> & { byteLength: number } } | null | undefined) => { if (a && !seen.has(a)) { seen.add(a); n += a.array.byteLength; } };
  v.scene.traverse((o) => {
    const m = o as Mesh & Partial<InstancedMesh>;
    if (!m.isMesh) return;
    const g = m.geometry as BufferGeometry;
    for (const a of Object.values(g.attributes)) add(a as never);
    add(g.index as never); add(m.instanceMatrix as never); add(m.instanceColor as never);
  });
  return n;
}

// tick(프레임마다 하는 일) 시간을 잰다 — 비공개지만 측정용으로 감싼다
function timeTicks(): () => number[] {
  const out: number[] = [];
  const o = v as unknown as { tick: () => void };
  const orig = o.tick.bind(v);
  o.tick = () => { const t = performance.now(); orig(); out.push(performance.now() - t); };
  return () => { o.tick = orig; return out; };
}

const api = {
  async load(base: string) {
    const t0 = performance.now();
    const get = (f: string) => fetch(`${base}/${f}`).then((r) => r.json());
    const [manifest, parts, rig, analysis] = await Promise.all([get('manifest.json'), get('parts.json'), get('rig.json'), get('analysis.json').catch(() => null)]) as [Manifest, PartsFile, RigFile, { visibility?: { instances: Record<string, number> } } | null];
    const tJson = performance.now();
    v = new ModelViewer(host);
    v.onFrame = (p) => { last = p; frames++; };
    await v.load(`${base}/model.glb`, manifest, parts, rig, undefined, analysis?.visibility?.instances ?? null);
    const tLoad = performance.now();
    await frame(); await frame();
    const gl = v.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      instances: v.instanceCount, triangles: manifest.counts.triangles, drawn: v.renderer.info.render.triangles,
      // 안에 묻힌 부품: 완성 모습에서 몸통만, 조립 단계에서는 온전히
      simplified: v.simplifiedCopies, simplifiedInSteps: (() => { v!.setStep(1); const n = v!.simplifiedCopies; v!.setStep(null); return n; })(),
      gpu: String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)),
      ms: { json: Math.round(tJson - t0), glb: Math.round(tLoad - tJson), firstFrame: Math.round(performance.now() - t0) },
      bufferMB: Math.round(bufferBytes() / 1e5) / 10,
      size: [host.clientWidth, host.clientHeight, v.renderer.getPixelRatio()],
    };
  },

  /** ms 동안 모델 둘레를 돈다: rAF 간격(실제 프레임 시간)과 tick 시간(메인 스레드 일) */
  async orbit(ms: number) {
    const c = v.getCamera(); const target = new Vector3(...c.target);
    const off = new Vector3(...c.position).sub(target);
    const stop = timeTicks(); const gaps: number[] = [];
    let prev = await frame(); const end = prev + ms; let a = 0;
    while (prev < end) {
      a += 0.02;
      const p = off.clone().applyAxisAngle(new Vector3(0, 1, 0), a).add(target);
      v.setCamera({ ...c, position: p.toArray() as [number, number, number] });
      const t = await frame(); gaps.push(t - prev); prev = t;
    }
    const ticks = stop();
    v.setCamera(c);
    const info = v.renderer.info.render;
    return { frame: stats(gaps.slice(2)), tick: stats(ticks.slice(2)), drawCalls: info.calls, triangles: info.triangles };
  },

  /** GPU가 다 그릴 때까지 기다린 한 장의 시간 (vsync와 상관없이 그리는 비용) */
  async renderCost(n: number) {
    const gl = v.renderer.getContext(); const px = new Uint8Array(4); const out: number[] = [];
    for (let i = 0; i < n; i++) {
      const t = performance.now();
      v.renderer.render(v.scene, v.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      out.push(performance.now() - t);
    }
    return stats(out.slice(3));
  },

  /** 배율을 바꿔 그리는 비용 — 화면 크기에 비례하면 픽셀(fill), 그대로면 삼각형(정점) 쪽이 병목 */
  async renderCostAt(ratio: number, n: number) {
    const prev = v.renderer.getPixelRatio(); v.renderer.setPixelRatio(ratio); v.renderer.setSize(host.clientWidth, host.clientHeight, false);
    const r = await api.renderCost(n);
    v.renderer.setPixelRatio(prev); v.renderer.setSize(host.clientWidth, host.clientHeight, false);
    return r;
  },

  /** 화면 아무 데나 눌러서 맞은 점에 핀 n개 */
  addPins(n: number) {
    const r = rng(7); const w = host.clientWidth, h = host.clientHeight; const pins: Pin[] = [];
    for (let tries = 0; pins.length < n && tries < n * 40; tries++) {
      const hit = v.pick(w * (0.15 + 0.7 * r()), h * (0.15 + 0.7 * r()));
      if (hit) pins.push({ number: pins.length + 1, partId: hit.id, localPoint: hit.localPoint, status: 'open' });
    }
    v.pins = pins;
    return pins.length;
  },

  /** 마우스를 올리는 것처럼 n번 고르기 */
  pickCost(n: number) {
    const r = rng(11); const w = host.clientWidth, h = host.clientHeight; const out: number[] = []; let hits = 0;
    for (let i = 0; i < n; i++) {
      const t = performance.now();
      if (v.pick(w * r(), h * r())) hits++;
      out.push(performance.now() - t);
    }
    return { ...stats(out), hits };
  },

  /**
   * 핀 가림 정확도: 여러 시점에서 GPU ID 버퍼 판정과 레이캐스트 판정을 비교한다.
   * 다른 핀은 하나씩 적어 둔다. 이 측정이 없는 뷰어(바꾸기 전)면 null
   */
  async occlusion(views: number) {
    const o = v as unknown as { pinOcclusion?: 'gpu' | 'ray' };
    if (!('pinOcclusion' in o)) return null;
    const c = v.getCamera(); const target = new Vector3(...c.target); const off = new Vector3(...c.position).sub(target);
    const settle = async () => { const f = frames; for (let i = 0; i < 30 && (frames === f || i < 4); i++) await frame(); for (let i = 0; i < 8; i++) await frame(); return last; };
    let total = 0, same = 0, behind = 0; const diff: { view: number; pin: number; gpu: boolean; ray: boolean }[] = [];
    for (let k = 0; k < views; k++) {
      const p = off.clone().applyAxisAngle(new Vector3(0, 1, 0), (k / views) * Math.PI * 2).add(target);
      const cam = { ...c, position: p.toArray() as [number, number, number] };
      o.pinOcclusion = 'ray'; v.setCamera(cam); const ray = await settle();
      o.pinOcclusion = 'gpu'; v.setCamera({ ...cam }); v.pins = [...v.pins]; const gpu = await settle();
      for (const g of gpu) {
        const r = ray.find((x) => x.number === g.number);
        if (!r || !g.visible) continue;
        total++; if (r.behind) behind++;
        if (r.behind === g.behind) same++; else diff.push({ view: k, pin: g.number, gpu: g.behind, ray: r.behind });
      }
    }
    v.setCamera(c);
    return { total, behindByRay: behind, agree: total ? Math.round((same / total) * 1000) / 1000 : 1, diff: diff.slice(0, 20) };
  },

  /** 테두리를 켜고(처음 켤 때 선 형상을 만든다) 첫 프레임까지의 시간 · 그 뒤 그리기 버퍼 크기. 'off'면 끈다 */
  async edges(mode: 'off' | 'thin' | 'bold') {
    const t = performance.now(); v.setEdges(mode); await frame();
    return { ms: Math.round(performance.now() - t), bufferMB: Math.round(bufferBytes() / 1e5) / 10 };
  },

  /** 품질 (R5): Realistic(둥근 모서리)을 켜고 첫 프레임까지 — 셰이더는 그대로라 uniform 하나만 바뀐다 */
  async quality(q: 'standard' | 'realistic') {
    const t = performance.now(); v.setQuality(q); await frame();
    return { ms: Math.round(performance.now() - t) };
  },

  heapMB() { const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory; return m ? Math.round(m.usedJSHeapSize / 1e5) / 10 : null; },
};

(window as unknown as { perf: typeof api }).perf = api;
document.documentElement.dataset.ready = '1';
