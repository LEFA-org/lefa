import { autoConfirm } from '../lib.mjs';
// E2E-12 · buy missing parts from Lefa (test mode): quote → pay → ops → delivered → My parts
export default {
  name: 'buy missing parts from Lefa (test mode): quote → pay → ops → delivered → My parts',
  tags: ['commerce'],
  async run({ p, b, base, email, ready, expect, expectCount, state }) {
    // 구매자: Sample Car Parts → Get parts → 견적 요청
    await p.goto(`${base}/@samples`, { waitUntil: 'networkidle' });
    await p.locator('a[href^="/projects/"]', { hasText: 'Sample Car' }).first().click(); await p.waitForURL(/\/projects\//);
    await p.goto(p.url().split('?')[0] + '?tab=parts', { waitUntil: 'networkidle' });
    await Promise.all([p.waitForURL(/\/get-parts\//), p.getByRole('button', { name: 'Get parts from Lefa' }).click()]);
    const getParts = p.url();
    await p.getByRole('button', { name: 'Request a quote' }).click();
    await p.getByText('We’re checking stock with our suppliers').waitFor({ timeout: 8000 });
    // 운영자: 견적 승인
    const ops = ready(await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage()); await autoConfirm(ops);
    await ops.goto(`${base}/login`); await ops.fill('input[name=email]', 'ops@lefa.local'); await ops.fill('input[name=password]', 'lefa-demo-1');
    await Promise.all([ops.waitForURL((u) => !u.pathname.startsWith('/login')), ops.click('button[type=submit]')]);
    await ops.goto(`${base}/ops/quotes`, { waitUntil: 'networkidle' });
    await Promise.all([ops.waitForURL(/\/ops\/quotes\/.+/), ops.locator('tr', { hasText: email }).locator('a').first().click()]);
    await ops.getByRole('button', { name: 'Approve and send' }).click(); await ops.getByText('Ready to buy').waitFor({ timeout: 8000 });
    // 구매자: 견적 알림을 눌러 견적 화면으로 → 결제
    await p.goto(`${base}/notifications`, { waitUntil: 'networkidle' });
    await Promise.all([p.waitForURL((u) => u.href.startsWith(getParts)), p.getByRole('link', { name: /sent your parts quote/ }).first().click()]);
    await Promise.all([p.waitForURL(/\/checkout\//), p.getByRole('link', { name: 'Continue to checkout' }).click()]);
    // 받는 곳 (02-08): 앞서 주문했으면(07) 지난 주문 주소가 골라진 채로, 칸은 비어 있다. 처음이면 칸에 적는다
    await p.locator('input[name=shipTo], input[name=name]').first().waitFor({ timeout: 8000 }); // 화면이 그려질 때까지
    const lastCard = p.getByRole('radio', { name: /address from my last order/ });
    if (await lastCard.count()) {
      expect(await lastCard.isChecked(), 'the last order’s address is not picked to start with');
      expect(!(await p.locator('textarea[name=address]').count()), 'the address box is open while the last address is picked');
      await p.getByText('1 Test-ro, Seoul').first().waitFor();
      if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${process.env.E2E_ARTIFACTS ?? '.e2e-artifacts'}/08-last-address.png`, fullPage: true });
    } else {
      await p.fill('input[name=name]', 'E2E Tester'); await p.fill('input[name=phone]', '010-0000-0000'); await p.fill('textarea[name=address]', '1 Test-ro, Seoul');
    }
    if (await p.getByLabel(/Buy only the/).count()) await p.getByLabel(/Buy only the/).check(); // 이미 켜져 있으면 그대로
    await p.getByText(/I agree to the sale terms/).click();
    await Promise.all([p.waitForURL(/\/orders\/[^?]+$/), p.getByRole('button', { name: /^Pay ₩/ }).click()]);
    const order = p.url().split('?')[0]; const orderId = order.split('/').pop();
    // 운영자: 발주 → 확인 → 검수 → 배송 → 배달
    await ops.goto(`${base}/ops/orders/${orderId}`, { waitUntil: 'networkidle' });
    await ops.getByText(/ship to E2E Tester, 1 Test-ro, Seoul/).waitFor({ timeout: 5000 }); // 이 주문에 복사된 받는 곳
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
  },
};
