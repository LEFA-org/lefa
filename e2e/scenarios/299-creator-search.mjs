// 검색 E02 (CREATOR_SPACE_ENABLED): 작품 · 작가 · 시리즈 · 전시 · 게시물 탭, 주제 · 제작 방식 · 감상 방식 거르기(주소에 남는다), 조건 하나씩 풀기 · 결과 없음,
// 작품을 보고 돌아오면 조건 · 위치 그대로, 휴대폰 거르기 시트 · 44px · 390px, 비공개 · 링크 공개는 나오지 않음. axe(라이트 · 다크).
// 시드 계정 jun의 공개 작품에 값을 붙이고 시리즈 · 전시를 만들었다가 끝나면 되돌린다. E2E_CREATOR_SPACE=0이면 예전 탭만 본다
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';
import { findSmallTargets } from '../lib.mjs';

export default {
  name: 'Search (creator space): series and exhibition tabs, topic · build method · ways-to-view filters in the URL, take conditions off, no results, back keeps place, phone sheet, only public things, axe',
  tags: ['creator', 'search', 'a11y', 'mobile'],
  async run({ b, base, expect, ready, artifacts }) {
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const open = async (opts = {}) => { const c = await b.newContext({ viewport: { width: 1440, height: 640 }, ...opts }); return ready(await c.newPage()); };
    const tabs = (page) => page.getByRole('navigation', { name: 'Result types' }).getByRole('link');
    if (process.env.E2E_CREATOR_SPACE === '0') {
      const page = await open(); await page.goto(`${base}/search?q=space`);
      await tabs(page).first().waitFor();
      expect((await tabs(page).count()) === 3, 'the old search shows other tabs');
      return;
    }

    const [owner, egg, dropship] = sql(`select u.id, (select id from projects where owner_id = u.id and title = 'Egg Fighter'), (select id from projects where owner_id = u.id and title = 'Classic Space Dropship') from users u where u.email = 'jun@lefa.local'`).split('|');
    expect(owner && egg && dropship, 'the seeded works are missing');
    const before = sql(`select json_agg(json_build_object('id', id, 'm', production_method, 't', topics)) from projects where id in ('${egg}', '${dropship}')`);
    const a11y = [];
    const axe = async (page, label) => {
      await page.waitForTimeout(500); await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).include('body').exclude('.lf-header').analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/299-${n}.png`, fullPage: true }); };
    const titles = (page) => page.locator('.lf-sw__title').allTextContents();
    const waitTitles = async (page, want) => {
      let got = [];
      for (let i = 0; i < 40; i++) { got = (await titles(page)).sort(); if (got.join() === [...want].sort().join()) return; await page.waitForTimeout(250); }
      expect(false, `works are ${got.join(', ')} (${page.url()}), expected ${want.join(', ')}`);
    };

    try {
      sql(`update projects set production_method = 'physical', topics = array['technique'] where id = '${egg}'`);
      sql(`update projects set production_method = 'digital', topics = array['story'] where id = '${dropship}'`);
      for (const [title, visibility] of [['E2E299 space fleet', 'public'], ['E2E299 space secret', 'private'], ['E2E299 space link', 'unlisted']]) {
        sql(`with s as (insert into series (owner_id, title, visibility) values ('${owner}', '${title}', '${visibility}') returning id) insert into series_works (series_id, project_id, position) select id, '${egg}', 0 from s`);
        sql(`insert into exhibitions (owner_id, title, mode, visibility, starts_on, ends_on) values ('${owner}', '${title.replace('E2E299', 'E2E299 show')}', 'page', '${visibility}', '2999-03-06', '2999-03-21')`);
      }

      const page = await open({ colorScheme: 'dark' });
      await page.goto(`${base}/search?q=space`, { waitUntil: 'networkidle' });
      const names = (await tabs(page).allTextContents()).map((s) => s.replace(/\d+/g, '').trim());
      expect(names.join() === 'Works,Artists,Series,Exhibitions,Posts', `tabs are ${names.join()}`);
      await page.locator('.lf-sf-also').getByText('E2E299 space fleet').waitFor();
      await axe(page, 'works dark'); await shot(page, 'works');

      // 조건은 주소에 남고, 조각을 눌러 하나씩 푼다
      const side = page.getByRole('complementary', { name: 'Filter' });
      await side.getByText('Building techniques', { exact: true }).click();
      await waitTitles(page, ['Egg Fighter']);
      await side.getByText('Story & expression', { exact: true }).click();
      await waitTitles(page, ['Egg Fighter', 'Classic Space Dropship']);
      await side.getByText('Physical', { exact: true }).click();
      await waitTitles(page, ['Egg Fighter']);
      await side.getByText('Photo', { exact: true }).click();
      await page.waitForURL((u) => u.searchParams.get('topic') === 'technique,story' && u.searchParams.get('method') === 'physical' && u.searchParams.get('view') === 'photo');
      await page.getByRole('button', { name: 'Remove Story & expression' }).click();
      await page.waitForURL((u) => u.searchParams.get('topic') === 'technique');
      expect((await page.locator('.lf-sw__meta').first().innerText()).includes('Photo'), 'the card does not say how to view it');

      // 작품을 보고 돌아오면 조건 · 위치 그대로
      await page.evaluate(() => window.scrollTo(0, 160));
      const url = page.url();
      await page.locator('.lf-sw__link').first().click();
      await page.waitForURL(/\/projects\//);
      await page.goBack(); await page.waitForURL(url);
      await waitTitles(page, ['Egg Fighter']);
      await page.waitForFunction(() => window.scrollY > 100, null, { timeout: 5000 });

      // 결과 없음 → 하나씩 풀기 → 모두 풀기
      await page.goto(`${base}/search?q=space&tab=projects&topic=technique&method=hybrid`, { waitUntil: 'networkidle' });
      await page.getByRole('heading', { name: 'No works match these conditions' }).waitFor();
      await axe(page, 'none dark'); await shot(page, 'none');
      await page.locator('.lf-sf-none').getByRole('button', { name: 'Remove Mixed' }).click();
      await waitTitles(page, ['Egg Fighter']);
      await page.goto(`${base}/search?q=space&tab=projects&method=hybrid`, { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: 'Remove all conditions' }).click();
      await page.waitForURL((u) => !u.searchParams.has('method'));

      // 시리즈 · 전시 탭: 전체 공개만
      const anon = await open({ colorScheme: 'light' });
      for (const tab of ['series', 'exhibitions']) {
        await anon.goto(`${base}/search?q=E2E299&tab=${tab}`, { waitUntil: 'networkidle' });
        await anon.locator('.lf-sr').first().waitFor();
        expect((await anon.locator('.lf-sr').count()) === 1, `${tab}: more than the public one`);
        const html = await anon.content();
        expect(!html.includes('space secret') && !html.includes('space link'), `${tab}: a private or link-only title is on the page`);
        await axe(anon, `${tab} light`);
      }
      await anon.goto(`${base}/search?q=space`, { waitUntil: 'networkidle' }); await axe(anon, 'works light');
      await anon.locator('.lf-sf-also a.lf-sr').first().click();
      await anon.waitForURL(/\/series\//);

      // 휴대폰: 거르기 시트
      for (const scheme of ['light', 'dark']) {
        const m = await open({ viewport: { width: 390, height: 844 }, colorScheme: scheme, hasTouch: true, isMobile: true });
        await m.goto(`${base}/search?q=space`, { waitUntil: 'networkidle' });
        const fits = async (label) => {
          const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          expect(over <= 0, `${label}: horizontal scroll of ${over}px`);
          const small = (await m.evaluate(findSmallTargets)).filter((s) => /lf-s[wfr]|drawer/.test(JSON.stringify(s)));
          expect(!small.length, `${label}: small targets ${JSON.stringify(small.slice(0, 4))}`);
        };
        await fits(`phone ${scheme}`); await axe(m, `phone ${scheme}`);
        await m.getByRole('button', { name: 'Filter', exact: true }).click();
        const sheet = m.getByRole('dialog');
        await sheet.getByRole('button', { name: 'Building techniques' }).click();
        await sheet.getByRole('button', { name: 'Show 1 work' }).waitFor();
        await fits(`sheet ${scheme}`); await axe(m, `sheet ${scheme}`); await shot(m, `sheet-${scheme}`);
        await sheet.getByRole('button', { name: 'Show 1 work' }).click();
        await m.getByRole('dialog').waitFor({ state: 'detached' });
        await m.getByRole('button', { name: 'Filter 1' }).waitFor();
        await waitTitles(m, ['Egg Fighter']);
        await fits(`filtered ${scheme}`); await shot(m, `phone-${scheme}`);
      }
      expect(!a11y.length, `axe: ${a11y.join('\n')}`);
    } finally {
      sql(`delete from series where title like 'E2E299 %'`);
      sql(`delete from exhibitions where title like 'E2E299 %'`);
      for (const p of JSON.parse(before || '[]')) sql(`update projects set production_method = ${p.m ? `'${p.m}'` : 'null'}, topics = array[${p.t.map((x) => `'${x}'`).join(',')}]::text[] where id = '${p.id}'`);
    }
  },
};
