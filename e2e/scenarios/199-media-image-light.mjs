// Media Lab 이미지 모드 조명 (F-L1~F-Lm2): 3D 모델 소스의 Details "배경 · 조명"에 프리셋 · 밝기(0%~300%) · 빛 방향(-180°~180°) · 조명 되돌리기.
// 3D 이미지 → 처음은 Studio 3-point · 100% · 35°(되돌리기는 꺼짐) → 밝기 · 방향 · 프리셋이 미리보기 픽셀과 저장된 environment.lighting을 바꿈(되돌리기 한 단계씩) →
// 내보낸 PNG의 모델이 미리보기(바꾼 조명)와 같은 밝기이고 기본 조명 그림과는 다름 → 되돌리기 단추가 기본값으로 → 새로고침해도 그대로 → ko · ja → axe 다크 → 휴대폰 390px(Format 시트): 44px · 가로 스크롤 없음 · 슬라이더가 미리보기를 바꿈.
// 사진 이미지에는 조명이 없다(171). 이 시나리오만의 새 계정(e2e-*@lefa.local — 끝나면 e2e:cleanup이 지운다)으로 돈다. 3D 샘플 모델이 필요하다 (e2e:isolated가 LITOR_PACK_BIN으로 시드한다)
// E2E_SHOTS=1이면 기본 · 수정 스크린샷을 .e2e-artifacts에 남긴다
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { AxeBuilder } from '@axe-core/playwright';
import { exportReady, exportSettled, startExport } from '../export-panel.mjs';
import { findSmallTargets, openGroup } from '../lib.mjs';

export default {
  name: 'Media Lab image mode lighting: a 3D-source image has lighting preset + brightness + direction + reset in Details that change the preview pixels, the saved lighting and the exported PNG alike; undo, reload, ko/ja, axe, phone sheet',
  tags: ['media', 'studio', 'a11y', 'mobile', 'image'],
  async run({ b, base, expect, ready }) {
    if (process.env.E2E_MEDIA_V2 === '0') return; // 꺼진 모습은 169
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const artifacts = process.env.E2E_ARTIFACTS ?? '.e2e-artifacts';
    const stamp = Date.now();
    const cookie = randomBytes(24).toString('base64url');
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-iml-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Mira Brick', 'e2e_iml_${stamp.toString(36)}' from u returning user_id),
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
    const lit = (s) => s.scenes[0].environment.lighting;
    /** 그림(캔버스 또는 이미지)의 모델: 색이 있는 화소(배경은 무채색)의 수 · 평균 밝기, 그리고 64px 폭으로 줄인 그림. 크기가 달라도 비교되게 평균으로 */
    const LOOK = (el) => {
      const w = el.naturalWidth || el.width; const h = el.naturalHeight || el.height; const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(el, 0, 0); const d = g.getImageData(0, 0, w, h).data;
      let n = 0, sum = 0; const step = Math.max(1, Math.round(w / 540)) * 2;
      for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) { const i = (y * w + x) * 4; if (d[i + 3] > 0 && Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 60) { n++; sum += (d[i] + d[i + 1] + d[i + 2]) / 3; } }
      const t = document.createElement('canvas'); t.width = 64; t.height = Math.max(1, Math.round((64 * h) / w)); const tg = t.getContext('2d', { willReadFrequently: true }); tg.drawImage(el, 0, 0, t.width, t.height);
      return { w, h, n, mean: n ? sum / n : 0, small: Array.from(tg.getImageData(0, 0, t.width, t.height).data) };
    };
    const canvas = p.locator('.lf-mq-preview__canvas');
    const look = (loc) => loc.evaluate(LOOK);
    const diff = (a, c) => { let s = 0; const n = Math.min(a.small.length, c.small.length); for (let i = 0; i < n; i++) s += Math.abs(a.small[i] - c.small[i]); return s / n; };
    const until = async (page, loc, fn, label, ms = 30000) => { const t0 = Date.now(); let last; while (Date.now() - t0 < ms) { last = await look(loc).catch(() => null); if (last && fn(last)) return last; await page.waitForTimeout(300); } throw new Error(`${label}: the preview is ${JSON.stringify(last && { ...last, small: undefined })}`); };
    const SAME = 1.2; const MOVED = 2.0; // 평균 화소 차이 (0~255): 같은 그림은 1 안쪽
    const undo = (page) => page.locator('.lf-ed5-top').getByRole('button', { name: 'Undo' });
    /** 이미지 편집기는 모델이 올라오면 오른쪽 칸이 Words를 다시 펼 수 있다 — Details가 펼친 채 자리 잡을 때까지 (펼침 → 잠깐 → 아직 펼쳤는지) */
    const openDetails = async (page, root = page) => {
      for (let i = 0; i < 6; i++) {
        await openGroup(root.getByTestId('mi-details-toggle')); await page.waitForTimeout(900);
        if (await root.getByTestId('mi-details-toggle').getAttribute('aria-expanded') === 'true' && await root.getByTestId('mi-light').isVisible()) return;
      }
      throw new Error('Details does not stay open');
    };
    const shot = async (page, name) => { if (process.env.E2E_SHOTS === '1') { mkdirSync(artifacts, { recursive: true }); await page.screenshot({ path: `${artifacts}/${name}.png` }); } };

    // 1. 3D 모델 이미지: Details에 조명 — 처음은 Studio 3-point · 100% · 35° · 되돌리기는 꺼짐
    await p.goto(`${base}/studio/media/new?kind=image`, { waitUntil: 'networkidle' }); await skipTour(p);
    const sampleCard = p.locator('label.lf-mwiz__card', { hasText: 'Try a sample' });
    if (!await sampleCard.count()) throw new Error('199: this database has no sample model — seed it with LITOR_PACK_BIN');
    await sampleCard.click();
    await p.locator('.lf-mwiz__row').first().click();
    await p.getByRole('button', { name: 'Continue' }).click();
    { const how = p.getByTestId('photo-how-continue'); if (await how.isVisible({ timeout: 5000 }).catch(() => false)) await how.click(); } // Photo Mode가 켜져 있으면 "어떻게 만들까요?" 단계 — 지금 시점 그대로
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 60000 });
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const editUrl = `${base}/studio/media/projects/${id}/edit`;
    await p.getByTestId('image-layers').waitFor(); await skipTour(p);
    const canvas0 = p.locator('.lf-mq-preview__canvas'); await until(p, canvas0, (s) => s.n > 200 && s.w > 100, '3D preview');
    await openDetails(p);
    const details = p.getByTestId('mi-details');
    const select = details.getByTestId('scene-lighting'); const bright = details.getByTestId('scene-light-brightness'); const dir = details.getByTestId('scene-light-direction'); const reset = details.getByTestId('scene-light-reset');
    const dtext = await details.innerText();
    expect(dtext.indexOf('Background · lighting') < dtext.indexOf('Lighting') && dtext.indexOf('Lighting') < dtext.indexOf('Brightness') && dtext.indexOf('Brightness') < dtext.indexOf('Light direction') && dtext.indexOf('Light direction') < dtext.indexOf('Reset lighting') && dtext.indexOf('Reset lighting') < dtext.indexOf('Which side is the front?'), `lighting order in Details: ${dtext.replace(/\n/g, ' | ')}`);
    expect(await select.inputValue() === 'studio-3-point' && await bright.inputValue() === '1' && await dir.inputValue() === '35', `the starting lighting: ${await select.inputValue()} ${await bright.inputValue()} ${await dir.inputValue()}`);
    expect(await bright.getAttribute('min') === '0' && await bright.getAttribute('max') === '3' && await dir.getAttribute('min') === '-180' && await dir.getAttribute('max') === '180', 'the slider ranges are not 0–300% and −180°–180°');
    expect(await details.getByTestId('mi-light-brightness-value').innerText() === '100%' && await details.getByTestId('mi-light-direction-value').innerText() === '35°', 'the value labels do not say 100% / 35°');
    const ends = (await details.getByTestId('mi-light').locator('.lf-mi-light__ends').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim()).join('|');
    expect(ends === '0% 300%|-180° 180°', `the end labels: ${ends}`);
    expect(await reset.isDisabled(), 'Reset lighting should be off at the default');
    expect(await details.getByText('0° lights the model from the camera. The light turns with the camera, so the model always gets light from the same direction.').count() === 1, 'the direction note is missing');
    await axe(p, 'dark · Details lighting');
    const base0 = await until(p, canvas, (s) => s.n > 200 && s.w > 100, '3D preview'); await settle(p);
    await shot(p, 'img-light-default');

    // 2. 밝기: 미리보기가 밝아지고(모델 평균 밝기) 저장된 intensity · 되돌리기 켜짐 · 값 글자
    await bright.fill('1.6');
    const brighter = await until(p, canvas, (s) => s.mean > base0.mean + 6 && diff(s, base0) > MOVED, 'brightness 160% on the preview');
    expect(await bright.getAttribute('aria-valuetext') === '160%' && await details.getByTestId('mi-light-brightness-value').innerText() === '160%', 'the brightness value does not say 160%');
    await saved(p, id, (s) => lit(s).intensity === 1.6 && lit(s).azimuthDeg === 35 && lit(s).preset === 'studio-3-point', 'brightness saved');
    expect(await reset.isEnabled(), 'Reset lighting did not turn on');
    await bright.fill('0.4');
    await until(p, canvas, (s) => s.mean < base0.mean - 6, 'brightness 40% on the preview');
    await bright.fill('0');
    const black = await until(p, canvas, (s) => s.n < base0.n * 0.9 || s.mean < base0.mean * 0.6, 'brightness 0% on the preview'); // 0%는 어둡다 (범위 끝이 실제로 먹는다)
    expect(black.mean < base0.mean, 'brightness 0% is not darker than the default');
    await bright.fill('1.6'); await until(p, canvas, (s) => diff(s, brighter) < SAME, 'back to 160%');

    // 3. 빛 방향: 미리보기가 바뀐다 · 저장된 azimuthDeg
    await dir.fill('-120');
    const turned = await until(p, canvas, (s) => diff(s, brighter) > MOVED, 'direction −120° on the preview');
    expect(await dir.getAttribute('aria-valuetext') === '-120° from the camera' && await details.getByTestId('mi-light-direction-value').innerText() === '-120°', `the direction value: ${await dir.getAttribute('aria-valuetext')}`);
    await saved(p, id, (s) => lit(s).azimuthDeg === -120 && lit(s).intensity === 1.6, 'direction saved');
    await dir.fill('40');
    const dir40 = await until(p, canvas, (s) => diff(s, turned) > MOVED, 'direction 40° on the preview');

    // 4. 프리셋: 같은 슬라이더 값에서 그림이 바뀐다 · 저장된 preset
    await select.selectOption('dramatic');
    const drama = await until(p, canvas, (s) => diff(s, dir40) > MOVED, 'Dramatic on the preview');
    await saved(p, id, (s) => lit(s).preset === 'dramatic' && lit(s).intensity === 1.6 && lit(s).azimuthDeg === 40, 'preset saved');
    await select.selectOption('studio-3-point');
    await until(p, canvas, (s) => diff(s, dir40) < SAME, 'Studio 3-point again');
    await saved(p, id, (s) => lit(s).preset === 'studio-3-point' && lit(s).azimuthDeg === 40 && lit(s).intensity === 1.6, 'preset back saved');
    expect(drama.n > 0, 'the Dramatic picture is empty');

    // 5. 되돌리기(실행 취소) 한 단계씩: 슬라이더를 끌어도 한 단계
    await undo(p).click(); // 프리셋 되돌림 (studio → dramatic)
    await until(p, canvas, (s) => diff(s, drama) < SAME, 'undo to Dramatic');
    await undo(p).click(); // dramatic → studio
    await until(p, canvas, (s) => diff(s, dir40) < SAME, 'undo to Studio 3-point');
    expect(await select.inputValue() === 'studio-3-point' && await dir.inputValue() === '40', `after undo: ${await select.inputValue()} ${await dir.inputValue()}`);
    await undo(p).click(); // 방향 40° → −120°
    await until(p, canvas, (s) => diff(s, turned) < SAME, 'undo the direction');
    expect(await dir.inputValue() === '-120', `undo: the direction slider says ${await dir.inputValue()}`);
    await undo(p).click();
    await until(p, canvas, (s) => diff(s, brighter) < SAME, 'undo to 160%');
    await dir.fill('40'); await until(p, canvas, (s) => diff(s, dir40) < SAME, 'direction 40° again');
    await saved(p, id, (s) => lit(s).azimuthDeg === 40 && lit(s).intensity === 1.6, 'modified lighting saved');
    await p.getByTestId('save-state').getByText('Saved').waitFor({ timeout: 20000 }); await settle(p);
    await shot(p, 'img-light-modified');

    // 6. 내보낸 PNG는 미리보기의 조명 그대로 (기본 조명의 모델 밝기가 아니다)
    const previewLit = await look(canvas);
    await p.getByRole('link', { name: 'Export image' }).click();
    await p.getByTestId('export-panel').getByRole('dialog').waitFor({ timeout: 30000 }); await exportSettled(p);
    await p.getByRole('radio', { name: 'PNG' }).click();
    await startExport(p); await exportReady(p);
    const png = await p.getByTestId('export-result').evaluate(async (img, src) => { await img.decode(); return new Function(`return (${src})`)()(img); }, LOOK.toString());
    expect(png.w === 1080 && png.h === 1350, `the exported size ${png.w} × ${png.h}`);
    expect(Math.abs(png.mean - previewLit.mean) < 12 && Math.abs(png.mean - base0.mean) > Math.abs(png.mean - previewLit.mean) + 4, `the export is not lit like the preview: export ${png.mean.toFixed(1)}, preview ${previewLit.mean.toFixed(1)}, default ${base0.mean.toFixed(1)}`);
    await p.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(p); await p.getByTestId('image-layers').waitFor();

    // 7. 새로고침해도 그대로 → 조명 되돌리기가 기본값으로 (미리보기도 처음 그림)
    await until(p, canvas, (s) => s.n > 200 && s.w > 100, '3D preview after reload'); await openDetails(p);
    expect(await select.inputValue() === 'studio-3-point' && await bright.inputValue() === '1.6' && await dir.inputValue() === '40', `after reload: ${await select.inputValue()} ${await bright.inputValue()} ${await dir.inputValue()}`);
    await until(p, canvas, (s) => diff(s, dir40) < SAME * 2 && s.n > 200, 'after reload');
    await reset.click();
    await until(p, canvas, (s) => diff(s, base0) < SAME, 'reset to the default picture');
    await saved(p, id, (s) => lit(s).preset === 'studio-3-point' && lit(s).intensity === 1 && lit(s).azimuthDeg === 35, 'reset saved');
    expect(await reset.isDisabled() && await bright.inputValue() === '1' && await dir.inputValue() === '35', 'Reset lighting did not return to the default');
    await undo(p).click(); // 되돌리기 한 번에 수정 상태로
    await until(p, canvas, (s) => diff(s, dir40) < SAME * 2, 'undo the reset');
    expect(await reset.isEnabled() && await dir.inputValue() === '40', 'undo of the reset did not bring the lighting back');

    // 8. ko · ja
    for (const [lang, want, note] of [
      ['ko', ['조명', '밝기', '빛 방향', '조명 되돌리기', '스튜디오 3점'], '0°는 카메라에서 모델을 비춰요. 빛이 카메라와 함께 돌기 때문에 모델은 늘 같은 방향에서 빛을 받아요.'],
      ['ja', ['照明', '明るさ', '光の向き', '照明を元に戻す', 'スタジオ3灯'], '0°はカメラ側からモデルを照らします。光はカメラと一緒に回るので、モデルはいつも同じ向きから光を受けます。'],
    ]) {
      const c = await b.newContext({ storageState: await ctx.storageState(), viewport: { width: 1440, height: 1000 } });
      await c.addCookies([{ name: 'lefa_lang', value: lang, url: base }]);
      const q = ready(await c.newPage());
      await q.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(q);
      await until(q, q.locator('.lf-mq-preview__canvas'), (s) => s.n > 200 && s.w > 100, `${lang}: 3D preview`); await openDetails(q);
      const txt = await q.getByTestId('mi-details').innerText();
      for (const w of [...want, note]) expect(txt.includes(w), `${lang}: lighting has no "${w}": ${txt.replace(/\n/g, ' | ')}`);
      expect(!/\b(Lighting|Brightness|Light direction|Reset lighting|Studio 3-point)\b/.test(txt) && !txt.includes('0° lights'), `${lang}: English is left in the lighting rows: ${txt.replace(/\n/g, ' | ')}`);
      await c.close();
    }

    // 9. 휴대폰 390px: Format 시트 안 (Details가 거기 있다) — 같은 조명 · 44px · 가로 스크롤 없음 · 슬라이더가 미리보기를 바꾼다
    const phone = await b.newContext({ storageState: await ctx.storageState(), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(m);
    const gotIt = m.getByRole('button', { name: 'Got it' }); if (await gotIt.count()) await gotIt.click();
    const nav = m.getByRole('navigation', { name: 'Editor sections' }); await nav.waitFor();
    const mcanvas = m.locator('.lf-mq-preview__canvas');
    const phoneBefore = await until(m, mcanvas, (s) => s.n > 100 && s.w > 100, 'phone 3D preview');
    await nav.getByRole('button', { name: 'Format' }).tap();
    const sheet = m.getByRole('dialog', { name: 'Format' }); await sheet.waitFor();
    const pl = sheet.getByTestId('mi-light'); await pl.waitFor(); await pl.scrollIntoViewIfNeeded(); await settle(m);
    expect(await sheet.getByTestId('scene-lighting').count() === 1 && await pl.getByRole('slider').count() === 2 && await sheet.getByTestId('scene-light-reset').count() === 1, 'the phone sheet does not have the lighting rows');
    expect(await sheet.getByTestId('scene-light-direction').inputValue() === '40', 'the phone sheet does not show the saved direction');
    await noSideways(m, 'phone Format sheet');
    await small(m, 'phone Format sheet', /lf-mi-light|range|scene-light|ult-select|scene-lighting/);
    await axe(m, 'dark · phone Format sheet (lighting)');
    await sheet.getByTestId('scene-light-brightness').fill('0.5');
    await until(m, mcanvas, (s) => s.mean < phoneBefore.mean - 6, 'phone: brightness 50% on the preview');
    await sheet.getByTestId('scene-light-reset').tap();
    await until(m, mcanvas, (s) => diff(s, phoneBefore) > MOVED, 'phone: reset moves the picture');
    expect(await sheet.getByTestId('scene-light-reset').isDisabled(), 'phone: Reset lighting is still on after reset');
    await noSideways(m, 'phone Format sheet after a change');
    await sheet.getByRole('button', { name: 'Done' }).tap();
    await sheet.waitFor({ state: 'detached' });
    await phone.close();

    await ctx.close();
    expect(!a11y.length, `axe: ${a11y.join('; ')}`);
  },
};
