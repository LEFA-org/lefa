// 휴대폰으로 Studio를 열면 "컴퓨터에서 쓰기 좋아요" 모달 (role=dialog): 390px에서 /studio · 다른 Studio 화면을 열 때 뜨고,
// Got it · Esc로 닫으면 다시 열어도 안 뜬다(이 기기 30일 — 지나면 다시). 저장소를 못 써도 화면은 그려진다.
// 큰 화면에서는 늘 안 뜬다. axe(라이트 · 다크, 심각 · 치명 0) · 44px 버튼 · 390px에서 넘치지 않음 · 열리면 초점이 모달 안
import { AxeBuilder } from '@axe-core/playwright';

const TITLE = 'Studio works best on a computer';
const KEY = 'lefa.studioPhoneNotice.v1';
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

export default {
  name: 'Studio on a phone shows a dismissible “works best on a computer” modal; desktop never does',
  tags: ['studio', 'mobile', 'a11y'],
  async run({ p, b, base, expect, ready, artifacts }) {
    const storageState = await p.context().storageState();
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/73-${n}.png`, fullPage: true }); };
    const open = async (opts, theme = 'light') => {
      const c = await b.newContext({ storageState, ...opts });
      await c.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
      const q = ready(await c.newPage()); const errors = [];
      q.on('pageerror', (e) => errors.push(e.message));
      return { c, q, errors };
    };
    const studio = async (q, path = '/studio') => { await q.goto(base + path, { waitUntil: 'networkidle' }); await q.getByRole('heading', { level: 1 }).first().waitFor(); };
    const notice = (q) => q.getByRole('dialog').filter({ hasText: TITLE });
    const settle = (q) => q.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
    const a11y = [];
    const axe = async (q, label) => {
      await settle(q);
      const r = await new AxeBuilder({ page: q }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} × ${v.nodes.length} — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };

    // 1. 큰 화면: 어느 Studio 화면에서도 보이지 않는다
    {
      const { c, q, errors } = await open({ viewport: { width: 1440, height: 900 } });
      for (const path of ['/studio', '/studio/projects', '/studio/media']) {
        await studio(q, path);
        expect(!(await notice(q).isVisible()), `the phone modal shows on a desktop at ${path}`);
      }
      expect(!errors.length, `page errors on desktop: ${errors.join('; ')}`);
      await c.close();
    }

    // 2. 휴대폰 390 (라이트 · 다크): 보인다 · 버튼 44px · 넘치지 않음 · axe · 초점은 위 막대 다음에 Got it
    for (const theme of ['light', 'dark']) {
      const { c, q, errors } = await open(PHONE, theme);
      await studio(q);
      await notice(q).waitFor({ timeout: 8000 });
      expect((await notice(q).innerText()).includes('Open lefa.pics on your computer'), 'the notice body is missing');
      await settle(q);
      const got = notice(q).getByRole('button', { name: 'Got it' });
      const box = await got.boundingBox();
      expect(box && box.height >= 44 && box.width >= 44, `the Got it button is smaller than 44px (${box?.width}×${box?.height})`);
      const over = await q.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over <= 1, `/studio is ${over}px wider than the phone with the modal open`);
      await axe(q, `${theme} phone /studio`);
      expect(await notice(q).evaluate((el) => el.contains(document.activeElement)), 'focus is not inside the modal when it opens');
      await shot(q, `phone-${theme}`);
      expect(!errors.length, `page errors on the phone (${theme}): ${errors.join('; ')}`);
      await c.close();
    }

    // 3. 닫으면 다시 열어도 · 다른 Studio 화면에서도 안 보인다. 30일이 지나면 다시 보인다
    {
      const { c, q, errors } = await open(PHONE);
      await studio(q, '/studio/projects');
      await notice(q).waitFor({ timeout: 8000 });
      await notice(q).getByRole('button', { name: 'Got it' }).tap();
      await notice(q).waitFor({ state: 'detached', timeout: 5000 });
      const at = Number(await q.evaluate((k) => localStorage.getItem(k), KEY));
      expect(at > 0 && Math.abs(Date.now() - at) < 60_000, `the dismissal is not remembered (${at})`);
      await q.reload({ waitUntil: 'networkidle' }); await q.getByRole('heading', { level: 1 }).first().waitFor();
      expect(await notice(q).count() === 0, 'the notice is back after a reload');
      await studio(q);
      expect(await notice(q).count() === 0, 'the notice is back on the dashboard after dismissing');
      await q.evaluate((k) => localStorage.setItem(k, String(Date.now() - 31 * 24 * 60 * 60 * 1000)), KEY);
      await studio(q);
      await notice(q).waitFor({ timeout: 8000 });
      expect(!errors.length, `page errors after dismissing: ${errors.join('; ')}`);
      await c.close();
    }

    // 4. 저장소를 못 쓰는 브라우저: 그래도 그려지고, Got it은 이번만 닫는다
    {
      const { c, q, errors } = await open(PHONE);
      await c.addInitScript(() => {
        const deny = () => { throw new DOMException('storage is blocked', 'SecurityError'); };
        Object.defineProperty(Storage.prototype, 'getItem', { value: deny }); Object.defineProperty(Storage.prototype, 'setItem', { value: deny });
      });
      await studio(q);
      await notice(q).waitFor({ timeout: 8000 });
      await notice(q).getByRole('button', { name: 'Got it' }).tap();
      await notice(q).waitFor({ state: 'detached', timeout: 5000 });
      expect(!errors.length, `page errors without storage: ${errors.join('; ')}`);
      await c.close();
    }

    // 5. Esc로도 닫히고 같은 모양으로 기억된다
    {
      const { c, q, errors } = await open(PHONE);
      await studio(q);
      await notice(q).waitFor({ timeout: 8000 });
      await q.keyboard.press('Escape');
      await notice(q).waitFor({ state: 'detached', timeout: 5000 });
      const at = Number(await q.evaluate((k) => localStorage.getItem(k), KEY));
      expect(at > 0 && Math.abs(Date.now() - at) < 60_000, `Esc did not remember the dismissal (${at})`);
      expect(!errors.length, `page errors after Esc: ${errors.join('; ')}`);
      await c.close();
    }

    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
