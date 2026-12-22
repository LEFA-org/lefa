// 조립 시퀀스 정지 프레임 계산 (scripts/seq-core-frames.mjs가 부른다): 모델 패키지 폴더 → 시퀀스(kind · settings) → 장면 → 고른 프레임의 뷰어 입력(JSON). 사용:
//   tsx scripts/seq-core-frames.mts --model <패키지 폴더> --kind exploded|sequential --seconds 12 --settings '{"reverse":true}' --at 0,0.2,0.5,0.8,1 --out views.json
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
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
writeFileSync(arg('--out')!, JSON.stringify({ instances: model.instances.length, tracks: seq.tracks.length, lastArrival: seq.lastArrival, frames, views: out }));
console.log(`views: ${out.length}, tracks ${seq.tracks.length}, lastArrival ${seq.lastArrival}/${frames}`);
