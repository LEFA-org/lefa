// S2 · Figma FND01 ~ 13 · OPS-A1 ~ F1: Founding Creators — 공개 페이지(로그인 안 하면 "Log in to apply") → 지원(https 검사 · 한 번만) → 운영자가 승인 →
// 알림 · 내 지원서 · 설정 › 혜택 · 프로필 배지 → 의견 보내기(짧으면 막힘) → 운영자가 읽음 → 운영자가 혜택을 주고 배지를 거둔다 → 배지가 사라지고 혜택 화면에 "Removed".
// 새 화면은 라이트 · 다크에서 axe(심각 · 치명 0), 390px에서 가로로 넘치지 않는다
import { AxeBuilder } from '@axe-core/playwright';

export default {
  name: 'Founding Creators: apply, approve, badge and benefits, feedback, grant and revoke',
  tags: ['founding'],
  async run({ p, b, base, expect, artifacts, ready }) {
    const shot = async (page, name) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/55-${name}.png`, fullPage: true }); };
    const signIn = async (email) => {
      const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const q = ready(await ctx.newPage());
      await q.goto(`${base}/login`); await q.fill('input[name=email]', email); await q.fill('input[name=password]', 'lefa-demo-1');
      await Promise.all([q.waitForURL((u) => !u.pathname.startsWith('/login')), q.click('button[type=submit]')]);
      return { ctx, q };
    };
    const a11y = [];
    const axe = async (page, label) => {
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };

    // 1. 로그인 안 한 방문자: 혜택 · 조건 · 질문, 지원하려면 로그인
    const anon = await b.newContext({ viewport: { width: 1440, height: 900 } }); const v = ready(await anon.newPage());
    await v.goto(`${base}/founding-creators`, { waitUntil: 'networkidle' });
    await v.getByRole('heading', { name: 'Help shape Lefa from the start.' }).waitFor({ timeout: 10000 });
    expect(await v.getByRole('heading', { name: 'Conditions' }).count() === 1 && await v.getByText(/spots in this round\./).count() === 1, 'the conditions are missing');
    expect(await v.getByRole('button', { name: 'Do I need a 3D model to apply?' }).count() === 1, 'the questions are missing');
    await shot(v, 'public');
    await v.getByRole('link', { name: 'Apply', exact: true }).first().click();
    await v.waitForURL(/\/founding-creators\/apply/);
    await v.getByRole('heading', { name: 'Log in to apply' }).waitFor({ timeout: 10000 });
    await anon.close();

    // 2. 지원: http 링크는 막히고, 고치면 보내진다. 두 번은 안 된다
    await p.goto(`${base}/studio/portfolio`);
    const handle = await p.getByLabel('Handle').inputValue();
    expect(!!handle, 'the E2E account has no handle');
    await p.goto(`${base}/founding-creators/apply`);
    await p.getByRole('heading', { name: 'Apply as a Founding Creator' }).waitFor({ timeout: 10000 });
    const send = p.getByRole('button', { name: 'Send application' });
    expect(await send.isDisabled(), 'Send application is enabled before anything is filled in');
    await p.getByRole('button', { name: 'Mecha' }).click();
    await p.getByRole('button', { name: 'Technic' }).click();
    await p.getByLabel('Link 1').fill('http://instagram.com/e2e-builder');
    await p.getByLabel('What would you like Lefa to do for you?').fill('E2E: turntable videos for Reels.');
    await p.getByText('I build these myself, or have the right to share them.').click();
    await p.getByText('I’ve read the benefits and conditions.').click();
    await shot(p, 'apply');
    await send.click();
    await p.getByText('Link 1 must start with https://.').first().waitFor({ timeout: 8000 });
    expect(await p.getByLabel('What would you like Lefa to do for you?').inputValue() === 'E2E: turntable videos for Reels.', 'the form lost what was written');
    await p.getByLabel('Link 1').fill(`https://instagram.com/${handle}`);
    await send.click();
    await p.waitForURL(/\/founding-creators\/application/);
    await p.getByRole('heading', { name: 'Application received' }).waitFor({ timeout: 10000 });
    expect(await p.getByText('Mecha, Technic').count() === 1, 'What you sent does not list the builds');
    await shot(p, 'received');
    await axe(p, 'dark /founding-creators/application (received)');
    await p.goto(`${base}/founding-creators/apply`);
    await p.getByText('You’ve already applied').waitFor({ timeout: 8000 });

    // 3. 운영자: 목록에서 찾아 승인 (일반 회원에게는 Ops가 없다)
    await p.goto(`${base}/ops/applications`);
    expect(await p.getByRole('heading', { name: 'Decide' }).count() === 0 && !(await p.getByText('Staff only').count()), 'a member can open Ops › Applications');
    const staff = await signIn('ops@lefa.local');
    await staff.q.goto(`${base}/ops/applications?s=received&q=${handle}`);
    await staff.q.getByRole('link', { name: new RegExp(`@${handle}`) }).click();
    await staff.q.getByRole('heading', { name: 'Decide' }).waitFor({ timeout: 10000 });
    await staff.q.getByText('Reject', { exact: true }).click();
    expect(await staff.q.getByRole('button', { name: 'Reject application' }).isDisabled(), 'reject is possible without a message');
    await shot(staff.q, 'ops-reject');
    await staff.q.getByText('Approve — make them a Founding Creator').click();
    await staff.q.getByLabel(/^Note to/).fill('E2E: welcome!');
    await shot(staff.q, 'ops-approve');
    await staff.q.getByRole('button', { name: 'Approve and grant' }).click();
    await staff.q.getByRole('heading', { name: 'Decision' }).waitFor({ timeout: 10000 });
    await staff.q.goto(`${base}/ops/applications`);
    await shot(staff.q, 'ops-applications');

    // 4. 지원한 사람: 알림 · 승인 화면 · 혜택 · 프로필 배지
    await p.goto(`${base}/notifications`);
    await p.getByText('You’re a Founding Creator').first().waitFor({ timeout: 10000 });
    await p.goto(`${base}/founding-creators/application`);
    await p.getByRole('heading', { name: 'You’re a Founding Creator' }).waitFor({ timeout: 10000 });
    expect(await p.getByText('E2E: welcome!').count() > 0, 'the note from Lefa is missing');
    await shot(p, 'approved');
    await axe(p, 'dark /founding-creators/application (approved)');
    await p.goto(`${base}/settings/benefits`);
    await p.getByRole('heading', { name: 'Founding Creator', exact: true }).waitFor({ timeout: 10000 });
    expect(await p.getByText('Showing', { exact: true }).count() === 1, 'the badge is not showing in Benefits');
    await shot(p, 'benefits');
    await p.goto(`${base}/@${handle}`);
    await p.locator('.lf-profile-head').getByText('Founding Creator').waitFor({ timeout: 10000 });
    await p.goto(`${base}/founding-creators`);
    await p.getByRole('link', { name: 'Open Benefits' }).first().waitFor({ timeout: 8000 });

    // 5. 의견 보내기: 짧으면 막히고, 보내면 Sent → 운영자가 읽으면 Read
    await p.goto(`${base}/settings/help?tab=feedback`);
    await p.getByRole('heading', { name: 'Send feedback to Lefa' }).waitFor({ timeout: 10000 });
    await p.getByRole('button', { name: 'Idea' }).click();
    const msg = p.getByLabel('Message');
    await msg.fill('Nice'); await msg.blur();
    await p.getByText('Write at least 10 characters.').waitFor({ timeout: 5000 });
    expect(await p.getByRole('button', { name: 'Send feedback' }).isDisabled(), 'a too-short message can be sent');
    const text = `E2E ${Date.now()}: could the turntable stop for a second at the front?`;
    await msg.fill(text);
    await p.getByRole('button', { name: 'Send feedback' }).click();
    await p.getByText('Thanks — the Lefa team has it').waitFor({ timeout: 10000 });
    await p.locator('tr', { hasText: text }).getByText('Sent', { exact: true }).waitFor({ timeout: 8000 });
    await shot(p, 'feedback');
    await staff.q.goto(`${base}/ops/feedback?s=all&q=${encodeURIComponent(`@${handle}`)}`);
    const row = staff.q.locator('tr', { hasText: text });
    await row.waitFor({ timeout: 10000 });
    await shot(staff.q, 'ops-feedback');
    await row.getByRole('button', { name: 'Mark as read' }).click();
    await row.getByRole('button', { name: 'Mark as new' }).waitFor({ timeout: 8000 });
    await p.reload();
    await p.locator('tr', { hasText: text }).getByText('Read', { exact: true }).waitFor({ timeout: 8000 });

    // 6. 운영자: 혜택 주기 · 배지 거두기 (다른 Founding 혜택도 함께)
    await staff.q.goto(`${base}/ops/entitlements?q=${handle}`);
    await staff.q.getByRole('button', { name: 'Grant a benefit' }).click();
    const grant = staff.q.getByRole('dialog', { name: 'Grant a benefit' });
    await grant.getByLabel('Account').fill(`@${handle}`);
    await grant.getByLabel('Kind').selectOption('media_image_monthly');
    await grant.getByLabel('Reason').fill('E2E: winter build contest');
    await shot(staff.q, 'ops-grant');
    await grant.getByRole('button', { name: 'Grant' }).click();
    await grant.waitFor({ state: 'detached', timeout: 8000 });
    await staff.q.getByRole('button', { name: /^Revoke Founding Creator badge from/ }).click();
    const revoke = staff.q.getByRole('dialog');
    await revoke.getByText(/^Also revoke the other Founding benefits \(2\)$/).waitFor({ timeout: 5000 });
    await revoke.getByLabel(/^Message to/).fill('E2E: removed for the test.');
    await shot(staff.q, 'ops-revoke');
    await revoke.getByRole('button', { name: 'Revoke' }).click();
    await revoke.waitFor({ state: 'detached', timeout: 8000 });
    await staff.q.goto(`${base}/ops/entitlements?s=all&q=${handle}`);
    await shot(staff.q, 'ops-entitlements');
    expect(await staff.q.getByText('Revoked', { exact: true }).count() === 3, 'the badge and the other Founding benefits were not all revoked');
    await staff.ctx.close();

    await p.goto(`${base}/@${handle}`);
    await p.locator('.lf-profile-head h1').waitFor({ timeout: 8000 });
    expect(!(await p.locator('.lf-profile-head').getByText('Founding Creator').count()), 'the badge still shows after it was revoked');
    await p.goto(`${base}/settings/benefits`);
    await p.getByText('Your Founding Creator badge was removed').waitFor({ timeout: 10000 });
    expect(await p.getByText('E2E: removed for the test.').count() === 1 && await p.getByRole('heading', { name: 'Granted by Lefa' }).count() === 1, 'Benefits does not show the removal and the grant');
    await shot(p, 'benefits-removed');

    // 7. 라이트 테마 · 휴대폰 (390px)
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    for (const path of ['/founding-creators', '/founding-creators/application', '/settings/benefits', '/settings/help?tab=feedback']) { await l.goto(base + path, { waitUntil: 'networkidle' }); await axe(l, `light ${path}`); }
    await light.close();
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage()); const wide = [];
    for (const path of ['/founding-creators', '/founding-creators/apply', '/founding-creators/application', '/settings/benefits', '/settings/help?tab=feedback']) {
      await m.goto(base + path, { waitUntil: 'networkidle' });
      const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 1) wide.push(`${path} is ${over}px wider than the screen`);
      if (path === '/founding-creators') await shot(m, 'mobile-public');
      if (path === '/founding-creators') {
        // 넓은 화면의 머리글 오른쪽: 실제 Founding Creator가 있으면 그 카드, 없으면 모양 그림 — 비어 있지 않다 (모바일에서는 숨는다)
        const wideCtx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const wp = await wideCtx.newPage();
        await wp.goto(base + path, { waitUntil: 'networkidle' });
        expect(await wp.locator('.lf-land-hero__art .lf-fnd-card').isVisible(), 'the Founding Creators hero has an empty right side');
        await wideCtx.close();
      }
    }
    await phone.close();
    expect(!wide.length, wide.join('\n'));
    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
