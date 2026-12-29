// 스토리 시작 흐름 (시안 9-*, CREATOR_SPACE_ENABLED): 처음 게시 직후의 안내 · 작품 화면의 주인만 보는 카드 → 질문 3개(건너뛰기 · 이전,
// 어느 사진에나 지점, 번호는 사진을 통틀어) → 방문자 모습 → 게시 확인을 거친 게시. 다 건너뛰면 아무것도 만들지 않고, 이미 있으면 덮어쓰지 않는다.
// 390px · 터치 44px · axe(라이트 · 다크). 시드 계정 sana의 사진으로 임시 작품 둘을 만들고 지운다
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';

export default {
  name: 'Story start: invite after first publish and owner-only card, three questions with spots on any photo, visitor preview and publish, skip makes nothing, phone, axe',
  tags: ['creator', 'studio', 'a11y', 'mobile'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_CREATOR_SPACE === '0') return;
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const userId = sql(`select id from users where email = 'sana@lefa.local'`);
    const photos = sql(`select m.id from media m where m.owner_id = '${userId}' and m.mime like 'image/%' and m.id in (select pm.media_id from project_media pm join projects p on p.id = pm.project_id where p.owner_id = '${userId}') order by m.id limit 3`).split('\n').filter(Boolean);
    expect(photos.length >= 2, `the seeded account needs two photos, has ${photos.length}`);
    const make = (title) => {
      const id = sql(`insert into projects (owner_id, title, slug, status, visibility, permissions, cover_media_id)
        select '${userId}', '${title}', 'e2e-start-' || gen_random_uuid(), 'draft', 'private', permissions, '${photos[0]}' from projects where owner_id = '${userId}' and status = 'published' limit 1 returning id`);
      photos.forEach((m, i) => sql(`insert into project_media (project_id, media_id, position) values ('${id}', '${m}', ${i})`));
      return id;
    };
    sql(`delete from projects where owner_id = '${userId}' and title like 'E2E start%'`);
    const first = make('E2E start elephant');
    const second = make('E2E start phone');
    sql(`insert into journal_entries (project_id, position, title, made_on, excerpt_text, private_memo) values ('${first}', 0, 'E2E chain trunk', '2026-03-02', 'It bends now', 'E2E secret memo'), ('${first}', 1, 'E2E weak legs', '2026-05-18', '', '')`);
    const draftOf = (id) => JSON.parse(sql(`select coalesce((select draft::text from work_stories where work_id = '${id}'), 'null')`));

    const open = async (opts = {}, login = true) => {
      const c = await b.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
      const page = await ready(await c.newPage());
      if (login) {
        await page.goto(`${base}/login`); await page.fill('input[name=email]', 'sana@lefa.local'); await page.fill('input[name=password]', 'lefa-demo-1');
        await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('button[type=submit]')]);
      }
      return page;
    };
    const a11y = [];
    const settle = async (page) => { await page.waitForTimeout(500); await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined)))); };
    const axe = async (page, label, include) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).include(include).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const phoneOk = async (page, root, label) => {
      await settle(page);
      const r = await page.evaluate((sel) => ({
        over: document.documentElement.scrollWidth - window.innerWidth,
        small: [...document.querySelectorAll(sel)].flatMap((el) => [...el.querySelectorAll('button, a[href], label.ult-choice')]).map((el) => ({ box: el.getBoundingClientRect(), text: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30) }))
          .filter((x) => x.box.width > 0 && (x.box.width < 43.5 || x.box.height < 43.5)).map((x) => `${x.text} ${Math.round(x.box.width)}×${Math.round(x.box.height)}`),
      }), root);
      expect(r.over <= 0, `${label}: horizontal scroll of ${r.over}px`);
      expect(!r.small.length, `${label}: small targets ${r.small.join(', ')}`);
    };
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') { await settle(page); await page.screenshot({ path: `${artifacts}/316-${n}.png` }); } };
    const question = (page, name) => page.getByRole('heading', { level: 1, name });
    const next = (page) => page.getByRole('button', { name: 'Next', exact: true }).click();
    const skip = (page) => page.getByRole('button', { name: 'Skip', exact: true }).click();
    /** 사진의 (x, y) 비율 자리를 누른다 */
    const tap = async (page, x, y) => {
      const aim = page.getByRole('button', { name: 'Add a spot on this photo' });
      await aim.locator('img').evaluate((img) => img.complete || new Promise((r) => { img.onload = r; }));
      const box = await aim.boundingBox();
      await aim.click({ position: { x: box.width * x, y: box.height * y } });
    };

    try {
      // 1. 처음 게시 직후의 안내
      const owner = await open({ colorScheme: 'dark' });
      await owner.goto(`${base}/studio/projects/${first}/publish`);
      await owner.getByRole('tablist').or(owner.getByRole('radiogroup')).first().waitFor();
      await owner.getByText('Public', { exact: true }).first().click();
      const rights = owner.getByRole('checkbox', { name: 'I have the right to share these photos and this model' });
      if (await rights.isEnabled()) await rights.check({ force: true });
      await owner.getByRole('button', { name: 'Publish', exact: true }).click();
      await owner.getByRole('heading', { name: 'Now tell its story' }).waitFor();
      await axe(owner, 'invite dark', '.lf-invite'); await shot(owner, '1-invite');

      // 2. 작품 화면의 카드는 주인에게만
      await owner.goto(`${base}/projects/${first}`);
      const card = owner.getByTestId('story-start-card');
      await card.getByRole('heading', { name: 'No story yet' }).waitFor();
      await axe(owner, 'card dark', '[data-testid=story-start-card]'); await shot(owner, '2-card');
      const anon = await open({}, false);
      await anon.goto(`${base}/projects/${first}`);
      await anon.getByRole('heading', { level: 1, name: 'E2E start elephant' }).waitFor();
      expect(!(await anon.getByTestId('story-start-card').count()), 'a visitor sees the owner’s story card');
      await card.getByRole('link', { name: 'Write the story' }).click();

      // 3. 질문 1
      await question(owner, 'Why did you make it?').waitFor();
      await owner.getByRole('button', { name: 'I wanted to try this technique …' }).click();
      const why = owner.getByRole('textbox', { name: 'Why did you make it?' });
      expect((await why.inputValue()) === 'I wanted to try this technique ', `starter line: "${await why.inputValue()}"`);
      await why.fill('E2E I watched elephants walk.');
      await axe(owner, 'question 1 dark', '.lf-start'); await shot(owner, '3-q1');
      await next(owner);

      // 질문 2: 두 사진에 지점, 번호는 이어진다
      await question(owner, 'Where should people look?').waitFor();
      await tap(owner, 0.25, 0.75);
      await owner.getByRole('textbox', { name: 'Spot 1 name' }).fill('E2E trunk');
      await owner.getByRole('textbox', { name: 'Spot 1 description' }).fill('A chain instead of joints.');
      await owner.getByRole('button', { name: 'Photo 2', exact: true }).click();
      await tap(owner, 0.6, 0.4);
      await owner.getByRole('textbox', { name: 'Spot 2 name' }).fill('E2E gears');
      await owner.getByRole('button', { name: 'Photo 1, spots: 1' }).waitFor();
      await owner.getByRole('button', { name: 'Photo 2, spots: 1' }).waitFor();
      expect(!(await owner.getByRole('button', { name: 'Spot 1', exact: true }).count()), 'the first photo’s spot shows on the second photo');
      await owner.getByRole('button', { name: '1 E2E trunk' }).click();
      await owner.getByRole('button', { name: 'Spot 1', exact: true }).waitFor();
      // 새로 올린 사진에도 찍고, 지우면 번호가 당겨진다
      await owner.getByTestId('story-start-upload').setInputFiles('e2e/fixtures/render-square.png');
      await owner.getByRole('button', { name: `Photo ${photos.length + 1}`, exact: true }).waitFor();
      await tap(owner, 0.5, 0.5);
      await owner.getByRole('button', { name: 'Delete spot 3' }).click();
      await owner.getByRole('button', { name: '2 E2E gears' }).click();
      await axe(owner, 'question 2 dark', '.lf-start'); await shot(owner, '4-q2');
      await next(owner);

      // 질문 3: 이전으로 갔다 와도 답이 남는다
      await question(owner, 'How did you make it?').waitFor();
      await owner.getByRole('button', { name: 'Previous' }).click();
      await owner.getByRole('button', { name: '1 E2E trunk' }).waitFor();
      await next(owner);
      await owner.getByRole('textbox', { name: 'How did you make it?' }).fill('E2E links instead of joints.');
      await owner.getByRole('button', { name: 'Photo 2', exact: true }).click();
      await owner.getByRole('checkbox', { name: /E2E chain trunk/ }).check({ force: true });
      expect(!(await owner.getByText('E2E secret memo').count()), 'a private memo is on screen');
      await axe(owner, 'question 3 dark', '.lf-start'); await shot(owner, '5-q3');
      expect(draftOf(first) === null, 'something was saved before “Make the story”');
      await owner.getByRole('button', { name: 'Make the story' }).click();

      // 4. 결과: 저장만 됐고 게시는 아직
      await question(owner, 'Your story is ready').waitFor();
      const draft = draftOf(first);
      expect(draft.blocks.map((x) => x.type).join() === 'statement,detail,journal', `blocks: ${draft.blocks.map((x) => x.type)}`);
      const points = draft.blocks[1].data.points;
      expect(points.length === 2 && points[0].mediaId !== points[1].mediaId, `spots: ${JSON.stringify(points)}`);
      expect(Math.abs(points[0].focus.cx - 0.25) < 0.03 && Math.abs(points[0].focus.cy - 0.75) < 0.03 && points[0].focus.zoom > 1, `zoom middle is not the tapped place: ${JSON.stringify(points[0].focus)}`);
      const entries = draft.blocks[2].data.entries;
      expect(entries.length === 2 && entries[1].title === 'E2E chain trunk' && !JSON.stringify(draft).includes('secret'), `entries: ${JSON.stringify(entries)}`);
      expect(sql(`select published is null from work_stories where work_id = '${first}'`) === 't', 'the story was published without asking');
      const preview = owner.getByTestId('story-start-preview');
      await preview.getByText('E2E I watched elephants walk.').waitFor();
      await preview.getByRole('img', { name: 'E2E trunk' }).waitFor(); // 대체 설명이 비면 지점 이름
      await axe(owner, 'result dark', '.lf-start'); await shot(owner, '6-result');
      await owner.emulateMedia({ colorScheme: 'light' });
      await axe(owner, 'result light', '.lf-start');

      // 게시는 기존 게시 확인을 거친다
      await owner.getByRole('button', { name: 'Publish', exact: true }).click();
      await owner.waitForURL((u) => u.pathname === `/studio/projects/${first}/publish`);
      await owner.getByRole('button', { name: 'Replace with the changes' }).click();
      await owner.getByText('Visitors now see this version.').waitFor();
      expect(!(await owner.getByRole('heading', { name: 'Now tell its story' }).count()), 'the invite shows although there is a story');
      await anon.goto(`${base}/projects/${first}`);
      await anon.getByText('E2E I watched elephants walk.').waitFor();
      await owner.goto(`${base}/studio/projects/${first}/story/start`);
      await owner.waitForURL((u) => u.pathname === `/studio/projects/${first}/story`);
      await owner.goto(`${base}/projects/${first}`);
      await owner.getByRole('heading', { level: 1, name: 'E2E start elephant' }).waitFor();
      expect(!(await owner.getByTestId('story-start-card').count()), 'the card stays although there is a story');

      // 5. 휴대폰 · 라이트: 다 건너뛰면 아무것도 만들지 않는다
      const phone = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'light' });
      await phone.goto(`${base}/projects/${second}`);
      await phone.getByTestId('story-start-card').waitFor();
      await phoneOk(phone, '[data-testid=story-start-card]', 'phone card'); await axe(phone, 'phone card', '[data-testid=story-start-card]'); await shot(phone, 'phone-card');
      await phone.getByTestId('story-start-card').getByRole('link', { name: 'Write the story' }).click();
      await question(phone, 'Why did you make it?').waitFor();
      await phoneOk(phone, '.lf-start', 'phone question 1'); await axe(phone, 'phone question 1', '.lf-start'); await shot(phone, 'phone-q1');
      await skip(phone); await skip(phone); await skip(phone);
      await phone.waitForURL((u) => u.pathname === `/projects/${second}`);
      expect(draftOf(second) === null, 'skipping everything made a story');

      // 지점 하나만 답해도 디테일 투어만 생긴다
      await phone.getByTestId('story-start-card').getByRole('link', { name: 'Write the story' }).click();
      await question(phone, 'Why did you make it?').waitFor();
      await skip(phone);
      await question(phone, 'Where should people look?').waitFor();
      await tap(phone, 0.5, 0.5);
      await phone.getByRole('textbox', { name: 'Spot 1 name' }).fill('E2E head');
      await phoneOk(phone, '.lf-start', 'phone question 2'); await axe(phone, 'phone question 2', '.lf-start'); await shot(phone, 'phone-q2');
      await next(phone);
      await question(phone, 'How did you make it?').waitFor();
      await phoneOk(phone, '.lf-start', 'phone question 3'); await axe(phone, 'phone question 3', '.lf-start'); await shot(phone, 'phone-q3');
      await skip(phone);
      await phone.getByText('Visitors will see it like this. Only you can see it for now.').waitFor();
      expect(draftOf(second).blocks.map((x) => x.type).join() === 'detail', 'skipped questions made blocks');
      const width = (await phone.getByTestId('story-start-preview').boundingBox()).width;
      expect(width >= 340, `the phone preview is ${width}px wide`);
      await phoneOk(phone, '.lf-start__top, .lf-start__actions', 'phone result'); await axe(phone, 'phone result', '.lf-start'); await shot(phone, 'phone-result');
      await phone.getByRole('link', { name: 'Refine more' }).click();
      await phone.waitForURL((u) => u.pathname === `/studio/projects/${second}/story`);
      expect(!a11y.length, a11y.join('\n'));
    } finally {
      sql(`delete from projects where owner_id = '${userId}' and title like 'E2E start%'`);
    }
  },
};
