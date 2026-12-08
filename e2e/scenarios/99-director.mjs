// Media Lab 디렉터 (영상 연출 3.2, MEDIA_LAB_V2): 템플릿 화면의 "Use this template"(Hero Reveal)으로 내 작품(E2E Car) 9:16 프로젝트 → Quick Create:
// 장면 목록이 레시피 A(Hero · Silhouette · 디테일 둘 · Other side · Ending)이고 Detail spots에 둘이 켜져 있다 → 디테일 장면 미리보기에서 부품 묶음을
// 투영한 상자(data-focus-box)가 안전영역을 채우고 화면 안이며 그 장면에는 글자가 없다 → 디테일 끄기 · Undo · Swap · Undo · 다시 Swap → 새로 고쳐도 바꾼 것 →
// 16:9로 바꿔도 디테일이 맞다 → 스틸 PNG를 실제로 그려 받는다. axe(다크 · 라이트) · 휴대폰 390px(넘치지 않음 · Detail spots 시트의 44px). 다른 계정은 404. 끝나면 지운다
import { AxeBuilder } from '@axe-core/playwright';
import { openExport, startExport } from '../export-panel.mjs';

const RUN = Date.now().toString(36);
const FILL_MIN = 0.7; // DIRECTION_CONFIG.fill.min
const FILL_MAX = 0.86; // DIRECTION_CONFIG.fill.max (+ 키프레임 보간)
export default {
  name: 'Media Lab director: Hero Reveal from the template page plans framed detail shots; spots turn off, swap, undo and survive a reload; a still exports',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/99-${n}.png` }); };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const preview = (page) => page.getByTestId('quick-preview');
    const saved = (page) => page.locator('.lf-mq-save[data-state="saved"]').waitFor({ timeout: 15000 });
    const spots = (page) => page.getByTestId('detail-spots').first();
    const spot = (page, n) => spots(page).locator(`li[data-spot="${n}"]`);
    /** D5: 디테일 칸은 "Make it yours › Details" 안에 있다 */
    const unfoldDetails = async (page) => {
      const g = page.locator('[data-testid="mi-details"]');
      if ((await g.locator('[data-testid$="-toggle"]').getAttribute('aria-expanded')) !== 'true') await g.locator('[data-testid$="-toggle"]').click();
      return g;
    };
    const loaded = (page) => unfoldDetails(page).then(() => page.waitForFunction(() => !document.querySelector('.lf-mq-preview__cover') && document.querySelector('[data-testid="detail-spots"]')?.getAttribute('data-ready') === 'true', null, { timeout: 60000 }));
    const seek = (page, f) => page.locator('.lf-mq-transport__scrub').first().evaluate((el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true }));
    }, f);
    const box = (s) => { const [x, y, w, h] = s.split(',').map(Number); return { x, y, w, h }; };
    /** 장면 목록 (미리보기 data-scene을 장면마다 넘기며 읽는다) — 이름 · 시작 프레임 */
    const scenesOf = async (page) => {
      const total = Number(await page.locator('.lf-mq-transport__scrub').first().getAttribute('max')) + 1;
      const out = []; let last = null;
      for (let f = 0; f < total; f += 6) {
        await seek(page, f);
        await page.waitForFunction((v) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === String(v), f);
        const name = await preview(page).getAttribute('data-scene');
        if (name !== last) { out.push({ name, from: f }); last = name; }
      }
      return out;
    };
    /** 디테일 장면에서: 부품 묶음 상자가 안전영역을 채우고 화면 안, 글자 없음 */
    const checkDetail = async (page, label, from) => {
      for (const d of [3, 40, 80]) {
        await seek(page, from + d);
        await page.waitForFunction((v) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === String(v) && !!document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-focus-box'), from + d);
        const fb = box(await preview(page).getAttribute('data-focus-box')); const safe = box(await preview(page).getAttribute('data-safe-box'));
        const fill = Math.max(fb.w / safe.w, fb.h / safe.h);
        expect(fill >= FILL_MIN - 0.02 && fill <= FILL_MAX, `${label} +${d}: the detail fills ${fill.toFixed(2)} of the safe area`);
        expect(fb.x >= 0 && fb.y >= 0 && fb.x + fb.w <= 1 && fb.y + fb.h <= 1, `${label} +${d}: the detail is clipped (${JSON.stringify(fb)})`);
        expect(await page.locator('.lf-mq-preview__texts li').count() === 0, `${label} +${d}: text sits on the detail`);
      }
    };

    // 1. 템플릿 화면 → Use this template → E2E Car · 9:16 · 20 s
    await p.goto(`${base}/tools/media/templates/hero-reveal`);
    await h1(p).filter({ hasText: 'Hero Reveal' }).waitFor();
    await p.getByRole('link', { name: 'Use this template' }).click();
    await p.waitForURL(/\/studio\/media\/new\?template=hero-reveal/);
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    expect(await p.getByRole('radio', { name: /^Showcase/ }).isChecked(), 'the purpose is not Showcase');
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('radio', { name: '20 s', exact: true }).check({ force: true });
    expect((await p.locator('.lf-mwiz__tpl').innerText()).includes('Hero Reveal'), 'the wizard does not show Hero Reveal');
    const title = `E2E Car · Director ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/check$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const quickUrl = `${base}/studio/media/projects/${id}/quick`;
    await p.goto(quickUrl);
    await h1(p).filter({ hasText: title }).waitFor();
    await preview(p).and(p.locator('[data-template="hero-reveal"]')).waitFor();
    await loaded(p);
    expect(await p.locator('.lf-mq-tpl[data-slug="hero-reveal"]').getAttribute('aria-pressed') === 'true', 'the Hero Reveal card is not pressed');

    // 2. 장면 목록 · 디테일 칸
    const list = await scenesOf(p);
    const names = list.map((x) => x.name);
    expect(names[0] === 'Hero' && names[1] === 'Silhouette' && names.at(-2) === 'Other side' && names.at(-1) === 'Ending' && names.length === 6, `scenes: ${names.join(', ')}`);
    expect(await spots(p).locator('li[data-on="true"]').count() === 2, 'two detail spots are not on');
    const details = list.slice(2, 4);
    for (const d of details) await checkDetail(p, `9:16 ${d.name}`, d.from);
    await shot(p, 'detail-9x16');
    await axe(p, 'dark quick · detail spots');

    // 3. 디테일 하나 끄기 → 장면이 빠지고 길이는 그대로 → Undo
    const total = await p.locator('.lf-mq-transport__scrub').first().getAttribute('max');
    await spot(p, 0).getByRole('switch').click({ force: true }); // Ultima의 스위치는 입력이 화면 밖에 있다
    await spot(p, 0).and(p.locator('[data-on="false"]')).waitFor();
    expect((await scenesOf(p)).length === 5, 'turning a detail off did not drop its scene');
    expect(await p.locator('.lf-mq-transport__scrub').first().getAttribute('max') === total, 'turning a detail off changed the length');
    await p.getByRole('button', { name: 'Undo' }).first().click();
    await spot(p, 0).and(p.locator('[data-on="true"]')).waitFor();

    // 4. Swap → 다른 묶음 → Undo → 다시 Swap (남긴다)
    const g0 = await spot(p, 1).getAttribute('data-group');
    await spot(p, 1).getByRole('button', { name: /^Swap/ }).click();
    const dialog = p.getByRole('dialog', { name: 'Choose a detail' }); await dialog.waitFor(); await settle(p);
    await axe(p, 'dark quick · choose a detail');
    const pick = dialog.locator('.lf-mq-spot-pick:not([disabled]):not([aria-pressed="true"])').first();
    const g1 = await pick.getAttribute('data-group');
    await pick.click(); await dialog.waitFor({ state: 'hidden' });
    await p.waitForFunction(([g]) => document.querySelector('[data-testid="detail-spots"] li[data-spot="1"]')?.getAttribute('data-group') === g, [g1]);
    expect(g1 !== g0, 'swap picked the same group');
    await p.getByRole('button', { name: 'Undo' }).first().click();
    await p.waitForFunction(([g]) => document.querySelector('[data-testid="detail-spots"] li[data-spot="1"]')?.getAttribute('data-group') === g, [g0]);
    await spot(p, 1).getByRole('button', { name: /^Swap/ }).click(); await dialog.waitFor();
    await dialog.locator(`.lf-mq-spot-pick[data-group="${g1}"]`).click(); await dialog.waitFor({ state: 'hidden' });
    await p.waitForFunction(([g]) => document.querySelector('[data-testid="detail-spots"] li[data-spot="1"]')?.getAttribute('data-group') === g, [g1]);
    const swapped = (await scenesOf(p))[3];
    await checkDetail(p, '9:16 swapped detail', swapped.from);
    await saved(p);

    // 5. 새로 고쳐도 바꾼 것
    await p.reload(); await h1(p).filter({ hasText: title }).waitFor(); await loaded(p);
    expect(await spot(p, 1).getAttribute('data-group') === g1, 'after reload the swapped detail is gone');
    expect(await spot(p, 0).getAttribute('data-on') === 'true', 'after reload the first detail is off');

    // 6. 16:9: 디테일이 새 비율에서도 맞다
    await p.getByRole('radiogroup', { name: 'Aspect ratio' }).getByRole('radio', { name: '16:9' }).click(); // Template 모드의 비율은 미리보기 아래 한 곳 (D5)
    await preview(p).and(p.locator('[data-template="hero-reveal"]')).waitFor();
    await p.waitForFunction(() => { const s = document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-safe-box'); return !!s && Number(s.split(',')[2]) > Number(s.split(',')[3]) * 0.6; });
    const wide = await scenesOf(p);
    for (const d of wide.slice(2, 4)) await checkDetail(p, `16:9 ${d.name}`, d.from);
    await shot(p, 'detail-16x9');
    await saved(p);

    // 7. 스틸 PNG
    await openExport(p, base, `/studio/media/projects/${id}`);
    await p.getByRole('radio', { name: 'Still image' }).click();
    await p.getByRole('radio', { name: 'PNG' }).click();
    await startExport(p);
    await p.getByTestId('export-status').getByText('Ready').waitFor({ timeout: 300000 });
    const colors = await p.getByTestId('export-result').evaluate(async (img) => {
      await img.decode(); const c = document.createElement('canvas'); c.width = 96; c.height = 54; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 96, 54);
      const d = g.getImageData(0, 0, 96, 54).data; const set = new Set(); for (let i = 0; i < d.length; i += 4) set.add(`${d[i] >> 3},${d[i + 1] >> 3},${d[i + 2] >> 3}`);
      return { unique: set.size, w: img.naturalWidth, h: img.naturalHeight };
    });
    expect(colors.unique > 20 && colors.w === 1920 && colors.h === 1080, `the still is empty or the wrong size: ${JSON.stringify(colors)}`);

    // 8. 다른 계정은 열 수 없다
    const other = await b.newContext({ viewport: { width: 1440, height: 900 } }); const q = ready(await other.newPage());
    await q.goto(`${base}/login`); await q.fill('input[name=email]', 'samples@lefa.local'); await q.fill('input[name=password]', 'lefa-demo-1');
    await Promise.all([q.waitForURL((u) => !u.pathname.startsWith('/login')), q.click('button[type=submit]')]);
    await q.goto(quickUrl); await q.getByText('Page not found').first().waitFor({ timeout: 10000 });
    await other.close();

    // 9. 라이트 · 휴대폰 390px (Format 시트 안의 Detail spots)
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(quickUrl); await h1(l).filter({ hasText: title }).waitFor(); await loaded(l);
    await axe(l, 'light quick · detail spots');
    await light.close();
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(quickUrl); await h1(m).filter({ hasText: title }).waitFor(); await preview(m).waitFor();
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 1, `Quick Create is ${over}px wider than the phone`);
    await m.locator('.lf-ed5-tabbar').getByRole('button', { name: 'Format' }).click();
    const sheet = m.getByRole('dialog', { name: 'Format' }); await sheet.waitFor();
    await sheet.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {}))));
    await m.waitForFunction(() => document.querySelector('[role="dialog"] [data-testid="detail-spots"]')?.getAttribute('data-ready') === 'true', null, { timeout: 60000 });
    for (const h of await sheet.locator('[data-testid="detail-spots"] li').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(h >= 44, `a detail spot row is ${h}px tall`);
    for (const h of await sheet.getByRole('button').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(h >= 44, `a target in the detail spots sheet is ${h}px tall`);
    await axe(m, 'phone quick · detail spots sheet');
    const over2 = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over2 <= 1, `Quick Create is ${over2}px wider than the phone with the sheet open`);
    await shot(m, 'phone-sheet');
    await phone.close();

    // 10. 정리
    await p.goto(`${base}/studio/media/projects/${id}`); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);

    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
