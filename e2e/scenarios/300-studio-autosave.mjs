// 작업실 작품 편집 (S02, CREATOR_SPACE_ENABLED): 자동 저장 → 새로고침 → 두 탭 충돌(최신 불러오기 · 내 내용 · 사본) → 저장이 막혔을 때 · 느릴 때 · 다시 열었을 때 입력이 남는지 →
// 게시 중 작품은 공개본이 그대로 · 게시 확인 단추. 390px · 44px · axe(라이트 · 다크). 시드 계정 sana. 끄고 돌면(E2E_CREATOR_SPACE=0) 저장 단추가 그대로인지만 본다
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';
import { editorTab } from '../lib.mjs';

export default {
  name: 'Studio editor autosave: saves after a pause, survives reload, offline and slow saves, never overwrites another tab, published page unchanged until publishing, phone, axe',
  tags: ['creator', 'studio', 'a11y', 'mobile'],
  async run({ b, base, expect, ready, artifacts }) {
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const off = process.env.E2E_CREATOR_SPACE === '0';
    const draft = sql(`insert into projects (owner_id, slug, title, permissions) select id, 'e2e-autosave', 'Autosave draft', '{"viewModel":"everyone","viewParts":"everyone","sourceFile":"not_shared","allowDownloads":false,"allowComments":true,"allow3dComments":true,"allowBuilds":true,"license":"All rights reserved"}' from users where email = 'sana@lefa.local' returning id`);
    const [pub, pubTitle] = sql(`select p.id, p.title from users u join projects p on p.owner_id = u.id where u.email = 'sana@lefa.local' and p.status = 'published' and p.visibility = 'public' and p.origin is null
      order by (p.current_revision_id is null), p.title limit 1`).split('|');
    const titleOf = (id) => sql(`select title from projects where id = '${id}'`);
    const descOf = (id) => sql(`select description from projects where id = '${id}'`);
    const open = async (opts = {}) => {
      const c = await b.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
      const page = await ready(await c.newPage());
      await page.goto(`${base}/login`); await page.fill('input[name=email]', 'sana@lefa.local'); await page.fill('input[name=password]', 'lefa-demo-1');
      await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('button[type=submit]')]);
      return page;
    };
    const saved = (page) => page.locator('[data-testid=work-save][data-state=saved]').waitFor({ timeout: 20000 });
    const stateIs = (page, s) => page.locator(`[data-testid=work-save][data-state=${s}]`).waitFor({ timeout: 20000 });
    const title = (page) => page.getByRole('textbox', { name: /^Title/ });
    const desc = (page) => page.getByRole('textbox', { name: /^Description/ });
    const edit = (id) => `${base}/studio/projects/${id}`;
    const until = async (fn, want, label) => { for (let i = 0; i < 60; i++) { if (fn() === want) return; await new Promise((r) => setTimeout(r, 250)); } expect(false, `${label}: ${fn()} (wanted ${want})`); };
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/300-${n}.png`, fullPage: !n.includes('conflict') }); };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label, include) => {
      await page.waitForTimeout(400); await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).include(include).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} — ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const phoneOk = async (page, roots, label) => {
      await page.waitForTimeout(400); await settle(page);
      const r = await page.evaluate((sel) => ({
        over: document.documentElement.scrollWidth - window.innerWidth,
        small: [...document.querySelectorAll(sel)].flatMap((el) => [...el.querySelectorAll('button, a[href], select')]).map((el) => ({ box: el.getBoundingClientRect(), text: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30) }))
          .filter((x) => x.box.width > 0 && (x.box.width < 43.5 || x.box.height < 43.5)).map((x) => `${x.text} ${Math.round(x.box.width)}x${Math.round(x.box.height)}`),
      }), roots);
      expect(r.over <= 0, `${label}: horizontal scroll of ${r.over}px`);
      expect(!r.small.length, `${label}: small targets ${r.small.join(', ')}`);
    };

    try {
      const a = await open({ colorScheme: 'dark' });
      if (off) {
        await a.goto(edit(draft)); await a.getByRole('heading', { name: 'Basics' }).waitFor();
        await title(a).fill('Old save bar');
        await a.getByRole('button', { name: 'Save changes' }).click(); await until(() => titleOf(draft), 'Old save bar', 'flag off save');
        expect(await a.getByTestId('work-save').count() === 0, 'autosave status shows with the flag off');
        return;
      }

      // 1. 입력을 멈추면 저장 · 저장 단추 없음 · 새로고침해도 남는다
      await a.goto(edit(draft)); await saved(a);
      expect(await a.getByRole('button', { name: 'Save changes' }).count() === 0, 'the save button is still there');
      await desc(a).fill('A steam elephant with a boiler on its back.');
      await a.getByRole('checkbox', { name: 'Story & expression' }).check({ force: true });
      await a.getByText('For design reference', { exact: true }).click();
      await a.getByRole('radio', { name: 'Physical' }).or(a.getByRole('button', { name: 'Physical', exact: true })).or(a.getByRole('tab', { name: 'Physical' })).first().click();
      await stateIs(a, 'pending'); await saved(a);
      expect(sql(`select production_method || ' ' || array_to_string(topics, ',') || ' ' || design_reference from projects where id = '${draft}'`) === 'physical story true', `meta not saved: ${sql(`select production_method, topics, design_reference from projects where id = '${draft}'`)}`);
      await a.reload(); await saved(a);
      expect(await desc(a).inputValue() === 'A steam elephant with a boiler on its back.', 'the description did not come back after reload');
      expect(await a.getByRole('checkbox', { name: 'For design reference' }).isChecked(), 'the checkbox did not come back');

      // 2. 두 탭: 덮어쓰지 않고 묻는다 — 최신 내용 불러오기 / 내 내용으로 저장 / 사본으로 저장
      const other = await ready(await a.context().newPage());
      const clash = async (mine, theirs) => {
        await a.goto(edit(draft)); await saved(a); await other.goto(edit(draft)); await saved(other);
        await title(other).fill(theirs); await saved(other); await until(() => titleOf(draft), theirs, 'other tab save');
        await a.bringToFront(); await title(a).fill(mine);
        const dialog = a.getByRole('dialog', { name: 'Changed in another tab' }); await dialog.waitFor({ timeout: 20000 });
        expect(titleOf(draft) === theirs, 'the other tab was overwritten');
        await dialog.getByRole('cell', { name: mine }).waitFor(); await dialog.getByRole('cell', { name: theirs }).waitFor();
        return dialog;
      };
      let dialog = await clash('Mine one', 'Theirs one');
      await axe(a, 'conflict dark', '.ult-dialog'); await shot(a, 'conflict-1440');
      await Promise.all([a.waitForEvent('load'), dialog.getByRole('button', { name: 'Load the latest' }).click()]);
      await saved(a); expect(await title(a).inputValue() === 'Theirs one', 'load the latest did not show the saved title');
      dialog = await clash('Mine two', 'Theirs two');
      await dialog.getByRole('button', { name: 'Save mine', exact: true }).click();
      await saved(a); await until(() => titleOf(draft), 'Mine two', 'save mine');
      dialog = await clash('Mine three', 'Theirs three');
      await a.keyboard.press('Escape'); await stateIs(a, 'conflict');
      // 충돌을 고르기 전에도 겹치지 않은 권한은 저장된다
      await editorTab(a, 'Publish'); await a.locator('select[name=viewModel]').selectOption('nobody');
      await until(() => sql(`select permissions->>'viewModel' from projects where id = '${draft}'`), 'nobody', 'a permission while a conflict is open');
      expect(titleOf(draft) === 'Theirs three', 'the conflicting title was written'); await stateIs(a, 'conflict');
      await a.getByRole('button', { name: 'Compare both' }).click();
      await a.getByRole('dialog').getByRole('button', { name: 'Save mine as a copy' }).click();
      await a.waitForURL((u) => u.pathname.startsWith('/studio/projects/') && !u.pathname.endsWith(draft), { timeout: 20000 });
      await saved(a); expect(await title(a).inputValue() === 'Mine three', 'the copy does not carry my title');
      expect(titleOf(draft) === 'Theirs three', 'the original changed when saving a copy');
      await other.close();

      // 3. 저장이 막히면: 글은 화면에 남고, 다시 시도 · 나갔다 와도 되살아난다
      await a.goto(edit(draft)); await saved(a);
      const rpc = '**/api/rpc/work-draft/saveWorkDraft';
      await a.route(rpc, (r) => r.abort());
      await desc(a).fill('Typed while the network was down.');
      await stateIs(a, 'failed'); await a.getByTestId('work-save-failed').waitFor(); await shot(a, 'failed-1440');
      expect(await desc(a).inputValue() === 'Typed while the network was down.', 'the typed text was lost');
      // 떠날 때의 마지막 보내기(keepalive)도 막는다 — page.route는 그 요청을 잡지 못한다. 서버에는 없고 이 기기에만 남은 상태
      await a.evaluate(() => { const f = window.fetch.bind(window); window.fetch = (u, o) => (String(u).includes('saveWorkDraft') ? Promise.reject(new TypeError('offline')) : f(u, o)); });
      a.once('dialog', (d) => d.accept());
      await a.reload();
      await a.getByTestId('work-save-failed').waitFor({ timeout: 20000 });
      expect(descOf(draft) !== 'Typed while the network was down.', 'the text reached the server although saving was blocked');
      expect(await desc(a).inputValue() === 'Typed while the network was down.', 'the unsaved text did not come back after reload');
      await a.unroute(rpc);
      await a.getByTestId('work-save-failed').getByRole('button', { name: 'Try again' }).click();
      await saved(a); await until(() => descOf(draft), 'Typed while the network was down.', 'retry');

      // 4. 느린 응답: 보내는 동안 더 친 것도 저장된다. 응답이 끊겨도(서버는 저장) 내 값을 충돌로 보지 않는다
      await a.route(rpc, async (r) => { await new Promise((x) => setTimeout(x, 2500)); await r.continue(); });
      await desc(a).fill('Slow one.'); await stateIs(a, 'saving');
      await desc(a).fill('Slow one. And two.');
      await saved(a); await until(() => descOf(draft), 'Slow one. And two.', 'slow save');
      await a.unroute(rpc);
      let cut = true;
      await a.route(rpc, async (r) => { if (cut) { cut = false; await r.fetch(); await r.abort(); } else await r.continue(); });
      await desc(a).fill('Reply lost.'); await stateIs(a, 'failed');
      await desc(a).fill('Reply lost, then more.');
      await saved(a); await until(() => descOf(draft), 'Reply lost, then more.', 'lost reply');
      expect(await a.getByRole('dialog').count() === 0, 'my own lost reply was treated as a conflict');
      await a.unroute(rpc);
      // 빈 제목은 보내지 않고 칸에 알린다
      const before = titleOf(draft);
      await title(a).fill(''); await a.getByText('Give your project a title.').first().waitFor(); await a.waitForTimeout(2600);
      expect(titleOf(draft) === before, 'an empty title was saved');
      await title(a).fill('Autosave draft'); await saved(a);
      // 저장 전에 다른 화면으로 가면: 먼저 보내고 간다
      await desc(a).fill('Left right away.');
      await a.getByRole('link', { name: 'Check and publish' }).first().click();
      await a.waitForURL(/\/publish$/); await until(() => descOf(draft), 'Left right away.', 'leave flush');

      // 5. 게시 중 작품: 고쳐도 공개본은 그대로, 안내 · 수정 중 · 게시 확인
      await a.goto(edit(pub)); await saved(a);
      await a.getByText(/^Visitors see the version published on /).waitFor();
      await title(a).fill(`${pubTitle} II`); await saved(a);
      await until(() => sql(`select patch->>'title' from project_drafts where project_id = '${pub}'`), `${pubTitle} II`, 'draft patch');
      expect(titleOf(pub) === pubTitle, 'the published title changed before publishing');
      await a.getByText('Editing', { exact: true }).waitFor();
      await a.getByTestId('comp-publish').getByText('Not checked').waitFor();
      await a.getByRole('tab', { name: 'Publish' }).click();
      expect(await a.getByRole('button', { name: /^Publish as/ }).count() === 0, 'the editor still publishes directly');
      await a.getByRole('tab', { name: 'Links' }).click(); await a.getByText('Visitors see it as soon as you save.').waitFor();
      await a.getByRole('tab', { name: 'Overview' }).click();
      await axe(a, 'editor dark', '.lf-se'); await shot(a, 'editor-1440');

      // 6. 휴대폰 390 · 라이트
      const m = await open({ viewport: { width: 390, height: 844 }, colorScheme: 'light', hasTouch: true, isMobile: true });
      await m.goto(edit(pub)); await saved(m);
      await m.getByRole('link', { name: /^Check and publish · changes: / }).waitFor();
      await phoneOk(m, '.lf-wk__head, .lf-wk__grid > div > :first-child, .lf-wk__comp, .lf-wk__bar', 'phone editor');
      await axe(m, 'phone light', '.lf-se'); await shot(m, 'editor-390');
      const m2 = await ready(await m.context().newPage());
      await m2.goto(edit(pub)); await saved(m2); await title(m2).fill('Phone other'); await saved(m2);
      await m.bringToFront(); await title(m).fill('Phone mine');
      await m.getByRole('dialog', { name: 'Changed in another tab' }).waitFor({ timeout: 20000 });
      await phoneOk(m, '.lf-wk__conflict', 'phone conflict'); await axe(m, 'conflict light', '.ult-dialog'); await shot(m, 'conflict-390');
      expect(!a11y.length, `axe: ${a11y.join('\n')}`);
    } finally {
      sql(`delete from project_drafts where project_id = '${pub}'`);
      sql(`delete from projects where owner_id = (select id from users where email = 'sana@lefa.local') and (slug = 'e2e-autosave' or title in ('Mine three', 'Old save bar'))`);
    }
  },
};
