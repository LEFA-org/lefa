// 화면 확인: node scripts/shot.mjs <outDir> [--as alex] [--mobile] [--full] [--theme light|dark] path1 path2 ...
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const out = args.shift();
const as = args.includes('--as') ? args[args.indexOf('--as') + 1] : null;
const mobile = args.includes('--mobile');
const full = args.includes('--full');
const theme = args.includes('--theme') ? args[args.indexOf('--theme') + 1] : null;
const paths = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--as' && args[i - 1] !== '--theme');
const base = process.env.BASE_URL ?? 'http://localhost:3000';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
if (theme) await ctx.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() !== 'error') return; const t = m.text(); errors.push(/Hydration/.test(t) ? 'Hydration mismatch:\n' + t.split('\n').filter((l) => /^\s*[+-] /.test(l)).slice(0, 16).join('\n') : t); });
if (as) {
  await page.goto(`${base}/login`); await page.waitForSelector('html[data-hydrated]', { state: 'attached' });
  await page.fill('input[name=email]', `${as}@lefa.local`);
  await page.fill('input[name=password]', 'lefa-demo-1');
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('button[type=submit]')]);
}
for (const p of paths) {
  const res = await page.goto(base + p, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  const file = join(out, (p.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'root') + (mobile ? '.m' : '') + (theme ? `.${theme}` : '') + '.png');
  await page.screenshot({ path: file, fullPage: full });
  console.log(res?.status(), p, '→', file);
}
if (errors.length) console.log('ERRORS:\n' + [...new Set(errors)].slice(0, 10).join('\n'));
await browser.close();
