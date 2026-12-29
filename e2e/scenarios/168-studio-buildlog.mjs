// 작품 화면 개요 탭의 "제작 기록" 카드 (D23 FT-BL-A1 · A2 · AM1 · AM2): 기본 정보 아래 왼쪽 열 · progress 글만 센다(전시 · 일반 글은 빼고, 초안 · 나만 보기는 센다) · 최근 3개(TBD) ·
// 기록이 있으면 쓰기는 보조 단추, 빈 상태에서는 주 단추 · 쓰기 → 작품이 골라진 글쓰기 화면 · 모두 보기 → 이 작품의 progress 글 목록 · 줄을 누르면 글 편집 · 휴대폰 390px 전체 폭 단추 ·
// axe 라이트/다크 · 가로 넘침 없음 · 누르는 칸 44px(휴대폰 단추 48). 이 시나리오만의 새 계정(e2e-*@lefa.local)
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { AxeBuilder } from '@axe-core/playwright';

export default {
  name: 'Work overview Build Log card: below Basics, progress posts only with the right count, write button by state, write and See all go to the right addresses, 390px full-width buttons, no sideways scroll, 44px targets, axe light and dark',
  tags: ['studio', 'a11y', 'mobile'],
  async run({ b, base, expect, ready, artifacts }) {
    const RUN = Date.now().toString(36);
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const cookie = randomBytes(24).toString('base64url');
    const userId = sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-buildlog-${RUN}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Build Log Tester', 'e2e_bl_${RUN}' from u returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from pr returning user_id)
      select user_id from s`);
    const perms = '{"viewModel":"everyone","viewParts":"everyone","sourceFile":"not_shared","allowDownloads":false,"allowComments":true,"allow3dComments":true,"license":"All rights reserved"}';
    const work = (title, status) => sqlRun(`insert into projects (owner_id, slug, title, status, kind, permissions) values ('${userId}', 'e2e-bl-${RUN}-${title.toLowerCase().replace(/\W+/g, '-')}', '${title}', '${status}', 'showcase', '${perms}') returning id`);
    const post = (projectId, kind, body, visibility, minutesAgo) => sqlRun(`insert into posts (author_id, project_id, kind, body, visibility, created_at) values ('${userId}', '${projectId}', '${kind}', '${body}', '${visibility}', now() - interval '${minutesAgo} minutes') returning id`);
    const A = work(`Build Log Elephant ${RUN}`, 'published'); const B = work(`Build Log Empty ${RUN}`, 'draft');
    // A: progress 5 (공개 3 · 초안 1 · 나만 보기 1) + 전시 1 + 일반 1 — 카드는 5를 센다
    const ids = [post(A, 'progress', 'Trunk gears finally move', 'draft', 2), post(A, 'progress', 'Engine room roof opens', 'public', 4000), post(A, 'progress', 'Legs done, now the trunk', 'public', 10000),
      post(A, 'progress', 'First sketch of the frame', 'private', 20000), post(A, 'progress', 'Parts sorted by color', 'public', 30000)];
    post(A, 'showcase', 'Finished elephant', 'public', 1); post(A, 'general', 'A question about tusks', 'public', 1);

    const bad = []; const ctxs = [];
    const open = async (scheme, width) => {
      const phone = width < 500;
      const c = await b.newContext({ viewport: { width, height: phone ? 844 : 1000 }, colorScheme: scheme, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
      await c.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: scheme, url: base }]);
      ctxs.push(c);
      const pg = ready(await c.newPage()); pg.on('pageerror', (e) => bad.push(`pageerror: ${e.message}`)); return pg;
    };
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') { await settle(page); await page.screenshot({ path: `${artifacts}/168-${n}.png`, fullPage: true }); } };
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) bad.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const noSideways = async (page, label) => { const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 1) bad.push(`${label}: the page scrolls sideways by ${over}px`); };
    // 카드 안의 누르는 것 (보이는 것만): 단추 · 링크는 min 높이, 줄은 그보다 크다
    const targets = async (page, label, min) => {
      await settle(page);
      const list = await page.evaluate((m) => [...document.querySelectorAll('[data-testid=build-log-card] :is(a[href], button)')].filter((el) => el.offsetParent)
        .map((el) => { const r = el.getBoundingClientRect(); return { s: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30), w: Math.round(r.width), h: Math.round(r.height), min: m }; }).filter((x) => x.h < x.min || x.w < 44), min);
      if (list.length) bad.push(`${label}: targets under ${min}px: ${list.map((x) => `“${x.s}” ${x.w}×${x.h}`).join(', ')}`);
    };
    const noTour = async (page) => { const w = page.getByRole('dialog', { name: 'Studio tutorial' }); if (await w.isVisible().catch(() => false)) { await w.getByRole('button', { name: 'Stop tutorial' }).click(); await w.waitFor({ state: 'detached' }); } };
    const edit = (page, id, scheme) => page.goto(`${base}/studio/projects/${id}`, { waitUntil: 'networkidle' }).then(() => noTour(page)).then(() => page.getByRole('tab', { name: 'Overview' }).waitFor());

    try {
      // ── 큰 화면 (다크) · 기록이 있는 작품 (FT-BL-A1)
      const p = await open('dark', 1440);
      await edit(p, A);
      const card = p.getByTestId('build-log-card');
      await card.waitFor();
      expect(await card.getByRole('heading', { level: 2 }).innerText() === 'Build Log · 5', `the heading is not “Build Log · 5”: ${await card.getByRole('heading', { level: 2 }).innerText()}`);
      await card.getByText('Progress posts linked to this work. Published ones show on its page.').waitFor();
      const rows = card.getByRole('list', { name: 'Build Log entries' }).getByRole('listitem');
      expect(await rows.count() === 3, `the card does not show 3 entries: ${await rows.count()}`);
      const titles = (await rows.locator('b').allInnerTexts()).map((s) => s.trim());
      expect(titles.join(' | ') === 'Trunk gears finally move | Engine room roof opens | Legs done, now the trunk', `entries are not the newest 3: ${titles.join(' | ')}`);
      expect((await rows.first().innerText()).includes('Draft') && (await rows.nth(1).innerText()).includes('Published'), 'the status tags are wrong (Draft first, then Published)');
      // 자리: 기본 정보 바로 아래 · 왼쪽 열 (오른쪽 300px 열이 아니다) · Instructions 위
      const box = (loc) => loc.boundingBox();
      const basics = await box(p.getByRole('region', { name: 'Basics' })); const cb = await box(card); const instr = await box(p.getByRole('region', { name: 'Instructions' }));
      // 작업실은 그 사이에 "Photos · 3D" 카드가 하나 있다
      const above = process.env.E2E_CREATOR_SPACE === '0' ? basics : await box(p.getByRole('region', { name: /^(Photos · 3D|Start with)$/ }));
      expect(above.y >= basics.y - 1 && cb.y >= above.y + above.height - 1 && cb.y - (above.y + above.height) < 40, `the card is not right below the card above it (gap ${Math.round(cb.y - (above.y + above.height))}px)`);
      expect(Math.abs(cb.x - basics.x) < 2 && Math.abs(cb.width - basics.width) < 2, 'the card is not in the same column as Basics');
      expect(instr.y >= cb.y + cb.height - 1, 'the card is not above Instructions');
      // 버튼 위계: 기록이 있으면 보조 단추
      const write = card.getByRole('link', { name: 'Write a build log entry' });
      expect(await write.getAttribute('data-variant') === 'secondary', 'with entries “Write a build log entry” is not the secondary button');
      expect(await write.getAttribute('href') === `/studio/posts/new?project=${A}`, `the write button goes to ${await write.getAttribute('href')}`);
      expect(await card.getByRole('link', { name: 'See all' }).getAttribute('href') === `/studio/posts?project=${A}&type=progress`, 'See all goes to the wrong address');
      await targets(p, 'desktop card', 44);
      await shot(p, 'desktop-dark'); await axe(p, 'work overview with Build Log (dark)'); await noSideways(p, 'work overview (desktop)');

      // 쓰기 → 작품이 골라진 글쓰기 화면
      await write.click(); await p.waitForURL(/\/studio\/posts\/new\?project=/);
      await p.locator('select[name=projectId]').waitFor();
      expect(await p.locator('select[name=projectId]').inputValue() === A, 'the new post does not start with this work selected');
      // 모두 보기 → 이 작품의 진행 게시물만 (다섯, 전시 · 일반 글은 없다)
      await edit(p, A);
      await card.getByRole('link', { name: 'See all' }).click(); await p.waitForURL(/\/studio\/posts\?project=/);
      await p.locator('table.lf-sp__table tbody tr').first().waitFor();
      expect(await p.locator('table.lf-sp__table tbody tr').count() === 5, `See all does not list the 5 progress posts: ${await p.locator('table.lf-sp__table tbody tr').count()}`);
      expect(!(await p.locator('table.lf-sp__table').innerText()).includes('Finished elephant'), 'See all lists a showcase post');
      // 줄을 누르면 그 글의 편집 화면
      await edit(p, A);
      await card.getByRole('link', { name: /Engine room roof opens/ }).click(); await p.waitForURL(`**/studio/posts/${ids[1]}`);

      // 새 글을 쓰고 오면 카드가 늘어 있다 (화면을 다시 열어서)
      const added = post(A, 'progress', 'Added by the e2e run', 'public', 0);
      await edit(p, A);
      expect(await card.getByRole('heading', { level: 2 }).innerText() === 'Build Log · 6', 'the count did not follow the new entry');
      expect((await rows.first().innerText()).includes('Added by the e2e run'), 'the newest entry is not first');
      sqlRun(`delete from posts where id = '${added}'`);

      // ── 빈 상태 (FT-BL-A2): 초안 작품에서도 보인다 · 유일한 주 단추
      await edit(p, B);
      await card.waitFor();
      await card.getByRole('heading', { name: 'No build log yet' }).waitFor();
      expect(await card.getByRole('heading', { level: 2 }).innerText() === 'Build Log', 'the empty card heading is not “Build Log”');
      await card.getByText('Post as you build. Photos and notes you publish show on the work page.').waitFor();
      const first = card.getByRole('link', { name: 'Write a build log entry' });
      expect(await first.getAttribute('data-variant') === 'primary', 'the empty state button is not the primary one');
      expect(await card.getByRole('link', { name: 'See all' }).count() === 0, 'the empty state shows See all');
      await targets(p, 'desktop empty card', 44);
      await shot(p, 'desktop-empty-dark'); await axe(p, 'work overview empty Build Log (dark)');
      await first.click(); await p.waitForURL(/\/studio\/posts\/new\?project=/);
      expect(await p.locator('select[name=projectId]').inputValue() === B, 'the empty state button does not preselect this work');

      // ── 큰 화면 (라이트)
      const l = await open('light', 1440);
      await edit(l, A); await l.getByTestId('build-log-card').waitFor();
      await shot(l, 'desktop-light'); await axe(l, 'work overview with Build Log (light)');
      await edit(l, B); await l.getByTestId('build-log-card').getByRole('heading', { name: 'No build log yet' }).waitFor();
      await shot(l, 'desktop-empty-light'); await axe(l, 'work overview empty Build Log (light)');

      // ── 휴대폰 390px (FT-BL-AM1 · AM2): 한 열 · 전체 폭 단추 48px · "See all · 5" · 가로 넘침 없음
      for (const scheme of ['dark', 'light']) {
        const m = await open(scheme, 390);
        await edit(m, A);
        const mc = m.getByTestId('build-log-card'); await mc.waitFor();
        const wide = mc.getByRole('link', { name: 'Write a build log entry' }); const all = mc.getByRole('link', { name: /See all/ });
        expect((await all.innerText()).trim() === 'See all · 5', `the phone See all label is “${(await all.innerText()).trim()}”`);
        const cw = (await mc.boundingBox()).width; const ww = (await wide.boundingBox()).width;
        expect(ww > cw - 40, `the phone write button is not full width (${Math.round(ww)} of ${Math.round(cw)})`);
        const cy = (await mc.boundingBox()).y; const by = await m.getByRole('region', { name: 'Basics' }).boundingBox();
        expect(cy > by.y, 'the phone card is above Basics');
        await targets(m, `phone card (${scheme})`, 44);
        const btnH = await wide.evaluate((el) => el.getBoundingClientRect().height); expect(btnH >= 47.5, `the phone write button is ${btnH}px (want 48)`);
        await noSideways(m, `phone overview (${scheme})`); await shot(m, `phone-${scheme}`); await axe(m, `phone work overview (${scheme})`);
        await edit(m, B);
        await m.getByTestId('build-log-card').getByRole('heading', { name: 'No build log yet' }).waitFor();
        const eb = m.getByTestId('build-log-card').getByRole('link', { name: 'Write a build log entry' });
        expect(await eb.evaluate((el) => el.getBoundingClientRect().height) >= 47.5, 'the phone empty button is under 48px');
        await noSideways(m, `phone empty overview (${scheme})`); await shot(m, `phone-empty-${scheme}`); await axe(m, `phone empty work overview (${scheme})`);
      }

      expect(!bad.length, `Build Log card problems:\n${bad.join('\n')}`);
    } finally {
      for (const c of ctxs) await c.close();
      sqlRun(`delete from users where id = '${userId}'`);
    }
  },
};
