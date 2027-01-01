// 작품 편집기 둘러보기 (SpotlightTour): 탭을 하나씩 비추며 설명 → 비추는 곳이 그 탭 위에 있다 · 단추 · ← → · Esc · 닫으면 포커스가 돌아온다 →
// 끝까지 가면 "Done" → 휴대폰(390)에서는 카드가 아래에 붙는다. E2E_TOUR_AUTO=1이면 새 계정의 첫 작품에서 저절로 열리고, 닫은 뒤엔 다시 안 열린다
import { finishWelcome } from '../lib.mjs';
export default {
  name: 'the work editor tour spotlights each tab in turn and can be skipped, replayed and used from the keyboard',
  tags: ['studio', 'tabs', 'a11y', 'mobile'],
  async run({ b, base, expect, ready, artifacts }) {
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/64-${n}.png` }); };
    const auto = process.env.E2E_TOUR_AUTO === '1';
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = ready(await ctx.newPage());
    const email = `e2e-tour-${Date.now()}@lefa.local`;
    await p.goto(`${base}/signup`);
    await p.fill('input[name=name]', 'Tour Tester'); await p.fill('input[name=email]', email); await p.fill('input[name=password]', 'testing-123');
    await p.getByText('I’m 14 or older').click(); await p.getByText('I agree to the Terms').click(); await p.click('button[type=submit]'); await finishWelcome(p); await p.waitForURL(/\/explore/);
    await p.goto(`${base}/studio/projects/new`);
    if (auto) { // 켜고 돌 때는 Studio 둘러보기(84)도 첫 방문에 저절로 열려 화면을 가린다 — 건너뛰고 이 시나리오의 둘러보기로 간다
      const studio = p.getByRole('dialog', { name: 'Studio tutorial' });
      await studio.waitFor({ timeout: 8000 }); await studio.getByRole('button', { name: 'Stop tutorial' }).click(); await studio.waitFor({ state: 'detached', timeout: 5000 });
    }
    await p.fill('input[name=title]', 'E2E Tour'); await p.selectOption('select[name=category]', 'Vehicles');
    await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/), p.getByRole('button', { name: 'Create work' }).click()]);
    const tour = p.getByRole('dialog', { name: 'Work editor tour' });
    const near = async (tab) => { // 비추는 곳이 그 탭을 감싸고 있다
      const hole = await p.locator('.lf-spot__hole').boundingBox(); const t = await p.locator(`#se-tab-${tab}`).boundingBox();
      return hole && t && Math.abs(hole.x - (t.x - 6)) < 3 && Math.abs(hole.y - (t.y - 6)) < 3 && Math.abs(hole.width - (t.width + 12)) < 3;
    };
    const open = () => p.getByRole('button', { name: 'Tour this page' });
    if (auto) {
      await tour.waitFor({ timeout: 8000 });
      expect(await tour.getByRole('button', { name: 'Next' }).evaluate((el) => el === document.activeElement), 'the focus did not move into the tour card');
      await tour.getByRole('button', { name: 'Skip tour' }).click(); await tour.waitFor({ state: 'detached' });
      await p.reload(); await p.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 20000 });
      await p.waitForTimeout(1500);
      expect(!(await tour.count()), 'the tour opened again after it was skipped');
    } else {
      expect(!(await tour.count()), 'the tour opened on its own although automatic opening is off');
    }

    // 단추로 연다: 1 of 7 · Overview → Next → Showcase (비추는 곳이 탭 위에)
    await open().click(); await tour.waitFor({ timeout: 5000 });
    expect((await tour.innerText()).includes('1 of 7') && (await tour.getByRole('heading', { name: 'Overview' }).count()) === 1, 'the first step is not Overview 1 of 7');
    await p.waitForTimeout(400); expect(await near('overview'), 'the spotlight is not on the Overview tab');
    await tour.getByRole('button', { name: 'Next' }).click();
    await tour.getByRole('heading', { name: 'Photos' }).waitFor(); await p.waitForTimeout(400);
    expect(await near('photos'), 'the spotlight did not move to the Photos tab');
    await shot(p, 'desktop');
    expect(await tour.getByRole('button', { name: 'Back', exact: true }).count() === 1, 'Back is missing on step 2');
    // 키보드: → 다음, ← 이전, Tab은 카드 안에서만 돈다
    await p.keyboard.press('ArrowRight'); await tour.getByRole('heading', { name: 'Log & posts' }).waitFor();
    await p.keyboard.press('ArrowLeft'); await tour.getByRole('heading', { name: 'Photos' }).waitFor();
    for (let i = 0; i < 6; i++) await p.keyboard.press('Tab');
    expect(await tour.evaluate((el) => el.contains(document.activeElement)), 'Tab moved the focus out of the tour card');
    // Esc로 닫으면 열었던 단추로 포커스가 돌아온다
    await p.keyboard.press('Escape'); await tour.waitFor({ state: 'detached' });
    expect(await open().evaluate((el) => el === document.activeElement), 'the focus did not return to the Tour button');

    // 끝까지: 7단계 · 마지막은 Done
    await open().click(); await tour.waitFor();
    for (let i = 0; i < 6; i++) await tour.getByRole('button', { name: 'Next' }).click();
    await tour.getByRole('heading', { name: 'Save changes' }).waitFor();
    expect((await tour.innerText()).includes('7 of 7'), 'the last step is not 7 of 7');
    await tour.getByRole('button', { name: 'Done' }).click(); await tour.waitFor({ state: 'detached' });

    // 휴대폰: 카드는 화면 아래에 붙고 비추는 탭도 보인다
    await p.setViewportSize({ width: 390, height: 780 });
    await open().click(); await tour.waitFor();
    await tour.getByRole('button', { name: 'Next' }).click(); await p.waitForTimeout(400);
    await shot(p, 'phone');
    const card = await tour.boundingBox(); const hole = await p.locator('.lf-spot__hole').boundingBox();
    expect(card && card.y + card.height <= 780 && card.x >= 0 && card.x + card.width <= 390, 'the tour card does not fit the phone screen');
    expect(hole && hole.x + hole.width > 0 && hole.x < 390, 'the highlighted tab is off screen on the phone');
    await p.keyboard.press('Escape');
    await ctx.close();
  },
};
