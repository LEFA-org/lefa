// 처음부터 끝까지 한 바퀴: 가입 → 둘러보기 → 좋아요 · 저장 · 댓글 → 3D 핀 → 스튜디오에서 프로젝트 · 모델 올리기 → 공개 → 알림
// 개발 서버(웹 + 워커)가 떠 있고 시드가 들어가 있어야 한다.  node scripts/e2e.mjs
// 시작 전 · 끝난 뒤 e2e가 만든 것을 지운다 (apps/worker/src/e2e-cleanup.ts). 남겨 두려면 E2E_KEEP=1
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import { homedir } from 'node:os';
import { join } from 'node:path';

const base = process.env.BASE_URL ?? 'http://localhost:3000';
const model = process.env.E2E_MODEL ?? join(homedir(), 'ldraw/models/car.ldr');
const results = []; let failed = 0;
const check = async (name, fn) => {
  const t = Date.now();
  try { await fn(); results.push(`✓ ${name} (${Date.now() - t}ms)`); }
  catch (e) { failed++; const at = e.stack?.split('\n').find((l) => l.includes('e2e.mjs'))?.match(/:(\d+):\d+\)?$/)?.[1]; results.push(`✗ ${name}: ${e.message.split('\n')[0]}${at ? ` (e2e.mjs:${at})` : ''}`); }
};
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
const expectCount = async (page, name, n) => { for (let i = 0; i < 40 && (await page.getByRole('button', { name }).count()) !== n; i++) await page.waitForTimeout(250); };
const cleanup = (...args) => execFileSync('pnpm', ['-s', '--filter', '@lefa/worker', 'e2e:cleanup', ...args], { stdio: 'inherit' });

// 화면이 하이드레이션을 마치고(html[data-hydrated]) 브라우저에서 읽는 데이터까지 그린 뒤에 누른다
const ready = (page) => {
  const settle = async () => { await page.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 20000 }); await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 20000 }); };
  for (const k of ['goto', 'reload']) { const f = page[k].bind(page); page[k] = async (...a) => { const r = await f(...a); await settle(); return r; }; }
  return page;
};

const started = new Date().toISOString();
cleanup(); // 지난번에 중간에 멈춘 실행이 남긴 것

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p = ready(await ctx.newPage());
const errors = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource: the server responded with a status of 40[34]/.test(m.text()) && errors.push(m.text().slice(0, 200)));
const email = `e2e-${Date.now()}@lefa.local`;
let projectUrl = '';

await check('logged-out explore shows the feed and gallery', async () => {
  await p.goto(`${base}/explore`, { waitUntil: 'networkidle' });
  expect(await p.locator('article.lf-post').count() >= 5, 'feed has fewer than 5 posts');
  await p.goto(`${base}/explore?view=gallery&3d=1`, { waitUntil: 'networkidle' });
  const n = await p.locator('article.lf-pcard').count();
  expect(n === 2, `3D filter shows ${n} projects, expected 2`);
});

await check('liking while logged out asks to log in', async () => {
  await p.goto(`${base}/explore`, { waitUntil: 'networkidle' });
  await p.locator('article.lf-post').first().getByRole('button', { name: 'Like' }).click();
  await p.getByRole('dialog', { name: /Log in to like/ }).waitFor({ timeout: 5000 });
});

await check('sign up and land back on explore', async () => {
  await p.goto(`${base}/signup`);
  await p.fill('input[name=name]', 'E2E Tester'); await p.fill('input[name=email]', email); await p.fill('input[name=password]', 'testing-123');
  await p.getByText('I agree to the Terms').click();
  await Promise.all([p.waitForURL(/\/explore/), p.click('button[type=submit]')]);
});

await check('pick a handle in settings', async () => {
  await p.goto(`${base}/settings/profile`);
  await p.fill('input[name=handle]', `e2e_${Date.now() % 100000}`);
  await p.getByRole('button', { name: 'Save' }).click();
  await p.getByText('Profile saved').waitFor({ timeout: 5000 });
});

await check('like, save and comment on a post', async () => {
  await p.goto(`${base}/explore`, { waitUntil: 'networkidle' });
  const post = p.locator('article.lf-post').first();
  await post.getByRole('button', { name: 'Like' }).click();
  await post.getByRole('button', { name: 'Unlike' }).waitFor();
  await post.getByRole('button', { name: /^Save$/ }).click();
  await post.getByRole('button', { name: 'Saved' }).waitFor();
  await post.locator('.lf-post__body').click();
  await p.waitForURL(/\/posts\//);
  await p.fill('textarea[aria-label="Add a comment"]', 'Great build — how long did it take?');
  await p.getByRole('button', { name: /^Post( comment)?$/ }).first().click();
  // 3D 게시물은 토론 패널이라 접힌 카드로 보인다 — 열어서 좋아요를 누른다
  await p.locator('.lf-comment:visible, button.lf-tcard', { hasText: 'Great build — how long did it take?' }).first().waitFor({ timeout: 5000 });
  const card = p.locator('button.lf-tcard', { hasText: 'Great build — how long did it take?' });
  if (await card.count()) await card.first().click();
  const mine = p.locator('.lf-comment:visible', { hasText: 'Great build — how long did it take?' }).first();
  await mine.getByRole('button', { name: /^Like comment/ }).click();
  await mine.getByRole('button', { name: 'Unlike comment, 1 like' }).waitFor({ timeout: 5000 });
  await p.goto(`${base}/library?tab=posts`); expect(await p.locator('article.lf-post').count() === 1, 'saved post not in library');
});

await check('import parts and see them in Build this', async () => {
  await p.goto(`${base}/library?tab=parts`, { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'Import' }).click();
  await p.fill('textarea[name=text]', '<INVENTORY><ITEM><ITEMTYPE>P</ITEMTYPE><ITEMID>3641</ITEMID><COLOR>11</COLOR><QTY>4</QTY></ITEM><ITEM><ITEMTYPE>P</ITEMTYPE><ITEMID>3004</ITEMID><COLOR>5</COLOR><QTY>2</QTY></ITEM></INVENTORY>');
  await p.getByRole('dialog').getByRole('button', { name: 'Import' }).click();
  await p.getByText(/Added 6 pieces in 2 lines/).waitFor({ timeout: 8000 });
  await p.goto(`${base}/@samples`, { waitUntil: 'networkidle' });
  await p.locator('a[href^="/projects/"]', { hasText: 'Sample Car' }).first().click(); await p.waitForURL(/\/projects\//);
  await p.goto(p.url().split('?')[0] + '?tab=parts', { waitUntil: 'networkidle' });
  const have = await p.locator('.lf-buildthis__stats > div').first().innerText();
  expect(/^6\b/.test(have), `Build this shows “${have.replace(/\n/g, ' ')}”, expected 6 pieces`);
  const xml = await (await p.request.get(p.url().split('?')[0].replace('/projects/', '/api/projects/') + '/missing?format=bricklink')).text();
  expect(xml.includes('<INVENTORY>') && !xml.includes('<ITEMID>3641</ITEMID>'), 'missing-parts XML still lists the tyres you own');
});

await check('quote options from BrickLink: ops sends three options → buyer picks Fastest → one BrickLink purchase order', async () => {
  await p.goto(`${base}/@samples`, { waitUntil: 'networkidle' });
  await p.locator('a[href^="/projects/"]', { hasText: 'Sample Car' }).first().click(); await p.waitForURL(/\/projects\//);
  await p.goto(p.url().split('?')[0] + '?tab=parts', { waitUntil: 'networkidle' });
  await Promise.all([p.waitForURL(/\/get-parts\//), p.getByRole('button', { name: 'Get parts from Lefa' }).click()]);
  const getParts = p.url();
  await p.getByText('New or used', { exact: true }).click();
  await p.getByRole('button', { name: 'Request a quote' }).click();
  await p.getByText('We’re checking stock with our suppliers').waitFor({ timeout: 8000 });
  // 운영자: BrickLink 제안 세 개를 넣고 보낸다
  const ops = ready(await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage());
  await ops.goto(`${base}/login`); await ops.fill('input[name=email]', 'ops@lefa.local'); await ops.fill('input[name=password]', 'lefa-demo-1');
  await Promise.all([ops.waitForURL((u) => !u.pathname.startsWith('/login')), ops.click('button[type=submit]')]);
  await ops.goto(`${base}/ops/quotes`, { waitUntil: 'networkidle' });
  await Promise.all([ops.waitForURL(/\/ops\/quotes\/.+/), ops.locator('tr', { hasText: email }).locator('a').first().click()]);
  const quoteId = new URL(ops.url()).pathname.split('/').pop();
  await ops.goto(`${base}/ops/quotes/${quoteId}?mode=bricklink`, { waitUntil: 'networkidle' });
  await ops.getByText('1. Check prices on BrickLink').waitFor({ timeout: 8000 });
  const qxml = await (await ops.request.get(`${base}/api/ops/quotes/${quoteId}/bricklink.xml`)).text(); expect(qxml.includes('<INVENTORY>') && qxml.includes('<ITEMID>'), 'quote BrickLink XML is empty');
  for (const [k, cart, inb] of [['cheap', '6,000', '2900'], ['fast', '9000', '3000'], ['used', '₩4,000', '2900']]) { await ops.fill(`input[name=cart_${k}]`, cart); await ops.fill(`input[name=in_${k}]`, inb); }
  await ops.getByRole('button', { name: 'Send options' }).click(); await ops.getByText('Ready to buy').waitFor({ timeout: 8000 });
  // 구매자: 제안 세 개 중 Fastest → 결제
  await p.goto(getParts, { waitUntil: 'networkidle' });
  await p.getByText('Choose how we get your parts').waitFor({ timeout: 8000 });
  expect(await p.locator('.lf-opt').count() === 3, 'buyer doesn’t see three options');
  await p.locator('.lf-opt', { hasText: 'Fastest' }).click();
  await Promise.all([p.waitForURL(/\/checkout\/.+option=fast/), p.getByRole('link', { name: 'Continue with fastest' }).click()]);
  await p.fill('input[name=name]', 'E2E Tester'); await p.fill('input[name=phone]', '010-0000-0000'); await p.fill('textarea[name=address]', '1 Test-ro, Seoul');
  if (await p.getByLabel(/Buy only the/).count()) await p.getByLabel(/Buy only the/).check();
  await p.getByText(/I agree to the sale terms/).click();
  await Promise.all([p.waitForURL(/\/orders\/[^?]+$/), p.getByRole('button', { name: /^Pay ₩/ }).click()]);
  expect(await p.getByText(/Fastest/).count() > 0, 'order doesn’t say which option was bought');
  const orderId = p.url().split('?')[0].split('/').pop();
  // 운영자: BrickLink 발주 하나 + 장바구니 XML
  await ops.goto(`${base}/ops/orders/${orderId}`, { waitUntil: 'networkidle' });
  await ops.getByRole('button', { name: 'Draft purchase orders' }).click(); await ops.getByRole('link', { name: 'Download BrickLink XML' }).waitFor({ timeout: 8000 });
  expect(await ops.getByRole('button', { name: 'Mark as ordered' }).count() === 1, 'expected one BrickLink purchase order');
  const href = await ops.getByRole('link', { name: 'Download BrickLink XML' }).getAttribute('href');
  expect((await (await ops.request.get(`${base}${href}`)).text()).includes('<CONDITION>N</CONDITION>'), 'PO XML has no new-condition lines');
  await ops.close();
});

await check('buy missing parts from Lefa (test mode): quote → pay → ops → delivered → My parts', async () => {
  // 구매자: Sample Car Parts → Get parts → 견적 요청
  await p.goto(`${base}/@samples`, { waitUntil: 'networkidle' });
  await p.locator('a[href^="/projects/"]', { hasText: 'Sample Car' }).first().click(); await p.waitForURL(/\/projects\//);
  await p.goto(p.url().split('?')[0] + '?tab=parts', { waitUntil: 'networkidle' });
  await Promise.all([p.waitForURL(/\/get-parts\//), p.getByRole('button', { name: 'Get parts from Lefa' }).click()]);
  const getParts = p.url();
  await p.getByRole('button', { name: 'Request a quote' }).click();
  await p.getByText('We’re checking stock with our suppliers').waitFor({ timeout: 8000 });
  // 운영자: 견적 승인
  const ops = ready(await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage()); ops.on('dialog', (d) => d.accept());
  await ops.goto(`${base}/login`); await ops.fill('input[name=email]', 'ops@lefa.local'); await ops.fill('input[name=password]', 'lefa-demo-1');
  await Promise.all([ops.waitForURL((u) => !u.pathname.startsWith('/login')), ops.click('button[type=submit]')]);
  await ops.goto(`${base}/ops/quotes`, { waitUntil: 'networkidle' });
  await Promise.all([ops.waitForURL(/\/ops\/quotes\/.+/), ops.locator('tr', { hasText: email }).locator('a').first().click()]);
  await ops.getByRole('button', { name: 'Approve and send' }).click(); await ops.getByText('Ready to buy').waitFor({ timeout: 8000 });
  // 구매자: 견적 알림을 눌러 견적 화면으로 → 결제
  await p.goto(`${base}/notifications`, { waitUntil: 'networkidle' });
  await Promise.all([p.waitForURL((u) => u.href.startsWith(getParts)), p.getByRole('link', { name: /sent your parts quote/ }).first().click()]);
  await Promise.all([p.waitForURL(/\/checkout\//), p.getByRole('link', { name: 'Continue to checkout' }).click()]);
  await p.fill('input[name=name]', 'E2E Tester'); await p.fill('input[name=phone]', '010-0000-0000'); await p.fill('textarea[name=address]', '1 Test-ro, Seoul');
  if (await p.getByLabel(/Buy only the/).count()) await p.getByLabel(/Buy only the/).check(); // 이미 켜져 있으면 그대로
  await p.getByText(/I agree to the sale terms/).click();
  await Promise.all([p.waitForURL(/\/orders\/[^?]+$/), p.getByRole('button', { name: /^Pay ₩/ }).click()]);
  const order = p.url().split('?')[0]; const orderId = order.split('/').pop();
  // 운영자: 발주 → 확인 → 검수 → 배송 → 배달
  await ops.goto(`${base}/ops/orders/${orderId}`, { waitUntil: 'networkidle' });
  await ops.getByRole('button', { name: 'Draft purchase orders' }).click(); await ops.getByRole('button', { name: 'Mark as ordered' }).first().waitFor({ timeout: 8000 });
  while (await ops.getByRole('button', { name: 'Mark as ordered' }).count()) { const n = await ops.getByRole('button', { name: 'Mark as ordered' }).count(); await ops.getByRole('button', { name: 'Mark as ordered' }).first().click(); await expectCount(ops, 'Mark as ordered', n - 1); }
  while (await ops.getByRole('button', { name: 'Save inspection' }).count()) { const n = await ops.getByRole('button', { name: 'Save inspection' }).count(); await ops.getByRole('button', { name: 'Save inspection' }).first().click(); await expectCount(ops, 'Save inspection', n - 1); }
  await ops.fill('input[name=tracking]', 'E2E-0001'); await ops.getByRole('button', { name: 'Mark as shipped' }).click();
  await ops.getByRole('button', { name: 'Mark delivered' }).click(); await ops.getByRole('button', { name: 'Mark delivered' }).waitFor({ state: 'detached', timeout: 8000 });
  // 구매자: 받은 부품을 내 부품에 → 주문 완료, Build this에 반영
  await p.goto(order, { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'Add to My parts' }).click(); await p.getByRole('button', { name: 'Add to My parts' }).waitFor({ state: 'detached', timeout: 8000 });
  await p.reload({ waitUntil: 'networkidle' });
  expect(await p.getByText('Completed', { exact: true }).count() > 0, 'order isn’t completed');
  expect(!(await p.getByText('Supplier confirmed').count()), 'buyer sees internal supplier steps');
  // 운영 화면은 브라우저에서 읽는다 — API가 막는지, 화면이 404인지 둘 다 본다
  const res = await p.request.get(`${base}/api/load/ops-quotes?__p=%7B%7D&__path=%2Fops%2Fquotes`); expect((await res.text()).includes('"notFound":true'), 'a member can read Ops data');
  await p.goto(`${base}/ops/quotes`); expect(await p.getByText('Page not found').count() > 0 && await p.getByText('To review').count() === 0, 'a member can see Ops');
});

await check('pin a comment to a part in 3D', async () => {
  await p.goto(`${base}/@samples`, { waitUntil: 'networkidle' });
  await p.locator('a[href^="/projects/"]').first().click();
  await p.waitForURL(/\/projects\//);
  await p.goto(p.url().split('?')[0] + '?tab=3d', { waitUntil: 'networkidle' });
  await p.waitForSelector('.lf-stage__meta', { timeout: 30000 });
  await p.locator('.lf-stage__canvas').scrollIntoViewIfNeeded(); // 프로젝트 머리(히어로) 아래에 있다
  const box = await p.locator('.lf-stage__canvas').boundingBox();
  let found = false;
  for (const [fx, fy] of [[0.5, 0.5], [0.45, 0.55], [0.55, 0.45], [0.5, 0.6]]) {
    await p.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
    if (await p.getByRole('button', { name: 'Comment here' }).isVisible().catch(() => false)) { found = true; break; }
  }
  expect(found, 'no part under the cursor');
  await p.getByRole('button', { name: 'Comment here' }).click();
  await p.fill('textarea[aria-label="Comment on this part"]', 'This piece looks loose.');
  await p.getByRole('dialog', { name: 'Part' }).getByRole('button', { name: 'Post', exact: true }).click();
  await p.getByText('Comment pinned').waitFor({ timeout: 5000 });
  await p.locator('.lf-pin').first().waitFor();
});

await check('create a project, upload a model and publish', async () => {
  await p.goto(`${base}/studio/projects/new`);
  await p.fill('input[name=title]', 'E2E Car');
  await p.selectOption('select[name=category]', 'Vehicles');
  await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/), p.getByRole('button', { name: 'Create project' }).click()]);
  projectUrl = p.url().split('?')[0];
  await p.setInputFiles('input[name=model]', model);
  await p.getByRole('button', { name: 'Upload' }).click();
  await p.getByText('Ready', { exact: true }).waitFor({ timeout: 30000 });
  await p.getByRole('button', { name: 'Publish' }).click();
  await p.getByText('Published', { exact: true }).first().waitFor({ timeout: 5000 });
});

await check('the new project shows its 3D model, parts and instructions', async () => {
  const id = projectUrl.split('/').pop();
  await p.goto(`${base}/projects/${id}?tab=3d`, { waitUntil: 'networkidle' });
  await p.waitForSelector('.lf-stage__meta', { timeout: 30000 });
  expect((await p.locator('.lf-stage__meta').innerText()).includes('61 parts'), 'part count missing');
  await p.goto(`${base}/projects/${id}?tab=parts`); expect(await p.locator('.lf-table tbody tr').count() > 10, 'parts list too short');
});

await check('the sample owner gets notified about the pin', async () => {
  const p2 = ready(await (await b.newContext()).newPage());
  await p2.goto(`${base}/login`); await p2.fill('input[name=email]', 'samples@lefa.local'); await p2.fill('input[name=password]', 'lefa-demo-1');
  await Promise.all([p2.waitForURL((u) => !u.pathname.startsWith('/login')), p2.click('button[type=submit]')]);
  await p2.goto(`${base}/notifications`);
  await p2.getByText(/E2E Tester pinned a comment on/).first().waitFor({ timeout: 5000 });
  await p2.goto(`${base}/studio/feedback`);
  await p2.getByText('This piece looks loose.').first().waitFor({ timeout: 5000 });
});

await check('no page errors', async () => expect(errors.length === 0, `${errors.length}: ${[...new Set(errors)].slice(0, 3).join(' | ')}`));
await b.close();
if (process.env.E2E_KEEP !== '1') cleanup('--since', started);
console.log(results.join('\n'));
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
