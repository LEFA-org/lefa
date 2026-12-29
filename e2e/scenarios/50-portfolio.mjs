// Studio › Portfolio (S1 · PF01 · PF02 · PFM01 · PFM02): 프로필 · 배너 · 링크(https만, 끌어서 순서) · 대표 작품(공개한 것만) · 작품 순서를
// 한 번에 저장 → 미리보기는 저장 전 값으로 바로 → 공개 프로필이 그대로 보인다 → 휴대폰(390)에서는 링크 · 대표 작품이 다음 화면, 가로로 넘치지 않는다 · 접근성
import { fileURLToPath } from 'node:url';
import { AxeBuilder } from '@axe-core/playwright';
import { ready, openAuthor } from '../lib.mjs';
const photo = fileURLToPath(new URL('../../apps/worker/seed/photos/05.jpg', import.meta.url));

export default {
  name: 'arrange the portfolio in Studio and see it on the public profile, on desktop and phone',
  tags: ['studio', 'portfolio', 'mobile', 'links'],
  async run(ctx) {
    // 따로 연 창이라 실패하면 runner가 찍지 못한다 — 여기서 찍는다
    const pages = [];
    try { await scenario({ ...ctx, pages }); }
    catch (e) { for (const [i, q] of pages.entries()) await q.screenshot({ path: `${ctx.artifacts}/50-portfolio-${i}.png`, fullPage: true }).catch(() => undefined); throw e; }
  },
};

async function scenario({ b, base, expect, artifacts, pages }) {
  const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/50-${n}.png`, fullPage: true }); };
  const stamp = Date.now().toString(36);
  // 시드의 jun: 공개 작품 넷 (Space). 초안 하나를 더 만든다 — 대표 작품으로 고를 수 없어야 한다
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = ready(await ctx.newPage());
  // 이 시나리오의 창은 따로 열었다 — 화면 오류는 여기서 모은다
  const errors = [];
  const watch = (page) => { page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (msg) => msg.type() === 'error' && !/favicon|status of 40[34]/.test(msg.text()) && errors.push(msg.text().slice(0, 200))); return page; };
  watch(p); pages.push(p);
  await p.goto(`${base}/login`); await p.fill('input[name=email]', 'jun@lefa.local'); await p.fill('input[name=password]', 'lefa-demo-1');
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login')), p.click('button[type=submit]')]);
  await p.goto(`${base}/studio/projects/new`);
  await p.fill('input[name=title]', `E2E draft ${stamp}`); await p.selectOption('select[name=category]', 'Space');
  await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/), p.getByRole('button', { name: 'Create work' }).click()]);

  // 창작자 공간(CREATOR_SPACE_ENABLED)이 켜지면 이 화면의 칸들은 전시관 편집의 '작가 소개' 안에 있다 (게시 전이라 공개 프로필은 그대로)
  const space = process.env.E2E_CREATOR_SPACE !== '0';
  const author = openAuthor;
  await p.goto(`${base}/studio/portfolio`);
  await p.getByRole('heading', { name: space ? 'Edit gallery' : 'Portfolio', level: 1 }).filter({ visible: true }).first().waitFor();
  if (!space) await p.getByText('Your public page · ').first().waitFor();
  await author(p);
  const preview = p.getByRole('region', { name: 'Public preview' }).first();
  const bar = p.getByRole('region', { name: 'Save portfolio' });
  expect(await bar.getByRole('button', { name: 'Save changes' }).isDisabled(), 'Save is enabled with nothing changed');

  // 프로필: 소개를 고치면 미리보기가 바로 바뀌고, 저장 줄이 무엇이 바뀌었는지 알려 준다
  const bio = `Classic Space ships, one a week. ${stamp}`;
  await p.getByLabel('Bio').fill(bio);
  await preview.getByText(bio).waitFor({ timeout: 5000 });
  await bar.getByText('Unsaved changes · Profile').waitFor();
  await p.getByLabel('Banner image').setInputFiles(photo);
  await p.locator('.lf-pf-banner img[src^="blob:"]').waitFor();
  await preview.locator('.lf-pf-preview__banner img[src^="blob:"]').waitFor();

  // 링크: http는 받지 않는다 (칸을 떠나면 · 저장하면) → https로 고치고 하나 더 → 키보드로 순서 바꾸기
  const links = p.getByRole('region', { name: /^Links · / });
  await links.getByRole('button', { name: 'Add link' }).click();
  const row = links.getByRole('listitem').last();
  await row.getByLabel('Kind').selectOption({ label: 'Store' });
  await row.getByLabel('Label', { exact: true }).fill('E2E store');
  await row.getByLabel('Link', { exact: true }).fill('http://store.example.com/jun');
  await row.getByLabel('Label', { exact: true }).focus();
  await row.getByText('Links need to start with https://.').waitFor({ timeout: 5000 });
  expect(await row.getAttribute('data-invalid') !== null, 'the bad link row is not marked');
  await bar.getByRole('button', { name: 'Save changes' }).click();
  await p.getByText('Fix the highlighted links first.').waitFor({ timeout: 5000 });
  await row.getByLabel('Link', { exact: true }).fill('https://store.example.com/jun');
  await links.getByRole('heading', { name: 'Links · 2 of 8' }).waitFor();
  // 새 링크(2번)를 위로: 손잡이에 포커스하고 ↑
  await links.getByRole('button', { name: 'Move link 2', exact: true }).focus();
  await p.keyboard.press('ArrowUp');
  await p.waitForFunction(() => [...document.querySelectorAll('.lf-pf-preview .lf-profile-links a')].map((a) => a.textContent).join('|') === 'E2E store|Flickr', null, { timeout: 5000 });

  // 대표 작품 (PF02): 초안은 고를 수 없다, 둘을 골라 순서를 바꾼다
  const featured = p.getByRole('region', { name: /^Featured works · / });
  // 시드는 셋을 고정해 두었다 — 모두 빼고 시작한다
  for (let i = 0; i < 5 && await featured.getByRole('button', { name: /from featured$/ }).count(); i++) await featured.getByRole('button', { name: /from featured$/ }).first().click();
  await featured.getByRole('heading', { name: 'Featured works · 0 of 3' }).waitFor();
  await featured.getByRole('button', { name: 'Pick a work' }).click();
  const dialog = p.getByRole('dialog', { name: 'Pick a featured work' });
  await dialog.waitFor();
  expect(await dialog.getByRole('checkbox', { name: new RegExp(`E2E draft ${stamp}`) }).isDisabled(), 'a draft can be featured');
  await dialog.getByText('Publish it first').first().waitFor();
  await dialog.getByPlaceholder('Search your works').fill('Rover');
  await dialog.getByText('Nomad Rover', { exact: true }).click();
  await dialog.getByPlaceholder('Search your works').fill('');
  await dialog.getByText('Egg Fighter', { exact: true }).click();
  await dialog.getByText('2 of 3 picked.').waitFor();
  await shot(p, 'pick');
  await dialog.getByRole('button', { name: 'Done' }).click();
  await featured.getByRole('heading', { name: 'Featured works · 2 of 3' }).waitFor();
  // 마우스로 끌어서: Egg Fighter를 Nomad Rover 앞으로
  await featured.getByRole('button', { name: 'Move Egg Fighter', exact: true }).dragTo(featured.getByRole('listitem', { name: 'Nomad Rover' }));
  const featuredOrder = () => featured.locator('li[aria-label]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  for (let i = 0; i < 20 && (await featuredOrder())[0] !== 'Egg Fighter'; i++) await p.waitForTimeout(150);
  expect((await featuredOrder()).join('|') === 'Egg Fighter|Nomad Rover', `dragging did not reorder the featured works: ${(await featuredOrder()).join('|')}`);
  expect(await preview.locator('.lf-pf-preview__work').count() === 2, 'the preview does not show the featured works');

  // 작품 순서: 직접 정하기 → 마지막 것을 맨 위로
  const order = p.getByRole('region', { name: 'Order of works' });
  await order.getByRole('radio', { name: 'Custom' }).click();
  const rest = await order.locator('li[aria-label]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  expect(rest.length === 2 && !rest.includes('Egg Fighter') && !rest.includes('Nomad Rover'), `the order list should hold the other public works only: ${rest.join('|')}`);
  await order.getByRole('button', { name: `Move ${rest[1]}`, exact: true }).focus();
  await p.keyboard.press('ArrowUp');
  const wantOrder = [rest[1], rest[0]];

  await bar.getByText(/Unsaved changes · Profile, Links, Featured works, Order of works/).waitFor();
  expect(!(await p.getByRole('region', { name: /^Collections/ }).count()), 'collections are still on the Portfolio page (they live in Library now)');
  await shot(p, 'desktop');

  // 저장 → 다시 열어도 그대로
  await bar.getByRole('button', { name: 'Save changes' }).click();
  await p.getByText('Portfolio saved').waitFor({ timeout: 10000 });
  await bar.getByText('Unsaved changes').waitFor({ state: 'detached' });
  await p.reload();
  await author(p);
  await p.getByLabel('Bio').waitFor();
  expect(await p.getByLabel('Bio').inputValue() === bio, 'the bio was not saved');
  expect((await featuredOrder()).join('|') === 'Egg Fighter|Nomad Rover', 'the featured order was not saved');
  expect(await order.getByRole('radio', { name: 'Custom' }).isChecked(), 'the custom order was not saved');
  const banner = await p.locator('.lf-pf-banner img').getAttribute('src');
  expect(banner.startsWith('/files/'), `the banner was not saved: ${banner}`);

  // 공개 프로필 (로그인 안 한 사람): 배너 · 소개 · 링크 순서 · 대표 작품 순서 · 작품 순서
  const anon = ready(await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage());
  await anon.goto(`${base}/@jun`, { waitUntil: 'networkidle' });
  expect(await anon.locator('.lf-profile-banner img').getAttribute('src') === banner, 'the public profile does not show the new banner');
  await anon.getByText(bio).waitFor();
  const pubLinks = await anon.locator('.lf-profile-links a').evaluateAll((els) => els.map((a) => `${a.textContent}=${a.getAttribute('href')}`));
  expect(pubLinks.join('|') === 'E2E store=https://store.example.com/jun|Flickr=https://flickr.com/junlee', `profile links are wrong: ${pubLinks.join('|')}`);
  const pubFeatured = await anon.locator('.lf-profile-featured .lf-grid > *').evaluateAll((els) => els.map((e) => e.textContent));
  expect(pubFeatured.length === 2 && pubFeatured[0].includes('Egg Fighter') && pubFeatured[1].includes('Nomad Rover'), `featured order is wrong: ${pubFeatured.join('|')}`);
  const grid = await anon.locator('main .lf-grid').last().locator('a[href^="/projects/"]').evaluateAll((els) => [...new Set(els.map((a) => a.getAttribute('href')))].length);
  const titles = await anon.locator('main .lf-grid').last().evaluate((g) => g.textContent);
  expect(grid === 4 && titles.indexOf(wantOrder[0]) < titles.indexOf(wantOrder[1]) && !titles.includes('E2E draft'), `the works order is wrong on the profile: ${titles}`);
  await shot(anon, 'public');
  // 머리의 Works는 공개한 4개. 공개하지 않은 것의 수는 방문자에게는 어디에도 없다
  expect(await anon.locator('.lf-profile-stats > div').first().locator('dd').innerText() === '4', 'the Works count on the public profile is not the 4 public works');
  expect(!(await anon.getByText(/not public/).count()), 'a visitor sees the count of works that are not public');
  await anon.context().close();

  // 주인의 프로필: 머리의 Works는 그대로 4, 공개하지 않은 것(방금 만든 초안)은 따로 센다 — 목록에는 주인에게만 초안이 보인다
  await p.goto(`${base}/@jun`, { waitUntil: 'networkidle' });
  expect(await p.locator('.lf-profile-stats > div').first().locator('dd').innerText() === '4', 'the owner’s Works count includes drafts');
  await p.getByText(/^\d+ not public — only you can see them here$/).waitFor({ timeout: 5000 });
  await p.getByRole('main').getByText(`E2E draft ${stamp}`).first().waitFor();

  // Settings는 계정 · 개인정보, 공개 프로필은 Portfolio: 창작자의 Settings › Profile에는 요약과 링크만 있고, Portfolio에서 Settings로 가는 길도 있다
  await p.goto(`${base}/settings/profile`, { waitUntil: 'networkidle' });
  await p.getByRole('heading', { name: 'Public profile' }).waitFor();
  expect(!(await p.getByLabel('Bio').count()) && !(await p.locator('input[name=handle]').count()), 'Settings still edits the bio or handle of a creator');
  await p.getByText('@jun · ').waitFor();
  await Promise.all([p.waitForURL(/\/studio\/portfolio$/), p.getByRole('link', { name: space ? 'Edit in Gallery' : 'Edit in Portfolio' }).click()]);
  await author(p);
  await p.getByLabel('Bio').waitFor();
  await Promise.all([p.waitForURL(/\/settings\/account$/), p.getByRole('link', { name: 'Account & privacy' }).filter({ visible: true }).click()]);
  await p.getByRole('heading', { name: 'Password' }).first().waitFor();

  // 저장 안 한 채로 다른 화면으로 가면 묻는다
  await p.goto(`${base}/studio/portfolio`);
  await author(p);
  await p.getByLabel('Bio').fill(`${bio}!`);
  await p.getByRole('link', { name: 'Dashboard' }).click();
  await p.getByRole('dialog', { name: 'Leave without saving?' }).getByRole('button', { name: 'Keep editing' }).click();
  await bar.getByRole('button', { name: 'Discard' }).click();
  expect(await p.getByLabel('Bio').inputValue() === bio, 'Discard did not restore the saved bio');

  // 접근성 (라이트 · 다크): 심각 · 치명 0
  const problems = [];
  for (const theme of ['light', 'dark']) {
    await ctx.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
    await p.goto(`${base}/studio/portfolio`, { waitUntil: 'networkidle' });
    await author(p);
    await shot(p, theme);
    const r = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa']).analyze();
    for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) problems.push(`${theme}: ${v.id} × ${v.nodes.length} — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
  }
  expect(!problems.length, `accessibility problems on /studio/portfolio:\n${problems.join('\n')}`);

  // 휴대폰 390 (PFM01 · PFM02): 미리보기가 위, 링크 · 대표 작품은 다음 화면, 가로로 넘치지 않는다, 저장 버튼은 아래에
  const phone = await b.newContext({ storageState: await ctx.storageState(), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const m = watch(ready(await phone.newPage())); pages.push(m);
  await m.goto(`${base}/studio/portfolio`, { waitUntil: 'networkidle' });
  const fits = () => m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  await m.getByRole('heading', { name: space ? 'Edit gallery' : 'Portfolio', level: 1 }).filter({ visible: true }).waitFor();
  await author(m);
  expect(await fits(), 'the portfolio page is wider than the phone');
  const pv = await m.getByRole('region', { name: 'Public preview' }).boundingBox();
  const prof = await m.getByRole('region', { name: 'Profile' }).boundingBox();
  expect(pv && prof && pv.y < prof.y, 'the preview is not above the profile on a phone');
  expect(!(await m.getByRole('region', { name: /^Links · / }).isVisible()), 'links show on the first phone screen');
  const save = m.getByRole('region', { name: 'Save portfolio' }).getByRole('button', { name: 'Save changes' });
  expect(await save.isVisible(), 'the save button is not on the phone screen');
  await shot(m, 'phone');
  await m.getByRole('button', { name: /^Links and featured/ }).click();
  await m.getByRole('heading', { name: 'Links and featured works', level: 1 }).waitFor();
  await m.getByRole('region', { name: /^Links · 2 of 8/ }).waitFor();
  await m.getByRole('region', { name: /^Featured works · 2 of 3/ }).waitFor();
  expect(!(await m.getByRole('region', { name: 'Profile' }).isVisible()), 'the profile still shows on the links screen');
  expect(await fits(), 'the links screen is wider than the phone');
  // 휴대폰에서 고치고 저장
  await m.getByRole('region', { name: /^Links · / }).getByRole('button', { name: 'Remove link 1' }).click();
  await save.click();
  await m.getByText('Portfolio saved').waitFor({ timeout: 10000 });
  await shot(m, 'phone-links');
  await m.getByRole('button', { name: 'Back to Portfolio' }).click();
  await m.getByRole('region', { name: 'Profile' }).waitFor();
  await phone.close();
  await anonCheckLinks(b, base, expect);
  await ctx.close();
  expect(!errors.length, `page errors: ${[...new Set(errors)].slice(0, 3).join(' | ')}`);
}

/** 휴대폰에서 지운 링크가 공개 프로필에서도 빠졌다 */
async function anonCheckLinks(b, base, expect) {
  const c = await b.newContext(); const q = ready(await c.newPage());
  await q.goto(`${base}/@jun`, { waitUntil: 'networkidle' });
  const labels = await q.locator('.lf-profile-links a').evaluateAll((els) => els.map((a) => a.textContent));
  expect(labels.join('|') === 'Flickr', `the link removed on the phone still shows: ${labels.join('|')}`);
  await c.close();
}
