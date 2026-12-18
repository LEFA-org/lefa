// 템플릿 콘택트 시트: 샘플 작품(Sample Car · Gingerbread House · Voltron)으로 템플릿 프로젝트를 만들고, 편집기 미리보기를 일정한 간격으로 찍어 한 장의 시트로 묶는다.
// 시드한 서버가 떠 있어야 한다 (samples 계정 · 시드 모델). 실제 GPU(Metal)로 그린다.
//   BASE_URL=http://localhost:3960 DATABASE_URL=… node scripts/media-template-sheet.mjs --tag after2 --out ~/Downloads/LEFA_media_template_audit [--templates cinematic,satisfying-build-v2] [--works "Sample Car,Gingerbread House,Voltron"] [--step 0.5] [--len 18]
// 결과: <out>/<cinematic|build>_<tag>_<car|house|voltron>.png (시간 · 장면 이름이 붙은 시트) + <out>/frames_<tag>/…(프레임 PNG)
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { decode, encode } from '../apps/api/src/wire.ts';

const sharp = createRequire(new URL('../apps/api/package.json', import.meta.url))('sharp');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const base = process.env.BASE_URL ?? 'http://localhost:3960';
const tag = arg('--tag', 'run');
const out = arg('--out', join(process.env.HOME, 'Downloads/LEFA_media_template_audit'));
const works = arg('--works', 'Sample Car,Gingerbread House,Voltron').split(',');
const slugs = arg('--templates', 'cinematic,satisfying-build-v2').split(',');
const step = Number(arg('--step', '0.5'));
const only = arg('--frames', '') ? arg('--frames', '').split(',').map(Number) : null;
const mood = arg('--mood', '');
const variant = arg('--variant', '');
const NAME = { cinematic: 'cinematic', 'satisfying-build-v2': 'build', 'detail-edit': 'detail_edit' };
const SHORT = { 'Sample Car': 'car', 'Gingerbread House': 'house', Voltron: 'voltron' };
const LEN = { cinematic: 18, 'satisfying-build-v2': 12, 'detail-edit': 9 };
mkdirSync(out, { recursive: true });
const frames = join(out, `frames_${tag}`); mkdirSync(frames, { recursive: true });
const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();

const b = await chromium.launch({ channel: 'chromium' });
const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'en-US' });
await ctx.addInitScript(() => { try { localStorage.setItem('lefa.studioPhoneNotice.v1', String(Date.now())); } catch { /* */ } });
const p = await ctx.newPage();
await p.addInitScript(() => { const st = document.createElement('style'); st.textContent = '.lf-mq-zone{display:none!important}'; document.addEventListener('DOMContentLoaded', () => document.head.appendChild(st)); });
const settle = () => p.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 30000 });
await p.goto(`${base}/login`); await settle();
await p.fill('input[name=email]', 'samples@lefa.local'); await p.fill('input[name=password]', 'lefa-demo-1');
await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login')), p.click('button[type=submit]')]);
const cookie = async () => (await ctx.cookies(base)).map((c) => `${c.name}=${c.value}`).join('; ');
const rpc = async (mod, fn, a) => decode(await (await fetch(`${base}/api/rpc/${mod}/${fn}`, { method: 'POST', body: encode(a), headers: { cookie: await cookie(), 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text());
const skipTour = async () => { for (let i = 0; i < 3; i++) { const t = p.getByRole('button', { name: 'Skip tour' }); if (await t.count()) { await t.first().click().catch(() => undefined); await p.waitForTimeout(300); } } };
const scrub = (n) => p.locator('.lf-mq-transport__scrub').first().evaluate((el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, n);

for (const title of works) {
  const workId = sql(`select p.id from projects p join users u on u.id = p.owner_id where u.email = 'samples@lefa.local' and p.title = '${title}' limit 1`);
  if (!workId) { console.log('no work', title); continue; }
  for (const slug of slugs) {
    const made0 = await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId, template: 'cinematic_reveal', aspect: '9:16', duration: 20, title: `Sheet ${tag} ${title} ${slug}` }]); const made = made0?.data ?? made0;
    if (!made?.ok) { console.log('create failed', JSON.stringify(made)); continue; }
    sql(`update media_projects set duration_s = ${LEN[slug]}, snapshot = null where id = '${made.id}'`);
    const sdir = join(frames, `${NAME[slug]}_${SHORT[title]}`); mkdirSync(sdir, { recursive: true });
    try {
      await p.goto(`${base}/studio/media/projects/${made.id}/edit`); await settle();
      await p.locator('[data-testid=quick-preview]').waitFor({ timeout: 30000 });
      await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 120000 });
      await skipTour();
      const card = p.getByTestId(`tpl-card-${slug}`); await card.waitFor({ timeout: 20000 }); await card.scrollIntoViewIfNeeded(); await card.click({ timeout: 15000 }).catch(async () => { await p.waitForTimeout(3000); await skipTour(); await card.click({ timeout: 15000, force: true }); });
      await p.locator(`[data-testid="quick-preview"][data-template="${slug}"]`).waitFor({ timeout: 60000 });
      await p.waitForFunction(() => !document.querySelector('[data-testid=tpl-pending]'), null, { timeout: 60000 });
      await p.waitForTimeout(2000);
      if (mood && (slug === 'cinematic' || slug === 'detail-edit')) { // Make it yours › Look의 Mood 칩
        if (!(await p.getByTestId('mood-chips').isVisible())) await p.getByTestId('mi-look-toggle').click();
        await p.getByTestId('mood-chips').getByRole('button', { name: new RegExp(mood, 'i') }).click(); await p.waitForTimeout(3500);
      }
      const total = Number(await p.locator('.lf-mq-transport__scrub').first().getAttribute('max')) + 1;
      const fps = Math.round(total / LEN[slug]);
      const picks = only ? only.map((s) => Math.min(total - 1, Math.round(s * fps))) : Array.from({ length: Math.floor((total - 1) / (step * fps)) + 1 }, (_, i) => Math.round(i * step * fps)).concat([total - 1]);
      for (const f of [...new Set(picks)]) { await scrub(f); await p.waitForTimeout(150); }
      const shots = [];
      for (const f of [...new Set(picks)]) {
        await scrub(f);
        await p.waitForFunction((n) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === String(n), f, { timeout: 15000 });
        await p.waitForTimeout(450);
        const pv = p.getByTestId('quick-preview');
        const scene = (await pv.getAttribute('data-scene')) ?? '';
        const png = await pv.screenshot();
        writeFileSync(join(sdir, `f${String(f).padStart(4, '0')}.png`), png);
        shots.push({ f, scene, png });
      }
      // 시트: 한 줄 6칸, 칸마다 시간 · 장면 이름
      const cols = 6; const W = 200; const meta = await sharp(shots[0].png).metadata(); const H = Math.round((W * meta.height) / meta.width); const lab = 22;
      const rows = Math.ceil(shots.length / cols);
      const tiles = await Promise.all(shots.map(async (s, i) => {
        const t = (s.f / fps).toFixed(1); const esc = (x) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;');
        const svg = Buffer.from(`<svg width="${W}" height="${lab}" xmlns="http://www.w3.org/2000/svg"><rect width="${W}" height="${lab}" fill="#111"/><text x="4" y="15" font-family="Helvetica" font-size="11" fill="#eee">${t}s · ${esc(s.scene).slice(0, 24)}</text></svg>`);
        const img = await sharp(s.png).resize(W, H).png().toBuffer();
        return [{ input: img, left: (i % cols) * W, top: Math.floor(i / cols) * (H + lab) }, { input: svg, left: (i % cols) * W, top: Math.floor(i / cols) * (H + lab) + H }];
      }));
      const name = `${NAME[slug]}${mood && (slug === 'cinematic' || slug === 'detail-edit') ? `_${mood}` : ''}_${SHORT[title]}_${tag}.png`;
      await sharp({ create: { width: cols * W, height: rows * (H + lab), channels: 3, background: '#000' } }).composite(tiles.flat()).png().toFile(join(out, name));
      console.log('wrote', name, shots.length, 'frames', `${total}f @${fps}fps`);
    } catch (e) { console.log('FAILED', title, slug, e.message.split('\n')[0]); }
    finally { sql(`delete from media_projects where id = '${made.id}'`); }
  }
}
await b.close();
