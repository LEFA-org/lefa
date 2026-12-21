// Media Lab 이미지 모드 보정 (D26 FT-MI-R0~R4b · RM1): 이미지 사이드바의 Look 자리가 Retouch(보정)가 된다.
// 이미지 프로젝트 → Retouch 열기(타일 8개가 사용자의 사진으로 그려짐 · Original 선택 · 세기 꺼짐) → Vignette: 미리보기 캔버스 가장자리가 실제로 어두워짐(픽셀) → 세기 슬라이더 →
// 되돌리기 → Original로 돌아가면 처음과 같은 픽셀 · 저장된 스냅샷에서 retouch 필드가 사라짐 → 다시 Vignette + 세기 → 저장 → 새로고침해도 그대로 →
// 내보낸 PNG에도 같은 보정(가장자리 밝기) → Details(배경 · 조명 · 로고 · 브랜드, 닫힌 요약에 배경 이름) → 3D 모델 소스(조명 · 보정) → ko · ja → axe 라이트 · 다크 → 휴대폰 390px: 탭 이름 · 타일 가로 스크롤 · 44px · 가로 스크롤 없음.
// 이 시나리오만의 새 계정(e2e-*@lefa.local — 끝나면 e2e:cleanup이 지운다)으로 돈다. 꺼진 모습(E2E_MEDIA_V2=0)은 169가 본다
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { AxeBuilder } from '@axe-core/playwright';
import { exportReady, exportSettled, startExport } from '../export-panel.mjs';
import { findSmallTargets, openGroup } from '../lib.mjs';

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
/** 한 색으로 채운 사진 (주황빛 — 비네팅이 가장자리를 어둡게 하고, 따뜻하게 · 흑백이 색을 바꾸는 것이 또렷하게 보인다) */
function photo(w = 400, h = 500, rgb = [200, 130, 70]) {
  const rows = [];
  for (let y = 0; y < h; y++) { const row = Buffer.alloc(1 + w * 3); for (let x = 0; x < w; x++) { row[1 + x * 3] = rgb[0]; row[2 + x * 3] = rgb[1]; row[3 + x * 3] = rgb[2]; } rows.push(row); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}

export default {
  name: 'Media Lab image mode Retouch: the Look slot becomes Retouch (8 preset tiles from your photo, one strength slider), Vignette darkens the preview edge, undo, Original removes the field, saved and reload, exported PNG, Details background and lighting, 3D source, ko/ja, axe, phone sheet',
  tags: ['media', 'studio', 'a11y', 'mobile', 'image'],
  async run({ b, base, expect, ready }) {
    if (process.env.E2E_MEDIA_V2 === '0') return; // 꺼진 모습은 169
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now();
    const cookie = randomBytes(24).toString('base64url');
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-imr-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Mira Brick', 'e2e_imr_${stamp.toString(36)}' from u returning user_id),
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
    const small = async (page, label, scope) => {
      await settle(page);
      const list = (await page.evaluate(findSmallTargets)).filter((s) => !s.inline && scope.test(s.sel + s.name));
      expect(!list.length, `${label}: targets under 44px: ${list.slice(0, 6).map((s) => `${s.sel} ${s.name} ${s.w}×${s.h}`).join(', ')}`);
    };
    const noSideways = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `${label}: the page scrolls sideways`);
    /** 캔버스 · 그림의 모서리와 가운데 색 (5×5 평균) — 미리보기 캔버스든 타일 그림이든 내보낸 PNG든 같은 잣대 */
    const sample = (loc) => loc.evaluate(async (el) => {
      if (el.decode) await el.decode();
      const w = el.naturalWidth || el.width; const h = el.naturalHeight || el.height;
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(el, 0, 0);
      const avg = (x, y) => { const d = g.getImageData(Math.max(0, Math.min(w - 5, x)), Math.max(0, Math.min(h - 5, y)), 5, 5).data; const o = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) { o[0] += d[i]; o[1] += d[i + 1]; o[2] += d[i + 2]; } return o.map((v) => Math.round(v / 25)); };
      // 흑백인지 (모든 화소에서 R=G=B ± 2)
      const all = g.getImageData(0, 0, w, h).data; let gray = true; for (let i = 0; i < all.length; i += 4 * 7) if (Math.abs(all[i] - all[i + 1]) > 2 || Math.abs(all[i + 1] - all[i + 2]) > 2) { gray = false; break; }
      return { corner: avg(1, 1), centre: avg(Math.floor(w / 2) - 2, Math.floor(h / 2) - 2), w, h, gray };
    });
    const lum = (v) => (v[0] + v[1] + v[2]) / 3;
    const canvas = p.locator('.lf-mq-preview__canvas');
    const tile = (page, id) => page.locator(`[data-testid=mi-retouch-tile][data-preset=${id}]`);
    const saved = async (page, id, pred, label) => {
      for (let i = 0; i < 80; i++) { const s = JSON.parse(sqlRun(`select coalesce(snapshot::text, 'null') from media_projects where id = '${id}'`)); if (s && pred(s)) return s; await page.waitForTimeout(500); }
      throw new Error(`${label}: the saved project does not have it`);
    };
    /** 미리보기 캔버스가 바뀔 때까지 (조건이 맞는 값을 돌려준다) */
    const until = async (page, fn, label, ms = 15000) => { const t0 = Date.now(); let last; while (Date.now() - t0 < ms) { last = await sample(canvas); if (fn(last)) return last; await page.waitForTimeout(250); } throw new Error(`${label}: the preview is ${JSON.stringify(last)}`); };
    const same = (a, c, tol = 1) => a.every((v, i) => Math.abs(v - c[i]) <= tol);
    /** 그림이 더 안 바뀔 때까지 (이어 두 번 같다): 100%로 그린 뒤 70%로 다시 그리는 사이처럼 조건을 만족하는 중간 그림을 집지 않으려고 */
    const stable = async (page, label, ms = 15000) => { const t0 = Date.now(); let prev = await sample(canvas); while (Date.now() - t0 < ms) { await page.waitForTimeout(400); const cur = await sample(canvas); if (cur.w === prev.w && same(cur.corner, prev.corner) && same(cur.centre, prev.centre)) return cur; prev = cur; } throw new Error(`${label}: the preview keeps changing`); };

    // 1. 이미지 프로젝트 (사진 한 장 · 한 색)
    const title = `Retouch ${stamp}`;
    await p.goto(`${base}/studio/media/new?kind=image`, { waitUntil: 'networkidle' }); await skipTour(p);
    await p.locator('label.lf-mwiz__card', { hasText: 'A photo' }).click();
    await p.getByTestId('mv2-photo-input').setInputFiles({ name: 'orange.png', mimeType: 'image/png', buffer: photo() });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 60000 });
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const editUrl = `${base}/studio/media/projects/${id}/edit`;
    await p.getByTestId('image-layers').waitFor(); await skipTour(p);

    // 2. Retouch 묶음: Look이 아니다 · Style 칩 없음 · 타일 8개가 사용자의 사진으로 그려진다 · Original이 골라져 있고 세기는 꺼져 있다 (R3)
    expect(await p.getByTestId('mi-look-toggle').innerText().then((x) => x.includes('Retouch') && !x.includes('Look')), 'the image sidebar group is not Retouch');
    expect(await p.getByTestId('mi-look-toggle').innerText().then((x) => x.includes('Original')), 'the closed summary does not say Original');
    await openGroup(p.getByTestId('mi-look-toggle'));
    const tiles = p.getByTestId('mi-retouch-tile');
    expect(await tiles.count() === 8, `${await tiles.count()} tiles, want 8`);
    expect((await tiles.allInnerTexts()).join('|') === 'Original|Vignette|Spotlight|Warm|Cool|Vivid|Matte|Mono', `tile names: ${(await tiles.allInnerTexts()).join('|')}`);
    await p.waitForFunction(() => document.querySelectorAll('[data-testid=mi-retouch-tile] img').length === 8, null, { timeout: 20000 });
    expect(await p.getByTestId('mi-look').innerText().then((x) => !x.includes('Style') && !x.includes('Cinematic')), 'the Style chips are still in the image Retouch group');
    expect(await tile(p, 'original').getAttribute('aria-pressed') === 'true' && await tiles.evaluateAll((els) => els.filter((e) => e.getAttribute('aria-pressed') === 'true').length) === 1, 'Original is not the one picked tile');
    const amount = p.getByTestId('mi-retouch-amount');
    expect(await amount.isDisabled() && (await p.getByTestId('mi-retouch-value').innerText()) === '–', 'the strength slider is on for Original');
    expect((await p.getByTestId('mi-retouch-note').innerText()).includes('Pick a preset to set its strength.'), 'R3: the Original hint is missing');
    expect(await p.getByRole('button', { name: /Reset to original|Back to original/ }).count() === 0, 'there is a reset-to-original button');
    // 타일은 사용자의 사진으로: Original 타일은 한 색(모서리 = 가운데), Vignette 타일은 모서리가 어둡고, Mono는 흑백, Warm은 R이 B보다 더 벌어짐
    const t = {}; for (const k of ['original', 'vignette', 'warm', 'mono']) t[k] = await sample(tile(p, k).locator('img'));
    expect(t.original.corner[0] > 150 && Math.abs(lum(t.original.corner) - lum(t.original.centre)) <= 3, `the Original tile is not the photo: ${JSON.stringify(t.original)}`);
    expect(lum(t.vignette.corner) < lum(t.vignette.centre) * 0.8, `the Vignette tile edge is not darker: ${JSON.stringify(t.vignette)}`);
    expect(t.mono.gray && !t.original.gray, 'the Mono tile is not grayscale');
    expect(t.warm.centre[0] - t.warm.centre[2] > t.original.centre[0] - t.original.centre[2] + 8, `the Warm tile is not warmer: ${JSON.stringify([t.warm.centre, t.original.centre])}`);
    await axe(p, 'dark · Retouch (R3 Original)');

    // 3. Vignette: 미리보기 캔버스의 가장자리가 실제로 어두워진다 (같은 화소를 전과 비교)
    const before = await sample(canvas);
    expect(Math.abs(lum(before.corner) - lum(before.centre)) <= 3, `the plain photo is not flat: ${JSON.stringify(before)}`);
    await tile(p, 'vignette').click();
    const dark = await until(p, (s) => lum(s.corner) < lum(before.corner) * 0.75, 'Vignette on the preview');
    expect(lum(dark.centre) > lum(before.centre) * 0.97, `Vignette darkened the centre: ${JSON.stringify([dark.centre, before.centre])}`);
    expect(await tile(p, 'vignette').getAttribute('aria-pressed') === 'true' && await tile(p, 'original').getAttribute('aria-pressed') === 'false', 'the picked tile is not marked');
    expect(!await amount.isDisabled() && (await p.getByTestId('mi-retouch-value').innerText()) === '100%', 'the strength slider is not on at 100%');
    expect((await p.getByTestId('mi-retouch-note').innerText()).includes('Applies the same to the preview and the file you download.'), 'R1: the same-file note is missing');
    expect((await p.getByTestId('mi-look-toggle').innerText()).includes('Vignette · 100%'), `the closed summary: ${await p.getByTestId('mi-look-toggle').innerText()}`);
    await axe(p, 'dark · Retouch (R1 Vignette)');

    // 4. 세기 슬라이더: 40%면 100%와 Original 사이 · 되돌리기는 한 단계
    await amount.fill('40');
    const mid = await until(p, (s) => lum(s.corner) > lum(dark.corner) + 8, 'strength 40');
    expect(lum(mid.corner) < lum(before.corner) - 4, `40% is not darker than the original: ${JSON.stringify(mid)}`);
    await amount.fill('70');
    await until(p, (s) => lum(s.corner) < lum(mid.corner) - 4, 'strength 70');
    await p.getByTestId('save-state').getByText('Saved').waitFor({ timeout: 20000 });
    let snap = await saved(p, id, (s) => s.retouch?.amount === 0.7, 'strength 70');
    expect(snap.retouch.preset === 'vignette' && snap.retouch.vignette === 0.5 && !('spot' in snap.retouch), `the stored retouch: ${JSON.stringify(snap.retouch)}`);
    const undo = p.locator('.lf-ed5-top').getByRole('button', { name: 'Undo' });
    await undo.click();
    await until(p, (s) => lum(s.corner) < lum(before.corner) * 0.75 && Math.abs(lum(s.corner) - lum(dark.corner)) <= 3, 'undo');
    expect(await p.getByTestId('mi-retouch-value').innerText() === '100%', `undo: the slider says ${await p.getByTestId('mi-retouch-value').innerText()}`);

    // 5. Original: 처음과 같은 픽셀 · 저장된 스냅샷에서 retouch 필드가 사라진다
    await tile(p, 'original').click();
    const back = await until(p, (s) => same(s.corner, before.corner) && same(s.centre, before.centre), 'Original');
    expect(JSON.stringify(back.corner) === JSON.stringify(before.corner), 'Original is not the same pixels as before');
    expect(await amount.isDisabled(), 'the strength slider stays on after Original');
    await p.getByTestId('save-state').getByText('Saved').waitFor({ timeout: 20000 });
    snap = await saved(p, id, (s) => !('retouch' in s), 'Original');
    expect(!('retouch' in snap), 'the stored snapshot still has retouch');

    // 6. 다시 Vignette 70% → 저장 → 새로고침해도 그대로
    await tile(p, 'vignette').click(); await amount.fill('70');
    const kept = await until(p, (s) => lum(s.corner) < lum(before.corner) * 0.75, 'Vignette again');
    await p.getByTestId('save-state').getByText('Saved').waitFor({ timeout: 20000 });
    await saved(p, id, (s) => s.retouch?.preset === 'vignette' && s.retouch.amount === 0.7, 'Vignette 70 saved');
    const keptStable = await stable(p, 'Vignette again (settled)');
    await p.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(p);
    await p.getByTestId('image-layers').waitFor();
    await until(p, (s) => s.w === kept.w && lum(s.corner) < lum(before.corner) * 0.75, 'after reload');
    const again = await stable(p, 'after reload (settled)');
    expect(Math.abs(lum(again.corner) - lum(keptStable.corner)) <= 3, `reload changed the look: ${JSON.stringify([again.corner, keptStable.corner])}`);
    expect((await p.getByTestId('mi-look-toggle').innerText()).includes('Vignette · 70%'), `the summary after reload: ${await p.getByTestId('mi-look-toggle').innerText()}`);
    await openGroup(p.getByTestId('mi-look-toggle')); await amount.waitFor();
    expect(await amount.inputValue() === '70' && await tile(p, 'vignette').getAttribute('aria-pressed') === 'true', 'the slider and tile are not restored after reload');

    // 7. 글자를 켜도 보정은 글자 위에 얹히지 않는다 (글자는 보정 뒤) · 내보낸 PNG에도 같은 보정
    await p.getByTestId('mi-words-toggle').click();
    await p.locator('label', { hasText: 'Work name' }).first().click();
    await p.locator('.lf-mq-preview__texts li').first().waitFor({ timeout: 15000 });
    await p.getByTestId('save-state').getByText('Saved').waitFor({ timeout: 20000 });
    await p.getByRole('link', { name: 'Export image' }).click();
    await p.getByTestId('export-panel').getByRole('dialog').waitFor({ timeout: 30000 }); await exportSettled(p);
    await p.getByRole('radio', { name: 'PNG' }).click();
    await startExport(p); await exportReady(p);
    const png = await sample(p.getByTestId('export-result'));
    expect(png.w === 1080 && png.h === 1350, `the exported size ${png.w} × ${png.h}`);
    const ratioPng = lum(png.corner) / lum(png.centre); const ratioPreview = lum(again.corner) / lum(again.centre);
    expect(lum(png.corner) < lum(png.centre) * 0.8 && Math.abs(ratioPng - ratioPreview) < 0.08, `the exported PNG does not have the same vignette: export ${ratioPng.toFixed(3)} vs preview ${ratioPreview.toFixed(3)} (${JSON.stringify(png)})`);
    await p.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(p); await p.getByTestId('image-layers').waitFor();

    // 8. Details: 배경 · 조명 / 로고 · 브랜드 소제목, 배경 스와치(사진 이미지에도), 닫힌 요약에 배경 이름 (R4)
    await openGroup(p.getByTestId('mi-details-toggle'));
    const details = p.getByTestId('mi-details');
    await details.getByTestId('mi-backgrounds').waitFor();
    const dtext = await details.innerText();
    expect(dtext.includes('Background · lighting') && dtext.includes('Logo · saved kit') && dtext.includes('A logo is optional. Add one and it sits over the image.'), `Details headings: ${dtext.replace(/\n/g, ' | ')}`);
    expect(await details.getByTestId('mi-backgrounds').getByRole('radio').count() === 7, 'Details does not have the seven background swatches');
    expect(await details.getByTestId('scene-lighting').count() === 0, 'a photo image shows the lighting select');
    expect((await details.getByTestId('mi-bg-scope').innerText()) === 'Studio dark', `background caption: ${await details.getByTestId('mi-bg-scope').innerText()}`);
    expect(await p.getByTestId('mi-details-toggle').innerText().then((x) => x.includes('Studio dark')), 'the closed Details summary has no background name');
    await details.getByTestId('mi-backgrounds').getByRole('radio', { name: 'Warm paper' }).click();
    await saved(p, id, (s) => s.scenes[0].environment.background === 'warm_paper', 'background');
    expect(await p.getByTestId('mi-details-toggle').innerText().then((x) => x.includes('Warm paper')), 'the Details summary does not follow the background');
    await axe(p, 'dark · Details (R4 photo)');

    // 9. ko · ja 문구
    for (const [lang, want] of [['ko', ['보정', '원본', '비네팅', '스포트라이트', '따뜻하게', '차갑게', '선명하게', '매트', '흑백', '세기', '미리보기와 내려받는 파일에 똑같이 적용돼요.']], ['ja', ['補正', '元の画像', 'ビネット', 'スポットライト', '暖かく', 'クール', 'あざやか', 'マット', 'モノクロ', '強さ']]]) {
      const c = await b.newContext({ storageState: await ctx.storageState(), viewport: { width: 1440, height: 1000 } });
      await c.addCookies([{ name: 'lefa_lang', value: lang, url: base }]);
      const q = ready(await c.newPage());
      await q.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(q);
      await openGroup(q.getByTestId('mi-look-toggle')); await q.getByTestId('mi-retouch-tile').first().waitFor();
      const txt = await q.getByTestId('mi-look').innerText();
      for (const w of want) expect(txt.includes(w), `${lang}: the Retouch group has no "${w}": ${txt.replace(/\n/g, ' | ')}`);
      expect(!txt.includes('Retouch') && !txt.includes('Strength'), `${lang}: English is left in the Retouch group`);
      await openGroup(q.getByTestId('mi-details-toggle')); await q.getByTestId('mi-backgrounds').waitFor();
      const d = await q.getByTestId('mi-details').innerText();
      for (const w of lang === 'ko' ? ['배경 · 조명', '로고 · 저장해 둔 키트'] : ['背景・照明', 'ロゴ・保存したキット']) expect(d.includes(w), `${lang}: Details has no "${w}"`);
      await c.close();
    }

    // 10. 라이트
    const light = await b.newContext({ storageState: await ctx.storageState(), viewport: { width: 1440, height: 1000 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const q = ready(await light.newPage());
    await q.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(q);
    await openGroup(q.getByTestId('mi-look-toggle')); await q.getByTestId('mi-retouch-tile').first().waitFor();
    await axe(q, 'light · Retouch');
    await openGroup(q.getByTestId('mi-details-toggle')); await q.getByTestId('mi-backgrounds').waitFor();
    await axe(q, 'light · Details');
    await light.close();

    // 11. 휴대폰 390px: 탭 이름 Retouch · 아래 시트(타일 가로 스크롤 · 세기 · 44px) (RM1)
    const phone = await b.newContext({ storageState: await ctx.storageState(), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(m);
    const gotIt = m.getByRole('button', { name: 'Got it' }); if (await gotIt.count()) await gotIt.click();
    const nav = m.getByRole('navigation', { name: 'Editor sections' }); await nav.waitFor();
    expect(await nav.getByRole('button', { name: 'Retouch' }).count() === 1 && await nav.getByRole('button', { name: 'Look' }).count() === 0, `the phone tab names: ${(await nav.getByRole('button').allInnerTexts()).join(', ')}`);
    await nav.getByRole('button', { name: 'Retouch' }).tap();
    const sheet = m.getByRole('dialog', { name: 'Retouch' }); await sheet.waitFor();
    await m.waitForFunction(() => document.querySelectorAll('[role=dialog] [data-testid=mi-retouch-tile] img').length === 8, null, { timeout: 20000 });
    await settle(m);
    const row = await sheet.getByTestId('mi-retouch-tiles').evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth, h: el.getBoundingClientRect().height }));
    expect(row.sw > row.cw + 20, `RM1: the tiles do not scroll sideways (${row.sw} vs ${row.cw})`);
    expect(row.h < 120, `RM1: the tiles are not one row (${row.h}px)`);
    await noSideways(m, 'phone Retouch sheet');
    await small(m, 'phone Retouch sheet', /lf-mi-retouch|range|ult-button/);
    await axe(m, 'dark · phone Retouch sheet (RM1)');
    const phoneBefore = await sample(m.locator('.lf-mq-preview__canvas'));
    await sheet.getByTestId('mi-retouch-tile').filter({ hasText: 'Mono' }).tap();
    await m.waitForFunction(() => document.querySelector('.lf-mq-preview__canvas') && (() => { const c = document.querySelector('.lf-mq-preview__canvas'); const d = c.getContext('2d').getImageData(c.width / 2 - 2, c.height / 2 - 2, 3, 3).data; return Math.abs(d[0] - d[2]) < 3; })(), null, { timeout: 15000 });
    expect(phoneBefore.centre[0] - phoneBefore.centre[2] > 20, 'the phone preview was not coloured before Mono');
    await noSideways(m, 'phone Retouch sheet after Mono');
    await sheet.getByRole('button', { name: 'Done' }).tap();
    await sheet.waitFor({ state: 'detached' });
    await phone.close();

    // 12. 3D 모델 소스 (R4 · R4b): 보정이 3D의 지금 프레임에도 적용되고, Details에 조명 한 줄이 생긴다
    const sampleCard = p.locator('label.lf-mwiz__card', { hasText: 'Try a sample' });
    await p.goto(`${base}/studio/media/new?kind=image`, { waitUntil: 'networkidle' }); await skipTour(p);
    if (!await sampleCard.count()) console.log('171: no sample model in this database — the 3D part was skipped');
    else {
      await sampleCard.click();
      await p.locator('.lf-mwiz__row').first().click();
      await p.getByRole('button', { name: 'Continue' }).click();
      { const how = p.getByTestId('photo-how-continue'); if (await how.isVisible({ timeout: 5000 }).catch(() => false)) await how.click(); } // Photo Mode가 켜져 있으면 "어떻게 만들까요?" 단계 — 지금 시점 그대로
      await p.getByRole('button', { name: 'Create project' }).click();
      await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 60000 });
      const id3 = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
      await p.getByTestId('image-layers').waitFor(); await skipTour(p);
      await openGroup(p.getByTestId('mi-details-toggle'));
      const d3 = p.getByTestId('mi-details'); await d3.getByTestId('mi-backgrounds').waitFor();
      expect(await d3.getByTestId('scene-lighting').count() === 1 && await d3.getByText('Which side is the front?').count() >= 1, 'a 3D image does not show the lighting select and the front picker');
      expect((await d3.innerText()).indexOf('Background · lighting') < (await d3.innerText()).indexOf('Logo · saved kit'), 'the Details headings are out of order');
      await d3.getByTestId('mi-backgrounds').getByRole('radio', { name: 'Studio light' }).click(); // 밝은 바탕이라 가장자리가 어두워지는 것이 또렷하다
      await d3.getByTestId('scene-lighting').selectOption('dramatic');
      await saved(p, id3, (s) => s.scenes[0].environment.lighting.preset === 'dramatic' && s.scenes[0].environment.background === 'studio_light', '3D lighting + background');
      await p.getByTestId('mi-details-toggle').click(); // 접고
      await openGroup(p.getByTestId('mi-look-toggle'));
      await p.waitForFunction(() => document.querySelectorAll('[data-testid=mi-retouch-tile] img').length === 8, null, { timeout: 60000 });
      const orig3 = await until(p, (s) => lum(s.centre) > 5 && s.w > 100, '3D preview', 60000);
      const t3 = { mono: await sample(tile(p, 'mono').locator('img')), original: await sample(tile(p, 'original').locator('img')) };
      expect(t3.mono.gray && !t3.original.gray, '3D: the Mono tile is not grayscale or the Original tile has no colour');
      await tile(p, 'vignette').click();
      await until(p, (s) => lum(s.corner) < lum(orig3.corner) * 0.8, '3D Vignette', 30000);
      await tile(p, 'original').click();
      const back3 = await until(p, (s) => same(s.corner, orig3.corner, 2), '3D Original', 30000);
      expect(!!back3, '3D: Original does not bring the first frame back');
      await axe(p, 'dark · Retouch (R4b 3D)');
      console.log('171: the 3D part ran');
    }

    await ctx.close();
    expect(!a11y.length, `axe: ${a11y.join('; ')}`);
  },
};
