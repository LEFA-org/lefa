// 시나리오 360~362(OBT 알림 신청)가 같이 쓰는 것
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
/** 개발 메일함에서 이 주소로 간 가장 최근 링크 (없으면 null) */
export const mailLink = (to, path) => {
  let log = ''; try { log = readFileSync(join(process.env.STORAGE_DIR ?? '.storage', 'outbox.log'), 'utf8'); } catch { return null; }
  const line = log.split('\n').filter((l) => l.includes(to) && l.includes(`${path}?token=`)).pop();
  return line ? new RegExp(`${path}\\?token=[\\w-]+`).exec(line)?.[0] ?? null : null;
};
// 헤드리스 크롬의 브라우저 정보는 봇으로 걸러져 분석 이벤트가 안 남는다
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';

export function waitlistTools({ b, expect, artifacts, AxeBuilder, findSmallTargets, ready }) {
  const contexts = [], errors = [], problems = [];
  const open = async (width = 1440, height = width < 800 ? 844 : 900) => {
    const ctx = await b.newContext({ viewport: { width, height }, userAgent: UA }); contexts.push(ctx);
    const p = ready(await ctx.newPage());
    p.on('pageerror', (e) => errors.push(e.message));
    return p;
  };
  /** 지금 화면을 라이트 · 다크에서: axe, 가로 넘침, (휴대폰) 누르는 곳 44px. 문제는 모아 done()에서 알린다 */
  const audit = async (p, name) => {
    const { width } = p.viewportSize();
    for (const theme of ['light', 'dark']) {
      await p.emulateMedia({ colorScheme: theme });
      await p.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
      await p.waitForTimeout(250);
      await p.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => null))));
      const r = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa']).analyze();
      if (r.violations.length) problems.push(`${name} ${theme}: ${r.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`).join(', ')}`);
      const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (over > 0) problems.push(`${name}: scrolls sideways by ${over}px`);
      if (width === 390) {
        const small = (await p.evaluate(findSmallTargets)).filter((x) => !x.inline);
        if (small.length) problems.push(`${name} ${theme}: small targets ${JSON.stringify(small.slice(0, 4))}`);
      }
      if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/360-${name}-${theme}.png`, fullPage: true });
    }
    await p.emulateMedia({ colorScheme: 'light' });
    await p.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  };
  /** 응답 뒤에 일어나는 저장 · 메일을 기다린다 */
  const until = async (ok, msg) => { for (let i = 0; i < 40; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 250)); } throw new Error(msg); };
  const done = async () => {
    for (const c of contexts) await c.close();
    expect(!errors.length, `page errors: ${errors.slice(0, 3).join(' | ')}`);
    expect(!problems.length, problems.join('\n'));
  };
  return { open, audit, until, done };
}
