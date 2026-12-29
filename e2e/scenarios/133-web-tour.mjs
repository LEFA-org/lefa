// 웹 투어 (Media Lab v3.1 R05 · S02 · V01, MEDIA_LAB_V2): 작업 화면에서 작품에 넣기 → 게시 전에는 공개 화면에 없다 → 게시 → 비로그인 관람(전체 → 다음 → 키보드 → Esc, 설명은 누르지 않아도 읽힌다,
// 사진은 공개용 사본) → 390px에서는 화면 전체 대화상자(가로 스크롤 없음 · 버튼 44px) → 작업을 고치면 "게시된 버전과 다름" → 바꾸기 → 게시 해제(확인 창) → 사라진다. axe(라이트 · 다크).
// 관람 포인트 편집 화면은 따로라 작업 · 포인트는 DB에 직접 심는다. 시드 계정(sana)의 공개 작품을 쓰고 끝나면 지운다
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';

export default {
  name: 'Web tour: add to a work, nothing public before publishing, visitor tour with keyboard and phone full screen, different-from-published, replace, unpublish, axe',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const [userId, workId, mediaId, key] = sql(`select u.id, p.id, m.id, m.storage_key from users u join projects p on p.owner_id = u.id and p.status = 'published' and p.visibility = 'public' and p.origin is null
      join project_media_published pm on pm.project_id = p.id join media m on m.id = pm.media_id and m.kind = 'image' where u.email = 'sana@lefa.local' order by p.title, pm.position limit 1`).split('|');
    expect(key, 'the seeded account has no published work with a photo');
    const mp = sql(`insert into media_projects (owner_id, title, template, source_kind, work_id) values ('${userId}', 'E2E tour', 'blank', 'photos', '${workId}') returning id`);
    const asset = sql(`insert into media_project_assets (project_id, kind, name, media_id, status) values ('${mp}', 'image', 'tour.jpg', '${mediaId}', 'ready') returning id`);
    const point = (id, title, cx) => ({ id, title, description: `About ${title}`, source: { kind: 'photo', fileId: asset, cx, cy: 0.5, zoom: 2 } });
    const snapshot = (points) => sql(`update media_projects set snapshot = '${JSON.stringify({ viewpoints: points })}'::jsonb, updated_at = now() where id = '${mp}'`);
    snapshot([point('a', 'Left side', 0.3), point('b', 'Right side', 0.7)]);

    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label, include) => {
      await page.waitForTimeout(500); // 색 구성을 바꾸면 단추의 색 전환이 조금 늦게 시작한다
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).include(include).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    /** 390px: 가로 스크롤 없음 + 그 칸의 누르는 것은 44px 이상 */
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
    const open = async (opts = {}) => { const c = await b.newContext({ viewport: { width: 1440, height: 900 }, ...opts }); return ready(await c.newPage()); };
    const login = async (page) => {
      await page.goto(`${base}/login`); await page.fill('input[name=email]', 'sana@lefa.local'); await page.fill('input[name=password]', 'lefa-demo-1');
      await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('button[type=submit]')]);
    };
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/133-${n}.png`, fullPage: true }); };

    const owner = await open({ colorScheme: 'dark' }); await login(owner);
    const anon = await open({ colorScheme: 'light' });
    const tour = (page) => page.getByTestId('web-tour');
    const visit = async (page) => { await page.goto(`${base}/projects/${workId}`); await page.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 20000 }); };
    try {
      await owner.goto(`${base}/studio/media/projects/${mp}`);
      await owner.getByRole('button', { name: 'Put a web tour on the work' }).click();
      await owner.waitForURL((u) => u.pathname === `/studio/projects/${workId}/tour`);
      await owner.getByRole('heading', { level: 1, name: 'Check before you publish' }).waitFor();
      await visit(anon);
      expect((await tour(anon).count()) === 0, 'a tour shows before publishing');
      await axe(owner, 'preview dark', '.lf-wtpub'); await shot(owner, 'preview');

      await owner.getByRole('button', { name: 'Publish tour' }).click();
      await owner.getByRole('button', { name: 'Unpublish', exact: true }).waitFor({ timeout: 20000 });

      // 비로그인 관람 (데스크톱)
      await visit(anon);
      await tour(anon).getByRole('heading', { name: 'Tour of this work' }).waitFor();
      await tour(anon).getByText('About Right side').waitFor();
      const src = await tour(anon).locator('.lf-wtour__img').getAttribute('src');
      expect(src.includes('/tour-') && !src.includes(key), `the public photo is not a tour copy: ${src}`);
      await axe(anon, 'public light (closed)', '[data-testid="web-tour"]');
      await tour(anon).getByRole('button', { name: 'Start tour' }).click();
      const current = () => tour(anon).locator('[aria-current="step"] b').innerText();
      expect((await current()) === 'Whole view', 'the tour does not start at the whole view');
      await tour(anon).getByRole('button', { name: 'Next', exact: true }).click();
      expect((await current()) === 'Left side', 'Next did not go to the first point');
      await anon.keyboard.press('ArrowRight');
      expect((await current()) === 'Right side', 'the right arrow did not move on');
      await axe(anon, 'public light (open)', '[data-testid="web-tour"]'); await shot(anon, 'public');
      await anon.emulateMedia({ colorScheme: 'dark' }); await visit(anon); await tour(anon).getByRole('button', { name: 'Start tour' }).click(); await axe(anon, 'public dark', '[data-testid="web-tour"]');
      await anon.keyboard.press('Escape');
      await tour(anon).getByRole('button', { name: 'Start tour' }).waitFor();

      // 전시관의 '관람 시작 장면' → 작품 화면이 그 포인트를 연 채로 뜬다 (창작자 공간)
      if (process.env.E2E_CREATOR_SPACE !== '0') {
        const handle = sql(`select handle from profiles where user_id = '${userId}'`);
        const content = JSON.stringify({ startPoint: { projectId: workId, viewpointId: 'b' } });
        sql(`insert into portfolios (user_id, draft, published, published_at) values ('${userId}', '${content}'::jsonb, '${content}'::jsonb, now())`);
        await anon.goto(`${base}/@${handle}`, { waitUntil: 'networkidle' });
        await anon.getByRole('link', { name: 'Start here' }).click();
        await anon.waitForURL((u) => u.pathname === `/projects/${workId}` && u.searchParams.get('point') === 'b');
        await tour(anon).locator('[aria-current="step"]').waitFor();
        expect((await current()) === 'Right side', 'the starting point did not open');
        sql(`delete from portfolios where user_id = '${userId}'`);
      }

      // 휴대폰: 화면 전체 대화상자
      const phone = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'light' });
      await visit(phone); await tour(phone).scrollIntoViewIfNeeded();
      await phoneOk(phone, '[data-testid="web-tour"]', 'phone closed');
      const y = await phone.evaluate(() => window.scrollY);
      await tour(phone).getByRole('button', { name: 'Start tour' }).click();
      const dialog = phone.getByRole('dialog', { name: 'Tour of this work' });
      await dialog.getByRole('button', { name: 'Next', exact: true }).click();
      await phoneOk(phone, '.lf-wtour-full', 'phone open');
      await axe(phone, 'phone dialog', '.lf-wtour-full'); await shot(phone, 'phone');
      await dialog.getByRole('button', { name: 'Close tour' }).click();
      await phone.waitForFunction((v) => !document.querySelector('.lf-wtour-full') && Math.abs(window.scrollY - v) < 2, y);

      // 작업을 고쳐도 게시본은 그대로, 주인에게는 "다름"
      snapshot([point('a', 'Left side', 0.3), point('b', 'Right side', 0.7), point('c', 'Top', 0.5)]);
      await visit(anon);
      expect((await tour(anon).getByText('About Top').count()) === 0, 'an unpublished change is public');
      await owner.reload();
      await owner.getByText('Different from the published version').waitFor();
      await owner.getByTestId('tour-version-new').getByText('Newly added').waitFor();
      await owner.emulateMedia({ colorScheme: 'light' }); await axe(owner, 'differs light', '.lf-wtpub');
      await owner.emulateMedia({ colorScheme: 'dark' }); await axe(owner, 'differs dark', '.lf-wtpub'); await shot(owner, 'differs');
      await owner.setViewportSize({ width: 390, height: 844 }); await phoneOk(owner, '.lf-wtpub', 'phone differs'); await owner.setViewportSize({ width: 1440, height: 900 });
      await owner.getByRole('button', { name: 'Replace published version' }).click();
      await owner.getByTestId('tour-diff').waitFor({ state: 'detached', timeout: 20000 });
      await visit(anon);
      await tour(anon).getByText('About Top').waitFor();

      // 게시 해제 (확인 창)
      await owner.getByRole('button', { name: 'Unpublish', exact: true }).click();
      const confirm = owner.getByRole('dialog', { name: 'Unpublish this web tour?' });
      await confirm.getByRole('button', { name: 'Unpublish', exact: true }).click();
      await owner.getByRole('heading', { level: 1, name: 'Check before you publish' }).waitFor({ timeout: 20000 });
      await owner.setViewportSize({ width: 390, height: 844 }); await phoneOk(owner, '.lf-wtpub', 'phone preview'); await shot(owner, 'phone-preview');
      await visit(anon);
      expect((await tour(anon).count()) === 0, 'the tour is still public after unpublishing');
      expect(!a11y.length, a11y.join('\n'));
    } finally {
      sql(`delete from portfolios where user_id = '${userId}'; delete from web_tours where work_id = '${workId}'; delete from media_projects where id = '${mp}'`);
    }
  },
};
