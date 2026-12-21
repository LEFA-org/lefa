// Media Lab 배경 사진 (environment.backgroundImage): 3D 이미지 프로젝트의 Details "Background photo" — 올리기 · 어둡게 · 맞춤 · 확대 · 위치 · 밝기 · 지우기.
// 왼쪽 반 빨강 · 오른쪽 반 파랑의 2:1 PNG를 올려 (1) 미리보기 캔버스의 네 모서리(모델 밖) 화소가 어둡게(dim)를 거친 빨강/파랑이고
// (2) 내보낸 PNG의 같은 자리 화소와 같으며 (3) 위치(offset)가 경계를 옮기고 · 밝기가 사진만 어둡게 하고 모델 화소는 그대로이며 · 저장된 environment.lighting은 그대로
// (4) 지우면 프리셋 색으로 돌아가고 · 새로고침해도 그대로 · ko · ja · axe 라이트 · 다크 · 휴대폰 390px 44px 가로 스크롤 없음. 자기 계정을 만든다 (e2e-*@lefa.local — 끝나면 e2e:cleanup이 지운다). 3D 샘플 모델이 필요하다
// E2E_SHOTS=1이면 스크린샷을 .e2e-artifacts에, E2E_FRAMES=<폴더>면 미리보기 · 내보내기 프레임을 그 폴더에 PNG로 남긴다
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { AxeBuilder } from '@axe-core/playwright';
import { exportReady, exportSettled, startExport } from '../export-panel.mjs';
import { findSmallTargets, openGroup } from '../lib.mjs';

const crc = (buf) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let r = 0xffffffff; for (const b of buf) r = t[(r ^ b) & 255] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; };
/** 가로 w × 세로 h, 왼쪽 반 빨강 · 오른쪽 반 파랑 PNG (흐림이 아닌 평평한 색 — 화소 비교가 안정적이다) */
function twoColorPng(w, h) {
  const row = Buffer.alloc(1 + w * 3); for (let x = 0; x < w; x++) { const o = 1 + x * 3; if (x < w / 2) { row[o] = 255; row[o + 1] = 0; row[o + 2] = 0; } else { row[o] = 0; row[o + 1] = 0; row[o + 2] = 255; } }
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export default {
  name: 'Media Lab background photo: upload a photo behind the 3D model, darken · fit · zoom · position · brightness, the preview and the exported PNG paint the same pixels, the model light is untouched, remove, reload, ko/ja, axe, phone',
  tags: ['media', 'studio', 'a11y', 'mobile', 'image', 'bgphoto'],
  async run({ b, base, expect, ready }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const artifacts = process.env.E2E_ARTIFACTS ?? '.e2e-artifacts';
    const stamp = Date.now();
    const cookie = randomBytes(24).toString('base64url');
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-bgp-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Mira Brick', 'e2e_bgp_${stamp.toString(36)}' from u returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from pr returning user_id)
      select user_id from s`);
    const dir = mkdtempSync(join(tmpdir(), 'lefa-bgphoto-')); const fixture = join(dir, 'two-color.png'); writeFileSync(fixture, twoColorPng(800, 400));
    const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
    await ctx.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: 'dark', url: base }]);
    const p = ready(await ctx.newPage());
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((x) => x.effect?.getComputedTiming().iterations !== Infinity).map((x) => x.finished.catch(() => undefined))));
    const skipTour = async (page) => { for (let i = 0; i < 3; i++) { const t = page.getByRole('button', { name: 'Skip tour' }); if (await t.count()) { await t.first().click().catch(() => undefined); await page.waitForTimeout(400); } } };
    const a11y = [];
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const small = async (page, label, scope) => {
      await settle(page);
      const list = (await page.evaluate(findSmallTargets)).filter((s) => !s.inline && scope.test(s.sel + s.name));
      expect(!list.length, `${label}: targets under 44px: ${list.slice(0, 6).map((s) => `${s.sel} ${s.name} ${s.w}×${s.h}`).join(', ')}`);
    };
    const noSideways = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `${label}: the page scrolls sideways`);
    const saved = async (page, id, pred, label) => {
      for (let i = 0; i < 80; i++) { const s = JSON.parse(sqlRun(`select coalesce(snapshot::text, 'null') from media_projects where id = '${id}'`)); if (s && pred(s)) return s; await page.waitForTimeout(500); }
      throw new Error(`${label}: the saved project does not have it`);
    };
    const bgOf = (s) => s.scenes[0].environment.backgroundImage;
    /** 그림(캔버스 · 이미지)의 정해진 자리(0..1)를 3×3 평균 [r,g,b,a]로: 네 모서리(모델 밖) · 가운데 · 모델 자리 */
    const AT = (el, pts) => {
      const w = el.naturalWidth || el.width; const h = el.naturalHeight || el.height; const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(el, 0, 0);
      return pts.map(([nx, ny]) => { const x = Math.max(1, Math.min(w - 2, Math.round(nx * w))); const y = Math.max(1, Math.min(h - 2, Math.round(ny * h))); const d = g.getImageData(x - 1, y - 1, 3, 3).data; const m = [0, 0, 0, 0]; for (let i = 0; i < 36; i += 4) for (let k = 0; k < 4; k++) m[k] += d[i + k] / 9; return m.map((v) => Math.round(v)); });
    };
    const CORNERS = [[0.04, 0.04], [0.96, 0.04], [0.04, 0.96], [0.96, 0.96]];
    const canvas = p.locator('.lf-mq-preview__canvas');
    const sample = (loc, pts) => loc.evaluate(new Function(`return (${AT.toString()})`)(), pts);
    const near = (a, c, tol) => a.every((v, i) => Math.abs(v - c[i]) <= tol);
    const untilPx = async (page, loc, pts, fn, label, ms = 30000) => { const t0 = Date.now(); let last; while (Date.now() - t0 < ms) { last = await sample(loc, pts).catch(() => null); if (last && fn(last)) return last; await page.waitForTimeout(300); } throw new Error(`${label}: pixels are ${JSON.stringify(last)}`); };
    const undo = (page) => page.locator('.lf-ed5-top').getByRole('button', { name: 'Undo' });
    const openDetails = async (page, root = page) => {
      for (let i = 0; i < 6; i++) {
        await openGroup(root.getByTestId('mi-details-toggle')); await page.waitForTimeout(900);
        if (await root.getByTestId('mi-details-toggle').getAttribute('aria-expanded') === 'true' && await root.getByTestId('mi-bgphoto').isVisible()) return;
      }
      throw new Error('Details does not stay open');
    };
    const shot = async (page, name) => { if (process.env.E2E_SHOTS === '1') { mkdirSync(artifacts, { recursive: true }); await page.screenshot({ path: `${artifacts}/${name}.png` }); } };
    const keep = async (loc, name) => { const to = process.env.E2E_FRAMES; if (!to) return; mkdirSync(to, { recursive: true }); const url = await loc.evaluate((el) => { const c = document.createElement('canvas'); c.width = el.naturalWidth || el.width; c.height = el.naturalHeight || el.height; c.getContext('2d').drawImage(el, 0, 0); return c.toDataURL('image/png'); }); writeFileSync(join(to, `${name}.png`), Buffer.from(url.split(',')[1], 'base64')); };

    // 1. 3D 이미지 프로젝트 → Details에 "Background photo" (처음은 올리기만)
    await p.goto(`${base}/studio/media/new?kind=image`, { waitUntil: 'networkidle' }); await skipTour(p);
    const sampleCard = p.locator('label.lf-mwiz__card', { hasText: 'Try a sample' });
    if (!await sampleCard.count()) throw new Error('213: this database has no sample model — seed it with LITOR_PACK_BIN');
    await sampleCard.click();
    await p.locator('.lf-mwiz__row').first().click();
    await p.getByRole('button', { name: 'Continue' }).click();
    const how = p.getByTestId('photo-how-continue'); if (await how.isVisible({ timeout: 5000 }).catch(() => false)) await how.click(); // Photo Mode가 켜져 있으면 "어떻게 만들까요?" — 지금 시점 그대로
    await p.getByRole('button', { name: 'Create project' }).waitFor({ timeout: 15000 }).catch(async () => { throw new Error(`213: the wizard did not reach Create project: ${(await p.locator('body').innerText()).replace(/\n/g, ' | ').slice(0, 700)}`); });
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 60000 });
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const editUrl = `${base}/studio/media/projects/${id}/edit`;
    await p.getByTestId('image-layers').waitFor(); await skipTour(p);
    await untilPx(p, canvas, CORNERS, (s) => s.every((x) => x[3] > 250), '3D preview');
    await openDetails(p);
    const sec = p.getByTestId('mi-bgphoto');
    expect(await sec.getByTestId('mi-bgphoto-add').isVisible() && await sec.getByTestId('mi-bgphoto-body').count() === 0, 'a project without a photo should show only "Add a photo"');
    const presetPx = await sample(canvas, CORNERS); // 프리셋 배경의 모서리
    const lighting0 = JSON.stringify(['studio-3-point', 1, 35]); const lightOf = (s) => { const l = s.scenes[0].environment.lighting; return JSON.stringify([l.preset, l.intensity, l.azimuthDeg]); }; // 새 프로젝트의 기본 조명 (199)
    await axe(p, 'dark · Details before a photo');
    await shot(p, 'bgphoto-none');

    // 2. 올리기 → 모서리가 어둡게(0.25)를 거친 빨강 · 파랑 (왼쪽 반 빨강, 오른쪽 반 파랑을 화면 가운데 경계로 cover)
    await sec.getByTestId('mi-bgphoto-file').setInputFiles(fixture);
    const first = await untilPx(p, canvas, CORNERS, (s) => s[0][0] > 150 && s[0][2] < 40 && s[1][2] > 150 && s[1][0] < 40, 'the photo behind the model');
    const DIM = 0.25; const red = [Math.round(255 * (1 - DIM)), 0, 0, 255]; const blue = [0, 0, Math.round(255 * (1 - DIM)), 255];
    expect(near(first[0], red, 8) && near(first[2], red, 8) && near(first[1], blue, 8) && near(first[3], blue, 8), `the preview corners are not dimmed red / blue: ${JSON.stringify(first)}`);
    const s1 = await saved(p, id, (s) => bgOf(s)?.assetId, 'photo saved');
    expect(lightOf(s1) === lighting0, 'adding a photo changed the model lighting');
    expect(s1.scenes.every((sc) => JSON.stringify(sc.environment.backgroundImage) === JSON.stringify(bgOf(s1))), 'the photo is not the same in every scene');
    expect(bgOf(s1).fit === 'cover' && bgOf(s1).scale === 1 && bgOf(s1).offset[0] === 0 && bgOf(s1).offset[1] === 0 && bgOf(s1).dim === DIM && bgOf(s1).blur === 0 && bgOf(s1).brightness === 1, `the saved defaults: ${JSON.stringify(bgOf(s1))}`);
    expect(await sec.getByTestId('mi-bgphoto-body').isVisible() && await sec.getByTestId('mi-bgphoto-dim').inputValue() === '0.25' && await sec.getByTestId('mi-bgphoto-scale').count() === 0, 'the photo controls: dim is shown, the rest is folded');
    await p.getByTestId('save-state').getByText('Saved').waitFor({ timeout: 20000 }); await settle(p);
    await keep(canvas, 'bgphoto-preview-default'); await shot(p, 'bgphoto-added');
    await axe(p, 'dark · Details with a photo');

    // 3. 내보낸 PNG = 미리보기 (같은 모서리 화소)
    const previewPx = await sample(canvas, CORNERS);
    await p.getByRole('link', { name: 'Export image' }).click();
    await p.getByTestId('export-panel').getByRole('dialog').waitFor({ timeout: 30000 }); await exportSettled(p);
    await p.getByRole('radio', { name: 'PNG' }).click();
    await startExport(p); await exportReady(p);
    const result = p.getByTestId('export-result');
    await result.evaluate((img) => img.decode());
    const exported = await sample(result, CORNERS); await keep(result, 'bgphoto-export-default');
    expect(exported.every((x, i) => near(x, previewPx[i], 8)), `the exported corners differ from the preview: export ${JSON.stringify(exported)} vs preview ${JSON.stringify(previewPx)}`);
    expect(near(exported[0], red, 8) && near(exported[3], blue, 8), `the exported corners are not the dimmed photo: ${JSON.stringify(exported)}`);
    await p.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(p); await p.getByTestId('image-layers').waitFor();
    await untilPx(p, canvas, CORNERS, (s) => near(s[0], red, 8), 'the photo after reload'); await openDetails(p);

    // 4. 어둡게 · 맞춤 · 더 보기(확대 · 위치 · 밝기 …) 
    const dimSl = sec.getByTestId('mi-bgphoto-dim');
    await dimSl.fill('0');
    const bright = await untilPx(p, canvas, CORNERS, (s) => near(s[0], [255, 0, 0, 255], 8), 'dim 0');
    expect(near(bright[1], [0, 0, 255, 255], 8), `dim 0: ${JSON.stringify(bright)}`);
    await saved(p, id, (s) => bgOf(s)?.dim === 0, 'dim saved');
    await sec.getByTestId('mi-bgphoto-more').click();
    const offx = sec.getByTestId('mi-bgphoto-offx'); const scale = sec.getByTestId('mi-bgphoto-scale'); const brightSl = sec.getByTestId('mi-bgphoto-brightness');
    expect(await scale.getAttribute('min') === '1' && await offx.getAttribute('min') === '-1' && await offx.getAttribute('max') === '1', 'the zoom / position ranges');
    // 위치: 오른쪽 끝(+1) → 사진 왼쪽 끝이 화면 왼쪽 끝 → 경계가 화면 밖 → 오른쪽 위 모서리도 빨강
    await offx.fill('1');
    await untilPx(p, canvas, CORNERS, (s) => near(s[1], [255, 0, 0, 255], 8) && near(s[3], [255, 0, 0, 255], 8), 'position +1 moves the red half over the whole frame');
    await saved(p, id, (s) => bgOf(s)?.offset?.[0] === 1, 'offset saved');
    await offx.fill('-1');
    await untilPx(p, canvas, CORNERS, (s) => near(s[0], [0, 0, 255, 255], 8), 'position −1 shows only the blue half');
    await offx.fill('0'); await untilPx(p, canvas, CORNERS, (s) => near(s[0], [255, 0, 0, 255], 8) && near(s[1], [0, 0, 255, 255], 8), 'position back to the middle');
    // 밝기 50%: 사진만 어두워지고 모델 · 저장된 조명은 그대로
    const box = (await p.getByTestId('quick-preview').getAttribute('data-model-box'))?.split(',').map(Number);
    const mid = box ? [[box[0] + box[2] / 2, box[1] + box[3] / 2]] : [[0.5, 0.5]];
    const modelBefore = await sample(canvas, mid);
    await brightSl.fill('0.5');
    const dark = await untilPx(p, canvas, CORNERS, (s) => near(s[0], [128, 0, 0, 255], 8), 'photo brightness 50%');
    expect(near(dark[1], [0, 0, 128, 255], 8), `brightness 50%: ${JSON.stringify(dark)}`);
    const modelAfter = await sample(canvas, mid);
    expect(near(modelAfter[0], modelBefore[0], 6), `changing the photo brightness changed the model pixels: ${JSON.stringify(modelBefore)} → ${JSON.stringify(modelAfter)}`);
    const s2 = await saved(p, id, (s) => bgOf(s)?.brightness === 0.5, 'brightness saved');
    expect(lightOf(s2) === lighting0, 'photo brightness changed the saved model lighting');
    await keep(canvas, 'bgphoto-preview-dark-brightness');
    await sec.getByTestId('mi-bgphoto-reset').click();
    await untilPx(p, canvas, CORNERS, (s) => near(s[0], [255, 0, 0, 255], 8), 'reset photo settings');
    await saved(p, id, (s) => bgOf(s)?.brightness === 1 && bgOf(s)?.dim === 0 && bgOf(s)?.fit === 'cover', 'reset saved'); // 맞춤 · 어둡게는 그대로 두고 나머지만
    // 맞춤: 전체 보이기 → 2:1 사진이 4:5 화면 가운데 띠로 (모서리는 프리셋)
    await p.getByRole('radio', { name: 'Show the whole photo' }).click();
    await untilPx(p, canvas, CORNERS, (s) => near(s[0], presetPx[0], 10) && near(s[3], presetPx[3], 10), 'contain leaves the preset at the corners');
    await saved(p, id, (s) => bgOf(s)?.fit === 'contain', 'contain saved');
    await p.getByRole('radio', { name: 'Fill the frame' }).click();
    await untilPx(p, canvas, CORNERS, (s) => near(s[0], [255, 0, 0, 255], 8), 'cover again');

    // 5. 지우기 → 프리셋 색으로 돌아가고 저장된 사진이 없다 · 되돌리기로 다시
    await sec.getByTestId('mi-bgphoto-remove').click();
    await untilPx(p, canvas, CORNERS, (s) => s.every((x, i) => near(x, presetPx[i], 8)), 'removing the photo returns to the preset');
    const s3 = await saved(p, id, (s) => !bgOf(s), 'photo removed'); expect(s3.scenes.every((sc) => !('backgroundImage' in sc.environment)), 'a removed photo is still in a scene');
    expect(await sec.getByTestId('mi-bgphoto-add').isVisible(), 'Add a photo is back');
    await undo(p).click();
    await untilPx(p, canvas, CORNERS, (s) => near(s[0], [255, 0, 0, 255], 8), 'undo the removal');
    await saved(p, id, (s) => !!bgOf(s), 'photo back'); await p.getByTestId('save-state').getByText('Saved').waitFor({ timeout: 20000 });

    // 6. 새로고침해도 그대로 · ko · ja
    await p.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(p); await p.getByTestId('image-layers').waitFor();
    await untilPx(p, canvas, CORNERS, (s) => near(s[0], [255, 0, 0, 255], 8) && near(s[1], [0, 0, 255, 255], 8), 'the photo after a reload'); await openDetails(p);
    for (const [lang, want] of [['ko', ['배경 사진', '사진 바꾸기', '사진 삭제', '화면 채우기', '사진 어둡게']], ['ja', ['背景写真', '写真を変更', '写真を削除', '画面いっぱいに', '写真を暗くする']]]) {
      const c = await b.newContext({ storageState: await ctx.storageState(), viewport: { width: 1440, height: 1000 } });
      await c.addCookies([{ name: 'lefa_lang', value: lang, url: base }]);
      const q = ready(await c.newPage());
      await q.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(q); await q.getByTestId('image-layers').waitFor(); await openDetails(q);
      const txt = await q.getByTestId('mi-bgphoto').innerText();
      for (const w of want) expect(txt.includes(w), `${lang}: the photo rows have no "${w}": ${txt.replace(/\n/g, ' | ')}`);
      expect(!/\b(Background photo|Change photo|Remove photo|Fill the frame|Darken photo)\b/.test(txt), `${lang}: English is left: ${txt.replace(/\n/g, ' | ')}`);
      await c.close();
    }

    // 7. 라이트 테마 axe (더 보기까지 펼친 채)
    const light = await b.newContext({ storageState: await ctx.storageState(), viewport: { width: 1440, height: 1000 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const lp = ready(await light.newPage());
    await lp.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(lp); await lp.getByTestId('image-layers').waitFor(); await openDetails(lp);
    await lp.getByTestId('mi-bgphoto-more').click(); await lp.getByTestId('mi-bgphoto-more-body').waitFor();
    await axe(lp, 'light · Details with photo settings'); await shot(lp, 'bgphoto-light-more'); await light.close();

    // 8. 휴대폰 390px: Format 시트 안 — 44px · 가로 스크롤 없음 · 슬라이더가 미리보기를 바꾼다
    const phone = await b.newContext({ storageState: await ctx.storageState(), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(m);
    const gotIt = m.getByRole('button', { name: 'Got it' }); if (await gotIt.count()) await gotIt.click();
    const nav = m.getByRole('navigation', { name: 'Editor sections' }); await nav.waitFor();
    const mcanvas = m.locator('.lf-mq-preview__canvas');
    await untilPx(m, mcanvas, CORNERS, (s) => near(s[0], [255, 0, 0, 255], 8), 'phone preview with the photo');
    await nav.getByRole('button', { name: 'Format' }).tap();
    const sheet = m.getByRole('dialog', { name: 'Format' }); await sheet.waitFor();
    const ps = sheet.getByTestId('mi-bgphoto'); await ps.waitFor(); await ps.scrollIntoViewIfNeeded(); await settle(m);
    await ps.getByTestId('mi-bgphoto-more').tap(); await ps.getByTestId('mi-bgphoto-more-body').waitFor();
    await noSideways(m, 'phone Format sheet');
    await small(m, 'phone Format sheet', /lf-mi-bgphoto|range|mi-bgphoto|segmented|radio/);
    await axe(m, 'dark · phone Format sheet (background photo)');
    await ps.getByTestId('mi-bgphoto-dim').fill('0.5');
    await untilPx(m, mcanvas, CORNERS, (s) => near(s[0], [128, 0, 0, 255], 8), 'phone: dim 50% on the preview');
    await noSideways(m, 'phone Format sheet after a change');
    await sheet.getByRole('button', { name: 'Done' }).tap(); await sheet.waitFor({ state: 'detached' });
    await phone.close();

    await ctx.close();
    expect(!a11y.length, `axe: ${a11y.join('; ')}`);
  },
};
