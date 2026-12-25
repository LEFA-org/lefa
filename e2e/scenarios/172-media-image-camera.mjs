// Media Lab 이미지 모드 시점 (View): 3D 모델 소스의 Details에 "View" — 각도 칩 3개(Low · Level · Above)와 "Size in frame" 슬라이더.
// 3D 이미지 → Details에 View(앞면 아래 · 로고 위, 처음은 Above · 90%) → 각도 칩이 미리보기 픽셀과 저장된 elevationDeg를 바꿈 → 되돌리기 · 다시 실행 → 크기 슬라이더가 모델의 화면 점유(색 있는 화소의 상자)와 fill을 바꿈(키보드도) →
// 저장 · 새로고침해도 그대로 → ko · ja → axe 라이트 · 다크 → 휴대폰 390px(Format 시트 안): 44px · 가로 스크롤 없음 · 칩이 미리보기를 바꿈.
// 사진 이미지와 3D 영상에는 View가 없다 (영상 편집기는 그대로). 이 시나리오만의 새 계정(e2e-*@lefa.local — 끝나면 e2e:cleanup이 지운다)으로 돈다.
// 3D 샘플 모델이 필요하다 (e2e:isolated가 LITOR_PACK_BIN으로 시드한다). 꺼진 모습(E2E_MEDIA_V2=0)은 169가 본다
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { AxeBuilder } from '@axe-core/playwright';
import { findSmallTargets, openGroup } from '../lib.mjs';

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
/** 한 색으로 채운 사진 (사진 이미지에 View가 없음을 보는 데만 쓴다) */
function photo(w = 400, h = 500, rgb = [200, 130, 70]) {
  const rows = [];
  for (let y = 0; y < h; y++) { const row = Buffer.alloc(1 + w * 3); for (let x = 0; x < w; x++) { row[1 + x * 3] = rgb[0]; row[2 + x * 3] = rgb[1]; row[3 + x * 3] = rgb[2]; } rows.push(row); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}

export default {
  name: 'Media Lab image mode View: a 3D-source image shows the View group in Details (angle chips + Size in frame slider) that change the preview pixels and the saved camera, undo, reload, ko/ja, axe, phone sheet; none for a photo image or a 3D video',
  tags: ['media', 'studio', 'a11y', 'mobile', 'image'],
  async run({ b, base, expect, ready }) {
    if (process.env.E2E_MEDIA_V2 === '0') return; // 꺼진 모습은 169
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now();
    const cookie = randomBytes(24).toString('base64url');
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-imc-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Mira Brick', 'e2e_imc_${stamp.toString(36)}' from u returning user_id),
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
    const saved = async (page, id, pred, label) => {
      for (let i = 0; i < 80; i++) { const s = JSON.parse(sqlRun(`select coalesce(snapshot::text, 'null') from media_projects where id = '${id}'`)); if (s && pred(s)) return s; await page.waitForTimeout(500); }
      throw new Error(`${label}: the saved project does not have it`);
    };
    const opts = (s) => s.scenes[0].cameraTrack.options;
    /** 미리보기 캔버스: 색이 있는 화소(모델 — 배경은 무채색)의 상자 · 면적, 그리고 64px 폭으로 줄인 그림(그림끼리의 평균 차이) */
    const canvas = p.locator('.lf-mq-preview__canvas');
    const look = (loc) => loc.evaluate((el) => {
      const w = el.width; const h = el.height; const g = el.getContext('2d', { willReadFrequently: true }); const d = g.getImageData(0, 0, w, h).data;
      let x0 = w, y0 = h, x1 = -1, y1 = -1, n = 0;
      for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const i = (y * w + x) * 4; if (d[i + 3] > 0 && Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 60) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
      const t = document.createElement('canvas'); t.width = 64; t.height = Math.max(1, Math.round((64 * h) / w)); const tg = t.getContext('2d', { willReadFrequently: true }); tg.drawImage(el, 0, 0, t.width, t.height);
      return { w, h, n, box: n ? { x0, y0, x1, y1 } : null, small: Array.from(tg.getImageData(0, 0, t.width, t.height).data) };
    });
    const diff = (a, c) => { let s = 0; const n = Math.min(a.small.length, c.small.length); for (let i = 0; i < n; i++) s += Math.abs(a.small[i] - c.small[i]); return s / n; };
    /** 미리보기가 바뀔 때까지 (조건이 맞는 값을 돌려준다) */
    const until = async (page, loc, fn, label, ms = 30000) => { const t0 = Date.now(); let last; while (Date.now() - t0 < ms) { last = await look(loc).catch(() => null); if (last && fn(last)) return last; await page.waitForTimeout(300); } throw new Error(`${label}: the preview is ${JSON.stringify(last && { ...last, small: undefined })}`); };
    const SAME = 1.2; const MOVED = 2.5; // 평균 화소 차이 (0~255): 같은 그림은 1 안쪽, 시점이 바뀐 그림은 훨씬 크다
    const angleOf = (page) => page.getByTestId('mi-view-angles').getAttribute('data-angle');
    const chip = (page, a) => page.locator(`[data-testid=mi-view-angle][data-angle=${a}]`);
    const pressedAngles = (page) => page.locator('[data-testid=mi-view-angle][aria-pressed=true]').evaluateAll((els) => els.map((e) => e.getAttribute('data-angle')));
    const undo = (page) => page.locator('.lf-ed5-top').getByRole('button', { name: 'Undo' });
    const redo = (page) => page.locator('.lf-ed5-top').getByRole('button', { name: 'Redo' });

    // 1. 사진 이미지에는 View가 없다 (Details의 배경 · 로고만)
    await p.goto(`${base}/studio/media/new?kind=image`, { waitUntil: 'networkidle' }); await skipTour(p);
    const sampleCard = p.locator('label.lf-mwiz__card', { hasText: 'Try a sample' });
    if (!await sampleCard.count()) throw new Error('172: this database has no sample model — seed it with LITOR_PACK_BIN');
    await p.locator('label.lf-mwiz__card', { hasText: 'A photo' }).click();
    await p.getByTestId('mv2-photo-input').setInputFiles({ name: 'orange.png', mimeType: 'image/png', buffer: photo() });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByLabel('Project name').fill(`View photo ${stamp}`);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 60000 });
    await p.getByTestId('image-layers').waitFor(); await skipTour(p);
    await openGroup(p.getByTestId('mi-details-toggle')); await p.getByTestId('mi-details').getByTestId('mi-backgrounds').waitFor();
    expect(await p.getByTestId('mi-view').count() === 0 && await p.getByText('Size in frame').count() === 0, 'a photo image shows the View group');

    // 2. 3D 모델 이미지: Details에 View — 앞면 아래 · 로고 위, 처음은 Above · 90%
    await p.goto(`${base}/studio/media/new?kind=image`, { waitUntil: 'networkidle' }); await skipTour(p);
    await sampleCard.click();
    await p.locator('.lf-mwiz__row').first().click();
    await p.getByRole('button', { name: 'Continue' }).click();
    // 3D 작품을 고르면 "어떻게 만들까요?"가 먼저 나온다 (Photo Mode, #272). 기본인 "지금 화면 그대로"로 옛 길(Setup)을 간다
    await p.getByTestId('photo-how').waitFor({ timeout: 15000 });
    await p.getByTestId('photo-how-continue').click();
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 60000 });
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const editUrl = `${base}/studio/media/projects/${id}/edit`;
    await p.getByTestId('image-layers').waitFor(); await skipTour(p);
    await openGroup(p.getByTestId('mi-details-toggle'));
    const view = p.getByTestId('mi-view'); await view.waitFor();
    const text = await p.getByTestId('mi-details').innerText();
    expect(text.indexOf('Which side is the front?') < text.indexOf('View') && text.indexOf('View') < text.indexOf('Logo · saved kit'), `View is not between the front picker and the logo: ${text.replace(/\n/g, ' | ')}`);
    expect(await view.getByRole('heading', { name: 'View' }).count() === 1 && await view.getByText('Angle', { exact: true }).count() === 1, 'the View heading or the Angle label is missing');
    expect((await p.getByTestId('mi-view-angle').allInnerTexts()).join('|') === 'Low|Level|Above', `the angle chips: ${(await p.getByTestId('mi-view-angle').allInnerTexts()).join('|')}`);
    expect((await pressedAngles(p)).join() === 'above' && await angleOf(p) === 'above', `the picked angle at first: ${await pressedAngles(p)}`);
    const slider = p.getByRole('slider', { name: 'Size in frame' });
    expect(await slider.inputValue() === '90' && await slider.getAttribute('aria-valuetext') === '90%' && await p.getByTestId('mi-view-value').innerText() === '90%', 'the size slider does not start at 90%');
    expect(await slider.getAttribute('min') === '60' && await slider.getAttribute('max') === '95' && await slider.getAttribute('step') === '5', 'the size slider range is not 60 – 95 step 5');
    await axe(p, 'dark · Details View');

    // 3. 각도 칩: 미리보기 픽셀과 저장된 elevationDeg가 바뀐다 · 하나만 눌림
    const base0 = await until(p, canvas, (s) => s.n > 200 && s.w > 100, '3D preview');
    await chip(p, 'low').click();
    const low = await until(p, canvas, (s) => diff(s, base0) > MOVED, 'Low on the preview');
    expect((await pressedAngles(p)).join() === 'low' && await angleOf(p) === 'low', `after Low: ${await pressedAngles(p)}`);
    await saved(p, id, (s) => opts(s).elevationDeg === -10, 'Low saved');
    await chip(p, 'level').click();
    const level = await until(p, canvas, (s) => diff(s, base0) > MOVED && diff(s, low) > MOVED, 'Level on the preview');
    expect((await pressedAngles(p)).join() === 'level', `after Level: ${await pressedAngles(p)}`);
    const snapLevel = await saved(p, id, (s) => opts(s).elevationDeg === 4, 'Level saved');
    expect(opts(snapLevel).fill === 0.9 && opts(snapLevel).turnDeg === 0 && snapLevel.scenes[0].cameraTrack.preset === 'orbit', `Level changed more than the angle: ${JSON.stringify(opts(snapLevel))}`);

    // 4. 되돌리기 · 다시 실행: 칩 하나가 한 단계
    await undo(p).click();
    await until(p, canvas, (s) => diff(s, low) < SAME, 'undo to Low');
    expect(await angleOf(p) === 'low', 'undo: the chip does not follow');
    await undo(p).click();
    await until(p, canvas, (s) => diff(s, base0) < SAME, 'undo to Above');
    expect(await angleOf(p) === 'above', 'undo: the chip is not back on Above');
    const snapBack = await saved(p, id, (s) => opts(s).elevationDeg === 15, 'undo saved');
    expect(opts(snapBack).fill === 0.9 && opts(snapBack).turnDeg === 0, `the starting camera: ${JSON.stringify(opts(snapBack))}`);
    await redo(p).click();
    await until(p, canvas, (s) => diff(s, low) < SAME, 'redo to Low');
    expect(await angleOf(p) === 'low', 'redo: the chip does not follow');
    await chip(p, 'above').click();
    await until(p, canvas, (s) => diff(s, base0) < SAME, 'Above again');

    // 5. 크기 슬라이더: 모델의 화면 점유(색 있는 화소의 면적)가 바뀐다 · 저장된 fill · 되돌리기
    await slider.fill('60');
    const small60 = await until(p, canvas, (s) => s.n < base0.n * 0.7, 'size 60% on the preview');
    expect(await p.getByTestId('mi-view-value').innerText() === '60%' && await slider.getAttribute('aria-valuetext') === '60%', 'the size value does not say 60%');
    expect(diff(small60, base0) > MOVED, 'size 60% did not change the picture');
    await saved(p, id, (s) => opts(s).fill === 0.6 && opts(s).elevationDeg === 15, 'fill 60 saved');
    await undo(p).click();
    await until(p, canvas, (s) => diff(s, base0) < SAME, 'undo the size');
    expect(await slider.inputValue() === '90' && await p.getByTestId('mi-view-value').innerText() === '90%', `undo: the slider says ${await p.getByTestId('mi-view-value').innerText()}`);
    await slider.fill('95');
    const big95 = await until(p, canvas, (s) => s.n > base0.n * 1.03, 'size 95% on the preview');
    expect(big95.n > small60.n * 1.6, `95% (${big95.n}) is not much bigger than 60% (${small60.n})`);
    // 키보드: 화살표 한 번 = 한 단계 (5%)
    await slider.focus(); await p.keyboard.press('ArrowLeft');
    await saved(p, id, (s) => opts(s).fill === 0.9, 'keyboard step saved');
    expect(await slider.getAttribute('aria-valuetext') === '90%', `the keyboard step: ${await slider.getAttribute('aria-valuetext')}`);

    // 6. 저장 → 새로고침해도 그대로 (Level + 75%)
    await chip(p, 'level').click(); await slider.fill('75');
    const kept = await until(p, canvas, (s) => diff(s, level) > MOVED && s.n < level.n * 0.9, 'Level + 75%');
    await p.getByTestId('save-state').getByText('Saved').waitFor({ timeout: 20000 });
    const snapKept = await saved(p, id, (s) => opts(s).elevationDeg === 4 && opts(s).fill === 0.75, 'Level + 75 saved');
    expect(opts(snapKept).turnDeg === 0, 'the camera started turning');
    await p.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(p); await p.getByTestId('image-layers').waitFor();
    await openGroup(p.getByTestId('mi-details-toggle')); await view.waitFor();
    const again = await until(p, canvas, (s) => s.n > 200 && diff(s, kept) < SAME * 2, 'after reload');
    expect(!!again && await angleOf(p) === 'level' && await slider.inputValue() === '75', `after reload: ${await angleOf(p)} ${await slider.inputValue()}`);

    // 7. ko · ja
    for (const [lang, want] of [['ko', ['시점', '각도', '아래에서', '수평', '위에서', '화면 속 크기']], ['ja', ['視点', '角度', '下から', '水平', '上から', 'フレーム内のサイズ']]]) {
      const c = await b.newContext({ storageState: await ctx.storageState(), viewport: { width: 1440, height: 1000 } });
      await c.addCookies([{ name: 'lefa_lang', value: lang, url: base }]);
      const q = ready(await c.newPage());
      await q.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(q);
      await openGroup(q.getByTestId('mi-details-toggle')); await q.getByTestId('mi-view').waitFor();
      const txt = await q.getByTestId('mi-view').innerText();
      for (const w of want) expect(txt.includes(w), `${lang}: View has no "${w}": ${txt.replace(/\n/g, ' | ')}`);
      expect(!/\b(View|Angle|Low|Level|Above|Size in frame)\b/.test(txt), `${lang}: English is left in View: ${txt.replace(/\n/g, ' | ')}`);
      await c.close();
    }

    // 8. 라이트
    const light = await b.newContext({ storageState: await ctx.storageState(), viewport: { width: 1440, height: 1000 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const q = ready(await light.newPage());
    await q.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(q);
    await openGroup(q.getByTestId('mi-details-toggle')); await q.getByTestId('mi-view').waitFor();
    await axe(q, 'light · Details View');
    await light.close();

    // 9. 휴대폰 390px: Format 시트 안 (Details가 거기 있다) — 같은 View · 44px · 가로 스크롤 없음 · 칩이 미리보기를 바꾼다
    const phone = await b.newContext({ storageState: await ctx.storageState(), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(m);
    const gotIt = m.getByRole('button', { name: 'Got it' }); if (await gotIt.count()) await gotIt.click();
    const nav = m.getByRole('navigation', { name: 'Editor sections' }); await nav.waitFor();
    const mcanvas = m.locator('.lf-mq-preview__canvas');
    const phoneBefore = await until(m, mcanvas, (s) => s.n > 100 && s.w > 100, 'phone 3D preview');
    await nav.getByRole('button', { name: 'Format' }).tap();
    const sheet = m.getByRole('dialog', { name: 'Format' }); await sheet.waitFor();
    const pv = sheet.getByTestId('mi-view'); await pv.waitFor(); await pv.scrollIntoViewIfNeeded(); await settle(m);
    expect(await pv.getByTestId('mi-view-angle').count() === 3 && await pv.getByRole('slider', { name: 'Size in frame' }).count() === 1, 'the phone sheet does not have the angle chips and the slider');
    expect(await sheet.getByTestId('mi-view-angles').getAttribute('data-angle') === 'level', 'the phone sheet does not show the saved angle');
    await noSideways(m, 'phone Format sheet');
    await small(m, 'phone Format sheet', /lf-mi-view|range|ult-chip/);
    await axe(m, 'dark · phone Format sheet (View)');
    await sheet.locator('[data-testid=mi-view-angle][data-angle=above]').tap();
    await until(m, mcanvas, (s) => diff(s, phoneBefore) > MOVED, 'phone: Above on the preview');
    expect(await sheet.getByTestId('mi-view-angles').getAttribute('data-angle') === 'above', 'the phone chip did not move');
    await noSideways(m, 'phone Format sheet after a chip');
    await sheet.getByRole('button', { name: 'Done' }).tap();
    await sheet.waitFor({ state: 'detached' });
    await phone.close();

    // 10. 3D 영상에는 View가 없다 (영상 편집기는 그대로 — 앞면 고르기만)
    await p.goto(`${base}/studio/media/new`, { waitUntil: 'networkidle' }); await skipTour(p);
    await sampleCard.click();
    await p.locator('.lf-mwiz__row').first().click();
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.locator('.lf-mkind__card[data-kind=video]').click();
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByLabel('Project name').fill(`View reel ${stamp}`);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit/, { timeout: 60000 }); await skipTour(p);
    await p.getByTestId('scene-strip').waitFor();
    expect(await p.getByRole('radiogroup', { name: 'Editor mode' }).count() === 1, 'the video editor lost its mode switch');
    await p.getByTestId('mi-front').getByTestId('front-picker').waitFor(); // 3D 영상의 정면은 Make it yours 맨 위 줄 (Details 안이 아니다)
    expect(await p.getByTestId('mi-view').count() === 0 && await p.getByText('Size in frame').count() === 0, 'the 3D video editor shows the image View group');

    await ctx.close();
    expect(!a11y.length, `axe: ${a11y.join('; ')}`);
  },
};
