// 작품의 판매 · 받기 링크 (S1 · EXT · WE04): Studio의 줄에서 더하고(https만) 순서 · 상태를 바꿔 저장 막대로 저장하고 → 공개 페이지의 "Elsewhere"가 /out을 거쳐 나간다 →
// 사람이 누른 것만 Studio에 센다 → 다른 사람이 링크를 신고하고 운영자가 숨기면 공개 페이지에서 사라진다 → 프로필 링크는 이름 붙은 줄로 저장된다
import { fileURLToPath } from 'node:url';
import { editorTab, publishProject } from '../lib.mjs';
const photo = fileURLToPath(new URL('../../apps/worker/seed/photos/00.jpg', import.meta.url));
const BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
export default {
  name: 'sales and download links: add in Studio, leave through /out, count, report and hide, named profile links',
  tags: ['studio', 'links', 'moderation'],
  async run({ p, b, base, expect, artifacts }) {
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/47-${n}.png`, fullPage: true }); };
    const stamp = Date.now().toString(36);
    const gumroad = `Gumroad ${stamp}`;
    const signIn = async (email) => {
      const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, userAgent: BROWSER_UA }); const q = await ctx.newPage();
      await q.goto(`${base}/login`); await q.fill('input[name=email]', email); await q.fill('input[name=password]', 'lefa-demo-1');
      await Promise.all([q.waitForURL((u) => !u.pathname.startsWith('/login')), q.click('button[type=submit]')]);
      return { ctx, q };
    };

    // 사진 있는 프로젝트를 만든다
    await p.goto(`${base}/studio/projects/new`);
    await p.fill('input[name=title]', `E2E Links ${stamp}`); await p.selectOption('select[name=category]', 'Vehicles');
    await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/), p.getByRole('button', { name: 'Create work' }).click()]);
    const projectId = p.url().match(/projects\/([0-9a-f-]{36})/)[1];
    await p.setInputFiles('input[type=file][accept^="image/jpeg"][multiple]', photo);
    await p.getByRole('button', { name: 'Set as cover' }).or(p.locator('img[alt]').first()).first().waitFor({ timeout: 10000 });

    // Studio › Links (WE04): 줄을 더해 그 자리에서 고친다. http는 받지 않는다 → https로 고쳐 저장 막대로 한 번에
    await editorTab(p, 'Links');
    const links = p.getByRole('region', { name: 'Sales and download links' });
    const rows = links.getByRole('list', { name: 'Your links' }).locator(':scope > li');
    const addLink = async (status, name, url) => {
      await links.getByRole('button', { name: /^Add (a )?link$/ }).first().click();
      const row = rows.last();
      await row.getByLabel('Sale status').selectOption({ label: status });
      await row.getByLabel('Name').fill(name);
      await row.getByLabel('Link').fill(url);
      await row.getByLabel('Name').focus(); // 칸을 떠나면 알려 준다
      return row;
    };
    const first = await addLink('Paid', gumroad, 'http://gumroad.com/l/e2e-castle');
    await first.getByText('Links need to start with https://.').waitFor({ timeout: 5000 });
    await first.getByLabel('Link').fill('https://gumroad.com/l/e2e-castle');
    await addLink('Free', 'Rebrickable', 'rebrickable.com/mocs/MOC-47/');
    await p.getByRole('button', { name: 'Save changes' }).click();
    await p.getByText('Changes saved').waitFor({ timeout: 8000 });
    await p.waitForFunction(() => !document.querySelector('.lf-se__savebar:not([data-idle])'), null, { timeout: 8000 }); // 저장한 줄로 맞춰졌다
    await links.getByRole('listitem', { name: 'Rebrickable' }).waitFor({ timeout: 8000 });
    expect(await links.getByRole('listitem', { name: 'Rebrickable' }).getByLabel('Link').inputValue() === 'https://rebrickable.com/mocs/MOC-47/', 'the free link was not saved as https');

    // 순서: Rebrickable을 위로(손잡이 + ↑), Gumroad는 품절로
    await links.getByRole('button', { name: 'Move Rebrickable', exact: true }).focus();
    await p.keyboard.press('ArrowUp');
    await links.getByRole('listitem', { name: gumroad }).getByLabel('Sale status').selectOption({ label: 'Sold out' });
    await p.getByRole('button', { name: 'Save changes' }).focus(); await p.keyboard.press('Enter'); // 앞 저장의 알림이 단추 위에 떠 있다
    await p.getByText('Changes saved').waitFor({ timeout: 8000 });
    await p.waitForFunction((g) => [...document.querySelectorAll('[aria-label="Your links"] > li')].map((li) => li.getAttribute('aria-label'))[1] === g, gumroad, { timeout: 8000 });
    await shot(p, 'studio');
    await publishProject(p);
    await p.getByRole('button', { name: 'Unpublish…' }).waitFor({ timeout: 10000 });

    // 공개 페이지: 순서대로, 버튼은 /out으로 · 다른 사이트로 간다는 안내 · 주인에게는 신고 버튼이 없다
    await p.goto(`${base}/projects/${projectId}`, { waitUntil: 'networkidle' });
    const block = p.getByRole('region', { name: 'Elsewhere' });
    await block.waitFor({ timeout: 8000 });
    const buttons = block.locator('a[href^="/out/"]');
    expect((await buttons.count()) === 2, 'the project page does not show both links');
    expect((await buttons.nth(0).innerText()).includes('Free') && (await buttons.nth(1).innerText()).includes('Sold out'), 'the badge does not follow the link type and status');
    const rel = await buttons.nth(0).getAttribute('rel');
    expect(['noopener', 'noreferrer', 'nofollow', 'ugc'].every((r) => rel.split(' ').includes(r)) && (await buttons.nth(0).getAttribute('target')) === '_blank', `outbound link rel/target are wrong: ${rel}`);
    await block.getByText('Opens another site.', { exact: false }).waitFor();
    expect(!(await block.getByRole('button', { name: /^Report the/ }).count()), 'the owner can report their own link');
    await shot(p, 'public');

    // /out: 주인이 누른 것은 세지 않고, 다른 사람(일반 브라우저)이 누른 것은 센다. 둘 다 302로 넘어간다
    const out = await buttons.nth(0).getAttribute('href');
    const own = await p.request.get(`${base}${out}`, { maxRedirects: 0 });
    expect(own.status() === 302 && own.headers().location === 'https://rebrickable.com/mocs/MOC-47/', `/out did not redirect: ${own.status()}`);
    expect(own.headers()['referrer-policy'] === 'no-referrer', '/out sends a referrer');
    const visitor = await b.newContext({ userAgent: BROWSER_UA });
    const seen = await visitor.request.get(`${base}${out}`, { maxRedirects: 0 });
    expect(seen.status() === 302, 'a visitor is not redirected');
    await visitor.close();
    await p.goto(`${base}/studio/projects/${projectId}?tab=links`);
    await links.getByRole('listitem', { name: 'Rebrickable' }).getByText('1 click').waitFor({ timeout: 8000 });
    expect(!(await links.getByRole('listitem', { name: gumroad }).getByText(/clicks?$/).count()), 'the untouched link has clicks');

    // 다른 사람이 Gumroad 링크를 신고 → 운영자가 숨긴다 → 공개 페이지에서 사라지고, 주인은 Studio에서 사유를 본다
    const fan = await signIn('theo@lefa.local');
    await fan.q.goto(`${base}/projects/${projectId}`, { waitUntil: 'networkidle' });
    await fan.q.getByRole('button', { name: `Report the ${gumroad} link` }).click();
    await fan.q.getByRole('dialog', { name: 'Report this link' }).getByText('Spam or advertising').click();
    await fan.q.getByRole('dialog').getByRole('button', { name: 'Report' }).click();
    await fan.q.getByText('Thanks — we’ll review it.').waitFor({ timeout: 5000 });
    const staff = await signIn('ops@lefa.local');
    await staff.q.goto(`${base}/ops/reports`, { waitUntil: 'networkidle' });
    await staff.q.getByText(gumroad).first().click();
    await staff.q.getByRole('heading', { name: 'Decide' }).waitFor({ timeout: 8000 });
    await staff.q.getByText('https://gumroad.com/l/e2e-castle').first().waitFor();
    await staff.q.getByLabel(/Message to/).fill('E2E: this shop link looks wrong.');
    await staff.q.getByRole('button', { name: 'Hide link' }).click();
    await staff.q.getByRole('heading', { name: 'Hidden' }).waitFor({ timeout: 8000 });
    await shot(staff.q, 'ops');
    await fan.q.goto(`${base}/projects/${projectId}`, { waitUntil: 'networkidle' });
    await fan.q.getByRole('region', { name: 'Elsewhere' }).waitFor({ timeout: 8000 });
    expect(!(await fan.q.getByText(gumroad).count()), 'the hidden link still shows on the project page');
    await p.goto(`${base}/studio/projects/${projectId}?tab=links`);
    await links.getByRole('listitem', { name: gumroad }).getByText('Hidden by Lefa — Spam or advertising').waitFor({ timeout: 8000 });
    await staff.ctx.close(); await fan.ctx.close();

    // 프로필 링크: 종류 · 이름 · 주소 줄로 저장 → 공개 프로필에 그 이름으로
    await p.goto(`${base}/studio/portfolio`);
    const handle = await p.getByLabel('Handle').inputValue();
    const profileLinks = p.getByRole('region', { name: /^Links · / });
    await profileLinks.getByRole('button', { name: 'Add link' }).click();
    const row = profileLinks.getByRole('listitem').last();
    await row.getByLabel('Kind').selectOption({ label: 'Store' });
    await row.getByLabel('Label', { exact: true }).fill('My E2E shop');
    await row.getByLabel('Link', { exact: true }).fill('ftp://shop.example.com');
    await row.getByLabel('Label', { exact: true }).focus(); // 칸을 떠나면 바로 알려 준다
    await row.getByText('Links need to start with https://.').waitFor({ timeout: 5000 });
    await row.getByLabel('Link', { exact: true }).fill('shop.example.com/e2e');
    await p.getByRole('button', { name: 'Save changes' }).click();
    await p.getByText('Portfolio saved').waitFor({ timeout: 8000 });
    await p.goto(`${base}/@${handle}`, { waitUntil: 'networkidle' });
    const shopLink = p.getByRole('link', { name: 'My E2E shop' });
    await shopLink.waitFor({ timeout: 8000 });
    expect((await shopLink.getAttribute('href')) === 'https://shop.example.com/e2e', 'the profile link was not saved as https');
    await shot(p, 'profile');
  },
};
