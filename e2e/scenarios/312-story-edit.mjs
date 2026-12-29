// 전시 구성에서 바로 고치기 (S03 · S02, CREATOR_SPACE_ENABLED): 표지 블록에서 대표 이미지 올리기 · 바꾸기(방문자에게는 게시 전까지 그대로) →
// 관련 정보 블록에서 시리즈 연결 · 해제 · 새로 만들기 → 미리보기 데스크톱 · 휴대폰 → 390px 같은 흐름 → 표현 목적의 설명 · 고른 수. axe(라이트 · 다크).
// 시드 계정 sana의 공개 작품을 쓰고 끝나면 되돌린다
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';

export default {
  name: 'Story editor: featured image from the cover block, series linked from the related block, desktop and phone preview, purpose hints and count, phone, axe',
  tags: ['creator', 'studio', 'a11y', 'mobile'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_CREATOR_SPACE === '0') return;
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const [workId, userId, cover, published] = sql(`select p.id, p.owner_id, p.cover_media_id, p.published_cover_media_id from users u join projects p on p.owner_id = u.id and p.status = 'published' and p.visibility = 'public' and p.origin is null
      join project_media pm on pm.project_id = p.id join media m on m.id = pm.media_id and m.mime like 'image/%' and m.id = p.cover_media_id where u.email = 'sana@lefa.local' order by p.title limit 1`).split('|');
    expect(workId, 'the seeded account has no published work with a cover');
    const before = sql(`select coalesce(string_agg(media_id::text, ','), '') from project_media where project_id = '${workId}'`).split(',').filter(Boolean);
    sql(`delete from series where owner_id = '${userId}' and title like 'E2E link%'`);
    const linked = sql(`insert into series (owner_id, title, visibility) values ('${userId}', 'E2E link zoo', 'public') returning id`);
    sql(`insert into series_works (series_id, project_id, position) select '${linked}', id, 0 from projects where owner_id = '${userId}' and id <> '${workId}' and origin is null order by title limit 1`);
    const others = Number(sql(`select count(*) from series_works where series_id = '${linked}'`));
    const inSeries = () => sql(`select coalesce(string_agg(project_id::text, ',' order by position), '') from series_works where series_id = '${linked}'`);
    const coverOf = () => sql(`select cover_media_id from projects where id = '${workId}'`);
    const until = async (fn, want, label) => { for (let i = 0; i < 80; i++) { if (want(fn())) return; await new Promise((r) => setTimeout(r, 250)); } expect(false, `${label}: ${fn()}`); };

    const open = async (opts = {}) => {
      const c = await b.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
      const page = await ready(await c.newPage());
      await page.goto(`${base}/login`); await page.fill('input[name=email]', 'sana@lefa.local'); await page.fill('input[name=password]', 'lefa-demo-1');
      await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('button[type=submit]')]);
      return page;
    };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label, include) => {
      await page.waitForTimeout(500); await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).include(include).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const phoneOk = async (page, root, label) => {
      await page.waitForTimeout(500); await settle(page);
      const r = await page.evaluate((sel) => ({
        over: document.documentElement.scrollWidth - window.innerWidth,
        // 체크 상자는 카드 전체(label)가 누르는 곳이다
        small: [...document.querySelectorAll(sel)].flatMap((el) => [...el.querySelectorAll('button, a[href], select, label.ult-choice')]).map((el) => ({ box: el.getBoundingClientRect(), text: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30) }))
          .filter((x) => x.box.width > 0 && (x.box.width < 43.5 || x.box.height < 43.5)).map((x) => `${x.text} ${Math.round(x.box.width)}×${Math.round(x.box.height)}`),
      }), root);
      expect(r.over <= 0, `${label}: horizontal scroll of ${r.over}px`);
      expect(!r.small.length, `${label}: small targets ${r.small.join(', ')}`);
    };
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/312-${n}.png`, fullPage: true }); };
    const editor = `${base}/studio/projects/${workId}/story`;
    const card = (page, name) => page.locator('[data-testid="story-block"]', { hasText: name }).locator('.lf-se-story__cardhead');
    const addRelated = async (page) => { await page.getByRole('button', { name: 'Add block' }).click(); await page.getByRole('menuitem', { name: 'Related information' }).click(); };
    const sizeButton = (page, name) => page.locator('[aria-label="Screen size"]').getByText(name, { exact: true });

    try {
      const owner = await open({ colorScheme: 'dark' });
      await owner.goto(editor);
      await owner.getByRole('heading', { level: 1, name: 'Story' }).waitFor();

      // 1. 표지 블록: 올리면 대표 이미지가 되고, 게시 전까지 방문자가 보는 것은 그대로
      await owner.locator('.lf-se-story__card[data-fixed] .lf-se-story__cardhead').click();
      const panel = owner.getByRole('region', { name: 'Featured image' });
      await panel.waitFor();
      await panel.getByTestId('cover-upload').setInputFiles('e2e/fixtures/render-square.png');
      await until(coverOf, (v) => v !== cover, 'the uploaded photo did not become the cover');
      expect(sql(`select published_cover_media_id from projects where id = '${workId}'`) === published, 'visitors got the new cover before publishing');
      await panel.getByRole('button', { name: `Photo ${before.length + 1}` }).and(owner.locator('[aria-pressed="true"]')).waitFor();
      await panel.getByRole('button', { name: 'Photo 1', exact: true }).click();
      await until(coverOf, (v) => v === before[0], 'choosing a photo did not change the cover');
      await panel.getByRole('button', { name: 'Adjust framing' }).click();
      const touch = owner.getByRole('dialog', { name: 'Touch up' });
      await touch.waitFor();
      await shot(owner, 'framing');
      // Tab은 다듬기 화면 안에서 돈다
      for (let i = 0; i < 25; i++) { await owner.keyboard.press('Tab'); expect(await owner.evaluate(() => !!document.activeElement?.closest('.lf-se-cover__touch')), 'focus left the framing screen'); }
      await touch.getByRole('button', { name: 'Cancel' }).first().click();
      await touch.waitFor({ state: 'detached' });
      await axe(owner, 'cover panel dark', '.lf-se-story'); await shot(owner, 'cover');

      // 2. 관련 정보 블록: 연결하면 맨 뒤 · 해제 · 새 시리즈
      await addRelated(owner);
      const series = owner.getByRole('region', { name: 'Add to a series' });
      await series.getByRole('checkbox', { name: 'E2E link zoo' }).check({ force: true });
      await until(inSeries, (v) => v.split(',').length === others + 1 && v.endsWith(workId), 'the work did not go to the end of the series');
      await owner.getByTestId('story-preview').getByRole('region', { name: 'Related information' }).getByText('E2E link zoo').waitFor();
      await series.getByRole('checkbox', { name: 'E2E link zoo' }).uncheck({ force: true });
      await until(inSeries, (v) => !v.includes(workId), 'unchecking did not unlink');
      await series.getByRole('checkbox', { name: 'E2E link zoo' }).check({ force: true });
      await until(inSeries, (v) => v.includes(workId), 'linking again failed');
      await series.getByRole('button', { name: 'Make a new series and add this work' }).click();
      const dialog = owner.getByRole('dialog', { name: 'New series' });
      await dialog.getByRole('textbox', { name: /Series name/ }).fill('E2E link desk');
      await dialog.getByRole('button', { name: 'Create and add' }).click();
      await series.getByRole('checkbox', { name: 'E2E link desk' }).waitFor();
      expect(sql(`select s.visibility || ' ' || count(w.project_id) from series s join series_works w on w.series_id = s.id where s.owner_id = '${userId}' and s.title = 'E2E link desk' group by s.visibility`) === 'private 1', 'the new series is not private with this work');
      await axe(owner, 'series panel dark', '.lf-se-story'); await shot(owner, 'series');

      // 3. 미리보기 화면 크기
      const screen = owner.locator('.lf-se-preview__screen');
      expect(await screen.getAttribute('data-size') === 'desktop', 'the preview does not start as desktop');
      expect(await screen.evaluate((el) => el.offsetWidth >= 660), 'the desktop preview is not laid out wide');
      await sizeButton(owner, 'Phone').click();
      await owner.locator('.lf-se-preview__screen[data-size="phone"]').waitFor();
      expect(await screen.evaluate((el) => el.offsetWidth === 358), 'the phone preview is not phone width');
      await sizeButton(owner, 'Desktop').click();
      await owner.getByRole('button', { name: 'View as a visitor' }).click();
      // 폭은 칸을 잰 다음 정해진다
      await owner.waitForFunction(() => (document.querySelector('.lf-se-preview__screen')?.offsetWidth ?? 0) >= 1000, null, { timeout: 10000 }).catch(async () => expect(false, `the full preview is not desktop width: ${await screen.evaluate((el) => `${el.offsetWidth} in ${el.parentElement.clientWidth}`)}`));
      await shot(owner, 'visitor-desktop');
      await owner.getByRole('button', { name: 'Keep editing' }).click();
      await owner.getByTestId('story-status').getByText('Saved · not published').waitFor({ timeout: 15000 });
      await owner.emulateMedia({ colorScheme: 'light' });
      await owner.goto(editor);
      await owner.getByRole('heading', { level: 1, name: 'Story' }).waitFor();
      await axe(owner, 'cover panel light', '.lf-se-story');
      await card(owner, 'Related information').click();
      await axe(owner, 'series panel light', '.lf-se-story');

      // 4. 휴대폰
      const phone = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'light' });
      await phone.goto(editor);
      await phone.locator('.lf-se-story__card[data-fixed] .lf-se-story__cardhead').click();
      await phone.getByRole('button', { name: 'Edit this block' }).click();
      await phone.getByRole('region', { name: 'Featured image' }).waitFor();
      await phoneOk(phone, '.lf-se-story', 'phone cover'); await axe(phone, 'phone cover', '.lf-se-story'); await shot(phone, 'phone-cover');
      await phone.getByRole('button', { name: 'Done' }).click();
      await card(phone, 'Related information').click();
      await phone.getByRole('button', { name: 'Edit this block' }).click();
      await phone.getByRole('checkbox', { name: 'E2E link zoo' }).waitFor();
      await phoneOk(phone, '.lf-se-story', 'phone series'); await axe(phone, 'phone series', '.lf-se-story'); await shot(phone, 'phone-series');
      await phone.getByRole('button', { name: 'Done' }).click();
      await phone.locator('[aria-label="Story view"]').getByText('Visitor preview', { exact: true }).click();
      expect(await phone.locator('.lf-se-preview__screen').getAttribute('data-size') === 'phone', 'the phone preview does not start as phone');
      await sizeButton(phone, 'Desktop').click();
      await phone.getByText('Shows the desktop screen (1440) scaled down.', { exact: false }).waitFor();
      await phoneOk(phone, '.lf-se-story', 'phone desktop preview'); await axe(phone, 'phone preview', '.lf-se-story'); await shot(phone, 'phone-preview');

      // 5. 표현 목적: 설명과 고른 수
      sql(`update projects set topics = '{}' where id = '${workId}'`);
      for (const [page, label] of [[owner, 'desktop'], [phone, 'phone']]) {
        await page.goto(`${base}/studio/projects/${workId}`);
        await page.getByText('Nothing chosen', { exact: true }).waitFor();
        await page.getByRole('checkbox', { name: 'Story & expression' }).check({ force: true });
        await page.getByRole('checkbox', { name: 'Building techniques' }).check({ force: true });
        await page.getByText('2 chosen', { exact: true }).waitFor();
        await page.getByText('Shows the structure and how it’s built', { exact: true }).waitFor();
        await page.locator('[data-testid=work-save][data-state=saved]').waitFor({ timeout: 20000 });
        await axe(page, `purpose ${label}`, '.lf-wk__topics'); await shot(page, `purpose-${label}`);
        if (label === 'phone') await phoneOk(page, '.lf-wk__topics', 'phone purpose');
        await page.getByRole('checkbox', { name: 'Story & expression' }).uncheck({ force: true });
        await page.getByRole('checkbox', { name: 'Building techniques' }).uncheck({ force: true });
        await page.getByText('Nothing chosen', { exact: true }).waitFor();
        await page.locator('[data-testid=work-save][data-state=saved]').waitFor({ timeout: 20000 });
      }
      await owner.emulateMedia({ colorScheme: 'dark' }); await owner.goto(`${base}/studio/projects/${workId}`);
      await axe(owner, 'purpose dark', '.lf-wk__topics');
      expect(!a11y.length, a11y.join('\n'));
    } finally {
      sql(`delete from series where owner_id = '${userId}' and title like 'E2E link%'`);
      sql(`delete from work_stories where work_id = '${workId}'`);
      sql(`delete from project_drafts where project_id = '${workId}'`);
      sql(`update projects set cover_media_id = '${cover}' where id = '${workId}'`);
      sql(`delete from project_media where project_id = '${workId}' and media_id <> all(array[${before.map((i) => `'${i}'`).join(',')}]::uuid[])`);
    }
  },
};
