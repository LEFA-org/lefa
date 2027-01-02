// Ops 새 틀(시안 v3): 왼쪽 사이드바(개수 배지) · Today(처리할 일 · 테스터 요약 · 최근 문의) · "Jump to… ⌘K" · 휴대폰의 메뉴 서랍(Esc · 포커스) ·
// 옛 Ops 화면 전부가 같은 틀 안에서 제목 · 현재 메뉴 표시와 함께 열린다 (주소 · 기능은 그대로). 일반 회원은 404.
// axe 라이트 · 다크, 390px 가로 넘침 없음, 누르는 곳 44px. 운영 화면은 영어만. CBT에서도 돈다 (E2E_SERVICE_PHASE=CBT → 테스터 주소)
import { opsTools, sql } from '../lib-ops.mjs';

const NAV = ['Today', 'Testers', 'Founding applications', 'Benefits', 'Inbox', 'Publication', 'Reports & appeals', 'Media Lab', 'Funnel', 'Waitlist', 'Launch', 'Audit log'];
const COMMERCE = ['Quotes', 'Orders', 'Suppliers', 'Payments'];
// [주소, 제목(h1), 현재 메뉴]
const OLD = [
  ['/ops/reports', 'Reports & appeals', 'Reports & appeals'], ['/ops/applications', 'Founding applications', 'Founding applications'], ['/ops/entitlements', 'Benefits', 'Benefits'],
  ['/ops/feedback', 'Feedback dashboard', 'Inbox'], ['/ops/support', 'Support requests', 'Inbox'], ['/ops/funnel', 'Funnel', 'Funnel'], ['/ops/audit', 'Audit log', 'Audit log'],
  ['/ops/media', 'Media Lab', 'Media Lab'], ['/ops/access', 'Access history', 'Testers'], ['/ops/publications', 'Publication', 'Publication'], ['/ops/waitlist', 'Waitlist', 'Waitlist'], ['/ops/launch', 'Launch', 'Launch'],
  ['/ops/quotes', 'Quotes', 'Quotes'], ['/ops/orders', 'Orders', 'Orders'], ['/ops/suppliers', 'Suppliers', 'Suppliers'], ['/ops/payments', 'Payments', 'Payments'],
];

export default {
  name: 'ops shell: sidebar, Today, jump menu, phone drawer, and every older Ops screen inside the same frame',
  tags: ['ops', 'a11y', 'mobile'],
  async run({ b, base, expect, artifacts }) {
    const t = opsTools({ b, expect, artifacts, base }); const host = t.host; const stamp = Date.now();
    const nav = (p) => p.getByRole('navigation', { name: 'Ops' });
    const count = async (p, title) => Number(await p.getByRole('link', { name: new RegExp(title) }).first().locator('.ops-q__n').innerText());

    // 0. 일반 회원은 Ops를 못 연다 (404)
    if (process.env.E2E_SERVICE_PHASE !== 'CBT') { // 비공개 테스트 중엔 테스터 권한 없는 회원은 Ops 이전에 입구에서 막힌다 (370이 본다)
      const member = await t.login('alex@lefa.local');
      await member.goto(`${host}/ops`);
      await member.getByText('Page not found').first().waitFor();
      expect(await member.getByRole('navigation', { name: 'Ops' }).count() === 0, 'a member sees the Ops sidebar');
    }

    // 1. 운영자: 사이드바 · Today
    const s = await t.login('ops@lefa.local');
    // 내용이 있도록 문의 · 피드백을 하나씩 (alex의 것)
    const uid = sql(`select id from users where email = 'alex@lefa.local'`);
    const before = { support: Number(sql(`select count(*) from support_requests where status = 'open'`)), fb: Number(sql(`select count(*) from feedbacks where status = 'received'`)) };
    await s.goto(`${host}/ops`, { waitUntil: 'networkidle' });
    await s.getByRole('heading', { name: 'Today', level: 1 }).waitFor();
    for (const label of NAV) expect(await nav(s).getByRole('link', { name: new RegExp(`^${label.replace(/[&]/g, '\\$&')}\\s*\\d*$`) }).count() === 1, `the sidebar lacks "${label}"`);
    for (const label of COMMERCE) expect(await nav(s).getByRole('link', { name: new RegExp(`^${label}\\s*\\d*$`) }).count() === 1, `the sidebar lacks "${label}" (direct sales are on)`);
    for (const group of ['People', 'Inbox', 'Review', 'Product', 'Launch', 'System', 'Commerce']) expect(await s.locator('.ops-navlabel', { hasText: new RegExp(`^${group}$`) }).count() === 1, `the sidebar lacks the ${group} group`);
    await nav(s).getByRole('link', { name: 'Today', exact: true }).and(s.locator('[aria-current=\"page\"]')).waitFor({ timeout: 5000 }).catch(() => { throw new Error('Today is not marked current'); });
    const need = s.getByRole('region', { name: 'Needs you' });
    expect(await need.getByRole('link').count() === 8, `Needs you has ${await need.getByRole('link').count()} rows, not 8`);
    for (const title of ['CBT applications waiting for a decision', 'Invited testers who haven’t signed up', 'Support requests waiting on Lefa', 'Feedback not triaged', 'Reports and appeals waiting', 'Works waiting for public review', 'Founding applications received', 'Waitlist mail that failed to send'])
      expect(await need.getByRole('link', { name: new RegExp(title) }).count() === 1, `Needs you lacks "${title}"`);
    const total = Number((await need.locator('.ops-panel__h .ops-dim').innerText()).split(' ')[0]);
    const sum = (await need.locator('.ops-q__n').allInnerTexts()).reduce((a, n) => a + Number(n), 0);
    expect(total === sum, `Needs you says ${total} items but the rows add up to ${sum}`);
    const support0 = await count(s, 'Support requests waiting on Lefa');
    expect(support0 === before.support, `Today counts ${support0} support requests, the database has ${before.support}`);

    // 새 문의 · 피드백이 들어오면 숫자가 오르고 "Latest in Inbox"에 보인다
    const subject = `e2e today ${stamp}`;
    const rid = sql(`insert into support_requests (user_id, topic, subject) values ('${uid}', 'bug', '${subject}') returning id`).split('\n')[0];
    sql(`insert into support_messages (request_id, author_id, staff, body) values ('${rid}', '${uid}', false, 'Hello from the Today scenario')`);
    sql(`insert into feedbacks (user_id, type, category, title, description) values ('${uid}', 'bug', 'litor', 'e2e fb ${stamp}', 'from the Today scenario')`);
    await s.reload({ waitUntil: 'networkidle' });
    expect(await count(s, 'Support requests waiting on Lefa') === before.support + 1, 'the support count did not go up');
    expect(await count(s, 'Feedback not triaged') === before.fb + 1, 'the feedback count did not go up');
    const latest = s.getByRole('region', { name: 'Latest in Inbox' });
    await latest.getByRole('link', { name: new RegExp(subject) }).waitFor();
    const badge = Number(await nav(s).getByRole('link', { name: /^Inbox/ }).locator('.ult-badge').innerText());
    expect(badge === before.support + before.fb + 2, `the Inbox badge says ${badge}`);
    for (const h of ['CBT testers', 'Tester uploads that went wrong · last 7 days']) await s.getByRole('heading', { name: h, level: 2 }).waitFor();
    await t.both(s, 'ops-today');

    // 처리할 일 → 해당 화면
    await need.getByRole('link', { name: /Support requests waiting on Lefa/ }).click();
    await s.waitForURL((u) => u.pathname === '/ops/inbox' && u.searchParams.get('kind') === 'support');
    await s.getByRole('heading', { name: 'Inbox', level: 1 }).waitFor({ state: 'attached' });
    await nav(s).getByRole('link', { name: /^Inbox/ }).and(s.locator('[aria-current=\"page\"]')).waitFor({ timeout: 5000 }).catch(() => { throw new Error('Inbox is not marked current'); });
    await s.goto(`${host}/ops`, { waitUntil: 'networkidle' });

    // 2. Jump to… ⌘K
    await s.getByRole('button', { name: /Jump to/ }).or(s.getByRole('textbox', { name: /Jump to/ })).first().click();
    const dlg = s.getByRole('dialog');
    await dlg.getByRole('combobox').fill('funn');
    await dlg.getByRole('option', { name: /Funnel/ }).waitFor();
    await t.audit(s, 'ops-jump', { shots: true });
    await s.keyboard.press('Enter');
    await s.waitForURL((u) => u.pathname === '/ops/funnel');
    await nav(s).getByRole('link', { name: 'Funnel', exact: true }).and(s.locator('[aria-current=\"page\"]')).waitFor({ timeout: 5000 }).catch(() => { throw new Error('Funnel is not marked current after Jump'); });
    await s.keyboard.press('ControlOrMeta+k');
    await s.getByRole('dialog').getByRole('combobox').fill('access hist');
    await s.getByRole('dialog').getByRole('option', { name: /Access history/ }).waitFor();
    await s.keyboard.press('Escape');
    expect(await s.getByRole('dialog').count() === 0, 'Escape did not close the jump menu');

    // 3. 옛 화면이 같은 틀 안에서 열린다 (제목 · 현재 메뉴 · axe · 휴대폰 가로 넘침)
    for (const [path, title, cur] of OLD) {
      await s.goto(`${host}${path}`, { waitUntil: 'networkidle' });
      await s.getByRole('heading', { name: title, level: 1, exact: true }).waitFor({ timeout: 15000 });
      await nav(s).getByRole('link', { name: new RegExp(`^${cur}\\s*\\d*$`) }).and(s.locator('[aria-current=\"page\"]')).waitFor({ timeout: 5000 }).catch(() => { throw new Error(`${path}: "${cur}" is not marked current`); });
      expect(await s.locator('.ops-shell').count() === 1 && await s.locator('header.lf-header').count() === 0, `${path}: the app header is shown inside Ops`);
      await t.audit(s, `ops-old${path.replace(/\//g, '-')}`, { shots: false });
      await s.setViewportSize({ width: 390, height: 844 }); await s.waitForTimeout(400);
      const over = await s.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over <= 0, `${path} scrolls sideways by ${over}px on a phone`);
      await s.setViewportSize({ width: 1440, height: 900 });
    }

    // 3b. 옛 목록 · 상세를 v3 모양으로 옮긴 화면: 라이트 · 다크, 1440 · 390(가로 넘침 · 누르는 곳 44px) + 운영 화면에서는 ? 도움 버튼이 없다
    const sid = sql(`select id from support_requests limit 1`).split('\n')[0], fid = sql(`select id from feedbacks limit 1`).split('\n')[0];
    for (const [path, name] of [['/ops/support', 'support'], ['/ops/feedback', 'feedback'], ['/ops/applications', 'applications'], ['/ops/entitlements', 'benefits'], ['/ops/access', 'access'], ['/ops/publications', 'publication'], ['/ops/reports', 'reports'], ...(sid ? [[`/ops/support/${sid}`, 'support-thread']] : []), ...(fid ? [[`/ops/feedback/${fid}`, 'feedback-item']] : [])]) {
      await s.goto(`${host}${path}`, { waitUntil: 'networkidle' });
      expect(await s.locator('.lf-fbk-fab').filter({ visible: true }).count() === 0, `${path}: the ? help button covers the Ops screen`);
      await t.both(s, `ops-legacy-${name}`);
    }

    // 4. 휴대폰: 사이드바 대신 메뉴 서랍. Esc로 닫히고 포커스가 돌아온다. 메뉴를 고르면 닫히며 이동
    await s.goto(`${host}/ops/inbox`, { waitUntil: 'networkidle' });
    await s.setViewportSize({ width: 390, height: 844 });
    expect(await nav(s).filter({ visible: true }).count() === 0, 'the sidebar is visible on a phone');
    const opener = s.getByRole('button', { name: 'Open menu' });
    await opener.click();
    const drawer = s.getByRole('dialog', { name: 'Ops menu' });
    await drawer.waitFor();
    expect(await drawer.getByRole('link', { name: 'Testers' }).isVisible() && await drawer.getByRole('button', { name: 'Close menu' }).isVisible(), 'the drawer lacks its links');
    expect(await s.evaluate(() => !!document.activeElement?.closest('[role=dialog]')), 'the focus is not inside the drawer');
    await t.audit(s, 'ops-drawer');
    await s.keyboard.press('Escape');
    await drawer.waitFor({ state: 'detached' });
    expect(await s.evaluate(() => document.activeElement?.getAttribute('aria-label')) === 'Open menu', 'the focus did not come back to the menu button');
    await opener.click();
    await s.getByRole('dialog', { name: 'Ops menu' }).getByRole('link', { name: 'Testers' }).click();
    await s.waitForURL((u) => u.pathname === '/ops/testers');
    expect(await s.getByRole('dialog', { name: 'Ops menu' }).count() === 0, 'the drawer stayed open after choosing a menu');
    await s.setViewportSize({ width: 1440, height: 900 });

    sql(`delete from support_requests where id = '${rid}'`); sql(`delete from feedbacks where title = 'e2e fb ${stamp}'`);
    await t.done();
  },
};

