// 조립 시퀀스(Exploded · Sequential · reverse) 정지 프레임을 실제 브라우저(GPU, ANGLE Metal)에서 그려 PNG로 남긴다. 계산은 scripts/seq-core-frames.mts(tsx), 그리기는 뷰어 showSceneFrame.
//   node scripts/seq-core-frames.mjs --model <패키지 폴더> [--kind exploded] [--settings '{}'] [--at 0,0.2,...] [--seconds 12] [--out ~/Downloads/LEFA_seq_core_frames] [--tag car-exploded]
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const root = new URL('..', import.meta.url).pathname;
const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const model = resolve(arg('--model')); const out = resolve(arg('--out', join(homedir(), 'Downloads/LEFA_seq_core_frames'))); const tag = arg('--tag', 'model');
const work = join(root, '.perf'); mkdirSync(work, { recursive: true }); mkdirSync(out, { recursive: true });
const viewsFile = join(work, `seq-views-${tag}.json`);
execFileSync(join(root, 'apps/api/node_modules/.bin/tsx'), [join(root, 'scripts/seq-core-frames.mts'), '--model', model, '--kind', arg('--kind', 'exploded'), '--seconds', arg('--seconds', '12'), '--settings', arg('--settings', '{}'), '--at', arg('--at', '0,0.2,0.4,0.6,0.8,1'), '--out', viewsFile], { stdio: 'inherit', cwd: join(root, 'apps/api') });
const data = JSON.parse(readFileSync(viewsFile, 'utf8'));
await build({ entryPoints: [join(root, 'packages/viewer/perf/seq-frames.ts')], bundle: true, format: 'esm', outfile: join(work, 'seq-frames.js'), logLevel: 'warning', nodePaths: [join(root, 'packages/viewer/node_modules')] });
writeFileSync(join(work, 'seq-frames.html'), '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#16181c}#stage{width:540px;height:960px}</style><div id="stage"></div><script type="module" src="seq-frames.js"></script>');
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
  const ctx = await browser.newContext({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage(); const errors = [];
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.goto(`${origin}/seq-frames.html`); await p.waitForSelector('html[data-ready]', { state: 'attached' });
  console.log('model', JSON.stringify(await p.evaluate((b) => window.P.load(b), `${origin}/fx`)), 'expected instances', data.instances);
  for (const v of data.views) {
    if (!v.view) continue;
    const b64 = await p.evaluate((f) => window.P.show(f), v.view);
    const file = join(out, `${tag}-${v.name}.png`); writeFileSync(file, Buffer.from(b64, 'base64')); console.log(file, 'assembled', v.assembled);
  }
  console.log('errors', JSON.stringify(errors));
} finally { await browser.close(); server.close(); }
