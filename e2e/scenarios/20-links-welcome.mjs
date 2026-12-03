import { finishWelcome, uniqueHandle } from '../lib.mjs';
// 06-23 · 06-22 · 따로 만든 계정으로: 가입 직후 가져오기 안내(Not now → 다시 안 보임) → 링크 하나(내부 주소 거절 → 유튜브 → 새 초안) → 누를 때만 플레이어
export default {
  name: 'a new account can skip the import hint, and link a video without copying it',
  tags: ['import', 'onboarding'],
  async run({ b, base, expect, artifacts, ready }) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = ready(await ctx.newPage());
    const shot = async (name) => { if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/20-${name}.png`, fullPage: true }); };
    try {
      await p.goto(`${base}/signup`);
      await p.fill('input[name=name]', 'Robin Builder'); await p.fill('input[name=handle]', uniqueHandle()); await p.fill('input[name=email]', `e2e-welcome-${Date.now()}@lefa.local`); await p.fill('input[name=password]', 'testing-123');
      await p.getByText('I agree to the Terms').click();
      await p.click('button[type=submit]'); await finishWelcome(p); await p.waitForURL(/\/explore/);

      // 가입 직후: 건너뛸 수 있는 안내
      const welcome = p.getByRole('region', { name: 'Welcome' });
      await welcome.getByText('Welcome to Lefa, Robin').waitFor({ timeout: 5000 });
      await shot('welcome');
      await welcome.getByRole('button', { name: 'Not now' }).click();
      await welcome.waitFor({ state: 'detached', timeout: 5000 });
      await p.reload({ waitUntil: 'networkidle' });
      expect(!(await p.getByRole('region', { name: 'Welcome' }).count()), 'the welcome hint came back after Not now');

      // 링크 하나: 외부 링크 → 내부 주소는 거절
      await p.goto(`${base}/studio/import/new`, { waitUntil: 'networkidle' });
      await p.getByRole('button', { name: /External link/ }).click();
      await p.getByRole('link', { name: 'Continue' }).click();
      await p.waitForURL(/\/studio\/import\/link/);
      await p.fill('input[type=url]', 'http://192.168.0.10/admin');
      await p.getByRole('button', { name: 'Check link' }).click();
      await p.getByText('This address is on a private network, so it can’t be added.').waitFor({ timeout: 10000 });

      // Rebrickable MOC: 페이지를 요청하지 않고 주소에서 이름을 만든다 · 부품 목록은 CSV로 가져오라고 안내 (06-21)
      await p.fill('input[type=url]', 'https://rebrickable.com/mocs/MOC-79165/some-designer/my-castle-keep/');
      await p.getByRole('button', { name: 'Check link' }).click();
      const rb = p.getByRole('region', { name: 'Link preview' });
      await rb.getByText('My Castle Keep · MOC-79165').waitFor({ timeout: 10000 });
      const note = p.getByText('Want its parts too?').locator('xpath=ancestor::*[contains(., "download its parts list as a CSV")][1]');
      expect(await note.count() > 0, 'a Rebrickable link does not explain how to bring its parts');
      expect(await p.getByRole('link', { name: 'Open My parts' }).getAttribute('href') === '/library', 'the note does not lead to My parts');
      await shot('rebrickable');

      // 유튜브 → 새 초안 (작품이 없으니 새 초안이 기본)
      await p.fill('input[type=url]', 'https://youtu.be/dQw4w9WgXcQ?si=e2e');
      await p.getByRole('button', { name: 'Check link' }).click();
      const preview = p.getByRole('region', { name: 'Link preview' });
      await preview.getByText('Plays on Lefa').waitFor({ timeout: 15000 });
      await shot('link');
      await p.getByRole('button', { name: 'Add link' }).click();
      await p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}$/, { timeout: 10000 });
      const id = p.url().split('/').pop();
      const card = p.getByRole('region', { name: 'Links and videos' });
      await card.getByText('Video', { exact: true }).waitFor({ timeout: 5000 });
      expect(await card.getByText(/YouTube · plays on the project page/).count(), 'the video row is missing');

      // 프로젝트 페이지: 누르기 전에는 플레이어(iframe)가 없다
      await p.goto(`${base}/projects/${id}`, { waitUntil: 'networkidle' });
      const videos = p.getByRole('region', { name: 'Videos' });
      await videos.waitFor({ timeout: 5000 });
      expect(!(await videos.locator('iframe').count()), 'the player loaded before anyone pressed play');
      await shot('video');
      await videos.getByRole('button', { name: /^Play / }).click();
      const src = await videos.locator('iframe').getAttribute('src');
      expect(src?.startsWith('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'), `unexpected player ${src}`);
    } finally { await ctx.close(); }
  },
};
