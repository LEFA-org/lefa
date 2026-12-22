// 작품 편집기의 "Log & posts"(기록·게시물) 탭 (work-feed): 이 작품의 사진 · 제작 기록 · 게시물을 한 목록에 최신순으로 · 종류 칩 · 상태 칩(초안 · 공개됨 · 공개 전이라 아직 안 보임) ·
// 개수 요약 · 필터(?filter=, 새로 고쳐도 그대로) · 글 줄 → 기존 편집 화면 · 사진 줄 → 사진 탭에서 그 사진이 골라진 채로(두 번째에도) · 빈 상태 · 많은 글은 50개씩 "더 보기"(TBD) ·
// 맞는 것이 없을 때 · ko/ja · axe 라이트/다크 · 휴대폰 390px 가로 넘침 없음 · 누르는 칸 44px. 이 시나리오만의 새 계정(e2e-*@lefa.local)
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { AxeBuilder } from '@axe-core/playwright';
const photo = (n) => fileURLToPath(new URL(`../../apps/worker/seed/photos/0${n}.jpg`, import.meta.url));
const PAGE = 50; // 설정 WORK_FEED.pageSize (TBD)와 같다

export default {
  name: 'Work editor Log & posts tab: photos, build log and posts in one newest-first list with kind and status chips, a count summary, filters kept in the address, rows open the post editor or the picked photo, empty and no-match states, Show more in pages, ko/ja, axe, 390px and 44px',
  tags: ['studio', 'a11y', 'mobile', 'i18n'],
  async run({ b, base, expect, ready, artifacts }) {
    const RUN = Date.now().toString(36);
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const cookie = randomBytes(24).toString('base64url');
    const userId = sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-workfeed-${RUN}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Work Feed Tester', 'e2e_wf_${RUN}' from u returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from pr returning user_id)
      select user_id from s`);
    const perms = '{"viewModel":"everyone","viewParts":"everyone","sourceFile":"not_shared","allowDownloads":false,"allowComments":true,"allow3dComments":true,"license":"All rights reserved"}';
    const work = (title, status) => sqlRun(`insert into projects (owner_id, slug, title, status, kind, permissions) values ('${userId}', 'e2e-wf-${RUN}-${title.toLowerCase().replace(/\W+/g, '-')}', '${title}', '${status}', 'showcase', '${perms}') returning id`).split('\n')[0];
    const post = (projectId, kind, body, visibility, minutesAgo) => sqlRun(`insert into posts (author_id, project_id, kind, body, visibility, created_at) values ('${userId}', '${projectId}', '${kind}', '${body}', '${visibility}', now() - interval '${minutesAgo} minutes') returning id`).split('\n')[0];
    // A(초안 작품): 제작 기록 1 · 게시물 1 · 초안 1 + 사진 2(아래에서 올린다). 다른 작품의 글 · 연결 안 된 글은 섞이지 않는다. B(빈 작품). C(많은 글 55). L(공개한 작품 — 둘러보기가 저절로 열리지 않게)
    const A = work(`Feed Elephant ${RUN}`, 'draft'); const B = work(`Feed Empty ${RUN}`, 'draft'); const C = work(`Feed Many ${RUN}`, 'draft'); const L = work(`Feed Live ${RUN}`, 'published'); // 공개한 작품 (둘러보기가 저절로 열리지 않게도 한다)
    const PV = work(`Feed Private ${RUN}`, 'published'); sqlRun(`update projects set visibility = 'private' where id = '${PV}'`); // 공개했지만 나만 보기
    post(L, 'progress', 'Live public log', 'public', 3); post(L, 'general', 'Live followers note', 'followers', 4);
    sqlRun(`insert into posts (author_id, project_id, kind, body, visibility, created_at, hidden_at) values ('${userId}', '${L}', 'general', 'Live hidden note', 'public', now() - interval '5 minutes', now())`);
    post(PV, 'progress', 'Private work log', 'public', 3);
    const log = post(A, 'progress', 'Trunk gears finally move', 'public', 10);
    const showcase = post(A, 'showcase', 'Finished elephant', 'public', 30);
    const draft = post(A, 'general', 'Rough idea for the tusks', 'draft', 5);
    post(B, 'progress', 'Belongs to another work', 'public', 1); sqlRun(`delete from posts where project_id = '${B}'`);
    post(C, 'progress', 'placeholder', 'public', 1); sqlRun(`delete from posts where project_id = '${C}'`);
    sqlRun(`insert into posts (author_id, project_id, kind, body, visibility, created_at) select '${userId}', '${C}', 'progress', 'Many steps ' || lpad(g::text, 3, '0'), 'public', now() - (g || ' minutes')::interval from generate_series(1, ${PAGE + 5}) g`);

    const bad = []; const ctxs = []; let warmed = false;
    const open = async (scheme, width, lang = 'en') => {
      const phone = width < 500;
      const c = await b.newContext({ viewport: { width, height: phone ? 844 : 1000 }, colorScheme: scheme, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
      await c.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: scheme, url: base }, ...(lang === 'en' ? [] : [{ name: 'lefa_lang', value: lang, url: base }])]);
      ctxs.push(c);
      // 개발 서버가 처음 이 화면의 코드를 묶는 데 20초가 넘을 수 있다 — 처음 한 번은 넉넉히 기다린다 (ready의 20초 한도 밖에서)
      if (!warmed) { warmed = true; const w = await c.newPage(); await w.goto(`${base}/studio/projects/${A}?tab=feed`); await w.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 120000 }); await w.close(); }
      const pg = ready(await c.newPage()); pg.on('pageerror', (e) => bad.push(`pageerror: ${e.message}`)); return pg;
    };
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') { await settle(page); await page.screenshot({ path: `${artifacts}/219-${n}.png`, fullPage: true }); } };
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) bad.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const noSideways = async (page, label) => { const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 1) bad.push(`${label}: the page scrolls sideways by ${over}px`); };
    const targets = async (page, label, min) => {
      await settle(page);
      const list = await page.evaluate((m) => [...document.querySelectorAll('#se-panel-feed :is(a[href], button)')].filter((el) => el.offsetParent)
        .map((el) => { const r = el.getBoundingClientRect(); return { s: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30), w: Math.round(r.width), h: Math.round(r.height), min: m }; }).filter((x) => x.h < x.min || x.w < 44), min);
      if (list.length) bad.push(`${label}: targets under ${min}px: ${list.map((x) => `“${x.s}” ${x.w}×${x.h}`).join(', ')}`);
    };
    const noTour = async (page) => {
      const w = page.getByRole('dialog', { name: 'Welcome to Studio' });
      if (await w.isVisible().catch(() => false)) { await w.getByRole('button', { name: 'Skip tour' }).click(); await w.waitFor({ state: 'detached' }); }
    };
    const feedTab = (page, id, query = '') => page.goto(`${base}/studio/projects/${id}?tab=feed${query}`, { waitUntil: 'networkidle' }).then(() => noTour(page)).then(() => page.getByTestId('work-feed').waitFor());
    const rowsOf = (page) => page.getByTestId('work-feed').getByRole('list', { name: 'Photos, build log entries and posts' }).getByRole('listitem');
    const titlesOf = async (page) => (await rowsOf(page).locator('b').allInnerTexts()).map((s) => s.trim());
    const filterParam = (page) => new URL(page.url()).searchParams.get('filter');

    try {
      // ── 사진 2장을 올린다 (사진 탭) — 목록에서 가장 새 줄이 된다
      const p = await open('dark', 1440);
      await p.goto(`${base}/studio/projects/${A}?tab=showcase&section=photos`, { waitUntil: 'networkidle' }); await noTour(p);
      await p.setInputFiles('input[type=file][accept^="image/jpeg"][multiple]', [photo(1), photo(2)]);
      await p.locator('#se-panel-showcase .lf-sc__row').nth(1).waitFor({ timeout: 20000 });

      // ── 탭 줄에 새 탭, 누르면 ?tab=feed · 다른 탭 뒤 · 부품 앞
      const tabs = p.getByRole('tablist', { name: 'Work sections' });
      const names = (await tabs.getByRole('tab').allInnerTexts()).map((s) => s.replace(/\s*·.*/, '').trim());
      expect(names.join(' | ') === 'Overview | Photos | 3D model | Log & posts | Parts | Links | Publish', `the tab order is ${names.join(' | ')}`);
      await tabs.getByRole('tab', { name: /^Log & posts/ }).click();
      await p.waitForURL((u) => u.searchParams.get('tab') === 'feed');
      const feed = p.getByTestId('work-feed'); await feed.getByRole('list', { name: 'Photos, build log entries and posts' }).waitFor({ timeout: 10000 });

      // ── 한 목록 · 최신순 · 종류 칩 · 상태 칩
      expect(await rowsOf(p).count() === 5, `the list has ${await rowsOf(p).count()} rows, expected 5 (2 photos · 1 build log · 2 posts)`);
      const t1 = await titlesOf(p);
      // 처음 올린 사진은 저절로 표지가 된다 — 표지 줄은 'Cover photo'로 보인다
      expect(t1.join(' | ') === 'Photo 2 | Cover photo | Rough idea for the tusks | Trunk gears finally move | Finished elephant' || t1.join(' | ') === 'Cover photo | Photo 2 | Rough idea for the tusks | Trunk gears finally move | Finished elephant', `rows are not newest first: ${t1.join(' | ')}`);
      expect((await feed.getByTestId('work-feed-summary').innerText()).trim() === 'Photos 2 · Build Log 1 · Posts 2 · Drafts 1', `summary: ${await feed.getByTestId('work-feed-summary').innerText()}`);
      // 초안 작품은 방문자에게 지금 보이는 것이 0개다: 공개하면 보일 것(사진 2 · 공개 글 2)과 안 보일 것(초안 1)으로 나뉜다
      expect((await feed.getByTestId('work-feed-visitors').innerText()).trim() === '4 after you publish this work · 1 not shown (drafts, Only me, hidden)', `visitors line: ${await feed.getByTestId('work-feed-visitors').innerText()}`);
      const row = (title) => rowsOf(p).filter({ hasText: title });
      const draftRow = await row('Rough idea for the tusks').innerText(); const logRow = await row('Trunk gears finally move').innerText(); const postRow = await row('Finished elephant').innerText();
      expect(draftRow.includes('Draft') && draftRow.includes('Post'), `draft row: ${draftRow}`);
      expect(!draftRow.includes('Shows on the work page'), 'a draft row says it will show on the work page');
      expect(logRow.includes('Build Log') && logRow.includes('Not published yet') && !logRow.includes('Published') && logRow.includes('Shows on the work page after you publish this work'), `build log row on a draft work is not “Not published yet”: ${logRow}`);
      expect(postRow.includes('Post') && postRow.includes('Not published yet') && !postRow.includes('Published'), `post row on a draft work: ${postRow}`);
      expect((await rowsOf(p).first().innerText()).includes('Not published yet'), `a photo on a draft work is not marked: ${await rowsOf(p).first().innerText()}`);
      await shot(p, 'desktop-dark'); await axe(p, 'Log & posts (dark)'); await targets(p, 'desktop list', 44); await noSideways(p, 'desktop list');

      // ── 공개한 작품: 초록 'Published'는 지금 보이는 글만, 팔로워 전용은 초록이 아니고, 숨긴 글은 Hidden. 나만 보기로 공개한 작품은 따로 안내한다
      await feedTab(p, L);
      await rowsOf(p).first().waitFor();
      const lrow = (title) => rowsOf(p).filter({ hasText: title });
      const lpub = await lrow('Live public log').innerText(); const lfol = await lrow('Live followers note').innerText(); const lhid = await lrow('Live hidden note').innerText();
      expect(lpub.includes('Published') && !lpub.includes('Shows on the work page'), `public log on a live work: ${lpub}`);
      expect(lfol.includes('Followers') && !lfol.includes('Published'), `followers-only note: ${lfol}`);
      expect(await lrow('Live followers note').locator('.ult-tag').filter({ hasText: 'Followers' }).first().getAttribute('data-color') === 'info', 'the Followers chip is not the info color (green means visible to everyone)');
      expect(await lrow('Live public log').locator('.ult-tag').filter({ hasText: 'Published' }).first().getAttribute('data-color') === 'success', 'the Published chip is not green');
      expect(lhid.includes('Hidden') && !lhid.includes('Published'), `hidden note: ${lhid}`);
      expect((await feed.getByTestId('work-feed-visitors').innerText()).trim() === 'Visitors see 1 · 1 for followers only · 1 not shown (drafts, Only me, hidden)', `live visitors line: ${await feed.getByTestId('work-feed-visitors').innerText()}`);
      await feedTab(p, PV);
      await rowsOf(p).first().waitFor();
      const prow = await rowsOf(p).first().innerText();
      expect(prow.includes('Not published yet') && prow.includes('Shows on the work page once this work is public or link-only') && !prow.includes('publish this work'), `public log on a work that is only me: ${prow}`);
      await feedTab(p, A);

      // ── 필터: 주소의 ?filter= · 새로 고쳐도 그대로 · All이면 주소에서 빠진다
      const chip = (name) => feed.getByRole('group', { name: 'Filter the list' }).getByRole('button', { name, exact: true });
      expect(await chip('All').getAttribute('aria-pressed') === 'true', 'All is not pressed by default');
      await chip('Photos').click(); await p.waitForURL((u) => u.searchParams.get('filter') === 'photo');
      await p.waitForFunction(() => document.querySelectorAll('[data-testid=work-feed] li[data-kind]').length === 2 && [...document.querySelectorAll('[data-testid=work-feed] li[data-kind]')].every((li) => li.dataset.kind === 'photo'));
      await chip('Build Log').click(); await p.waitForURL((u) => u.searchParams.get('filter') === 'log');
      await p.waitForFunction(() => document.querySelectorAll('[data-testid=work-feed] li[data-kind]').length === 1);
      expect((await titlesOf(p)).join() === 'Trunk gears finally move', `Build Log filter: ${(await titlesOf(p)).join()}`);
      await chip('Posts').click(); await p.waitForURL((u) => u.searchParams.get('filter') === 'post');
      await p.waitForFunction(() => document.querySelectorAll('[data-testid=work-feed] li[data-kind]').length === 2);
      expect((await titlesOf(p)).join() === 'Rough idea for the tusks,Finished elephant', `Posts filter: ${(await titlesOf(p)).join()}`);
      await chip('Drafts').click(); await p.waitForURL((u) => u.searchParams.get('filter') === 'draft');
      await p.waitForFunction(() => document.querySelectorAll('[data-testid=work-feed] li[data-kind]').length === 1);
      expect((await titlesOf(p)).join() === 'Rough idea for the tusks', `Drafts filter: ${(await titlesOf(p)).join()}`);
      expect((await feed.getByTestId('work-feed-summary').innerText()).includes('Photos 2'), 'the summary changed with the filter');
      await p.reload(); await feed.getByRole('list', { name: 'Photos, build log entries and posts' }).waitFor({ timeout: 10000 });
      expect(filterParam(p) === 'draft' && await chip('Drafts').getAttribute('aria-pressed') === 'true' && await rowsOf(p).count() === 1, 'the filter was lost on reload');
      await chip('All').click(); await p.waitForURL((u) => !u.searchParams.has('filter'));
      await p.waitForFunction(() => document.querySelectorAll('[data-testid=work-feed] li[data-kind]').length === 5);

      // ── 줄을 누르면: 글 → 기존 편집 화면, 사진 → 사진 탭에서 그 사진이 골라진 채로 (두 번째에도)
      await row('Trunk gears finally move').getByRole('link').click(); await p.waitForURL(`**/studio/posts/${log}`);
      await p.goBack(); await feed.getByRole('list', { name: 'Photos, build log entries and posts' }).waitFor({ timeout: 10000 });
      const gallery = p.locator('#se-panel-showcase');
      const chosen = async () => (await gallery.locator('.lf-sc__pick[aria-current]').first().innerText()).replace(/\s+/g, ' ');
      await row('Photo 2').getByRole('link').click();
      await p.waitForURL((u) => u.searchParams.get('tab') === 'showcase' && u.searchParams.get('section') === 'photos');
      await p.waitForFunction(() => /Photo 2/.test(document.querySelector('#se-panel-showcase .lf-sc__pick[aria-current]')?.textContent ?? ''), null, { timeout: 5000 });
      expect((await chosen()).includes('Photo 2'), `the photo tab did not pick Photo 2: ${await chosen()}`);
      await gallery.locator('.lf-sc__pick').filter({ hasText: 'Photo 1' }).first().click();
      await p.waitForFunction(() => /Photo 1/.test(document.querySelector('#se-panel-showcase .lf-sc__pick[aria-current]')?.textContent ?? ''));
      await tabs.getByRole('tab', { name: /^Log & posts/ }).click(); await p.waitForURL((u) => u.searchParams.get('tab') === 'feed');
      await row('Photo 2').getByRole('link').click(); // 같은 사진을 다시 연다
      await p.waitForFunction(() => /Photo 2/.test(document.querySelector('#se-panel-showcase .lf-sc__pick[aria-current]')?.textContent ?? ''), null, { timeout: 5000 });
      expect(!(await p.getByTestId('work-feed').isVisible()), 'the feed is still showing after opening a photo');

      // ── 글 줄을 눌러 고친 글이 돌아오면 바뀐 것이 보인다 (탭을 열 때마다 다시 읽는다)
      sqlRun(`update posts set body = 'Trunk gears finally move, edited', edited_at = now() where id = '${log}'`);
      await tabs.getByRole('tab', { name: /^Log & posts/ }).click(); await p.waitForURL((u) => u.searchParams.get('tab') === 'feed');
      await rowsOf(p).filter({ hasText: 'Trunk gears finally move, edited' }).waitFor({ timeout: 10000 });
      expect((await titlesOf(p))[0] === 'Trunk gears finally move, edited', `the edited post did not move to the top: ${(await titlesOf(p)).join(' | ')}`);

      // ── 빈 상태: 초안 작품도 보인다 · 쓰기 → 이 작품이 골라진 글쓰기 · 사진 올리기 → 사진 탭
      await feedTab(p, B);
      const empty = p.getByTestId('work-feed-empty'); await empty.waitFor({ timeout: 10000 });
      await empty.getByRole('heading', { name: 'Nothing here yet' }).waitFor();
      expect(await feed.getByRole('group', { name: 'Filter the list' }).count() === 0, 'the empty state shows filters');
      const write = empty.getByRole('link', { name: 'Write a build log entry' });
      expect(await write.getAttribute('href') === `/studio/posts/new?project=${B}`, `the write button goes to ${await write.getAttribute('href')}`);
      await targets(p, 'desktop empty', 44); await shot(p, 'desktop-empty-dark'); await axe(p, 'Log & posts empty (dark)');
      await empty.getByRole('button', { name: 'Add photos' }).click(); await p.waitForURL((u) => u.searchParams.get('section') === 'photos');
      await feedTab(p, B); await write.click(); await p.waitForURL(/\/studio\/posts\/new\?project=/);
      expect(await p.locator('select[name=projectId]').inputValue() === B, 'the new post does not start with this work selected');

      // ── 많은 글: 처음 50개 → 더 보기 → 55개, 끝나면 더 보기가 사라진다 · 맞는 것이 없을 때
      await feedTab(p, C);
      await p.waitForFunction((n) => document.querySelectorAll('[data-testid=work-feed] li[data-kind]').length === n, PAGE, { timeout: 10000 });
      expect((await feed.getByText(`${PAGE}/${PAGE + 5}`).count()) === 1, 'the “50/55” note is missing');
      const more = feed.getByRole('button', { name: 'Show more' });
      // 거르기를 바꿔 읽는 동안에는 더 보기가 눌리지 않는다 (느린 응답으로 만든다)
      let hold; const gate = new Promise((r) => { hold = r; });
      await p.route('**/api/load/studio-project-feed*', async (route) => { if (new URL(route.request().url()).searchParams.get('filter') === 'draft') await gate; await route.continue().catch(() => undefined); });
      await chip('Drafts').click(); await p.waitForURL((u) => u.searchParams.get('filter') === 'draft');
      await p.waitForFunction(() => document.querySelector('[data-testid=work-feed]')?.getAttribute('aria-busy') === 'true'); // 읽는 중
      expect(await more.isDisabled(), 'Show more can be pressed while the list is reloading');
      hold(); await p.getByTestId('work-feed-nomatch').waitFor({ timeout: 10000 }); await p.unroute('**/api/load/studio-project-feed*', undefined);
      await chip('All').click(); await p.waitForURL((u) => !u.searchParams.has('filter'));
      await p.waitForFunction((n) => document.querySelectorAll('[data-testid=work-feed] li[data-kind]').length === n, PAGE, { timeout: 10000 });
      await more.click();
      await p.waitForFunction((n) => document.querySelectorAll('[data-testid=work-feed] li[data-kind]').length === n, PAGE + 5, { timeout: 10000 });
      expect(await more.count() === 0, 'Show more is still there after the last page');
      // 버튼이 사라져도 포커스는 첫 새 줄에 있고, 안내('55/55')는 남는다
      expect((await p.evaluate(() => document.activeElement?.textContent ?? '')).includes(`Many steps ${String(PAGE + 1).padStart(3, '0')}`), `the focus did not move to the first new row: ${await p.evaluate(() => document.activeElement?.tagName + ' ' + (document.activeElement?.textContent ?? '').slice(0, 30))}`);
      expect((await feed.getByTestId('work-feed-count').innerText()).trim() === `${PAGE + 5}/${PAGE + 5}`, 'the count note is gone on the last page');
      const all = await titlesOf(p);
      expect(all[0] === 'Many steps 001' && all[PAGE + 4] === `Many steps ${String(PAGE + 5).padStart(3, '0')}` && new Set(all).size === PAGE + 5, 'the pages repeat or skip rows');
      await chip('Photos').click(); await p.waitForURL((u) => u.searchParams.get('filter') === 'photo');
      await p.getByTestId('work-feed-nomatch').waitFor({ timeout: 10000 });
      await p.getByTestId('work-feed-nomatch').getByRole('button', { name: 'Show all' }).click(); await p.waitForURL((u) => !u.searchParams.has('filter'));
      await p.waitForFunction((n) => document.querySelectorAll('[data-testid=work-feed] li[data-kind]').length === n, PAGE, { timeout: 10000 });

      // ── 라이트 (큰 화면)
      const l = await open('light', 1440);
      await feedTab(l, A); await rowsOf(l).first().waitFor();
      await shot(l, 'desktop-light'); await axe(l, 'Log & posts (light)');
      await feedTab(l, B); await l.getByTestId('work-feed-empty').waitFor();
      await shot(l, 'desktop-empty-light'); await axe(l, 'Log & posts empty (light)');

      // ── 휴대폰 390px: 가로 넘침 없음 · 누르는 칸 44px(빈 상태 단추 48) · axe
      for (const scheme of ['dark', 'light']) {
        const m = await open(scheme, 390);
        await feedTab(m, A); await rowsOf(m).first().waitFor();
        await targets(m, `phone list (${scheme})`, 44); await noSideways(m, `phone list (${scheme})`); await shot(m, `phone-${scheme}`); await axe(m, `phone Log & posts (${scheme})`);
        await feedTab(m, B); await m.getByTestId('work-feed-empty').waitFor();
        await targets(m, `phone empty (${scheme})`, 44); await noSideways(m, `phone empty (${scheme})`); await shot(m, `phone-empty-${scheme}`); await axe(m, `phone Log & posts empty (${scheme})`);
        const eh = await m.getByTestId('work-feed-empty').getByRole('link', { name: 'Write a build log entry' }).evaluate((el) => el.getBoundingClientRect().height);
        expect(eh >= 47.5, `the phone empty button is ${eh}px (want 48)`);
      }

      // ── 한국어 · 일본어: 탭 이름 · 요약 · 칩 · 상태 · 빈 상태가 영어로 남지 않는다
      for (const [lang, expectTab, expectSummary, expectChips, expectEmpty] of [
        ['ko', '기록·게시물', '사진 2 · 제작 기록 1 · 게시물 2 · 초안 1', ['전체', '사진', '제작 기록', '게시물', '초안'], '아직 비어 있음'],
        ['ja', '記録・投稿', '写真 2 · 制作記録 1 · 投稿 2 · 下書き 1', null, null],
      ]) {
        const k = await open('light', 1440, lang);
        await k.goto(`${base}/studio/projects/${A}?tab=feed`, { waitUntil: 'networkidle' }); await noTour(k);
        await k.getByTestId('work-feed').waitFor();
        await k.getByRole('tab', { name: new RegExp(`^${expectTab}`) }).waitFor();
        await k.getByTestId('work-feed-summary').waitFor();
        expect((await k.getByTestId('work-feed-summary').innerText()).trim() === expectSummary, `${lang} summary: ${await k.getByTestId('work-feed-summary').innerText()}`);
        const text = await k.getByTestId('work-feed').innerText();
        for (const en of ['Not published yet', 'Shows on the work page', 'Filter the list', 'after you publish', 'not shown', 'Build Log', 'Drafts']) expect(!text.includes(en), `${lang}: “${en}” stays in English`);
        if (expectChips) for (const c of expectChips) expect(await k.getByTestId('work-feed').getByRole('button', { name: c, exact: true }).count() === 1, `${lang}: filter “${c}” is missing`);
        await shot(k, `${lang}`); await axe(k, `Log & posts (${lang})`);
        if (expectEmpty) { await k.goto(`${base}/studio/projects/${B}?tab=feed`, { waitUntil: 'networkidle' }); await k.getByTestId('work-feed-empty').waitFor(); expect(!(await k.getByTestId('work-feed-empty').innerText()).includes('Nothing here yet'), `${lang}: the empty state stays in English`); }
      }
      void showcase; void draft;
      expect(!bad.length, `Log & posts tab problems:\n${bad.join('\n')}`);
    } finally {
      for (const c of ctxs) await c.close();
      sqlRun(`delete from users where id = '${userId}'`);
    }
  },
};
