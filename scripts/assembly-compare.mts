// 조립 비교 페이지 (S0): 모델 × 조립 템플릿 격자의 품질 지표(M1~M12 · M15~M19)와 컨택트 시트를 ~/Downloads/LEFA-조립-비교/index.html 한 장에 만든다.
// 지표는 evaluate()가 내는 프레임만 읽는 순수 함수(apps/api/src/lib/media-scene/assembly-metrics)가 잰다 — 미리보기 · 내보내기와 같은 값이다. 동작을 바꾸지 않는 개발 도구다.
//   pnpm -s assembly:compare [--aspect 9:16|16:9] [--tag baseline] [--against <이전 tag>] [--out ~/Downloads/LEFA-조립-비교] [--templates a,b,…] [--models car,cube,ginger,ginger-nosteps]
//        (--templates에 guided를 넣으면 템플릿이 아니라 조립 시퀀스 Guided를 직접 부른다 — Exploded Assembly 장면 틀의 조립 장면만 Guided로 바꾼다)
//        [--package 이름=<패키지 폴더>]… (litor-pack 출력: manifest.json · parts.json · model.glb — 실제 모델을 더한다) [--frames 8] [--no-render] [--video [--video-step 2]]
//        [--zones <파일.json>] (모델 이름 → 인스턴스 칸마다 구역 번호 배열, -1 = 없음)
//        [--groups <파일.json>] (모델 이름 → 조립 덩어리 목록(AssemblyGroup[]) — "조립" 템플릿 열을 그 덩어리 · 각도 · 속도로 만든다. 없는 모델은 자동 순서)
//        M16 · M17과 구역 띠는 guided를 쓰는 열(guided, 스타일이 guided인 "조립" 템플릿)에서 assemblyZones(model)로 자동으로 잰다. --zones에 그 모델이 있으면 그 표를 대신 쓴다. 나머지 템플릿은 "해당 없음"
// 컨택트 시트 · 영상은 실제 GPU(ANGLE Metal, E2E_GPU=1과 같은 새 헤드리스)로 뷰어를 그린다. 그릴 수 있는 모델 = GLB가 있는 것 (--package, 그리고 litor-pack이 있으면 Gingerbread House 샘플).
// 기본 모델 넷은 테스트 fixture(apps/api/test/media-seq-fixtures): car 61(상자 없음) · cube 178(합성) · ginger 1461(단계 · 서브모델) · ginger-nosteps 1461(단계 없음)
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { parsePackageFile } from '../packages/model-package/src';
import { buildProjectFromTemplate, evaluate, glbJsonEnd, lastApproachStats, modelInfoOf, partBoxesFromGlb, sceneFrameView, type ModelInfo, type ProjectSnapshot } from '../apps/api/src/lib/media-scene';
import { guidedNaturalFrames } from '../apps/api/src/lib/media-scene/assembly-sequence';
import { assemblyZones } from '../apps/api/src/lib/media-scene/assembly-sequence/zones';
import { heroEndView, setSnapshotSceneSequence } from '../apps/api/src/lib/media-scene/scene-sequence';
import { collectSeries, measureSeries, partLives, partSolidsFromGlb, zoneSpans, type AssemblyReport, type MeshHit, type MetricResult, type PartSolid, type ZoneOf } from '../apps/api/src/lib/media-scene/assembly-metrics';
import { big, car, cube, ginger } from '../apps/api/test/media-seq-fixtures';

const args = process.argv.slice(2);
const arg = (k: string, d: string | null = null) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]!; };
const all = (k: string) => args.flatMap((a, i) => (a === k ? [args[i + 1]!] : []));
const root = new URL('..', import.meta.url).pathname;
const aspect = arg('--aspect', '9:16') as '9:16' | '16:9'; const tag = arg('--tag', 'baseline')!; const against = arg('--against');
const out = resolve((arg('--out', join(homedir(), 'Downloads/LEFA-조립-비교'))!).replace(/^~/, homedir()));
const SLUGS = (arg('--templates', 'cinematic-reveal,assembly-preview,satisfying-build-v2,build-story,exploded-assembly,dynamic-assembly')!).split(',');
const NAMES: Record<string, string> = { assembly: 'Assembly (guided style)', 'cinematic-reveal': 'Cinematic Showcase (Build)', 'assembly-preview': 'Assembly Preview', 'satisfying-build-v2': 'Satisfying Build', 'build-story': 'Build Story', 'exploded-assembly': 'Exploded Assembly', 'dynamic-assembly': 'Dynamic Assembly', guided: 'Guided (by the manual)' };
const sheetFrames = Number(arg('--frames', '8')); const render = !args.includes('--no-render'); const video = args.includes('--video'); const videoStep = Number(arg('--video-step', '2'));
mkdirSync(out, { recursive: true });

// ── 모델 ──
type Entry = { name: string; label: string; model: ModelInfo; source: string; /** 그릴 수 있으면 패키지 폴더 + 모델의 인스턴스 i → 패키지의 인스턴스 id */ pack: { dir: string; ids: string[] } | null };
const entries: Entry[] = [];
function fromPackage(dir: string): { model: ModelInfo; ids: string[] } {
  const parts = parsePackageFile('parts', JSON.parse(readFileSync(join(dir, 'parts.json'), 'utf8')));
  const conn = existsSync(join(dir, 'connections.json')) ? parsePackageFile('connections', JSON.parse(readFileSync(join(dir, 'connections.json'), 'utf8'))) : null;
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as { model: { bounds: never }; counts: { unique_parts: number } };
  const glb = readFileSync(join(dir, 'model.glb')); const end = glbJsonEnd(glb.subarray(0, 20)); const boxes = end ? partBoxesFromGlb(glb.subarray(0, end), manifest.counts.unique_parts) : null;
  const model = modelInfoOf(manifest.model.bounds, parts.instances, { colors: parts.colors, parts: boxes ? parts.parts.map((p, i) => (boxes[i] ? { ...p, box: boxes[i] } : p)) : parts.parts, submodels: parts.submodels ?? [], ...(conn?.edges.length ? { links: conn.edges.map((e) => ({ a: e.a, b: e.b, kind: e.kind })) } : {}) });
  return { model, ids: parts.instances.map((i) => i.id) };
}
/** litor-pack으로 Gingerbread House 샘플을 패키지로 (있을 때만) — fixture ginger와 인스턴스 순서 · 위치가 같은지 확인한다 */
function gingerPack(): string | null {
  const bin = process.env.LITOR_PACK_BIN ?? '/Users/shinyj/projects/product/legos/litor/target/release/litor-pack'; const sample = join(root, 'apps/worker/seed/samples/gingerbread-house-10267.mpd');
  if (!existsSync(bin) || !existsSync(sample)) return null;
  const dir = join(tmpdir(), 'lefa-asm-compare', 'ginger-pack');
  if (!existsSync(join(dir, 'model.glb'))) { mkdirSync(dir, { recursive: true }); const r = spawnSync(bin, [sample, '-o', dir, '--ldraw', process.env.LDRAW_DIR ?? join(homedir(), 'ldraw')], { encoding: 'utf8' }); if (r.status !== 0) return null; }
  return dir;
}
const sameLayout = (model: ModelInfo, ids: string[], pk: ModelInfo) => model.instances.length === pk.instances.length && model.instances.every((i, k) => i.transform && pk.instances[k]!.transform && [12, 13, 14].every((c) => Math.abs(i.transform![c]! - pk.instances[k]!.transform![c]!) < 1e-3)) && ids.length === pk.instances.length;
const want = new Set((arg('--models', 'car,cube,ginger,ginger-nosteps')!).split(','));
const gp = render || args.includes('--mesh') ? gingerPack() : null; // --mesh: 그리지 않아도 GLB를 읽어 M20(실제 형상 관통)을 잰다
const gm = gp ? fromPackage(gp) : null;
const fixtures: [string, string, () => ModelInfo, string][] = [
  ['car', 'Sample Car (61 parts, steps, no part boxes)', car, 'fixture'], ['cube', 'Cube (178 parts, synthetic, steps)', cube, 'fixture'],
  ['ginger', 'Gingerbread House (1461 parts, steps + submodels)', () => ginger(), 'fixture'], ['ginger-nosteps', 'Gingerbread House without steps (1461 parts)', () => ginger({ steps: 'zero' }), 'fixture'], ['big', 'Synthetic 5000 parts', big, 'fixture'],
];
for (const [name, label, mk, source] of fixtures) {
  if (!want.has(name)) continue; const model = mk(); let pack: Entry['pack'] = null;
  if (gp && gm && name.startsWith('ginger') && sameLayout(model, gm.ids, gm.model)) pack = { dir: gp, ids: gm.ids };
  entries.push({ name, label, model, source, pack });
}
for (const p of all('--package')) { const [name, d] = p.split('='); const { model, ids } = fromPackage(resolve(d!)); entries.push({ name: name!, label: `${name} (${model.instances.length} parts, package)`, model, source: 'package', pack: { dir: resolve(d!), ids } }); }
if (!entries.length) { console.error('no models'); process.exit(1); }

const notes: string[] = [];

// ── 구역표 ──
// 구역을 쓰는 것은 guided뿐이라, 장면의 시퀀스가 guided인 열만 잰다 (나머지는 null = "해당 없음"). 표는 assemblyZones(model) — --zones 파일에 그 모델이 있으면 그것
const zoneFile = arg('--zones');
const zoneTables = zoneFile ? (JSON.parse(readFileSync(resolve(zoneFile), 'utf8')) as Record<string, number[]>) : {};
for (const name of Object.keys(zoneTables)) if (!entries.some((e) => e.name === name)) { const note = `--zones: no model named "${name}" in this run (models: ${entries.map((e) => e.name).join(', ')}) — that table is not used.`; notes.push(note); console.error(`warning: ${note}`); }
const autoZones = new Map<string, ZoneOf>();
const zonesFor = (e: Entry, snap: ProjectSnapshot): ZoneOf | null => {
  if (!snap.scenes.some((s) => s.sequence?.kind === 'guided')) return null;
  if (Object.hasOwn(zoneTables, e.name)) return zoneTables[e.name]!;
  return autoZones.get(e.name) ?? autoZones.set(e.name, assemblyZones(e.model).zoneOf).get(e.name)!;
};

// ── 측정 ──
type Band = { from: number; to: number; rows: { zone: number; spans: [number, number][] }[] };
type Cell = { model: string; template: string; durationFrames: number; report: AssemblyReport; coldPlanMs: number; boxTests: number; seriesMs: number; assembled: number; sheet?: string; video?: string; band?: Band };
const hasSteps = (m: ModelInfo) => m.instances.some((i) => (i.step ?? 0) > 0);
/** slug 뒤에 ':스타일'을 붙이면 그 조립 스타일로 (assembly:exploded = "조립" 템플릿의 퍼져서 모이기) */
const groupsFile = arg('--groups'); const groupsByModel: Record<string, unknown> = groupsFile ? JSON.parse(readFileSync(resolve(groupsFile.replace(/^~/, homedir())), 'utf8')) : {};
const groupsOf = (m: ModelInfo): unknown => { const e = entries.find((x) => x.model === m); return e ? groupsByModel[e.name] : undefined; };
const templateSnap = (full: string, m: ModelInfo, seconds?: number): ProjectSnapshot => { const [slug, variant] = full.split(':'); const groups = slug === 'assembly' ? groupsOf(m) : undefined; return buildProjectFromTemplate(slug as never, { ...(variant ? { variant } : {}), aspect, hasModel: true, modelAssetId: 'm', title: 'Compare', creator: 'Lefa', partCount: m.instances.length, model: m, hasBuildSteps: hasSteps(m), buildFirst: true, ...(seconds ? { length: { mode: 'target' as const, seconds } } : {}), ...(groups ? { asmGroups: groups } : {}) } as never).snapshot; };
/** Guided: Exploded Assembly의 Hook · Reveal 사이 조립 장면을 Guided의 자연스러운 길이로 맞추고 시퀀스를 Guided로 바꾼다 */
function guidedSnap(m: ModelInfo): ProjectSnapshot {
  const base = templateSnap('exploded-assembly', m); const others = base.scenes.filter((x) => x.id !== 'scene-2').reduce((n, x) => n + x.durationFrames, 0);
  const nat = guidedNaturalFrames({ model: m, fps: base.fps, seed: 42, idPrefix: 'scene-2-anim', endView: heroEndView(null) });
  const snap = templateSnap('exploded-assembly', m, Math.ceil((others + nat) / base.fps));
  const r = setSnapshotSceneSequence(snap, 'scene-2', { kind: 'guided' }, m); if (!r.ok) throw new Error(`guided: ${r.reason}`); return r.snapshot;
}
/** M20의 부품 속: 패키지의 model.glb에서 (부품 종류의 상자가 모델과 맞을 때만 — fixture와 패키지의 부품 번호가 다르면 재지 않는다) */
const solidCache = new Map<string, (PartSolid | null)[] | null>();
function solidsFor(e: Entry): (PartSolid | null)[] | null {
  if (!e.pack || args.includes('--no-mesh')) return null;
  let all = solidCache.get(e.pack.dir);
  if (all === undefined) { const glb = join(e.pack.dir, 'model.glb'); all = existsSync(glb) ? partSolidsFromGlb(readFileSync(glb), 100000) : null; solidCache.set(e.pack.dir, all); }
  if (!all) return null;
  const parts = e.model.parts ?? []; let bad = 0;
  const out = parts.map((p, i) => { const s = all![i] ?? null; if (!s || !p.box) return null; const ok = [0, 1, 2].every((a) => Math.abs(s.lo[a]! - p.box![a]!) < 1.5 && Math.abs(s.hi[a]! - p.box![3 + a]!) < 1.5); if (!ok) bad++; return ok ? s : null; });
  if (bad) notes.push(`${e.name}: ${bad} part kinds have a shape that does not match the model's box — M20 skips them`);
  return out.some(Boolean) ? out : null;
}
const buildFor = (slug: string, m: ModelInfo): ProjectSnapshot => (slug === 'guided' ? guidedSnap(m) : templateSnap(slug, m));
const cells: Cell[] = []; const snaps = new Map<string, ProjectSnapshot>();
for (const e of entries) for (const slug of SLUGS) {
  const snap = buildFor(slug, e.model); snaps.set(`${e.name}|${slug}`, snap);
  const firstAsm = snap.scenes.filter((s) => s.kind === 'model' && s.animationTracks.some((a) => a.kind === 'assemble' && !a.unplaced)).sort((a, b) => a.startFrame - b.startFrame)[0];
  const t0 = performance.now(); if (firstAsm) evaluate(snap, firstAsm.startFrame + 1, { models: { m: e.model } }); const coldPlanMs = performance.now() - t0; const boxTests = lastApproachStats().boxTests;
  const t1 = performance.now(); const series = collectSeries(snap, e.model); const seriesMs = performance.now() - t1; const zoneOf = zonesFor(e, snap); const report = measureSeries(series, { zoneOf, solids: solidsFor(e) });
  if (!report.metrics.some((x) => x.id === 'M20')) { report.metrics.push({ id: 'M20', name: 'Shape penetration', pass: null, summary: 'no part shapes (needs a package with model.glb)', values: {} }); report.unmeasured++; }
  const m20 = report.metrics.find((x) => x.id === 'M20') as (MetricResult & { hits?: MeshHit[] }) | undefined;
  if (m20?.hits?.length) { const nm = (k: number) => `#${k} ${e.model.parts?.[e.model.instances[k]!.part ?? -1]?.name ?? '?'}`; process.stderr.write(`  M20 ${e.name} × ${slug}: ${m20.summary}\n${m20.hits.slice(0, Number(arg('--hits', '12'))).map((h) => `    ${nm(h.k)} through ${nm(h.q)} [${h.other}] at frame ${h.frame} (${h.mm3.toFixed(1)} mm³, ${h.frames} frames)`).join('\n')}\n`); }
  const asmScenes = series.scenes.filter((s) => s.assembly); const lives = partLives(series);
  const band = zoneOf && asmScenes.length && zoneOf.length === e.model.instances.length ? { from: Math.min(...asmScenes.map((s) => s.start)), to: Math.max(...asmScenes.map((s) => s.start + s.length)), rows: zoneSpans(series, zoneOf, lives) } : undefined;
  cells.push({ model: e.name, template: slug, durationFrames: snap.durationFrames, report, coldPlanMs, boxTests, seriesMs, assembled: lives.length, ...(band ? { band } : {}) });
  process.stderr.write(`measured ${e.name} × ${slug}: pass ${report.passed} fail ${report.failed} n/a ${report.unmeasured}\n`);
}

// ── 컨택트 시트 (실제 GPU 뷰어) ──
const sharp = createRequire(new URL('../apps/api/package.json', import.meta.url))('sharp') as (input?: unknown, opts?: unknown) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
const dims = aspect === '9:16' ? { w: 540, h: 960 } : { w: 960, h: 540 };
const renderable = render ? entries.filter((e) => e.pack) : [];
mkdirSync(join(out, 'sheets'), { recursive: true });
if (render && !renderable.length) notes.push('Contact sheets: no model with a GLB package (litor-pack output) was available — metrics only.');
if (renderable.length) {
  const work = join(tmpdir(), 'lefa-asm-compare'); mkdirSync(work, { recursive: true });
  const { build } = await import('esbuild'); const { chromium } = await import('playwright');
  await build({ entryPoints: [join(root, 'packages/viewer/perf/seq-frames.ts')], bundle: true, format: 'esm', outfile: join(work, 'seq-frames.js'), logLevel: 'warning', nodePaths: [join(root, 'packages/viewer/node_modules')] });
  writeFileSync(join(work, 'seq-frames.html'), `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#16181c}#stage{width:${dims.w}px;height:${dims.h}px}</style><div id="stage"></div><script type="module" src="seq-frames.js"></script>`);
  const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary' };
  let packDir = ''; const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url!, 'http://x').pathname); const inFx = path.startsWith('/fx/'); const file = inFx ? join(packDir, path.slice(4)) : join(work, path); const base = inFx ? packDir : work;
    if (!file.startsWith(base) || !existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  }).listen(0);
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  try {
    for (const e of renderable) {
      packDir = e.pack!.dir; const ctx = await browser.newContext({ viewport: { width: dims.w, height: dims.h }, deviceScaleFactor: 1 }); const p = await ctx.newPage(); const errors: string[] = [];
      p.on('pageerror', (er) => errors.push(er.message)); p.on('console', (m) => m.type() === 'error' && !m.location().url.endsWith('/favicon.ico') && errors.push(m.text()));
      await p.goto(`${origin}/seq-frames.html`); await p.waitForSelector('html[data-ready]', { state: 'attached' });
      type W = { P: { load(b: string): unknown; show(v: unknown): string } };
      await p.evaluate((b) => (window as unknown as W).P.load(b), `${origin}/fx`);
      const rekey = (inst: Record<string, unknown> | null) => { if (!inst) return inst; const o: Record<string, unknown> = {}; const idx = new Map(e.model.instances.map((i, k) => [i.id, k] as const)); for (const [id, v] of Object.entries(inst)) { const k = idx.get(id); o[k === undefined ? id : e.pack!.ids[k]!] = v; } return o; };
      for (const slug of SLUGS) {
        const snap = snaps.get(`${e.name}|${slug}`)!; const cell = cells.find((c) => c.model === e.name && c.template === slug)!;
        const asm = snap.scenes.filter((s) => s.kind === 'model' && s.animationTracks.some((a) => a.kind === 'assemble' && !a.unplaced)); if (!asm.length) continue;
        const a = Math.min(...asm.map((s) => s.startFrame)), b = Math.max(...asm.map((s) => s.startFrame + s.durationFrames - 1));
        const shot = async (f: number): Promise<Buffer | null> => {
          const fr = evaluate(snap, f, { models: { m: e.model } }); const view = fr ? sceneFrameView(fr) : null; if (!view) return null;
          const v = { ...view, instances: rekey(view.instances as Record<string, unknown> | null) };
          return Buffer.from(await p.evaluate((x) => (window as unknown as W).P.show(x), v as never), 'base64');
        };
        // 시트: 조립 구간을 같은 간격으로 sheetFrames장
        const picks = Array.from({ length: sheetFrames }, (_, i) => Math.round(a + ((b - a) * i) / Math.max(1, sheetFrames - 1)));
        const tw = aspect === '9:16' ? 180 : 320, th = aspect === '9:16' ? 320 : 180; const tiles: Buffer[] = [];
        for (const f of picks) { const png = await shot(f); tiles.push(png ? await sharp(png).resize(tw, th).png().toBuffer() : await sharp({ create: { width: tw, height: th, channels: 3, background: '#222' } }).png().toBuffer()); }
        const file = `${e.name}__${slug.replace(':', '-')}__${aspect.replace(':', 'x')}.png`;
        await sharp({ create: { width: tw * tiles.length, height: th, channels: 3, background: '#16181c' } }).composite(tiles.map((input, i) => ({ input, left: i * tw, top: 0 }))).png().toFile(join(out, 'sheets', file)); cell.sheet = `sheets/${file}`;
        if (video) {
          if (!spawnSync('ffmpeg', ['-version']).status) {
            const fdir = join(work, `frames-${e.name}-${slug.replace(':', '-')}`); rmSync(fdir, { recursive: true, force: true }); mkdirSync(fdir, { recursive: true }); let n = 0;
            for (let f = a; f <= b; f += videoStep) { const png = await shot(f); if (png) writeFileSync(join(fdir, `f${String(n++).padStart(5, '0')}.png`), png); }
            const mp4 = `${e.name}__${slug.replace(':', '-')}__${aspect.replace(':', 'x')}.mp4`; mkdirSync(join(out, 'videos'), { recursive: true });
            const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(snap.fps / videoStep), '-i', join(fdir, 'f%05d.png'), '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(out, 'videos', mp4)]);
            if (r.status === 0) cell.video = `videos/${mp4}`; else notes.push(`ffmpeg failed for ${e.name} × ${slug}`);
            rmSync(fdir, { recursive: true, force: true });
          } else if (!notes.some((x) => x.startsWith('ffmpeg'))) notes.push('ffmpeg not found — still contact sheets only.');
        }
        process.stderr.write(`rendered ${e.name} × ${slug}\n`);
      }
      if (errors.length) notes.push(`browser errors for ${e.name}: ${[...new Set(errors)].slice(0, 3).join(' | ')}`);
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); }
}

// ── 결과 저장 · 표 ──
const commit = (() => { try { return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(); } catch { return 'unknown'; } })();
const meta = { generated: new Date().toISOString(), commit, aspect, tag, models: entries.map((e) => ({ name: e.name, label: e.label, parts: e.model.instances.length, source: e.source, rendered: !!e.pack, steps: hasSteps(e.model) })), templates: SLUGS };
const prev = against && existsSync(join(out, `results-${against}-${aspect.replace(':', 'x')}.json`)) ? (JSON.parse(readFileSync(join(out, `results-${against}-${aspect.replace(':', 'x')}.json`), 'utf8')) as { cells: Cell[] }) : null;
writeFileSync(join(out, `results-${tag}-${aspect.replace(':', 'x')}.json`), JSON.stringify({ ...meta, cells }, null, 1));
if (against && !prev) notes.push(`--against ${against}: results-${against}-${aspect.replace(':', 'x')}.json not found.`);

const IDS = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9', 'M10', 'M11', 'M12', 'M15', 'M16', 'M17', 'M18', 'M19', 'M21', 'M22', 'M20'];
const pct = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`;
/** 표 칸에 쓰는 한 줄 수치 */
function headline(m: MetricResult): string {
  const v = m.values; if (m.pass === null && !Object.keys(v).length) return 'n/a';
  switch (m.id) {
    case 'M1': return `${v.hitParts}/${v.moved}`; case 'M2': return pct(v.inPlaceFrac!); case 'M3': return `${pct(v.tooShortFrac!, 0)} · ${v.medianFrames}f`; case 'M4': return pct(v.unsupportedFrac!);
    case 'M5': return pct(v.offFrac!, 0); case 'M6': return `${v.startLiftKnown ? `${v.startLiftMm!.toFixed(1)}mm` : '–'} · ${v.endResidual}`; case 'M7': return `${v.fadeParts} · ${v.maxHighlight!.toFixed(2)}`;
    case 'M8': return `${v.maxSpeedDegPerS!.toFixed(0)}°/s`; case 'M9': return `${v.maxNew}`; case 'M10': return v.samples ? pct(v.inFrame!, 0) : '–'; case 'M11': return `${v.events}`; case 'M12': return `${v.idleS!.toFixed(2)}s`;
    case 'M15': return `${pct(v.multiFrac!)} · ${pct(v.jumpFrac!)}`; case 'M16': return `${pct(v.mixedFrac!)} · ${pct(v.outsideFrac!)} · ${v.minSwitchGapS === undefined ? '–' : `${v.minSwitchGapS.toFixed(1)}s`}`; case 'M17': return `${v.minSeconds!.toFixed(1)}s · ${pct(v.minInFrame!, 0)}`;
    case 'M18': return v.measured ? `${pct(v.hiddenFrac!)} · ${pct(v.meanVisible!, 0)}` : '–'; case 'M19': return v.measured ? `${pct(v.enclosedFrac!)} · ${v.meanOpen!.toFixed(1)}` : '–'; case 'M21': return v.pairs ? `${pct(v.earlyFrac!)} · ${v.lateParts}` : '–'; case 'M22': return v.measured ? `${pct(v.seenFrac!)} · ${v.offScreen}/${v.backFace}/${v.hidden}` : '–'; case 'M20': return v.moved ? `${v.hitParts}/${v.moved} · ${v.deepestMm3!.toFixed(0)}mm³` : '–';
    default: return '';
  }
}
const HEAD: Record<string, string> = { M1: 'Penetration (parts hit / moved)', M2: 'In-place appearance', M3: 'Short flights (share · median frames)', M4: 'Unsupported landing', M5: 'Off-axis press-in', M6: 'Start lift · end residual', M7: 'See-through parts · highlight', M8: 'Camera speed max', M9: 'New parts / frame max', M10: 'Flying parts in frame', M11: 'Recompositions in flight', M12: 'Longest idle', M15: 'Two or more places at once · far jumps', M16: 'Two zones in flight · out of turn · closest switches', M17: 'Shortest zone · worst zone in frame', M18: 'Arrive hidden behind placed parts · mean visible share', M19: 'Go into a walled-in space · mean open directions (of 8)', M21: 'Outer part placed before the inner part it covers (share of cover pairs · inner parts placed late)', M22: 'Plug spot in view as the part seats (share · not shown: off screen / from behind / hidden)', M20: 'Real-shape penetration (parts hit / moved · deepest volume)' };
const SHORT: Record<string, string> = { M1: 'Penetration', M2: 'In place', M3: 'Short flight', M4: 'Unsupported', M5: 'Press axis', M6: 'Rest', M7: 'Colour', M8: 'Camera', M9: 'New / frame', M10: 'In frame', M11: 'Recompose', M12: 'Idle', M15: 'Spots', M16: 'Zone switch', M17: 'Zone shown', M18: 'Hidden arrival', M19: 'Enclosed', M21: 'Inside first', M22: 'Seat in view', M20: 'Shape hit' };
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cls = (m: MetricResult) => (m.pass === null ? 'na' : m.pass ? 'ok' : 'bad');
const prevOf = (c: Cell, id: string) => prev?.cells.find((x) => x.model === c.model && x.template === c.template)?.report.metrics.find((m) => m.id === id);

/** 구역 띠: 조립 구간의 시간축에 구역마다 한 줄, 그 구역 부품이 나는 동안 색 막대 */
function zoneBand(c: Cell): string {
  const b = c.band; if (!b) return '<p class="meta">Zone band: not applicable (no zone table)</p>';
  const w = b.to - b.from, h = 8;
  const bars = b.rows.map((r, i) => r.spans.map(([a, z]) => `<rect x="${a - b.from}" y="${i * h + 1}" width="${z - a + 1}" height="${h - 2}" fill="hsl(${(r.zone * 137) % 360} 60% 50%)"><title>zone ${r.zone + 1}: ${(a / 30).toFixed(1)}s – ${(z / 30).toFixed(1)}s</title></rect>`).join('')).join('');
  return `<svg class="band" role="img" aria-label="Zone band: ${b.rows.length} zones over ${(w / 30).toFixed(0)} seconds" viewBox="0 0 ${w} ${b.rows.length * h}" height="${b.rows.length * h}" preserveAspectRatio="none">${bars}</svg>`;
}

let rows = ''; for (const e of entries) for (const slug of SLUGS) {
  const c = cells.find((x) => x.model === e.name && x.template === slug)!;
  rows += `<tr><th scope="row"><a href="#${esc(e.name)}-${esc(slug)}">${esc(e.name)}</a><span>${esc(NAMES[slug] ?? slug)}</span></th>${c.report.metrics.map((m) => { const p = prevOf(c, m.id); return `<td class="${cls(m)}" title="${esc(m.summary)}">${esc(headline(m))}${p ? `<small>was ${esc(headline(p))}</small>` : ''}</td>`; }).join('')}<td class="num">${c.report.passed}<small>/${c.report.passed + c.report.failed}</small></td></tr>`;
}
let detail = ''; for (const e of entries) {
  detail += `<section id="${esc(e.name)}"><h2>${esc(e.label)}</h2><p class="meta">${e.model.instances.length} parts · ${hasSteps(e.model) ? 'steps' : 'no steps'} · ${e.model.parts?.some((p) => p.box) ? 'part boxes' : 'no part boxes (M1 · M4 not measurable)'} · source ${esc(e.source)}${e.pack ? '' : ' · not rendered (no GLB)'}</p>`;
  for (const slug of SLUGS) {
    const c = cells.find((x) => x.model === e.name && x.template === slug)!;
    detail += `<article id="${esc(e.name)}-${esc(slug)}"><h3>${esc(NAMES[slug] ?? slug)} <small>${(c.durationFrames / 30).toFixed(0)}s · ${c.assembled} parts assembled · plan ${c.coldPlanMs.toFixed(0)}ms · ${c.boxTests.toLocaleString('en-US')} box tests · measured in ${c.seriesMs.toFixed(0)}ms</small></h3>`;
    if (c.video) detail += `<video src="${esc(c.video)}" controls loop muted playsinline preload="none"${c.sheet ? ` poster="${esc(c.sheet)}"` : ''}></video>`;
    if (c.sheet) detail += `<img class="sheet" src="${esc(c.sheet)}" alt="Contact sheet: ${esc(e.name)} ${esc(slug)}" loading="lazy">`;
    detail += zoneBand(c);
    detail += `<details><summary>${c.report.passed} pass · ${c.report.failed} fail · ${c.report.unmeasured} not measurable</summary><ul>${c.report.metrics.map((m) => `<li class="${cls(m)}"><b>${m.id} ${esc(m.name)}</b> ${esc(m.summary)}</li>`).join('')}</ul></details></article>`;
  }
  detail += '</section>';
}
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LEFA assembly comparison · ${esc(tag)}</title>
<style>
:root{color-scheme:light dark;--bg:#fafaf9;--fg:#1c1917;--mute:#78716c;--line:#e7e5e4;--warn:#b45309;--warn-bg:#fef3c7}
@media (prefers-color-scheme:dark){:root{--bg:#1c1917;--fg:#f5f5f4;--mute:#a8a29e;--line:#44403c;--warn:#fbbf24;--warn-bg:#44340f}}
body{margin:0;padding:24px;font:14px/1.5 system-ui,sans-serif;background:var(--bg);color:var(--fg)}h1{font-size:20px;margin:0 0 4px}h2{font-size:17px;margin:32px 0 4px}h3{font-size:14px;margin:16px 0 6px}h3 small,.meta,small{color:var(--mute);font-weight:400}
table{border-collapse:collapse;width:100%;font-size:12px;font-variant-numeric:tabular-nums}th,td{border-bottom:1px solid var(--line);padding:4px 6px;text-align:right;vertical-align:top}thead th{position:sticky;top:0;background:var(--bg);text-align:right;font-weight:600}
th[scope=row]{text-align:left;font-weight:500;white-space:nowrap}th[scope=row] span{display:block;color:var(--mute);font-weight:400}td small{display:block}td.bad{background:var(--warn-bg);color:var(--warn);font-weight:600}td.na{color:var(--mute)}a{color:inherit}
.wrap{overflow-x:auto}img.sheet,video{max-width:100%;border:1px solid var(--line);border-radius:4px;display:block;margin:4px 0}video{max-height:420px}svg.band{display:block;width:100%;margin:4px 0;border:1px solid var(--line);border-radius:4px}ul{margin:6px 0;padding-left:18px}li.bad{color:var(--warn)}li.na{color:var(--mute)}.note{border-left:3px solid var(--warn);padding:2px 10px;margin:8px 0}
</style>
<h1>Assembly quality · ${esc(tag)}</h1>
<p class="meta">${esc(aspect)} · 30 fps · main ${esc(commit)} · ${esc(meta.generated.slice(0, 16).replace('T', ' '))}Z · limits are TBD placeholders (apps/api/src/lib/media-assembly-metrics-config.ts). Highlighted = over the limit. Hover a cell for details.</p>
${notes.map((n) => `<p class="note">${esc(n)}</p>`).join('')}
<p class="meta">All measurements read evaluate() frames, the same function the preview and the export use. Overlap checks use axis-aligned boxes: curved and sloped parts can show a touch the number misses, or a hit that fits by eye (box-only pairs are listed in M1).</p>
<div class="wrap"><table><thead><tr><th scope="col" style="text-align:left">model × template</th>${IDS.map((id) => `<th scope="col" title="${esc(HEAD[id]!)}">${id}<br><small>${esc(SHORT[id]!)}</small></th>`).join('')}<th scope="col">pass</th></tr></thead><tbody>${rows}</tbody></table></div>
${detail}</html>`;
writeFileSync(join(out, 'index.html'), html);

// 표 (보고용 · markdown) — 표준 출력
console.log(`\n# Assembly baseline (${tag}) — ${aspect}, main ${commit}, limits TBD\n`);
console.log(`| model | template | ${IDS.join(' | ')} | pass |\n|---|---|${IDS.map(() => '---').join('|')}|---|`);
for (const e of entries) for (const slug of SLUGS) { const c = cells.find((x) => x.model === e.name && x.template === slug)!; console.log(`| ${e.name} | ${slug} | ${c.report.metrics.map((m) => `${headline(m)}${m.pass === false ? ' ✗' : ''}`).join(' | ')} | ${c.report.passed}/${c.report.passed + c.report.failed} |`); }
console.log(`\n${out}/index.html${notes.length ? `\n${notes.map((n) => `note: ${n}`).join('\n')}` : ''}`);
