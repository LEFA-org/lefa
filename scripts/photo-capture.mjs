// Photo Mode 촬영 엔진 검증 (S-C): 같은 모델로 환경 룩 · 직교 · 롤 · 접사 · 투명 PNG · 화면비 촬영을 실제 브라우저(GPU)에서 그려 PNG로 남기고,
// 기존 동작이 비트 단위로 같은지(origin/main의 뷰어와 화면 캔버스 지문 비교), 촬영이 화면을 안 바꾸는지, 선택 윤곽이 결과에 없는지, 타일이 한 번에 그린 것과 같은지, 오류 코드를 확인한다.
//   node scripts/photo-capture.mjs [--out .e2e-artifacts/photo-c] [--fixture .perf/fixture-voltron] [--big <큰 모델 폴더>] [--no-baseline] [--no-perf]
// 모델: Litor 샘플 Voltron(21311)을 litor-pack으로 만든 폴더 (없으면 만든다). 결과: <out>/*.png + report.json. 실패가 있으면 종료 코드 1
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const root = new URL('..', import.meta.url).pathname;
const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const flag = (k) => process.argv.includes(k);
const out = resolve(root, arg('--out', '.e2e-artifacts/photo-c'));
const work = join(root, '.perf');
mkdirSync(out, { recursive: true }); mkdirSync(work, { recursive: true });

// 1. 모델
const fixture = resolve(root, arg('--fixture', '.perf/fixture-voltron'));
if (!existsSync(join(fixture, 'manifest.json'))) {
  const bin = process.env.LITOR_PACK_BIN ?? resolve(root, '../litor/target/release/litor-pack');
  execFileSync(bin, [resolve(root, '../litor/assets/samples/voltron-21311.mpd'), '-o', fixture, '--ldraw', process.env.LDRAW_DIR ?? join(homedir(), 'ldraw')], { stdio: ['ignore', 'ignore', 'inherit'] });
}
const bigDefault = '/Users/shinyj/projects/product/legos/lefa/.perf/fixture-10k';
const big = flag('--no-perf') ? null : [arg('--big'), bigDefault].filter(Boolean).find((d) => existsSync(join(d, 'manifest.json'))) ?? null;

// 2. 번들: 새 뷰어 + (기준선) origin/main의 뷰어
await build({ entryPoints: [join(root, 'packages/viewer/perf/photo.ts')], bundle: true, format: 'esm', outfile: join(work, 'photo.js'), logLevel: 'warning' });
const baselineDir = join(root, 'packages/viewer/.baseline');
const withBaseline = !flag('--no-baseline');
if (withBaseline) {
  rmSync(baselineDir, { recursive: true, force: true }); mkdirSync(baselineDir, { recursive: true });
  const tmp = join(tmpdir(), `photo-baseline-${process.pid}`); mkdirSync(tmp, { recursive: true });
  execFileSync('sh', ['-c', `git archive origin/main packages/viewer/src | tar -x -C "${tmp}"`], { cwd: root });
  cpSync(join(tmp, 'packages/viewer/src'), join(baselineDir, 'src'), { recursive: true }); rmSync(tmp, { recursive: true, force: true });
  await build({ entryPoints: [join(root, 'packages/viewer/perf/photo-baseline.ts')], bundle: true, format: 'esm', outfile: join(work, 'photo-baseline.js'), logLevel: 'warning', nodePaths: [join(root, 'packages/viewer/node_modules')] });
}
const page = (js) => `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#16181c}#stage{width:100vw;height:100vh}</style><div id="stage"></div><script type="module" src="${js}"></script>`;
writeFileSync(join(work, 'photo.html'), page('photo.js')); writeFileSync(join(work, 'photo-baseline.html'), page('photo-baseline.js'));
const fx = { '/fx/model/': fixture, ...(big ? { '/fx/big/': big } : {}) };
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary' };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const m = Object.keys(fx).find((k) => path.startsWith(k));
  const file = m ? join(fx[m], path.slice(m.length)) : join(work, path);
  if (!(m ? file.startsWith(fx[m]) : file.startsWith(work)) || !existsSync(file)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
}).listen(0);
const origin = `http://127.0.0.1:${server.address().port}`;

// 3. 브라우저 (GPU: 새 헤드리스 + ANGLE Metal — E2E_GPU=1과 같다)
const psRows = () => execFileSync('ps', ['-axo', 'pid=,ppid=,rss=,command=']).toString().trim().split('\n').map((l) => { const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/.exec(l); return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4]] : null; }).filter(Boolean);
const topOf = () => psRows().filter(([, , , cmd]) => /chromium/i.test(cmd) && cmd.includes('--remote-debugging-pipe') && !cmd.includes('--type=')).map(([pid]) => pid);
const otherTops = new Set(topOf());
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal', '--enable-precise-memory-info'] });
const report = { at: new Date().toISOString(), commit: execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root }).toString().trim(), checks: [], numbers: {}, files: [] };
const check = (name, ok, detail = '') => { report.checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const save = (name, b64) => { writeFileSync(join(out, name), Buffer.from(b64, 'base64')); report.files.push(name); return join(out, name); };
const errors = [];
async function open(path, w = 1000, h = 700, dpr = 2) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, locale: 'en-US' });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  p.on('response', (r) => r.status() >= 400 && !/favicon/.test(r.url()) && !/rig\.json|analysis\.json/.test(r.url()) && errors.push(`${r.status()} ${r.url()}`));
  await p.goto(`${origin}/${path}`); await p.waitForSelector('html[data-ready]', { state: 'attached' });
  return { ctx, p };
}

// ── 프로세스 메모리 (Chromium 프로세스 트리의 RSS 합, ps) — 촬영이 동기 작업이라 페이지가 멈춰 있는 동안 node가 따로 잰다
const rssTree = () => {
  const rows = psRows();
  const top = topOf().filter((pid) => !otherTops.has(pid)); // 이 실행이 띄운 Chromium (다른 에이전트의 브라우저는 뺀다)
  const kids = new Map(); for (const [pid, ppid, rss] of rows) { if (!kids.has(ppid)) kids.set(ppid, []); kids.get(ppid).push([pid, rss]); }
  const total = (pid) => (kids.get(pid) ?? []).reduce((n, [c, rss]) => n + rss + total(c), 0);
  return top.reduce((n, pid) => n + (rows.find(([q]) => q === pid)?.[2] ?? 0) + total(pid), 0) / 1024; // MB
};
async function withRss(run) {
  const before = rssTree(); let peak = before; let stop = false;
  const sampler = (async () => { while (!stop) { peak = Math.max(peak, rssTree()); await new Promise((r) => setTimeout(r, 40)); } })();
  try { return { value: await run(), rssBeforeMB: Math.round(before), rssPeakMB: Math.round(peak), rssDeltaMB: Math.round(peak - before) }; } finally { stop = true; await sampler; }
}

try {
  // ───────── A. 기존 동작은 그대로인가: origin/main의 뷰어와 화면 캔버스 지문 비교
  const SCENES = `[
    ['home', () => {}],
    ['orbit', (v) => v.setCamera({ position: [420, 260, -300], target: [90, 220, 20], fov: 40 })],
    ['edges-thin', (v) => v.setEdges('thin')],
    ['edges-bold+realistic', (v) => { v.setEdges('bold'); v.setQuality('realistic'); }],
    ['select', (v) => { v.setEdges('off'); v.setQuality('standard'); const h = v.pick(500, 350); if (h) v.select(h.id); }],
    ['lights', (v) => { v.select(null); v.setLights(P.rig('dark').lights); }],
  ]`;
  const driveBaseline = async (p) => p.evaluate(async (scenes) => {
    const v = window.v; const res = {};
    v.resetCamera(0);
    for (const [name, fn] of eval(scenes)) { fn(v); await window.P.settle(); res[name] = await window.P.live(); }
    res.snapshot = await window.P.snapshot?.() ?? null;
    return res;
  }, SCENES);
  if (withBaseline) {
    const a = await open('photo-baseline.html'); await a.p.evaluate((b) => window.P.load(b), '/fx/model');
    const baseline = await driveBaseline(a.p); await a.ctx.close();
    const b = await open('photo.html'); const info = await b.p.evaluate((b2) => window.P.load(b2), '/fx/model');
    report.numbers.gpu = info.gpu; report.numbers.model = { instances: info.instances, triangles: info.triangles }; report.numbers.captureLimits = info.limits;
    const next = await b.p.evaluate(async (scenes) => {
      const v = window.v; const res = {}; v.resetCamera(0);
      for (const [name, fn] of eval(scenes)) { fn(v); await window.P.settle(); res[name] = await window.P.live(); }
      res.snapshot = (() => { const url = v.snapshot(); return url; })();
      res.snapshot = await (async () => { const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(res.snapshot)); return [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 16); })();
      return res;
    }, SCENES);
    for (const k of Object.keys(baseline)) check(`unchanged vs origin/main: ${k}`, baseline[k] === next[k], `${baseline[k]} / ${next[k]}`);
    await b.ctx.close();
  }

  // ───────── B~ : 새 기능 (새 뷰어)
  const { ctx, p } = await open('photo.html');
  const info = await p.evaluate((b) => window.P.load(b), '/fx/model');
  report.numbers.gpu = info.gpu; report.numbers.model = { instances: info.instances, triangles: info.triangles }; report.numbers.captureLimits = info.limits; report.numbers.host = info.host;
  console.log(`GPU: ${info.gpu} — ${info.instances} parts, ${info.triangles.toLocaleString()} triangles; limits ${JSON.stringify(info.limits)}`);

  // 공용 호출: 한 장 촬영 → PNG 저장 + 크기 · 시간. 같은 구도(getShotCamera)에서 look만 바꾼다
  const shoot = async (name, { aspect = 1, w = 2048, look = null, transparent = false, camera = null } = {}) => {
    const r = await p.evaluate(async ({ aspect, w, look, transparent, camera }) => {
      const v = window.v; const h = Math.round(w / aspect);
      const shot = { look: look ?? undefined, camera: camera ?? v.getShotCamera(w / h) };
      const t = performance.now();
      const res = await v.captureShot(shot, { size: { width: w, height: h }, transparent });
      return { b64: await window.P.b64(res.blob), width: res.width, height: res.height, tiles: res.tiles, ms: res.ms, wall: performance.now() - t, bytes: res.blob.size };
    }, { aspect, w, look, transparent, camera });
    save(`${name}.png`, r.b64); return r;
  };
  const LOOKS = await p.evaluate(() => Object.fromEntries(['bright', 'dark', 'soft'].map((n) => [n, { ...window.P.rig(n), floor: undefined }])));
  const lookOf = (n) => ({ lights: LOOKS[n].lights, background: LOOKS[n].background, quality: 'realistic' });
  const home = await p.evaluate(() => { window.v.resetCamera(0); return window.P.settle().then(() => window.v.getCamera()); });

  // 환경 룩 3종 + 단색 (같은 구도 · 같은 모델)
  for (const n of ['bright', 'dark', 'soft']) { const r = await shoot(`look-${n}`, { look: lookOf(n) }); check(`look ${n}: 2048×2048 PNG`, r.width === 2048 && r.height === 2048, `${Math.round(r.ms.render)}ms render + ${Math.round(r.ms.encode)}ms encode, ${Math.round(r.bytes / 1024)}KB`); }
  await shoot('look-solid-warm-paper', { look: { ...lookOf('bright'), background: { type: 'solid', color: '#f1e8d6' } } });
  await shoot('quality-clean', { look: { ...lookOf('bright'), quality: 'standard' } });

  // 화면비 촬영 (현재 화면 비율 · 1:1 · 4:5 · 16:9 · 9:16)
  const sizes = {};
  for (const [name, aspect] of [['1x1', 1], ['4x5', 4 / 5], ['16x9', 16 / 9], ['9x16', 9 / 16]]) {
    const r = await shoot(`aspect-${name}`, { aspect, look: lookOf('bright') }); sizes[name] = [r.width, r.height];
  }
  check('aspect shots have the requested pixel size', sizes['1x1'][0] === 2048 && sizes['1x1'][1] === 2048 && sizes['9x16'][0] === 2048 && sizes['9x16'][1] === 3641 && sizes['16x9'][1] === 1152, JSON.stringify(sizes));
  // 실제 PNG 머리의 크기 (blob → 디코드)
  const dec = await p.evaluate(async () => { const v = window.v; const r = await v.captureShot(null, { size: { width: 1152, height: 2048 } }); const b = await createImageBitmap(r.blob); return [b.width, b.height]; });
  check('9:16 PNG decodes at 1152×2048', dec[0] === 1152 && dec[1] === 2048, JSON.stringify(dec));

  // 직교 · 롤
  const ortho = await p.evaluate(async () => {
    const v = window.v; const before = v.getShotCamera(1);
    v.setOrthographic(true); await window.P.settle(); const sc = v.getShotCamera(1);
    return { before, sc, on: v.orthographic, view: v.orthoView };
  });
  check('ortho on: projection switches and the visible height is the same as the perspective view at the target', ortho.on && ortho.sc.projection === 'orthographic' && Math.abs(ortho.view - Math.hypot(...ortho.before.position.map((x, i) => x - ortho.before.target[i])) * Math.tan((40 * Math.PI) / 360)) < 1e-6, `half height ${ortho.view?.toFixed(2)}`);
  await shoot('ortho', { look: lookOf('bright') });
  const rolled = await p.evaluate(async () => { const v = window.v; v.setRoll(12); await window.P.settle(); return { roll: v.roll }; });
  await shoot('ortho-roll12', { look: lookOf('bright') });
  const leveled = await p.evaluate(async () => { const v = window.v; v.levelHorizon(0); await window.P.settle(); return v.roll; });
  check('roll 12° then levelHorizon returns to 0°', Math.abs(rolled.roll - 12) < 1e-6 && leveled === 0, `${rolled.roll}° → ${leveled}°`);
  await p.evaluate(async () => { const v = window.v; v.setOrthographic(false); v.setRoll(0); v.setCamera(v.getCamera()); await window.P.settle(); });
  // 렌즈 3종: 같은 중심 피사체 크기 (거리 보정) — 화면 위 모델 폭이 비슷하다
  for (const lens of ['wide', 'standard', 'tele']) {
    await p.evaluate(async (l) => { const v = window.v; v.resetCamera(0); v.setLens('standard'); v.setLens(l); await window.P.settle(); }, lens);
    await shoot(`lens-${lens}`, { look: lookOf('bright') });
  }
  await p.evaluate(async () => { const v = window.v; v.resetCamera(0); v.setLens('standard'); await window.P.settle(); });

  // 접사: 더블클릭과 같은 호출 → 부품 중심 · 거리 · 이전 구도 복원 · 빈 공간 무시
  const focus = await p.evaluate(async () => {
    const v = window.v; v.resetCamera(0); await window.P.settle();
    const c0 = v.getCamera(); const empty = v.focusPick(4, 4); // 모서리 = 빈 공간
    const depthAfterEmpty = v.viewDepth;
    const hit = v.focusPick(500, 330, { ms: 0 }); await window.P.settle();
    const c1 = v.getCamera();
    const out = { c0, c1, hit, empty, depthAfterEmpty, depth: v.viewDepth };
    out.shot = await (async () => { const r = await v.captureShot({ look: undefined }, { size: { width: 1024, height: 1024 } }); return window.P.b64(r.blob); })();
    out.back = v.previousView(0); await window.P.settle(); out.c2 = v.getCamera(); out.depthEnd = v.viewDepth; out.again = v.previousView(0);
    return out;
  });
  save('focus-closeup.png', focus.shot);
  const d = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));
  check('focusPick on empty space does nothing', focus.empty === null && focus.depthAfterEmpty === 0);
  check('focusPick on a part makes the clicked surface the rotation centre and moves closer', focus.hit?.kind === 'part' && !!focus.hit.id && d(focus.c1.target, focus.hit.world) < 1e-6 && d(focus.c1.position, focus.c1.target) < d(focus.c0.position, focus.c0.target), `part ${focus.hit?.id}, distance ${Math.round(d(focus.c0.position, focus.c0.target))}→${Math.round(d(focus.c1.position, focus.c1.target))}`);
  check('previousView restores the camera before the close-up exactly', focus.back === true && d(focus.c2.position, focus.c0.position) < 1e-6 && d(focus.c2.target, focus.c0.target) < 1e-6 && focus.depthEnd === 0 && focus.again === false);

  // 투명 PNG: 바닥 · 그림자 · 배경 없음, 조명 유지. 그림자가 있는 투명 배경 룩과 비교
  const trans = await shoot('transparent', { look: lookOf('bright'), transparent: true });
  const shadowed = await shoot('transparent-bg-with-floor-shadow', { look: { ...lookOf('bright'), background: { type: 'transparent' } } });
  const stats = await p.evaluate(async () => {
    const v = window.v; const sc = v.getShotCamera(1); const look = { lights: window.P.rig('bright').lights, background: { type: 'radial', inner: '#fbfaf7', outer: '#e2ded6' }, quality: 'realistic' };
    const a = await v.captureShot({ look, camera: sc }, { size: { width: 1024, height: 1024 }, transparent: true });
    const b = await v.captureShot({ look: { ...look, background: { type: 'transparent' } }, camera: sc }, { size: { width: 1024, height: 1024 } });
    const count = async (blob) => { const px = await window.P.pixels(blob); let any = 0, partial = 0, corner = px.data[3]; for (let i = 3; i < px.data.length; i += 4) { if (px.data[i] > 0) any++; if (px.data[i] > 0 && px.data[i] < 255) partial++; } return { any, partial, corner, total: px.width * px.height }; };
    const white = await window.P.over(a.blob, '#ffffff'), black = await window.P.over(a.blob, '#000000');
    return { transparent: await count(a.blob), withShadow: await count(b.blob), white: await window.P.b64(white), black: await window.P.b64(black) };
  });
  save('transparent-over-white.png', stats.white); save('transparent-over-black.png', stats.black);
  check('transparent PNG: corner pixel is fully transparent and the frame keeps alpha', stats.transparent.corner === 0 && stats.transparent.any < stats.transparent.total, `opaque-ish pixels ${stats.transparent.any}/${stats.transparent.total}`);
  check('transparent PNG has no floor shadow (fewer non-zero alpha pixels than the same shot with the floor)', stats.transparent.any < stats.withShadow.any, `${stats.transparent.any} < ${stats.withShadow.any}`);
  void trans; void shadowed;

  // 선택 윤곽 · 선택 색은 결과에 없다 + 촬영이 화면을 바꾸지 않는다
  const ui = await p.evaluate(async () => {
    const v = window.v; v.resetCamera(0); await window.P.settle();
    const h = v.pick(500, 330); v.select(h.id); v.setHot([h.id]); await window.P.settle();
    const live0 = await window.P.live();
    const sc = v.getShotCamera(1); const look = { lights: window.P.rig('bright').lights, background: { type: 'solid', color: '#eeeeee' } };
    const sel = await v.captureShot({ look, camera: sc }, { size: { width: 1024, height: 1024 } });
    const live1 = await window.P.live(); const stillSelected = v.selectedId === h.id;
    v.select(null); v.setHot([]); await window.P.settle();
    const live2 = await window.P.live();
    const none = await v.captureShot({ look, camera: sc }, { size: { width: 1024, height: 1024 } });
    return { same: (await window.P.sha(sel.blob)) === (await window.P.sha(none.blob)), live0, live1, live2, stillSelected, sel: await window.P.b64(sel.blob) };
  });
  save('ui-excluded-selected.png', ui.sel);
  check('selection outline and highlight color are not in the PNG (selected shot == unselected shot, byte for byte)', ui.same);
  check('capturing leaves the live view and the selection as they were', ui.live0 === ui.live1 && ui.stillSelected && ui.live2 !== ui.live0);

  // 타일 렌더 == 한 번에 렌더 (한도를 낮춰 강제로 타일)
  const tile = await p.evaluate(async () => {
    const v = window.v; v.resetCamera(0); await window.P.settle();
    const look = { lights: window.P.rig('bright').lights, background: { type: 'solid', color: '#e8e8e8' } };
    const cam = v.getShotCamera(16 / 9);
    const size = { width: 1920, height: 1080 };
    const one = await v.captureShot({ look, camera: cam }, { size });
    const lim = v.captureLimits.bind(v); v.captureLimits = () => ({ ...lim(), maxDim: 800, tilePx: 700 });
    const tiled = await v.captureShot({ look, camera: cam }, { size });
    v.captureLimits = lim;
    const a = await window.P.pixels(one.blob), b = await window.P.pixels(tiled.blob);
    let sum = 0, max = 0, over = 0; for (let i = 0; i < a.data.length; i++) { const dd = Math.abs(a.data[i] - b.data[i]); sum += dd; if (dd > max) max = dd; if (dd > 24) over++; }
    return { tiles: tiled.tiles, mean: sum / a.data.length, max, over, total: a.data.length, w: b.width, h: b.height, one: await window.P.b64(one.blob), tiled: await window.P.b64(tiled.blob) };
  });
  save('tile-single.png', tile.one); save('tile-tiled.png', tile.tiled);
  check(`tiled render (${tile.tiles} tiles) matches the single render`, tile.tiles > 1 && tile.w === 1920 && tile.h === 1080 && tile.mean < 0.5 && tile.over / tile.total < 0.001, `mean abs diff ${tile.mean.toFixed(3)}/255, max ${tile.max}, >24: ${tile.over}/${tile.total}`);

  // 오류 코드
  const codes = await p.evaluate(async () => {
    const v = window.v; const code = async (fn) => { try { await fn(); return 'ok'; } catch (e) { return e.code ?? `plain:${e.message}`; } };
    const ctl = new AbortController(); ctl.abort();
    const busy = v.captureShot(null, { size: { width: 256, height: 256 } }); const busy2 = await code(() => v.captureShot(null, { size: { width: 256, height: 256 } })); await busy;
    return {
      bad: await code(() => v.captureShot(null, { size: { width: 0, height: 10 } })),
      big: await code(() => v.captureShot(null, { size: { width: 20000, height: 20000 } })),
      aborted: await code(() => v.captureShot(null, { size: { width: 256, height: 256 }, signal: ctl.signal })),
      busy: busy2,
      okAfter: await code(() => v.captureShot(null, { size: { width: 256, height: 256 } })),
    };
  });
  check('error codes: BAD_SIZE · TOO_LARGE · ABORTED · BUSY, and a normal shot works after them', codes.bad === 'BAD_SIZE' && codes.big === 'TOO_LARGE' && codes.aborted === 'ABORTED' && codes.busy === 'BUSY' && codes.okAfter === 'ok', JSON.stringify(codes));

  // ───────── 속도 · 메모리 (촬영 한 장: 모델 로드 뒤, 같은 구도, 룩 bright)
  report.numbers.capture = {};
  const measure = async (page, label, w, h, runs = 3, extra = {}) => {
    const rows = [];
    for (let i = 0; i < runs; i++) {
      const m = await withRss(() => page.evaluate(async ({ w, h, extra }) => {
        const v = window.v; const heap0 = window.P.heapMB();
        const t = performance.now();
        const r = await v.captureShot({ look: { lights: window.P.rig('bright').lights, background: { type: 'radial', inner: '#fbfaf7', outer: '#e2ded6' }, quality: 'realistic' }, camera: v.getShotCamera(w / h), ...extra }, { size: { width: w, height: h } });
        return { render: r.ms.render, encode: r.ms.encode, wall: performance.now() - t, bytes: r.blob.size, tiles: r.tiles, heap0, heap1: window.P.heapMB() };
      }, { w, h, extra }));
      rows.push({ ...m.value, rssPeakMB: m.rssPeakMB, rssDeltaMB: m.rssDeltaMB, rssBeforeMB: m.rssBeforeMB });
    }
    const med = (k) => rows.map((r) => r[k]).sort((a, b) => a - b)[Math.floor(rows.length / 2)];
    const row = { w, h, tiles: rows[0].tiles, runs: rows.length, renderMs: Math.round(med('render')), encodeMs: Math.round(med('encode')), wallMs: Math.round(med('wall')), pngMB: Math.round(med('bytes') / 1e4) / 100, rssBeforeMB: med('rssBeforeMB'), rssPeakMB: med('rssPeakMB'), rssDeltaMB: med('rssDeltaMB'), jsHeapMB: rows.at(-1).heap1 };
    report.numbers.capture[label] = row; console.log(`${label.padEnd(28)} ${w}×${h} ${row.tiles > 1 ? `(${row.tiles} tiles) ` : ''}render ${row.renderMs}ms · encode ${row.encodeMs}ms · PNG ${row.pngMB}MB · RSS peak ${row.rssPeakMB}MB (Δ${row.rssDeltaMB}MB) · JS heap ${row.jsHeapMB}MB`); return row;
  };
  if (!flag('--no-perf')) {
    await p.evaluate(async () => { window.v.resetCamera(0); await window.P.settle(); });
    await measure(p, 'voltron 1024²', 1024, 1024);
    await measure(p, 'voltron 2K 2048²', 2048, 2048);
    await measure(p, 'voltron 4K 3840×2160', 3840, 2160);
    await measure(p, 'voltron 4096²', 4096, 4096);
    await p.evaluate(async () => { const v = window.v; v.setOrthographic(true); await window.P.settle(); });
    await measure(p, 'voltron ortho 2K', 2048, 2048); await p.evaluate(() => window.v.setOrthographic(false));
    // 타일: 한도를 낮춰 8K
    await p.evaluate(() => { const v = window.v; v.captureLimitsOrig = v.captureLimits.bind(v); v.captureLimits = () => ({ ...v.captureLimitsOrig(), maxDim: 4096, maxSinglePixels: 4096 * 4096 }); });
    await measure(p, 'voltron 8K 7680×4320 (tiled)', 7680, 4320, 2);
    await p.evaluate(() => { const v = window.v; v.captureLimits = v.captureLimitsOrig; });
    // 화면(미리보기) 프레임 시간이 촬영 뒤에도 같은가
    const live = await p.evaluate(async () => { const v = window.v; const t = performance.now(); let n = 0; v.setCamera({ ...v.getCamera() }); for (let i = 0; i < 60; i++) { v.setCamera({ ...v.getCamera(), position: v.getCamera().position.map((x) => x * (1 + 1e-4 * (i % 2))) }); await new Promise((r) => requestAnimationFrame(r)); n++; } return (performance.now() - t) / n; });
    report.numbers.liveFrameMsAfterCaptures = Math.round(live * 10) / 10;
    // 큰 모델
    if (big) {
      const b2 = await open('photo.html'); const bi = await b2.p.evaluate((b) => window.P.load(b), '/fx/big');
      report.numbers.bigModel = { instances: bi.instances, triangles: bi.triangles };
      await measure(b2.p, 'big 2K 2048²', 2048, 2048, 2); await measure(b2.p, 'big 4K 3840×2160', 3840, 2160, 2);
      await b2.ctx.close();
    }
  }

  // ───────── WebGL 컨텍스트 손실: CONTEXT_LOST (마지막 — 이 뷰어는 쓸 수 없게 된다)
  const lost = await p.evaluate(async () => {
    const v = window.v; const ext = v.renderer.getContext().getExtension('WEBGL_lose_context'); ext.loseContext(); await new Promise((r) => setTimeout(r, 100));
    try { await v.captureShot(null, { size: { width: 256, height: 256 } }); return 'ok'; } catch (e) { return e.code ?? e.message; }
  });
  check('a lost WebGL context is reported as CONTEXT_LOST', lost === 'CONTEXT_LOST', String(lost));
  await ctx.close();
  check('no page errors in the browser', errors.filter((e) => !/CONTEXT_LOST|Context Lost|context lost|WebGL: CONTEXT/i.test(e)).length === 0, errors.slice(0, 3).join(' | '));
} finally {
  await browser.close(); server.close();
  if (withBaseline) rmSync(baselineDir, { recursive: true, force: true });
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
}
const failed = report.checks.filter((c) => !c.ok);
console.log(`\n${report.checks.length - failed.length}/${report.checks.length} checks passed — files in ${out}`);
if (failed.length) { console.log(failed.map((c) => `FAIL ${c.name} — ${c.detail}`).join('\n')); process.exit(1); }
