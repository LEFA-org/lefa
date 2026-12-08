// Media Lab v2 · "Which side is the front?" (영상 연출 3.1-3, MEDIA_LAB_V2): 내 작품(E2E Car)으로 프로젝트 → Quick Create →
// 앞을 Right, 그다음 Back으로 → 미리보기 첫 프레임(시작 각도)의 픽셀이 매번 바뀐다 → Undo는 Right로 되돌린다 → 새로 고쳐도 Right →
// 편집기 Camera 패널도 같은 값. 다른 계정은 404. axe(다크 · 라이트, 심각 · 치명 0) · 휴대폰 390px(넘치지 않음 · 시트의 44px)
import { AxeBuilder } from '@axe-core/playwright';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab v2: pick the front of the model in Quick Create; the preview start turns, undo and reload keep it, the editor shows it; others get 404',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/98-${n}.png` }); };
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
    const picker = (page) => page.getByRole('group', { name: 'Which side is the front?' });
    /** D5: 정면은 Make it yours › Details 안에 있다 (결정 3) */
    const unfoldDetails = async (page) => {
      const g = page.locator('[data-testid="mi-details"]');
      if ((await g.locator('[data-testid$="-toggle"]').getAttribute('aria-expanded')) !== 'true') await g.locator('[data-testid$="-toggle"]').click();
      return g;
    };
    const front = (page) => page.getByTestId('front-picker').first().getAttribute('data-front');
    /** 미리보기 그림의 해시 — 같은 값이 세 번 연속(약 0.6초) 나오면 다 그린 것으로 본다. not이 있으면 그것과 다를 때까지 */
    const still = async (page, not = null) => page.waitForFunction((avoid) => {
      const c = document.querySelector('.lf-mq-preview__canvas'); if (!c || !c.width) return null;
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 2166136261, lit = 0;
      for (let i = 0; i < d.length; i += 16) { h = Math.imul(h ^ d[i] ^ (d[i + 1] << 8) ^ (d[i + 2] << 16), 16777619) >>> 0; lit += d[i] + d[i + 1] + d[i + 2]; }
      const w = (window.__fp ??= { last: null, n: 0 });
      if (w.last === h) w.n++; else { w.last = h; w.n = 0; }
      return w.n >= 3 && lit > 0 && h !== avoid ? h : null;
    }, not, { polling: 200, timeout: 30000 }).then((x) => x.jsonValue());
    const atStart = (page) => page.waitForFunction(() => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === '0');

    // 1. 프로젝트: E2E Car · Showcase · 16:9 · 10 s → Quick Create
    await p.goto(`${base}/studio/media/new`);
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('radio', { name: /^Showcase/ }).check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('radio', { name: /^16:9/ }).check({ force: true });
    await p.getByRole('radio', { name: '10 s', exact: true }).check({ force: true });
    const title = `E2E Car · Front ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/check$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const quickUrl = `${base}/studio/media/projects/${id}/quick`;
    await p.goto(quickUrl);
    await h1(p).filter({ hasText: title }).waitFor();
    await preview(p).and(p.locator('[data-template="cinematic-reveal"]')).waitFor();
    await p.waitForFunction(() => !document.querySelector('.lf-mq-preview__cover'), null, { timeout: 60000 }); // 3D 모델을 다 불러온 뒤
    await p.keyboard.press('Home'); await atStart(p); // 편집기는 작품 이름이 보이는 프레임에서 열린다 (D5) — 처음으로

    // 2. 고르기 전: Front가 골라져 있다 (예전 시작 각도) — Make it yours › Details
    await unfoldDetails(p);
    await picker(p).waitFor();
    expect(await front(p) === 'front', `the picker starts on ${await front(p)}`);
    expect(await picker(p).getByRole('button', { name: 'Front' }).getAttribute('aria-pressed') === 'true', 'Front is not pressed');
    const h0 = await still(p);

    // 3. Right → Back: 미리보기가 첫 3D 장면의 처음으로 가고, 그때마다 그림이 바뀐다
    await picker(p).getByRole('button', { name: 'Right' }).click();
    await p.waitForFunction(() => document.querySelector('[data-testid="front-picker"]')?.getAttribute('data-front') === 'right');
    await atStart(p);
    const hRight = await still(p, h0);
    await shot(p, 'right');
    await picker(p).getByRole('button', { name: 'Back' }).click();
    await p.waitForFunction(() => document.querySelector('[data-testid="front-picker"]')?.getAttribute('data-front') === 'back');
    await atStart(p);
    const hBack = await still(p, hRight);
    expect(new Set([h0, hRight, hBack]).size === 3, `the start frame did not change (${h0}, ${hRight}, ${hBack})`);
    await axe(p, 'dark quick · front picked');
    await shot(p, 'back');

    // 4. Undo → Right (그림도 Back이 아니다)
    await p.getByRole('button', { name: 'Undo' }).click();
    await p.waitForFunction(() => document.querySelector('[data-testid="front-picker"]')?.getAttribute('data-front') === 'right');
    const hUndo = await still(p, hBack);
    expect(hUndo !== hBack, 'undo did not turn the preview back');
    await saved(p);

    // 5. 새로 고쳐도 Right (그리고 기억한 묶음 — Details —이 열려 있다)
    await p.reload(); await h1(p).filter({ hasText: title }).waitFor(); await preview(p).waitFor();
    await unfoldDetails(p);
    await picker(p).waitFor();
    expect(await front(p) === 'right', `after reload the front is ${await front(p)}`);
    expect(await picker(p).getByRole('button', { name: 'Right' }).getAttribute('aria-pressed') === 'true', 'Right is not pressed after reload');

    // 6. 편집기 Camera 패널: 같은 값 · 거기서 바꾸면 Quick에도
    await p.goto(`${base}/studio/media/projects/${id}/edit?mode=fine`);
    await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
    await p.locator('.lf-mle-inspector').getByRole('tab', { name: 'Camera' }).click();
    const panel = p.locator('.lf-mle-inspector').getByTestId('panel-camera');
    await panel.getByRole('group', { name: 'Which side is the front?' }).waitFor();
    expect(await panel.getByTestId('front-picker').getAttribute('data-front') === 'right', 'the editor shows another front');
    await axe(p, 'dark editor · camera panel');
    await shot(p, 'editor');
    await panel.getByRole('group', { name: 'Which side is the front?' }).getByRole('button', { name: 'Left' }).click();
    await panel.locator('[data-testid="front-picker"][data-front="left"]').waitFor();
    await p.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    await p.goto(quickUrl); await picker(p).waitFor();
    expect(await front(p) === 'left', `Quick Create did not get the editor's choice (${await front(p)})`);

    // 7. 다른 계정은 열 수 없다 (404)
    const other = await b.newContext({ viewport: { width: 1440, height: 900 } }); const q = ready(await other.newPage());
    await q.goto(`${base}/login`); await q.fill('input[name=email]', 'samples@lefa.local'); await q.fill('input[name=password]', 'lefa-demo-1');
    await Promise.all([q.waitForURL((u) => !u.pathname.startsWith('/login')), q.click('button[type=submit]')]);
    await q.goto(quickUrl); await q.getByText('Page not found').first().waitFor({ timeout: 10000 });
    expect(!(await q.locator('body').innerText()).includes(title), 'another account sees the project');
    await other.close();

    // 8. 라이트 · 휴대폰 390px
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(quickUrl); await h1(l).filter({ hasText: title }).waitFor(); await preview(l).waitFor(); await unfoldDetails(l); await picker(l).waitFor();
    await axe(l, 'light quick');
    await light.close();
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(quickUrl); await h1(m).filter({ hasText: title }).waitFor(); await preview(m).waitFor();
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 1, `Quick Create is ${over}px wider than the phone`);
    await m.getByRole('button', { name: /^Front of the model/ }).click();
    const sheet = m.getByRole('dialog', { name: 'Front of the model' }); await sheet.waitFor();
    await sheet.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {}))));
    for (const h of await sheet.getByRole('button').evaluateAll((els) => els.map((e) => e.offsetHeight))) expect(h >= 44, `a target in the front sheet is ${h}px tall`);
    await axe(m, 'phone quick · front sheet');
    await shot(m, 'phone-sheet');
    await sheet.getByRole('button', { name: 'Front', exact: true }).click();
    await sheet.locator('[data-testid="front-picker"][data-front="front"]').waitFor();
    await sheet.getByRole('button', { name: 'Done' }).click();
    await m.locator('.lf-mq-save[data-state="saved"]').waitFor({ timeout: 15000 });
    const over2 = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over2 <= 1, `Quick Create is ${over2}px wider than the phone after the sheet`);
    await phone.close();

    // 9. 정리
    await p.goto(`${base}/studio/media/projects/${id}`); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);

    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
