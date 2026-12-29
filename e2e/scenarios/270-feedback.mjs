// 피드백 시스템: 작성 창(종류별 안내 · 자세히 적기 · 진단 정보 미리 보기 · 첨부 · 링크 · 실패해도 내용 유지 · 다시 보내기) → 로그아웃 작성 → My Feedback → Ops 대시보드(거르기 · 상태 · 답변 · 내부 메모)
// → 알림 → 재테스트. 라이트 · 다크 axe(심각 · 치명 0), 390px 가로 스크롤 없음 · 작성 창 단추 44px
import { AxeBuilder } from '@axe-core/playwright';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

export default {
  name: 'Feedback: write it anywhere, follow it in My Feedback, triage it in Ops',
  tags: ['feedback'],
  async run({ p, b, base, expect, artifacts, ready }) {
    const shot = async (page, name, fullPage = false) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/270-${name}.png`, fullPage }); };
    const a11y = [];
    const axe = async (page, label) => {
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const title = `E2E export stops ${Date.now()}`;

    // 1. Studio에서 열기: 종류에 따라 안내가 바뀌고, 닫았다 열어도 쓴 것이 남는다. 여는 단추는 오른쪽 아래 ? 하나
    await p.goto(`${base}/studio`, { waitUntil: 'networkidle' });
    expect(await p.getByTestId('feedback-open').count() === 1, 'there is not exactly one feedback button');
    const openIt = p.getByTestId('feedback-open');
    await openIt.click();
    const dialog = p.getByRole('dialog', { name: 'Send feedback' });
    await dialog.waitFor({ timeout: 8000 });
    const kinds = await dialog.locator('.lf-fbk-types button').allInnerTexts();
    expect(kinds.map((x) => x.trim()).join('|') === 'Bug|Inconvenience|A shot I want|Work presentation|Privacy or security concern|Something else', `wrong kinds: ${kinds}`);
    const desc = dialog.getByRole('textbox', { name: 'What happened?' });
    await dialog.getByRole('button', { name: 'A shot I want' }).click();
    expect(await desc.getAttribute('placeholder') === 'What image or video do you want to make?', 'the hint did not change with the type');
    await dialog.getByRole('button', { name: 'Bug', exact: true }).click();
    expect(await desc.getAttribute('placeholder') === 'What were you doing when the problem happened?', 'the hint did not change with the type');
    const send = dialog.getByTestId('feedback-submit');
    expect(await send.isDisabled(), 'an empty form can be sent');
    // 짧은 내용만 있으면 보낼 수 있다 (나머지는 선택)
    await desc.fill('Dark');
    expect(await send.isEnabled(), 'a short description alone cannot be sent');
    await desc.fill(title);
    const details = dialog.getByRole('button', { name: /^Add details/ });
    expect(await details.getAttribute('aria-expanded') === 'false', 'the details are open before asking'); // 접힌 칸은 inert
    await details.click();
    await dialog.getByLabel('Expected result').fill('E2E expected: it finishes');
    await dialog.getByLabel('Actual result').fill('E2E actual: it stops at 80 percent');
    await dialog.getByLabel('Steps to reproduce').fill('E2E steps: export, wait');
    await dialog.getByRole('button', { name: 'Close' }).last().click();
    await dialog.waitFor({ state: 'detached', timeout: 8000 });
    await openIt.click();
    expect(await desc.inputValue() === title, 'the draft was lost on close');
    expect(await dialog.getByLabel('Expected result').inputValue() === 'E2E expected: it finishes', 'the details were lost on close');
    await dialog.getByRole('button', { name: 'Reference link', exact: true }).click();
    await dialog.getByLabel('Reference link 1').fill('https://youtube.com/watch?v=lefa');
    await dialog.getByTestId('feedback-files').setInputFiles({ name: 'screen.png', mimeType: 'image/png', buffer: PNG });
    await dialog.getByText('screen.png').waitFor({ timeout: 4000 });
    // 보낼 진단 정보의 값이 미리 보인다
    const diag = dialog.locator('.lf-fbk-diag');
    const shown = await diag.innerText();
    expect(shown.includes('/studio') && shown.includes('Chrome') && shown.includes('1440×'), `the values are not shown before sending: ${shown}`);
    await axe(p, 'dark feedback dialog');
    await shot(p, 'dialog');

    // 2. 보내기에 실패하면 내용이 남고, 다시 보내면 한 건
    await p.route('**/api/rpc/user-feedback/**', (r) => r.fulfill({ status: 404, body: '' })); // 서버에 닿지 못한 것처럼
    await send.click();
    await dialog.getByText('Your feedback wasn’t sent').waitFor({ timeout: 10000 });
    expect(await desc.inputValue() === title, 'the draft was lost after a failed send');
    await p.unroute('**/api/rpc/user-feedback/**');
    // 실패를 겪은 뒤 다시 열면 오류 기록 줄이 생기고, 처음에는 꺼져 있다
    await dialog.getByRole('button', { name: 'Close' }).last().click();
    await dialog.waitFor({ state: 'detached', timeout: 8000 });
    await openIt.click();
    expect(!(await dialog.getByRole('checkbox', { name: /Recent error messages/ }).isChecked()), 'error messages are sent without asking');
    await send.click();
    await p.getByText('We got your feedback').waitFor({ timeout: 15000 });
    const receipt = /FB-[0-9A-F]{8}/.exec(await p.getByTestId('feedback-receipt').innerText())?.[0];
    expect(receipt, 'no receipt number on the success screen');
    await axe(p, 'dark feedback sent');
    await shot(p, 'sent');
    expect(new URL(p.url()).pathname === '/studio', 'sending left the screen');
    await p.getByRole('button', { name: 'Back to what I was doing' }).click();

    // 3. My Feedback
    await p.goto(`${base}/feedback`, { waitUntil: 'networkidle' });
    expect(await p.getByRole('link', { name: new RegExp(title) }).count() === 1, 'not exactly one item in My Feedback');
    await axe(p, 'dark /feedback');
    expect((await p.getByRole('link', { name: new RegExp(title) }).innerText()).includes(receipt), 'My Feedback does not show the receipt number');
    await p.getByRole('link', { name: new RegExp(title) }).click();
    await p.getByRole('heading', { name: title }).waitFor({ timeout: 10000 });
    for (const line of ['E2E expected: it finishes', 'E2E actual: it stops at 80 percent', 'E2E steps: export, wait']) await p.getByText(line).waitFor({ timeout: 8000 });
    const detail = new URL(p.url()).pathname;
    await p.getByRole('img', { name: 'screen.png' }).waitFor({ timeout: 8000 });
    expect(await p.getByRole('img', { name: 'screen.png' }).evaluate((i) => i.complete && i.naturalWidth > 0), 'the attachment does not load');

    // 4. 운영자: 대시보드에서 찾아 답하고 상태를 바꾼다
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const q = ready(await ctx.newPage());
    await q.goto(`${base}/login`); await q.fill('input[name=email]', 'ops@lefa.local'); await q.fill('input[name=password]', 'lefa-demo-1');
    await Promise.all([q.waitForURL((u) => !u.pathname.startsWith('/login')), q.click('button[type=submit]')]);
    await q.goto(`${base}/ops/feedback?q=${receipt}`, { waitUntil: 'networkidle' });
    await axe(q, 'dark /ops/feedback');
    await shot(q, 'ops-dashboard', true);
    await q.getByRole('link', { name: title }).click();
    await q.getByRole('heading', { name: 'Triage' }).waitFor({ timeout: 10000 });
    await q.getByLabel('Priority').selectOption('high');
    await q.getByText('Saved', { exact: true }).first().waitFor({ timeout: 8000 });
    await q.getByText('Internal note (the sender can’t see it)').click();
    await q.getByLabel('Internal note', { exact: true }).fill('E2E memo for staff only');
    await q.getByRole('button', { name: 'Save note' }).click();
    await q.getByText('E2E memo for staff only').waitFor({ timeout: 8000 });
    await q.getByText('Internal note (the sender can’t see it)').click();
    await q.getByLabel('Reply to the sender').fill('E2E: we found it.');
    await q.getByRole('button', { name: 'Send', exact: true }).click();
    await q.locator('.lf-fbk-thread').getByText('E2E: we found it.').waitFor({ timeout: 8000 });
    await q.getByLabel('Status').selectOption('done');
    await q.getByLabel(/^What changed/).fill('E2E: exports no longer stop.');
    await q.getByRole('button', { name: 'Update status' }).click();
    await q.getByText('Status history').waitFor({ timeout: 8000 });
    await axe(q, 'dark /ops/feedback/:id');
    await shot(q, 'ops-detail', true);

    // 5. 보낸 사람: 알림 · 답변 · 개선 내용 · 재테스트. 내부 메모는 없다
    await p.goto(`${base}/notifications`, { waitUntil: 'networkidle' });
    await p.getByText('Your feedback status changed').first().waitFor({ timeout: 10000 });
    await p.getByText('Lefa replied to your feedback').first().waitFor({ timeout: 4000 });
    await p.goto(base + detail, { waitUntil: 'networkidle' });
    await p.getByText('E2E: exports no longer stop.').first().waitFor({ timeout: 10000 });
    await p.getByText('E2E: we found it.').waitFor({ timeout: 4000 });
    expect(await p.getByText('E2E memo for staff only').count() === 0, 'the sender can see the internal note');
    await p.getByRole('button', { name: 'Works for me now' }).click();
    await p.getByText('Retest: works now').waitFor({ timeout: 8000 });
    await shot(p, 'detail', true);
    await p.goto(`${base}/ops/feedback`, { waitUntil: 'networkidle' });
    expect(await p.getByRole('heading', { name: 'Feedback Dashboard' }).count() === 0, 'a member can open the dashboard');

    // 5-1. 내용만 적어 보내면 제목은 내용에서 만들고, 운영 화면에 작업 단계가 보인다
    const short = `E2E only a short note ${Date.now()}`;
    await p.goto(`${base}/library?tab=parts`, { waitUntil: 'networkidle' });
    await p.locator('[data-testid=feedback-open]:visible').first().click();
    await dialog.getByRole('textbox', { name: 'What happened?' }).fill(short);
    await dialog.getByTestId('feedback-submit').click();
    await p.getByTestId('feedback-receipt').waitFor({ timeout: 15000 });
    await q.goto(`${base}/ops/feedback?q=${encodeURIComponent(short)}`, { waitUntil: 'networkidle' });
    await q.getByRole('link', { name: short }).click();
    await q.getByRole('heading', { name: 'Triage' }).waitFor({ timeout: 10000 });
    expect((await q.locator('.lf-fbk-facts').innerText()).includes('tab=parts'), 'the work step is missing in Ops');

    // 5-2. 로그아웃: 같은 ? 단추로 보낸다. 첨부 · 링크는 없고, 끈 항목은 보내지 않는다
    const out = await b.newContext({ viewport: { width: 1440, height: 900 } }); const o = ready(await out.newPage());
    await o.goto(`${base}/explore`, { waitUntil: 'networkidle' });
    const work = await o.locator('a[href^="/projects/"]').first().getAttribute('href');
    await o.goto(base + work, { waitUntil: 'networkidle' });
    await o.getByTestId('feedback-open').click();
    const anon = o.getByRole('dialog', { name: 'Send feedback' }); await anon.waitFor({ timeout: 8000 });
    await anon.getByText('Log in to attach photos or videos').waitFor({ timeout: 4000 });
    expect(await anon.getByTestId('feedback-files').count() === 0 && await anon.getByRole('button', { name: 'Reference link' }).count() === 0, 'a visitor can attach');
    expect(await anon.locator('.lf-fbk-diag input').count() === 2, 'a visitor is offered more than the screen and the browser');
    expect((await anon.locator('.lf-fbk-diag').innerText()).includes('/projects/…'), 'the work id is shown in the preview');
    const note = `E2E visitor note ${Date.now()}`;
    await anon.getByRole('textbox', { name: 'What happened?' }).fill(note);
    for (const name of ['Screen', 'Browser']) await anon.locator('.lf-fbk-diag__name', { hasText: name }).click();
    await axe(o, 'dark visitor feedback dialog');
    await shot(o, 'visitor-dialog');
    const [sending] = await Promise.all([o.waitForRequest((r) => r.method() === 'POST' && r.url().includes('/api/rpc/user-feedback/')), anon.getByTestId('feedback-submit').click()]);
    const body = sending.postData() ?? '';
    expect(body.includes(note) && !/name="(page|diagnostics|include|projectPage|stage)"/.test(body) && !body.includes('/projects/'), `what was turned off was sent: ${body}`);
    await o.getByText('We can’t reply to you.', { exact: false }).waitFor({ timeout: 15000 });
    expect(/FB-[0-9A-F]{8}/.test(await o.getByTestId('feedback-receipt').innerText()), 'a visitor gets no receipt number');
    expect(await o.getByRole('link', { name: 'Open it in My Feedback' }).count() === 0, 'a visitor is linked to My Feedback');
    await axe(o, 'dark visitor feedback sent');
    await shot(o, 'visitor-sent');
    await q.goto(`${base}/ops/feedback?q=${encodeURIComponent(note)}`, { waitUntil: 'networkidle' });
    expect(await q.getByRole('link', { name: note }).count() === 1, 'the visitor feedback is not in Ops');
    await out.close();
    const outLight = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await outLight.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const v = ready(await outLight.newPage());
    await v.goto(base + work, { waitUntil: 'networkidle' });
    await v.getByTestId('feedback-open').click();
    await v.getByRole('dialog').waitFor({ timeout: 8000 });
    await axe(v, 'light visitor phone dialog');
    expect(await v.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 1, 'the visitor dialog is wider than the phone');
    await shot(v, 'visitor-phone-dialog');
    await outLight.close();

    // 6. 라이트 · 휴대폰 390px
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    for (const path of ['/feedback', detail]) { await l.goto(base + path, { waitUntil: 'networkidle' }); await axe(l, `light ${path}`); }
    await l.locator('[data-testid=feedback-open]:visible').first().click();
    await l.getByRole('dialog').waitFor({ timeout: 8000 });
    await axe(l, 'light feedback dialog');
    await light.close();

    const wide = []; const small = [];
    for (const [state, paths] of [[storageState, ['/explore', '/studio', '/feedback', detail]], [await ctx.storageState(), ['/ops/feedback', detail.replace('/feedback/', '/ops/feedback/')]]]) {
      const phone = await b.newContext({ storageState: state, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const m = ready(await phone.newPage());
      for (const path of paths) {
        await m.goto(base + path, { waitUntil: 'networkidle' });
        const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (over > 1) wide.push(`${path} is ${over}px wider than the screen`);
      }
      if (paths[0] === '/explore') {
        await m.goto(`${base}/explore`, { waitUntil: 'networkidle' });
        await m.locator('[data-testid=feedback-open]:visible').first().click();
        const d = m.getByRole('dialog'); await d.waitFor({ timeout: 8000 });
        await d.getByRole('button', { name: /^Add details/ }).click();
        await m.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
        small.push(...await d.evaluate((el) => [...el.querySelectorAll('button, select, input:not([type=checkbox]):not([type=file]), textarea')].filter((x) => x.getClientRects().length).map((x) => ({ n: x.getAttribute('aria-label') || x.textContent?.trim() || x.tagName, r: x.getBoundingClientRect() })).filter((x) => x.r.height < 43.5).map((x) => `${x.n}: ${Math.round(x.r.width)}×${Math.round(x.r.height)}`)));
        await shot(m, 'mobile-dialog');
      }
      await phone.close();
    }
    await ctx.close();
    expect(!wide.length, wide.join('\n'));
    expect(!small.length, `smaller than 44px in the dialog: ${small.join(', ')}`);
    expect(!a11y.length, a11y.join('\n'));
  },
};
