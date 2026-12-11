// Media Lab v2 성능 측정 (PRD 5 비기능 · N-01 · N-02 · N-03 · N-04 · N-05, W1-E): 실제 LEFA(웹 · API · 워커)와 실제 Chromium으로
//   - 편집기 미리보기: 처음 보이기까지(time to first preview) · 3D 모델 불러오기 · 재생 중 프레임 시간(rAF 간격, 앞선 프레임 수) · 스크럽 응답(입력 → 다음 그림)
//   - 자동 저장: 장면 하나를 더한 뒤 실제로 보낸 요청 크기
//   - 내보내기: 5 s · 10 s 720p MP4(+ 20 s 1080p) 걸린 시간 · 받은 파일 크기 · 60 s 내보내기 동안 JS 힙(CDP)이 얼마나 느는지
// 모델: 시드의 samples 계정 작품 — Sample Car(61부품) · Gingerbread House(1,461부품, apps/worker/seed/samples) · 원하면 Voltron(2,317부품).
// 시드가 실제 변환(litor-pack)으로 만든 패키지를 쓴다. 헤드리스 Chromium은 GPU 없이 소프트웨어 GL(SwiftShader)로 그리므로 숫자에 GL 렌더러를 함께 남긴다.
//   E2E_DB_NAME=lefa_e2e_<이름> E2E_API_PORT=… E2E_WEB_PORT=… E2E_RUN=scripts/media-perf.mjs node scripts/e2e-isolated.mjs [--models car,gingerbread] [--long] [--check]
//   (이미 떠 있는 LEFA에: BASE_URL=http://localhost:3000 DATABASE_URL=… node scripts/media-perf.mjs …)
// 결과: .perf/media-perf.json + 표. --check: 넉넉한 한도(아래 LIMITS)를 넘으면 실패 (회귀 확인용 — 소프트웨어 GL 기준)
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { cpus, totalmem, platform, release, arch } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { readMedia } from '../apps/api/src/lib/media-files.ts';
import { decode, encode } from '../apps/api/src/wire.ts';

const root = new URL('..', import.meta.url).pathname;
const arg = (k) => { const i = process.argv.indexOf(k); return i < 0 ? null : process.argv[i + 1]; };
const flag = (k) => process.argv.includes(k);
const base = process.env.BASE_URL ?? 'http://localhost:3000';
const out = join(root, '.perf'); mkdirSync(out, { recursive: true });
const MODELS = { car: 'Sample Car', gingerbread: 'Gingerbread House', voltron: 'Voltron' };
const picked = (arg('--models') ?? 'car,gingerbread').split(',').filter((m) => MODELS[m]);
// --check 한도 (소프트웨어 GL · 노트북 기준으로 넉넉하게 — 이것을 넘으면 무언가 크게 느려졌다)
const LIMITS = { firstPreviewMs: 20_000, playMeanMs: 250, scrubP95Ms: 1_000, autosaveBytes: 200_000, export5sMs: 240_000 };

const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
// 템플릿 · 장면 코어는 TS 모듈 — esbuild로 묶어 읽는다 (5 s · 60 s 프로젝트를 템플릿 그대로 만든다)
const sceneLib = join(out, 'media-scene.mjs');
await build({ entryPoints: [join(root, 'apps/api/src/lib/media-scene/index.ts')], bundle: true, format: 'esm', platform: 'node', outfile: sceneLib, logLevel: 'error' });
const scene = await import(pathToFileURL(sceneLib).href);

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const p = await ctx.newPage();
const errors = []; p.on('pageerror', (e) => errors.push(e.message));
const settle = () => p.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 30000 });
await p.goto(`${base}/login`); await settle();
await p.fill('input[name=email]', 'samples@lefa.local'); await p.fill('input[name=password]', 'lefa-demo-1');
await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login')), p.click('button[type=submit]')]);
const cookie = async () => (await ctx.cookies(base)).map((c) => `${c.name}=${c.value}`).join('; ');
const rpc = async (mod, fn, args) => decode(await (await fetch(`${base}/api/rpc/${mod}/${fn}`, { method: 'POST', body: encode(args), headers: { cookie: await cookie(), 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()).data;
const load = async (name, path, params) => decode(await (await fetch(`${base}/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path })}`, { headers: { cookie: await cookie() } })).text()).data;

// 기계 · 브라우저 · GL
const gl = await p.evaluate(() => { const c = document.createElement('canvas').getContext('webgl2') ?? document.createElement('canvas').getContext('webgl'); const d = c?.getExtension('WEBGL_debug_renderer_info'); return c ? { renderer: d ? c.getParameter(d.UNMASKED_RENDERER_WEBGL) : c.getParameter(c.RENDERER), vendor: d ? c.getParameter(d.UNMASKED_VENDOR_WEBGL) : c.getParameter(c.VENDOR) } : null; });
const machine = { cpu: cpus()[0]?.model, cores: cpus().length, memoryGB: Math.round(totalmem() / 2 ** 30), os: `${platform()} ${release()} ${arch()}`, node: process.version, chromium: b.version(), headless: true, gl };
console.log('machine', JSON.stringify(machine));

const stats = (xs) => { const s = [...xs].sort((a, c) => a - c); const q = (f) => s[Math.min(s.length - 1, Math.floor(f * s.length))] ?? null; return { n: s.length, mean: s.length ? +(s.reduce((a, c) => a + c, 0) / s.length).toFixed(1) : null, p50: q(0.5) && +q(0.5).toFixed(1), p95: q(0.95) && +q(0.95).toFixed(1), max: s.length ? +s[s.length - 1].toFixed(1) : null }; };
const results = { at: new Date().toISOString(), base, machine, models: {} };

/** 프로젝트: 그 작품 · Cinematic Showcase(조립 — 부품이 하나씩 들어온다, 가장 무거운 템플릿. 옛 Satisfying Build를 합쳤다) · 9:16. seconds를 주면 템플릿으로 그 길이의 스냅샷을 저장한다 */
async function makeProject(title, seconds) {
  const workId = sql(`select p.id from projects p join users u on u.id = p.owner_id where u.email = 'samples@lefa.local' and p.title = '${title.replace(/'/g, "''")}' limit 1`);
  if (!workId) throw new Error(`no sample work “${title}” — run the seed with litor-pack and LDraw`);
  const made = await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId, template: 'cinematic_reveal', aspect: '9:16', duration: 20, title: `Perf · ${title} · ${seconds ?? 20} s` }]);
  if (!made?.ok) throw new Error(`create: ${JSON.stringify(made)}`);
  if (seconds) {
    const ed = await load('studio-media-project-edit', `/studio/media/projects/${made.id}/edit`, { id: made.id });
    const model = ed.snapshot.assets.find((a) => a.kind === 'model');
    const snap = scene.buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', durationS: seconds, hasModel: true, modelAssetId: model.id, title, creator: ed.snapshot.work?.creator ?? null, partCount: ed.snapshot.work?.partCount ?? null, hasBuildSteps: true }).snapshot;
    const r = await rpc('media-project-save', 'saveMediaProjectSnapshot', [made.id, { ...snap, work: ed.snapshot.work }, ed.revision]);
    if (!r?.ok) throw new Error(`save ${seconds} s: ${JSON.stringify(r)}`);
  }
  return made.id;
}

/** 편집기: 처음 보이기 · 모델 불러오기 · 재생 · 스크럽 · 자동 저장 크기 */
async function editor(id) {
  const t0 = Date.now();
  await p.goto(`${base}/studio/media/projects/${id}/edit`, { waitUntil: 'commit' });
  await p.getByTestId('editor-preview').waitFor({ timeout: 60000 });
  const shell = Date.now() - t0;
  // 3D가 그려질 때까지: "불러오는 중"이 사라지고 캔버스가 있다
  await p.waitForFunction(() => !document.querySelector('.lf-mle-preview__empty[role=status]') && !!document.querySelector('.lf-mle-preview__gl canvas'), null, { timeout: 180000 });
  const firstPreview = Date.now() - t0;
  const model = await p.evaluate(() => performance.getEntriesByType('resource').filter((e) => /\/api\/revisions\//.test(e.name)).map((e) => ({ file: e.name.split('/').slice(-1)[0].split('?')[0], ms: Math.round(e.duration), bytes: e.transferSize || e.encodedBodySize })));
  await p.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 30000 });
  // 재생 중 프레임: rAF 간격 5초 + 그동안 앞으로 간 프레임 수 (30 fps면 150)
  await p.getByTestId('editor-scrub').evaluate((el) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '0'); el.dispatchEvent(new Event('input', { bubbles: true })); });
  await p.getByTestId('editor-play').click();
  const play = await p.evaluate(() => new Promise((res) => {
    const gaps = []; let last = performance.now(); const start = last; const f0 = Number(document.querySelector('[data-testid=editor-preview]').dataset.frame);
    const tick = (now) => { gaps.push(now - last); last = now; if (now - start < 5000) requestAnimationFrame(tick); else res({ gaps, advanced: Number(document.querySelector('[data-testid=editor-preview]').dataset.frame) - f0, seconds: (now - start) / 1000 }); };
    requestAnimationFrame(tick);
  }));
  await p.getByTestId('editor-play').click();
  // 스크럽: 아무 프레임 40번 — 값을 넣고 미리보기의 data-frame이 바뀐 뒤 그림이 한 번 그려질 때까지
  const scrub = await p.evaluate(async () => {
    const el = document.querySelector('[data-testid=editor-scrub]'); const max = Number(el.max); const out = []; let seed = 7;
    for (let i = 0; i < 40; i++) {
      seed = (seed * 9301 + 49297) % 233280; const f = Math.floor((seed / 233280) * max);
      const t = performance.now();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(f)); el.dispatchEvent(new Event('input', { bubbles: true }));
      for (let k = 0; k < 100 && document.querySelector('[data-testid=editor-preview]').dataset.frame !== String(f); k++) await new Promise((r) => setTimeout(r, 1));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      out.push(performance.now() - t);
    }
    return out;
  });
  // 자동 저장: 장면 하나 더하기 → 실제로 나간 저장 요청 크기
  const sent = p.waitForRequest((r) => r.url().includes('/api/rpc/media-project-save/saveMediaProjectSnapshot'), { timeout: 30000 });
  await p.getByRole('button', { name: 'Add scene' }).first().click();
  const req = await sent;
  const autosaveBytes = Buffer.byteLength(req.postData() ?? '');
  await p.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 30000 });
  await p.getByRole('button', { name: 'Undo' }).click();
  await p.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 30000 });
  return { shellMs: shell, firstPreviewMs: firstPreview, modelFiles: model, play: { ...stats(play.gaps), framesAdvanced: play.advanced, seconds: +play.seconds.toFixed(2), expectedFrames: Math.round(play.seconds * 30) }, scrub: stats(scrub), autosaveBytes };
}

// 무료 한도(한 달 영상 3개)에 걸리지 않게: 앞서 잰 영상을 지난달로 옮긴다 — 측정 전용 DB(lefa_e2e_*)에서만
const freshMonth = () => {
  if (!/\/lefa_e2e(_[a-z0-9]+)?$/.test(new URL(process.env.DATABASE_URL).pathname)) throw new Error('media-perf moves past exports only in an E2E database (lefa_e2e_*)');
  sql(`update media_jobs set created_at = created_at - interval '40 days' where user_id = (select id from users where email = 'samples@lefa.local') and created_at > now() - interval '1 day'`);
};

/** 내보내기: 영상 하나를 시작해 Ready까지. memory면 1초마다 JS 힙(CDP)을 잰다 */
async function exportVideo(id, quality, memory = false) {
  freshMonth();
  await p.goto(`${base}/studio/media/projects/${id}/export`); await settle();
  await p.waitForFunction(() => { const el = document.querySelector('[data-testid=export-checks]'); return !!el && !el.textContent.includes('Checking this browser'); }, null, { timeout: 60000 });
  await p.getByRole('radio', { name: quality }).click();
  await p.getByRole('radio', { name: '30 fps' }).click();
  const cdp = memory ? await ctx.newCDPSession(p) : null;
  if (cdp) await cdp.send('Performance.enable');
  const heap = [];
  const t0 = Date.now();
  await p.getByTestId('export-start').click();
  await p.waitForURL(/\/exports\/[0-9a-f-]{36}$/);
  let done = false;
  const sampler = (async () => { while (cdp && !done) { const { metrics } = await cdp.send('Performance.getMetrics'); const m = Object.fromEntries(metrics.map((x) => [x.name, x.value])); heap.push({ s: Math.round((Date.now() - t0) / 1000), mb: +(m.JSHeapUsedSize / 2 ** 20).toFixed(1) }); await new Promise((r) => setTimeout(r, 1000)); } })();
  await p.getByTestId('export-status').getByText(/^(Ready|Failed)$/).waitFor({ timeout: 1_800_000 });
  const ms = Date.now() - t0; done = true; await sampler;
  const status = await p.getByTestId('export-status').innerText();
  if (status !== 'Ready') return { quality, status, ms, error: (await p.locator('main').innerText()).slice(0, 300) };
  const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.getByTestId('export-download').click()]);
  const bytes = new Uint8Array(await readFile(await d.path()));
  const info = readMedia(bytes); const v = info?.format === 'mp4' ? info.video : info;
  const mem = heap.length ? { startMB: heap[0].mb, peakMB: Math.max(...heap.map((h) => h.mb)), endMB: heap[heap.length - 1].mb, samples: heap.length } : null;
  return { quality, status, ms, bytes: bytes.length, format: info?.format, width: v?.width, height: v?.height, seconds: info?.durationSec, frames: info?.format === 'mp4' ? info.video.frames : null, memory: mem };
}

for (const key of picked) {
  const title = MODELS[key]; const r = {};
  console.log(`\n== ${title}`);
  const main = await makeProject(title);
  r.parts = Number(sql(`select r.part_count from projects p join revisions r on r.id = p.current_revision_id join users u on u.id = p.owner_id where u.email = 'samples@lefa.local' and p.title = '${title}'`)) || null;
  r.editor = await editor(main); console.log('editor', JSON.stringify(r.editor));
  r.exports = [];
  for (const s of [5, 10]) { const e = { seconds: s, ...(await exportVideo(await makeProject(title, s), '720p')) }; r.exports.push(e); console.log('export', JSON.stringify(e)); }
  if (flag('--long') && key === 'car') {
    const e20 = { seconds: 20, ...(await exportVideo(main, '1080p')) }; r.exports.push(e20); console.log('export', JSON.stringify(e20));
    const e60 = { seconds: 60, ...(await exportVideo(await makeProject(title, 60), '720p', true)) }; r.exports.push(e60); console.log('export', JSON.stringify(e60));
  }
  results.models[key] = r;
}
results.pageErrors = [...new Set(errors)].slice(0, 5);
await b.close();
writeFileSync(join(out, 'media-perf.json'), JSON.stringify(results, null, 2));
console.log(`\nwrote ${join(out, 'media-perf.json')}`);

if (flag('--check')) {
  const bad = [];
  for (const [k, r] of Object.entries(results.models)) {
    if (r.editor.firstPreviewMs > LIMITS.firstPreviewMs) bad.push(`${k}: first preview ${r.editor.firstPreviewMs} ms > ${LIMITS.firstPreviewMs}`);
    if (r.editor.play.mean > LIMITS.playMeanMs) bad.push(`${k}: playing frame ${r.editor.play.mean} ms > ${LIMITS.playMeanMs}`);
    if (r.editor.scrub.p95 > LIMITS.scrubP95Ms) bad.push(`${k}: scrub p95 ${r.editor.scrub.p95} ms > ${LIMITS.scrubP95Ms}`);
    if (r.editor.autosaveBytes > LIMITS.autosaveBytes) bad.push(`${k}: autosave ${r.editor.autosaveBytes} B > ${LIMITS.autosaveBytes}`);
    const e5 = r.exports.find((e) => e.seconds === 5);
    if (!e5 || e5.status !== 'Ready' || e5.ms > LIMITS.export5sMs) bad.push(`${k}: 5 s export ${e5?.status} in ${e5?.ms} ms`);
  }
  if (bad.length) { console.error(`\nmedia perf over the limits:\n${bad.join('\n')}`); process.exit(1); }
  console.log('media perf within the limits');
}
