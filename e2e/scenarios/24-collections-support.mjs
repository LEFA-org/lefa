// 03-10 · 13-11 · 13-06: 프로젝트를 컬렉션에 담기(저장도 된다) → 비공개는 나만 · 공개로 바꾸면 누구나, 이용 허락 카드 →
// 문의 → 운영자가 메일을 열어 보고(감사 로그) 답장 → 알림과 답장
export default {
  name: 'collect a project, share the collection, and get an answer from support',
  tags: ['collections', 'support'],
  async run({ p, b, base, artifacts, expect }) {
    const shot = async (page, name) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/24-${name}.png`, fullPage: true }); };
    // 컬렉션
    await p.goto(`${base}/search?q=Himeji`, { waitUntil: 'networkidle' });
    await p.locator('a[href^="/projects/"]', { hasText: 'Himeji Castle' }).first().click(); await p.waitForURL(/\/projects\//);
    const project = p.url().split('?')[0];
    await p.getByRole('region', { name: 'License and use' }).getByText('License & use').waitFor({ timeout: 5000 });
    // 라이선스는 어디서든 같은 표시(lib/licenses · LicenseBadge): 이름이 라이선스 글로 가는 링크 (시드의 작품은 CC BY-NC 4.0)
    const licenceLink = p.getByRole('region', { name: 'License and use' }).getByRole('link', { name: /^CC BY-NC 4\.0 — License text$/ });
    expect(await licenceLink.getAttribute('href') === 'https://creativecommons.org/licenses/by-nc/4.0/', `the licence links to ${await licenceLink.getAttribute('href')}`);
    await p.getByRole('button', { name: 'Add to a collection' }).click();
    await p.getByLabel('New collection name').fill('Castles to build');
    await p.getByRole('button', { name: 'Add', exact: true }).click();
    await p.getByRole('checkbox', { name: 'Castles to build' }).waitFor({ timeout: 5000 });
    expect(await p.getByRole('checkbox', { name: 'Castles to build' }).isChecked(), 'the project was not put in the new collection');
    await shot(p, 'popover');
    await p.keyboard.press('Escape');
    expect(await p.getByRole('button', { name: 'Saved' }).count(), 'adding to a collection did not save the project');
    await p.goto(`${base}/library`, { waitUntil: 'networkidle' });
    await p.getByRole('region', { name: 'Collections' }).getByText('Castles to build').click();
    await p.waitForURL(/\/collections\/[0-9a-f-]{36}$/);
    const col = p.url();
    await p.getByText('Himeji Castle').first().waitFor({ timeout: 5000 });
    const anon = await (await b.newContext()).newPage();
    await anon.goto(col, { waitUntil: 'networkidle' });
    expect(!(await anon.getByText('Himeji Castle').count()), 'a private collection opened for a visitor');
    await p.getByRole('button', { name: 'Edit' }).click();
    await p.getByRole('dialog').getByRole('radio', { name: 'Public' }).or(p.getByRole('dialog').getByText('Public', { exact: true })).first().click();
    await p.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await p.getByText('Public collections show on your profile').waitFor({ timeout: 5000 });
    await shot(p, 'collection');
    await anon.goto(col, { waitUntil: 'networkidle' });
    await anon.getByText('Himeji Castle').first().waitFor({ timeout: 5000 });
    await anon.context().close();
    expect(project.includes('/projects/'), 'project url');

    // 컬렉션 순서는 Library에서: 둘째를 만들면 앞에 생기고(최근 순) → 순서 바꾸기에서 처음 것을 위로 → 저장 → 다시 열어도 그대로
    await p.goto(`${base}/library`, { waitUntil: 'networkidle' });
    const strip = p.getByRole('region', { name: 'Collections' });
    expect(await strip.getByRole('button', { name: 'New collection' }).count() === 1, 'a strip with collections shows one "New collection" button (the heading one)');
    await strip.getByRole('button', { name: 'New collection' }).first().click();
    const made = p.getByRole('dialog', { name: 'New collection' });
    await made.getByLabel('Name').fill('Second shelf'); await made.getByRole('button', { name: 'Create' }).click();
    await strip.getByText('Second shelf').waitFor({ timeout: 8000 });
    const names = () => strip.locator('.lf-colcard b').allTextContents();
    expect((await names()).join('|') === 'Second shelf|Castles to build', `unexpected first order: ${(await names()).join('|')}`);
    await strip.getByRole('button', { name: 'Reorder' }).click();
    const order = p.getByRole('dialog', { name: 'Reorder collections' });
    await order.getByRole('button', { name: 'Move Castles to build', exact: true }).focus();
    await p.keyboard.press('ArrowUp');
    await order.getByRole('button', { name: 'Save order' }).click();
    await p.getByText('Collection order saved').waitFor({ timeout: 8000 });
    await p.reload({ waitUntil: 'networkidle' });
    expect((await names()).join('|') === 'Castles to build|Second shelf', `the collection order was not saved: ${(await names()).join('|')}`);
    // 포트폴리오에는 컬렉션이 없다
    await p.goto(`${base}/studio/portfolio`, { waitUntil: 'networkidle' });
    expect(!(await p.getByRole('region', { name: /^Collections/ }).count()), 'collections are on the Portfolio page');

    // 고객지원
    await p.goto(`${base}/settings/help`, { waitUntil: 'networkidle' });
    await p.getByLabel('What is it about?').selectOption({ label: 'Something isn’t working' });
    await p.getByLabel('Message').fill('E2E: the upload stops at 90% on my laptop.');
    await p.getByRole('button', { name: 'Send', exact: true }).click();
    await p.waitForURL(/\/settings\/help\/[0-9a-f-]{36}$/);
    const req = p.url();
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const staff = await ctx.newPage();
    await staff.goto(`${base}/login`); await staff.fill('input[name=email]', 'ops@lefa.local'); await staff.fill('input[name=password]', 'lefa-demo-1');
    await Promise.all([staff.waitForURL((u) => !u.pathname.startsWith('/login')), staff.click('button[type=submit]')]);
    await staff.goto(`${base}/ops/support`, { waitUntil: 'networkidle' });
    await staff.getByText('E2E: the upload stops at 90%').first().click();
    await staff.getByRole('button', { name: 'Show email' }).click();
    await staff.getByText(/@lefa\.local/).waitFor({ timeout: 5000 });
    await staff.getByRole('textbox', { name: 'Reply' }).fill('E2E: try a smaller file, we are looking into it.');
    await staff.getByRole('button', { name: 'Send', exact: true }).click();
    await staff.getByText('E2E: try a smaller file').waitFor({ timeout: 5000 });
    await shot(staff, 'ops');
    await staff.goto(`${base}/ops/audit`, { waitUntil: 'networkidle' });
    await staff.getByText('support.reveal_email').first().waitFor({ timeout: 5000 });
    await ctx.close();
    await p.goto(req, { waitUntil: 'networkidle' });
    await p.getByText('E2E: try a smaller file').waitFor({ timeout: 5000 });
    await p.getByText('Answered').first().waitFor({ timeout: 5000 });
    await p.goto(`${base}/notifications`, { waitUntil: 'networkidle' });
    await p.getByText('Lefa replied to your request').first().waitFor({ timeout: 5000 });
  },
};
