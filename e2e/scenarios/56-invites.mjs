// 초대 링크 (S3 · FND-06 · AN07) · 보고서 내보내기 (S3 · ANL-08): 새 창작자가 Analytics › Invites에서 링크를 만든다 → 로그인하지 않은 사람이 /i/<코드>로
// 프로필에 들어와 가입한다 → 창작자는 숫자만 본다(1은 "<5") → 이름 바꾸기 · 멈추기(멈춘 링크는 보통 방문) · 다시 켜기 → 보고서 CSV(탭 · 기간 · BOM) →
// 접근성(밝게 · 어둡게) · 휴대폰(390) → 지우기
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { AxeBuilder } from '@axe-core/playwright';
import { confirmDialog, finishWelcome, ready } from '../lib.mjs';

export default {
  name: 'make an invite link, see a sign-up through it only as a count, stop it, and download the Analytics report, on desktop and phone',
  tags: ['studio', 'analytics', 'invites', 'mobile', 'a11y'],
  async run(ctx) {
    const pages = [];
    try { await scenario({ ...ctx, pages }); }
    catch (e) { for (const [i, q] of pages.entries()) await q.screenshot({ path: `${ctx.artifacts}/56-invites-${i}.png`, fullPage: true }).catch(() => undefined); throw e; }
  },
};

async function scenario({ b, base, expect, artifacts, pages }) {
  const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/56-${n}.png`, fullPage: true }); };
  const stamp = Date.now().toString(36);
  const errors = [];
  const open = async (opts = {}) => {
    const c = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, ...opts });
    const q = ready(await c.newPage()); pages.push(q);
    q.on('pageerror', (e) => errors.push(e.message)); q.on('console', (m) => m.type() === 'error' && !/favicon|status of 40[34]/.test(m.text()) && errors.push(m.text().slice(0, 200)));
    return { c, q };
  };
  const signUp = async (q, name, email) => {
    await q.goto(`${base}/signup`);
    await q.fill('input[name=name]', name); await q.fill('input[name=email]', email); await q.fill('input[name=password]', 'testing-123');
    await q.getByText('I’m 14 or older').click(); await q.getByText('I agree to the Terms').click(); await q.click('button[type=submit]');
    await finishWelcome(q);
  };

  // 이 시나리오는 두 번 가입한다. 전체 실행에서는 앞 시나리오들이 같은 IP(127.0.0.1)로 이미 가입 한도(한 시간 10번) 가까이 가입했으므로 가입 횟수 기록만 비운다 (30처럼 E2E DB에 직접)
  execFileSync('psql', [process.env.DATABASE_URL, '-c', "delete from rate_hits where key like 'signup:%'"], { stdio: 'ignore' });

  // 1. 새 창작자: Invites 탭은 비어 있고, 한도 · 볼 수 있는 것 안내가 있다 (AN07)
  const { c: owner, q: p } = await open();
  await signUp(p, 'E2E Inviter', `e2e-inv-${stamp}@lefa.local`);
  await p.goto(`${base}/studio/stats?tab=invites`);
  await p.getByRole('heading', { name: 'Invite links', level: 2 }).waitFor();
  expect(await p.locator('.ult-tab[aria-current=page]').innerText() === 'Invites', 'the Invites tab is not selected from the URL');
  await p.getByRole('heading', { name: 'No invite links yet' }).waitFor();
  await p.getByText('All time', { exact: true }).waitFor();
  expect(!(await p.getByRole('radio', { name: '7 days' }).count()), 'Invites shows the period control, but it is all time');
  await p.getByRole('heading', { name: 'Limits that keep invites fair' }).waitFor();
  await p.getByText('Up to 5 links at a time.').waitFor();
  await p.getByText('Only counts. You don’t see who signed up through your link unless they follow you or make their own profile public.').waitFor();

  // 2. 새 링크 (키보드로 대화상자를 열고 닫을 수 있다)
  const make = p.getByRole('button', { name: 'New invite link' }).first();
  await make.focus(); await p.keyboard.press('Enter');
  const dlg = p.getByRole('dialog', { name: 'New invite link' });
  await dlg.waitFor();
  await p.keyboard.press('Escape'); await dlg.waitFor({ state: 'detached' });
  await make.click();
  const name = `Brick club ${stamp}`;
  await dlg.getByLabel('Name').fill(name);
  expect(await dlg.getByLabel('Where the link goes').inputValue() === '', 'a new invite link does not open the profile by default');
  await dlg.getByRole('button', { name: 'Make link' }).click();
  await dlg.waitFor({ state: 'detached' });
  const table = p.getByRole('table', { name: 'Invite links' });
  const row = table.getByRole('row').filter({ has: p.getByRole('rowheader', { name: new RegExp(name) }) });
  await row.waitFor();
  expect((await row.innerText()).includes('Active'), 'the new link is not Active');
  const code = /\/i\/([A-Za-z0-9]{10})/.exec(await row.locator('.lf-an-invurl').innerText())?.[1];
  expect(code, 'the row does not show the /i/ link');
  await shot(p, 'made');

  // 3. 로그인하지 않은 사람이 링크로 들어와 가입한다 — 프로필로, 초대 태그를 달고. 헤드리스 브라우저는 봇으로 거르므로 보통 브라우저 문자열로 (실행마다 다르게 — 같은 날 다시 돌려도 새 방문자)
  const { c: guest, q: g } = await open({ userAgent: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.${Date.now() % 100000} Safari/537.36` });
  await g.goto(`${base}/i/${code}`);
  expect(/\/(@|u\/)/.test(new URL(g.url()).pathname) && g.url().includes('utm_source=invite'), `the invite link opened ${g.url()}`);
  expect((await guest.cookies()).some((x) => x.name === 'lefa_invite' && x.value === code && x.httpOnly), 'the invite cookie was not set');
  await signUp(g, 'E2E Invited', `e2e-invited-${stamp}@lefa.local`);
  expect(!(await guest.cookies()).some((x) => x.name === 'lefa_invite'), 'the invite cookie stayed after signing up');
  await guest.close();

  // 4. 창작자는 숫자만: 1명은 "<5" (누가 가입했는지는 어디에도 없다)
  await p.reload();
  const cells = await row.getByRole('cell').allInnerTexts();
  expect(cells.filter((x) => /^<5/.test(x)).length >= 2, `the row shows ${cells.join(' | ')}`);
  expect(!(await p.getByText('E2E Invited').count()), 'the invited person’s name is shown');
  await p.getByText('Numbers under 5 show as “<5” and aren’t added to the totals, so no one can be identified.').waitFor();

  // 5. 이름 바꾸기 · 멈추기(멈춘 링크는 보통 방문) · 다시 켜기
  const renamed = `Instagram bio ${stamp}`;
  await row.getByRole('button', { name: `Rename ${name}` }).click();
  const rd = p.getByRole('dialog', { name: 'Rename invite link' });
  await rd.getByLabel('Name').fill(renamed); await rd.getByRole('button', { name: 'Save' }).click();
  const row2 = table.getByRole('row').filter({ has: p.getByRole('rowheader', { name: new RegExp(renamed) }) });
  await row2.waitFor();
  await row2.getByRole('button', { name: `Stop ${renamed}` }).click();
  expect((await confirmDialog(p)).includes('aren’t counted'), 'stopping does not explain what happens');
  await row2.getByText('Stopped by you').waitFor();
  const plain = await fetch(`${base}/i/${code}`, { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0 (E2E) Chrome/131.0' } });
  expect(plain.status === 302 && !plain.headers.get('location').includes('utm_') && !plain.headers.get('set-cookie'), `a stopped link answered ${plain.status} ${plain.headers.get('location')}`);
  await row2.getByRole('button', { name: `Turn ${renamed} back on` }).click();
  await row2.getByText('Active').waitFor();

  // 6. 보고서 CSV (ANL-08): 지금 탭 그대로 · BOM · 숨긴 숫자 없음
  const exp = p.getByRole('link', { name: 'Export report' });
  const [dl] = await Promise.all([p.waitForEvent('download'), exp.click()]);
  expect(/^lefa-analytics-invites-all-time-\d{4}-\d\d-\d\d\.csv$/.test(dl.suggestedFilename()), `the invites report is called ${dl.suggestedFilename()}`);
  const csv = readFileSync(await dl.path());
  expect(csv[0] === 0xef && csv[1] === 0xbb && csv[2] === 0xbf, 'the report has no UTF-8 BOM');
  const text = csv.toString('utf8');
  expect(text.includes(`Invite links,${renamed},Signed up,Fewer than 5 — not shown`), 'the report shows a hidden sign-up count');
  expect(!text.includes('E2E Invited') && !/\b(?:\d{1,3}\.){3}\d{1,3}\b/.test(text), 'the report names a person or an IP');
  await p.goto(`${base}/studio/stats?days=7`);
  expect((await p.getByRole('link', { name: 'Export report' }).getAttribute('href')) === '/api/analytics/export?days=7', 'the export link does not follow the period');
  const [dl2] = await Promise.all([p.waitForEvent('download'), p.getByRole('link', { name: 'Export report' }).click()]);
  expect(/^lefa-analytics-overview-\d{4}-\d\d-\d\d_\d{4}-\d\d-\d\d\.csv$/.test(dl2.suggestedFilename()), `the overview report is called ${dl2.suggestedFilename()}`);
  expect(readFileSync(await dl2.path(), 'utf8').includes('Totals,Views'), 'the overview report has no totals');
  await shot(p, 'invites');

  // 7. 접근성 (밝게 · 어둡게) — 링크가 있는 Invites 탭과 대화상자
  const storageState = await owner.storageState();
  const problems = [];
  for (const theme of ['light', 'dark']) {
    const { c, q } = await open({ storageState });
    await c.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
    await q.goto(`${base}/studio/stats?tab=invites`, { waitUntil: 'networkidle' });
    const scan = async (where) => { const r = await new AxeBuilder({ page: q }).withTags(['wcag2a', 'wcag2aa']).analyze(); for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) problems.push(`${theme} ${where}: ${v.id} × ${v.nodes.length} — ${v.nodes.slice(0, 2).map((x) => x.target.join(' ')).join(' | ')}`); };
    await scan('invites');
    await q.getByRole('button', { name: 'New invite link' }).first().click();
    await q.getByRole('dialog', { name: 'New invite link' }).waitFor();
    await q.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running')); // 떠오르는 동안(반투명)은 대비를 잘못 잰다
    await scan('new invite dialog');
    if (theme === 'dark') await shot(q, 'dark');
    await c.close();
  }
  expect(!problems.length, `accessibility problems: ${problems.join(' || ')}`); // 한 줄로 (run.mjs는 첫 줄만 보인다)

  // 8. 휴대폰 390: 가로로 넘치지 않고, 내려받기는 아이콘으로 남는다
  const { c: phone, q: m } = await open({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  for (const path of ['/studio/stats?tab=invites', '/studio/stats']) {
    await m.goto(base + path, { waitUntil: 'networkidle' });
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 1, `${path} is ${over}px wider than a phone screen`);
    expect(await m.getByRole('link', { name: 'Export report' }).isVisible(), `${path} hides Export report on a phone`);
  }
  await shot(m, 'phone');
  await phone.close();

  // 9. 지우기 → 빈 목록
  await p.goto(`${base}/studio/stats?tab=invites`);
  const row3 = table.getByRole('row').filter({ has: p.getByRole('rowheader', { name: new RegExp(renamed) }) });
  await row3.getByRole('button', { name: `Stop ${renamed}` }).click(); await confirmDialog(p);
  await row3.getByRole('button', { name: `Delete ${renamed}` }).click();
  expect((await confirmDialog(p)).includes('keep their accounts'), 'deleting does not say accounts stay');
  await p.getByRole('heading', { name: 'No invite links yet' }).waitFor();
  const gone = await fetch(`${base}/i/${code}`, { redirect: 'manual' });
  expect(gone.status === 302 && gone.headers.get('location') === '/', `a deleted link answered ${gone.status} ${gone.headers.get('location')}`);
  await owner.close();
  expect(!errors.length, `page errors: ${[...new Set(errors)].slice(0, 3).join(' | ')}`);
}
