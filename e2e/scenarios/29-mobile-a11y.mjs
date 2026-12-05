// 01-04 · 01-05: 주요 화면을 라이트 · 다크 두 테마에서 axe(WCAG 2 A · AA)로 검사 — 심각(serious) · 치명(critical) 0,
// 휴대폰 크기(390×844)에서 가로로 넘치는 화면이 없고 아래 탭으로 오갈 수 있다
import { AxeBuilder } from '@axe-core/playwright';

export default {
  name: 'key pages pass accessibility checks in light and dark, and fit a phone screen',
  tags: ['a11y', 'mobile'],
  async run({ p, b, base, expect, state }) {
    // 시드의 공개 프로젝트 하나와 내 Studio 프로젝트 하나
    await p.goto(`${base}/search?q=Himeji`, { waitUntil: 'networkidle' });
    const project = await p.locator('a[href^="/projects/"]', { hasText: 'Himeji Castle' }).first().getAttribute('href');
    await p.goto(`${base}/studio/projects`, { waitUntil: 'networkidle' });
    const mine = await p.locator('a[href^="/studio/projects/"]').filter({ hasNotText: 'New' }).first().getAttribute('href').catch(() => null);
    const pages = ['/explore', '/explore?view=gallery', '/search?q=castle', project, '/@sana', '/creators', '/library', '/notifications', '/studio', mine, '/studio/stats', '/studio/stats?tab=invites', '/settings/profile', '/founding-creators', '/founding-creators/apply', '/settings/benefits', '/settings/help?tab=feedback', '/for-creators', '/login', '/tools', '/tools/media', '/tools/media/try', '/studio/media', '/studio/media/new'].filter(Boolean);
    const storageState = await p.context().storageState();
    const problems = [];

    for (const theme of ['light', 'dark']) {
      const ctx = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
      await ctx.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
      const q = await ctx.newPage();
      for (const path of pages) {
        // 창작자 랜딩과 로그인 화면은 로그인 안 한 사람으로
        if (path === '/for-creators' || path === '/login') await ctx.clearCookies({ name: 'lefa_session' });
        await q.goto(base + path, { waitUntil: 'networkidle' });
        if (process.env.E2E_SHOTS === '1' && ['/library', '/notifications'].includes(path)) await q.screenshot({ path: `.e2e-artifacts/29-${path.slice(1)}-${theme}.png` });
        const r = await new AxeBuilder({ page: q }).withTags(['wcag2a', 'wcag2aa']).analyze();
        for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) {
          problems.push(`${theme} ${path}: ${v.id} (${v.impact}) × ${v.nodes.length} — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
        }
      }
      await ctx.close();
    }
    if (process.env.E2E_A11Y_REPORT === '1') console.log(problems.join('\n'));
    expect(!problems.length, `accessibility problems:\n${problems.join('\n')}`);

    // 휴대폰: 가로로 넘치지 않는다, 아래 탭으로 오간다
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = await phone.newPage();
    const wide = [];
    for (const path of pages.filter((x) => x !== '/login')) {
      await m.goto(base + path, { waitUntil: 'networkidle' });
      const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 1) wide.push(`${path} is ${over}px wider than the screen`);
    }
    expect(!wide.length, wide.join('\n'));
    await m.goto(`${base}/explore`, { waitUntil: 'networkidle' });
    const tabs = m.getByRole('navigation', { name: /tab|primary|main/i }).last();
    await m.getByRole('link', { name: 'Search', exact: true }).last().click(); await m.waitForURL(/\/search/);
    await m.getByRole('link', { name: 'Library', exact: true }).last().click(); await m.waitForURL(/\/library/);
    await m.getByRole('link', { name: 'Explore', exact: true }).last().click(); await m.waitForURL(/\/explore/);
    void tabs; void state;
    await phone.close();
  },
};
