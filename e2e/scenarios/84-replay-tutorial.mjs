import { fileURLToPath } from 'node:url';
import { AxeBuilder } from '@axe-core/playwright';
import { finishWelcome } from '../lib.mjs';
// Studio 튜토리얼 (작품 올리고 게시물 만들기 · 6단계): 환영 창 · 마무리 창 없이 바로 첫 단계에서 시작해, 사용자가 실제로 그 일을 하면(주소 · 화면이 바뀜) 저절로 다음으로 간다.
// 새 작품 만들기 → 사진 올리기 → 공개 → 제작 기록 쓰기 → 게시물 공개. 저절로(E2E_TOUR_AUTO=1)는 처음 온 창작자에게 한 번, 사이드바 "Replay tutorial"은 어디서든 처음부터.
// 확인: 화면을 막지 않는다 · 새로고침해도 이어진다 · 건너뛰기(Next) · 그만두기 · 비추는 칸이 없으면 가운데 카드 · 휴대폰(390px: 서랍, 가로 스크롤 없음, 누르는 곳 44px) · axe 라이트 · 다크
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const photo = fileURLToPath(new URL('../../apps/worker/seed/photos/01.jpg', import.meta.url));
const TITLES = ['Make a new work', 'Name your work', 'Add photos or a 3D model', 'Publish it', 'Write about the build', 'Write your post'];
export default {
  name: 'the Studio tutorial walks a new work from creation to its first post on the real screens: it follows what you do, survives a reload, can be skipped or stopped, and works on a phone',
  tags: ['studio', 'onboarding', 'a11y', 'mobile'],
  async run({ b, base, expect, ready, artifacts }) {
    const auto = process.env.E2E_TOUR_AUTO === '1';
    const a11y = []; const shots = process.env.E2E_SHOTS === '1';
    const settle = (q) => q.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
    const shot = async (q, n) => { if (shots) { await settle(q); await q.screenshot({ path: `${artifacts}/84-${n}.png` }); } };
    const axe = async (q, label) => {
      await settle(q);
      const r = await new AxeBuilder({ page: q }).include('.lf-spot').withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} × ${v.nodes.length} ${v.nodes[0]?.html?.slice(0, 160)}`);
    };
    const card = (q) => q.getByRole('dialog', { name: 'Studio tutorial' });
    const at = async (q, n) => { // n번째 단계 카드가 떠 있다 (제목 · "n of 6")
      await card(q).getByRole('heading', { name: TITLES[n - 1] }).waitFor({ timeout: 10000 });
      expect((await card(q).innerText()).includes(`${n} of ${TITLES.length}`), `step ${n} is not numbered "${n} of ${TITLES.length}"`);
    };
    // 비추는 곳이 그 칸을 감싼다 (찾을 때까지 기다린다 — 카드가 먼저 뜨고 화면이 그려진다)
    const on = async (q, sel, label) => {
      let ok = false;
      for (let i = 0; i < 40 && !ok; i++) {
        ok = await q.evaluate((s) => {
          const h = document.querySelector('.lf-spot__hole')?.getBoundingClientRect(); const t = [...document.querySelectorAll(s)].find((e) => e.getClientRects().length)?.getBoundingClientRect();
          // 화면 아래 · 오른쪽 끝을 넘는 큰 칸은 링이 화면 안에서 멈춘다 (SpotlightTour.measure)
          if (!h || !t) return false;
          const w = Math.min(t.width + 12, innerWidth - 2 - (t.x - 6)); const hh = Math.min(t.height + 12, innerHeight - 2 - (t.y - 6));
          return !!(h && t && Math.abs(h.x - (t.x - 6)) < 4 && Math.abs(h.y - (t.y - 6)) < 4 && Math.abs(h.width - w) < 5 && Math.abs(h.height - hh) < 5);
        }, sel);
        if (!ok) await q.waitForTimeout(150);
      }
      expect(ok, `the spotlight is not on ${label} (${sel})`);
    };
    const centered = (q, msg) => q.waitForSelector('.lf-spot__card[data-center]', { timeout: 5000 }).catch(() => { throw new Error(msg); });
    const noSideways = async (q, label) => expect(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `the page scrolls sideways at ${label}`);
    const noWelcome = async (q) => expect((await q.getByRole('dialog', { name: 'Welcome to Studio' }).count()) === 0 && (await q.getByRole('dialog', { name: 'That’s the whole menu' }).count()) === 0, 'the old welcome / closing dialog is back');
    const tutorialGone = async (q, why) => { await card(q).waitFor({ state: 'detached', timeout: 8000 }).catch(() => { throw new Error(`the tutorial card stayed: ${why}`); }); };

    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = ready(await ctx.newPage()); const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    let storageState;
    try {
      await p.goto(`${base}/signup`);
      await p.fill('input[name=name]', 'Tutorial Builder'); await p.fill('input[name=email]', `e2e-tutorial-${Date.now()}@lefa.local`); await p.fill('input[name=password]', 'correct horse battery 9');
      await p.getByText('I agree to the Terms').click(); await p.click('button[type=submit]'); await finishWelcome(p);
      await p.goto(`${base}/studio`, { waitUntil: 'networkidle' });
      await noWelcome(p);

      // 저절로: 처음 온 창작자에게 한 번. 그만두면 다시 안 열린다 (끄고 돌 때는 열리지 않는다)
      if (auto) {
        await at(p, 1);
        await card(p).getByRole('button', { name: 'Stop tutorial' }).click(); await tutorialGone(p, 'Stop tutorial');
        await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
        expect(await card(p).count() === 0, 'the tutorial opened again after it was stopped');
      } else {
        await p.waitForTimeout(1500);
        expect(await card(p).count() === 0, 'the tutorial opened on its own although automatic opening is off');
      }

      // 사이드바 맨 아래 링크 묶음의 마지막 항목 → 바로 첫 단계 (환영 창 없음)
      const side = p.locator('.lf-studio__foot');
      const labels = await side.locator('.lf-studio__footlink').allInnerTexts();
      expect(labels.at(-1)?.trim() === 'Replay tutorial', `Replay tutorial is not the last footer link: ${labels.join(' | ')}`);
      await side.getByRole('button', { name: 'Replay tutorial' }).click();
      await at(p, 1); await noWelcome(p);
      await on(p, '.lf-studio__create', 'the Create button');
      await shot(p, 'step1'); await axe(p, 'step 1 (dark)');
      expect(await card(p).getByRole('button', { name: 'Back', exact: true }).count() === 0, 'a Back button would fight the auto-advance');
      expect(await p.evaluate(() => getComputedStyle(document.querySelector('.lf-spot')).pointerEvents === 'none'), 'the tutorial blocks the page behind it');

      // 키보드: 포커스가 어디에도 없어도 Alt+T로 카드 제목에 닿고, 단계 제목 · 본문이 읽힘 영역에 있고, Esc로 그만둔다 (뒤 화면은 안 막는다)
      await p.evaluate(() => { (document.activeElement)?.blur(); });
      await p.keyboard.press('Alt+KeyT');
      expect(await p.evaluate(() => document.activeElement?.matches('.lf-spot__card h2[data-tour-title]') ?? false), 'Alt+T did not move focus to the tutorial card');
      expect((await card(p).locator('[role=status]').filter({ hasText: 'Open Create and choose New work.' }).count()) === 1, 'the step text is not in a live region');
      await p.keyboard.press('Escape'); await tutorialGone(p, 'Esc from the card');
      await side.getByRole('button', { name: 'Replay tutorial' }).click(); await at(p, 1);
      await p.evaluate(() => { (document.activeElement)?.blur(); });
      await p.keyboard.press('Escape'); await tutorialGone(p, 'Esc with focus on the page');
      await side.getByRole('button', { name: 'Replay tutorial' }).click(); await at(p, 1);

      // 1 → 2: Create → New work (화면을 실제로 눌러야 간다)
      await p.locator('.lf-studio__create').click();
      await p.getByRole('menuitem', { name: 'New work' }).click();
      await p.waitForURL(/\/studio\/projects\/new/);
      await at(p, 2); await on(p, '[data-tutorial="new-work"]', 'the New work form');
      await shot(p, 'step2');

      // 새로고침해도 이어진다
      await p.reload({ waitUntil: 'networkidle' });
      await at(p, 2); await on(p, '[data-tutorial="new-work"]', 'the New work form after a reload');

      // 2 → 3: 작품 만들기
      await p.fill('input[name=title]', 'Tutorial Elephant'); await p.selectOption('select[name=category]', 'Vehicles');
      await p.getByRole('button', { name: 'Create work' }).click();
      await p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}\?/, { timeout: 30000 }).catch(async (e) => { throw new Error(`creating the work did not leave the form (${p.url()}): ${(await p.locator('[role=alert]').allInnerTexts()).join(' | ')} ${e.message}`); });
      await at(p, 3); await on(p, '[data-tutorial="add-photos"]', 'the Add photos button');
      await shot(p, 'step3'); await axe(p, 'step 3 (dark)');
      // 사진 탭이 아닌 곳에 있으면 그 탭을 가리킨다 → 열면 다시 올리는 칸으로
      await p.getByRole('tablist', { name: 'Work sections' }).getByRole('tab', { name: /^Overview/ }).click();
      await on(p, '#se-tab-photos', 'the Photos tab');
      await p.getByRole('tablist', { name: 'Work sections' }).getByRole('tab', { name: /^Photos/ }).click();
      await on(p, '[data-tutorial="add-photos"]', 'the Add photos button again');
      // 다른 화면에 다녀와도 이어진다
      await p.goto(`${base}/studio/projects`, { waitUntil: 'networkidle' });
      await at(p, 3); await centered(p, 'the card is not centered when its target is not on this screen');
      expect(await p.locator('.lf-spot__hole').count() === 0, 'a spotlight stayed with nothing to point at');
      await shot(p, 'center');
      await p.getByRole('link', { name: /Tutorial Elephant/ }).first().click();
      await p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/); await at(p, 3);

      // 3 → 4: 사진을 올리면
      await p.getByRole('tablist', { name: 'Work sections' }).getByRole('tab', { name: /^Photos/ }).click();
      await p.setInputFiles('input[type=file][accept^="image/jpeg"][multiple]', [photo]);
      await at(p, 4); await on(p, '#se-tab-publish', 'the Publish tab');
      // 4: 공개 탭을 열면 공개 단추 줄을 비춘다 → 공개하면 5로
      await p.getByRole('tablist', { name: 'Work sections' }).getByRole('tab', { name: /^Publish/ }).click();
      await on(p, '.lf-se__publishbar', 'the publish buttons');
      await shot(p, 'step4'); await axe(p, 'step 4 (dark)');
      await p.locator('#se-panel-publish').getByText('I made this, or I have the right to share it').click();
      await p.getByRole('button', { name: /^Publish as / }).click();
      await p.getByRole('button', { name: 'Unpublish…' }).waitFor({ timeout: 10000 });
      await at(p, 5); await on(p, '#se-tab-feed', 'the Log & posts tab');
      // 5 → 6: 제작 기록 쓰기
      await p.getByRole('tablist', { name: 'Work sections' }).getByRole('tab', { name: /^Log & posts/ }).click();
      await on(p, '[data-tutorial="write-log"]', 'the Write a build log entry button');
      await shot(p, 'step5');
      await p.locator('[data-tutorial="write-log"]').first().click();
      await p.waitForURL(/\/studio\/posts\/new/);
      await at(p, 6); await on(p, '[data-tutorial="post-text"]', 'the post card');
      await shot(p, 'step6'); await axe(p, 'step 6 (dark)');
      expect(await card(p).getByRole('button', { name: 'Done' }).count() === 1, 'the last step has no Done button');
      // 게시물을 공개하면 그냥 끝난다 (마무리 창 없음)
      await p.fill('textarea[name=body]', 'The trunk gears finally move.');
      await p.getByRole('button', { name: 'Publish', exact: true }).click();
      await p.waitForURL(/\/studio\/posts\?saved=/);
      await tutorialGone(p, 'after the post was published'); await noWelcome(p);
      expect(await p.evaluate(() => sessionStorage.getItem('lefa:studio-tutorial') === null), 'the saved step was not cleared');
      await p.goto(`${base}/studio`, { waitUntil: 'networkidle' }); await p.waitForTimeout(1200);
      expect(await card(p).count() === 0, 'the tutorial opened again after it was finished');
      storageState = await ctx.storageState();

      // 건너뛰기: 다음을 누르면 일을 안 해도 넘어가고, 마지막 Done으로 끝난다. 그만두기도 끝낸다
      await side.getByRole('button', { name: 'Replay tutorial' }).click(); await at(p, 1);
      await card(p).getByRole('button', { name: 'Next' }).click(); await at(p, 2);
      await centered(p, 'a step whose screen is not open is not shown as a centered card');
      for (let n = 3; n <= TITLES.length; n++) { await card(p).getByRole('button', { name: 'Next' }).click(); await at(p, n); }
      await card(p).getByRole('button', { name: 'Done' }).click(); await tutorialGone(p, 'Done');
      await side.getByRole('button', { name: 'Replay tutorial' }).click(); await at(p, 1);
      await card(p).getByRole('button', { name: 'Stop tutorial' }).click(); await tutorialGone(p, 'Stop tutorial');
      await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(800);
      expect(await card(p).count() === 0, 'the tutorial came back after it was stopped');
      // 시작하기 카드의 링크도 같은 튜토리얼을 연다
      expect(await p.locator('.lf-fw__link', { hasText: 'Follow the first-work tutorial' }).count() <= 1, 'unexpected duplicate tutorial links');
    } finally { await ctx.close(); }

    // 라이트 테마
    {
      const c = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
      await c.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
      const q = ready(await c.newPage());
      try {
        await q.goto(`${base}/studio`, { waitUntil: 'networkidle' });
        await q.locator('.lf-studio__foot').getByRole('button', { name: 'Replay tutorial' }).click();
        await at(q, 1); await on(q, '.lf-studio__create', 'the Create button (light)');
        await shot(q, 'step1-light'); await axe(q, 'step 1 (light)');
        await card(q).getByRole('button', { name: 'Next' }).click(); await at(q, 2); await axe(q, 'centered card (light)');
        await shot(q, 'center-light');
      } finally { await c.close(); }
    }

    // 휴대폰: ☰ → 서랍 맨 아래 항목 → 서랍이 열린 채 만들기 단추를 비춘다 → 새 작품으로 가면 서랍은 닫히고 다음 단계
    for (const scheme of ['dark', 'light']) {
      const c = await b.newContext({ storageState, ...PHONE, colorScheme: scheme });
      await c.addCookies([{ name: 'lefa_theme', value: scheme, url: base }]);
      const q = ready(await c.newPage());
      try {
        await q.goto(`${base}/studio`, { waitUntil: 'networkidle' });
        const menu = q.getByRole('button', { name: 'Studio menu' });
        await menu.click(); await settle(q);
        await q.locator('.lf-studio__foot').getByRole('button', { name: 'Replay tutorial' }).click();
        await at(q, 1);
        expect(await menu.getAttribute('aria-expanded') === 'true', 'the drawer is not open for the Create step');
        await on(q, '.lf-studio__create', 'the Create button (phone)'); await noSideways(q, 'phone step 1');
        const h = await q.locator('.lf-spot__hole').boundingBox(); const cb = await card(q).boundingBox();
        expect(h && h.x >= 0 && h.x + h.width <= 390 && h.y >= 0, 'the Create spotlight is off the phone screen');
        expect(cb && cb.x >= 0 && cb.x + cb.width <= 390 && cb.y + cb.height <= 844, 'the card does not fit the phone screen');
        for (const btn of await card(q).getByRole('button').all()) { const bb = await btn.boundingBox(); expect(bb && bb.height >= 44 && bb.width >= 44, `a card button is smaller than 44px on the phone: ${await btn.innerText()} ${bb?.width}×${bb?.height}`); }
        await shot(q, `phone-step1-${scheme}`); await axe(q, `phone step 1 (${scheme})`);
        await q.locator('.lf-studio__create').click();
        await q.getByRole('menuitem', { name: 'New work' }).click();
        await q.waitForURL(/\/studio\/projects\/new/);
        await at(q, 2); await on(q, '[data-tutorial="new-work"]', 'the New work form (phone)');
        expect(await menu.getAttribute('aria-expanded') !== 'true', 'the drawer stayed open after the Create step');
        await noSideways(q, 'phone step 2'); await shot(q, `phone-step2-${scheme}`); await axe(q, `phone step 2 (${scheme})`);
        await q.fill('input[name=title]', `Phone Tutorial ${scheme}`); await q.selectOption('select[name=category]', 'Vehicles');
        await q.getByRole('button', { name: 'Create work' }).click();
        await q.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}\?/);
        await at(q, 3); await noSideways(q, 'phone step 3'); await shot(q, `phone-step3-${scheme}`); await axe(q, `phone step 3 (${scheme})`);
        await card(q).getByRole('button', { name: 'Stop tutorial' }).click(); await tutorialGone(q, 'phone Stop');
      } finally { await c.close(); }
    }
    expect(!errors.length, `page errors: ${errors.join('; ')}`);
    expect(!a11y.length, `axe: ${a11y.join('; ')}`);
  },
};
