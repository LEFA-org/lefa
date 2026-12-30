// 창작자 공간 · 시리즈와 전시 (A03 · A04 · X01 · X02, CREATOR_SPACE_ENABLED): 시리즈를 만들어 공개하면 방문자에게 공개 작품만 작가가 정한 순서로 보인다 →
// 순서를 바꾸면 따라 바뀐다 → 전시는 '이력만'이면 페이지가 없고 '관람 페이지'면 열린다 → 전시 모드(다음 · 일시 정지 · Esc) → 지우면 404이고 작품은 남는다. axe(라이트 · 다크) · 390px.
// 시드 계정(jun — 공개 작품 넷)에 비공개 작품 하나를 심어 쓰고 끝나면 지운다
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';

export default {
  name: 'Creator space: series and exhibitions — publish check, visitors see only public works in order, record-only vs visitor page, exhibition mode, delete, axe, 390px',
  tags: ['creator-space', 'studio', 'a11y', 'mobile'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_CREATOR_SPACE === '0') return;
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const userId = sql(`select id from users where email = 'jun@lefa.local'`);
    const total = Number(sql(`select count(*) from projects where owner_id = '${userId}' and status = 'published' and visibility = 'public' and origin is null`));
    expect(total >= 2, 'the seeded account needs two public works');
    const secret = sql(`insert into projects (owner_id, title, slug, status, visibility, permissions, cover_media_id, published_cover_media_id, published_at)
      select owner_id, 'E2E hidden work', 'e2e-hidden-${Date.now()}', 'published', 'private', permissions, published_cover_media_id, published_cover_media_id, now()
      from projects where owner_id = '${userId}' and published_cover_media_id is not null limit 1 returning id`);

    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label, include) => {
      await page.waitForTimeout(500);
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).include(include).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const phoneOk = async (page, root, label) => {
      await settle(page);
      const r = await page.evaluate((sel) => ({
        over: document.documentElement.scrollWidth - window.innerWidth,
        small: [...document.querySelectorAll(sel)].flatMap((el) => [...el.querySelectorAll('button, a[href]')]).map((el) => ({ box: el.getBoundingClientRect(), text: (el.getAttribute('aria-label') || el.textContent || '').trim() }))
          .filter((x) => x.box.width > 0 && (x.box.width < 43.5 || x.box.height < 43.5)).map((x) => `${x.text} ${Math.round(x.box.width)}×${Math.round(x.box.height)}`),
      }), root);
      expect(r.over <= 0, `${label}: horizontal scroll of ${r.over}px`);
      expect(!r.small.length, `${label}: small targets ${r.small.join(', ')}`);
    };
    const contexts = [];
    const open = async (opts = {}) => { const c = await b.newContext({ viewport: { width: 1440, height: 900 }, ...opts }); contexts.push(c); return ready(await c.newPage()); };
    const login = async (page) => {
      await page.goto(`${base}/login`); await page.fill('input[name=email]', 'jun@lefa.local'); await page.fill('input[name=password]', 'lefa-demo-1');
      await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('button[type=submit]')]);
    };
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/292-${n}.png`, fullPage: true }); };
    const visit = async (page, path) => { const r = await page.goto(`${base}${path}`); await page.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 20000 }); return r.status(); };
    const addAllWorks = async (page) => {
      await page.getByRole('button', { name: 'Add works' }).click();
      const picker = page.getByRole('dialog', { name: 'Pick works' });
      for (const l of await picker.locator('.lf-cs-pick__label').all()) await l.click();
      await picker.getByRole('button', { name: 'Done' }).click();
    };
    const titles = (page) => page.locator('.lf-cs-item h3').allInnerTexts();

    const owner = await open({ colorScheme: 'dark' }); await login(owner);
    const anon = await open({ colorScheme: 'light' });
    const phone = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'light' });
    let seriesId, exhibitionId;
    try {
      // ── 시리즈 만들기 · 공개 확인
      await visit(owner, '/studio/portfolio/series/new');
      await owner.getByLabel('Title').fill('E2E Clockwork zoo');
      await owner.getByLabel('Introduction', { exact: true }).fill('Animals you wind up.');
      await owner.getByRole('button', { name: 'Edit characters' }).click();
      const chars = owner.getByRole('dialog', { name: 'Characters' });
      // 대화상자는 다음 프레임에 첫 칸으로 초점을 옮긴다 — 늦게 오면 Description에 쓰던 글이 Name으로 들어간다 (간헐 'Mora' 대기 시간 초과)
      await chars.getByLabel('Name').and(owner.locator(':focus')).waitFor();
      await chars.getByLabel('Name').fill('Mora'); await chars.getByLabel('Description').fill('Keeper');await chars.getByRole('button', { name: 'Done' }).click();
      await addAllWorks(owner);
      await owner.getByRole('listitem', { name: 'E2E hidden work' }).getByText('This work isn’t public.').waitFor(); // 앞 시나리오의 비공개 작품도 목록에 있을 수 있다
      const skipped = await owner.getByText('This work isn’t public.').count();
      await owner.getByRole('button', { name: 'Save', exact: true }).first().click();
      await owner.waitForURL((u) => /\/studio\/portfolio\/series\/[0-9a-f-]{36}$/.test(u.pathname));
      seriesId = owner.url().split('/').pop();
      const path = `/@jun/series/${seriesId}`;
      expect((await visit(anon, path)) === 404, 'a private series is open to visitors');

      await owner.getByRole('button', { name: 'Check before you publish' }).first().click();
      const check = owner.getByRole('dialog', { name: 'Check before you publish' });
      await check.getByText(`Not public and skipped: ${skipped}`).waitFor();
      await axe(owner, 'publish dialog dark', '.ult-dialog'); await shot(owner, 'publish');
      await check.getByRole('button', { name: 'Make it visible' }).click();
      await owner.locator('.lf-cse__head').getByText('Public', { exact: true }).waitFor();
      await axe(owner, 'series editor dark', '.lf-cse');

      // ── 방문자: 공개 작품만, 작가가 정한 순서
      expect((await visit(anon, path)) === 200, 'the public series does not open');
      const before = await titles(anon);
      expect(before.length === total, `visitors see ${before.length} works, not ${total}`);
      expect(!(await anon.content()).includes('E2E hidden work') && !(await anon.content()).includes(secret), 'the private work leaks to visitors');
      await anon.getByText('Mora', { exact: true }).waitFor();
      await axe(anon, 'series light', '.lf-cs'); await shot(anon, 'series');
      await anon.emulateMedia({ colorScheme: 'dark' }); await visit(anon, path); await axe(anon, 'series dark', '.lf-cs'); await anon.emulateMedia({ colorScheme: 'light' });

      // ── 순서 바꾸기
      await owner.getByRole('button', { name: `Move ${before[0]} down` }).click();
      await owner.getByRole('button', { name: 'Save', exact: true }).first().click();
      await owner.getByText('Series saved').first().waitFor();
      await owner.getByRole('button', { name: 'Save', exact: true }).first().and(owner.locator(':disabled')).waitFor();
      await visit(anon, path);
      const after = await titles(anon);
      expect(after[0] === before[1] && after[1] === before[0], `the order did not change: ${after.join(' / ')}`);

      // ── 시리즈에서 들어온 작품 화면: 그 시리즈의 이전 · 다음 작품
      await anon.locator('.lf-cs-item').first().getByRole('link', { name: 'See the work' }).click();
      await anon.waitForURL((u) => u.pathname.startsWith('/projects/') && u.searchParams.get('series') === seriesId);
      const nav = anon.locator('.lf-seriesnav');
      await nav.getByText('E2E Clockwork zoo').waitFor();
      expect((await nav.getByRole('link', { name: /^Previous work/ }).count()) === 0, 'the first work has a previous work');
      const firstWork = new URL(anon.url()).pathname;
      await nav.getByRole('link', { name: /^Next work/ }).click();
      await anon.waitForURL((u) => u.pathname !== firstWork && u.searchParams.get('series') === seriesId);
      await nav.getByRole('link', { name: /^Previous work/ }).waitFor();
      await axe(anon, 'work page series nav', '.lf-seriesnav');
      await visit(phone, `${firstWork}?series=${seriesId}`); await phoneOk(phone, '.lf-seriesnav', 'series nav phone');
      await shot(phone, 'seriesnav-phone');

      // 휴대폰: 시리즈 화면 · 편집 화면(탭)
      await visit(phone, path); await phoneOk(phone, '.lf-cs', 'series phone');
      await phone.locator('.lf-cs-fold__btn').first().click(); await phone.getByText('Mora', { exact: true }).waitFor();
      const mine = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'dark' }); await login(mine);
      await visit(mine, `/studio/portfolio/series/${seriesId}`);
      await phoneOk(mine, '.lf-cse', 'series editor phone');
      await mine.getByRole('radio', { name: 'World' }).or(mine.getByRole('tab', { name: 'World' })).first().click();
      await mine.getByLabel('About this world').waitFor();
      await phoneOk(mine, '.lf-cse', 'series editor phone, world'); await shot(mine, 'editor-phone');

      // ── 전시: 이력만 → 페이지 없음
      await visit(owner, '/studio/portfolio/exhibitions/new');
      await owner.getByLabel('Exhibition name').fill('E2E Brick fair');
      await owner.getByLabel('Start date').fill('2999-03-06'); await owner.getByLabel('End date').fill('2999-03-21');
      await owner.getByLabel('Venue', { exact: true }).fill('Seoul');
      await owner.getByLabel('Outside link (optional)').fill('https://example.com/fair');
      await addAllWorks(owner);
      await owner.getByLabel('Who can see it').selectOption('public');
      await owner.getByRole('button', { name: 'Save', exact: true }).first().click();
      await owner.getByRole('dialog').getByRole('button', { name: 'Make it visible' }).click();
      await owner.waitForURL((u) => /\/studio\/portfolio\/exhibitions\/[0-9a-f-]{36}$/.test(u.pathname));
      exhibitionId = owner.url().split('/').pop();
      const page = `/exhibitions/${exhibitionId}`;
      expect((await visit(anon, page)) === 404, 'a record-only exhibition has a visitor page');

      await owner.getByRole('radio', { name: 'Open a visitor page' }).check({ force: true });
      await owner.getByRole('button', { name: 'Save', exact: true }).first().click();
      await owner.getByRole('link', { name: 'See the visitor page' }).first().waitFor();
      await axe(owner, 'exhibition editor dark', '.lf-cse'); await shot(owner, 'exhibition-editor');

      expect((await visit(anon, page)) === 200, 'the visitor page does not open');
      await anon.getByText('Upcoming', { exact: true }).waitFor();
      expect((await anon.locator('.lf-ex-works li').count()) === total, 'the exhibition does not list exactly the public works');
      expect(!(await anon.content()).includes('E2E hidden work'), 'the private work leaks on the exhibition page');
      await axe(anon, 'exhibition light', '.lf-cs'); await shot(anon, 'exhibition');

      // ── 전시 모드: 다음 · 일시 정지 · Esc
      await anon.getByRole('button', { name: 'Exhibition mode' }).click();
      const show = anon.getByTestId('show-mode');
      const count = () => show.getByTestId('show-count').innerText();
      expect((await count()).startsWith('01'), 'exhibition mode does not start at the first work');
      await show.getByRole('button', { name: 'Pause' }).click();
      await show.getByRole('button', { name: 'Play' }).waitFor();
      await show.getByRole('button', { name: 'Next work' }).click();
      expect((await count()).startsWith('02'), 'Next did not move on');
      await show.getByRole('button', { name: 'Previous work' }).click();
      expect((await count()).startsWith('01'), 'Previous did not go back');
      await axe(anon, 'exhibition mode', '[data-testid="show-mode"]'); await shot(anon, 'show');
      await show.getByRole('button', { name: 'Exit exhibition mode' }).click();
      await show.waitFor({ state: 'detached' });
      await anon.getByRole('button', { name: 'Exhibition mode' }).click();
      await anon.keyboard.press('Escape');
      await show.waitFor({ state: 'detached' });

      await visit(phone, page); await phoneOk(phone, '.lf-cs', 'exhibition phone');
      await phone.getByRole('button', { name: 'Exhibition mode' }).click();
      await phone.getByTestId('show-mode').waitFor();
      await phoneOk(phone, '[data-testid="show-mode"]', 'exhibition mode phone');
      await visit(mine, `/studio/portfolio/exhibitions/${exhibitionId}`);
      await phoneOk(mine, '.lf-cse', 'exhibition editor phone');

      // ── 지우기: 화면은 404, 작품은 그대로
      await visit(owner, `/studio/portfolio/exhibitions/${exhibitionId}`);
      await owner.getByRole('button', { name: 'Delete exhibition' }).click();
      await owner.locator('.lf-confirm').getByRole('button', { name: 'Delete' }).click();
      await owner.waitForURL((u) => u.pathname === '/studio/portfolio');
      await visit(owner, `/studio/portfolio/series/${seriesId}`);
      await owner.getByRole('button', { name: 'Delete series' }).click();
      await owner.locator('.lf-confirm').getByRole('button', { name: 'Delete' }).click();
      await owner.waitForURL((u) => u.pathname === '/studio/portfolio');
      expect((await visit(anon, path)) === 404 && (await visit(anon, page)) === 404, 'a deleted series or exhibition still opens');
      expect(Number(sql(`select count(*) from projects where owner_id = '${userId}' and status = 'published' and visibility = 'public' and origin is null`)) === total, 'deleting removed works');
      expect(!a11y.length, a11y.join('\n'));
    } finally {
      sql(`delete from series where owner_id = '${userId}' and title = 'E2E Clockwork zoo'`);
      sql(`delete from exhibitions where owner_id = '${userId}' and title = 'E2E Brick fair'`);
      sql(`delete from projects where id = '${secret}'`);
      for (const c of contexts) await c.close();
    }
  },
};
