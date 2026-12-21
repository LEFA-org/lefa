// cinematic 하이라이트 확인: 같은 모델 · 같은 부품을 예전 외곽선 look과 cinematic look으로 실제 브라우저(GPU, ANGLE Metal)에서 그려 PNG로 남기고,
// 프레임당 비용(ms)과 쌍둥이 개수를 잰다.
//   node scripts/highlight-look-frames.mjs --model <패키지 폴더(manifest.json 있는 곳)> [--out ~/Downloads/LEFA_highlight_look_frames] [--tag car] [--n 3] [--cost-only]
import { mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const root = new URL('..', import.meta.url).pathname;
const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const flag = (k) => process.argv.includes(k);
const model = resolve(arg('--model'));
const out = resolve(arg('--out', join(homedir(), 'Downloads/LEFA_highlight_look_frames')));
const tag = arg('--tag', 'model');
const work = join(root, '.perf'); mkdirSync(work, { recursive: true }); mkdirSync(out, { recursive: true });
await build({ entryPoints: [resolve(arg('--entry', join(root, 'packages/viewer/perf/highlight.ts')))], bundle: true, format: 'esm', outfile: join(work, 'highlight.js'), logLevel: 'warning', nodePaths: [join(root, 'packages/viewer/node_modules')] });
writeFileSync(join(work, 'highlight.html'), '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#16181c}#stage{width:100vw;height:100vh}</style><div id="stage"></div><script type="module" src="highlight.js"></script>');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary' };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = path.startsWith('/fx/') ? join(model, path.slice(4)) : join(work, path);
  if (!(path.startsWith('/fx/') ? file.startsWith(model) : file.startsWith(work)) || !existsSync(file)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
}).listen(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage(); const errors = [];
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.goto(`${origin}/highlight.html`); await p.waitForSelector('html[data-ready]', { state: 'attached' });
  const info = await p.evaluate((b) => window.P.load(b), `${origin}/fx`);
  console.log('model', JSON.stringify(info));
  const pts = arg('--pts'); // 화면 좌표 "x,y;x,y"
  const ids = pts ? await p.evaluate((q) => window.P.idsAt(q), pts.split(';').map((s) => s.split(',').map(Number))) : await p.evaluate((n) => window.P.pickIds(n), Number(arg('--n', 3)));
  console.log('highlighted ids', ids);
  const mk = (extra) => ({ ids, dimOthers: 0.7, amount: 1, ...extra });
  const cases = [
    ['old', mk({})],
    ['cinematic-1.0', mk({ look: 'cinematic', strength: 1 })],
    ['cinematic-0.5', mk({ look: 'cinematic', strength: 0.5 })],
    ['cinematic-amount0.5', mk({ look: 'cinematic', amount: 0.5 })],
  ];
  const report = { info, ids, shots: [], cost: {} };
  if (!flag('--cost-only')) {
    await p.evaluate(() => window.P.show(null));
    writeFileSync(join(out, `${tag}-none.png`), Buffer.from(await p.evaluate(() => window.P.png()), 'base64'));
    for (const [name, h] of cases) {
      await p.evaluate((h) => window.P.show(h), h);
      const tw = await p.evaluate(() => window.P.twins());
      writeFileSync(join(out, `${tag}-${name}.png`), Buffer.from(await p.evaluate(() => window.P.png()), 'base64'));
      report.shots.push({ name, twins: tw }); console.log(name, 'twins', JSON.stringify(tw));
    }
    // 회귀: cinematic을 쓴 뒤의 look 없는 강조는 예전 외곽선을 다시 그려야 한다
    await p.evaluate((h) => window.P.show(h), cases[1][1]); await p.evaluate((h) => window.P.show(h), cases[0][1]);
    const back = await p.evaluate(() => window.P.twins()); console.log('cinematic -> old twins', JSON.stringify(back));
    if (!(back.outline > 0 && back.rim === 0)) { console.log('FAIL: old outline not drawn after cinematic'); process.exitCode = 1; }
    await p.evaluate(() => window.P.show(null));
    console.log('after release (null) twins', JSON.stringify(await p.evaluate(() => window.P.twins())));
  }
  for (const [name, h] of [['none', null], ['old', cases[0][1]], ['cinematic', cases[1][1]]]) {
    await p.evaluate((h) => window.P.show(h), h);
    const runs = []; for (let i = 0; i < 3; i++) runs.push(await p.evaluate((h) => window.P.cost(h), h));
    report.cost[name] = runs; console.log('cost', name, JSON.stringify(runs));
  }
  console.log('errors', JSON.stringify(errors));
  writeFileSync(join(out, `${tag}-report.json`), JSON.stringify(report, null, 1));
} finally { await browser.close(); server.close(); }
