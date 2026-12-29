// 작가 전시관의 '소개와 철학' 구역 (A01, CREATOR_SPACE_ENABLED): 인용문 · 소개 · 관심 주제 · 링크 목록. 값이 없는 칸은 숨고, 방문자는 게시한 값만,
// 편집 화면의 미리보기는 초안을 같은 모양으로. 긴 철학은 글씨를 줄인다. axe(라이트 · 다크) · 390. 값은 DB에 직접 심고 끝나면 되돌린다 (시드 계정 jun)
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';
import { findSmallTargets, ready } from '../lib.mjs';

export default {
  name: 'gallery intro: quote, introduction, topics and link list; empty parts are hidden',
  tags: ['studio', 'portfolio', 'creator', 'mobile', 'a11y'],
  async run({ b, base, expect, artifacts }) {
    if (process.env.E2E_CREATOR_SPACE === '0') return;
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const lit = (s) => `'${String(s).replaceAll("'", "''")}'`;
    const userId = sql(`select id from users where email = 'jun@lefa.local'`);
    const before = JSON.parse(sql(`select json_build_object('bio', bio, 'links', links) from profiles where user_id = '${userId}'`));
    const gallery = sql(`select row_to_json(x) from portfolios x where user_id = '${userId}'`);
    const profile = (bio, links) => sql(`update profiles set bio = ${lit(bio)}, links = ${lit(JSON.stringify(links))}::jsonb where user_id = '${userId}'`);
    const put = (published, draft = published) => sql(`insert into portfolios (user_id, draft, published, published_at) values ('${userId}', ${lit(JSON.stringify(draft))}::jsonb, ${lit(JSON.stringify(published))}::jsonb, now())
      on conflict (user_id) do update set draft = excluded.draft, published = excluded.published, published_at = excluded.published_at`);
    const links = [{ kind: 'website', label: 'My workshop', url: 'https://workshop.example.com/about' }, { kind: 'instagram', label: 'Instagram', url: 'https://www.instagram.com/lefa' }];
    const bio = 'I build animals with their gears showing, and every one has a joint that really moves.';
    const philosophy = 'When the mechanism is not hidden,\nthe machine looks alive.';
    const full = { philosophy, interests: ['Technic', 'Steampunk', 'Moving joints'] };

    const desktop = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const anon = ready(await desktop.newPage());
    const errors = []; anon.on('pageerror', (e) => errors.push(e.message));
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/315-${n}.png`, fullPage: true }); };
    const sec = anon.locator('#gal-intro');
    const visit = () => anon.goto(`${base}/@jun`, { waitUntil: 'networkidle' });
    try {
      profile(bio, links);
      put(full, { ...full, philosophy: 'Only a draft sentence.' });

      // 방문자: 게시한 값 그대로
      await visit();
      const quote = sec.locator('blockquote');
      expect((await quote.innerText()).includes('the machine looks alive.') && !(await anon.getByText('Only a draft sentence.').count()), 'the published philosophy is not what visitors see');
      expect(await quote.evaluate((e) => getComputedStyle(e).fontSize) === '34px', 'a short philosophy should be large');
      await sec.getByText(bio).waitFor();
      expect((await sec.getByRole('list', { name: 'Topics of interest' }).getByRole('listitem').count()) === 3, 'topics are missing');
      const rows = sec.locator('.lf-gal-links a');
      expect((await rows.count()) === 2, 'links are missing');
      expect((await rows.first().innerText()).replace(/\s+/g, ' ') === 'My workshop workshop.example.com' && (await rows.nth(1).innerText()).includes('instagram.com'), 'a link row should show its name and site');
      expect((await rows.first().getAttribute('href')) === links[0].url, 'the link goes elsewhere');
      const [about, card] = [await sec.locator('.lf-gal-intro__about').boundingBox(), await sec.locator('.lf-gal-links').boundingBox()];
      expect(card.x > about.x + about.width && Math.round(card.width) === 360, 'the link list should sit beside the introduction on a desktop');

      // 편집 화면의 미리보기: 같은 모양, 초안의 글
      const login = ready(await desktop.newPage());
      await login.goto(`${base}/login`); await login.fill('input[name=email]', 'jun@lefa.local'); await login.fill('input[name=password]', 'lefa-demo-1');
      await Promise.all([login.waitForURL((u) => !u.pathname.startsWith('/login')), login.click('button[type=submit]')]);
      await login.goto(`${base}/studio/portfolio`, { waitUntil: 'networkidle' });
      const preview = login.getByRole('region', { name: 'Preview of the visitor page' });
      await preview.locator('#gal-intro blockquote', { hasText: 'Only a draft sentence.' }).waitFor();
      await preview.locator('#gal-intro .lf-gal-links a').first().waitFor();
      await shot(login, 'editor');

      // 접근성 (라이트 · 다크) · 390
      const problems = [];
      for (const theme of ['light', 'dark']) {
        await desktop.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
        await visit();
        await anon.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
        const r = await new AxeBuilder({ page: anon }).include('#gal-intro').withTags(['wcag2a', 'wcag2aa']).analyze();
        for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) problems.push(`${theme}: ${v.id} × ${v.nodes.length}`);
        await shot(anon, `public-${theme}`);
        const phone = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        await phone.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
        const m = ready(await phone.newPage()); m.on('pageerror', (e) => errors.push(e.message));
        await m.goto(`${base}/@jun`, { waitUntil: 'networkidle' });
        expect(await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'the gallery is wider than the phone');
        const small = (await m.evaluate(`(${findSmallTargets})(44, true)`)).filter((x) => !x.inline);
        const mine = small.length ? await m.locator('#gal-intro [data-small]').count() : 0;
        expect(!mine, `${mine} targets under 44px in the introduction`);
        const [a, c] = [await m.locator('.lf-gal-intro__about').boundingBox(), await m.locator('.lf-gal-links').boundingBox()];
        expect(c.y > a.y + a.height && Math.abs(c.width - a.width) < 2, 'on a phone the links go under the introduction at full width');
        await shot(m, `phone-${theme}`);
        await phone.close();
      }
      expect(!problems.length, `accessibility problems: ${problems.join(' | ')}`);

      // 값이 없는 칸은 숨는다
      put({ interests: full.interests });
      await visit();
      expect(!(await sec.locator('blockquote').count()) && !(await sec.getByText('Creative philosophy').count()), 'an empty philosophy still shows');
      expect((await sec.locator('.lf-gal-intro__more').evaluate((e) => getComputedStyle(e).borderTopWidth)) === '0px', 'a divider without a quote');
      profile('', []);
      put({ philosophy: 'x'.repeat(30) + ' and on. '.repeat(20) });
      await visit();
      expect(!(await sec.locator('.lf-gal-intro__more').count()), 'the lower row should be gone');
      expect(await sec.locator('blockquote').getAttribute('data-long') === 'true', 'a long philosophy should use smaller type');
      put({});
      await visit();
      await anon.locator('.lf-gal').waitFor();
      expect(!(await sec.count()), 'an empty section still shows');
    } finally {
      profile(before.bio ?? '', before.links ?? []);
      sql(`delete from portfolios where user_id = '${userId}'`);
      if (gallery) sql(`insert into portfolios select * from json_populate_record(null::portfolios, ${lit(gallery)}::json)`);
      await desktop.close();
    }
    expect(!errors.length, `page errors: ${[...new Set(errors)].slice(0, 3).join(' | ')}`);
  },
};
