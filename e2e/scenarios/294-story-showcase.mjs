// 스토리 쇼케이스 (S03 · W01 · W02, CREATOR_SPACE_ENABLED): 전시 구성에서 블록을 넣고 자동 저장 → 게시 전에는 작품 화면 그대로 → 게시 확인(S04) → 게시 →
// 비로그인 방문자에게 본문(숨긴 블록 없음) → 크게 보기 · 장면 감상(일반 댓글에 섞이지 않음) → 390px → 다른 탭 덮어쓰기 막기 → 게시 내리기. axe(라이트 · 다크).
// 시드 계정(sana)의 공개 작품을 쓰고 끝나면 지운다. CREATOR_SPACE가 꺼진 실행(E2E_CREATOR_SPACE=0)에서는 404만 본다
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';

export default {
  name: 'Story showcase: blocks with autosave, nothing public before publishing, visitor story without hidden blocks, scene view with scene thoughts, phone, two-tab conflict, unpublish, axe',
  tags: ['creator', 'studio', 'a11y', 'mobile'],
  async run({ b, base, expect, ready, artifacts }) {
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const [workId, handle] = sql(`select p.id, pf.handle from users u join profiles pf on pf.user_id = u.id join projects p on p.owner_id = u.id and p.status = 'published' and p.visibility = 'public' and p.origin is null
      join project_media_published pm on pm.project_id = p.id join media m on m.id = pm.media_id and m.kind = 'image' where u.email = 'sana@lefa.local' order by p.title, pm.position limit 1`).split('|');
    expect(workId, 'the seeded account has no published work with a photo');
    const open = async (opts = {}) => { const c = await b.newContext({ viewport: { width: 1440, height: 900 }, ...opts }); return ready(await c.newPage()); };
    const login = async (page) => {
      await page.goto(`${base}/login`); await page.fill('input[name=email]', 'sana@lefa.local'); await page.fill('input[name=password]', 'lefa-demo-1');
      await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('button[type=submit]')]);
    };
    const owner = await open({ colorScheme: 'dark' }); await login(owner);
    const anon = await open({ colorScheme: 'light' });
    const editor = `${base}/studio/projects/${workId}/story`;
    if (process.env.E2E_CREATOR_SPACE === '0') {
      await owner.goto(editor); await owner.getByRole('heading', { name: 'Page not found' }).waitFor();
      return;
    }

    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label, include) => {
      await page.waitForTimeout(500); await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).include(include).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    /** 390px: 가로 스크롤 없음 + 그 칸의 누르는 것은 44px 이상 */
    const phoneOk = async (page, root, label) => {
      await page.waitForTimeout(500); await settle(page);
      const r = await page.evaluate((sel) => ({
        over: document.documentElement.scrollWidth - window.innerWidth,
        small: [...document.querySelectorAll(sel)].flatMap((el) => [...el.querySelectorAll('button, a[href], select')]).map((el) => ({ box: el.getBoundingClientRect(), text: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30) }))
          .filter((x) => x.box.width > 0 && (x.box.width < 43.5 || x.box.height < 43.5)).map((x) => `${x.text} ${Math.round(x.box.width)}×${Math.round(x.box.height)}`),
      }), root);
      expect(r.over <= 0, `${label}: horizontal scroll of ${r.over}px`);
      expect(!r.small.length, `${label}: small targets ${r.small.join(', ')}`);
    };
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/294-${n}.png`, fullPage: true }); };
    const status = (page, text) => page.getByTestId('story-status').getByText(text, { exact: false }).waitFor({ timeout: 15000 });
    const addBlock = async (page, name) => { await page.getByRole('button', { name: 'Add block' }).click(); await page.getByRole('menuitem', { name }).click(); };
    const visit = async (page, query = '') => { await page.goto(`${base}/projects/${workId}${query}`); };

    try {
      // 작품 편집 화면의 단추로 들어간다
      await owner.goto(`${base}/studio/projects/${workId}`);
      await owner.getByRole('tab', { name: 'Story', exact: true }).click(); // 작업실: 전시 구성은 탭 줄에서
      await owner.getByRole('heading', { level: 1, name: 'Story' }).waitFor();

      await addBlock(owner, 'Artist’s words');
      await owner.getByRole('textbox', { name: /^Your words/ }).fill('I watched elephants walk for a long time.');
      await addBlock(owner, 'Detail tour');
      await owner.getByRole('button', { name: /^Add (photo )?scene$/ }).click(); // 3D 장면이 켜져 있으면 'Add photo scene'
      await owner.getByRole('button', { name: /^Choose photo: Photo for scene 1/ }).click();
      await owner.getByRole('dialog').getByRole('button', { name: 'Photo 1' }).click();
      await owner.getByRole('combobox', { name: 'Zoom' }).selectOption('2');
      await owner.getByRole('textbox', { name: 'Scene 1 name' }).fill('Chain trunk');
      await owner.getByRole('textbox', { name: /^Scene 1 description/ }).fill('The links bend both ways.');
      await addBlock(owner, 'Structure and technique');
      await owner.getByRole('textbox', { name: /^Text/ }).fill('HIDDEN-NOTE stays private');
      await owner.locator('[data-testid="story-block"]', { hasText: 'Structure and technique' }).locator('.ult-switch').click();
      await status(owner, 'Saved · not published');
      await visit(anon);
      await anon.getByRole('heading', { level: 1 }).waitFor();
      expect((await anon.locator('.lf-story').count()) === 0, 'the story shows before publishing');
      await axe(owner, 'editor dark', '.lf-se-story'); await shot(owner, 'editor');

      await owner.getByRole('button', { name: 'Check before publishing' }).click();
      // 게시 확인 · 게시는 S04 (297-publish-check)
      await owner.getByRole('heading', { level: 1, name: 'Check before publishing' }).waitFor();
      await owner.getByRole('button', { name: 'Replace with the changes' }).click();
      await owner.getByRole('heading', { level: 2, name: 'What changed: 0' }).waitFor();
      await owner.goto(editor);
      await status(owner, 'Published');

      await visit(anon);
      await anon.locator('.lf-story').getByText('I watched elephants walk for a long time.').waitFor();
      expect(!(await anon.content()).includes('HIDDEN-NOTE'), 'a hidden block reaches visitors');
      await axe(anon, 'story light', '.lf-story'); await shot(anon, 'story');
      await anon.emulateMedia({ colorScheme: 'dark' }); await visit(anon); await axe(anon, 'story dark', '.lf-story'); await anon.emulateMedia({ colorScheme: 'light' });

      // 관련 공개 시리즈는 모두 보인다 (직접 들어온 사람)
      for (const n of ['one', 'two']) sql(`with s as (insert into series (owner_id, title, visibility) select owner_id, 'E2E related ${n}', 'public' from projects where id = '${workId}' returning id)
        insert into series_works (series_id, project_id, position) select id, '${workId}', 0 from s`);
      await visit(anon);
      for (const n of ['one', 'two']) await anon.locator('.lf-story__related').getByRole('link', { name: new RegExp(`E2E related ${n}`) }).waitFor();
      await axe(anon, 'related series', '.lf-story__related');

      // 장면 상세 + 장면 감상 (로그인한 사람)
      await visit(owner);
      await owner.getByRole('link', { name: 'Look closer: Chain trunk' }).first().click();
      await owner.waitForURL((u) => u.searchParams.has('scene') && u.searchParams.has('point'));
      const sceneUrl = new URL(owner.url()); const scene = sceneUrl.search;
      await owner.getByRole('heading', { level: 1, name: 'Chain trunk' }).waitFor();
      await owner.getByRole('textbox', { name: 'Leave a thought on this scene' }).fill('The trunk really curls.');
      await owner.getByRole('button', { name: 'Leave it' }).click();
      await owner.locator('.lf-comment__body', { hasText: 'The trunk really curls.' }).waitFor();
      await axe(owner, 'scene dark', '.lf-scene'); await shot(owner, 'scene');
      await visit(anon, scene);
      await anon.locator('.lf-comment__body', { hasText: 'The trunk really curls.' }).waitFor();
      await axe(anon, 'scene light', '.lf-scene');
      await visit(anon);
      await anon.locator('.lf-story__scenetalk').getByText('The trunk really curls.').waitFor();
      expect((await anon.locator('#comments .lf-comment__body', { hasText: 'The trunk really curls.' }).count()) === 0, 'a scene thought is mixed into the general list');
      // 지워진 장면 주소는 전체 보기로
      await visit(anon, '?scene=gone&point=gone');
      await anon.locator('.lf-story').waitFor();

      const phone = await open({ viewport: { width: 390, height: 844 }, colorScheme: 'light', hasTouch: true, isMobile: true });
      await visit(phone); await phone.locator('.lf-story').waitFor();
      await phoneOk(phone, '.lf-story__head, .lf-story__jump, .lf-story__block, .lf-story__after', 'phone story'); await shot(phone, 'story-phone');
      await visit(phone, scene); await phone.getByRole('heading', { level: 1, name: 'Chain trunk' }).waitFor();
      await phoneOk(phone, '.lf-scene__bar, .lf-scene__nav, .lf-scene__map', 'phone scene'); await shot(phone, 'scene-phone');
      const phoneOwner = await open({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', hasTouch: true, isMobile: true }); await login(phoneOwner);
      await phoneOwner.goto(editor); await phoneOwner.getByTestId('story-block').first().waitFor();
      await phoneOk(phoneOwner, '.lf-se-story__list, .lf-se-story__bar', 'phone editor'); await axe(phoneOwner, 'phone editor', '.lf-se-story'); await shot(phoneOwner, 'editor-phone');

      // 다른 탭이 먼저 저장하면 덮어쓰지 않는다
      const other = await owner.context().newPage(); ready(other);
      await owner.goto(editor); await other.goto(editor);
      await other.getByRole('textbox', { name: /^Your words/ }).fill('Saved in the other tab.');
      await status(other, 'changes not published yet');
      await expectSaved(sql, workId, 'Saved in the other tab.');
      await owner.getByRole('textbox', { name: /^Your words/ }).fill('This must not overwrite.');
      await owner.getByTestId('story-conflict').waitFor({ timeout: 15000 });
      expect(!sql(`select draft::text from work_stories where work_id = '${workId}'`).includes('must not overwrite'), 'a stale tab overwrote the draft');
      // 사본으로 저장: 이 탭에서 고친 블록이 숨긴 사본으로 더해지고, 다른 탭이 저장한 것은 그대로
      await axe(owner, 'conflict', '.lf-se-story');
      await owner.setViewportSize({ width: 390, height: 844 });
      await phoneOk(owner, '[data-testid="story-conflict"]', 'phone conflict'); await shot(owner, 'conflict-phone');
      await owner.setViewportSize({ width: 1440, height: 900 });
      await owner.getByTestId('story-conflict').getByRole('button', { name: 'Save as a copy' }).click();
      await owner.getByTestId('story-block').filter({ hasText: '(copy)' }).filter({ hasText: 'Hidden' }).waitFor({ timeout: 15000 });
      const kept = sql(`select draft::text from work_stories where work_id = '${workId}'`);
      expect(kept.includes('Saved in the other tab.') && kept.includes('This must not overwrite.'), 'the copy or the other tab’s text is missing');

      // 게시 내리기
      await other.getByRole('button', { name: 'Unpublish story' }).click();
      await other.locator('.lf-confirm .ult-dialog__footer button').last().click();
      await status(other, 'Saved · not published');
      await visit(anon);
      await anon.getByRole('heading', { level: 1 }).waitFor();
      expect((await anon.locator('.lf-story').count()) === 0, 'the story is still there after unpublishing');
      expect(!a11y.length, `axe: ${a11y.join('\n')}`);
    } finally {
      sql(`delete from comments where target_kind = 'project' and target_id = '${workId}' and story_block_id is not null`);
      sql(`delete from work_stories where work_id = '${workId}'`);
      sql(`delete from series where title in ('E2E related one', 'E2E related two')`);
    }
  },
};

async function expectSaved(sql, workId, text) {
  for (let i = 0; i < 40; i++) {
    if (sql(`select draft::text from work_stories where work_id = '${workId}'`).includes(text)) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`not saved: ${text}`);
}
