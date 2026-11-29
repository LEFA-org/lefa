// E2E-12 · quote options from BrickLink: ops sends three options → buyer picks Fastest → one BrickLink purchase order
export default {
  name: 'quote options from BrickLink: ops sends three options → buyer picks Fastest → one BrickLink purchase order',
  tags: ['commerce'],
  async run({ p, b, base, email, ready, expect }) {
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
  },
};
