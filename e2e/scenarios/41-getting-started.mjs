import { fileURLToPath } from 'node:url';
import { editorTab, finishWelcome, openPublishCheck, backToEditor } from '../lib.mjs';
const photo = fileURLToPath(new URL('../../apps/worker/seed/photos/00.jpg', import.meta.url));
// 처음 보는 사람의 Studio (D1 · S01): 첫 작품 안내(세 단계 · 세 길 · 공개 작품 예시) · 숫자 카드는 없음 → 사진을 넣으면 2단계 → 예시 작품은 세지 않음 → 접고 머리에서 다시 열기 · Studio 둘러보기
export default {
  name: 'a first-time Studio visitor gets the first-work panel, a sample work and a short tour',
  tags: ['studio', 'onboarding'],
  async run({ b, base, expect, artifacts, ready }) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = ready(await ctx.newPage());
    const shot = async (name) => { if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/41-${name}.png`, fullPage: true }); };
    try {
      await p.goto(`${base}/signup`);
      await p.fill('input[name=name]', 'Tutorial Builder'); await p.fill('input[name=email]', `e2e-gs-${Date.now()}@lefa.local`); await p.fill('input[name=password]', 'correct horse battery 9');
      await p.getByText('I’m 14 or older').click(); await p.getByText('I agree to the Terms').click(); await p.click('button[type=submit]'); await finishWelcome(p);
      await p.goto(`${base}/studio`, { waitUntil: 'networkidle' });

      // 첫 화면 (D1 · S01): "Your first work" — 1단계(올리기)부터, 시작하는 세 길, 다른 사람의 공개 작품 예시. 숫자 카드는 아직 없다
      await p.getByRole('heading', { name: 'Welcome, Tutorial' }).waitFor({ timeout: 10000 });
      const card = p.getByRole('region', { name: 'Getting started' });
      const step = async () => (await card.locator('[aria-current="step"]').innerText()).trim();
      expect(await card.getByRole('heading', { name: 'Your first work' }).count() === 1, 'the first-work panel has no heading');
      expect((await step()).includes('Add your build'), `the first step is ${await step()}`);
      for (const l of ['Upload 3D file', 'Add photos', 'Choose a source']) expect(await card.getByRole('link', { name: l }).count() === 1, `no ${l} card`);
      expect(await p.getByRole('region', { name: 'What visitors will see' }).locator('a[href^="/projects/"]').count() > 0, 'no sample of a public work');
      expect(await p.getByText('Unresolved feedback').count() === 0, 'the empty dashboard numbers are shown to a brand-new account');
      expect(!(await p.getByRole('navigation', { name: 'Studio' }).getByRole('link', { name: /Import|Getting started/ }).count()), 'Import or Getting started is still in the sidebar');
      await shot('start');
      // 이어 갈 초안이 없으면 두 버튼 모두 새 작품 만들기로 (QA P1: 초안이 생기면 둘 다 그 초안으로 — 아래)
      expect(await card.getByRole('link', { name: 'Upload 3D file' }).getAttribute('href') === '/studio/projects/new?model=1', 'Upload 3D file does not start a new work when there is no draft');
      expect(await card.getByRole('link', { name: 'Add photos' }).getAttribute('href') === '/studio/projects/new', 'Add photos does not start a new work when there is no draft');

      // 사진부터: 새 작품 → 제목 · 분류 → 사진 한 장이면 1단계 끝
      await card.getByRole('link', { name: 'Add photos' }).click();
      await p.waitForURL(/\/studio\/projects\/new/);
      await p.fill('input[name=title]', 'First tutorial build'); await p.selectOption('select[name=category]', 'Castle');
      await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/), p.getByRole('button', { name: 'Create work' }).click()]);
      // 공개 전 확인 목록 (Publish 탭 — 빠진 것이 있으면 탭에 표시)
      await p.getByRole('tab', { name: 'Publish · Needs attention' }).waitFor({ timeout: 8000 }); // 빠진 것(표지)이 있으면 Publish 탭에 표시
      await editorTab(p, 'Publish');
      await p.getByRole('list', { name: 'Before you publish' }).waitFor({ timeout: 8000 });
      expect(await p.getByRole('list', { name: 'Before you publish' }).locator('li[data-ok]').count() === 2, 'the publish checklist should have a title and a category done');
      if (process.env.E2E_CREATOR_SPACE === '0') expect(await p.getByRole('button', { name: 'Publish as Public' }).isDisabled(), 'publishing is allowed without a photo, a model or the rights');
      else { // 작업실: 게시는 게시 확인 화면에서
        const work = await openPublishCheck(p);
        expect(await p.locator('.lf-pub__bar').getByRole('button', { name: 'Publish', exact: true }).isDisabled(), 'publishing is allowed without a photo, a model or the rights');
        await backToEditor(p, work);
      }
      await p.goto(`${base}/studio`, { waitUntil: 'networkidle' });
      expect((await step()).includes('Add your build'), 'a project without photos or a model finished the first step');
      // 초안이 생겼다: 두 버튼이 같은 초안의 사진·3D(Showcase) 탭을 이어 간다 (사진도 3D 파일도 거기서 올린다) — 새 작품을 또 만들지 않는다
      const draftId = (await card.getByRole('link', { name: 'Add photos' }).getAttribute('href'))?.match(/^\/studio\/projects\/([0-9a-f-]{36})\?tab=showcase$/)?.[1];
      expect(!!draftId, `Add photos does not continue the draft: ${await card.getByRole('link', { name: 'Add photos' }).getAttribute('href')}`);
      expect(await card.getByRole('link', { name: 'Upload 3D file' }).getAttribute('href') === `/studio/projects/${draftId}?tab=showcase`, `Upload 3D file does not continue the same draft: ${await card.getByRole('link', { name: 'Upload 3D file' }).getAttribute('href')}`);
      await card.getByRole('link', { name: 'Upload 3D file' }).click();
      await p.waitForURL(new RegExp(`/studio/projects/${draftId}\\?tab=showcase`));
      await p.getByRole('tab', { name: /^(Photos|3D model)/ }).and(p.locator('[aria-selected="true"]')).waitFor({ timeout: 8000 });
      await p.goto(`${base}/studio/projects`, { waitUntil: 'networkidle' });
      expect(await p.locator('tbody tr').count() === 1, `Upload 3D file made another work (${await p.locator('tbody tr').count()} rows)`);
      await p.getByRole('link', { name: /First tutorial build/ }).first().click();
      await p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/);
      await p.setInputFiles('input[type=file][accept^="image/jpeg"][multiple]', photo);
      await p.locator('.lf-sc__row[data-cover]').waitFor({ state: 'attached', timeout: 10000 }); // 사진·3D 탭의 표지 줄 (어느 탭에 있든)
      await p.goto(`${base}/studio`, { waitUntil: 'networkidle' });
      expect((await step()).includes('Check the preview'), `after a photo the step is ${await step()}`);
      expect(await card.getByRole('link', { name: 'Go to Publish' }).count() === 1, 'the second step does not lead to Publish');

      // 예시 작품: 둘러보게 열어 주고, 진행에는 세지 않는다
      await p.getByRole('button', { name: 'Look around a sample work first' }).click();
      await p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/, { timeout: 15000 });
      await p.getByText('This is a sample work').waitFor({ timeout: 8000 });
      await p.goto(`${base}/studio`, { waitUntil: 'networkidle' });
      expect((await step()).includes('Check the preview'), 'the sample project changed the steps');
      expect(await p.getByRole('button', { name: 'Open the sample work' }).count() === 1, 'the panel does not offer to reopen the sample');

      // 접기 → 숫자 카드가 돌아온다 → 머리의 "Your first work"로 다시 열기
      await p.getByRole('button', { name: 'Hide getting started' }).click();
      await p.getByRole('region', { name: 'Getting started' }).waitFor({ state: 'detached', timeout: 8000 });
      await p.getByText('Unresolved feedback').first().waitFor({ timeout: 8000 });
      await p.getByRole('link', { name: 'Your first work' }).click();
      await p.getByRole('region', { name: 'Getting started' }).waitFor({ timeout: 8000 });

      // Studio 튜토리얼 (다시 보기): 환영 창 없이 첫 단계 카드가 바로 뜬다 → 그만두기 (자세한 확인은 84 시나리오)
      await p.getByRole('button', { name: 'Follow the first-work tutorial' }).click();
      const tutorial = p.getByRole('dialog', { name: 'Studio tutorial' });
      await tutorial.waitFor({ timeout: 5000 });
      expect(await tutorial.getByRole('heading', { name: 'Make a new work' }).count() === 1, 'the tutorial does not start at its first step');
      await shot('tour');
      await tutorial.getByRole('button', { name: 'Stop tutorial' }).click();
      await tutorial.waitFor({ state: 'detached', timeout: 5000 });
    } finally { await ctx.close(); }
  },
};
