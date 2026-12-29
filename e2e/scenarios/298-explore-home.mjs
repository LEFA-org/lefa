// 탐색 첫 화면 (E01)과 전역 만들기 (CREATOR_SPACE_ENABLED): 로그인 전에만 소개(실물 · 디지털 실제 작품) → 주제 · 제작 방식 거르기가 피드 ↔ 갤러리에서 남는다 →
// 장면 · 세계관 · 만든 이야기 · 전시 묶음은 공개 작품에서만 → 만들기 메뉴(머리 · 휴대폰 시트)는 로그인 뒤 고른 곳으로. axe(라이트 · 다크) · 390px · 44px.
// 시드 계정 jun의 공개 작품에 제작 방식 · 주제 · 스토리 · 시리즈 · 전시를 심고 끝나면 되돌린다
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';

export default {
  name: 'Explore home: intro with real samples, topic and method filters, recommended blocks, global Create menu, axe, 390px',
  tags: ['creator-space', 'explore', 'a11y', 'mobile'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_CREATOR_SPACE === '0') return;
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const jun = sql(`select id from users where email = 'jun@lefa.local'`);
    const works = sql(`select id from projects where owner_id = '${jun}' and status = 'published' and visibility = 'public' and origin is null and published_cover_media_id is not null order by published_at desc limit 3`).split('\n');
    expect(works.length >= 2, 'the seeded account needs two public works');
    const [a, c] = works;
    const cover = sql(`select published_cover_media_id from projects where id = '${a}'`);
    const stamp = Date.now();
    const secret = sql(`insert into projects (owner_id, title, slug, status, visibility, permissions, cover_media_id, published_cover_media_id, published_at, production_method, topics)
      select owner_id, 'E2E hidden work', 'e2e-hidden-${stamp}', 'published', 'private', permissions, published_cover_media_id, published_cover_media_id, now(), 'physical', '{world}' from projects where id = '${a}' returning id`);
    sql(`update projects set production_method = 'physical', topics = '{world,wip}' where id = '${a}'; update projects set production_method = 'digital', topics = '{view3d}' where id = '${c}'`);
    sql(`insert into posts (author_id, project_id, kind, body, visibility) values ('${jun}', '${a}', 'progress', 'E2E explore post ${stamp}', 'public')`);
    const story = JSON.stringify({ blocks: [
      { id: 'b1', type: 'detail', hidden: false, data: { title: 'Parts', points: [{ id: 'p1', title: 'E2E gear scene', description: '', alt: '', mediaId: cover, focus: { cx: 0.5, cy: 0.5, zoom: 2 } }] } },
      { id: 'b2', type: 'journal', hidden: false, data: { title: 'Log', entries: [{ id: 'e1', date: '2026-01-01', title: 'E2E changed the axle three times', text: 'It bent under load.', mediaId: cover }] } },
    ] });
    sql(`delete from work_stories where work_id = '${a}'; insert into work_stories (work_id, draft, version, published, published_media_ids, published_at) values ('${a}', '${story}', 1, '${story}', array['${cover}']::uuid[], now())`);
    const series = sql(`insert into series (owner_id, title, visibility) values ('${jun}', 'E2E clockwork zoo', 'public') returning id`);
    const show = sql(`insert into exhibitions (owner_id, title, starts_on, ends_on, venue, mode, visibility) values ('${jun}', 'E2E winter brick day', current_date - 1, current_date + 7, 'City hall', 'page', 'public') returning id`);
    [a, secret].forEach((id, i) => sql(`insert into series_works (series_id, project_id, position) values ('${series}', '${id}', ${i}); insert into exhibits (exhibition_id, project_id, position) values ('${show}', '${id}', ${i})`));

    const a11y = [];
    const contexts = [];
    const open = async (opts = {}) => { const x = await b.newContext({ viewport: { width: 1440, height: 900 }, ...opts }); contexts.push(x); return ready(await x.newPage()); };
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished.catch(() => undefined))));
    const axe = async (page, label, include) => {
      await page.waitForTimeout(400); await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).include(include).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const phoneOk = async (page, roots, label) => {
      await settle(page);
      const r = await page.evaluate((sel) => ({
        over: document.documentElement.scrollWidth - window.innerWidth,
        small: [...document.querySelectorAll(sel)].flatMap((el) => [...el.querySelectorAll('button, a[href]')]).map((el) => ({ box: el.getBoundingClientRect(), text: (el.getAttribute('aria-label') || el.textContent || '').trim() }))
          .filter((x) => x.box.width > 0 && (x.box.width < 43.5 || x.box.height < 43.5)).map((x) => `${x.text} ${Math.round(x.box.width)}×${Math.round(x.box.height)}`),
      }), roots);
      expect(r.over <= 0, `${label}: horizontal scroll of ${r.over}px`);
      expect(!r.small.length, `${label}: small targets ${r.small.join(', ')}`);
    };
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/298-${n}.png`, fullPage: true }); };
    const login = async (page) => {
      await page.fill('input[name=email]', 'jun@lefa.local'); await page.fill('input[name=password]', 'lefa-demo-1');
      await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('button[type=submit]')]);
    };

    try {
      const anon = await open({ colorScheme: 'dark' });
      await anon.goto(`${base}/explore`, { waitUntil: 'networkidle' });
      await anon.getByRole('heading', { level: 1, name: /From a single photo to a 3D model/ }).waitFor();
      expect(await anon.locator('.lf-ex-sample').count() === 2, 'the intro does not show one physical and one digital work');
      for (const name of ['Scenes picked by the makers', 'Connected worlds', 'How it was made', 'Works on show']) await anon.getByRole('heading', { name }).waitFor();
      await anon.getByText('E2E clockwork zoo').waitFor(); await anon.getByText('E2E winter brick day').waitFor(); await anon.getByText('E2E changed the axle three times').waitFor();
      expect(!(await anon.content()).includes(secret), 'a private work leaked into explore');
      await shot(anon, 'anon'); await axe(anon, 'explore dark', 'main');

      // 거르기: 주제 · 제작 방식은 서로 독립이고 갤러리로 가도 남는다
      await anon.getByRole('button', { name: /^Filter/ }).click();
      await anon.getByRole('group', { name: 'Topics' }).getByRole('button', { name: 'World-building' }).click();
      await anon.waitForURL(/topic=world/);
      await anon.getByRole('group', { name: 'Build method' }).getByRole('button', { name: 'Physical' }).click();
      await anon.waitForURL(/made=physical/);
      await shot(anon, 'filter'); await axe(anon, 'explore filter', '.lf-filterpanel');
      await anon.getByText(`E2E explore post ${stamp}`).waitFor();
      expect(await anon.getByRole('heading', { name: 'Connected worlds' }).count() === 0, 'recommended blocks stay while filtering');
      await anon.getByRole('navigation', { name: 'View' }).getByRole('link', { name: 'Gallery' }).click();
      await anon.waitForURL(/view=gallery/);
      expect(/topic=world/.test(anon.url()) && /made=physical/.test(anon.url()), `the filters were lost: ${anon.url()}`);
      await anon.locator('.lf-pcard').first().waitFor();
      expect(await anon.locator('.lf-pcard').count() === 1, 'the gallery does not show exactly the one matching work');

      // 만들기 (로그인 전): 로그인한 뒤 고른 곳으로
      await anon.locator('.lf-header').getByRole('button', { name: 'Create' }).click();
      const menu = anon.getByRole('menu', { name: 'Create' }); await menu.waitFor();
      await axe(anon, 'create menu', '[role=menu]');
      await menu.getByRole('menuitem', { name: /Add a work/ }).click();
      await anon.waitForURL(/\/login\?next=/);
      await login(anon);
      await anon.waitForURL(/\/studio\/projects\/new/);
      // 로그인 뒤에는 소개가 없다
      await anon.goto(`${base}/explore`, { waitUntil: 'networkidle' });
      expect(await anon.locator('.lf-ex-intro').count() === 0, 'the intro still shows after login');

      const phone = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'light' });
      await phone.goto(`${base}/explore`, { waitUntil: 'networkidle' });
      await phone.getByRole('heading', { name: 'Connected worlds' }).waitFor();
      await shot(phone, 'phone'); await axe(phone, 'explore light phone', 'main');
      await phone.getByRole('button', { name: /^Filter/ }).click(); await phone.locator('.lf-filterpanel').waitFor();
      await phone.locator('.lf-filterpanel').evaluate((el) => Promise.all(el.closest('[role=dialog]')?.getAnimations().map((x) => x.finished) ?? []));
      await shot(phone, 'phone-filter'); await phone.keyboard.press('Escape'); await phone.locator('.lf-filterpanel').waitFor({ state: 'hidden' });
      await phoneOk(phone, '.lf-ex-intro, .lf-ex-block, .lf-explore-bar, .lf-tabbar', 'explore phone');
      await phone.locator('.lf-tabbar').getByRole('button', { name: 'Create' }).click();
      const sheet = phone.getByRole('dialog', { name: 'Create' }); await sheet.waitFor();
      await shot(phone, 'sheet'); await axe(phone, 'create sheet', '[role=dialog]');
      await phoneOk(phone, '.lf-create-sheet', 'create sheet');
      await sheet.getByRole('link', { name: /Make media/ }).click();
      await phone.waitForURL(/\/login\?next=%2Fstudio%2Fmedia/);
      expect(!a11y.length, a11y.join('\n'));
    } finally {
      for (const x of contexts) await x.close();
      sql(`delete from exhibitions where id = '${show}'; delete from series where id = '${series}'; delete from work_stories where work_id = '${a}'; delete from posts where body = 'E2E explore post ${stamp}';
        delete from projects where id = '${secret}'; update projects set production_method = null, topics = '{}' where id in ('${a}', '${c}')`);
    }
  },
};
