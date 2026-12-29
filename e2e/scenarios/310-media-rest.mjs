// Media Lab IA 남은 항목: 관람 포인트의 대체 설명(PRD R05) → 출력 전 작가명 · 워터마크 상태(R07) → 그리다 사진을 못 불러와 실패 → 편집기에서 사진만 바꾸고 → Try again이 새 사진으로 끝낸다(R14, 설정은 그대로).
// axe 라이트 · 다크 · 휴대폰 390px · 44px. 이 시나리오만의 새 계정(e2e-*@lefa.local)으로 돈다
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { AxeBuilder } from '@axe-core/playwright';
import { exportSettled, openExport, startExport } from '../export-panel.mjs';
import { findSmallTargets, openGroup } from '../lib.mjs';

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
/** 한 가지 색 사진 — 어느 사진으로 만들었는지 색으로 안다 */
function photo(rgb, w = 400, h = 500) {
  const row = Buffer.alloc(1 + w * 3); for (let x = 0; x < w; x++) row.set(rgb, 1 + x * 3);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: h }, () => row)))), chunk('IEND', Buffer.alloc(0))]);
}

export default {
  name: 'Media Lab rest: viewpoint alt text, name and watermark status before export, try again with only the failed photo replaced, axe, phone 390px',
  tags: ['media', 'studio', 'a11y', 'mobile', 'image'],
  async run({ b, base, expect, ready }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now();
    const cookie = randomBytes(24).toString('base64url');
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-rest-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Mira Brick', 'e2e_rest_${stamp.toString(36)}' from u returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from pr returning user_id)
      select user_id from s`);
    const open = async (viewport, theme, extra = {}) => {
      const ctx = await b.newContext({ viewport, ...extra });
      await ctx.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: theme, url: base }]);
      return ready(await ctx.newPage());
    };
    const p = await open({ width: 1440, height: 1000 }, 'dark');
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((x) => x.effect?.getComputedTiming().iterations !== Infinity).map((x) => x.finished.catch(() => undefined))));
    const skipTour = async (page) => { for (let i = 0; i < 3; i++) { const t = page.getByRole('button', { name: 'Skip tour' }); if (await t.count()) { await t.first().click().catch(() => undefined); await page.waitForTimeout(400); } } };
    const a11y = [];
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const noSideways = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `${label}: the page scrolls sideways`);
    const snapshot = (id) => JSON.parse(sqlRun(`select coalesce(snapshot::text, 'null') from media_projects where id = '${id}'`));
    const saved = async (page, id, pred, label) => {
      for (let i = 0; i < 80; i++) { const s = snapshot(id); if (s && pred(s)) return s; await page.waitForTimeout(500); }
      throw new Error(`${label}: the saved project does not have it — ${JSON.stringify(snapshot(id))?.slice(0, 600)}`);
    };

    // 1. 사진 작업
    await p.goto(`${base}/studio/media/new?kind=image`, { waitUntil: 'networkidle' }); await skipTour(p);
    await p.locator('label.lf-mwiz__card', { hasText: 'A photo' }).click();
    await p.getByTestId('mv2-photo-input').setInputFiles({ name: 'red.png', mimeType: 'image/png', buffer: photo([200, 40, 40]) });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByLabel('Project name').fill(`Rest ${stamp}`);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 60000 });
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `/studio/media/projects/${id}`;
    await p.getByTestId('image-layers').waitFor(); await skipTour(p);

    // 2. 관람 포인트의 대체 설명
    await p.getByTestId('viewpoints-open').click();
    await p.getByTestId('points-editor').waitFor();
    await p.getByTestId('vp-add').click();
    await p.getByTestId('vp-item-1').waitFor();
    await p.getByTestId('vp-title').fill('Door');
    await p.getByLabel('Alt text (read by screen readers)').fill('A red door with a round handle');
    await saved(p, id, (s) => s.viewpoints?.[0]?.alt === 'A red door with a round handle', 'alt text');
    await axe(p, 'dark · points editor');

    // 3. 내보내기 전 상태 → 그리다 사진을 못 불러온다
    const [assetId, key] = sqlRun(`select a.id || ' ' || m.storage_key from media_project_assets a join media m on m.id = a.media_id where a.project_id = '${id}' and a.kind = 'image'`).split(' ');
    await openExport(p, base, project, 'kind=image');
    const marks = p.getByTestId('export-panel').getByTestId('export-marks');
    expect((await marks.getByTestId('export-marks-name').innerText()) === 'Your name isn’t shown.', `name line: ${await marks.innerText()}`);
    expect((await marks.getByTestId('export-marks-watermark').innerText()) === 'No watermark is added.', `watermark line: ${await marks.innerText()}`);
    await axe(p, 'dark · export with the marks line');
    await p.route((u) => decodeURIComponent(u.pathname).endsWith(key), (r) => r.fulfill({ status: 404, body: '' }));
    await p.getByRole('radio', { name: 'JPG' }).click();
    const job = await startExport(p);
    await p.getByTestId('export-panel').getByTestId('export-retry').waitFor({ timeout: 120000 });
    const reason = sqlRun(`select error from media_jobs where id = '${job}'`);
    expect(reason.startsWith('EXPIRED_ASSET') && reason.includes(`[asset:${assetId}]`), `the failure does not say which file: ${reason}`);

    // 4. 편집기에서 사진만 바꾼다 (옛 사진은 계속 못 불러온다)
    await p.goto(`${base}${project}/edit`, { waitUntil: 'networkidle' }); await skipTour(p);
    await p.getByTestId('image-layers').waitFor();
    await openGroup(p.getByTestId('mi-details-toggle'));
    await p.getByTestId('image-replace-photo-input').setInputFiles({ name: 'blue.png', mimeType: 'image/png', buffer: photo([30, 60, 210]) });
    const swapped = await saved(p, id, (s) => s.scenes[0].assetRefs[0] !== assetId, 'replaced photo');
    const fresh = swapped.scenes[0].assetRefs[0];

    // 5. 실패한 작업에서 Try again: 같은 설정(JPG), 새 사진
    await p.goto(`${base}${project}/exports/${job}`, { waitUntil: 'networkidle' }); await skipTour(p);
    await p.getByTestId('export-version').getByText('using the new file where you replaced one that failed').waitFor();
    await axe(p, 'dark · failed job');
    const phone = await open({ width: 390, height: 844 }, 'light', { isMobile: true, hasTouch: true });
    await phone.goto(`${base}${project}/exports/${job}`, { waitUntil: 'networkidle' }); await skipTour(phone);
    await phone.getByTestId('export-retry').waitFor();
    await noSideways(phone, 'phone failed job');
    const low = (await phone.evaluate(findSmallTargets)).filter((s) => !s.inline && /export-retry/.test(s.sel + s.name));
    expect(!low.length, 'Try again is under 44px');
    await axe(phone, 'light · phone failed job');
    await openExport(phone, base, project, 'kind=image');
    await exportSettled(phone);
    await phone.getByTestId('export-marks').scrollIntoViewIfNeeded();
    await noSideways(phone, 'phone export');
    await axe(phone, 'light · phone export with the marks line');

    await p.getByTestId('export-retry').click();
    await p.getByTestId('export-download').waitFor({ timeout: 180000 });
    const done = JSON.parse(sqlRun(`select json_build_object('id', id, 'status', status, 'format', format, 'refs', snapshot->'scenes'->0->'assetRefs')::text from media_jobs where media_project_id = '${id}' order by created_at desc limit 1`));
    expect(done.id !== job && done.status === 'ready' && done.format === 'jpg' && done.refs[0] === fresh, `the retry: ${JSON.stringify(done)} (want the new photo ${fresh})`);
    const mid = await p.getByTestId('export-result').evaluate(async (img) => { await img.decode(); const c = document.createElement('canvas'); c.width = c.height = 8; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 8, 8); return [...g.getImageData(4, 4, 1, 1).data]; });
    expect(mid[2] > 150 && mid[0] < 100, `the result is not made from the new blue photo: ${mid}`);
    expect(!a11y.length, `a11y: ${a11y.join(' ; ')}`);
  },
};
