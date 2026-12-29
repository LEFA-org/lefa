// Media Lab 사진 편집 (PRD v3.1 R03 · 승인 시안 09 · 10 · M07): 미리보기 아래 "Edit photo" → 자르기 · 확대 · 밝기 · 원본 비교 · 처음으로.
// 이미지 프로젝트(세 색 띠가 있는 넓은 사진) → 양옆 잘림 안내 → 화살표 단추 · 키보드로 틀 옮기기(미리보기 화소) → 확대하면 흐려짐 안내 · "Zoom less" → 밝기(화소) →
// 원본 비교(저장 값은 그대로) → 비율 칩 · Original → 처음으로(설정 없음 = 처음과 같은 화소) · 되돌리기 한 번 → 새로고침 → 내보내기 점검의 흐려짐 · Fix → 내보낸 PNG = 미리보기 →
// ko · ja → axe 라이트 · 다크 → 휴대폰 390px · 44px. 이 시나리오만의 새 계정(e2e-*@lefa.local)으로 돈다
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { AxeBuilder } from '@axe-core/playwright';
import { exportReady, exportSettled, startExport } from '../export-panel.mjs';
import { findSmallTargets } from '../lib.mjs';

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
/** 가로 1920 × 1080: 왼쪽 빨강 · 가운데 초록 · 오른쪽 파랑 — 틀이 어디 있는지 화소로 안다 */
function photo(w = 1920, h = 1080) {
  const bands = [[220, 40, 40], [40, 180, 60], [40, 60, 220]];
  const row = Buffer.alloc(1 + w * 3);
  for (let x = 0; x < w; x++) row.set(bands[Math.floor((x * 3) / w)], 1 + x * 3);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: h }, () => row)))), chunk('IEND', Buffer.alloc(0))]);
}

export default {
  name: 'Media Lab photo editing: crop with buttons and keyboard, zoom and the blurry warning with Zoom less, brightness, compare with original, aspect chips, one-action reset and undo, reload, export check fix, exported PNG matches preview, ko/ja, axe, 390px',
  tags: ['media', 'studio', 'a11y', 'mobile', 'image'],
  async run({ b, base, expect, ready }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now();
    const cookie = randomBytes(24).toString('base64url');
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-pe-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Mira Brick', 'e2e_pe_${stamp.toString(36)}' from u returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from pr returning user_id)
      select user_id from s`);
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
    const small = async (page, label) => {
      await settle(page);
      const list = (await page.evaluate(findSmallTargets)).filter((s) => !s.inline && /lf-pe|ult-|range/.test(s.sel));
      expect(!list.length, `${label}: targets under 44px: ${list.slice(0, 6).map((s) => `${s.sel} ${s.name} ${s.w}×${s.h}`).join(', ')}`);
    };
    const noSideways = async (page, label) => expect(await page.evaluate(() => [document.documentElement, ...document.querySelectorAll('dialog[open], .lf-pe-body')].every((el) => el.scrollWidth - el.clientWidth <= 1)), `${label}: scrolls sideways`);
    /** 캔버스 · 그림의 (fx, fy) 화소와 크기 */
    const sample = (loc) => loc.evaluate(async (el) => {
      if (el.decode) await el.decode();
      const w = el.naturalWidth || el.width; const h = el.naturalHeight || el.height;
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(el, 0, 0);
      const at = (fx, fy) => [...g.getImageData(Math.floor(fx * (w - 1)), Math.floor(fy * (h - 1)), 1, 1).data.slice(0, 3)];
      return { w, h, left: at(0.03, 0.5), near: at(0.3, 0.5), mid: at(0.5, 0.5), right: at(0.97, 0.5) };
    });
    const near = (a, c, tol = 8) => a.every((v, i) => Math.abs(v - c[i]) <= tol);
    const RED = [220, 40, 40], GREEN = [40, 180, 60], BLUE = [40, 60, 220];
    const canvas = p.locator('.lf-mq-preview__canvas');
    const until = async (loc, fn, label, ms = 15000) => { const t0 = Date.now(); let last; while (Date.now() - t0 < ms) { last = await sample(loc); if (fn(last)) return last; await p.waitForTimeout(250); } throw new Error(`${label}: ${JSON.stringify(last)}`); };

    // 1. 이미지 프로젝트
    await p.goto(`${base}/studio/media/new?kind=image`, { waitUntil: 'networkidle' }); await skipTour(p);
    await p.locator('label.lf-mwiz__card', { hasText: 'A photo' }).click();
    await p.getByTestId('mv2-photo-input').setInputFiles({ name: 'bands.png', mimeType: 'image/png', buffer: photo() });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByLabel('Project name').fill(`Photo edit ${stamp}`);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 60000 });
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const editUrl = `${base}/studio/media/projects/${id}/edit`;
    await p.getByTestId('image-layers').waitFor(); await skipTour(p);
    const stored = () => JSON.parse(sqlRun(`select coalesce(snapshot::text, 'null') from media_projects where id = '${id}'`));
    const editOf = (s) => Object.values(s.photoEdits ?? {})[0];
    const saved = async (pred, label) => {
      let s;
      for (let i = 0; i < 80; i++) { s = stored(); if (s && pred(s)) return s; await p.waitForTimeout(500); }
      throw new Error(`${label}: the saved project does not have it: ${JSON.stringify({ aspect: s?.aspect, photoEdits: s?.photoEdits })}`);
    };
    const original = await until(canvas, (v) => near(v.left, RED) && near(v.mid, GREEN) && near(v.right, BLUE), 'the first preview');
    expect(!stored()?.photoEdits, 'a new project already has photo settings');

    // 2. 편집 열기: 4:5는 양옆이 잘린다
    const pe = p.getByTestId('photo-edit');
    await p.getByTestId('photo-edit-open').click(); await pe.waitFor();
    await pe.getByTestId('photo-crop-box').waitFor();
    expect((await pe.getByTestId('photo-alert-sides').innerText()).includes('The sides of the photo are cut off'), 'no sides alert at 4:5');
    expect(await pe.getByTestId('photo-alert-blurry').count() === 0, 'a large photo warns about blur at 1×');
    await axe(p, 'dark · photo editor');
    await small(p, 'desktop photo editor');

    // 3. 화살표 단추 · 키보드로 틀 옮기기
    for (let i = 0; i < 6; i++) await pe.getByTestId('photo-move-left').click();
    await saved((s) => Math.abs((editOf(s)?.crop?.x ?? 9) - 0.155) < 0.002, 'six moves left');
    await until(canvas, (v) => near(v.near, RED) && near(v.right, GREEN), 'preview after moving left');
    await pe.getByTestId('photo-crop-box').focus(); await p.keyboard.press('ArrowRight');
    await saved((s) => Math.abs((editOf(s)?.crop?.x ?? 9) - 0.175) < 0.002, 'keyboard move right');
    expect(await pe.isVisible(), 'the keyboard closed the editor');

    // 4. 확대 → 흐려짐 안내 → 크기 줄이기
    await pe.getByTestId('photo-zoom').fill('20');
    await pe.getByTestId('photo-alert-blurry').waitFor();
    await saved((s) => Math.abs((editOf(s)?.crop?.h ?? 9) - 0.5) < 0.002, 'zoom 2');
    await pe.getByTestId('photo-alert-shrink').click();
    await pe.getByTestId('photo-alert-blurry').waitFor({ state: 'detached' });
    await saved((s) => Math.abs((editOf(s)?.crop?.w ?? 9) - 0.375) < 0.003, 'zoom less');

    // 5. 밝기 (+50 = 0.2 → 각 색 +51)
    const flat = await sample(canvas);
    await pe.getByTestId('photo-brightness').fill('50');
    const bright = await until(canvas, (v) => v.mid[1] > flat.mid[1] + 40 && v.mid[0] > flat.mid[0] + 40, 'brightness on the preview');
    const withBright = await saved((s) => Math.abs((editOf(s)?.brightness ?? 0) - 0.2) < 0.001, 'brightness');

    // 6. 원본 비교: 오른쪽은 미리보기와 같은 그림, 저장 값은 그대로
    await pe.getByTestId('photo-compare').click();
    const view = pe.getByTestId('photo-compare-view'); await view.waitFor();
    await until(view.locator('canvas'), (v) => near(v.mid, bright.mid, 6), 'the edited pane is not the preview');
    expect((await view.innerText()).includes('Edited · brightness +50'), `compare caption: ${await view.innerText()}`);
    expect(JSON.stringify(stored().photoEdits) === JSON.stringify(withBright.photoEdits), 'comparing changed the saved settings');
    await axe(p, 'dark · compare');
    await small(p, 'desktop compare');
    await pe.getByTestId('photo-compare-end').click(); await view.waitFor({ state: 'detached' });

    // 7. 비율 칩 · Original · 처음으로(한 번에) · 되돌리기 한 번
    const chip = (name) => pe.getByRole('radiogroup', { name: 'Crop shape' }).getByRole('radio', { name, exact: true });
    await chip('1:1').click();
    await saved((s) => s.aspect === '1:1' && Math.abs(editOf(s).crop.w * 1920 - editOf(s).crop.h * 1080) < 2, '1:1 keeps a square crop');
    await until(canvas, (v) => v.w === v.h, 'square preview');
    await chip('Original').click();
    await saved((s) => !editOf(s)?.crop && s.scenes[0].mediaClip?.fit === 'fit' && editOf(s)?.brightness, 'Original shape keeps brightness');
    await pe.getByTestId('photo-reset').click();
    await saved((s) => !('photoEdits' in s) && s.scenes[0].mediaClip?.fit === 'fill', 'reset');
    await pe.getByRole('button', { name: 'Undo' }).click();
    await saved((s) => !!editOf(s)?.brightness && s.scenes[0].mediaClip?.fit === 'fit', 'one undo brings everything back');
    await pe.getByTestId('photo-reset').click();
    await chip('4:5').click();
    await saved((s) => !('photoEdits' in s) && s.aspect === '4:5', 'back to 4:5 without settings');
    await until(canvas, (v) => v.w === original.w && v.h === original.h && near(v.left, original.left, 1) && near(v.mid, original.mid, 1) && near(v.right, original.right, 1), 'no settings is not the same as before');

    // 8. 완료 → 새로고침해도 그대로
    await pe.getByTestId('photo-brightness').fill('50');
    await pe.getByTestId('photo-zoom').fill('20');
    await saved((s) => Math.abs((editOf(s)?.crop?.h ?? 9) - 0.5) < 0.002 && editOf(s)?.brightness, 'brightness and zoom');
    await pe.getByTestId('photo-edit-done').click(); await pe.waitFor({ state: 'detached' });
    expect((await p.getByTestId('photo-warning').innerText()).includes('blurry'), 'no blurry note under the preview');
    await p.getByTestId('save-state').getByText('Saved').waitFor({ timeout: 20000 });
    const kept = await sample(canvas);
    await p.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(p); await p.getByTestId('image-layers').waitFor();
    await until(canvas, (v) => v.w === kept.w && near(v.mid, kept.mid, 3) && near(v.left, kept.left, 3), 'reload changed the look');

    // 9. 내보내기 점검: 흐려짐 → Fix → 내보낸 PNG = 미리보기
    await p.getByRole('link', { name: 'Export image' }).click();
    await p.getByTestId('export-panel').getByRole('dialog').waitFor({ timeout: 30000 }); await exportSettled(p);
    const item = p.locator('[data-testid=quality-item][data-rule=photo_blurry]');
    await item.waitFor({ timeout: 30000 });
    expect((await item.innerText()).includes('Scene 1: this photo will look blurry'), `export check: ${await item.innerText()}`);
    await item.getByRole('button', { name: /^Fix/ }).click();
    await item.waitFor({ state: 'detached', timeout: 30000 });
    await saved((s) => Math.abs((editOf(s)?.crop?.w ?? 9) - 0.375) < 0.003, 'export check fix');
    await exportSettled(p);
    await p.getByRole('radio', { name: 'PNG' }).click();
    await startExport(p); await exportReady(p);
    const png = await sample(p.getByTestId('export-result'));
    expect(png.w === 1080 && png.h === 1350, `exported size ${png.w}×${png.h}`);
    await p.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(p); await p.getByTestId('image-layers').waitFor();
    await until(canvas, (v) => near(v.mid, png.mid, 4) && near(v.left, png.left, 4) && near(v.right, png.right, 4), `preview is not the exported PNG ${JSON.stringify(png)}`);

    // 10. ko · ja · 라이트
    for (const [lang, theme, want] of [['ko', 'light', ['자르기', '원본', '틀 옮기기', '확대', '밝기', '원본과 비교', '처음으로 되돌리기', '완료']], ['ja', 'dark', ['切り抜き', '枠を動かす', '明るさ', 'オリジナルと比較', '最初の状態に戻す']]]) {
      const c = await b.newContext({ storageState: await ctx.storageState(), viewport: { width: 1440, height: 1000 } });
      await c.addCookies([{ name: 'lefa_lang', value: lang, url: base }, { name: 'lefa_theme', value: theme, url: base }]);
      const q = ready(await c.newPage());
      await q.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(q);
      await q.getByTestId('photo-edit-open').click(); await q.getByTestId('photo-crop-box').waitFor();
      const text = await q.getByTestId('photo-edit').innerText();
      for (const w of want) expect(text.includes(w), `${lang}: the photo editor has no "${w}": ${text.replace(/\n/g, ' | ')}`);
      expect(!/Brightness|Compare|Reset the photo|Move the frame/.test(text), `${lang}: English is left: ${text.replace(/\n/g, ' | ')}`);
      await axe(q, `${theme} · ${lang} photo editor`);
      await c.close();
    }

    // 11. 휴대폰 390px
    const phone = await b.newContext({ storageState: await ctx.storageState(), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(m);
    const gotIt = m.getByRole('button', { name: 'Got it' }); if (await gotIt.count()) await gotIt.click();
    await m.getByTestId('photo-edit-open').tap(); await m.getByTestId('photo-crop-box').waitFor();
    await noSideways(m, 'phone photo editor');
    await small(m, 'phone photo editor');
    await axe(m, 'dark · phone photo editor');
    await m.getByTestId('photo-compare').tap(); await m.getByTestId('photo-compare-view').waitFor();
    await noSideways(m, 'phone compare');
    await small(m, 'phone compare');
    await m.getByTestId('photo-edit-done').tap(); await m.getByTestId('photo-edit').waitFor({ state: 'detached' });
    await noSideways(m, 'phone editor');
    await phone.close();

    await ctx.close();
    expect(!a11y.length, `axe: ${a11y.join('; ')}`);
  },
};
