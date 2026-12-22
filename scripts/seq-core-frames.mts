// 조립 시퀀스(Exploded · Sequential · reverse) 점검 도구 하나: 모델 패키지 폴더 → 시퀀스(kind · settings) → 장면 → (--measure) 통과 방지 수치 → (기본) 실제 브라우저 GPU(ANGLE Metal)로 정지 프레임 PNG.
//   cd apps/api && npx tsx ../../scripts/seq-core-frames.mts --model <패키지 폴더> [--kind exploded|sequential] [--settings '{"reverse":true}'] [--seconds 12] [--at 0,0.2,0.4,0.6,0.8,1]
//       [--tag car-exploded] [--out ~/Downloads/LEFA_seq_core_frames] [--measure [--examples]] [--no-render]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { parsePackageFile } from '../packages/model-package/src';
import { DEFAULT_CAMERA_OPTIONS, createScene, emptySnapshot, evaluate, findPenetrationsInScene, glbJsonEnd, modelInfoOf, modelStateAt, partBoxesFromGlb, sceneFrameView, worldBoxesOf } from '../apps/api/src/lib/media-scene';
import { buildSequence, explodeLayout, explodeOffsetAt } from '../apps/api/src/lib/media-scene/assembly-sequence';

const arg = (k: string, d: string | null = null) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]!; };
const dir = arg('--model')!; const kind = (arg('--kind', 'exploded') as 'exploded' | 'sequential'); const seconds = Number(arg('--seconds', '12')); const fps = 30; const frames = Math.round(seconds * fps);
const settings = JSON.parse(arg('--settings', '{}')!); const at = arg('--at', '0,0.2,0.4,0.6,0.8,1')!.split(',').map(Number);
const parts = parsePackageFile('parts', JSON.parse(readFileSync(join(dir, 'parts.json'), 'utf8')));
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as { model: { bounds: never }; counts: { unique_parts: number } };
const glb = readFileSync(join(dir, 'model.glb')); const end = glbJsonEnd(glb.subarray(0, 20)); const boxes = end ? partBoxesFromGlb(glb.subarray(0, end), manifest.counts.unique_parts) : null;
const model = modelInfoOf(manifest.model.bounds, parts.instances, { colors: parts.colors, parts: boxes ? parts.parts.map((p, i) => (boxes[i] ? { ...p, box: boxes[i] } : p)) : parts.parts, submodels: parts.submodels ?? [] });
const seq = buildSequence(kind, { model, fps, frames, seed: 42, idPrefix: 'seq', endView: { yawDeg: 35, elevationDeg: 14, fill: 0.74 }, settings });
const scene = createScene({ id: 's', durationFrames: frames, kind: 'model', assetRefs: ['m'], animationTracks: seq.tracks, environment: { background: 'studio_light', lighting: { preset: 'studio-3-point', intensity: 1, azimuthDeg: 40 } },
  cameraTrack: { preset: 'orbit', options: { ...DEFAULT_CAMERA_OPTIONS, fov: 32, fill: 0.8, elevationDeg: 22, shots: seq.shots }, keyframes: [] } });
const snap = { ...emptySnapshot({ aspect: '9:16', seconds }), assets: [{ id: 'm', kind: 'model' as const }], scenes: [scene] };
const out = at.map((u) => { const f = Math.min(frames - 1, Math.round(u * (frames - 1))); const fr = evaluate(snap, f, { models: { m: model } })!; return { name: `f${String(f).padStart(4, '0')}`, frame: f, view: sceneFrameView(fr), assembled: fr.model?.assembled ?? null }; });
const layout = explodeLayout(model, seq.tracks[0]?.start ?? {}); const idxOf = new Map(model.instances.map((i, k) => [i.id, k] as const));
const heldAt = seq.tracks.some((t) => t.start) ? (id: string) => { const k = idxOf.get(id); return k === undefined ? null : explodeOffsetAt(layout, k); } : undefined;
if (process.argv.includes('--measure')) {
  const t0 = performance.now(); const pen = findPenetrationsInScene(model, scene, fps, { everyFrames: 1, solidOnly: true, heldAt }); const ms = performance.now() - t0;
  const faded = new Set<string>(); for (let f = 0; f < frames; f++) for (const [id, x] of Object.entries(modelStateAt(scene, model, f, fps).instances)) if (x.opacity !== undefined && x.opacity < 1) faded.add(id);
  if (process.argv.includes('--examples')) { const w = worldBoxesOf(model)!; for (const e of pen.examples.slice(0, 12)) { const b = (k: number) => Array.from(w.box.slice(k * 6, k * 6 + 6)).map((v) => +v.toFixed(1)); console.log('ex', e.frame, 'offset', e.offset.map((v) => +v.toFixed(1)), 'part', e.part, model.parts?.[model.instances[e.part]!.part!]?.name, b(e.part), 'other', e.other, model.parts?.[model.instances[e.other]!.part!]?.name, b(e.other)); } }
  console.log(`measure ${kind}${settings.reverse ? ' reversed' : ''}: ${model.instances.length} parts, checked=${pen.checked}, overlapping pairs ${pen.pairs} (${pen.partsHit} parts), waiting-part overlaps ${pen.heldPairs ?? '-'} (${pen.heldParts ?? '-'} parts), floor parts ${pen.floorParts}, fade-in-place ${faded.size}, verify ${ms.toFixed(0)} ms`);
}
console.log(`tracks ${seq.tracks.length}, lastArrival ${seq.lastArrival}/${frames}`);
if (process.argv.includes('--no-render')) process.exit(0);

// ── 그리기: 뷰어 showSceneFrame (packages/viewer/perf/seq-frames.ts)를 묶어 chromium에서 ──
const root = new URL('..', import.meta.url).pathname; const modelDir = resolve(dir); const out2 = resolve(arg('--out', join(homedir(), 'Downloads/LEFA_seq_core_frames'))!); const tag = arg('--tag', 'model')!;
const work = join(root, '.perf'); mkdirSync(work, { recursive: true }); mkdirSync(out2, { recursive: true });
const { build } = await import('esbuild'); const { chromium } = await import('playwright');
await build({ entryPoints: [join(root, 'packages/viewer/perf/seq-frames.ts')], bundle: true, format: 'esm', outfile: join(work, 'seq-frames.js'), logLevel: 'warning', nodePaths: [join(root, 'packages/viewer/node_modules')] });
writeFileSync(join(work, 'seq-frames.html'), '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#16181c}#stage{width:540px;height:960px}</style><div id="stage"></div><script type="module" src="seq-frames.js"></script>');
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary' };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url!, 'http://x').pathname);
  const file = path.startsWith('/fx/') ? join(modelDir, path.slice(4)) : join(work, path);
  if (!file.startsWith(path.startsWith('/fx/') ? modelDir : work) || !existsSync(file)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
}).listen(0);
const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage(); const errors: string[] = [];
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.goto(`${origin}/seq-frames.html`); await p.waitForSelector('html[data-ready]', { state: 'attached' });
  type W = { P: { load(b: string): unknown; show(v: unknown): string } };
  console.log('model', JSON.stringify(await p.evaluate((b) => (window as unknown as W).P.load(b), `${origin}/fx`)), 'instances', model.instances.length);
  for (const v of out) {
    if (!v.view) continue;
    const b64 = await p.evaluate((f) => (window as unknown as W).P.show(f), v.view);
    const file = join(out2, `${tag}-${v.name}.png`); writeFileSync(file, Buffer.from(b64, 'base64')); console.log(file, 'assembled', v.assembled);
  }
  console.log('errors', JSON.stringify(errors));
} finally { await browser.close(); server.close(); }
