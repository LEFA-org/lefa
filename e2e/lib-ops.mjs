// Ops 새 화면 시나리오(382 · 383)가 같이 쓰는 것: 운영자 로그인 · 두 테마 × 두 폭 점검(axe · 가로 넘침 · 휴대폰 44px) · 화면 캡처(E2E_SHOTS=1)
import { AxeBuilder } from '@axe-core/playwright';
import { execFileSync } from 'node:child_process';
import { findSmallTargets, ready } from './lib.mjs';

export const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
/** CBT 단계에서는 운영 화면이 테스터 주소(beta)에 있다 */
export const opsHost = (base) => (process.env.SERVICE_PHASE === 'CBT' ? process.env.BETA_URL.replace(/\/$/, '') : base);

export function opsTools({ b, expect, artifacts, base }) {
  const contexts = [], errors = [], problems = [];
  const host = opsHost(base);
  const open = async (width = 1440, height = width < 800 ? 844 : 900) => {
    const ctx = await b.newContext({ viewport: { width, height } }); contexts.push(ctx);
    const p = ready(await ctx.newPage());
    p.on('pageerror', (e) => errors.push(e.message));
    return p;
  };
  const login = async (email, width = 1440) => {
    const p = await open(width);
    await p.goto(`${host}/login`);
    await p.fill('input[name=email]', email); await p.fill('input[name=password]', 'lefa-demo-1');
    await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login')), p.click('button[type=submit]')]);
    return p;
  };
  const settle = (p) => p.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => null))));
  /** 지금 화면을 라이트 · 다크로: axe(심각 · 치명만 모으지 않고 wcag2a/aa 전부), 가로 넘침, (휴대폰) 누르는 곳 44px. 폭은 지금 창 그대로 */
  const audit = async (p, name, { shots = true } = {}) => {
    const { width } = p.viewportSize();
    for (const theme of ['light', 'dark']) {
      await p.emulateMedia({ colorScheme: theme });
      await p.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
      await p.waitForTimeout(200); await settle(p);
      const r = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa']).analyze();
      if (r.violations.length) problems.push(`${name} ${theme} ${width}: ${r.violations.map((v) => `${v.id} ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`).join(', ')}`);
      const over = await p.evaluate(() => Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, document.body.scrollWidth - document.body.clientWidth));
      if (over > 0) problems.push(`${name} ${theme} ${width}: scrolls sideways by ${over}px`);
      if (width <= 390) {
        const small = (await p.evaluate(findSmallTargets)).filter((x) => !x.inline);
        if (small.length) problems.push(`${name} ${theme} ${width}: small targets ${JSON.stringify(small.slice(0, 4))}`);
      }
      if (shots && process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/${name}-${theme}-${width === 1440 ? 'd' : 'm'}.png` });
    }
    await p.emulateMedia({ colorScheme: 'light' }); await p.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  };
  /** 1440 → 390 두 폭으로 (끝나면 1440으로) */
  const both = async (p, name, beforePhone) => {
    await p.setViewportSize({ width: 1440, height: 900 }); await audit(p, name);
    await p.setViewportSize({ width: 390, height: 844 }); if (beforePhone) await beforePhone(); await audit(p, name);
    await p.setViewportSize({ width: 1440, height: 900 });
  };
  const done = async () => {
    expect(errors.length === 0, `page errors: ${errors.join(' | ')}`);
    expect(problems.length === 0, `\n${problems.join('\n')}`);
    for (const c of contexts) await c.close();
  };
  return { host, open, login, audit, both, settle, done, problems };
}
