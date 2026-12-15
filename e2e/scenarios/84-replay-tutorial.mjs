import { AxeBuilder } from '@axe-core/playwright';
import { finishWelcome } from '../lib.mjs';
// Studio 둘러보기 (D7 · T01–T05 · TM01): 사이드바 메뉴를 차례로 비추며 그 화면으로 옮겨 간다. 처음 온 창작자에게는 한 번 저절로 열리고(E2E_TOUR_AUTO=1),
// 사이드바 맨 아래 "Replay tutorial"로 어느 Studio 화면에서든 다시 연다.
// 큰 화면: 환영 창 → 메뉴 단계마다 비추는 곳이 그 메뉴 위에 있고 화면이 그 메뉴의 것으로 바뀐다 · Back · 마무리 창 · Esc · axe(라이트 · 다크). 휴대폰(390px): 서랍이 열린 채 끝까지, 가로 스크롤 없음
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const PATH = { Dashboard: '/studio', Works: '/studio/projects', 'Media Lab': '/studio/media', Portfolio: '/studio/portfolio', Analytics: '/studio/stats', Posts: '/studio/posts', Feedback: '/studio/feedback', 'Instruction reports': '/studio/instruction-reports' };
export default {
  name: 'the Studio tour walks the sidebar menu one item at a time, opens on its own for a new creator, and can be replayed from any Studio screen, on desktop and phone',
  tags: ['studio', 'onboarding', 'a11y', 'mobile'],
  async run({ b, base, expect, ready }) {
    const auto = process.env.E2E_TOUR_AUTO === '1';
    const a11y = [];
    const settle = (q) => q.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
    // 둘러보기 창만 잰다 (뒤의 화면은 각자의 시나리오가 잰다)
    const axe = async (q, label) => {
      await settle(q);
      const r = await new AxeBuilder({ page: q }).include(label.startsWith('tour card') ? '.lf-spot' : '[role="dialog"]').withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} × ${v.nodes.length} ${v.nodes[0]?.html?.slice(0, 160)}`);
    };
    const welcome = (q) => q.getByRole('dialog', { name: 'Welcome to Studio' });
    const card = (q) => q.getByRole('dialog', { name: 'Studio tour' });
    const finish = (q) => q.getByRole('dialog', { name: 'That’s the whole menu' });
    const near = async (q, sel) => { // 비추는 곳이 그 메뉴를 감싸고 있다
      const h = await q.locator('.lf-spot__hole').boundingBox(); const t = await q.locator(sel).first().boundingBox();
      return !!(h && t && Math.abs(h.x - (t.x - 6)) < 3 && Math.abs(h.y - (t.y - 6)) < 3 && Math.abs(h.width - (t.width + 12)) < 3 && Math.abs(h.height - (t.height + 12)) < 3);
    };
    const sel = (title) => (title === 'Create' ? '.lf-studio__create' : `.lf-studio__nav a[href="${PATH[title]}"]`);
    // 환영 창에서 마무리 창까지: 단계마다 제목 · 번호 · 비추는 곳 · 화면 이동을 확인한다
    const walk = async (q, { phone = false } = {}) => {
      await welcome(q).waitFor({ timeout: 8000 });
      const total = Number(/(\d+) steps/.exec(await welcome(q).innerText())?.[1]);
      expect(total >= 10, `the welcome says ${total} steps`);
      await welcome(q).getByRole('button', { name: 'Start tour' }).click();
      const seen = [];
      for (let n = 2; n < total; n++) {
        await card(q).waitFor({ timeout: 8000 });
        const title = (await card(q).getByRole('heading').first().innerText()).trim(); seen.push(title);
        expect((await card(q).innerText()).includes(`${n} of ${total}`), `step ${n} is not numbered "${n} of ${total}" (${title})`);
        if (PATH[title]) { await q.waitForURL((u) => u.pathname === PATH[title], { timeout: 8000 }); }
        await settle(q);
        expect(await near(q, sel(title)), `the spotlight is not on the ${title} menu item`);
        if (PATH[title]) expect(await q.locator(sel(title)).first().getAttribute('aria-current') === 'page', `${title} is not the current page behind the tour`);
        if (phone) {
          const h = await q.locator('.lf-spot__hole').boundingBox(); const c = await card(q).boundingBox();
          expect(h && h.x >= 0 && h.x + h.width <= 390 && h.y >= 0, `the ${title} spotlight is off the phone screen`);
          expect(c && c.x >= 0 && c.x + c.width <= 390 && c.y + c.height <= 844 && (c.y >= h.y + h.height - 1), `the ${title} card covers the spotlight or leaves the phone screen`);
          expect(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `the phone page scrolls sideways at ${title}`);
        }
        if (n === 4) { // Back: 한 단계 앞으로 (그 화면으로 돌아간다)
          await card(q).getByRole('button', { name: 'Back' }).click(); await settle(q);
          expect((await card(q).getByRole('heading').first().innerText()).trim() === seen[n - 3], 'Back did not return to the previous step');
          await card(q).getByRole('button', { name: 'Next' }).click(); await settle(q);
          expect((await card(q).getByRole('heading').first().innerText()).trim() === title, 'Next after Back did not come back to the same step');
        }
        await card(q).getByRole('button', { name: 'Next' }).click();
      }
      await finish(q).waitFor({ timeout: 8000 });
      expect((await finish(q).innerText()).includes(`${total} of ${total}`), 'the closing dialog is not numbered last');
      expect(await q.locator('.lf-spot').count() === 0, 'the spotlight stayed behind the closing dialog');
      return { seen, total, close: async () => { await finish(q).getByRole('button', { name: 'Done' }).click(); await finish(q).waitFor({ state: 'detached', timeout: 5000 }); } };
    };

    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = ready(await ctx.newPage()); const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    let storageState;
    try {
      await p.goto(`${base}/signup`);
      await p.fill('input[name=name]', 'Replay Builder'); await p.fill('input[name=email]', `e2e-replay-${Date.now()}@lefa.local`); await p.fill('input[name=password]', 'correct horse battery 9');
      await p.getByText('I agree to the Terms').click(); await p.click('button[type=submit]'); await finishWelcome(p);
      await p.goto(`${base}/studio`, { waitUntil: 'networkidle' });

      // 저절로: 처음 온 창작자에게 한 번. 건너뛰면 다시 안 열린다 (끄고 돌 때는 열리지 않는다)
      if (auto) {
        await welcome(p).waitFor({ timeout: 8000 });
        await axe(p, 'welcome (dark)');
        await welcome(p).getByRole('button', { name: 'Skip tour' }).click(); await welcome(p).waitFor({ state: 'detached', timeout: 5000 });
        await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
        expect(await welcome(p).count() === 0, 'the tour opened again after it was skipped');
      } else {
        await p.waitForTimeout(1500);
        expect(await welcome(p).count() === 0, 'the tour opened on its own although automatic opening is off');
      }
      storageState = await ctx.storageState();

      // 큰 화면: 사이드바 맨 아래 링크 묶음의 마지막 항목
      const side = p.locator('.lf-studio__foot');
      const btn = side.getByRole('button', { name: 'Replay tutorial' });
      expect(await btn.count() === 1, 'no Replay tutorial button at the bottom of the sidebar');
      const labels = await side.locator('.lf-studio__footlink').allInnerTexts();
      expect(labels.at(-1)?.trim() === 'Replay tutorial', `Replay tutorial is not the last footer link: ${labels.join(' | ')}`);
      await btn.click(); await welcome(p).waitFor({ timeout: 5000 });
      expect((await welcome(p).innerText()).includes('A quick walk through the menu'), 'the welcome dialog has no intro');
      await axe(p, 'welcome (dark)');
      await p.keyboard.press('Escape'); await welcome(p).waitFor({ state: 'detached', timeout: 5000 });

      // 끝까지: 메뉴를 차례로, 각 메뉴의 화면으로
      await btn.click();
      const w = await walk(p);
      expect(w.seen[0] === 'Create' && w.seen.at(-1) === 'Instruction reports', `the steps are not Create … Instruction reports: ${w.seen.join(' > ')}`);
      expect(new Set(w.seen).size === w.seen.length && w.seen.length === w.total - 2, `unexpected step list: ${w.seen.join(' > ')}`);
      await axe(p, 'closing dialog (dark)');
      await w.close();
      expect(await p.locator('.lf-spot').count() === 0, 'the spotlight is still on after Done');

      // Esc는 어느 단계에서든 닫는다 · 다른 Studio 화면에서도 열림
      await p.goto(`${base}/studio/projects`, { waitUntil: 'networkidle' });
      await p.locator('.lf-studio__foot').getByRole('button', { name: 'Replay tutorial' }).click();
      await welcome(p).getByRole('button', { name: 'Start tour' }).click(); await card(p).waitFor({ timeout: 5000 });
      await axe(p, 'tour card (dark)');
      const ae = await p.evaluate(() => { const e = document.activeElement; return `${e?.tagName}.${e?.className} ${e?.textContent?.slice(0, 30)} inCard=${!!e?.closest('.lf-spot__card')}`; });
      await p.keyboard.press('Escape'); await card(p).waitFor({ state: 'detached', timeout: 5000 }).catch(() => { throw new Error(`Esc did not close the tour; focus was on ${ae}`); });
      expect(await finish(p).count() === 0 && await welcome(p).count() === 0, 'a dialog stayed open after Esc');
    } finally { await ctx.close(); }

    // 라이트 테마
    {
      const c = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
      await c.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
      const q = ready(await c.newPage());
      try {
        await q.goto(`${base}/studio`, { waitUntil: 'networkidle' });
        await q.locator('.lf-studio__foot').getByRole('button', { name: 'Replay tutorial' }).click();
        await welcome(q).waitFor({ timeout: 5000 });
        await axe(q, 'welcome (light)');
        await welcome(q).getByRole('button', { name: 'Start tour' }).click(); await card(q).waitFor({ timeout: 5000 });
        await axe(q, 'tour card (light)');
      } finally { await c.close(); }
    }

    // 휴대폰: ☰ → 서랍 맨 아래 항목 → 서랍은 닫히고 환영 창이 열린다 → 시작하면 서랍이 열린 채 메뉴를 차례로 → 끝나면 서랍이 닫힌다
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
        await welcome(q).waitFor({ timeout: 5000 });
        expect(await menu.getAttribute('aria-expanded') !== 'true', 'the drawer stayed open behind the welcome dialog');
        expect(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the phone page scrolls sideways with the welcome open');
        const box = await welcome(q).boundingBox();
        expect(box && box.x >= 0 && box.x + box.width <= 390, 'the welcome does not fit a 390px screen');
        const w = await walk(q, { phone: true });
        const fb = await finish(q).boundingBox();
        expect(fb && fb.x >= 0 && fb.x + fb.width <= 390, 'the closing dialog does not fit a 390px screen');
        await w.close(); await settle(q);
        expect(await menu.getAttribute('aria-expanded') !== 'true', 'the drawer stayed open after the tour');
      } finally { await c.close(); }
    }
    expect(!errors.length, `page errors: ${errors.join('; ')}`);
    expect(!a11y.length, `axe: ${a11y.join('; ')}`);
  },
};
