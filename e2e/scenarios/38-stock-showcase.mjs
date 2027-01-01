import { finishWelcome } from '../lib.mjs';
// 작품이 모이기 전: 가입 화면 옆에는 자유 이용 사진(출처 표기), 가져오기 첫 화면에서 링크까지 고를 수 있고, 태그 제안 · "써 볼 태그"가 보인다
export default {
  name: 'with no creations yet: stock photos beside sign-up, every import source on the first page, default tags',
  tags: ['onboarding', 'import', 'tags'],
  async run({ b, base, expect, artifacts, ready }) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = ready(await ctx.newPage());
    const shot = async (name) => { if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/38-${name}.png`, fullPage: true }); };
    try {
      await p.goto(`${base}/signup`);
      await p.fill('input[name=name]', 'Stock Builder'); await p.fill('input[name=email]', `e2e-stock-${Date.now()}@lefa.local`); await p.fill('input[name=password]', 'correct horse battery 9');
      await p.getByText('I’m 14 or older').click(); await p.getByText('I agree to the Terms').click();
      await p.click('button[type=submit]');

      // 가입 화면 옆: 실제 작품이 없으니 /showcase 의 자유 이용 사진, 출처가 보인다
      await p.waitForURL(/\/welcome/, { timeout: 8000 });
      await p.locator('.lf-onb__mosaic img').first().waitFor({ timeout: 8000 });
      const srcs = await p.locator('.lf-onb__mosaic img').evaluateAll((els) => els.map((e) => e.getAttribute('src')));
      expect(srcs.length > 0 && srcs.every((s) => /^\/showcase\/\d+\.jpg$/.test(s)), `the sign-up photos are not the stock set: ${srcs.slice(0, 2)}`);
      expect(await p.evaluate(async (u) => (await fetch(u)).ok, srcs[0]), 'a stock photo does not load');
      expect(/Photo: .* · CC BY/.test(await p.locator('.lf-onb__caption figcaption').innerText()), 'the caption has no photo credit');
      await p.locator('.lf-onb__credits summary').click();
      expect(await p.locator('.lf-onb__credits li').count() === 12, 'the credits list is not the 12 stock photos');
      await shot('welcome');
      await finishWelcome(p); await p.waitForURL(/\/explore/);

      // 태그 칸: 실제로 많이 쓰인 태그가 있으면 "Trending tags", 모자라면 기본 태그로 채우고 "Tags to try" (시드 DB는 앞쪽 — 뒤쪽은 default-tags 단위 테스트)
      await p.getByRole('heading', { name: /^(Trending tags|Tags to try)$/ }).first().waitFor({ timeout: 8000 });
      const heads = await p.getByRole('heading', { name: /^(Trending tags|Tags to try)$/ }).count();
      expect(heads === 1, `explore shows ${heads} tag sections instead of one`);

      // 가져오기 첫 화면: 처음이어도 가져올 곳이 다 보인다 (링크 포함)
      await p.goto(`${base}/studio/import`, { waitUntil: 'networkidle' });
      const names = await p.locator('.lf-im-source b').allInnerTexts();
      expect(['Instagram', 'Local files', 'Rebrickable', 'External link', 'Flickr'].every((n) => names.includes(n)), `the import sources are ${names}`);
      expect(await p.getByText(/How it works: pick a source/).count() === 1 || (await p.locator('.lf-im-how').count()) === 0, 'the import page still shows the three step cards');
      await shot('import');
      await p.locator('a.lf-im-source', { hasText: 'External link' }).click();
      await p.waitForURL(/\/studio\/import\/link/, { timeout: 8000 });

      // 태그 제안: 분류를 고르면 그 분류의 태그가 먼저, 누르면 칩이 된다
      await p.goto(`${base}/studio/projects/new`, { waitUntil: 'networkidle' });
      await p.locator('select[name=category]').selectOption('Castle');
      const ideas = p.getByRole('group', { name: 'Suggested tags' });
      expect(await ideas.getByRole('button', { name: 'Add tag castle' }).count() === 1, 'no castle tag suggestion for the Castle category');
      await ideas.getByRole('button', { name: 'Add tag castle' }).click();
      expect(await p.locator('input[name=tags]').inputValue() === 'castle', 'the suggested tag was not added');
      expect(await ideas.getByRole('button', { name: 'Add tag castle' }).count() === 0, 'a tag already added is still suggested');
      await shot('tags');
    } finally { await ctx.close(); }
  },
};
