// 재생 부드러움 측정 (smooth-motion): 실제 편집기(Template 모드 미리보기)에서 Assembly Preview · Cinematic Assembly(예전 Instructions Promo 자리)를 처음부터 끝까지 재생하며
//   rAF 간격 · 화면에 실제로 올라간 프레임 번호(data-frame — 시계로 맞추니 느리면 번호가 건너뛴다) · long task · (--profile) 메인 스레드 JS 시간을 잰다.
// 헤드리스 Chromium은 GPU 없이 소프트웨어 GL(SwiftShader)로 그리므로 절대값은 느리다 — 앞 · 뒤 비교용이고 숫자에 GL 렌더러를 남긴다. 카메라 · 조립이 계단식인지는 scripts/media-motion-measure.mts (evaluate()만).
//   E2E_DB_NAME=lefa_e2e_<이름> E2E_API_PORT=… E2E_WEB_PORT=… E2E_RUN=scripts/media-motion-play.mjs node scripts/e2e-isolated.mjs [--tag before] [--profile] [--works "Sample Car,Gingerbread House"]
// 모델: 시드의 samples 계정 작품. 결과: .perf/media-smooth-<tag>.json + 표
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { decode, encode } from '../apps/api/src/wire.ts';

const root = new URL('..', import.meta.url).pathname;
const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const base = process.env.BASE_URL ?? 'http://localhost:3000';
const tag = arg('--tag', 'run');
const works = (arg('--works', 'Sample Car,Gingerbread House')).split(',');
const slugs = (arg('--templates', 'assembly-preview,cinematic-assembly')).split(',');
const profile = process.argv.includes('--profile');
const out = join(root, '.perf'); mkdirSync(out, { recursive: true });

const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
const b = await chromium.launch({ args: ['--enable-precise-memory-info'] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();
const errors = []; p.on('pageerror', (e) => errors.push(e.message));
const settle = () => p.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 30000 });
await p.goto(`${base}/login`); await settle();
await p.fill('input[name=email]', 'samples@lefa.local'); await p.fill('input[name=password]', 'lefa-demo-1');
await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login')), p.click('button[type=submit]')]);
const cookie = async () => (await ctx.cookies(base)).map((c) => `${c.name}=${c.value}`).join('; ');
const rpc = async (mod, fn, args) => decode(await (await fetch(`${base}/api/rpc/${mod}/${fn}`, { method: 'POST', body: encode(args), headers: { cookie: await cookie(), 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()).data;

const gl = await p.evaluate(() => { const c = document.createElement('canvas').getContext('webgl2'); const d = c?.getExtension('WEBGL_debug_renderer_info'); return c ? (d ? c.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'webgl2') : null; });
console.log('gl', gl);
const stats = (xs) => { const s = [...xs].sort((a, c) => a - c); const q = (f) => s[Math.min(s.length - 1, Math.floor(f * s.length))]; return s.length ? { n: s.length, mean: +(s.reduce((a, c) => a + c, 0) / s.length).toFixed(1), p50: +q(0.5).toFixed(1), p95: +q(0.95).toFixed(1), max: +s[s.length - 1].toFixed(1) } : null; };

const results = { tag, at: new Date().toISOString(), gl, runs: [] };
for (const title of works) {
  const workId = sql(`select p.id from projects p join users u on u.id = p.owner_id where u.email = 'samples@lefa.local' and p.title = '${title}' limit 1`);
  if (!workId) { console.log('no work', title); continue; }
  for (const slug of slugs) {
    const made = await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId, template: 'cinematic_reveal', aspect: '9:16', duration: 20, title: `Smooth ${tag} ${title} ${slug}` }]);
    if (!made?.ok) { console.log('create failed', JSON.stringify(made)); continue; }
    await p.goto(`${base}/studio/media/projects/${made.id}/edit`); await settle();
    await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('lefa-makeit-open')) localStorage.removeItem(k); });
    await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 120000 });
    const card = p.getByTestId(`tpl-card-${slug}`); await card.scrollIntoViewIfNeeded(); await card.click({ timeout: 15000 });
    await p.locator(`[data-testid="quick-preview"][data-template="${slug}"]`).waitFor({ timeout: 60000 });
    await p.waitForFunction(() => !document.querySelector('[data-testid=tpl-pending]'), null, { timeout: 60000 });
    // 처음으로, 한 번 훑어 캐시 · 셰이더를 데운다 (첫 프레임 컴파일이 숫자를 흐리지 않게)
    const scrub = (n) => p.locator('.lf-mq-transport__scrub').evaluate((el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); }, n);
    const total = Number(await p.locator('.lf-mq-transport__scrub').getAttribute('max')) + 1;
    for (const f of [0, Math.floor(total / 3), Math.floor((2 * total) / 3), total - 1, 0]) { await scrub(f); await p.waitForTimeout(400); }
    const cdp = profile ? await ctx.newCDPSession(p) : null;
    if (cdp) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); }
    await p.locator('.lf-mq-transport').getByRole('button', { name: 'Play' }).click();
    const run = await p.evaluate((n) => new Promise((resolve) => {
      const el = document.querySelector('[data-testid=quick-preview]');
      const t0 = performance.now(); let last = t0; const gaps = []; const shown = []; const longtasks = [];
      try { new PerformanceObserver((l) => l.getEntries().forEach((e) => longtasks.push({ at: +(e.startTime - t0).toFixed(1), d: +e.duration.toFixed(1) }))).observe({ entryTypes: ['longtask'] }); } catch { /* */ }
      new MutationObserver(() => shown.push({ t: +(performance.now() - t0).toFixed(1), f: Number(el.dataset.frame), s: el.dataset.scene })).observe(el, { attributes: true, attributeFilter: ['data-frame'] });
      const tick = (now) => { gaps.push({ t: +(now - t0).toFixed(1), g: +(now - last).toFixed(1) }); last = now; if (Number(el.dataset.frame) >= n - 2 || now - t0 > 120000) setTimeout(() => resolve({ gaps, shown, longtasks, seconds: (now - t0) / 1000 }), 200); else requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    }), total);
    let prof = null;
    if (cdp) {
      const { profile: pr } = await cdp.send('Profiler.stop');
      const self = new Map(); const dt = pr.timeDeltas; const idIndex = new Map(pr.nodes.map((n) => [n.id, n]));
      pr.samples.forEach((id, i) => { const n = idIndex.get(id); const key = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').slice(-2).join('/')}:${n.callFrame.lineNumber}`; self.set(key, (self.get(key) ?? 0) + (dt[i] ?? 0) / 1000); });
      prof = [...self].sort((a, c) => c[1] - a[1]).slice(0, 25).map(([k, ms]) => ({ fn: k, ms: Math.round(ms) }));
    }
    // 분석: 화면에 오른 프레임 번호의 간격, 건너뛴 번호, 같은 번호가 이어진 시간
    const frames = run.shown; const jumps = []; const holds = [];
    for (let i = 1; i < frames.length; i++) { const d = frames[i].f - frames[i - 1].f; if (d > 1) jumps.push({ at: frames[i].f, skipped: d - 1, scene: frames[i].s }); holds.push(frames[i].t - frames[i - 1].t); }
    const worst = [...run.gaps].sort((a, c) => c.g - a.g).slice(0, 8);
    const perScene = {};
    for (let i = 1; i < frames.length; i++) { const k = frames[i].s; (perScene[k] ??= []).push(frames[i].t - frames[i - 1].t); }
    const r = { work: title, slug, total, seconds: +run.seconds.toFixed(2), expectedSeconds: +(total / 30).toFixed(2), displayedFrames: frames.length, skippedFrameNumbers: jumps.reduce((a, c) => a + c.skipped, 0), raf: stats(run.gaps.map((x) => x.g)), shownEvery: stats(holds), longtasks: { n: run.longtasks.length, total: +run.longtasks.reduce((a, c) => a + c.d, 0).toFixed(0), max: Math.max(0, ...run.longtasks.map((x) => x.d)) }, worstRaf: worst, bigJumps: jumps.filter((j) => j.skipped >= 3).slice(0, 12), perScene: Object.fromEntries(Object.entries(perScene).map(([k, v]) => [k, stats(v)])), profile: prof };
    results.runs.push(r);
    console.log(`\n== ${title} / ${slug}: ${r.seconds}s for ${r.expectedSeconds}s of video; shown ${r.displayedFrames}/${total} frames, skipped numbers ${r.skippedFrameNumbers}; rAF gap ${JSON.stringify(r.raf)}; shown-every ${JSON.stringify(r.shownEvery)}; longtasks ${JSON.stringify(r.longtasks)}`);
    console.log('   worst rAF:', worst.slice(0, 5).map((w) => `${w.g}ms@${w.t}`).join(', '));
    if (prof) console.log('   profile:\n' + prof.slice(0, 12).map((x) => `     ${String(x.ms).padStart(6)} ms  ${x.fn}`).join('\n'));
    await p.locator('.lf-mq-transport').getByRole('button', { name: 'Pause' }).click().catch(() => {});
    await rpc('media-projects', 'deleteMediaProject', [made.id]).catch(() => {});
  }
}
results.pageErrors = [...new Set(errors)].slice(0, 5);
await b.close();
writeFileSync(join(out, `media-smooth-${tag}.json`), JSON.stringify(results, null, 1));
console.log(`\nwrote ${join(out, `media-smooth-${tag}.json`)}`);
