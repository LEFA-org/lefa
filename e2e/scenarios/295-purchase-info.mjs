// 작품 화면의 "구매 정보" (C01 · PRD R13, CREATOR_SPACE_ENABLED): 게시한 스토리의 본문 뒤 한 구역에 설명서 · 부품 · 판매 링크가 모이고 예전 카드는 사라진다 →
// 내려받기를 끄면 CSV가 없고, 숨긴 링크는 안 나가고, 공개한 것이 없는 작품에는 구역이 없다. 390px · axe(라이트 · 다크). 시드 작품을 쓰고 끝나면 되돌린다
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';

export default {
  name: 'Purchase info: instructions, parts and shop links gathered after the story, download switch and hidden link respected, absent when nothing is shared, phone, axe',
  tags: ['creator', 'a11y', 'mobile'],
  async run({ b, base, expect, ready, artifacts }) {
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const work = (where) => sql(`select p.id from projects p where p.status = 'published' and p.visibility = 'public' and ${where} order by p.title limit 1`);
    const full = work(`p.current_revision_id is not null and p.kind = 'buildable'`);
    const bare = work(`p.current_revision_id is null and not exists (select 1 from external_links x where x.project_id = p.id)`);
    expect(full && bare, 'the seed has no published buildable work or no published photo work');
    const permissions = sql(`select permissions::text from projects where id = '${full}'`);
    const story = JSON.stringify({ blocks: [{ id: 'st1', type: 'statement', hidden: false, data: { title: '', text: 'Built to be looked at closely.' } }] });
    const open = async (opts = {}, locale) => {
      const c = await b.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
      if (locale) await c.addCookies([{ name: 'lefa_lang', value: locale, url: base }]);
      return ready(await c.newPage());
    };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await page.waitForTimeout(500); await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).include('.lf-buy').analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/295-${n}.png`, fullPage: true }); };
    const anon = await open({ colorScheme: 'light' });
    const visit = async (page, id) => { await page.goto(`${base}/projects/${id}`); await page.getByRole('heading', { level: 1 }).waitFor(); };
    const section = anon.locator('#purchase');

    try {
      for (const id of [full, bare]) sql(`insert into work_stories (work_id, draft, version, published, published_at) values ('${id}', '${story}', 1, '${story}', now()) on conflict (work_id) do update set published = excluded.published`);
      sql(`insert into external_links (project_id, kind, label, url) values ('${full}', 'paid', 'E2E booklet', 'https://brickshop.example/booklet')`);
      sql(`update projects set permissions = permissions || '{"allowDownloads": true}'::jsonb where id = '${full}'`);

      if (process.env.E2E_CREATOR_SPACE === '0') {
        await visit(anon, full);
        expect((await section.count()) === 0, 'the section shows with creator space off');
        return;
      }

      await visit(anon, full);
      await section.getByRole('heading', { name: 'Buying information' }).waitFor();
      await section.getByRole('heading', { name: 'Parts list' }).waitFor();
      await section.getByRole('heading', { name: 'E2E booklet · brickshop.example' }).waitFor();
      await section.getByText('Paid · another site').waitFor();
      await section.getByRole('button', { name: 'Report the E2E booklet link' }).waitFor();
      expect((await anon.getByRole('region', { name: 'License and use' }).count()) === 0, 'the old license card is still there');
      expect((await anon.getByRole('heading', { name: 'Elsewhere' }).count()) === 0, 'the old links card is still there');
      await section.getByRole('button', { name: 'Download (CSV · XML)' }).click();
      await anon.getByRole('menuitem', { name: 'CSV' }).waitFor();
      await anon.keyboard.press('Escape');
      await axe(anon, 'light'); await shot(anon, 'desktop-light');

      const ko = await open({ colorScheme: 'dark' }, 'ko'); await visit(ko, full);
      await ko.locator('#purchase').getByRole('heading', { name: '구매 정보' }).waitFor();
      await axe(ko, 'dark'); await shot(ko, 'desktop');
      for (const colorScheme of ['dark', 'light']) {
        const phone = await open({ viewport: { width: 390, height: 844 }, colorScheme, hasTouch: true, isMobile: true }, 'ko');
        await visit(phone, full); await phone.locator('#purchase').waitFor();
        await phone.waitForTimeout(500); await settle(phone);
        const r = await phone.evaluate(() => ({
          over: document.documentElement.scrollWidth - window.innerWidth,
          small: [...document.querySelectorAll('#purchase button, #purchase a[href]')].map((el) => ({ box: el.getBoundingClientRect(), text: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30) }))
            .filter((x) => x.box.width > 0 && (x.box.width < 43.5 || x.box.height < 43.5)).map((x) => `${x.text} ${Math.round(x.box.width)}×${Math.round(x.box.height)}`),
        }));
        expect(r.over <= 0, `phone: horizontal scroll of ${r.over}px`);
        expect(!r.small.length, `phone: small targets ${r.small.join(', ')}`);
        await axe(phone, `phone ${colorScheme}`); await shot(phone, colorScheme === 'dark' ? 'phone' : 'phone-light');
      }

      // 내려받기를 끈 작품 · 운영자가 숨긴 링크
      sql(`update projects set permissions = permissions || '{"allowDownloads": false}'::jsonb where id = '${full}'`);
      sql(`update external_links set hidden_at = now() where project_id = '${full}' and label = 'E2E booklet'`);
      await visit(anon, full);
      await section.getByRole('link', { name: 'Download (XML)' }).waitFor();
      expect((await section.getByRole('button', { name: 'Download (CSV · XML)' }).count()) === 0, 'CSV is offered although downloads are off');
      expect(!(await anon.content()).includes('brickshop.example'), 'a hidden link reaches visitors');

      await visit(anon, bare);
      await anon.locator('.lf-story').waitFor();
      expect((await section.count()) === 0, 'the section shows although nothing is shared');
      await anon.getByRole('region', { name: 'License and use' }).waitFor();
      expect(!a11y.length, `axe: ${a11y.join('\n')}`);
    } finally {
      sql(`delete from external_links where project_id = '${full}' and label = 'E2E booklet'`);
      sql(`update projects set permissions = '${permissions.replace(/'/g, "''")}'::jsonb where id = '${full}'`);
      sql(`delete from work_stories where work_id in ('${full}', '${bare}')`);
    }
  },
};
