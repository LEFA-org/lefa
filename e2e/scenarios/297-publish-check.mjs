// 게시 확인 (S04, CREATOR_SPACE_ENABLED): 처음 게시 → 초안 수정(방문자는 그대로) → 비교 · 미리보기(남의 ?preview=1은 무시) → 그사이 바뀌면 아무것도 안 바뀜 →
// 교체(설계 참고용 배지) → 권한 바로 좁히기 → 390px → 게시 해제. axe(라이트 · 다크). 시드 계정(sana)에 작품을 하나 만들고 끝나면 지운다
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';

export default {
  name: 'Publish check: first publish, compare and preview the draft, stale page changes nothing, replace, narrow a permission, phone, unpublish, axe',
  tags: ['creator', 'studio', 'a11y', 'mobile'],
  async run({ b, base, expect, ready, artifacts }) {
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const [ownerId, mediaId] = sql(`select p.owner_id, pm.media_id from users u join projects p on p.owner_id = u.id and p.status = 'published' and p.origin is null
      join project_media_published pm on pm.project_id = p.id join media m on m.id = pm.media_id and m.kind = 'image' where u.email = 'sana@lefa.local' order by p.title, pm.position limit 1`).split('|');
    expect(mediaId, 'the seeded account has no published photo');
    const id = sql(`insert into projects (owner_id, slug, title, description, status, permissions, cover_media_id)
      select '${ownerId}', 'publish-check-' || floor(random() * 1e9)::int, 'Brass elephant', 'The trunk moves.', 'draft', permissions, '${mediaId}' from projects where owner_id = '${ownerId}' limit 1 returning id`);
    sql(`insert into project_media (project_id, media_id, position) values ('${id}', '${mediaId}', 0)`);
    /** 편집 화면이 초안에 남기는 것을 그대로 (다른 갈래의 편집 화면에 기대지 않는다) */
    const draft = (patch) => {
      const [title, description] = sql(`select title, description from projects where id = '${id}'`).split('|');
      const was = { title, description, designReference: false, 'permissions.sourceFile': 'not_shared' };
      const b64 = (o) => `convert_from(decode('${Buffer.from(JSON.stringify(o)).toString('base64')}', 'base64'), 'utf8')::jsonb`;
      sql(`insert into project_drafts (project_id, patch, base) values ('${id}', ${b64(patch)}, ${b64(Object.fromEntries(Object.keys(patch).map((k) => [k, was[k]])))})
        on conflict (project_id) do update set patch = project_drafts.patch || excluded.patch, base = project_drafts.base || excluded.base, updated_at = now()`);
    };

    const open = async (opts = {}) => { const c = await b.newContext({ viewport: { width: 1440, height: 900 }, ...opts }); return ready(await c.newPage()); };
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
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/297-${n}.png`, fullPage: true }); };

    try {
      const owner = await open({ colorScheme: 'dark' }); await login(owner);
      const anon = await open({ colorScheme: 'light' });
      const url = `${base}/studio/projects/${id}/publish`;
      if (process.env.E2E_CREATOR_SPACE === '0') {
        await owner.goto(url); await owner.getByRole('heading', { name: 'Page not found' }).waitFor();
        return;
      }
      /** 작품 화면의 제목. 열 수 없으면(404) null */
      const visit = async (page, query = '') => {
        const res = await page.goto(`${base}/projects/${id}${query}`);
        if (res.status() === 404) return null;
        await page.getByRole('heading', { level: 1 }).waitFor(); return page.getByRole('heading', { level: 1 }).innerText();
      };

      // 처음 게시: 권리를 확인해야 눌린다
      await owner.goto(url);
      await owner.getByRole('heading', { level: 2, name: 'When you publish for the first time' }).waitFor();
      const publish = owner.getByRole('button', { name: 'Publish', exact: true });
      expect(await publish.isDisabled(), 'Publish is enabled before confirming the rights');
      expect((await visit(anon)) === null, 'a draft is open to visitors');
      await axe(owner, 'first publish dark', '.lf-pub'); await shot(owner, 'first');
      await owner.getByText('I have the right to share these photos and this model').click();
      await publish.click();
      // 스토리가 없는 첫 게시: 스토리 쓰기 안내 (316). 게시 확인을 다시 열면 바뀐 것이 없다
      await owner.getByRole('heading', { level: 2, name: 'Now tell its story' }).waitFor();
      await owner.goto(url);
      await owner.getByRole('heading', { level: 2, name: 'What changed: 0' }).waitFor();
      expect((await visit(anon)) === 'Brass elephant', 'the published work is not visible');

      // 초안 수정: 방문자는 그대로
      draft({ title: 'DRAFT steam elephant', description: 'DRAFT: legs move too.', designReference: true, 'permissions.sourceFile': 'everyone' });
      await owner.goto(url);
      await owner.getByRole('heading', { level: 2, name: 'What changed: 4' }).waitFor();
      await owner.getByTestId('pub-before').getByText('Brass elephant').waitFor();
      await owner.getByTestId('pub-after').getByText('DRAFT steam elephant').waitFor();
      await axe(owner, 'compare dark', '.lf-pub'); await shot(owner, 'compare');
      await owner.emulateMedia({ colorScheme: 'light' }); await axe(owner, 'compare light', '.lf-pub'); await owner.emulateMedia({ colorScheme: 'dark' });
      expect((await visit(anon)) === 'Brass elephant' && !(await anon.content()).includes('DRAFT'), 'the draft reaches visitors');
      // 남의 ?preview=1은 무시
      expect((await visit(anon, '?preview=1')) === 'Brass elephant' && !(await anon.content()).includes('DRAFT'), 'preview=1 shows the draft to a visitor');
      // 주인의 미리보기: 탭을 옮겨도 이어진다
      await owner.getByRole('link', { name: 'Preview after replacing' }).click();
      await owner.getByRole('heading', { level: 1, name: 'DRAFT steam elephant' }).waitFor();
      await owner.getByText('This is how visitors will see it.').waitFor();
      await owner.getByText('For design reference').first().waitFor();
      await owner.locator('.lf-proj-tabs').getByRole('link', { name: /^Gallery/ }).click();
      await owner.waitForURL((u) => u.searchParams.get('tab') === 'gallery' && u.searchParams.get('preview') === '1');
      await axe(owner, 'preview dark', '.lf-preview__bar'); await shot(owner, 'preview');

      // 화면을 연 뒤에 바뀌면 아무것도 게시하지 않는다
      await owner.goto(url);
      await owner.getByRole('button', { name: 'Replace with the changes' }).waitFor();
      draft({ description: 'DRAFT: typed in another tab.' });
      await owner.getByRole('button', { name: 'Replace with the changes' }).click();
      await owner.getByText('This work changed after you opened this page. Check it again.').first().waitFor();
      expect((await visit(anon)) === 'Brass elephant', 'a stale page published');
      await owner.getByTestId('pub-after').getByText('DRAFT: typed in another tab.').waitFor();

      // 교체
      await owner.getByRole('button', { name: 'Replace with the changes' }).click();
      await owner.getByRole('heading', { level: 2, name: 'What changed: 0' }).waitFor();
      expect((await visit(anon)) === 'DRAFT steam elephant', 'the replacement is not visible');
      await anon.getByText('For design reference').first().waitFor();

      // 좁히는 권한은 바로. 팔로워만이던 작품은 다시 켜도 팔로워만이다 (PRD R19)
      sql(`update projects set permissions = permissions || '{"viewModel":"followers"}' where id = '${id}'`);
      await owner.goto(url);
      const spin = owner.locator('.lf-pub__switch', { has: owner.getByRole('switch', { name: 'Spin it in 3D' }) });
      await spin.click();
      await owner.getByText('Applied right away').first().waitFor();
      expect(sql(`select permissions->>'viewModel' from projects where id = '${id}'`) === 'nobody', 'narrowing was not applied at once');
      await spin.click();
      await owner.waitForFunction(() => document.querySelector('[aria-label="Spin it in 3D"]')?.checked === true);
      const back = sql(`select patch->>'permissions.viewModel' from project_drafts where project_id = '${id}'`);
      expect(back === 'followers', `turning 3D back on widened the audience to ${back}`);

      // 390px: 가로 스크롤 없음, 44px
      const phone = await open({ viewport: { width: 390, height: 844 }, colorScheme: 'light', hasTouch: true, isMobile: true }); await login(phone);
      await phone.goto(url); await phone.getByRole('heading', { level: 2, name: 'Choose separately' }).waitFor();
      await phone.waitForTimeout(500); await settle(phone);
      const r = await phone.evaluate(() => ({
        over: document.documentElement.scrollWidth - window.innerWidth,
        small: [...document.querySelectorAll('.lf-pub button, .lf-pub a[href], .lf-pub .ult-choice')].map((el) => ({ box: el.getBoundingClientRect(), text: (el.getAttribute('aria-label') || el.textContent || el.className).trim().slice(0, 30) }))
          .filter((x) => x.box.width > 0 && (x.box.width < 43.5 || x.box.height < 43.5)).map((x) => `${x.text} ${Math.round(x.box.width)}×${Math.round(x.box.height)}`),
      }));
      expect(r.over <= 0, `phone: horizontal scroll of ${r.over}px`);
      expect(!r.small.length, `phone: small targets ${r.small.join(', ')}`);
      await axe(phone, 'phone light', '.lf-pub'); await shot(phone, 'phone');

      // 게시 해제
      await owner.getByRole('button', { name: 'Unpublish…' }).click();
      const dialog = owner.getByRole('dialog');
      await dialog.getByText('Copies people already saved can’t be taken back').waitFor();
      await axe(owner, 'unpublish dialog', '.lf-confirm');
      await dialog.getByRole('button', { name: 'Unpublish', exact: true }).click();
      await owner.getByRole('button', { name: 'Publish', exact: true }).waitFor();
      expect((await visit(anon)) === null, 'the work is still open after unpublishing');
      expect(!a11y.length, `axe: ${a11y.join('\n')}`);
    } finally {
      sql(`delete from projects where id = '${id}'`);
    }
  },
};
