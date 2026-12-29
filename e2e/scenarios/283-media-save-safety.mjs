// Media Lab 저장 안전 (PRD v3.1 R06 · IA 7절, 시안 11 · M08): 저장 상태에 마지막 저장 시각 → 저장이 안 되면 "Couldn’t save · Last saved" + "Save again" →
// 그대로 나가면 "Discard and leave / Keep editing / Save again and leave" (저장되면 그대로 가고, 버리면 서버 · 임시 저장본 모두 남지 않는다) → 탭마다 다른 임시 저장본 →
// 다른 곳에서 바뀌면 "Changed in another tab" + "Save as a copy" → 작품 삭제 확인 창에 연결된 Media Lab 작업 · 공개 결과(라이트 · 다크) · 390px(가로 스크롤 없음 · 44px).
// 이 시나리오만의 새 계정(e2e-*@lefa.local)으로 돈다. 스크린샷: E2E_SHOTS=1 E2E_SHOT_DIR=<폴더>
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { AxeBuilder } from '@axe-core/playwright';
import { findSmallTargets } from '../lib.mjs';

const RPC = '**/api/rpc/media-project-save/**';
export default {
  name: 'Media Lab save safety: the save state shows the last saved time, a failed save offers Save again and asks before leaving, drafts are per tab, a conflict offers a copy, and deleting a work shows what is linked to it (axe, 390px, 44 px targets)',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now(); const cookie = randomBytes(24).toString('base64url');
    const userId = sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-save-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Save Maker', 'e2e_save_${stamp.toString(36)}' from u returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '2 hours' from pr returning user_id)
      select user_id from s`);
    const workTitle = `Elephant ${stamp.toString(36)}`;
    const workId = sqlRun(`insert into projects (owner_id, title, slug, status, visibility, published_at, permissions) values ('${userId}', '${workTitle}', 'elephant-${stamp}', 'published', 'public', now(), '{"viewModel":"everyone","viewParts":"everyone","sourceFile":"not_shared","allowDownloads":false,"allowComments":true,"allow3dComments":true,"license":"All rights reserved"}') returning id`);
    const project = (title, kind) => sqlRun(`insert into media_projects (owner_id, work_id, title, aspect, duration_s, template, source_kind, kind, mode) values ('${userId}', '${workId}', '${title}', '9:16', ${kind === 'image' ? 3 : 10}, 'blank', 'work', '${kind}', '${kind === 'image' ? 'quick' : 'advanced'}') returning id`);
    const id = project('Elephant reel', 'video'); project('Elephant card', 'image');
    const media = sqlRun(`insert into media (owner_id, kind, storage_key, mime, bytes, output_id) values ('${userId}', 'render', 'media/${userId}/e2e-${stamp}.png', 'image/png', 1, gen_random_uuid()) returning id`);
    sqlRun(`insert into project_media_published (project_id, media_id, position) values ('${workId}', '${media}', 0)`);

    const open = async (theme) => {
      const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
      await ctx.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: theme, url: base }]);
      return ctx;
    };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations({ subtree: true }).filter((x) => x.effect?.getComputedTiming().iterations !== Infinity).map((x) => x.finished.catch(() => undefined))));
    const axe = async (page, label, scope) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).include(scope).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') { await settle(page); const dir = process.env.E2E_SHOT_DIR ?? artifacts; mkdirSync(dir, { recursive: true }); await page.screenshot({ path: `${dir}/${n}.png` }); } };
    const small = async (page, label, scope) => {
      await settle(page);
      const list = (await page.evaluate(findSmallTargets)).filter((s) => !s.inline && scope.test(s.sel + s.name));
      expect(!list.length, `${label}: targets under 44px: ${list.slice(0, 6).map((s) => `${s.sel} ${s.name} ${s.w}×${s.h}`).join(', ')}`);
    };
    const noSideways = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `${label}: the page scrolls sideways`);
    const skipTour = async (page) => { for (let i = 0; i < 3; i++) { const t = page.getByRole('button', { name: 'Skip tour' }); if (await t.count()) { await t.first().click().catch(() => undefined); await page.waitForTimeout(400); } } };
    const scenesInDb = () => Number(sqlRun(`select coalesce(jsonb_array_length(snapshot->'scenes'), 0) from media_projects where id = '${id}'`));
    const state = (page) => page.getByTestId('save-state');
    const saved = (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 20000 });
    const editor = async (page) => { await page.goto(`${base}/studio/media/projects/${id}/edit?mode=fine`); await page.getByRole('heading', { level: 1 }).first().waitFor(); await saved(page); await skipTour(page); };
    const addScene = (page) => page.getByRole('button', { name: 'Add scene' }).first().click();
    const draftKeys = (page) => page.evaluate((k) => Object.keys(localStorage).filter((x) => x.startsWith(k)).length, `lefa-media-draft:${id}`);
    const leaveLink = (page) => page.locator('.lf-mle-crumbs').getByRole('link', { name: 'Media Lab' });
    const leaveDialog = (page) => page.getByRole('dialog', { name: 'You have changes that aren’t saved' });

    const dark = await open('dark');
    const p = ready(await dark.newPage());
    try {
      // 1. 저장됨 · 시각
      await editor(p);
      await addScene(p); await saved(p);
      expect(/Saved · \d{1,2}:\d{2}/.test(await state(p).innerText()), `no time on the save state: ${await state(p).innerText()}`);
      await shot(p, '1440-saved');
      const before = scenesInDb();

      // 2. 저장이 안 된다 → "다시 저장" → 나가면 묻는다
      await p.route(RPC, (r) => r.abort('internetdisconnected'));
      await addScene(p);
      await p.getByTestId('save-retry').waitFor({ timeout: 20000 });
      expect((await state(p).innerText()).includes('Couldn’t save · Last saved'), `the failed state reads: ${await state(p).innerText()}`);
      const clipped = () => p.evaluate(() => ['.lf-ed5-top', '.lf-ed5-top [data-testid="save-state"]'].some((x) => { const el = document.querySelector(x); return el.scrollWidth - el.clientWidth > 1; }));
      expect(!(await clipped()), 'the failed state is cut off in the top bar at 1440');
      await axe(p, 'save failed', '.lf-ed5-top'); await shot(p, '1440-save-failed');
      await p.setViewportSize({ width: 1024, height: 800 });
      expect(!(await clipped()), 'the failed state is cut off in the top bar at 1024');
      await shot(p, '1024-save-failed');
      await p.setViewportSize({ width: 1440, height: 900 });
      await leaveLink(p).click();
      await leaveDialog(p).waitFor({ timeout: 20000 });
      await axe(p, 'leave dialog', '.lf-leave'); await shot(p, '1440-leave');
      await leaveDialog(p).getByRole('button', { name: 'Keep editing' }).click();
      expect(p.url().includes(`/projects/${id}/edit`), 'Keep editing left the editor');
      await leaveLink(p).click();
      await leaveDialog(p).getByRole('button', { name: 'Save again and leave' }).click();
      await p.waitForTimeout(1500);
      expect(await leaveDialog(p).isVisible() && p.url().includes('/edit'), 'left although it still can’t save');

      // 3. 다른 탭은 임시 저장본이 따로다
      const keys = () => p.evaluate((k) => Object.keys(localStorage).filter((x) => x.startsWith(k)), `lefa-media-draft:${id}`);
      const [first] = await keys();
      const other = ready(await dark.newPage());
      await other.route(RPC, (r) => r.abort('internetdisconnected'));
      await editor(other).catch(() => undefined); // 처음 탭의 임시 저장본을 되살릴지 묻는다
      await addScene(other); await other.getByTestId('save-retry').waitFor({ timeout: 20000 });
      expect(await draftKeys(p) === 2, `two tabs keep ${await draftKeys(p)} drafts, not 2`);
      await other.close({ runBeforeUnload: false });
      for (const k of await keys()) if (k !== first) await p.evaluate((x) => localStorage.removeItem(x), k);

      // 4. 저장이 되면 그대로 나간다
      await p.unroute(RPC);
      await leaveDialog(p).getByRole('button', { name: 'Save again and leave' }).click();
      await p.waitForURL(/\/studio\/media$/, { timeout: 15000 });
      expect(scenesInDb() === before + 1, 'leaving did not save the change');

      // 5. 버리고 나가기: 서버에도 이 기기에도 남지 않는다
      await editor(p);
      await p.route(RPC, (r) => r.abort('internetdisconnected'));
      await addScene(p); await p.getByTestId('save-retry').waitFor({ timeout: 20000 });
      const mine = await draftKeys(p);
      // 6. 휴대폰 390: 띠와 아래에서 올라오는 확인 창 (M08)
      await p.setViewportSize({ width: 390, height: 844 });
      await p.getByTestId('save-banner').waitFor({ timeout: 10000 });
      const notice = p.getByRole('button', { name: /Continue|Got it|OK/ }); if (await notice.count()) await notice.first().click().catch(() => undefined);
      await noSideways(p, 'phone save failed'); await shot(p, '390-save-failed');
      await p.getByTestId('editor-back').click();
      await leaveDialog(p).waitFor({ timeout: 20000 });
      await noSideways(p, 'phone leave dialog'); await small(p, 'phone leave dialog', /lf-leave|Discard and leave|Keep editing|Save again/);
      await axe(p, 'phone leave dialog', '.lf-leave'); await shot(p, '390-leave');
      await leaveDialog(p).getByRole('button', { name: 'Discard and leave' }).click();
      await p.waitForURL((u) => !u.pathname.endsWith('/edit'), { timeout: 15000 });
      expect(scenesInDb() === before + 1, 'the discarded change was saved');
      expect(await draftKeys(p) === mine - 1, 'the discarded draft is still on this device');
      await p.unroute(RPC);
      await p.setViewportSize({ width: 1440, height: 900 });

      // 7. 다른 곳에서 바뀌었다 → 위 막대에 "Save as a copy"
      await p.evaluate(() => localStorage.clear());
      await editor(p);
      sqlRun(`update media_projects set revision = revision + 1, snapshot = jsonb_set(snapshot, '{scenes,0,name}', '"Changed elsewhere"') where id = '${id}'`);
      await addScene(p);
      const conflict = p.getByRole('dialog', { name: 'This project changed somewhere else' });
      await conflict.waitFor({ timeout: 20000 });
      await p.keyboard.press('Escape'); await conflict.waitFor({ state: 'hidden' });
      expect((await state(p).innerText()).includes('Changed in another tab'), `the conflict state reads: ${await state(p).innerText()}`);
      await axe(p, 'conflict', '.lf-ed5-top'); await shot(p, '1440-conflict');
      await p.getByTestId('save-copy').click();
      await p.waitForURL((u) => u.pathname.endsWith('/edit') && !u.pathname.includes(id), { timeout: 15000 });

      // 8. 작품 삭제 확인: 연결된 작업 · 공개 결과 (라이트 · 다크 · 390)
      const askDelete = async (page) => {
        await page.goto(`${base}/studio/projects/${workId}?tab=publish`);
        await page.getByRole('region', { name: 'Delete work' }).getByRole('button', { name: 'Delete' }).click();
        const d = page.getByRole('dialog', { name: `Delete the work “${workTitle}”?` }); await d.waitFor({ timeout: 15000 });
        const text = await d.innerText();
        expect(text.includes('Elephant reel') && text.includes('Elephant card') && text.includes('Results made in Media Lab'), `the delete dialog is missing what is linked: ${text}`);
        return d;
      };
      for (const theme of ['light', 'dark']) {
        const ctx = await open(theme); const q = ready(await ctx.newPage());
        let d = await askDelete(q);
        await axe(q, `delete dialog ${theme}`, '.lf-confirm'); await shot(q, `1440-delete-${theme}`);
        await d.getByRole('button', { name: 'Cancel' }).click();
        await q.setViewportSize({ width: 390, height: 844 });
        d = await askDelete(q);
        await noSideways(q, `phone delete dialog ${theme}`); await small(q, `phone delete dialog ${theme}`, /lf-confirm|Cancel|Delete work/);
        await shot(q, `390-delete-${theme}`);
        if (theme === 'dark') { await Promise.all([q.waitForURL(/\/studio\/projects\?deleted=1/, { timeout: 15000 }), d.getByRole('button', { name: 'Delete work' }).click()]); }
        await ctx.close();
      }
      expect(!a11y.length, `axe: ${a11y.join('\n')}`);
    } finally { await dark.close(); }
  },
};
