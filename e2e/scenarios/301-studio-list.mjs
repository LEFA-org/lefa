// 작업실 작품 목록 (S01, CREATOR_SPACE_ENABLED): 이어서 작업 카드 · 초안/게시됨/수정 중/보관 탭 · "방문자에게 보이는 것" · 마지막 작업 ·
// axe(라이트 · 다크) · 휴대폰 390(넘치지 않음 · 누름 칸 44px). 자기 계정을 만들고, 게시 · 수정 중 · 보관 상태는 DB에 심는다
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AxeBuilder } from '@axe-core/playwright';
import { createWork, findSmallTargets, finishWelcome, ready } from '../lib.mjs';

const photo = fileURLToPath(new URL('../../apps/worker/seed/photos/00.jpg', import.meta.url));

export default {
  name: 'studio work list: pick up where you left off, tabs, what visitors see',
  tags: ['studio', 'creator', 'mobile', 'a11y'],
  async run({ b, base, expect, artifacts }) {
    if (process.env.E2E_CREATOR_SPACE === '0') return;
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const p = ready(await ctx.newPage());
    const errors = []; p.on('pageerror', (e) => errors.push(e.message));
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/301-${n}.png`, fullPage: true }); };

    const email = `e2e-list-${Date.now()}@lefa.local`;
    await p.goto(`${base}/signup`);
    await p.fill('input[name=name]', 'List Tester'); await p.fill('input[name=email]', email); await p.fill('input[name=password]', 'testing-123');
    await p.getByText('I’m 14 or older').click(); await p.getByText('I agree to the Terms').click();
    await p.click('button[type=submit]');
    await finishWelcome(p);

    const make = async (title, withPhoto) => {
      const { id } = await createWork(p, { base, title });
      if (withPhoto) { await p.setInputFiles('input[type=file][accept^="image/jpeg"][multiple]', photo); await p.locator('.lf-sc__row[data-cover]').waitFor({ state: 'attached', timeout: 10000 }); }
      return id;
    };
    const alpha = await make('List Alpha', true);
    const rover = await make('List Rover', true);
    const chess = await make('List Chess', false);
    // Alpha: 지난달에 게시하고 제목을 고치는 중. Rover: 표지를 아직 안 고름. Chess: 보관
    sql(`update projects set status = 'published', visibility = 'public', published_at = now() - interval '30 days', published_cover_media_id = cover_media_id, production_method = 'physical' where id = '${alpha}';
      insert into project_media_published (project_id, media_id, position) select project_id, media_id, position from project_media where project_id = '${alpha}';
      insert into project_drafts (project_id, patch, base, edit_area, updated_at) values ('${alpha}', '{"title":"List Alpha II"}', '{"title":"List Alpha"}', 'overview', now());
      update projects set cover_media_id = null where id = '${rover}';
      update projects set status = 'archived' where id = '${chess}'`);

    const list = `${base}/studio/projects`;
    await p.goto(list, { waitUntil: 'networkidle' });
    const resume = p.getByRole('region', { name: 'Pick up where you left off' });
    expect(await resume.getByRole('listitem').count() === 2, 'two works should be waiting');
    expect(await resume.getByRole('link', { name: /List Alpha II.*Not published yet · 1 changed/s }).getAttribute('href') === `/studio/projects/${alpha}/publish`, 'the edited work does not lead to the publish check');
    expect(await resume.getByRole('link', { name: /List Rover.*Photos: 1 · pick a cover/s }).getAttribute('href') === `/studio/projects/${rover}?tab=showcase&section=photos`, 'the draft does not lead to its photos');
    expect(!(await resume.getByText('List Chess').count()), 'an archived work is in the resume cards');

    for (const [name, n] of [['All', 3], ['Draft', 1], ['Published', 1], ['Editing changes', 1], ['Archived', 1]]) {
      const text = (await p.getByRole('tab', { name: new RegExp(`^${name}`) }).innerText()).replace(/\D/g, '');
      expect(Number(text) === n, `tab ${name} counts ${text}, not ${n}`);
    }
    const row = (title) => p.locator('tbody tr', { has: p.getByRole('link', { name: title }) });
    expect(await row(/List Alpha II/).getByText('Editing changes', { exact: true }).count() === 1, 'no "Editing changes" tag');
    expect(await row(/List Alpha II/).locator('.lf-wl__wide', { hasText: /^The version from / }).isVisible(), 'the visitor column does not name the published version');
    expect(await row(/List Rover/).getByText('Only you can see it').isVisible(), 'the draft is not marked as only mine');
    expect(!(await p.locator('tbody input[type=checkbox]').count()), 'checkboxes show outside the Draft tab');
    await shot(p, 'all');

    const axe = async (page, label) => {
      const r = await new AxeBuilder({ page }).include('.lf-wl').withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(!r.violations.length, `axe (${label}): ${r.violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target).join(',')}`).join(' | ')}`);
    };
    await axe(p, 'dark or default');
    await ctx.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    await p.goto(list, { waitUntil: 'networkidle' }); await axe(p, 'light');
    await ctx.addCookies([{ name: 'lefa_theme', value: 'dark', url: base }]);
    await p.goto(list, { waitUntil: 'networkidle' }); await axe(p, 'dark');

    await p.getByRole('tab', { name: /^Editing changes/ }).click();
    await p.waitForURL(/status=editing/);
    await resume.waitFor({ state: 'detached' });
    expect(await p.locator('tbody tr').count() === 1, 'the editing tab lists more than the edited work');

    const phone = await b.newContext({ storageState: await ctx.storageState(), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage()); m.on('pageerror', (e) => errors.push(e.message));
    for (const [path, label] of [[list, 'phone'], [`${list}?status=draft`, 'phone draft tab']]) {
      await m.goto(path, { waitUntil: 'networkidle' });
      expect(await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${label}: wider than the screen`);
      const small = (await m.evaluate(`(${findSmallTargets})(44, true)`)).filter((x) => !x.inline);
      const mine = small.length ? await m.locator('.lf-wl [data-small]').evaluateAll((els) => els.map((e) => `${e.tagName}.${e.className} ${e.textContent.slice(0, 30)}`)) : [];
      expect(!mine.length, `${label}: targets under 44px: ${mine.join(' | ')}`);
      await axe(m, label);
      await shot(m, label.replace(/\W+/g, '-'));
    }
    await m.goto(list, { waitUntil: 'networkidle' });
    await m.getByText(/^Visitors still see The version from /).waitFor();
    await phone.close();

    // 보관에서 꺼내면 초안
    await p.goto(`${list}?status=archived`, { waitUntil: 'networkidle' });
    await row(/List Chess/).getByRole('button', { name: 'Unarchive' }).click();
    await p.getByRole('heading', { name: 'No works match' }).or(p.getByText('No works match')).first().waitFor({ timeout: 10000 });
    await p.goto(`${list}?status=draft`, { waitUntil: 'networkidle' });
    await row(/List Chess/).waitFor();
    expect(await p.locator('tbody input[type=checkbox]').count() === 2, 'the Draft tab has no bulk selection');
    await ctx.close();
    expect(!errors.length, `page errors: ${[...new Set(errors)].slice(0, 3).join(' | ')}`);
  },
};
