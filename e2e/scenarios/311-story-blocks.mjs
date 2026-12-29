// 전시 구성의 투어 블록 · 설계와 실물 (시안 6-2 · 6-3 · 6-9 · 6-11, CREATOR_SPACE_ENABLED): 블록 추가 · 옮기기 · 숨기기 → 쪽별 사진 · 구도 · 설명 → 게시 →
// 방문자에게 고른 자리의 투어(웹 투어 · 3D 둘러보기)와 비교 · 390px · axe. 투어 블록이 없으면 본문 아래에 예전처럼. 비공개 3D는 칸에 나오지 않는다.
// 시드 계정의 3D · 사진이 있는 공개 작품에 웹 투어를 SQL로 게시해 쓰고, 끝나면 되돌린다
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';

export default {
  name: 'Story blocks: tour block (web tour + 3D, move, hide) and design/real with framing and text per side, visitor page, phone, axe',
  tags: ['creator', 'studio', 'a11y', 'mobile'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_CREATOR_SPACE === '0') return;
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const [workId, email, ownerId, perms] = sql(`select p.id, u.email, u.id, p.permissions::text from users u join projects p on p.owner_id = u.id and p.status = 'published' and p.visibility = 'public' and p.hidden_at is null
      join revisions r on r.id = p.current_revision_id and r.status = 'ready' and r.capabilities->>'view3d' = 'true'
      where u.email in ('mira@lefa.local', 'theo@lefa.local', 'jun@lefa.local', 'sana@lefa.local', 'noah@lefa.local', 'alex@lefa.local', 'samples@lefa.local') and not exists (select 1 from web_tours w where w.work_id = p.id) and not exists (select 1 from work_stories s where s.work_id = p.id) order by p.title limit 1`).split('|');
    expect(workId, 'the seed has no public work with a 3D model');
    const photoKey = sql(`select m.storage_key from projects p join media m on m.id = p.cover_media_id where p.title = 'Steampunk Elephant' limit 1`);
    const open = async (opts = {}) => { const c = await b.newContext({ viewport: { width: 1440, height: 900 }, ...opts }); return ready(await c.newPage()); };
    const login = async (page) => {
      await page.goto(`${base}/login`); await page.fill('input[name=email]', email); await page.fill('input[name=password]', 'lefa-demo-1');
      await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('button[type=submit]')]);
    };
    const a11y = []; let mediaId;
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label, include) => {
      await page.waitForTimeout(500); await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).include(include).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const phoneOk = async (page, root, label) => {
      await page.waitForTimeout(500); await settle(page);
      const r = await page.evaluate((sel) => ({
        over: document.documentElement.scrollWidth - window.innerWidth,
        small: [...document.querySelectorAll(sel)].flatMap((el) => [...el.querySelectorAll('button, a[href], select, [role="radio"], [role="tab"]')]).map((el) => ({ box: el.getBoundingClientRect(), text: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30) }))
          .filter((x) => x.box.width > 0 && (x.box.width < 43.5 || x.box.height < 43.5)).map((x) => `${x.text} ${Math.round(x.box.width)}×${Math.round(x.box.height)}`),
      }), root);
      expect(r.over <= 0, `${label}: horizontal scroll of ${r.over}px`);
      expect(!r.small.length, `${label}: small targets ${r.small.join(', ')}`);
    };
    const shot = async (page, n, full = true) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/311-${n}.png`, fullPage: full }); };
    const editor = `${base}/studio/projects/${workId}/story`;
    const stored = () => sql(`select draft::text from work_stories where work_id = '${workId}'`);
    const saved = async (check, what) => { for (let i = 0; i < 60; i++) { const s = stored(); if (s && check(JSON.parse(s))) return; await new Promise((r) => setTimeout(r, 250)); } throw new Error(`not saved: ${what} — ${stored()}`); };
    const addBlock = async (page, name) => { await page.getByRole('button', { name: 'Add block' }).click(); await page.getByRole('menuitem', { name }).click(); };
    const publish = async (page) => {
      await page.getByRole('button', { name: 'Check before publishing' }).click();
      await page.getByRole('heading', { level: 1, name: 'Check before publishing' }).waitFor();
      await page.getByRole('button', { name: 'Replace with the changes' }).click();
      await page.getByRole('heading', { level: 2, name: 'What changed: 0' }).waitFor();
    };

    try {
      const owner = await open({ colorScheme: 'dark' }); await login(owner);
      const anon = await open({ colorScheme: 'light' });

      await owner.goto(editor);
      await owner.getByRole('heading', { level: 1, name: 'Story' }).waitFor();
      await addBlock(owner, 'Artist’s words');
      await owner.getByRole('textbox', { name: /^Your words/ }).fill('I watched elephants walk for a long time.');
      await addBlock(owner, 'Design and real build');
      for (const [i, side] of [[0, 'First design'], [1, 'Finished build']]) {
        await owner.getByRole('button', { name: `Choose photo: ${side}` }).click();
        if (!i) {
          const bytes = await (await owner.request.get(`${base}/files/${photoKey}`)).body();
          await owner.getByTestId('story-upload').first().setInputFiles({ name: 'elephant.jpg', mimeType: 'image/jpeg', buffer: bytes });
        } else await owner.getByRole('dialog').getByRole('button', { name: 'Photo 1' }).click();
        await owner.getByRole('button', { name: `Change photo: ${side}` }).waitFor();
        await owner.getByRole('textbox', { name: `Description: ${side}` }).fill(i ? 'The chain made it soft.' : 'I drew it as a stiff joint.');
      }
      // 구도: 확대 두 번 + 끌기 + 화살표 키. 다른 쪽은 처음 구도 그대로
      await owner.getByRole('button', { name: 'Zoom in: First design' }).click();
      await owner.getByRole('button', { name: 'Zoom in: First design' }).click();
      const frame = owner.getByTestId('compare-frame').first();
      await frame.scrollIntoViewIfNeeded();
      const box = await frame.boundingBox();
      await owner.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await owner.mouse.down();
      await owner.mouse.move(box.x + box.width / 2 + 30, box.y + box.height / 2 + 10, { steps: 5 }); await owner.mouse.up();
      await frame.press('ArrowRight');
      await saved((d) => { const c = d.blocks.find((x) => x.type === 'compare')?.data; return c && c.beforeFocus?.zoom === 1.3 && c.beforeFocus.cx !== 0.5 && !c.afterFocus && c.beforeText && c.afterText; }, 'framing and text per side');
      await owner.getByTestId('story-preview').getByText('The chain made it soft.').waitFor();
      await axe(owner, 'compare editor dark', '.lf-se-story'); await shot(owner, 'editor-compare', false);

      // 게시한 웹 투어가 있는 작품으로 만들고 다시 연다
      mediaId = sql(`select id from media where owner_id = '${ownerId}' and kind = 'image' order by created_at desc limit 1`);
      sql(`insert into web_tours (owner_id, work_id, status, published, published_at, media_ids) values ('${ownerId}', '${workId}', 'published',
        '${JSON.stringify({ hash: 'e2e', images: [{ source: mediaId, media: mediaId }], points: [
          { id: 'e2e-trunk', title: 'Chain trunk', description: 'The links bend both ways.', image: 0, focus: { cx: 0.3, cy: 0.5, zoom: 2 } },
          { id: 'e2e-gears', title: 'Leg gears', description: 'The gears turn with the legs.', image: 0, focus: { cx: 0.6, cy: 0.6, zoom: 2 } }] })}'::jsonb, now(), array['${mediaId}']::uuid[])`);
      await owner.reload(); await owner.getByTestId('story-block').first().waitFor();

      // 투어 블록: 하나만, 화살표로 비교 블록 위로
      await addBlock(owner, 'Tour block');
      await owner.getByRole('heading', { level: 2, name: 'Tour block' }).waitFor();
      await owner.getByRole('button', { name: 'Add block' }).click();
      expect((await owner.getByRole('menuitem', { name: 'Tour block' }).count()) === 0, 'a second tour block can be added');
      await owner.keyboard.press('Escape');
      await owner.getByRole('button', { name: 'Move Tour block up' }).click();
      await saved((d) => d.blocks.map((x) => x.type).join() === 'statement,tour,compare', 'tour block moved');
      await owner.getByTestId('story-preview').getByTestId('story-tour').getByText('1 / 2 · Chain trunk').waitFor();
      await axe(owner, 'tour editor dark', '.lf-se-story'); await shot(owner, 'editor-tour', false);
      await publish(owner);

      // 방문자: 투어는 작가가 둔 자리에 한 번만
      await anon.goto(`${base}/projects/${workId}`);
      const story = anon.locator('.lf-story'); await story.waitFor();
      const order = await story.locator('.lf-story__block').evaluateAll((els) => els.map((e) => e.className.split('--')[1]));
      expect(order.join() === 'statement,tour,compare', `order: ${order}`);
      expect((await anon.getByTestId('web-tour').count()) === 0, 'the tour also shows under the body');
      const tour = anon.getByTestId('story-tour');
      await tour.getByText('2 places, in the order the creator chose.').waitFor();
      await tour.getByRole('button', { name: 'Next' }).click();
      await tour.getByText('The gears turn with the legs.').waitFor();
      await story.locator('.lf-story__compare').getByText('I drew it as a stiff joint.').waitFor();
      const styles = await story.locator('.lf-story__compare img').evaluateAll((els) => els.map((e) => e.style.transform));
      expect(styles[0] === 'scale(1.3)' && !styles[1], `framing: ${styles}`);
      await axe(anon, 'story light', '.lf-story'); await shot(anon, 'story');
      await tour.getByText('Look around in 3D', { exact: true }).click();
      await tour.locator('canvas').waitFor({ timeout: 30000 });
      if (process.env.E2E_SHOTS === '1') { await anon.waitForTimeout(4000); await tour.screenshot({ path: `${artifacts}/311-story-3d.png` }); }
      await axe(anon, 'story 3d', '[data-testid="story-tour"] .lf-tourblock__head');
      await anon.emulateMedia({ colorScheme: 'dark' }); await anon.goto(`${base}/projects/${workId}`); await axe(anon, 'story dark', '.lf-story'); await shot(anon, 'story-dark');

      // 3D를 아무에게도 보이지 않게 한 작품: 3D 둘러보기는 칸에 없다
      sql(`update projects set permissions = jsonb_set(permissions, '{viewModel}', '"nobody"') where id = '${workId}'`);
      await anon.goto(`${base}/projects/${workId}`);
      await anon.getByTestId('story-tour').waitFor();
      expect((await anon.getByTestId('story-tour').getByText('Look around in 3D').count()) === 0, '3D shows although nobody may view the model');
      sql(`update projects set permissions = '${perms}'::jsonb where id = '${workId}'`);

      // 390px
      const phone = await open({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', hasTouch: true, isMobile: true });
      await phone.goto(`${base}/projects/${workId}`); await phone.getByTestId('story-tour').waitFor();
      await phoneOk(phone, '.lf-story__block', 'phone story'); await shot(phone, 'story-phone');
      const phoneOwner = await open({ viewport: { width: 390, height: 844 }, colorScheme: 'light', hasTouch: true, isMobile: true }); await login(phoneOwner);
      await phoneOwner.goto(editor); await phoneOwner.getByTestId('story-block').first().waitFor();
      await shot(phoneOwner, 'editor-list-phone');
      const card = phoneOwner.getByTestId('story-block').filter({ hasText: 'Tour block' });
      await card.locator('button[aria-pressed]').click();
      await card.getByRole('button', { name: 'Tour block settings' }).click();
      await phoneOwner.getByRole('heading', { level: 2, name: 'Tour block' }).waitFor();
      await phoneOk(phoneOwner, '.lf-se-story', 'phone tour panel'); await axe(phoneOwner, 'phone tour panel', '.lf-se-story'); await shot(phoneOwner, 'editor-tour-phone');
      await phoneOwner.goto(editor); await phoneOwner.getByTestId('story-block').first().waitFor();
      const compare = phoneOwner.getByTestId('story-block').filter({ hasText: 'Design and real build' });
      await compare.locator('button[aria-pressed]').click();
      await compare.getByRole('button', { name: 'Edit this block' }).click();
      await phoneOwner.getByTestId('compare-frame').first().waitFor();
      await phoneOk(phoneOwner, '.lf-se-story', 'phone compare panel'); await axe(phoneOwner, 'phone compare panel', '.lf-se-story'); await shot(phoneOwner, 'editor-compare-phone');

      // 숨기면 작품 화면에서 투어가 사라지고(본문 아래에도 없다), 블록을 지우면 예전 자리로
      await owner.goto(editor);
      await owner.getByRole('button', { name: 'Tour block', exact: false }).first().waitFor();
      await owner.getByRole('switch', { name: 'Show Tour block' }).or(owner.getByRole('checkbox', { name: 'Show Tour block' })).first().click({ force: true });
      await saved((d) => d.blocks.find((x) => x.type === 'tour')?.hidden === true, 'tour hidden');
      await publish(owner);
      await anon.goto(`${base}/projects/${workId}`); await anon.locator('.lf-story').waitFor();
      expect((await anon.getByTestId('story-tour').count()) === 0 && (await anon.getByTestId('web-tour').count()) === 0, 'a hidden tour still shows');
      await owner.goto(editor);
      await owner.getByRole('button', { name: 'Delete Tour block' }).click();
      await owner.locator('.lf-confirm .ult-dialog__footer button').last().click();
      await saved((d) => !d.blocks.some((x) => x.type === 'tour'), 'tour block deleted');
      await publish(owner);
      await anon.goto(`${base}/projects/${workId}`); await anon.locator('.lf-story__extras').getByTestId('web-tour').waitFor();
      expect(!a11y.length, `axe: ${a11y.join('\n')}`);
    } finally {
      sql(`update projects set permissions = '${perms}'::jsonb where id = '${workId}'`);
      sql(`delete from work_stories where work_id = '${workId}'`);
      sql(`delete from web_tours where work_id = '${workId}'`);
    }
  },
};
