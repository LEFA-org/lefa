// Studio IA v2 · S3 진입 배선: 만들기 메뉴 넷(New work · Import creations · New post · Media Lab이 켜졌을 때만 Create media) · 새 작품은 사진·3D 탭에 내린다 ·
// 모델 버전 올리기는 Works 머리로(?pick=upload 그대로) · 가져오기 화면에서는 Works가 켜진다 · 사이드바 "Media Lab" · 공개 사이트 계정 메뉴의 Studio(휴대폰 아래 탭은 그대로) ·
// 가져오기 완료의 주 단추(작품 하나 → 그 작품의 사진·3D, 여럿 → 초안 목록, 게시물만 → Posts) · 휴대폰 서랍에 알림 줄이 없다(위 막대의 종 하나) ·
// axe 라이트/다크(애니메이션이 끝난 뒤) · 390px 가로 넘침 없음 · 누르는 칸 44px · 키보드. 꺼진 모습은 E2E_MEDIA_LAB=0으로 이 시나리오를 다시 돌린다. 이 시나리오만의 새 계정(e2e-*@lefa.local)
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { AxeBuilder } from '@axe-core/playwright';
import { createWork, findSmallTargets } from '../lib.mjs';

export default {
  name: 'Studio entry: four Create items (Create media only with Media Lab), new work lands on Showcase, Upload model version in the Works header, Import lights Works, account menu Studio, import-complete main button by outcome, phone drawer without a second bell',
  tags: ['studio', 'import', 'a11y', 'mobile'],
  async run({ b, base, expect, ready, artifacts }) {
    const media = process.env.E2E_MEDIA_LAB !== '0';
    const RUN = Date.now().toString(36);
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const cookie = randomBytes(24).toString('base64url');
    const userId = sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-entry-${RUN}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Entry Tester', 'e2e_entry_${RUN}' from u returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from pr returning user_id)
      select user_id from s`);
    const perms = '{"viewModel":"everyone","viewParts":"everyone","sourceFile":"not_shared","allowDownloads":false,"allowComments":true,"allow3dComments":true,"license":"All rights reserved"}';
    const draft = (title) => sqlRun(`insert into projects (owner_id, slug, title, status, kind, permissions) values ('${userId}', 'e2e-entry-${RUN}-${title.toLowerCase().replace(/\W+/g, '-')}', '${title}', 'draft', 'showcase', '${perms}') returning id`);
    const post = (body) => sqlRun(`insert into posts (author_id, kind, body, visibility) values ('${userId}', 'general', '${body}', 'draft') returning id`);
    /** 끝난 가져오기 하나 (파일에서): 묶음마다 [mode, projectId, postId] */
    const job = (title, groups) => {
      const id = sqlRun(`insert into import_jobs (user_id, source, title, status, step, stats, completed_at) values ('${userId}', 'files', '${title}', 'complete', 'review', '{}', now()) returning id`);
      groups.forEach(([mode, projectId, postId], i) => sqlRun(`insert into import_groups (job_id, title, mode, status, position, project_id, post_id) values ('${id}', '${title} ${i + 1}', '${mode}', 'done', ${i}, ${projectId ? `'${projectId}'` : 'null'}, ${postId ? `'${postId}'` : 'null'})`));
      return id;
    };
    const one = draft(`Imported Rover ${RUN}`);
    const jobs = { single: job('Single', [['project', one, null]]), several: job('Several', [['project', draft(`Imported Castle ${RUN}`), null], ['project', draft(`Imported Ship ${RUN}`), null]]), posts: job('Posts', [['post', null, post('Imported post one')], ['post', null, post('Imported post two')]]) };

    const bad = [];
    const ctxs = [];
    const open = async (scheme, width) => {
      const phone = width < 500;
      const c = await b.newContext({ viewport: { width, height: phone ? 844 : 1000 }, colorScheme: scheme, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
      await c.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: scheme, url: base }]);
      ctxs.push(c);
      const pg = ready(await c.newPage()); pg.on('pageerror', (e) => bad.push(`pageerror: ${e.message}`)); return pg;
    };
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') { await settle(page); await page.screenshot({ path: `${artifacts}/161-${media ? 'on' : 'off'}-${n}.png`, fullPage: true }); } };
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) bad.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const small = async (page, label, scope) => {
      await settle(page);
      const list = (await page.evaluate(findSmallTargets)).filter((s) => !s.inline && (!scope || scope.test(`${s.sel} ${s.name}`)));
      if (list.length) bad.push(`${label}: targets under 44px: ${list.slice(0, 6).map((s) => `${s.sel} "${s.name}" ${s.w}×${s.h}`).join(', ')}`);
    };
    const noSideways = async (page, label) => { const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 1) bad.push(`${label}: the page scrolls sideways by ${over}px`); };
    // 메뉴는 다음 프레임에 첫 항목으로 포커스를 옮긴다 — 기대한 이름이 될 때까지 잠깐 기다린 뒤 읽는다
    const focused = async (page, want) => {
      if (want) await page.waitForFunction((w) => (document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent || '').trim() === w, want, { timeout: 3000 }).catch(() => undefined);
      return page.evaluate(() => (document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent || '').trim());
    };
    // 둘러보기 자동 열기(E2E_TOUR_AUTO=1)로 돌 때는 Studio 첫 방문의 환영 창이 가린다 — 닫고 간다
    const noTour = async (page) => { const w = page.getByRole('dialog', { name: 'Studio tutorial' }); if (await w.isVisible().catch(() => false)) { await w.getByRole('button', { name: 'Stop tutorial' }).click(); await w.waitFor({ state: 'detached' }); } };
    const items = async (menu) => (await menu.getByRole('menuitem').allInnerTexts()).map((s) => s.trim());
    const CREATE = ['New work', 'Import creations', 'New post', ...(media ? ['Create media'] : [])];

    try {
      // ── 큰 화면 (다크)
      const p = await open('dark', 1440);
      await p.goto(`${base}/studio`, { waitUntil: 'networkidle' }); await noTour(p);
      const nav = p.getByRole('navigation', { name: 'Studio' });

      // 1. 만들기 메뉴: 키보드로 연다(↓ → 첫 항목에 포커스) · 넷 · Esc는 단추로 포커스를 돌려준다
      const create = p.getByRole('button', { name: 'Create' }).and(p.locator(':not(.lf-header button, .lf-tabbar button)'));
      const menu = p.getByRole('menu', { name: 'Create' });
      await create.focus(); await p.keyboard.press('ArrowDown'); await menu.waitFor();
      expect((await items(menu)).join(' | ') === CREATE.join(' | '), `the Create menu is not ${CREATE.join(' | ')}: ${(await items(menu)).join(' | ')}`);
      expect(await focused(p, 'New work') === 'New work', `ArrowDown did not focus the first item (${await focused(p)})`);
      await shot(p, 'create-menu'); await axe(p, 'Create menu (dark)');
      await p.keyboard.press('Escape'); await menu.waitFor({ state: 'detached' });
      expect(await create.evaluate((el) => el === document.activeElement), 'Escape did not return the focus to Create');

      // 2. 사이드바: "Media Lab" (켜짐 = 링크, 꺼짐 = Coming soon), Works · Dashboard는 그대로
      if (media) expect(await nav.getByRole('link', { name: 'Media Lab', exact: true }).getAttribute('href') === '/studio/media', 'the sidebar has no “Media Lab” link to /studio/media');
      else expect((await nav.locator('.lf-studio__soon').innerText()).replace(/\s+/g, ' ').trim() === 'Media Lab Coming soon', `the sidebar does not say “Media Lab · Coming soon”: ${await nav.locator('.lf-studio__soon').innerText()}`);
      expect(!(await nav.getByRole('link', { name: 'Media', exact: true }).count()), 'the sidebar still says “Media”');
      if (media) { // Create media → Media Lab의 새 작업
        await create.click(); await menu.waitFor();
        await Promise.all([p.waitForURL(/\/studio\/media\/new/), menu.getByRole('menuitem', { name: 'Create media' }).click()]);
        const lit = await nav.locator('a[href="/studio/media"][aria-current="page"]').waitFor({ timeout: 8000 }).then(() => true, () => false);
        expect(lit, `Media Lab is not lit on ${p.url()}`);
      }

      // 3. New work (키보드: ↓ · Enter) → 새 작품은 사진·3D(Showcase) 탭에 내린다
      await create.focus(); await p.keyboard.press('ArrowDown'); await menu.waitFor(); await focused(p, 'New work');
      await Promise.all([p.waitForURL(/\/studio\/projects\/new$/), p.keyboard.press('Enter')]);
      const work = await createWork(p, { title: `E2E Entry ${RUN}` });
      expect(work.landed === 'showcase', `a new work landed on ?tab=${work.landed}`);
      expect(await p.getByRole('tablist', { name: 'Work sections' }).getByRole('tab', { name: /^Photos/ }).getAttribute('aria-selected') === 'true', 'the Photos tab is not the selected tab');
      expect(await p.getByText('Add photos or a 3D model. It stays a draft until you publish.').count() === 1, 'the “Work created” note has the old text');

      // 4. Works 머리: Upload model version · Import · New work. 모델 버전 올리기는 작품을 고르는 ?pick=upload 그대로
      await p.goto(`${base}/studio/projects`, { waitUntil: 'networkidle' });
      const up = p.getByRole('link', { name: 'Upload model version' });
      expect(await up.getAttribute('href') === '/studio/projects?pick=upload', `Upload model version goes to ${await up.getAttribute('href')}`);
      // 키보드: 머리의 세 단추를 차례로
      await up.focus(); await p.keyboard.press('Tab'); expect(await focused(p, 'Import') === 'Import', `Tab after Upload model version is ${await focused(p)}`);
      await p.keyboard.press('Tab'); expect(await focused(p, 'New work') === 'New work', `Tab after Import is ${await focused(p)}`);
      await axe(p, 'Works (dark)'); await shot(p, 'works');
      await up.click(); await p.waitForURL(/pick=upload/);
      await p.getByText('Pick a work to upload a new model version').waitFor({ timeout: 8000 });
      const row = p.locator('tbody tr', { hasText: `E2E Entry ${RUN}` });
      expect(await row.getByRole('link', { name: 'Upload', exact: true }).getAttribute('href') === `/studio/projects/${work.id}/versions#upload`, 'picking a work does not lead to its version upload');

      // 5. 가져오기 화면에서는 Works가 켜진다 (Import는 늘 보이는 줄이 아니다)
      for (const path of ['/studio/import/new', `/studio/import/${jobs.single}/complete`]) {
        await p.goto(`${base}${path}`, { waitUntil: 'networkidle' });
        const lit = await nav.locator('[aria-current="page"]').allInnerTexts();
        expect(lit.length === 1 && lit[0].trim() === 'Works', `${path}: the lit sidebar item is ${lit.join(' | ') || 'nothing'}`);
      }
      expect(!(await nav.getByRole('link', { name: 'Import', exact: true }).count()), 'the sidebar has an Import row (it should stay at most eight rows)');

      // 6. 가져오기 완료: 주 단추가 결과에 따라 다르다. "Import more creations"는 그대로
      const main = async (page, name, href, label) => {
        const l = page.getByRole('link', { name, exact: true });
        expect(await l.count() === 1, `${label}: no “${name}” button`);
        expect(await l.getAttribute('href') === href && await l.getAttribute('data-variant') === 'primary', `${label}: “${name}” is ${await l.getAttribute('data-variant')} → ${await l.getAttribute('href')}`);
        expect(await page.getByRole('link', { name: 'Import more creations' }).count() === 1, `${label}: Import more creations is gone`);
        for (const other of ['Organize photos', 'See drafts', 'See posts', 'View drafts'].filter((x) => x !== name)) expect(!(await page.getByRole('link', { name: other, exact: true }).count()), `${label}: also shows “${other}”`);
      };
      await main(p, 'Organize photos', `/studio/projects/${one}?tab=showcase`, 'one work'); await axe(p, 'Import complete · one work (dark)'); await shot(p, 'complete-one');
      await Promise.all([p.waitForURL(new RegExp(`/studio/projects/${one}\\?tab=showcase`)), p.getByRole('link', { name: 'Organize photos' }).click()]);
      await p.locator('#se-panel-showcase').waitFor({ state: 'visible', timeout: 8000 });
      await p.goto(`${base}/studio/import/${jobs.several}/complete`, { waitUntil: 'networkidle' });
      await main(p, 'See drafts', '/studio/projects?status=draft', 'several works');
      await p.goto(`${base}/studio/import/${jobs.posts}/complete`, { waitUntil: 'networkidle' });
      await main(p, 'See posts', '/studio/posts', 'posts only');
      await Promise.all([p.waitForURL(/\/studio\/posts$/), p.getByRole('link', { name: 'See posts' }).click()]);
      await axe(p, 'Posts (dark)');

      // 7. 공개 사이트 계정 메뉴: Your profile 다음에 Studio (키보드: Enter로 열고 ↓ · Enter)
      await p.goto(`${base}/explore`, { waitUntil: 'networkidle' });
      const account = p.getByRole('button', { name: 'Account' }); const acct = p.getByRole('menu', { name: 'Account' });
      await account.focus(); await p.keyboard.press('Enter'); await acct.waitFor();
      const ai = await items(acct);
      expect(ai[0] === 'Your profile' && ai[1] === 'Studio', `the account menu starts ${ai.slice(0, 3).join(' | ')}`);
      await axe(p, 'account menu (dark)'); await shot(p, 'account-menu');
      await focused(p, 'Your profile'); await p.keyboard.press('ArrowDown'); expect(await focused(p, 'Studio') === 'Studio', `ArrowDown in the account menu is on ${await focused(p)}`);
      await Promise.all([p.waitForURL(/\/studio$/), p.keyboard.press('Enter')]);

      // ── 라이트: 같은 화면의 axe
      const l = await open('light', 1440);
      await l.goto(`${base}/studio`, { waitUntil: 'networkidle' }); await noTour(l);
      await l.getByRole('button', { name: 'Create' }).and(l.locator(':not(.lf-header button, .lf-tabbar button)')).click(); await l.getByRole('menu', { name: 'Create' }).waitFor(); await axe(l, 'Create menu (light)');
      await l.keyboard.press('Escape');
      for (const [path, label] of [['/studio/projects', 'Works'], ['/studio/posts', 'Posts'], ['/studio/posts/new', 'New post'], [`/studio/import/${jobs.single}/complete`, 'Import complete'], [`/studio/projects/${work.id}?created=1&tab=showcase`, 'new work on Showcase']]) {
        await l.goto(`${base}${path}`, { waitUntil: 'networkidle' }); await axe(l, `${label} (light)`);
      }
      await l.goto(`${base}/explore`, { waitUntil: 'networkidle' });
      await l.getByRole('button', { name: 'Account' }).click(); await l.getByRole('menu', { name: 'Account' }).waitFor(); await axe(l, 'account menu (light)');

      // ── 휴대폰 390px (다크): 위 막대의 종 하나, 서랍에는 알림 줄이 없다 · 배지는 그대로 · 만들기 메뉴 · 가로 넘침 없음 · 44px
      const q = await open('dark', 390);
      await q.goto(`${base}/studio`, { waitUntil: 'networkidle' }); await noTour(q);
      const bar = q.locator('.lf-studio__bar');
      expect(await bar.getByRole('link', { name: 'Notifications' }).isVisible(), 'the phone top bar has no bell');
      await bar.getByRole('button', { name: 'Studio menu' }).click();
      const side = q.locator('#lf-studio-side'); await settle(q);
      expect(!(await side.getByRole('link', { name: /^Notifications/ }).isVisible()), 'the phone drawer still has a Notifications row');
      for (const name of ['Back to Lefa', 'Settings']) expect(await side.getByRole('link', { name }).isVisible(), `the phone drawer lost “${name}”`);
      expect(await side.getByRole('navigation', { name: 'Studio' }).getByRole('link', { name: 'Works', exact: true }).isVisible(), 'the phone drawer has no Works');
      await noSideways(q, 'phone drawer'); await small(q, 'phone drawer'); await axe(q, 'phone drawer (dark)'); await shot(q, 'phone-drawer');
      await side.getByRole('button', { name: 'Create' }).and(side.locator(':not(.lf-header button, .lf-tabbar button)')).click(); const qm = q.getByRole('menu', { name: 'Create' }); await qm.waitFor();
      expect((await items(qm)).join(' | ') === CREATE.join(' | '), `phone Create menu: ${(await items(qm)).join(' | ')}`);
      await small(q, 'phone Create menu', /menuitem/); await axe(q, 'phone Create menu (dark)'); await shot(q, 'phone-create');
      await q.keyboard.press('Escape');
      for (const [path, label] of [['/studio/projects', 'phone Works'], [`/studio/import/${jobs.single}/complete`, 'phone Import complete'], ['/studio/import/new', 'phone Import']]) {
        await q.goto(`${base}${path}`, { waitUntil: 'networkidle' });
        await noSideways(q, label); await small(q, label, /Upload model version|Import|New work|Organize photos|Import more creations/); await shot(q, label.replace(/\W+/g, '-'));
      }
      // 서랍 안에서도 가져오기 화면이면 Works가 켜진다
      await q.locator('.lf-studio__bar').getByRole('button', { name: 'Studio menu' }).click(); await settle(q);
      expect(await side.getByRole('link', { name: 'Works', exact: true }).getAttribute('aria-current') === 'page', 'the phone drawer does not light Works on Import');
      // 공개 사이트 아래 탭은 늘리지 않는다 (넷, Studio 없음)
      await q.goto(`${base}/explore`, { waitUntil: 'networkidle' });
      const tabs = (await q.getByRole('navigation', { name: 'Tabs' }).getByRole('link').allInnerTexts()).map((s) => s.trim());
      expect(tabs.length === 4 && !tabs.includes('Studio'), `the phone tab bar changed: ${tabs.join(' | ')}`);

      expect(!bad.length, `Studio entry problems:\n${bad.join('\n')}`);
    } finally {
      for (const c of ctxs) await c.close();
    }
  },
};
