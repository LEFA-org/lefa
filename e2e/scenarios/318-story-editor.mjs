// 선택형 3D 스토리의 편집 화면 (CREATOR_SPACE_ENABLED ∧ STORY_3D_ENABLED): 3D 모델 탭에서 장면 저장(D01) · 스토리 블록 연결(D02) ·
// 관람 순서(D03) · 게시 전 확인(D04) · 일지 원문과 다른 발췌 · 삭제 안내(R03) · 저장 실패(R14) · 끊긴 장면 복구 → 방문자의 /show.
// 시드의 Gingerbread House 버전을 빌려 쓰는 임시 작품(samples 계정)을 만들고 끝에 지운다
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';
import { confirmDialog } from '../lib.mjs';

export default {
  name: 'Scene editor: save scenes on the 3D model tab, link them in the story, set the viewing order, choose how 3D is shown, publish and see it on the landing; journal excerpts, save failure, broken scenes, delete impact, phone, axe',
  tags: ['creator', '3d', 'a11y', 'mobile'],
  async run({ b, base, expect, ready, artifacts }) {
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const source = sql(`select p.id from projects p join users u on u.id = p.owner_id where u.email = 'samples@lefa.local' and p.title = 'Gingerbread House'`);
    expect(source, 'the seed has no Gingerbread House sample');
    sql(`delete from projects where slug like 'e2e-edit-%'`);
    const id = sql(`insert into projects (owner_id, title, description, slug, kind, status, visibility, published_at, permissions, rights, showcase, category, tags)
      select owner_id, 'Gingerbread House', 'A gingerbread house with its back open.', 'e2e-edit-' || gen_random_uuid(), 'buildable', 'published', 'public', now(), permissions, rights, showcase, category, '{}' from projects where id = '${source}' returning id`);
    const rev = sql(`insert into revisions (project_id, number, label, source, source_file_key, source_file_name, status, package_key, capabilities, part_count, published_at, camera)
      select '${id}', 1, label, source, source_file_key, source_file_name, status, package_key, capabilities, part_count, now(), camera from revisions where id = (select current_revision_id from projects where id = '${source}') returning id`);
    sql(`update projects set current_revision_id = '${rev}' where id = '${id}'`);
    const draft = (path) => sql(`select draft #>> '{${path}}' from work_stories where work_id = '${id}'`);
    const points = () => Number(sql(`select coalesce(jsonb_array_length(draft->'points'), 0) from work_stories where work_id = '${id}'`) || 0);

    const contexts = [];
    const loops = []; // React의 끝없는 다시 그리기는 콘솔 오류로만 난다
    const open = async (opts = {}, login = false) => {
      const c = await b.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
      contexts.push(c);
      const page = await ready(await c.newPage());
      page.on('pageerror', (e) => { throw new Error(`page error: ${e.message}`); });
      page.on('console', (m) => { if (m.type() === 'error' && m.text().includes('Maximum update depth')) loops.push(page.url()); });
      if (login) {
        await page.goto(`${base}/login`); await page.fill('input[name=email]', 'samples@lefa.local'); await page.fill('input[name=password]', 'lefa-demo-1');
        await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('button[type=submit]')]);
      }
      return page;
    };
    const studio = `${base}/studio/projects/${id}`;
    const model = `${studio}?tab=showcase&section=model`;
    const story = `${studio}/story`;

    const a11y = [];
    const settle = async (page) => {
      await page.waitForTimeout(600);
      await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
    };
    /** 이 일이 만든 화면만 본다 */
    const axe = async (page, label, include) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).include(include).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const phoneOk = async (page, label, scope) => {
      await settle(page);
      const r = await page.evaluate((scope) => ({
        over: document.documentElement.scrollWidth - window.innerWidth,
        // 라디오 · 체크박스는 감싼 label이 누르는 곳이다
        small: [...document.querySelectorAll(scope)].flatMap((root) => [...root.querySelectorAll('button, a[href], select, input:not([type=hidden]), textarea')])
          .filter((el) => { const s = getComputedStyle(el); return s.visibility !== 'hidden' && s.display !== 'none'; })
          .map((el) => (el.matches('input[type=radio], input[type=checkbox]') ? el.closest('label') ?? el : el))
          .map((el) => ({ box: el.getBoundingClientRect(), text: (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 30) }))
          .filter((x) => x.box.width > 0 && (x.box.width < 43.5 || x.box.height < 43.5)).map((x) => `${x.text} ${Math.round(x.box.width)}×${Math.round(x.box.height)}`),
      }), scope);
      expect(r.over <= 0, `${label}: horizontal scroll of ${r.over}px`);
      expect(!r.small.length, `${label}: small targets ${r.small.join(', ')}`);
    };
    const shot = async (page, name, full = false) => { if (process.env.E2E_SHOTS === '1') { await settle(page); await page.screenshot({ path: `${artifacts}/318-${name}.png`, fullPage: full }); } };

    const dialog = (page) => page.locator('.lf-sced');
    const viewerReady = (page) => page.locator('[data-testid="scene-viewer"][data-state="ready"]').waitFor({ timeout: 60_000 });
    const openScene = async (page) => { await page.getByTestId('scene-new').click(); await viewerReady(page); };
    const saveScene = async (page) => { await page.getByTestId('scene-save').click(); await dialog(page).waitFor({ state: 'detached', timeout: 30_000 }); };
    const saved = (page) => page.getByTestId('story-status').filter({ hasText: /Saved|Published|Draft/ }).waitFor({ timeout: 15_000 });
    const until = async (fn, what) => { for (let i = 0; i < 60; i++) { if (fn()) return; await new Promise((r) => setTimeout(r, 250)); } throw new Error(what); };

    try {
      const owner = await open({ colorScheme: 'light' }, true);

      if (process.env.E2E_STORY_3D === '0' || process.env.E2E_CREATOR_SPACE === '0') {
        await owner.goto(model);
        await owner.getByRole('group', { name: 'Camera actions' }).waitFor({ timeout: 60_000 });
        expect(!(await owner.getByTestId('scene-new').count()), 'flag off: the model tab offers scenes');
        if (process.env.E2E_CREATOR_SPACE !== '0') {
          await owner.goto(story);
          await owner.getByRole('button', { name: 'Add block' }).click();
          expect(!(await owner.getByRole('menuitem', { name: /3D scene/ }).count()), 'flag off: the block menu offers a 3D scene');
          // 작품 화면에서 스토리 탭으로 넘어간다 (다시 그리기가 끝나지 않으면 넘어가지 못한다)
          await owner.goto(model);
          await owner.getByRole('tab', { name: 'Story', exact: true }).click();
          await owner.getByRole('heading', { level: 1, name: 'Story' }).waitFor();
        }
        expect(!loops.length, `flag off: endless re-render on ${loops[0]}`);
        return;
      }

      // ── D01 · 3D 모델 탭에서 장면 두 개
      await owner.goto(model);
      await owner.getByTestId('scene-new').waitFor({ timeout: 60_000 });
      await owner.waitForTimeout(1500);
      await openScene(owner);
      expect(await owner.getByTestId('scene-save').isDisabled(), 'a scene can be saved without a title');
      // 모델을 눌러 부품을 고르고, 목록(키보드 경로)에서도 더한다
      const canvas = await owner.getByTestId('scene-viewer').boundingBox();
      await owner.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
      await owner.getByTestId('scene-part').first().waitFor();
      await owner.getByLabel('Add a part from the list').selectOption({ index: 1 });
      expect((await owner.getByTestId('scene-part').count()) === 2, 'the clicked part and the listed part should both be chosen');
      await owner.getByRole('textbox', { name: /Title/ }).fill('A room opens at the back');
      await owner.getByRole('textbox', { name: /Description/ }).fill('There is no back wall.');
      await dialog(owner).locator('label', { hasText: 'Story and world' }).click();
      await dialog(owner).getByRole('button', { name: /Advanced/ }).click();
      await dialog(owner).locator('label', { hasText: 'Orange' }).click();
      await axe(owner, 'scene editor (light)', '.lf-sced');
      await shot(owner, 'd01-desktop-light');
      await owner.emulateMedia({ colorScheme: 'dark' });
      await axe(owner, 'scene editor (dark)', '.lf-sced');
      await owner.emulateMedia({ colorScheme: 'light' });
      await saveScene(owner);
      await until(() => points() === 1, 'the scene was not saved');
      const first = JSON.parse(draft('points,0'));
      expect(first.category === 'story' && first.source.partIds.length === 2 && first.style.color === '#ff7a1a' && first.capture?.revisionId === rev, `saved scene: ${JSON.stringify(first)}`);
      // 두 번째: 시점만 (부품 없음)
      await openScene(owner);
      const box = await owner.getByTestId('scene-viewer').boundingBox();
      await owner.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2); await owner.mouse.down();
      await owner.mouse.move(box.x + box.width * 0.3 + 180, box.y + box.height / 2, { steps: 6 }); await owner.mouse.up();
      await owner.getByRole('textbox', { name: /Title/ }).fill('Gifts at the door');
      await saveScene(owner);
      await until(() => points() === 2, 'the second scene was not saved');
      expect(JSON.stringify(JSON.parse(draft('points,1')).view) !== JSON.stringify(first.view), 'turning the view did not change the saved camera');
      await owner.getByRole('heading', { name: 'Saved scenes: 2' }).waitFor();
      await axe(owner, 'saved scenes (light)', '.lf-s3d__panel');
      await shot(owner, 'd01-model-tab-light');

      // ── R03 · 일지 발췌: 스토리에 담은 뒤 원문을 고친다
      const rpc = (mod, fn, args) => owner.evaluate(async ([mod, fn, args]) => {
        const r = await fetch(`/api/rpc/${mod}/${fn}`, { method: 'POST', headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' }, body: JSON.stringify({ json: args }) });
        return (await r.json()).json?.data;
      }, [mod, fn, args]);
      const made = (await rpc('journal', 'createJournalEntry', [id])).entry;
      const note = (await rpc('journal', 'saveJournalEntry', [made.id, made.version, { title: 'Roof', madeOn: '2026-06-01', body: 'First note', excerptText: 'First note' }])).entry;
      expect((await rpc('journal', 'addJournalToStory', [id, [note.id]]))?.ok, 'addJournalToStory failed');
      expect((await rpc('journal', 'saveJournalEntry', [note.id, note.version, { body: 'Second note' }]))?.ok, 'saveJournalEntry failed');

      // ── D02 · 스토리: 3D 장면 블록에 저장한 장면을 잇는다
      await owner.goto(story);
      await owner.getByTestId('story-block').first().locator('button').first().click();
      await owner.getByTestId('excerpt-differs').waitFor();
      await axe(owner, 'excerpt (light)', '.lf-se-story__panel');
      await shot(owner, 'r03-excerpt-light');
      await owner.getByTestId('excerpt-differs').getByRole('button', { name: 'Replace with the original' }).click();
      await owner.getByTestId('excerpt-same').waitFor();
      await owner.getByRole('button', { name: 'Add block' }).click();
      await owner.getByRole('menuitem', { name: /3D scene/ }).click();
      await owner.locator('.lf-s3d__pick', { hasText: 'A room opens at the back' }).click();
      await owner.getByRole('button', { name: 'Unlink A room opens at the back' }).waitFor();
      // R14 · 저장이 실패하면 알리고, 다시 하면 저장된다
      await owner.route('**/api/rpc/stories/saveStory', (route) => route.abort());
      await owner.locator('.lf-s3d__pick', { hasText: 'Gifts at the door' }).click();
      await owner.getByTestId('story-save-failed').waitFor({ timeout: 15_000 });
      await axe(owner, 'save failed (light)', '[data-testid="story-save-failed"]');
      await shot(owner, 'r14-save-failed-light');
      await owner.unroute('**/api/rpc/stories/saveStory');
      await owner.getByTestId('story-save-failed').getByRole('button', { name: 'Try again' }).click();
      await owner.getByTestId('story-save-failed').waitFor({ state: 'detached' });
      await saved(owner);
      await until(() => draft('blocks,1,data,pointIds') !== '' && JSON.parse(draft('blocks,1,data,pointIds')).length === 2, 'the linked scenes were not saved');
      // 블록만 고쳐도 장면 · 캡처는 남는다
      expect(points() === 2, 'editing blocks dropped the scenes');
      await axe(owner, 'linked scenes (light)', '.lf-se-story__panel');
      await shot(owner, 'd02-story-light');

      // ── D03 · 관람 순서
      await owner.getByRole('button', { name: 'Set the viewing order' }).click();
      await owner.getByTestId('tour-step').first().waitFor();
      expect((await owner.getByTestId('tour-step').count()) === 2, 'the order should start with every scene');
      await owner.getByTestId('tour-order').locator('label[for="s3d-tour"]').click();
      await owner.getByRole('button', { name: 'Move Gifts at the door up' }).click();
      await owner.getByLabel('Time to stay at Gifts at the door').selectOption('4000');
      await owner.locator('.lf-s3d__start label', { hasText: 'The first scene' }).click();
      await owner.getByRole('button', { name: 'Save tour draft' }).click();
      await until(() => draft('tour,enabled') === 'true', 'the tour was not saved');
      const tour = JSON.parse(draft('tour'));
      expect(tour.steps.length === 2 && tour.steps[0].holdMs === 4000 && tour.steps[0].pointId === JSON.parse(draft('points,1')).id && tour.start, `saved tour: ${JSON.stringify(tour)}`);
      await axe(owner, 'tour order (light)', '[data-testid="tour-order"]');
      await shot(owner, 'd03-tour-light');
      await owner.emulateMedia({ colorScheme: 'dark' });
      await axe(owner, 'tour order (dark)', '[data-testid="tour-order"]');
      await shot(owner, 'd03-tour-dark');
      await owner.emulateMedia({ colorScheme: 'light' });
      await owner.getByRole('button', { name: 'Preview from the start' }).click();
      await owner.getByRole('dialog').getByRole('button', { name: 'Done' }).click();

      // ── D04 · 게시 전 확인
      await owner.goto(`${studio}/publish`);
      await owner.getByTestId('pub-3d').waitFor();
      await owner.getByRole('radio', { name: /Live 3D viewing/ }).click();
      await confirmDialog(owner);
      await until(() => draft('display3d') === 'live', 'live 3D was not saved');
      await owner.getByTestId('pub-3d').locator('label[data-on]', { hasText: 'Live 3D viewing' }).waitFor();
      expect((await owner.getByTestId('pub-scenes').getByTestId('scene-row').count()) === 2, 'the publish page should list both scenes');
      await axe(owner, 'publish (light)', '.lf-pub__panel');
      await shot(owner, 'd04-publish-light', true);
      await owner.emulateMedia({ colorScheme: 'dark' });
      await axe(owner, 'publish (dark)', '.lf-pub__panel');
      await shot(owner, 'd04-publish-dark', true);
      await owner.emulateMedia({ colorScheme: 'light' });
      await owner.locator('.lf-pub__bar .ult-button--primary, .lf-pub__bar button').last().click();
      await until(() => sql(`select published is not null from work_stories where work_id = '${id}'`) === 't', 'the story was not published');

      // ── 방문자: 랜딩에 장면이 보인다
      const anon = await open({ colorScheme: 'light' });
      await anon.goto(`${base}/projects/${id}/show`);
      await anon.locator('[data-testid="show-page"][data-ready="1"]').waitFor({ timeout: 60_000 });
      expect((await anon.getByTestId('show-page').getAttribute('data-view')) === '3d', 'the landing does not use 3D');
      for (const name of ['A room opens at the back', 'Gifts at the door']) await anon.getByRole('heading', { level: 2, name }).waitFor({ state: 'attached' });
      await anon.context().close();

      // ── R03 · 일지를 지우기 전에 쓰는 곳을 보여 준다
      await owner.goto(`${studio}?tab=journal`);
      await owner.getByTestId('journal-row').first().getByRole('button').first().click();
      await owner.getByTestId('journal-editor').getByRole('button', { name: 'Delete entry' }).click();
      await owner.getByTestId('journal-impact').waitFor();
      await axe(owner, 'journal delete (light)', '.lf-confirm');
      await confirmDialog(owner, false);

      // ── 끊긴 장면: 부품이 사라진 장면은 다시 잇는다
      sql(`update work_stories set draft = jsonb_set(draft, '{points,0,source,partIds}', '["999999"]'), version = version + 1 where work_id = '${id}'`);
      await owner.goto(story);
      await owner.getByTestId('scenes-broken').waitFor({ timeout: 20_000 });
      await owner.getByRole('button', { name: 'Check scene links' }).click();
      await owner.getByTestId('broken-scene').waitFor();
      await axe(owner, 'broken scenes (light)', '[data-testid="broken-scenes"]');
      await shot(owner, 'd02-broken-light');
      await owner.getByRole('button', { name: 'Relink' }).click();
      await viewerReady(owner);
      await saveScene(owner);
      await owner.getByTestId('broken-scene').waitFor({ state: 'detached', timeout: 20_000 });
      expect(!(JSON.parse(draft('points,0')).source.partIds.includes('999999')), 'relinking kept the missing part');

      // ── 휴대폰 390px: 가로 스크롤 없음 · 누르는 곳 44px · axe
      const phone = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: 'light' }, true);
      await phone.goto(model);
      await phone.getByTestId('scene-new').waitFor({ timeout: 60_000 });
      await phone.waitForTimeout(1500);
      await phoneOk(phone, 'phone saved scenes', '.lf-s3d__panel');
      await openScene(phone);
      await phone.getByRole('textbox', { name: /Title/ }).fill('Phone scene');
      await dialog(phone).getByRole('button', { name: /Advanced/ }).click();
      await phoneOk(phone, 'phone scene editor', '.lf-sced');
      await shot(phone, 'd01-phone-camera');
      await dialog(phone).getByText('Pick parts', { exact: true }).click();
      await phone.getByTestId('scene-viewer').scrollIntoViewIfNeeded();
      const view = await phone.getByTestId('scene-viewer').boundingBox();
      await phone.touchscreen.tap(view.x + view.width / 2, view.y + view.height / 2);
      await phone.getByTestId('scene-part').first().waitFor();
      await shot(phone, 'd01-phone-parts');
      await axe(phone, 'phone scene editor', '.lf-sced');
      await dialog(phone).getByRole('button', { name: 'Cancel' }).click();
      await phone.goto(story);
      await phone.getByRole('button', { name: 'Set the viewing order' }).click();
      await phone.getByTestId('tour-step').first().waitFor();
      expect((await phone.getByRole('heading', { name: 'Viewing order' }).boundingBox()).height < 60, 'phone: the title of the viewing order is squeezed');
      await phoneOk(phone, 'phone tour order', '[data-testid="tour-order"]');
      await axe(phone, 'phone tour order', '[data-testid="tour-order"]');
      await shot(phone, 'd03-phone', true);
      await phone.goto(`${studio}/publish`);
      await phone.getByTestId('pub-3d').waitFor();
      await phoneOk(phone, 'phone publish', '[data-testid="pub-3d"], [data-testid="pub-scenes"]');
      await shot(phone, 'd04-phone', true);
      await phone.context().close();

      // ── 장면 삭제: 달라지는 곳을 보여 준다
      await owner.goto(model);
      await owner.getByRole('button', { name: 'Edit A room opens at the back' }).click();
      await viewerReady(owner);
      await dialog(owner).getByRole('button', { name: 'Delete scene' }).click();
      await owner.getByTestId('delete-impact').waitFor();
      await axe(owner, 'delete scene (light)', '.lf-confirm');
      await shot(owner, 'd02-delete-light');
      await confirmDialog(owner);
      await until(() => points() === 1, 'the scene was not deleted');
      await owner.getByRole('heading', { name: 'Saved scenes: 1' }).waitFor();

      // ── 구현 화면 (한국어 · 다크 / 라이트)
      if (process.env.E2E_SHOTS === '1') {
        for (const scheme of ['dark', 'light']) {
          const ko = await open({ locale: 'ko-KR', colorScheme: scheme }, true);
          await ko.goto(model);
          await ko.getByTestId('scene-new').waitFor({ timeout: 60_000 });
          await ko.waitForTimeout(1500);
          await shot(ko, `ko-${scheme}-1-model-tab`);
          await ko.locator('.lf-s3d__panel [data-testid="scene-row"] button').first().click();
          await viewerReady(ko);
          await shot(ko, `ko-${scheme}-2-scene-editor`);
          await ko.goto(story);
          await ko.getByTestId('story-block').last().locator('button').first().click();
          await shot(ko, `ko-${scheme}-3-story-block`);
          await ko.locator('.lf-se-story__list button', { hasText: /관람 순서/ }).click();
          await ko.getByTestId('tour-order').waitFor();
          await shot(ko, `ko-${scheme}-4-tour`);
          await ko.goto(`${studio}/publish`);
          await ko.getByTestId('pub-3d').waitFor();
          await shot(ko, `ko-${scheme}-5-publish`, true);
          await ko.context().close();
          const small = await open({ locale: 'ko-KR', colorScheme: scheme, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, true);
          await small.goto(model);
          await small.getByTestId('scene-new').waitFor({ timeout: 60_000 });
          await small.locator('.lf-s3d__panel [data-testid="scene-row"] button').first().click();
          await viewerReady(small);
          await shot(small, `ko-${scheme}-phone-1-scene-editor`);
          await small.goto(story);
          await small.locator('.lf-se-story__list button', { hasText: /관람 순서/ }).click();
          await small.getByTestId('tour-order').waitFor();
          await shot(small, `ko-${scheme}-phone-2-tour`, true);
          await small.goto(`${studio}/publish`);
          await small.getByTestId('pub-3d').scrollIntoViewIfNeeded();
          await shot(small, `ko-${scheme}-phone-3-publish`);
          await small.context().close();
        }
      }

      expect(!loops.length, `endless re-render on ${loops[0]}`);
      expect(!a11y.length, `axe: ${a11y.join('\n')}`);
    } finally {
      for (const c of contexts) await c.close().catch(() => undefined);
      sql(`delete from work_stories where work_id = '${id}'`);
      sql(`delete from projects where id = '${id}'`);
    }
  },
};
