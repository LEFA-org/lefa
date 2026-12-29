// 제작 일지 (J01, CREATOR_SPACE_ENABLED): 작품 편집의 제작 일지 탭에서 기록 · 사진 · 비공개 메모 · 발췌를 쓰고 자동 저장 → 고른 것만 작품 본문(전시 구성)에 넣기 →
// 원본을 고치면 "발췌 확인 필요" → 전시 구성 게시 → 방문자에게 발췌만 → 제작 과정 영상으로 넘기기 → 390px · 삭제 · axe(라이트 · 다크).
// 시드 계정(sana)의 공개 작품을 쓰고 끝나면 지운다
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';

export default {
  name: 'Build journal: private entries with autosave, only chosen excerpts reach the story, stale excerpt warning, build video hand-off, phone, delete, axe',
  tags: ['creator', 'studio', 'a11y', 'mobile'],
  async run({ b, base, expect, ready, artifacts }) {
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const [workId] = sql(`select p.id from users u join projects p on p.owner_id = u.id and p.status = 'published' and p.visibility = 'public' and p.origin is null
      join project_media_published pm on pm.project_id = p.id join media m on m.id = pm.media_id and m.kind = 'image' where u.email = 'sana@lefa.local' order by p.title, pm.position limit 1`).split('|');
    expect(workId, 'the seeded account has no published work with a photo');
    const open = async (opts = {}) => { const c = await b.newContext({ viewport: { width: 1440, height: 1000 }, ...opts }); return ready(await c.newPage()); };
    const login = async (page) => {
      await page.goto(`${base}/login`); await page.fill('input[name=email]', 'sana@lefa.local'); await page.fill('input[name=password]', 'lefa-demo-1');
      await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('button[type=submit]')]);
    };
    const a11y = [];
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
        small: [...document.querySelectorAll(sel)].flatMap((el) => [...el.querySelectorAll('button, a[href], select, textarea, input:not([type=file]):not([type=checkbox]), label:has(input[type=checkbox])')]).map((el) => ({ box: el.getBoundingClientRect(), text: (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 30) }))
          .filter((x) => x.box.width > 0 && (x.box.width < 43.5 || x.box.height < 43.5)).map((x) => `${x.text} ${Math.round(x.box.width)}×${Math.round(x.box.height)}`),
      }), root);
      expect(r.over <= 0, `${label}: horizontal scroll of ${r.over}px`);
      expect(!r.small.length, `${label}: small targets ${r.small.join(', ')}`);
    };
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/296-${n}.png`, fullPage: true }); };
    const saved = (page) => page.locator('[data-testid="journal-status"][data-status="saved"]', { hasText: 'Saved ·' }).waitFor({ timeout: 15000 });
    const row = (page, name) => page.getByTestId('journal-row').filter({ hasText: name });

    const owner = await open({ colorScheme: 'dark' }); await login(owner);
    const anon = await open({ colorScheme: 'light' });
    const tab = `${base}/studio/projects/${workId}?tab=journal`;
    try {
      await owner.goto(tab);
      await owner.getByRole('button', { name: 'New entry' }).click();
      const editor = owner.getByTestId('journal-editor');
      await editor.getByRole('textbox', { name: 'Title' }).fill('Gears kept slipping');
      await editor.getByLabel('Made on').fill('2026-06-03');
      await editor.getByRole('combobox', { name: 'Build stage (optional)' }).selectOption('change');
      await editor.getByLabel('Add photos or videos').setInputFiles(['e2e/fixtures/render-square.png', 'e2e/fixtures/render-tall.png']);
      await editor.getByRole('button', { name: 'Remove photo 2' }).waitFor();
      await editor.getByRole('textbox', { name: 'What happened, including what didn’t work' }).fill('LONG-BODY the small gear fell out when the legs moved.');
      await editor.getByRole('textbox', { name: /^Private memo/ }).fill('SECRET-MEMO three pins left.');
      await editor.getByRole('textbox', { name: 'Public excerpt' }).fill('A small gear slipped, so I made the axle longer.');
      await editor.getByRole('checkbox', { name: 'Publish photo 1' }).check();
      await saved(owner);
      await owner.getByRole('button', { name: 'New entry' }).click();
      await owner.getByTestId('journal-row').nth(1).waitFor(); // 새 기록이 열린 뒤에 쓴다
      await owner.getByTestId('journal-editor').getByRole('textbox', { name: 'Title' }).fill('PRIVATE-SKETCH first idea');
      await saved(owner);
      await row(owner, 'PRIVATE-SKETCH').getByText('Private', { exact: true }).waitFor();

      // 새로 고쳐도 남아 있고, 고른 것만 본문에 넣는다
      await owner.reload();
      await row(owner, 'Gears kept slipping').getByRole('checkbox').check();
      await owner.getByTestId('journal-chosen').getByText('Chosen entries: 1').waitFor();
      await owner.getByRole('button', { name: 'Add to the work page' }).click();
      await owner.getByRole('dialog').getByText('A small gear slipped').waitFor();
      await owner.getByRole('dialog').getByRole('button', { name: 'Add', exact: true }).click();
      await row(owner, 'Gears kept slipping').getByText('Has a public excerpt').waitFor();
      const draft = sql(`select draft::text from work_stories where work_id = '${workId}'`);
      expect(draft.includes('A small gear slipped') && !draft.includes('SECRET-MEMO') && !draft.includes('LONG-BODY') && !draft.includes('PRIVATE-SKETCH'), `story draft: ${draft}`);

      // 원본을 고치면 확인이 필요해진다
      await row(owner, 'Gears kept slipping').locator('.lf-jn__open').click();
      await owner.getByTestId('journal-editor').getByRole('textbox', { name: 'What happened, including what didn’t work' }).fill('LONG-BODY I also added a pin.');
      await row(owner, 'Gears kept slipping').getByText('Check the excerpt').waitFor({ timeout: 15000 });
      await axe(owner, 'journal dark', '.lf-jn'); await shot(owner, 'desktop');
      await owner.emulateMedia({ colorScheme: 'light' }); await axe(owner, 'journal light', '.lf-jn'); await owner.emulateMedia({ colorScheme: 'dark' });
      await owner.getByRole('button', { name: 'I checked it' }).click();
      await row(owner, 'Gears kept slipping').getByText('Has a public excerpt').waitFor();

      // 전시 구성 게시 → 방문자에게는 발췌만
      await owner.goto(`${base}/studio/projects/${workId}/story`);
      await owner.getByRole('button', { name: 'Check before publishing' }).click();
      // 게시는 작품의 게시 확인 화면(S04)에서 — 이미 공개한 작품이라 "Replace with the changes"
      await owner.waitForURL((u) => u.pathname === `/studio/projects/${workId}/publish`);
      const rights = owner.getByRole('checkbox', { name: 'I have the right to share these photos and this model' });
      await owner.locator('.lf-pub__bar').waitFor({ timeout: 15000 });
      if (await rights.count() && !(await rights.isChecked()) && !(await rights.isDisabled())) await owner.getByText('I have the right to share these photos and this model').click();
      await owner.getByRole('button', { name: 'Replace with the changes' }).click();
      await owner.getByText('Visitors now see this version.').waitFor({ timeout: 15000 });
      await owner.goto(`${base}/studio/projects/${workId}/story`);
      await owner.getByTestId('story-status').getByText('Published', { exact: true }).waitFor({ timeout: 15000 });
      await anon.goto(`${base}/projects/${workId}`);
      await anon.locator('.lf-story').getByText('A small gear slipped').waitFor();
      const html = await anon.content();
      for (const secret of ['SECRET-MEMO', 'LONG-BODY', 'PRIVATE-SKETCH']) expect(!html.includes(secret), `${secret} reaches visitors`);
      for (const url of sql(`select m.storage_key from journal_entries j, unnest(j.media_ids) x join media m on m.id = x where j.project_id = '${workId}' and not (x = any(j.excerpt_media_ids))`).split('\n').filter(Boolean)) {
        expect((await anon.request.get(`${base}/files/${url}`)).status() === 404, `a journal photo is public: ${url}`);
      }

      // 휴대폰
      const phone = await open({ viewport: { width: 390, height: 844 }, colorScheme: 'light', hasTouch: true, isMobile: true }); await login(phone);
      await phone.goto(tab); await phone.getByTestId('journal-row').first().waitFor();
      await phone.getByRole('radio', { name: 'My order' }).click();
      await phone.getByRole('button', { name: 'Move PRIVATE-SKETCH first idea up' }).click();
      await phone.getByTestId('journal-row').first().getByText('PRIVATE-SKETCH first idea').waitFor();
      await phoneOk(phone, '.lf-jn', 'phone list'); await axe(phone, 'phone list light', '.lf-jn'); await shot(phone, 'phone-list');
      await row(phone, 'Gears kept slipping').locator('.lf-jn__open').click();
      await phone.getByTestId('journal-editor').waitFor();
      await phoneOk(phone, '.lf-jn', 'phone editor'); await axe(phone, 'phone editor light', '.lf-jn'); await shot(phone, 'phone-editor');
      await phone.emulateMedia({ colorScheme: 'dark' }); await axe(phone, 'phone editor dark', '.lf-jn'); await shot(phone, 'phone-editor-dark');
      await phone.getByRole('button', { name: 'Back to the list' }).click();
      await phone.getByTestId('journal-chosen').waitFor(); await shot(phone, 'phone-list-dark');

      // 제작 과정 영상: 고른 기록의 공개할 사진만 들고 Media Lab으로. 고른 것이 없으면 나머지 일지 사진을 넘기지 않고 알린다
      await owner.goto(tab);
      await row(owner, 'Gears kept slipping').locator('.lf-jn__open').click();
      const publishPhoto = owner.getByTestId('journal-editor').getByRole('checkbox', { name: 'Publish photo 1' });
      await publishPhoto.uncheck(); await saved(owner);
      await owner.getByRole('button', { name: 'Make a build video' }).click();
      await owner.getByText('Choose the photos to publish in the chosen entries first.').waitFor();
      expect(new URL(owner.url()).pathname.startsWith('/studio/projects/'), 'went to Media Lab without a chosen photo');
      await publishPhoto.check(); await saved(owner);
      const excerpt = sql(`select array_to_string(excerpt_media_ids, ',') from journal_entries where project_id = '${workId}' and title = 'Gears kept slipping'`);
      await owner.getByRole('button', { name: 'Make a build video' }).click();
      await owner.waitForURL((u) => u.pathname === '/studio/media/new' && u.searchParams.get('work') === workId && !!u.searchParams.get('media'));
      expect(new URL(owner.url()).searchParams.get('media') === excerpt, `media handed over: ${new URL(owner.url()).searchParams.get('media')} (chosen: ${excerpt})`);

      // 지우면 초안 전시 구성에서도 빠진다
      await owner.goto(tab);
      await row(owner, 'Gears kept slipping').locator('.lf-jn__open').click();
      await owner.getByTestId('journal-editor').getByRole('button', { name: 'Delete entry' }).click();
      await owner.locator('.lf-confirm .ult-dialog__footer button').last().click();
      await row(owner, 'Gears kept slipping').waitFor({ state: 'detached' });
      expect(!sql(`select draft::text from work_stories where work_id = '${workId}'`).includes('A small gear slipped'), 'a deleted entry stays in the draft story');
      expect(!a11y.length, `axe: ${a11y.join('\n')}`);
    } finally {
      sql(`delete from journal_entries where project_id = '${workId}'`);
      sql(`delete from work_stories where work_id = '${workId}'`);
    }
  },
};
