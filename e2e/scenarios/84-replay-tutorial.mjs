import { AxeBuilder } from '@axe-core/playwright';
import { finishWelcome } from '../lib.mjs';
// Studio 사이드바 맨 아래 "Replay tutorial" (S01 · SM02): 어느 Studio 화면에서든 30초 소개 창을 다시 연다.
// 큰 화면: 열기 → Next로 2쪽 → Close · Esc로 닫기, 다른 Studio 화면에서도 열림, axe(라이트 · 다크). 휴대폰(390px): ☰ → 항목 → 서랍은 닫히고 창이 열림, 가로 스크롤 없음
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
export default {
  name: 'the Studio sidebar can replay the 30-second tutorial from any Studio screen, on desktop and phone',
  tags: ['studio', 'onboarding', 'a11y', 'mobile'],
  async run({ b, base, expect, ready }) {
    const a11y = [];
    const settle = (q) => q.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
    const axe = async (q, label) => {
      await settle(q);
      const r = await new AxeBuilder({ page: q }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} × ${v.nodes.length}`);
    };
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = ready(await ctx.newPage()); const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    let storageState;
    try {
      await p.goto(`${base}/signup`);
      await p.fill('input[name=name]', 'Replay Builder'); await p.fill('input[name=email]', `e2e-replay-${Date.now()}@lefa.local`); await p.fill('input[name=password]', 'correct horse battery 9');
      await p.getByText('I agree to the Terms').click(); await p.click('button[type=submit]'); await finishWelcome(p);
      storageState = await ctx.storageState();
      await p.goto(`${base}/studio`, { waitUntil: 'networkidle' });

      // 큰 화면: 사이드바 맨 아래 링크 묶음의 마지막 항목
      const side = p.locator('.lf-studio__foot');
      const btn = side.getByRole('button', { name: 'Replay tutorial' });
      expect(await btn.count() === 1, 'no Replay tutorial button at the bottom of the sidebar');
      const labels = await side.locator('.lf-studio__footlink').allInnerTexts();
      expect(labels.at(-1)?.trim() === 'Replay tutorial', `Replay tutorial is not the last footer link: ${labels.join(' | ')}`);
      const dlg = p.getByRole('dialog', { name: 'Studio in 30 seconds' });
      expect(await dlg.count() === 0, 'the tutorial is open before anyone asked');
      await btn.click(); await dlg.waitFor({ timeout: 5000 });
      expect((await dlg.innerText()).includes('1 / 4'), 'the tutorial does not start at page 1');
      await axe(p, 'dialog (dark)');
      await dlg.getByRole('button', { name: 'Next' }).click();
      expect((await dlg.innerText()).includes('2 / 4'), 'Next did not move to page 2');
      await dlg.getByRole('button', { name: 'Close' }).last().click(); await dlg.waitFor({ state: 'detached', timeout: 5000 });
      // 닫았다 다시 열면 처음부터
      await btn.click(); await dlg.waitFor({ timeout: 5000 });
      expect((await dlg.innerText()).includes('1 / 4'), 'replaying did not start from page 1');
      await p.keyboard.press('Escape'); await dlg.waitFor({ state: 'detached', timeout: 5000 });
      // 다른 Studio 화면에서도
      await p.goto(`${base}/studio/projects`, { waitUntil: 'networkidle' });
      await p.locator('.lf-studio__foot').getByRole('button', { name: 'Replay tutorial' }).click();
      await p.getByRole('dialog', { name: 'Studio in 30 seconds' }).waitFor({ timeout: 5000 });
      await p.keyboard.press('Escape'); await p.getByRole('dialog', { name: 'Studio in 30 seconds' }).waitFor({ state: 'detached', timeout: 5000 });
    } finally { await ctx.close(); }

    // 라이트 테마
    {
      const c = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
      await c.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
      const q = ready(await c.newPage());
      try {
        await q.goto(`${base}/studio`, { waitUntil: 'networkidle' });
        await q.locator('.lf-studio__foot').getByRole('button', { name: 'Replay tutorial' }).click();
        await q.getByRole('dialog', { name: 'Studio in 30 seconds' }).waitFor({ timeout: 5000 });
        await axe(q, 'dialog (light)');
      } finally { await c.close(); }
    }

    // 휴대폰: ☰ → 서랍 맨 아래 항목 → 서랍은 닫히고 창이 열린다
    {
      const c = await b.newContext({ storageState, ...PHONE });
      const q = ready(await c.newPage());
      try {
        await q.goto(`${base}/studio`, { waitUntil: 'networkidle' });
        const menu = q.getByRole('button', { name: 'Studio menu' });
        await menu.click(); await settle(q);
        const item = q.locator('.lf-studio__foot').getByRole('button', { name: 'Replay tutorial' });
        await item.waitFor({ state: 'visible', timeout: 5000 });
        await item.click();
        const dlg = q.getByRole('dialog', { name: 'Studio in 30 seconds' });
        await dlg.waitFor({ timeout: 5000 });
        expect(await menu.getAttribute('aria-expanded') !== 'true', 'the drawer stayed open behind the tutorial');
        expect(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the phone page scrolls sideways with the tutorial open');
        const box = await dlg.boundingBox();
        expect(box && box.x >= 0 && box.x + box.width <= 390, 'the tutorial does not fit a 390px screen');
        await dlg.getByRole('button', { name: 'Close' }).last().click(); await dlg.waitFor({ state: 'detached', timeout: 5000 });
      } finally { await c.close(); }
    }
    expect(!errors.length, `page errors: ${errors.join('; ')}`);
    expect(!a11y.length, `axe: ${a11y.join('; ')}`);
  },
};
