// 작품 편집기의 "Log & posts"(기록·게시물) 탭 (work-feed): 이 작품의 사진 · 제작 기록 · 게시물을 한 목록에 최신순으로 · 종류 칩 · 상태 칩(초안 · 공개됨 · 공개 전이라 아직 안 보임) ·
// Ultima Timeline(줄 = li.ult-timeline__item, 같은 날 사진은 한 항목의 썸네일 묶음) · 필터 라디오(SegmentedControl)의 개수 · 방문자 요약 Alert · 필터(?filter=, 새로 고쳐도 그대로) ·
// 글 줄 → 기존 편집 화면 · 사진 썸네일 → 사진 탭에서 그 사진이 골라진 채로(두 번째에도) · 빈 상태 · 많은 글은 50개씩 "더 보기"(TBD) · 맞는 것이 없을 때 · ko/ja · axe 라이트/다크 · 휴대폰 390px 가로 넘침 없음 · 누르는 칸 44px ·
// 사진 탭 아래 "기록·게시물에 붙은 사진" 모음(post-photos). 이 시나리오만의 새 계정(e2e-*@lefa.local)
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { AxeBuilder } from '@axe-core/playwright';
const photo = (n) => fileURLToPath(new URL(`../../apps/worker/seed/photos/0${n}.jpg`, import.meta.url));
const PAGE = 50; // 설정 WORK_FEED.pageSize (TBD)와 같다

export default {
  name: 'Work editor Log & posts tab: photos, build log and posts in one newest-first list with kind and status chips, filter counts, a visitors summary, filters kept in the address, rows open the post editor or the picked photo, same-day photos grouped in one timeline item, empty and no-match states, Show more in pages, the photos-in-posts collection under the Photos tab, ko/ja, axe, 390px and 44px',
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
    // 글에 사진을 붙인다 (post_media) — 이미지 파일은 내려받지 않으니 화면의 썸네일은 비어 보여도 된다
    const attach = (postId, n, mime = 'image/jpeg') => sqlRun(`with m as (insert into media (owner_id, kind, storage_key, mime, bytes) values ('${userId}', 'image', 'e2e-wf/${RUN}-${postId}-${n}.jpg', '${mime}', 10) returning id) insert into post_media (post_id, media_id, position) select '${postId}', id, ${n} from m`);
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
        .map((el) => { const r = el.getBoundingClientRect(); return { s: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30), w: Math.round(r.width), h: Math.round(r.height), min: m }; }).filter((x) => x.h < x.min || x.w < Math.min(44, x.min)), min);
      if (list.length) bad.push(`${label}: targets under ${min}px: ${list.map((x) => `“${x.s}” ${x.w}×${x.h}`).join(', ')}`);
    };
    const noTour = async (page) => {
      const w = page.getByRole('dialog', { name: 'Studio tutorial' });
      if (await w.isVisible().catch(() => false)) { await w.getByRole('button', { name: 'Stop tutorial' }).click(); await w.waitFor({ state: 'detached' }); }
    };
    const feedTab = (page, id, query = '') => page.goto(`${base}/studio/projects/${id}?tab=feed${query}`, { waitUntil: 'networkidle' }).then(() => noTour(page)).then(() => page.getByTestId('work-feed').waitFor());
    const TIMELINE = 'Photos, build log entries and posts';
    // 줄 = Ultima Timeline 항목 (같은 날 올린 사진은 한 항목 안의 썸네일 목록)
    const rowsOf = (page) => page.getByTestId('work-feed').getByRole('list', { name: TIMELINE }).locator(':scope > li.ult-timeline__item');
    const thumbsOf = (page) => page.getByTestId('work-feed').locator('ul.lf-wf__thumbs a.lf-wf__thumb');
    const thumb = (page, name) => page.getByTestId('work-feed').locator(`ul.lf-wf__thumbs a.lf-wf__thumb[aria-label="${name}"]`);
    // 항목마다 한 이름: 사진 묶음 = 썸네일 이름들을 '&'로, 글 줄 = 글 제목
    const titlesOf = (page) => rowsOf(page).evaluateAll((els) => els.map((li) => (li.dataset.kind === 'photo' ? [...li.querySelectorAll('a.lf-wf__thumb')].map((a) => a.getAttribute('aria-label')).join('&') : (li.querySelector('a.lf-wf__row b')?.textContent ?? '').trim())));
    const kindsOf = (page) => rowsOf(page).evaluateAll((els) => els.map((li) => li.dataset.kind).join(','));
    const kinds = (page, want) => page.waitForFunction((w) => [...document.querySelectorAll('[data-testid=work-feed] ol.ult-timeline > li.ult-timeline__item')].map((li) => li.dataset.kind).join(',') === w, want, { timeout: 10000 });
    // 필터 라디오: 이름 + 개수 (SegmentedControl, role=radiogroup > role=radio, 개수는 .lf-wf__count)
    const anyGroup = (page) => page.getByTestId('work-feed').getByRole('radiogroup'); // 이름 없이 (ko/ja에서도 찾는다)
    const filterGroup = (page) => page.getByTestId('work-feed').getByRole('radiogroup', { name: 'Filter the list' });
    const radio = (page, name) => filterGroup(page).getByRole('radio', { name: new RegExp(`^${name}\\s*\\d*$`) });
    const countsOf = (page) => anyGroup(page).locator('[role=radio]').evaluateAll((els) => els.map((r) => `${r.childNodes[0].textContent.trim()} ${r.querySelector('.lf-wf__count')?.textContent ?? ''}`.trim()).join(' | '));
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
      const journal = process.env.E2E_CREATOR_SPACE === '0' ? '' : 'Story | Build journal | '; // 창작자 공간이 켜지면 스토리 · 제작 일지 탭
      expect(names.join(' | ') === `Overview | Photos | 3D model | ${journal}Log & posts | Parts | Links | Publish`, `the tab order is ${names.join(' | ')}`);
      await tabs.getByRole('tab', { name: /^Log & posts/ }).click();
      await p.waitForURL((u) => u.searchParams.get('tab') === 'feed');
      const feed = p.getByTestId('work-feed'); await feed.getByRole('list', { name: 'Photos, build log entries and posts' }).waitFor({ timeout: 10000 });

      // ── 한 목록 · 최신순 · 종류 칩 · 상태 칩
      // 같은 날 올린 사진 2장은 타임라인 항목 하나(썸네일 2개)로 묶이고, 글 3개는 각자 항목 → 항목 4개
      expect(await rowsOf(p).count() === 4 && await thumbsOf(p).count() === 2, `the list has ${await rowsOf(p).count()} timeline items and ${await thumbsOf(p).count()} photo thumbnails, expected 4 items (1 photo group · 1 build log · 2 posts) and 2 thumbnails`);
      expect(await kindsOf(p) === 'photo,post,log,post', `item kinds: ${await kindsOf(p)}`);
      const t1 = await titlesOf(p);
      // 처음 올린 사진은 저절로 표지가 된다 — 표지 사진은 'Cover photo'로 보인다
      expect(t1.join(' | ') === 'Photo 2&Cover photo | Rough idea for the tusks | Trunk gears finally move | Finished elephant' || t1.join(' | ') === 'Cover photo&Photo 2 | Rough idea for the tusks | Trunk gears finally move | Finished elephant', `rows are not newest first: ${t1.join(' | ')}`);
      // 개수는 필터 라디오 안에 (요약 줄 대신)
      expect(await countsOf(p) === 'All 5 | Photos 2 | Build Log 1 | Posts 2 | Drafts 1', `filter counts: ${await countsOf(p)}`);
      expect(await filterGroup(p).getByRole('radio').count() === 5, 'the filter is not five radios');
      // 초안 작품은 방문자에게 지금 보이는 것이 0개다: 공개하면 보일 것(사진 2 · 공개 글 2)과 안 보일 것(초안 1)으로 나뉜다
      expect((await feed.getByTestId('work-feed-visitors').innerText()).trim() === '4 after you publish this work · 1 not shown (drafts, Only me, hidden)', `visitors line: ${await feed.getByTestId('work-feed-visitors').innerText()}`);
      const row = (title) => rowsOf(p).filter({ hasText: title });
      const draftRow = await row('Rough idea for the tusks').innerText(); const logRow = await row('Trunk gears finally move').innerText(); const postRow = await row('Finished elephant').innerText();
      expect(draftRow.includes('Draft') && draftRow.includes('Post'), `draft row: ${draftRow}`);
      expect(logRow.includes('Build Log') && logRow.includes('Not published yet') && !logRow.includes('Published'), `build log row on a draft work is not “Not published yet”: ${logRow}`);
      expect(postRow.includes('Post') && postRow.includes('Not published yet') && !postRow.includes('Published'), `post row on a draft work: ${postRow}`);
      expect((await rowsOf(p).first().innerText()).includes('Not published yet'), `a photo on a draft work is not marked: ${await rowsOf(p).first().innerText()}`);
      // 글 줄은 상자 전체가 링크 하나, 사진 썸네일은 사진 이름이 aria-label
      expect(await row('Trunk gears finally move').locator('a.lf-wf__row').getAttribute('href') === `/studio/posts/${log}`, 'the build log row does not link to its post editor');
      expect(await thumb(p, 'Photo 2').count() === 1, 'the photo thumbnail is not named “Photo 2”');
      await shot(p, 'desktop-dark'); await axe(p, 'Log & posts (dark)'); // 큰 화면의 Ultima 작은 단추 · 라디오는 28~32px (WCAG 2.2 최소 24px). 손가락 44px는 아래 휴대폰 점검
      await targets(p, 'desktop list', 24); await noSideways(p, 'desktop list');

      // ── 공개한 작품: 초록 'Published'는 지금 보이는 글만, 팔로워 전용은 초록이 아니고, 숨긴 글은 Hidden. 나만 보기로 공개한 작품은 따로 안내한다
      await feedTab(p, L);
      await rowsOf(p).first().waitFor();
      const lrow = (title) => rowsOf(p).filter({ hasText: title });
      const lpub = await lrow('Live public log').innerText(); const lfol = await lrow('Live followers note').innerText(); const lhid = await lrow('Live hidden note').innerText();
      expect(lpub.includes('Published') && !lpub.includes('Not published yet'), `public log on a live work: ${lpub}`);
      expect(lfol.includes('Followers') && !lfol.includes('Published'), `followers-only note: ${lfol}`);
      expect(await lrow('Live followers note').locator('.ult-tag').filter({ hasText: 'Followers' }).first().getAttribute('data-color') === 'info', 'the Followers chip is not the info color (green means visible to everyone)');
      expect(await lrow('Live public log').locator('.ult-tag').filter({ hasText: 'Published' }).first().getAttribute('data-color') === 'success', 'the Published chip is not green');
      expect(lhid.includes('Hidden') && !lhid.includes('Published'), `hidden note: ${lhid}`);
      expect((await feed.getByTestId('work-feed-visitors').innerText()).trim() === 'Visitors see 1 · 1 for followers only · 1 not shown (drafts, Only me, hidden)', `live visitors line: ${await feed.getByTestId('work-feed-visitors').innerText()}`);
      await feedTab(p, PV);
      await rowsOf(p).first().waitFor();
      const prow = await rowsOf(p).first().innerText();
      // 나만 보기로 공개한 작품: 줄은 '아직 공개 전'이고, 방문자 요약이 "전체 공개나 링크 공개로 바꾸면 보인다"고 따로 안내한다 (작품을 공개하라는 말이 아니다)
      expect(prow.includes('Not published yet'), `public log on a work that is only me: ${prow}`);
      const pvisit = (await feed.getByTestId('work-feed-visitors').innerText()).trim();
      expect(pvisit.includes('1 once this work is public or link-only') && !pvisit.includes('publish this work'), `visitors line on a work that is only me: ${pvisit}`);
      await feedTab(p, A);

      // ── 필터: 주소의 ?filter= · 새로 고쳐도 그대로 · All이면 주소에서 빠진다
      const chip = (name) => radio(p, name);
      expect(await chip('All').getAttribute('aria-checked') === 'true', 'All is not selected by default');
      await chip('Photos').click(); await p.waitForURL((u) => u.searchParams.get('filter') === 'photo');
      await kinds(p, 'photo');
      expect(await thumbsOf(p).count() === 2 && await chip('Photos').getAttribute('aria-checked') === 'true' && await chip('All').getAttribute('aria-checked') === 'false', 'the Photos filter does not show both photos / is not the selected radio');
      await chip('Build Log').click(); await p.waitForURL((u) => u.searchParams.get('filter') === 'log');
      await kinds(p, 'log');
      expect((await titlesOf(p)).join() === 'Trunk gears finally move', `Build Log filter: ${(await titlesOf(p)).join()}`);
      await chip('Posts').click(); await p.waitForURL((u) => u.searchParams.get('filter') === 'post');
      await kinds(p, 'post,post');
      expect((await titlesOf(p)).join() === 'Rough idea for the tusks,Finished elephant', `Posts filter: ${(await titlesOf(p)).join()}`);
      await chip('Drafts').click(); await p.waitForURL((u) => u.searchParams.get('filter') === 'draft');
      await kinds(p, 'post');
      expect((await titlesOf(p)).join() === 'Rough idea for the tusks', `Drafts filter: ${(await titlesOf(p)).join()}`);
      expect(await countsOf(p) === 'All 5 | Photos 2 | Build Log 1 | Posts 2 | Drafts 1', `the counts changed with the filter: ${await countsOf(p)}`);
      await p.reload(); await feed.getByRole('list', { name: TIMELINE }).waitFor({ timeout: 10000 });
      expect(filterParam(p) === 'draft' && await chip('Drafts').getAttribute('aria-checked') === 'true' && await rowsOf(p).count() === 1, 'the filter was lost on reload');
      await chip('All').click(); await p.waitForURL((u) => !u.searchParams.has('filter'));
      await kinds(p, 'photo,post,log,post');

      // ── 줄을 누르면: 글 → 기존 편집 화면, 사진 → 사진 탭에서 그 사진이 골라진 채로 (두 번째에도)
      await row('Trunk gears finally move').getByRole('link').click(); await p.waitForURL(`**/studio/posts/${log}`);
      await p.goBack(); await feed.getByRole('list', { name: TIMELINE }).waitFor({ timeout: 10000 });
      const gallery = p.locator('#se-panel-showcase');
      const chosen = async () => (await gallery.locator('.lf-sc__pick[aria-current]').first().innerText()).replace(/\s+/g, ' ');
      await thumb(p, 'Photo 2').click();
      await p.waitForURL((u) => u.searchParams.get('tab') === 'showcase' && u.searchParams.get('section') === 'photos');
      await p.waitForFunction(() => /Photo 2/.test(document.querySelector('#se-panel-showcase .lf-sc__pick[aria-current]')?.textContent ?? ''), null, { timeout: 5000 });
      expect((await chosen()).includes('Photo 2'), `the photo tab did not pick Photo 2: ${await chosen()}`);
      await gallery.locator('.lf-sc__pick').filter({ hasText: 'Photo 1' }).first().click();
      await p.waitForFunction(() => /Photo 1/.test(document.querySelector('#se-panel-showcase .lf-sc__pick[aria-current]')?.textContent ?? ''));
      await tabs.getByRole('tab', { name: /^Log & posts/ }).click(); await p.waitForURL((u) => u.searchParams.get('tab') === 'feed');
      await thumb(p, 'Photo 2').click(); // 같은 사진을 다시 연다
      await p.waitForFunction(() => /Photo 2/.test(document.querySelector('#se-panel-showcase .lf-sc__pick[aria-current]')?.textContent ?? ''), null, { timeout: 5000 });
      await p.getByTestId('work-feed').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => undefined); // 탭이 바뀌는 사이의 한 프레임은 기다린다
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
      expect(await filterGroup(p).count() === 0, 'the empty state shows filters');
      const write = empty.getByRole('link', { name: 'Write a build log entry' });
      expect(await write.getAttribute('href') === `/studio/posts/new?project=${B}`, `the write button goes to ${await write.getAttribute('href')}`);
      await targets(p, 'desktop empty', 24); await shot(p, 'desktop-empty-dark'); await axe(p, 'Log & posts empty (dark)');
      await empty.getByRole('button', { name: 'Add photos' }).click(); await p.waitForURL((u) => u.searchParams.get('section') === 'photos');
      await feedTab(p, B); await write.click(); await p.waitForURL(/\/studio\/posts\/new\?project=/);
      expect(await p.locator('select[name=projectId]').inputValue() === B, 'the new post does not start with this work selected');

      // ── 많은 글: 처음 50개 → 더 보기 → 55개, 끝나면 더 보기가 사라진다 · 맞는 것이 없을 때
      await feedTab(p, C);
      await p.waitForFunction((n) => document.querySelectorAll('[data-testid=work-feed] li.ult-timeline__item[data-kind]').length === n, PAGE, { timeout: 10000 });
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
      await p.waitForFunction((n) => document.querySelectorAll('[data-testid=work-feed] li.ult-timeline__item[data-kind]').length === n, PAGE, { timeout: 10000 });
      await more.click();
      await p.waitForFunction((n) => document.querySelectorAll('[data-testid=work-feed] li.ult-timeline__item[data-kind]').length === n, PAGE + 5, { timeout: 10000 });
      expect(await more.count() === 0, 'Show more is still there after the last page');
      // 버튼이 사라져도 포커스는 첫 새 줄에 있고, 안내('55/55')는 남는다
      expect((await p.evaluate(() => document.activeElement?.textContent ?? '')).includes(`Many steps ${String(PAGE + 1).padStart(3, '0')}`), `the focus did not move to the first new row: ${await p.evaluate(() => document.activeElement?.tagName + ' ' + (document.activeElement?.textContent ?? '').slice(0, 30))}`);
      expect((await feed.getByTestId('work-feed-count').innerText()).trim() === `${PAGE + 5}/${PAGE + 5}`, 'the count note is gone on the last page');
      const all = await titlesOf(p);
      expect(all[0] === 'Many steps 001' && all[PAGE + 4] === `Many steps ${String(PAGE + 5).padStart(3, '0')}` && new Set(all).size === PAGE + 5, 'the pages repeat or skip rows');
      await chip('Photos').click(); await p.waitForURL((u) => u.searchParams.get('filter') === 'photo');
      await p.getByTestId('work-feed-nomatch').waitFor({ timeout: 10000 });
      await p.getByTestId('work-feed-nomatch').getByRole('button', { name: 'Show all' }).click(); await p.waitForURL((u) => !u.searchParams.has('filter'));
      await p.waitForFunction((n) => document.querySelectorAll('[data-testid=work-feed] li.ult-timeline__item[data-kind]').length === n, PAGE, { timeout: 10000 });

      // ── 사진 탭 아래 "기록·게시물에 붙은 사진" 모음 (읽기 전용): 글에 붙인 사진만 · 글의 상태 칩 · 링크는 그 글의 편집 화면 · 붙은 사진이 없으면 아예 안 그린다
      const photosTab = `${base}/studio/projects/${A}?tab=showcase&section=photos`;
      await p.goto(photosTab, { waitUntil: 'networkidle' }); await noTour(p);
      await p.locator('#se-panel-showcase .lf-sc__row').first().waitFor({ timeout: 20000 });
      expect(await p.getByTestId('post-photos').count() === 0, 'the photos-in-posts collection is drawn for a work whose posts have no photos');
      attach(draft, 0); attach(log, 0); attach(log, 1); attach(showcase, 0); attach(showcase, 1, 'application/pdf'); // 초안 1 · 제작 기록 2 · 게시물 1 (이미지가 아닌 파일은 빠진다)
      await p.goto(photosTab, { waitUntil: 'networkidle' });
      const pp = p.getByTestId('post-photos'); await pp.waitFor({ timeout: 10000 });
      expect((await pp.getByRole('heading').innerText()).replace(/\s+/g, ' ').trim() === 'Photos in build log and posts 4', `post-photos heading: ${await pp.getByRole('heading').innerText()}`);
      const ppLinks = pp.locator('a.lf-wf__thumb');
      expect(await ppLinks.count() === 4, `post-photos has ${await ppLinks.count()} photos, expected 4 (a pdf is left out)`);
      expect(await pp.locator(`a.lf-wf__thumb[href="/studio/posts/${draft}"]`).count() === 1 && await pp.locator(`a.lf-wf__thumb[href="/studio/posts/${log}"]`).count() === 2 && await pp.locator(`a.lf-wf__thumb[href="/studio/posts/${showcase}"]`).count() === 1, 'the photos do not link to their own post editors');
      const draftThumb = pp.locator('li').filter({ has: p.locator(`a.lf-wf__thumb[href="/studio/posts/${draft}"]`) });
      expect((await draftThumb.innerText()).includes('Draft'), `the draft post's photo has no Draft chip: ${await draftThumb.innerText()}`);
      const logThumb = pp.locator('li').filter({ has: p.locator(`a.lf-wf__thumb[href="/studio/posts/${log}"]`) }).first();
      expect(!(await logThumb.innerText()).includes('Draft') && (await logThumb.locator('a.lf-wf__thumb').getAttribute('aria-label')).startsWith('Build Log'), 'a published post photo is marked as a draft or not named Build Log');
      await shot(p, 'post-photos'); await axe(p, 'Photos tab with post photos (dark)');
      await p.goto(photosTab, { waitUntil: 'networkidle' }); await pp.waitFor();
      await pp.locator(`a.lf-wf__thumb[href="/studio/posts/${draft}"]`).click(); await p.waitForURL(`**/studio/posts/${draft}`);
      await p.goto(`${base}/studio/projects/${B}?tab=showcase&section=photos`, { waitUntil: 'networkidle' }); await noTour(p);
      expect(await p.getByTestId('post-photos').count() === 0, 'the collection is drawn for a work with no post photos');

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

      // ── 한국어 · 일본어: 탭 이름 · 필터 라디오와 개수 · 방문자 요약 · 칩 · 상태 · 빈 상태가 영어로 남지 않는다
      for (const [lang, expectTab, expectCounts, expectVisitors, expectEmpty] of [
        ['ko', '기록·게시물', '전체 5 | 사진 2 | 제작 기록 1 | 게시물 2 | 초안 1', '작품을 공개하면 4개 · 안 보이는 것 1개(초안, 나만 보기, 숨김)', '아직 비어 있음'],
        ['ja', '記録・投稿', 'すべて 5 | 写真 2 | 制作記録 1 | 投稿 2 | 下書き 1', '作品を公開すると 4件 · 非表示 1件(下書き・自分のみ・非表示)', null],
      ]) {
        const k = await open('light', 1440, lang);
        await k.goto(`${base}/studio/projects/${A}?tab=feed`, { waitUntil: 'networkidle' }); await noTour(k);
        await k.getByTestId('work-feed').waitFor();
        await k.getByRole('tab', { name: new RegExp(`^${expectTab}`) }).waitFor();
        await anyGroup(k).waitFor();
        expect(await countsOf(k) === expectCounts, `${lang} filter counts: ${await countsOf(k)}`);
        expect((await k.getByTestId('work-feed-visitors').innerText()).trim() === expectVisitors, `${lang} visitors line: ${await k.getByTestId('work-feed-visitors').innerText()}`);
        const text = await k.getByTestId('work-feed').innerText();
        for (const en of ['Not published yet', 'Shows on the work page', 'Filter the list', 'after you publish', 'not shown', 'Build Log', 'Drafts', 'Write a build log entry', 'Add photos']) expect(!text.includes(en), `${lang}: “${en}” stays in English`);
        expect(await filterGroup(k).count() === 0 && !!(await anyGroup(k).getAttribute('aria-label')), `${lang}: the filter radiogroup name “Filter the list” stays in English`);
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
