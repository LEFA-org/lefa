// Media Lab 사전 시험 (S2-00): 브라우저에서 이미지 · 회전 영상을 만드는 비용을 실제 Chromium으로 잰다. 결과 → docs/media-lab-spike.md
//   node scripts/media-spike.mjs [--only gpu|mobile|software] [--model car|voltron]
//   node scripts/media-spike.mjs --fixtures   (테스트용 작은 실제 파일만 다시 만든다 → apps/api/test/fixtures/media)
// 모델은 litor-pack으로 그 자리에서 만든다 (Sample Car · Litor 샘플 Voltron — 시드의 3D 샘플 두 개, Voltron이 가장 크다).
// 측정 페이지는 앱과 같은 렌더 코드(apps/web/src/lib/media/render.ts)를 esbuild로 묶고, 사이트와 같은 CSP를 붙여 띄운다 (CSP에 걸리면 page errors).
// 만든 파일은 .perf/media/out에 남기고, 파일 머리(apps/api/src/lib/media-files.ts)로 형식 · 크기 · 코덱을 확인한다
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium, devices } from 'playwright';
import { securityHeaders } from '../apps/web/security-headers.mjs';
import { readMedia } from '../apps/api/src/lib/media-files.ts';

const root = new URL('..', import.meta.url).pathname;
const arg = (k) => { const i = process.argv.indexOf(k); return i < 0 ? null : process.argv[i + 1]; };
const out = join(root, '.perf/media'); const files = join(out, 'out');
mkdirSync(files, { recursive: true });

// 0. --fixtures: 파일 머리 테스트(apps/api/test/media-files.test.ts)용 작은 실제 파일 — Chromium의 인코더가 만든 그대로
if (process.argv.includes('--fixtures')) {
  const dir = join(root, 'apps/api/test/fixtures/media'); mkdirSync(dir, { recursive: true });
  await build({ entryPoints: [join(root, 'apps/web/perf/media-fixtures.ts')], bundle: true, format: 'esm', outfile: join(out, 'fixtures.js'), logLevel: 'warning' });
  const srv = createServer((req, res) => {
    if (req.method === 'POST') { const ch = []; req.on('data', (c) => ch.push(c)); req.on('end', () => { writeFileSync(join(dir, req.url.slice(8).replace(/[^\w.-]/g, '')), Buffer.concat(ch)); res.writeHead(204).end(); }); return; }
    if (req.url === '/fixtures.js') { res.writeHead(200, { 'content-type': 'text/javascript' }).end(readFileSync(join(out, 'fixtures.js'))); return; }
    res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><script type="module" src="/fixtures.js"></script>');
  }).listen(0);
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto(`http://127.0.0.1:${srv.address().port}/`); await p.waitForSelector('html[data-ready]', { state: 'attached' });
  await p.evaluate(() => window.fixtures());
  await b.close(); srv.close();
  console.log('fixtures written to', dir);
  process.exit(0);
}

// 1. 모델
const bin = process.env.LITOR_PACK_BIN ?? resolve(root, '../litor/target/release/litor-pack');
const ldraw = process.env.LDRAW_DIR ?? join(homedir(), 'ldraw');
const MODELS = { car: join(ldraw, 'models/car.ldr'), voltron: resolve(root, '../litor/assets/samples/voltron-21311.mpd') };
for (const [name, src] of Object.entries(MODELS)) if (!existsSync(join(out, 'pkg', name, 'manifest.json'))) execFileSync(bin, [src, '-o', join(out, 'pkg', name), '--ldraw', ldraw], { stdio: ['ignore', 'ignore', 'inherit'] });

// 2. 측정 페이지 (사이트와 같은 CSP — 로컬 http라 upgrade-insecure-requests만 뺀다)
await build({ entryPoints: [join(root, 'apps/web/perf/media-harness.ts')], bundle: true, format: 'esm', outfile: join(out, 'harness.js'), logLevel: 'warning' });
writeFileSync(join(out, 'index.html'), '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#16181c}</style><div id="stage"></div><script type="module" src="harness.js"></script>');
const csp = securityHeaders({ dev: false });
csp['content-security-policy'] = csp['content-security-policy'].replace('; upgrade-insecure-requests', '');
delete csp['strict-transport-security'];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary' };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (req.method === 'POST' && path.startsWith('/upload/')) {
    const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', () => { writeFileSync(join(files, path.slice(8).replace(/[^\w.-]/g, '')), Buffer.concat(chunks)); res.writeHead(204).end(); });
    return;
  }
  const p = join(out, path);
  if (!p.startsWith(out) || !existsSync(p)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': types[extname(p)] ?? 'application/octet-stream', ...csp }).end(readFileSync(p));
}).listen(0);
const url = `http://127.0.0.1:${server.address().port}/index.html`;

// 3. 프로필: 실제 GPU(데스크톱), 모바일 흉내(CPU 4배 느리게 — GPU는 이 Mac 그대로), 소프트웨어 GL(GPU 없는 기기의 최악)
const GPU_ARGS = ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'];
const profiles = {
  gpu: { args: GPU_ARGS, context: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }, cpu: 1 },
  mobile: { args: GPU_ARGS, context: { ...devices['iPhone 13'], defaultBrowserType: undefined }, cpu: 4 },
  software: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], context: { viewport: { width: 1440, height: 900 } }, cpu: 1 },
};
const result = { at: new Date().toISOString(), commit: execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root }).toString().trim(), chromium: '', profiles: {} };

/** 이 스크립트가 띄운 브라우저 프로세스 전체의 RSS (MB) — 일정 간격으로 재서 가장 높은 값 (다른 Playwright 실행은 섞이지 않는다) */
const rssMB = (pid) => {
  try {
    const rows = execFileSync('ps', ['-axo', 'pid=,ppid=,rss=']).toString().trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number));
    const kids = new Set([pid]); let grew = true;
    while (grew) { grew = false; for (const [p, pp] of rows) if (kids.has(pp) && !kids.has(p)) { kids.add(p); grew = true; } }
    kids.delete(pid); // 이 node 프로세스는 빼고 그 아래(Chromium의 모든 프로세스)만
    return Math.round(rows.filter(([p]) => kids.has(p)).reduce((n, [, , r]) => n + r, 0) / 1024);
  } catch { return 0; }
};

for (const [name, prof] of Object.entries(profiles)) {
  if (arg('--only') && arg('--only') !== name) continue;
  const browser = await chromium.launch({ args: prof.args });
  result.chromium = browser.version();
  const pid = process.pid;
  const ctx = await browser.newContext(prof.context);
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  if (prof.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: prof.cpu });
  await page.goto(url); await page.waitForSelector('html[data-ready]', { state: 'attached' });
  const heap = async () => Math.round(Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value])).JSHeapUsedSize / 1e5) / 10;
  const peak = async (fn) => {
    let top = 0; const browserPid = pid; const timer = setInterval(() => { if (browserPid) top = Math.max(top, rssMB(browserPid)); }, 150);
    const before = browserPid ? rssMB(browserPid) : 0; const heapBefore = await heap();
    try { const r = await fn(); return { ...r, rssBeforeMB: before, rssPeakMB: top, heapBeforeMB: heapBefore, heapAfterMB: await heap() }; } finally { clearInterval(timer); }
  };
  const r = { models: {} };
  for (const model of Object.keys(MODELS)) {
    if (arg('--model') && arg('--model') !== model) continue;
    const m = {};
    m.load = await page.evaluate(([n]) => window.spike.load(n, '4:5'), [model]);
    m.png45 = await peak(() => page.evaluate(([n]) => window.spike.image('4:5', 'png', n), [`${name}-${model}-4x5.png`]));
    m.jpg45 = await page.evaluate(([n]) => window.spike.image('4:5', 'jpg', n), [`${name}-${model}-4x5.jpg`]);
    m.png916 = await page.evaluate(([n]) => window.spike.image('9:16', 'png', n), [`${name}-${model}-9x16.png`]);
    await page.evaluate(([n]) => window.spike.load(n, '9:16'), [model]);
    m.paths = await page.evaluate(() => window.spike.paths('9:16'));
    const tries = [['mp4', { format: 'mp4', codec: 'avc' }], ['webm-vp9', { format: 'webm', codec: 'vp9' }], ['webm-recorder', { format: 'webm', codec: 'recorder' }]];
    for (const [k, path] of tries) {
      try { m[k] = await peak(() => page.evaluate(([p, n]) => window.spike.video('9:16', p, n), [path, `${name}-${model}-9x16.${k}.${path.format}`])); }
      catch (e) { m[k] = { error: e.message.split('\n')[0] }; }
    }
    try { m.mp4Smaller = await page.evaluate(([n]) => window.spike.video('9:16', { format: 'mp4', codec: 'avc' }, n, true), [`${name}-${model}-9x16-720.mp4`]); } catch (e) { m.mp4Smaller = { error: e.message.split('\n')[0] }; }
    // 파일 머리
    for (const [k, v] of Object.entries(m)) if (v && typeof v === 'object' && 'bytes' in v) {
      const f = readdirName(name, model, k, v); if (f) v.header = readMedia(new Uint8Array(readFileSync(join(files, f))));
    }
    r.models[model] = m;
  }
  r.errors = errors;
  result.profiles[name] = r;
  await browser.close();
}
function readdirName(profile, model, key, v) {
  const map = { png45: '4x5.png', jpg45: '4x5.jpg', png916: '9x16.png', mp4: '9x16.mp4.mp4', 'webm-vp9': '9x16.webm-vp9.webm', 'webm-recorder': '9x16.webm-recorder.webm', mp4Smaller: '9x16-720.mp4' };
  return map[key] && v.bytes ? `${profile}-${model}-${map[key]}` : null;
}
server.close();
writeFileSync(join(out, 'result.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
