// GLB-10 · Ops › Funnel: 운영자(ops@lefa.local)가 Ops 탭에서 퍼널을 연다 → 네 단계 · 정의 · "한 사람의 경로가 아니다" 문구 →
// 로그인하지 않은 브라우저가 창작자 랜딩(/for-creators)을 열면(진짜 landing_view) 랜딩 방문이 하나 는다 · 작은 유입처 이름은 화면에 없다 → 기간 7 · 30 · 90 →
// 일반 회원(samples)은 404 → axe(라이트 · 다크, 심각 · 치명 0) → 휴대폰 390px에서 가로로 넘치지 않는다
import { AxeBuilder } from '@axe-core/playwright';

// 방문자 키는 IP · 브라우저 · 날짜로 정해진다 — 같은 날 다시 돌려도 새 방문자가 되게 실행마다 브라우저 문자열 · utm을 바꾼다
const RUN = Date.now().toString(36);
const UA = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 e2e-funnel-${RUN}`;

export default {
  name: 'staff read the site funnel in Ops › Funnel, members cannot open it',
  tags: ['ops', 'analytics', 'a11y', 'mobile'],
  async run({ b, base, expect, artifacts, ready }) {
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/61-${n}.png`, fullPage: true }); };
    const signIn = async (email, opts = {}) => {
      const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, ...opts }); const q = ready(await ctx.newPage());
      await q.goto(`${base}/login`); await q.fill('input[name=email]', email); await q.fill('input[name=password]', 'lefa-demo-1');
      await Promise.all([q.waitForURL((u) => !u.pathname.startsWith('/login')), q.click('button[type=submit]')]);
      return { ctx, q };
    };
    const a11y = [];
    const axe = async (page, label) => {
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const landing = async (q) => Number((await q.locator('[data-step="landing"] .lf-an-kpi__num').innerText()).replace(/[^\d]/g, ''));

    // 1. 운영자: Ops 탭의 Funnel → 네 단계 · 날짜(UTC) · 정의 · 경로가 아니라는 문구
    const staff = await signIn('ops@lefa.local');
    const s = staff.q;
    await s.goto(`${base}/ops/reports`, { waitUntil: 'networkidle' });
    await s.getByRole('navigation', { name: 'Ops' }).getByRole('link', { name: 'Funnel' }).click();
    await s.waitForURL((u) => u.pathname === '/ops/funnel');
    await s.getByRole('heading', { name: 'Funnel', level: 2 }).waitFor({ timeout: 10000 });
    expect(await s.getByRole('navigation', { name: 'Ops' }).getByRole('link', { name: 'Funnel' }).getAttribute('aria-current') === 'page', 'the Ops tab is not marked current');
    await s.getByText('Counts per day, not a path of one person.').waitFor();
    const steps = s.getByRole('list', { name: 'Funnel steps' }).getByRole('listitem');
    expect(await steps.count() === 4, `the funnel has ${await steps.count()} steps`);
    for (const h of ['Landing views', 'Sign-ups', 'First work published', 'Work shared']) expect(await s.getByRole('heading', { name: h, level: 3 }).count() === 1, `the ${h} step is missing`);
    await s.getByText('Accounts that published their first work in this period, with no earlier publish on record.').waitFor();
    await s.getByText(/^Accounts whose work someone else shared from its page/).waitFor();
    await s.getByRole('heading', { name: 'How these are counted' }).waitFor();
    await s.getByRole('heading', { name: 'By source' }).waitFor();
    expect(await s.getByRole('img', { name: 'Days start at midnight UTC.' }).count() === 1, 'the dates do not explain that days start at UTC midnight');
    expect(await s.getByRole('radio', { name: '30 days' }).getAttribute('aria-checked') === 'true', '30 days is not the default');
    expect(!(await s.getByText(/NaN|Infinity/).count()), 'the funnel shows NaN');
    const before = await landing(s);
    await shot(s, 'staff');

    // 2. 로그인하지 않은 방문자가 랜딩을 연다 → 브라우저가 landing_view를 보낸다 → 랜딩 방문이 하나 는다 (작은 유입처 이름은 보이지 않는다)
    const anon = await b.newContext({ viewport: { width: 1440, height: 900 }, userAgent: UA }); const v = ready(await anon.newPage());
    const sent = v.waitForResponse((r) => r.url().endsWith('/api/events') && r.request().method() === 'POST' && (r.request().postData() ?? '').includes('landing_view'), { timeout: 15000 });
    await v.goto(`${base}/for-creators?utm_source=e2e-funnel-${RUN}`);
    expect((await sent).status() === 204, 'the landing view was not accepted');
    await anon.close();
    let after = before;
    for (let i = 0; i < 10 && after !== before + 1; i++) { await s.reload({ waitUntil: 'networkidle' }); await s.locator('[data-step="landing"]').waitFor(); after = await landing(s); }
    expect(after === before + 1, `landing views went from ${before} to ${after}`);
    expect(!(await s.getByText(`e2e-funnel-${RUN}`).count()), 'a source with one landing view is shown by name');

    // 3. 기간: 90일 · 7일 (주소에 남는다), 30일은 기본 주소
    await s.getByRole('radio', { name: '90 days' }).click();
    await s.waitForURL((u) => u.searchParams.get('days') === '90');
    await s.locator('.lf-an-dates', { hasText: 'compared with' }).waitFor();
    await s.getByRole('img', { name: 'Days start at midnight UTC.' }).waitFor();
    expect(await s.getByText('vs previous 90 days').count() + await s.getByText('Nothing to compare yet').count() + await s.locator('.lf-an-delta').count() >= 4, 'the 90-day comparison is missing');
    await s.getByRole('radio', { name: '7 days' }).click();
    await s.waitForURL((u) => u.searchParams.get('days') === '7');
    await s.locator('[data-step="landing"]').waitFor();
    expect(await landing(s) >= 1, 'today’s landing view is not in the last 7 days');
    await shot(s, 'staff-7');
    await s.getByRole('radio', { name: '30 days' }).click();
    await s.waitForURL((u) => u.pathname === '/ops/funnel' && !u.searchParams.has('days'));
    await axe(s, 'dark /ops/funnel');
    const storageState = await staff.ctx.storageState();
    await staff.ctx.close();

    // 4. 일반 회원: 같은 주소는 404 (Ops 탭도 숫자도 없다)
    const member = await signIn('samples@lefa.local');
    await member.q.goto(`${base}/ops/funnel`);
    await member.q.getByText('Page not found').first().waitFor({ timeout: 10000 });
    expect(!(await member.q.getByText('Counts per day, not a path of one person.').count()) && !(await member.q.getByText('Staff only').count()), 'a member can open Ops › Funnel');
    const api = await member.q.request.get(`${base}/api/load/ops-funnel?__p=%7B%7D&__path=%2Fops%2Ffunnel`);
    expect((await api.text()).includes('notFound') && !(await api.text()).includes('steps'), 'the API gives a member the funnel');
    await member.ctx.close();

    // 5. 라이트 테마 · 휴대폰 (390px)
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(`${base}/ops/funnel?days=7`, { waitUntil: 'networkidle' }); await l.locator('[data-step="shared"]').waitFor();
    await axe(l, 'light /ops/funnel');
    await light.close();
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(`${base}/ops/funnel`, { waitUntil: 'networkidle' }); await m.locator('[data-step="shared"]').waitFor();
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await shot(m, 'mobile');
    await phone.close();
    expect(over <= 1, `/ops/funnel is ${over}px wider than the phone`);
    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
