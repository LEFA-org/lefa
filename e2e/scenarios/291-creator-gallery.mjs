// 작가 전시관 (A01 · A02, CREATOR_SPACE_ENABLED): 게시 전에는 프로필이 그대로 → 초안을 고치면 저장되지만 방문자에게는 안 보임 → 게시하면 새 구성 →
// 다시 고친 초안은 주인의 미리보기에만 → 게시를 내리면 예전 화면. A01 · A02의 axe(라이트 · 다크) · 휴대폰 390(넘치지 않음 · 누름 칸 44px)
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';
import { findSmallTargets, ready } from '../lib.mjs';

export default {
  name: 'creator gallery: draft stays private, publishing changes the public profile, taking it down restores it',
  tags: ['studio', 'portfolio', 'creator', 'mobile', 'a11y'],
  async run({ b, base, expect, artifacts }) {
    if (process.env.E2E_CREATOR_SPACE === '0') return;
    const stamp = Date.now().toString(36);
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const p = ready(await ctx.newPage());
    const errors = []; p.on('pageerror', (e) => errors.push(e.message));
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/291-${n}.png`, fullPage: true }); };
    const anon = ready(await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage());
    const visit = () => anon.goto(`${base}/@jun`, { waitUntil: 'networkidle' });

    await p.goto(`${base}/login`); await p.fill('input[name=email]', 'jun@lefa.local'); await p.fill('input[name=password]', 'lefa-demo-1');
    await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login')), p.click('button[type=submit]')]);

    // 게시 전: 예전 프로필
    await visit();
    expect(await anon.locator('.lf-profile-head').count() === 1 && !(await anon.locator('.lf-gal').count()), 'the profile changed before anything was published');

    await p.goto(`${base}/studio/portfolio`);
    await p.getByRole('heading', { name: 'Edit gallery', level: 1 }).filter({ visible: true }).waitFor();
    await p.getByRole('link', { name: 'Artist gallery' }).waitFor();
    const order = p.getByRole('list', { name: 'Section order' });
    const saved = () => p.getByText('Saved · visitors don’t see it yet').waitFor({ timeout: 10000 });

    // 초안: 창작 철학 · 관심 주제 · 대표작 · 시리즈 숨김 · 순서 → 저절로 저장
    await order.getByRole('button', { name: /^About and philosophy/ }).click();
    const philosophy = `Gears in the open ${stamp}`;
    await p.getByLabel('Creative philosophy').fill(philosophy);
    await p.getByLabel('Topics of interest').fill('Technic');
    await p.getByLabel('Topics of interest').press('Enter');
    await order.getByRole('button', { name: /^Signature collection/ }).click();
    const remove = order.getByRole('button', { name: /from featured$/ });
    for (let i = 0; i < 6 && await remove.count(); i++) await remove.first().click();
    await order.getByRole('button', { name: 'Choose works' }).click();
    const dialog = p.getByRole('dialog', { name: 'Choose works' });
    await dialog.waitFor();
    await dialog.getByText('Nomad Rover', { exact: true }).click();
    await dialog.getByRole('button', { name: 'Done' }).click();
    await order.getByRole('switch', { name: 'Show Exhibitions' }).click({ force: true });
    // 손잡이로 끌어서 옮기고 되돌리기
    const titles = () => order.locator('.lf-ge-card__title b').allTextContents();
    const before = await titles();
    const grip = order.getByRole('button', { name: `Move ${before[1]}`, exact: true });
    await grip.dragTo(order.locator('li.lf-ge-card').nth(0));
    expect((await titles())[0] === before[1], `dragging a section did not move it: ${await titles()}`);
    await grip.dragTo(order.locator('li.lf-ge-card').nth(1));
    expect(`${await titles()}` === `${before}`, `dragging back did not restore the order: ${await titles()}`);
    await order.getByRole('button', { name: 'Move Every work up' }).click();
    await saved();
    await p.reload();
    await order.getByRole('button', { name: /^About and philosophy/ }).click();
    expect(await p.getByLabel('Creative philosophy').inputValue() === philosophy, 'the draft was not saved');
    expect(!(await order.getByRole('switch', { name: 'Show Exhibitions' }).isChecked()), 'the hidden section was not saved');
    await visit();
    expect(!(await anon.locator('.lf-gal').count()) && !(await anon.getByText(philosophy).count()), 'a draft shows to visitors');
    await anon.goto(`${base}/@jun?preview=draft`, { waitUntil: 'networkidle' });
    expect(!(await anon.locator('.lf-gal').count()) && !(await anon.getByText(philosophy).count()), 'a visitor can read the draft preview');

    // 게시
    await p.locator('.lf-ge-head').getByRole('button', { name: 'Publish gallery' }).click();
    await p.getByText('Gallery published').waitFor({ timeout: 10000 });
    await p.locator('.lf-ge-head').getByText('Up to date').first().waitFor({ timeout: 10000 });
    await visit();
    await anon.locator('.lf-gal').waitFor();
    await anon.getByText(philosophy).waitFor();
    await anon.getByText('Technic', { exact: true }).waitFor();
    expect((await anon.locator('#gal-featured .lf-gal-card__title').allInnerTexts()).join('|') === 'Nomad Rover', 'the featured collection is wrong');
    expect(!(await anon.getByText(/^E2E draft/).count()), 'a draft work shows in the gallery');
    await shot(anon, 'public');

    // 게시한 뒤 저장한 이름 · 소개 · 새 공개 시리즈도 다시 게시하기 전에는 방문자에게 안 보인다
    {
      const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
      const userId = sql(`select id from users where email = 'jun@lefa.local'`);
      const [name, bio] = sql(`select display_name, bio from profiles where user_id = '${userId}'`).split('|');
      const editor = () => p.goto(`${base}/studio/portfolio`, { waitUntil: 'networkidle' });
      const publish = async () => {
        await p.locator('.lf-ge-head').getByRole('button', { name: 'Publish the changes' }).click();
        await p.locator('.lf-ge-head').getByText('Up to date').first().waitFor({ timeout: 10000 });
      };
      let sid = '';
      try {
        sql(`update profiles set display_name = 'Renamed ${stamp}', bio = 'New words ${stamp}' where user_id = '${userId}'`);
        sid = sql(`insert into series (owner_id, title, visibility) values ('${userId}', 'Fresh series ${stamp}', 'public') returning id`);
        await visit();
        const text = await anon.locator('.lf-gal').innerText();
        expect(!/Renamed|New words|Fresh series/.test(text), 'a saved profile or series change shows before publishing');
        expect((await anon.getByRole('heading', { level: 1 }).innerText()) === name, 'the visitor sees the new name before publishing');
        await editor();
        await p.getByText('Changes since publishing').waitFor({ timeout: 10000 });
        await p.getByRole('button', { name: /^About the artist/ }).click();
        await p.getByText(/Your gallery shows a new name, introduction and links after you publish/).waitFor();
        await publish();
        await visit();
        await anon.getByRole('heading', { level: 1, name: `Renamed ${stamp}` }).waitFor();
        await anon.locator('.lf-gal').getByText(`New words ${stamp}`).waitFor();
        await anon.locator('.lf-gal').getByRole('link', { name: new RegExp(`Fresh series ${stamp}`) }).waitFor();
      } finally {
        sql(`update profiles set display_name = '${name.replaceAll("'", "''")}', bio = '${(bio ?? '').replaceAll("'", "''")}' where user_id = '${userId}'`);
        if (sid) sql(`delete from series where id = '${sid}'`);
      }
      await editor(); await publish();
    }

    // 게시 뒤 고친 것은 방문자에게 안 보이고, 주인의 미리보기에만
    const tagline = `One ship a week ${stamp}`;
    await p.getByRole('button', { name: /^About the artist/ }).click();
    await p.getByLabel('One-line introduction').fill(tagline);
    await p.getByText('Changes since publishing').waitFor({ timeout: 10000 });
    await saved();
    await visit();
    expect(!(await anon.getByText(tagline).count()), 'an unpublished change shows to visitors');
    await p.goto(`${base}/@jun?preview=draft`, { waitUntil: 'networkidle' });
    await p.getByText(tagline).waitFor();

    // 접근성 (라이트 · 다크) · 390
    const problems = [];
    const axe = async (page, label) => {
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) problems.push(`${label}: ${v.id} × ${v.nodes.length} — ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    for (const theme of ['light', 'dark']) {
      await ctx.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
      await p.goto(`${base}/studio/portfolio`, { waitUntil: 'networkidle' }); await axe(p, `${theme} editor`); await shot(p, `editor-${theme}`);
      await p.goto(`${base}/@jun`, { waitUntil: 'networkidle' }); await axe(p, `${theme} gallery`); await shot(p, `gallery-${theme}`);
    }
    expect(!problems.length, `accessibility problems:\n${problems.join('\n')}`);

    const phone = await b.newContext({ storageState: await ctx.storageState(), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage()); m.on('pageerror', (e) => errors.push(e.message));
    const check = async (label, root) => {
      expect(await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${label} is wider than the phone`);
      await m.evaluate(findSmallTargets, 44);
      const small = (await m.evaluate(`(${findSmallTargets})(44, true)`)).filter((x) => !x.inline);
      const mine = small.length ? await m.locator(`${root} [data-small]`).evaluateAll((els) => els.map((e) => `${e.tagName}.${e.className} ${e.textContent.slice(0, 30)}`)) : [];
      expect(!mine.length, `${label}: targets under 44px: ${mine.join(' | ')}`);
    };
    await m.goto(`${base}/studio/portfolio`, { waitUntil: 'networkidle' });
    await check('the editor', '.lf-ge');
    await m.getByRole('radio', { name: 'Visitor preview' }).click();
    await m.getByRole('region', { name: 'Preview of the visitor page' }).waitFor();
    await check('the preview', '.lf-ge');
    await shot(m, 'phone-preview');
    await m.goto(`${base}/@jun`, { waitUntil: 'networkidle' });
    await check('the gallery', '.lf-gal');
    await shot(m, 'phone-gallery');
    await phone.close();

    // 전시관에서 이어지는 화면: 방문자의 시리즈 카드 · 전시 줄, 주인의 시리즈 · 전시 편집과 QR 라벨이 실제로 열린다. 시리즈 · 전시는 DB에 직접 심는다
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const userId = sql(`select id from users where email = 'jun@lefa.local'`);
    const pick = `select id from projects where owner_id = '${userId}' and status = 'published' and visibility = 'public' and origin is null and published_cover_media_id is not null order by published_at desc limit 2`;
    const sid = sql(`insert into series (owner_id, title, visibility) values ('${userId}', 'E2E gallery series', 'public') returning id`);
    const eid = sql(`insert into exhibitions (owner_id, title, visibility, mode) values ('${userId}', 'E2E gallery show', 'public', 'page') returning id`);
    try {
      sql(`insert into series_works (series_id, project_id, position) select '${sid}', w.id, row_number() over () from (${pick}) w`);
      sql(`insert into exhibits (exhibition_id, project_id, position) select '${eid}', w.id, row_number() over () from (${pick}) w`);
      sql(`update portfolios set published = '{}'::jsonb where user_id = '${userId}'`); // 위에서 숨긴 섹션까지 모두 보이게
      for (const [title, path] of [['E2E gallery series', `/@jun/series/${sid}`], ['E2E gallery show', `/exhibitions/${eid}`]]) {
        await visit();
        const link = anon.locator('.lf-gal').getByRole('link', { name: new RegExp(title) });
        const img = link.locator('img').first();
        if (await img.count()) { await img.scrollIntoViewIfNeeded(); await anon.waitForFunction((el) => el.complete && el.naturalWidth > 0, await img.elementHandle()); }
        await link.click();
        await anon.waitForURL((u) => u.pathname === path);
        await anon.getByRole('heading', { level: 1, name: title }).waitFor();
      }
      for (const [section, title, path] of [[/^Series/, 'E2E gallery series', `/studio/portfolio/series/${sid}`], [/^Exhibitions/, 'E2E gallery show', `/studio/portfolio/exhibitions/${eid}`]]) {
        await p.goto(`${base}/studio/portfolio`, { waitUntil: 'networkidle' });
        await order.getByRole('button', { name: section }).click();
        await order.getByRole('link', { name: new RegExp(title) }).click();
        await p.waitForURL((u) => u.pathname === path);
        await p.getByLabel(section.source.includes('Series') ? 'Title' : 'Exhibition name').first().waitFor();
      }
      await p.goto(`${base}/studio/portfolio`, { waitUntil: 'networkidle' });
      await p.getByRole('link', { name: 'QR label' }).filter({ visible: true }).first().click();
      await p.waitForURL((u) => u.pathname === '/studio/portfolio/labels' && u.searchParams.get('kind') === 'profile');
      await p.getByRole('heading', { name: 'Make a QR label' }).waitFor();
    } finally {
      sql(`delete from short_links where target_id in ('${sid}', '${eid}'); delete from series where id = '${sid}'; delete from exhibitions where id = '${eid}'`);
    }

    // 게시를 내리면 예전 화면
    await p.goto(`${base}/studio/portfolio`);
    await p.getByRole('button', { name: 'Take down' }).click();
    await p.locator('.lf-confirm .ult-dialog__footer button').last().click();
    await p.getByText('Gallery taken down').waitFor({ timeout: 10000 });
    await visit();
    expect(await anon.locator('.lf-profile-head').count() === 1 && !(await anon.locator('.lf-gal').count()), 'the plain profile did not come back');
    await anon.context().close(); await ctx.close();
    expect(!errors.length, `page errors: ${[...new Set(errors)].slice(0, 3).join(' | ')}`);
  },
};
