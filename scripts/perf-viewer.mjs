// 큰 모델 성능 측정 (05-11 · 05-12): 1만 부품 모델을 litor-pack으로 만들고, 실제 브라우저(GPU)에서 뷰어를 띄워 잰다.
//   pnpm perf:viewer [--label <이름>] [--only desktop|mobile] [--rebuild] [--check] [--fixture <.perf 안의 패키지 폴더>]
// 모델: Litor 샘플 Voltron(21311, 2,254부품) 4대 + 1×2 브릭으로 1만 개를 채운다. 결과는 .perf/result-<label>.json
// --check: 핀 가림 판정이 레이캐스트와 95% 미만으로 같거나, 핀 40개를 단 채 돌릴 때 평균 프레임이 20ms를 넘거나,
//          안에 묻힌 부품을 몸통만 그리지 않거나 조립 단계에서도 몸통만 그리거나, 품질 Realistic으로 돌 때 평균 프레임이 20ms를 넘으면 실패 (회귀 테스트)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium, devices } from 'playwright';

const root = new URL('..', import.meta.url).pathname;
const arg = (k) => { const i = process.argv.indexOf(k); return i < 0 ? null : process.argv[i + 1]; };
const flag = (k) => process.argv.includes(k);
const label = arg('--label') ?? 'current';
// --fixture: 다른 패키지(litor-pack 출력 폴더를 .perf 안에 둔 것)로 잰다. 없으면 1만 부품 모델
const fixtureName = arg('--fixture') ?? 'fixture-10k';
const out = join(root, '.perf'); const fixture = join(out, fixtureName);
mkdirSync(out, { recursive: true });

// 1. 모델
const TARGET = 10_000; const COPIES = 4; const PER_COPY = 2254;
if (fixtureName === 'fixture-10k' && (flag('--rebuild') || !existsSync(join(fixture, 'manifest.json')))) {
  const voltron = readFileSync(resolve(root, '../litor/assets/samples/voltron-21311.mpd'), 'utf8');
  const lines = ['0 FILE perf-10k.ldr', '0 LEFA viewer performance fixture', '0 Name: perf-10k.ldr', ''];
  for (let i = 0; i < COPIES; i++) lines.push(`1 16 ${(i % 2) * 900 - 450} 0 ${Math.floor(i / 2) * 900 - 450} 1 0 0 0 1 0 0 0 1 21311 - main.ldr`);
  const colors = [4, 1, 14, 2, 15, 0, 71, 72];
  for (let n = 0; n < TARGET - COPIES * PER_COPY; n++) { const r = Math.floor(n / 30), c = n % 30; lines.push(`1 ${colors[(r + c) % 8]} ${c * 40 - 600} 24 ${r * 20 - 1300} 1 0 0 0 1 0 0 0 1 3004.dat`); }
  writeFileSync(join(out, 'perf-10k.mpd'), `${lines.join('\n')}\n\n${voltron}`);
  const bin = process.env.LITOR_PACK_BIN ?? resolve(root, '../litor/target/release/litor-pack');
  execFileSync(bin, [join(out, 'perf-10k.mpd'), '-o', fixture, '--ldraw', process.env.LDRAW_DIR ?? join(homedir(), 'ldraw')], { stdio: ['ignore', 'ignore', 'inherit'] });
}
const manifest = JSON.parse(readFileSync(join(fixture, 'manifest.json'), 'utf8'));
if (fixtureName === 'fixture-10k' && manifest.counts.instances < TARGET) throw new Error(`fixture has ${manifest.counts.instances} parts, expected ${TARGET}`);

// 2. 측정 페이지
await build({ entryPoints: [join(root, 'packages/viewer/perf/harness.ts')], bundle: true, format: 'esm', outfile: join(out, 'harness.js'), logLevel: 'warning' });
writeFileSync(join(out, 'index.html'), '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;background:#16181c}#stage{width:100vw;height:100vh}</style><div id="stage"></div><script type="module" src="harness.js"></script>');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary' };
const server = createServer((req, res) => {
  const p = join(out, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(out) || !existsSync(p)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': types[extname(p)] ?? 'application/octet-stream' }).end(readFileSync(p));
}).listen(0);
const url = `http://127.0.0.1:${server.address().port}/index.html`;

// 3. 브라우저: 헤드리스여도 실제 GPU로 그리게 한다 (안 되면 결과의 gpu에 SwiftShader가 찍힌다)
const browser = await chromium.launch({ args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const profiles = {
  desktop: { context: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }, cpu: 1 },
  // 모바일: 화면 · 배율 · 터치와 CPU 4배 느리게. GPU는 흉내 낼 수 없어 이 Mac의 GPU 그대로다
  mobile: { context: { ...devices['iPhone 13'], defaultBrowserType: undefined }, cpu: 4 },
};
const result = { label, commit: execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root }).toString().trim(), at: new Date().toISOString(), fixture: { instances: manifest.counts.instances, triangles: manifest.counts.triangles, uniqueParts: manifest.counts.unique_parts, glbMB: Math.round(manifest.files.find((f) => f.path === 'model.glb').bytes / 1e5) / 10 }, profiles: {} };
for (const [name, prof] of Object.entries(profiles)) {
  if (arg('--only') && arg('--only') !== name) continue;
  const ctx = await browser.newContext(prof.context);
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  if (prof.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: prof.cpu });
  await page.goto(url); await page.waitForSelector('html[data-ready]', { state: 'attached' });
  const r = { load: await page.evaluate((f) => window.perf.load(f), fixtureName) };
  r.orbit = await page.evaluate(() => window.perf.orbit(5000));
  r.render = await page.evaluate(() => window.perf.renderCost(40));
  r.pick = await page.evaluate(() => window.perf.pickCost(100));
  r.pins = await page.evaluate(() => window.perf.addPins(40));
  r.orbitWithPins = await page.evaluate(() => window.perf.orbit(5000));
  r.occlusion = await page.evaluate(() => window.perf.occlusion(8));
  // 테두리 (Edges): 뷰어 기본은 끔이라 위의 값은 끈 상태다. 켠 비용을 따로 잰다 (1만 부품 모델은 화면이 처음에 끄는 크기 — "Turn on anyway"의 최악)
  r.edges = {};
  for (const mode of ['thin', 'bold']) {
    const on = await page.evaluate((m) => window.perf.edges(m), mode);
    r.edges[mode] = { buildMs: on.ms, bufferMB: on.bufferMB, orbit: await page.evaluate(() => window.perf.orbit(5000)), render: await page.evaluate(() => window.perf.renderCost(40)) };
  }
  await page.evaluate(() => window.perf.edges('off'));
  // 품질 Realistic (둥근 모서리): 뷰어 기본은 Standard라 위의 값은 Standard다. 1만 부품은 화면이 처음에 Standard로 여는 크기 — 켠 최악을 잰다
  { const on = await page.evaluate(() => window.perf.quality('realistic'));
    r.realistic = { switchMs: on.ms, orbit: await page.evaluate(() => window.perf.orbit(5000)), render: await page.evaluate(() => window.perf.renderCost(40)) };
    await page.evaluate(() => window.perf.quality('standard')); }
  await cdp.send('HeapProfiler.collectGarbage');
  const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
  r.memoryMB = { jsHeap: Math.round(m.JSHeapUsedSize / 1e5) / 10, buffers: r.load.bufferMB };
  r.errors = errors;
  result.profiles[name] = r;
  await ctx.close();
}
await browser.close(); server.close();
writeFileSync(join(out, `result-${label}.json`), JSON.stringify(result, null, 2));

// 4. 요약
const row = (n, r) => `| ${n} | ${r.load.ms.firstFrame} | ${r.orbit.frame.avg} / ${r.orbit.frame.p95} | ${r.orbit.tick.avg} / ${r.orbit.tick.p95} | ${r.orbitWithPins.frame.avg} / ${r.orbitWithPins.frame.p95} | ${r.orbitWithPins.tick.avg} / ${r.orbitWithPins.tick.p95} | ${r.render.avg} / ${r.render.p95} | ${r.pick.avg} / ${r.pick.p95} | ${r.memoryMB.jsHeap} + ${r.memoryMB.buffers} | ${r.occlusion ? `${(r.occlusion.agree * 100).toFixed(1)}% (${r.occlusion.total})` : '—'} |`;
const first = Object.values(result.profiles)[0]?.load;
console.log(`\n${label} — ${result.fixture.instances} parts, ${result.fixture.triangles.toLocaleString()} triangles in the file, ${(first?.drawn ?? 0).toLocaleString()} drawn (${first?.simplified ?? 0} hidden copies as their body; ${first?.simplifiedInSteps ?? 0} in build steps), GPU: ${first?.gpu}`);
console.log('| profile | first frame ms | frame avg/p95 | tick avg/p95 | +40 pins frame | +40 pins tick | render avg/p95 | pick avg/p95 | heap + buffers MB | pin occlusion = ray |');
console.log('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
for (const [n, r] of Object.entries(result.profiles)) console.log(row(n, r));
console.log('\n| profile · edges | first switch-on ms | buffers MB | frame avg/p95 | tick avg/p95 | render avg/p95 |');
console.log('| --- | --- | --- | --- | --- | --- |');
for (const [n, r] of Object.entries(result.profiles)) for (const [m, e] of Object.entries(r.edges ?? {})) console.log(`| ${n} · ${m} | ${e.buildMs} | ${e.bufferMB} | ${e.orbit.frame.avg} / ${e.orbit.frame.p95} | ${e.orbit.tick.avg} / ${e.orbit.tick.p95} | ${e.render.avg} / ${e.render.p95} |`);
console.log('\n| profile · quality | switch ms | frame avg/p95 | tick avg/p95 | render avg/p95 (standard → realistic) |');
console.log('| --- | --- | --- | --- | --- |');
for (const [n, r] of Object.entries(result.profiles)) if (r.realistic) console.log(`| ${n} · realistic | ${r.realistic.switchMs} | ${r.realistic.orbit.frame.avg} / ${r.realistic.orbit.frame.p95} | ${r.realistic.orbit.tick.avg} / ${r.realistic.orbit.tick.p95} | ${r.render.avg} → ${r.realistic.render.avg} / ${r.realistic.render.p95} |`);
for (const [n, r] of Object.entries(result.profiles)) if (r.errors.length) console.log(`${n} page errors:`, r.errors);

if (flag('--check')) {
  const fails = [];
  for (const [n, r] of Object.entries(result.profiles)) {
    if (r.errors.length) fails.push(`${n}: page errors`);
    if (!r.occlusion) fails.push(`${n}: no occlusion check`);
    else if (r.occlusion.agree < 0.95) fails.push(`${n}: pin occlusion agrees ${r.occlusion.agree} < 0.95`);
    // 안에 묻힌 부품: 완성 모습에서는 몸통만, 조립 단계에서는 모두 온전히 (levels가 있는 litor-pack 패키지일 때)
    if (r.load.simplified === 0 && r.load.triangles > r.load.drawn) fails.push(`${n}: nothing drawn simpler although fewer triangles are drawn than the file has`);
    if (r.load.simplifiedInSteps !== 0) fails.push(`${n}: ${r.load.simplifiedInSteps} parts still simplified in build steps`);
  }
  for (const [n, r] of Object.entries(result.profiles)) if (r.realistic && r.realistic.orbit.frame.avg > 20) fails.push(`${n}: realistic frame ${r.realistic.orbit.frame.avg}ms > 20ms`);
  for (const [n, r] of Object.entries(result.profiles)) if (r.orbitWithPins.frame.avg > 20) fails.push(`${n}: frame with pins ${r.orbitWithPins.frame.avg}ms > 20ms`);
  if (fails.length) { console.error(fails.join('\n')); process.exit(1); }
}
