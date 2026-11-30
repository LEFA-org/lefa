// E2E-15 · 신고 → 운영자가 숨김 → 직접 주소 · 검색 · 피드에서 사라짐 → 주인은 사유를 보고 이의 제기 → 운영자가 받아들여 복구 → 감사 로그
const POST = 'The fire is 300 transparent orange pieces stacked on a single axle.';
export default {
  name: 'a report is reviewed, the post hidden everywhere, appealed and restored',
  tags: ['moderation'],
  async run({ p, b, base, expect, artifacts }) {
    const shot = async (page, name) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/23-${name}.png`, fullPage: true }); };
    const signIn = async (email) => {
      const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const q = await ctx.newPage();
      await q.goto(`${base}/login`); await q.fill('input[name=email]', email); await q.fill('input[name=password]', 'lefa-demo-1');
      await Promise.all([q.waitForURL((u) => !u.pathname.startsWith('/login')), q.click('button[type=submit]')]);
      return { ctx, q };
    };
    // 방문자(가입한 E2E 사용자)가 신고한다
    await p.goto(`${base}/search?q=${encodeURIComponent('transparent orange pieces stacked')}`, { waitUntil: 'networkidle' });
    await p.getByText(POST).first().click();
    await p.waitForURL(/\/posts\/[0-9a-f-]{36}/);
    const postUrl = p.url().split('?')[0];
    await p.getByRole('button', { name: 'More' }).first().click();
    await p.getByRole('menuitem', { name: 'Report post' }).click();
    await p.getByRole('dialog').getByText('Spam or advertising').click();
    await p.getByRole('dialog').getByRole('button', { name: 'Report' }).click();
    await p.getByText('Thanks — we’ll review it.').waitFor({ timeout: 5000 });

    // 운영자: 신고 목록 → 검토 → 숨김
    const staff = await signIn('ops@lefa.local');
    await staff.q.goto(`${base}/ops/reports`, { waitUntil: 'networkidle' });
    await staff.q.getByText(/The fire is 300/).first().click();
    await staff.q.getByRole('heading', { name: 'Decide' }).waitFor({ timeout: 8000 });
    await shot(staff.q, 'review');
    await staff.q.getByLabel(/Message to/).fill('E2E: this looks like an ad.');
    await staff.q.getByRole('button', { name: 'Hide post' }).click();
    await staff.q.getByRole('heading', { name: 'Hidden' }).waitFor({ timeout: 8000 });

    // 방문자에게는 어디에도 없다: 직접 주소 · 검색 · 피드
    await p.goto(postUrl, { waitUntil: 'networkidle' });
    expect(!(await p.getByText(POST).count()), 'the hidden post still opens for a visitor');
    await p.goto(`${base}/search?q=${encodeURIComponent('transparent orange pieces stacked')}`, { waitUntil: 'networkidle' });
    expect(!(await p.getByText(POST).count()), 'the hidden post is still in search');
    await p.goto(`${base}/explore?tab=trending`, { waitUntil: 'networkidle' });
    expect(!(await p.getByText(POST).count()), 'the hidden post is still in the feed');

    // 주인(mira)은 사유를 보고 이의 제기한다
    const owner = await signIn('mira@lefa.local');
    await owner.q.goto(postUrl, { waitUntil: 'networkidle' });
    await owner.q.getByText('Hidden by Lefa — Spam or advertising').waitFor({ timeout: 8000 });
    await shot(owner.q, 'owner');
    await owner.q.getByRole('button', { name: 'Appeal' }).click();
    await owner.q.getByRole('dialog').locator('textarea').fill('E2E: this is my own build, not an ad.');
    await owner.q.getByRole('dialog').getByRole('button', { name: 'Send appeal' }).click();
    await owner.q.getByText(/Your appeal is with us/).waitFor({ timeout: 8000 });

    // 운영자가 받아들인다 → 다시 보인다 · 감사 로그에 남는다
    await staff.q.goto(`${base}/ops/reports`, { waitUntil: 'networkidle' });
    await staff.q.getByRole('region', { name: 'Appeals' }).getByText(/The fire is 300/).first().click();
    await staff.q.getByRole('button', { name: 'Accept and restore' }).click();
    await staff.q.getByText('Restored', { exact: true }).first().waitFor({ timeout: 8000 });
    await p.goto(postUrl, { waitUntil: 'networkidle' });
    await p.getByText(POST).first().waitFor({ timeout: 8000 });
    await staff.q.goto(`${base}/ops/audit`, { waitUntil: 'networkidle' });
    for (const a of ['content.hide', 'appeal.create', 'content.restore']) await staff.q.getByText(a).first().waitFor({ timeout: 5000 });
    await shot(staff.q, 'audit');
    await owner.q.goto(`${base}/notifications`, { waitUntil: 'networkidle' });
    await owner.q.getByText('Lefa restored your').first().waitFor({ timeout: 5000 });
    await staff.ctx.close(); await owner.ctx.close();
  },
};
