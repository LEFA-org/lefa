import { editorTab, finishWelcome } from '../lib.mjs';
// 처음 보는 사람의 Studio: 시작하기 카드(0/5)와 소개 · 숫자 카드는 접힘 → 프로젝트를 만들면 1/5 → 예시 프로젝트는 세지 않음 → 접고 사이드바에서 다시 열기 · 30초 소개
export default {
  name: 'a first-time Studio visitor gets a getting-started card, a sample project and a short tour',
  tags: ['studio', 'onboarding'],
  async run({ b, base, expect, artifacts, ready }) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = ready(await ctx.newPage());
    const shot = async (name) => { if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/41-${name}.png`, fullPage: true }); };
    try {
      await p.goto(`${base}/signup`);
      await p.fill('input[name=name]', 'Tutorial Builder'); await p.fill('input[name=email]', `e2e-gs-${Date.now()}@lefa.local`); await p.fill('input[name=password]', 'correct horse battery 9');
      await p.getByText('I agree to the Terms').click(); await p.click('button[type=submit]'); await finishWelcome(p);
      await p.goto(`${base}/studio`, { waitUntil: 'networkidle' });

      // 시작하기 카드: 0/5, 소개, 숫자 카드는 접혀 있다
      const card = p.getByRole('region', { name: 'Getting started' });
      await card.waitFor({ timeout: 10000 });
      expect(await card.getByText('0/5').count() === 1, 'the card does not start at 0/5');
      expect(await card.getByText('1. Make your first project').count() === 1, 'step 1 is missing');
      expect(await card.getByRole('region', { name: 'What is Studio?' }).count() === 1, 'the first visit shows no short intro');
      expect(await p.getByText('Open feedback').count() === 0, 'the empty dashboard numbers are shown to a brand-new account');
      // 이어서 작업하기는 오른쪽 패널이 접혀 있는 동안 가로로 끝까지
      const cw = await p.getByRole('region', { name: 'Continue working' }).boundingBox(), mw = await p.locator('main').boundingBox();
      expect(cw && mw && cw.width > mw.width * 0.85, `the Continue working panel is only ${cw && mw ? Math.round((cw.width / mw.width) * 100) : '?'}% of the width`);
      await shot('start');
      await card.getByRole('button', { name: 'Got it' }).click();
      await card.getByRole('region', { name: 'What is Studio?' }).waitFor({ state: 'detached', timeout: 8000 });

      // 프로젝트를 만들면 1/5
      await card.getByRole('link', { name: 'New project' }).first().click();
      await p.waitForURL(/\/studio\/projects\/new/);
      await p.fill('input[name=title]', 'First tutorial build'); await p.selectOption('select[name=category]', 'Castle');
      await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/), p.getByRole('button', { name: 'Create project' }).click()]);
      // 공개 전 확인 목록 (Publish 탭 — 빠진 것이 있으면 탭에 표시)
      expect(await p.getByRole('tab', { name: 'Publish · Needs attention' }).count() === 1, 'the Publish tab does not say the checklist needs attention');
      await editorTab(p, 'Publish');
      await p.getByRole('list', { name: 'Before you publish' }).waitFor({ timeout: 8000 });
      expect(await p.getByRole('list', { name: 'Before you publish' }).locator('li[data-ok]').count() === 2, 'the publish checklist should have a title and a category done');
      await p.goto(`${base}/studio`, { waitUntil: 'networkidle' });
      expect(await p.getByRole('region', { name: 'Getting started' }).getByText('1/5').count() === 1, 'the card did not move to 1/5 after making a project');

      // 예시 프로젝트: 둘러보게 열어 주고, 진행에는 세지 않는다
      await p.getByRole('button', { name: 'Look around a sample project' }).click();
      await p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/, { timeout: 15000 });
      await p.getByText('This is a sample project').waitFor({ timeout: 8000 });
      await p.goto(`${base}/studio`, { waitUntil: 'networkidle' });
      expect(await p.getByRole('region', { name: 'Getting started' }).getByText('1/5').count() === 1, 'the sample project counted as a step');
      expect(await p.getByRole('button', { name: 'Open the sample project' }).count() === 1, 'the card does not offer to reopen the sample');

      // 접기 → 숫자 카드가 돌아오고 사이드바에 진행이 남는다 → 사이드바로 다시 열기
      await p.getByRole('button', { name: 'Hide getting started' }).click();
      await p.getByRole('region', { name: 'Getting started' }).waitFor({ state: 'detached', timeout: 8000 });
      await p.getByText('Open feedback').first().waitFor({ timeout: 8000 });
      const side = p.getByRole('link', { name: /Getting started/ });
      expect((await side.innerText()).includes('1/5'), 'the sidebar does not show the progress');
      await side.click();
      await p.getByRole('region', { name: 'Getting started' }).waitFor({ timeout: 8000 });

      // 30초 소개 (다시 보기)
      await p.getByRole('button', { name: 'Studio tour' }).click();
      const dlg = p.getByRole('dialog', { name: 'Studio in 30 seconds' });
      await dlg.waitFor({ timeout: 5000 });
      await shot('tour');
      for (let i = 0; i < 3; i++) await dlg.getByRole('button', { name: 'Next' }).click();
      await dlg.getByRole('button', { name: 'Done' }).click();
      await dlg.waitFor({ state: 'detached', timeout: 5000 });
    } finally { await ctx.close(); }
  },
};
