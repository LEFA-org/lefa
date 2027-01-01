// Studio › Analytics (S3 · AN01 ~ AN06 · AN08 · AN09 · ANM01): 새로 가입한 창작자는 "Your numbers start when you publish" →
// 시드 samples의 작품에 진짜 화면 요청(SSR)으로 방문을 남긴다 (나라 · referer · utm은 요청 헤더 · 주소로) → 링크 하나를 걸어 /out으로 누르고, 공유 · 내보내기는 POST /api/events로 →
// Overview · Sources · Countries · Link clicks · Parts · 작품 하나를 주소(?tab=)로 연다 → 5 미만인 나라 · 사이트는 화면 어디에도 없다 → 기간 · 비교 · 키보드 → 휴대폰(390) · 접근성(밝게 · 어둡게)
import { AxeBuilder } from '@axe-core/playwright';
import { editorTab, finishWelcome, ready } from '../lib.mjs';

// 방문자 키는 IP · 브라우저 · 날짜로 정해진다 — 같은 날 다시 돌려도 새 방문자가 되게 실행마다 브라우저 문자열을 바꾼다
const RUN = Date.now() % 100000;
const UA = (i) => `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_${i}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.${i}.${RUN} Safari/537.36`;

export default {
  name: 'see where visits came from in Studio Analytics, with small numbers grouped, on desktop and phone',
  tags: ['studio', 'analytics', 'mobile', 'a11y'],
  async run(ctx) {
    const pages = [];
    try { await scenario({ ...ctx, pages }); }
    catch (e) { for (const [i, q] of pages.entries()) await q.screenshot({ path: `${ctx.artifacts}/53-analytics-${i}.png`, fullPage: true }).catch(() => undefined); throw e; }
  },
};

async function scenario({ b, base, expect, artifacts, pages }) {
  const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/53-${n}.png`, fullPage: true }); };
  const stamp = Date.now().toString(36);
  const errors = [];
  const open = async (opts = {}) => {
    const c = await b.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
    const q = ready(await c.newPage()); pages.push(q);
    q.on('pageerror', (e) => errors.push(e.message)); q.on('console', (m) => m.type() === 'error' && !/favicon|status of 40[34]/.test(m.text()) && errors.push(m.text().slice(0, 200)));
    return { c, q };
  };

  // 1. 새 창작자 (AN09): 공개한 것이 없으면 숫자 대신 시작 안내
  {
    const { c, q } = await open();
    await q.goto(`${base}/signup`);
    await q.fill('input[name=name]', 'E2E Analyst'); await q.fill('input[name=email]', `e2e-an-${stamp}@lefa.local`); await q.fill('input[name=password]', 'testing-123');
    await q.getByText('I’m 14 or older').click(); await q.getByText('I agree to the Terms').click(); await q.click('button[type=submit]');
    await finishWelcome(q);
    await q.goto(`${base}/studio/stats`);
    await q.getByRole('heading', { name: 'Analytics', level: 1 }).waitFor();
    await q.getByRole('heading', { name: 'Your numbers start when you publish' }).waitFor();
    await q.getByRole('link', { name: 'Go to Works' }).waitFor();
    await q.getByRole('button', { name: 'Copy profile link' }).waitFor();
    expect((await q.getByText('Nothing to compare yet').count()) === 4, 'the empty KPIs do not say there is nothing to compare');
    await q.getByRole('heading', { name: 'How we count' }).waitFor();
    expect((await q.getByRole('link', { name: 'Export report' }).getAttribute('href')) === '/api/analytics/export', 'Export report does not download this view (ANL-08 · 56-invites checks the file)');
    await shot(q, 'new-creator');
    await c.close();
  }

  // 2. samples(시드)로 로그인 → 작품 하나를 고른다 → 판매 · 받기 링크를 하나 건다
  const { c: owner, q: p } = await open();
  await p.goto(`${base}/login`); await p.fill('input[name=email]', 'samples@lefa.local'); await p.fill('input[name=password]', 'lefa-demo-1');
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login')), p.click('button[type=submit]')]);
  await p.goto(`${base}/studio/stats?tab=works`);
  const workLink = p.getByRole('table', { name: 'Works' }).getByRole('link', { name: 'Sample Car' });
  const workId = new URLSearchParams((await workLink.getAttribute('href')).split('?')[1]).get('work');
  expect(/^[0-9a-f-]{36}$/.test(workId ?? ''), 'the Works tab does not link to a work');
  await p.goto(`${base}/studio/projects/${workId}`);
  await editorTab(p, 'Links');
  const links = p.getByRole('region', { name: 'Sales and download links' });
  const label = `Instructions ${stamp}`;
  // Links 탭의 줄 (WE04): 줄을 더해 고치고 저장 막대로 저장
  await links.getByRole('button', { name: /^Add (a )?link$/ }).first().click();
  const row = links.getByRole('list', { name: 'Your links' }).locator(':scope > li').last();
  await row.getByLabel('Sale status').selectOption({ label: 'Free' }); await row.getByLabel('Name').fill(label); await row.getByLabel('Link').fill(`https://rebrickable.com/mocs/e2e-${stamp}/`);
  await p.getByRole('button', { name: 'Save changes' }).click();
  await p.getByText('Changes saved').waitFor({ timeout: 8000 });
  await links.getByRole('listitem', { name: label }).waitFor({ timeout: 8000 });

  // 3. 방문 남기기: 진짜 화면 요청(SSR) — 웹 서버가 referer · cf-ipcountry를 API로 넘기고, utm은 주소에 실려 간다. 사람마다 IP · 브라우저가 다르다
  let n = 0;
  const visit = async (path, { country, referer } = {}) => {
    const i = ++n; const h = { 'user-agent': UA(i), 'x-forwarded-for': `198.51.100.${(i % 250) + 1}` };
    if (country) h['cf-ipcountry'] = country; if (referer) h.referer = referer;
    const r = await fetch(`${base}${path}`, { headers: h }); await r.text();
    expect(r.ok, `${path} answered ${r.status}`);
  };
  const work = `/projects/${workId}`;
  const camp = `e2e-${stamp}`;
  for (let i = 0; i < 7; i++) await visit(`${work}?utm_source=instagram&utm_medium=social&utm_campaign=${camp}`, { country: 'KR' });
  for (let i = 0; i < 6; i++) await visit(work, { country: 'US', referer: 'https://www.google.com/' });
  for (let i = 0; i < 2; i++) await visit(work, { country: 'JP', referer: 'https://www.reddit.com/r/lego/' }); // 작은 칸: 5 미만
  await visit(work, { country: 'DE', referer: 'https://x.com/someone/status/1' });
  for (let i = 0; i < 2; i++) await visit(work, { referer: 'not a url' }); // 읽을 수 없는 referer → 미확인 유입, 나라 모름
  await visit('/@samples', { country: 'KR', referer: 'https://www.instagram.com/' });
  // Parts 탭을 연 방문자 (브라우저로, 나라 헤더를 붙여) — 변환이 끝나 Parts 탭이 생길 때까지
  const { c: fan, q: f } = await open({ extraHTTPHeaders: { 'cf-ipcountry': 'KR' }, userAgent: UA(200) });
  for (let i = 0; i < 30; i++) {
    await f.goto(`${base}${work}?tab=parts`);
    if (await f.locator('[role=tab][aria-selected=true], .ult-tab[aria-current=page]').filter({ hasText: /^Parts/ }).count()) break;
    await f.waitForTimeout(2000);
  }
  // 링크 누르기 (/out → 302), 공유 · 부품 내보내기 (POST /api/events)
  const html = await (await fetch(`${base}${work}`, { headers: { 'user-agent': UA(201) } })).text();
  const outId = [...html.matchAll(/\/out\/([0-9a-f-]{36})/g)].map((m) => m[1]).at(-1); // 방금 건 링크 (새 링크는 맨 뒤에 붙는다)
  expect(outId, 'the work page has no /out link');
  for (let i = 0; i < 3; i++) { const r = await fetch(`${base}/out/${outId}`, { headers: { 'user-agent': UA(210 + i) }, redirect: 'manual' }); expect(r.status === 302, `/out answered ${r.status}`); }
  const event = (body, i) => fetch(`${base}/api/events`, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': UA(i) }, body: JSON.stringify(body) });
  expect((await event({ kind: 'share_clicked', target: { kind: 'project', id: workId }, detail: 'copy-link' }, 220)).status === 204, 'share event refused');
  expect((await event({ kind: 'parts_exported', target: { kind: 'project', id: workId }, detail: 'xml' }, 221)).status === 204, 'export event refused');
  await fan.close();

  // 4. Overview (AN01): 숫자 카드 · 날마다 막대(표로도) · 유입처 · 나라 · 반응 · 작품 표
  await p.goto(`${base}/studio/stats`);
  await p.getByRole('heading', { name: 'Analytics', level: 1 }).waitFor();
  const views = Number((await p.locator('.lf-an-kpi').filter({ hasText: /^Views/ }).locator('.lf-an-kpi__num').innerText()).replace(/\D/g, ''));
  expect(views >= 19, `Views shows ${views}, expected at least 19 seeded visits`);
  await p.getByText('People who left Lefa through your links. Not sales.').waitFor();
  const chart = p.locator('figure', { hasText: 'Views by day' });
  expect(await chart.locator('table caption', { hasText: 'Views by day' }).count() === 1, 'the chart has no table for screen readers');
  const where = p.getByRole('region', { name: 'Where visitors came from' });
  await where.getByText('Instagram').first().waitFor();
  await where.getByText('Unknown source').waitFor();
  const countries = p.getByRole('region', { name: 'Countries' });
  await countries.getByText('South Korea').waitFor();
  await p.getByRole('heading', { name: 'How we count' }).waitFor();
  await shot(p, 'overview');

  // 5. 적은 숫자 (AN05 · AN08): 2 · 1인 나라와 사이트는 이름도 숫자도 나오지 않고, 묶어도 5 미만이라 줄 · 합계에서 빠진다
  await p.goto(`${base}/studio/stats?tab=countries`);
  const ctable = p.getByRole('table', { name: 'Country' });
  await ctable.getByRole('rowheader', { name: 'South Korea' }).waitFor();
  const kr = await ctable.getByRole('row').filter({ has: p.getByRole('rowheader', { name: 'South Korea' }) }).innerText();
  expect(Number(kr.split(/\s+/).find((x) => /^\d+$/.test(x))) >= 9, `South Korea row is ${kr}`); // 작품 7 + 프로필 1 + Parts 탭 방문 1 (E2E_REUSE면 앞 실행 것까지)
  // 작은 칸의 이름이 없는지는 새로 시드한 DB에서만 본다 (E2E_REUSE로 같은 날 여러 번 돌리면 2 · 1이 쌓여 5를 넘는다)
  const fresh = process.env.E2E_REUSE !== '1';
  if (fresh) for (const hidden of ['Japan', 'Germany']) expect(!(await p.getByText(hidden, { exact: true }).count()), `${hidden} (under 5 visits) is shown`);
  // JP 2 + DE 1 = 3 → 묶음도 5 미만이라 줄 · 합계에서 빠지고 안내만 남는다
  if (fresh) await p.getByText('Some visits aren’t shown. Too few came from those countries to show, even added together.').waitFor();
  expect(await p.locator('.ult-tab[aria-current=page]').innerText() === 'Countries', 'the Countries tab is not selected from the URL');
  await shot(p, 'countries');
  await p.goto(`${base}/studio/stats?tab=sources`);
  const stable = p.getByRole('table', { name: 'Source' }).first();
  await stable.getByRole('rowheader', { name: /Instagram/ }).waitFor();
  if (fresh) for (const hidden of ['Reddit', 'X', 'reddit.com', 'x.com']) expect(!(await stable.getByRole('rowheader', { name: hidden, exact: true }).count()), `${hidden} (under 5 visits) is shown`);
  await p.getByRole('region', { name: 'Unknown source' }).getByRole('rowheader', { name: 'Unknown source' }).waitFor();
  await p.getByRole('table', { name: 'Campaigns' }).getByRole('rowheader', { name: camp }).waitFor();
  // Tag a link: 고른 곳 · 캠페인이 주소에 붙는다
  await p.getByLabel('Campaign name (optional)').fill('Spring Drop');
  expect((await p.getByLabel('Tagged link').innerText()).includes('/@samples?utm_source=instagram&utm_medium=social&utm_campaign=spring-drop'), 'the tagged link is wrong');
  await shot(p, 'sources');

  // 6. Link clicks (AN04): 링크마다 이 기간 클릭 · 누적, 판매가 아니라는 안내
  await p.goto(`${base}/studio/stats?tab=links`);
  await p.getByText('A click isn’t a sale').first().waitFor();
  const lrow = p.getByRole('row').filter({ has: p.getByRole('rowheader', { name: new RegExp(label) }) });
  await lrow.waitFor();
  const cells = await lrow.getByRole('cell').allInnerTexts();
  expect(cells.includes('Sample Car') && cells.includes('Free') && cells.filter((x) => x === '3').length >= 2, `the link row is ${cells.join(' | ')}`);
  await shot(p, 'links');

  // 7. 작품 하나 (AN02) · Parts (AN06)
  await p.goto(`${base}/studio/stats?tab=works&work=${workId}`);
  await p.getByRole('navigation', { name: 'Breadcrumb' }).getByText('Sample Car').waitFor();
  await p.getByRole('heading', { name: 'Links on this work' }).waitFor();
  const opened = Number((await p.locator('.lf-an-kpi').filter({ hasText: /^Parts list opened/ }).locator('.lf-an-kpi__num').innerText()).replace(/\D/g, ''));
  expect(opened >= 1, 'the Parts tab visit was not counted');
  await shot(p, 'work');
  await p.goto(`${base}/studio/stats?tab=parts`);
  const prow = p.getByRole('table', { name: 'Parts by work' }).getByRole('row').filter({ hasText: 'Sample Car' });
  const pcells = await prow.getByRole('cell').allInnerTexts();
  expect(Number(pcells[0]) >= 1 && Number(pcells[1]) >= 1, `the parts row is ${pcells.join(' | ')}`);
  await p.getByText('An export isn’t a purchase').first().waitFor();

  // 8. 기간 · 비교 · 키보드 · 예전 주소
  await p.goto(`${base}/studio/stats?days=7`); // 예전 Stats 링크
  expect(await p.getByRole('radio', { name: '7 days' }).getAttribute('aria-checked') === 'true', 'the old ?days=7 link does not pick 7 days');
  await p.getByLabel('Compare').selectOption('off');
  await p.waitForURL(/compare=off/);
  expect(!(await p.getByText('vs previous 7 days').count()), 'comparison still shows after turning it off');
  await p.getByRole('navigation', { name: 'Analytics sections' }).getByRole('link', { name: 'Sources' }).focus();
  await p.keyboard.press('Enter');
  await p.waitForURL(/tab=sources/);
  expect(p.url().includes('days=7') && p.url().includes('compare=off'), 'switching tabs lost the period or comparison');

  // 9. 접근성 (밝게 · 어둡게) — 중대한 위반 없음
  const storageState = await owner.storageState();
  const problems = [];
  for (const theme of ['light', 'dark']) {
    const { c, q } = await open({ storageState });
    await c.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
    for (const path of ['/studio/stats', '/studio/stats?tab=sources', '/studio/stats?tab=links', '/studio/stats?tab=countries', '/studio/stats?tab=parts', `/studio/stats?tab=works&work=${workId}`]) {
      await q.goto(base + path, { waitUntil: 'networkidle' });
      const r = await new AxeBuilder({ page: q }).withTags(['wcag2a', 'wcag2aa']).analyze();
      if (theme === 'dark' && ['/studio/stats', '/studio/stats?tab=countries'].includes(path)) await shot(q, `dark-${path.includes('countries') ? 'countries' : 'overview'}`);
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) problems.push(`${theme} ${path}: ${v.id} × ${v.nodes.length} — ${v.nodes.slice(0, 2).map((x) => x.target.join(' ')).join(' | ')}`);
    }
    await c.close();
  }
  expect(!problems.length, `accessibility problems:\n${problems.join('\n')}`);

  // 10. 휴대폰 390 (ANM01): 가로로 넘치지 않고, 숫자 카드 · 차트 · 짧은 "How we count"
  const { c: phone, q: m } = await open({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  for (const path of ['/studio/stats', '/studio/stats?tab=sources', '/studio/stats?tab=links', '/studio/stats?tab=countries', `/studio/stats?tab=works&work=${workId}`]) {
    await m.goto(base + path, { waitUntil: 'networkidle' });
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 1, `${path} is ${over}px wider than a phone screen`);
  }
  await m.goto(`${base}/studio/stats`, { waitUntil: 'networkidle' });
  await m.getByText('Lefa counts these itself. Each browser counts once a day. IP addresses aren’t stored, and your visits and bots don’t count.').waitFor();
  await m.getByText('Link clicks are people leaving Lefa through your links — not sales.').waitFor();
  await shot(m, 'phone');
  await phone.close();
  await owner.close();
  expect(!errors.length, `page errors: ${[...new Set(errors)].slice(0, 3).join(' | ')}`);
}
