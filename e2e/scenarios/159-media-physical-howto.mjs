// Media Lab 실물 창작자 "How to shoot" 안내 (D19, MEDIA_LAB_V2): 같은 안내를 두 문으로 연다 — Media New의 한 줄 팁("See how to shoot")과 Quick 편집기의 Shooting tips 단추(여섯 템플릿 모두) ·
// 템플릿 칩 여섯 개마다 체크리스트 · 그림 · 표/샷 목록 · 칩을 바꿔도 편집기의 템플릿은 그대로 · 대화상자 접근성(Esc · 포커스 복귀 · 제목 연결) · 팁 닫기가 이 브라우저에 남고 localStorage가 막혀도 동작 ·
// 막지 않는다(업로드 · 내보내기와 무관) · axe 라이트/다크 · 휴대폰 390px 시트(가로 넘침 없음 · 48px) · ko/ja 글이 390px에서 넘치지 않는다. 이 시나리오만의 새 계정 · 가짜 진행 사진(PNG)으로 돈다 (e2e-*@lefa.local)
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { AxeBuilder } from '@axe-core/playwright';
import { findSmallTargets, toSource } from '../lib.mjs';

const RUN = Date.now().toString(36);
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
/** 색 블록이 한 장마다 한 칸씩 높아지는 가짜 진행 사진 */
function progressPng(i, w = 320, h = 240) {
  const rows = []; const blocks = 1 + (i % 12); const top = h - 16 - blocks * 16;
  for (let y = 0; y < h; y++) { const row = Buffer.alloc(1 + w * 3); for (let x = 0; x < w; x++) { const on = x > 100 && x < 220 && y >= top && y < h - 16; const c = on ? [214, 90, 49] : y > h - 16 ? [210, 200, 180] : [240, 232, 220]; row[1 + x * 3] = c[0]; row[2 + x * 3] = c[1]; row[3 + x * 3] = c[2]; } rows.push(row); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}

/** 템플릿마다: 체크리스트 줄 수 · 표(Timelapse) 또는 샷 목록 줄 수 */
const GUIDES = [
  { slug: 'build-timelapse', name: 'Build Timelapse', tips: 7, rows: 4, table: true },
  { slug: 'before-after', name: 'Before & After', tips: 6, rows: 3 },
  { slug: 'detail-reveal', name: 'Detail Reveal', tips: 6, rows: 4 },
  { slug: 'final-brick', name: 'Final Brick', tips: 7, rows: 4 },
  { slug: 'technique-tutorial', name: 'Technique Tutorial', tips: 7, rows: 4 },
  { slug: 'photo-carousel', name: 'Photo carousel', tips: 7, rows: 4 },
];

export default {
  name: 'Media Lab physical How to shoot: Media New tip + Quick button open one guide, six templates, a11y, tip dismissal (also without localStorage), phone sheet, ko/ja fit',
  tags: ['media', 'studio', 'a11y', 'mobile', 'physical'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const cookie = randomBytes(24).toString('base64url'); const stamp = Date.now(); const N = 6;
    const userId = sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-howto-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Shoot Tester', 'e2e_howto_${stamp.toString(36)}' from u returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from pr returning user_id)
      select user_id from s`);
    const perms = '{"viewModel":"everyone","viewParts":"everyone","sourceFile":"not_shared","allowDownloads":false,"allowComments":true,"allow3dComments":true,"license":"All rights reserved"}';
    const workTitle = `Gingerbread ${RUN}`;
    const work = sqlRun(`insert into projects (owner_id, slug, title, status, visibility, kind, permissions, published_at) values ('${userId}', 'e2e-howto-${RUN}', '${workTitle}', 'published', 'public', 'showcase', '${perms}', now()) returning id`);
    const store = (key, png) => { const f = join(process.env.STORAGE_DIR ?? '.storage', key); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, png); };
    const mkMedia = (key, png, w, h) => { store(key, png); return sqlRun(`insert into media (owner_id, kind, storage_key, mime, bytes, width, height) values ('${userId}', 'image', '${key}', 'image/png', ${png.length}, ${w}, ${h}) returning id`); };
    const cover = mkMedia(`media/e2e-howto-${RUN}-cover.png`, progressPng(N - 1), 320, 240);
    sqlRun(`insert into project_media (project_id, media_id, position) values ('${work}', '${cover}', 0)`);
    for (let n = 0; n < N; n++) {
      const post = sqlRun(`insert into posts (author_id, kind, body, project_id, visibility, created_at) values ('${userId}', 'progress', 'Update ${n + 1}', '${work}', 'public', '2026-11-${String(3 + n * 2).padStart(2, '0')} 12:00:00+00') returning id`);
      const m = mkMedia(`media/e2e-howto-${RUN}-${n}.png`, progressPng(n), 320, 240);
      sqlRun(`insert into post_media (post_id, media_id, position) values ('${post}', '${m}', 0)`);
    }

    const mine = await b.newContext({ viewport: { width: 1440, height: 1100 } });
    await mine.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: 'dark', url: base }]);
    const p = ready(await mine.newPage());
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') { await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined)))); const dir = process.env.E2E_SHOT_DIR ?? artifacts; mkdirSync(dir, { recursive: true }); await page.screenshot({ path: `${dir}/${n}.png` }); } };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const saved = (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const small = async (page, label, scope, min = 44) => {
      await settle(page);
      const list = (await page.evaluate(findSmallTargets)).filter((s) => !s.inline && (!scope || scope.test(s.sel + s.name)) && (s.w < min || s.h < min));
      expect(!list.length, `${label}: targets under ${min}px: ${list.slice(0, 6).map((s) => `${s.sel} ${s.w}×${s.h}`).join(', ')}`);
    };
    const noSideways = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `${label}: the page scrolls sideways`);
    const focusId = (page) => page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName);
    const guide = (page) => page.getByTestId('shoot-guide');
    const closed = (page) => page.getByTestId('shoot-guide').waitFor({ state: 'detached', timeout: 5000 });
    /** 열린 안내의 한 템플릿 칸: 제목 · 줄 수 · 그림 · 표/샷 목록 */
    const checkGuide = async (page, g, label) => {
      expect(await guide(page).getAttribute('data-slug') === g.slug, `${label}: the guide shows ${await guide(page).getAttribute('data-slug')}, expected ${g.slug}`);
      expect(await page.getByTestId('shoot-tips').locator('li').count() === g.tips, `${label}: ${g.slug} checklist has ${await page.getByTestId('shoot-tips').locator('li').count()} lines, expected ${g.tips}`);
      expect(await page.getByTestId(`shoot-diagram-${g.slug}`).isVisible() && !!(await page.getByTestId(`shoot-diagram-${g.slug}`).getAttribute('aria-labelledby')), `${label}: ${g.slug} diagram missing or unlabeled`);
      expect(await page.getByTestId(g.table ? 'shoot-table' : 'shoot-shots').locator('li').count() === g.rows, `${label}: ${g.slug} extra rows`);
      expect(await page.getByTestId(`shoot-chip-${g.slug}`).getAttribute('aria-pressed') === 'true', `${label}: the ${g.slug} chip is not pressed`);
    };

    // 1. Media New: 작품을 고르면 Build Log 사진 카드 위에 한 줄 팁 (3D 길에는 없다)
    await p.goto(`${base}/studio/media/new`, { waitUntil: 'networkidle' });
    await toSource(h1(p));
    await p.getByRole('radio', { name: /One of my works/ }).check({ force: true });
    await p.getByText(workTitle).first().click().catch(() => {});
    await p.getByTestId('photo-chooser').waitFor({ timeout: 20000 });
    await p.getByTestId('shoot-tip').waitFor({ timeout: 5000 });
    expect(/Keep the phone still, use soft light/.test(await p.getByTestId('shoot-tip').innerText()), 'the tip line');
    expect(await p.getByTestId('shoot-tip').evaluate((el) => el.nextElementSibling?.getAttribute('data-testid')) === 'photo-chooser', 'the tip is not right above the photo card');
    await shot(p, 'HS-B1-media-new-tip-dark'); await axe(p, 'Media New · tip (dark)');
    await small(p, 'Media New tip', /howto-tip/);
    await p.getByRole('radio', { name: /Upload a model/ }).check({ force: true });
    expect(await p.getByTestId('shoot-tip').count() === 0, 'the tip shows on the 3D model path');
    await p.getByRole('radio', { name: /One of my works/ }).check({ force: true });
    await p.getByTestId('shoot-tip').waitFor({ timeout: 10000 });

    // 2. 링크 → 대화상자: 제목 연결 · 처음은 Build Timelapse(마지막으로 본 칩이 없다) · 표는 P1의 속도에서 20장 · 40장 · 막지 않는다는 한 줄
    await p.getByTestId('shoot-tip-open').click();
    const dlg = p.getByRole('dialog', { name: 'How to shoot' }); await dlg.waitFor({ timeout: 5000 });
    await checkGuide(p, GUIDES[0], 'Media New');
    const table = await p.getByTestId('shoot-table').innerText();
    expect(/About 20 photos/.test(table) && /About 40 photos/.test(table) && /10 s video/.test(table), `the photo count table: ${table}`);
    expect(/These are tips, not rules/.test(await p.getByTestId('shoot-hint').innerText()), 'the tips-not-rules line');
    expect(/Heads up|Shooting checklist/.test(await dlg.innerText()) === false, 'a blocking checklist step appeared');
    await shot(p, 'HS-B2-guide-timelapse-dark'); await axe(p, 'guide (dark)');
    await small(p, 'guide dialog', /howto|shoot|ult-dialog__close|Got it/);
    // 여섯 칩: 칩마다 체크리스트 · 그림 · 표/샷 목록
    for (const g of GUIDES) { await p.getByTestId(`shoot-chip-${g.slug}`).click(); await checkGuide(p, g, 'Media New chip'); if (g.slug === 'detail-reveal' || g.slug === 'photo-carousel') { await shot(p, `HS-A-${g.slug}-dark`); await axe(p, `guide ${g.slug} (dark)`); } }
    expect(await p.evaluate(() => localStorage.getItem('lefa.media.shootGuide.last')) === 'photo-carousel', 'the last chip is not remembered');
    // Esc · 포커스는 링크로 돌아온다
    await p.keyboard.press('Escape'); await closed(p);
    expect(await focusId(p) === 'shoot-tip-open', `focus after Esc: ${await focusId(p)}`);
    // 다시 열면 마지막으로 본 칩에서 · Got it으로 닫으면 역시 링크로
    await p.getByTestId('shoot-tip-open').click(); await guide(p).waitFor();
    expect(await guide(p).getAttribute('data-slug') === 'photo-carousel', 'reopening should start at the last template');
    await p.getByTestId('shoot-done').click(); await closed(p);
    expect(await focusId(p) === 'shoot-tip-open', `focus after Got it: ${await focusId(p)}`);
    // 포커스 가두기: Tab을 여러 번 눌러도 대화상자 밖으로 나가지 않는다
    await p.getByTestId('shoot-tip-open').click(); await guide(p).waitFor();
    for (let i = 0; i < 14; i++) await p.keyboard.press('Tab');
    expect(await p.evaluate(() => !!document.activeElement?.closest('[role=dialog]')), 'Tab left the dialog');
    await p.keyboard.press('Escape'); await closed(p);

    // 3. 닫기: 이 브라우저에 남고(localStorage) 새로 열어도 다른 사진 길에서도 안 보인다. 서버에는 아무것도 보내지 않는다
    const posts = []; p.on('request', (r) => { if (r.method() !== 'GET') posts.push(r.url()); });
    await p.getByTestId('shoot-tip-hide').click();
    expect(await p.getByTestId('shoot-tip').count() === 0, 'the tip did not hide');
    expect(await focusId(p) === 'H1', `focus after hiding the tip: ${await focusId(p)}`);
    expect(await p.evaluate(() => localStorage.getItem('lefa.media.shootTip.hidden')) === '1', 'the dismissal is not stored in this browser');
    expect(!posts.length, `hiding the tip sent a request: ${posts.join(', ')}`);
    await p.reload({ waitUntil: 'networkidle' }); await toSource(h1(p));
    await p.getByRole('radio', { name: /Photos and videos/ }).check({ force: true });
    await p.getByText('Add photos and videos', { exact: true }).last().waitFor({ timeout: 10000 });
    expect(await p.getByTestId('shoot-tip').count() === 0, 'the hidden tip came back');
    // 팁을 닫아도 안내는 Quick의 단추로 언제든 (아래 5번)

    // 4. localStorage가 막힌 브라우저: 매번 보이고, 닫으면 이 화면에서는 사라진다 (오류 없이)
    const blocked = await b.newContext({ storageState: await mine.storageState(), viewport: { width: 1440, height: 1100 } });
    await blocked.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } }); });
    const bk = ready(await blocked.newPage()); const errs = []; bk.on('pageerror', (e) => errs.push(e.message));
    await bk.goto(`${base}/studio/media/new`, { waitUntil: 'networkidle' }); await toSource(h1(bk));
    await bk.getByRole('radio', { name: /Photos and videos/ }).check({ force: true });
    await bk.getByTestId('shoot-tip').waitFor({ timeout: 10000 });
    await bk.getByTestId('shoot-tip-open').click(); await bk.getByTestId('shoot-guide').waitFor();
    await bk.getByTestId('shoot-chip-before-after').click(); await checkGuide(bk, GUIDES[1], 'blocked storage');
    await bk.keyboard.press('Escape'); await bk.getByTestId('shoot-guide').waitFor({ state: 'detached' });
    await bk.getByTestId('shoot-tip-hide').click();
    expect(await bk.getByTestId('shoot-tip').count() === 0, 'with storage blocked the tip should still close for this visit');
    await bk.reload({ waitUntil: 'networkidle' }); await toSource(h1(bk));
    await bk.getByRole('radio', { name: /Photos and videos/ }).check({ force: true });
    await bk.getByTestId('shoot-tip').waitFor({ timeout: 10000 });
    expect(!errs.length, `page errors with storage blocked: ${errs.join(' | ')}`);
    await blocked.close();

    // 5. Quick 편집기: 프로젝트를 만들고 여섯 템플릿마다 Shooting tips 단추 → 지금 템플릿의 안내
    await p.goto(`${base}/studio/media/new`, { waitUntil: 'networkidle' }); await toSource(h1(p));
    await p.getByRole('radio', { name: /One of my works/ }).check({ force: true });
    await p.getByText(workTitle).first().click().catch(() => {});
    await p.getByTestId('photo-chooser').waitFor({ timeout: 20000 });
    await p.getByRole('button', { name: 'Continue' }).click();
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    await p.getByLabel('Project name').fill(`Shoot ${RUN}`);
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/(edit|check)/, { timeout: 30000 }).catch(async (e) => { throw new Error(`${e.message.split('\n')[0]} · at ${p.url()} · page says: ${(await p.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 400)}`); });
    const projectId = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `/studio/media/projects/${projectId}`;
    const slugNow = () => sqlRun(`select snapshot->>'templateSlug' from media_projects where id = '${projectId}'`);
    await p.goto(`${base}${project}/edit`, { waitUntil: 'networkidle' });
    await p.getByTestId('tpl-card-build-timelapse').waitFor({ timeout: 20000 });
    const tipsButton = async (page) => { await page.getByTestId('mi-photos').waitFor({ timeout: 20000 }); if (!(await page.getByTestId('shoot-tips-button').count())) await page.getByTestId('mi-photos-toggle').click(); await page.getByTestId('shoot-tips-button').waitFor({ timeout: 10000 }); return page.getByTestId('shoot-tips-button'); };
    // 첫 템플릿(Build Timelapse)은 저장 전이라 스냅샷이 비어 있다 — 다른 템플릿으로 바꿔 저장한 뒤 마지막에 돌아온다
    for (const g of [...GUIDES.slice(1), GUIDES[0]]) {
      await p.getByTestId(`tpl-card-${g.slug}`).click(); await saved(p);
      for (let i = 0; i < 40 && slugNow() !== g.slug; i++) await p.waitForTimeout(250);
      const before = slugNow(); expect(before === g.slug, `the editor is on ${before}, expected ${g.slug}`);
      const btn = await tipsButton(p);
      expect((await btn.boundingBox()).width >= 44 && (await btn.boundingBox()).height >= 44, `${g.slug}: the Shooting tips button is under 44px`);
      await btn.click(); await guide(p).waitFor({ timeout: 5000 });
      await checkGuide(p, g, `Quick ${g.slug}`);
      if (g.slug === 'build-timelapse') { await shot(p, 'HS-C1-quick-timelapse-dark'); await axe(p, 'Quick · guide (dark)'); }
      // 칩으로 다른 템플릿을 보아도 편집기의 템플릿은 그대로
      await p.getByTestId(`shoot-chip-${GUIDES[(GUIDES.indexOf(g) + 1) % 6].slug}`).click();
      await p.keyboard.press('Escape'); await closed(p);
      expect(await focusId(p) === 'shoot-tips-button', `${g.slug}: focus after Esc is ${await focusId(p)}`);
      await p.waitForTimeout(400);
      expect(slugNow() === g.slug, `${g.slug}: viewing another chip changed the editor's template to ${slugNow()}`);
    }
    // 안내는 내보내기 · 업로드를 건드리지 않는다: 스냅샷의 어디에도 안내의 흔적이 없다
    expect(!/howto|shootTip|shootGuide|shoot-/i.test(sqlRun(`select snapshot::text from media_projects where id = '${projectId}'`)), 'the guide left a trace in the project');

    // 6. 라이트: 팁 · 안내 · Quick 단추
    const light = await b.newContext({ storageState: await mine.storageState(), viewport: { width: 1440, height: 1100 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(`${base}${project}/edit`, { waitUntil: 'networkidle' });
    await (await tipsButton(l)).click(); await guide(l).waitFor();
    await shot(l, 'HS-A1-guide-timelapse-light'); await axe(l, 'Quick · guide (light)');
    for (const slug of ['detail-reveal', 'technique-tutorial']) { await l.getByTestId(`shoot-chip-${slug}`).click(); await shot(l, `HS-A-${slug}-light`); await axe(l, `guide ${slug} (light)`); }
    await l.keyboard.press('Escape'); await closed(l);
    // 팁이 보이는 라이트 Media New는 새 계정 상태(localStorage 비움)로
    const fresh = await b.newContext({ storageState: await mine.storageState(), viewport: { width: 1440, height: 1100 } });
    await fresh.addInitScript(() => { try { localStorage.removeItem('lefa.media.shootTip.hidden'); } catch { /* */ } });
    await fresh.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const f = ready(await fresh.newPage());
    await f.goto(`${base}/studio/media/new`, { waitUntil: 'networkidle' }); await toSource(h1(f));
    await f.getByRole('radio', { name: /One of my works/ }).check({ force: true }); await f.getByText(workTitle).first().click().catch(() => {});
    await f.getByTestId('photo-chooser').waitFor({ timeout: 20000 }); await f.getByTestId('shoot-tip').waitFor();
    await shot(f, 'HS-B1-media-new-tip-light'); await axe(f, 'Media New · tip (light)');
    await f.getByTestId('shoot-tip-open').click(); await guide(f).waitFor(); await shot(f, 'HS-B2-guide-light'); await axe(f, 'Media New · guide (light)');
    await f.keyboard.press('Escape');
    await fresh.close(); await light.close();

    // 7. 휴대폰 390px: 한 줄 팁 · 아래 시트 · Quick의 Shooting tips 줄 (48px · 가로 넘침 없음)
    const phoneCtx = async (extra = []) => {
      const c = await b.newContext({ storageState: await mine.storageState(), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await c.addInitScript(() => { try { localStorage.removeItem('lefa.media.shootTip.hidden'); } catch { /* */ } });
      if (extra.length) await c.addCookies(extra);
      return c;
    };
    const phoneNew = async (m) => {
      await m.goto(`${base}/studio/media/new`, { waitUntil: 'networkidle' }); await toSource(h1(m));
      await m.locator('input[name="mv2-source"][value="work"]').check({ force: true }); await m.getByText(workTitle).first().click().catch(() => {});
      await m.getByTestId('photo-chooser').waitFor({ timeout: 20000 }); await m.getByTestId('shoot-tip').waitFor({ timeout: 10000 });
    };
    const phone = await phoneCtx(); const m = ready(await phone.newPage());
    await phoneNew(m);
    await noSideways(m, 'phone Media New · tip'); await small(m, 'phone Media New tip', /howto-tip/, 48); await shot(m, 'HS-BM1-tip-phone'); await axe(m, 'phone Media New · tip');
    await m.getByTestId('shoot-tip-open').click(); await guide(m).waitFor(); await settle(m);
    const box = await m.getByRole('dialog', { name: 'How to shoot' }).boundingBox();
    expect(Math.abs(box.y + box.height - 844) <= 2 && box.width >= 389, `the guide is not a bottom sheet: ${JSON.stringify(box)}`);
    expect(box.height <= 744 + 1, `the sheet is ${box.height}px tall`);
    await noSideways(m, 'phone sheet'); await small(m, 'phone sheet', /howto|shoot|ult-dialog__close|Got it/, 48); await shot(m, 'HS-BM2-sheet-phone'); await axe(m, 'phone sheet');
    await m.getByTestId('shoot-chip-technique-tutorial').click(); await checkGuide(m, GUIDES[4], 'phone chip'); await settle(m);
    expect(await m.getByTestId('shoot-chips').evaluate((el) => el.scrollWidth > el.clientWidth), 'the phone chip row should scroll sideways inside the sheet');
    expect(await m.getByTestId('shoot-chip-technique-tutorial').evaluate((el) => { const r = el.parentElement.getBoundingClientRect(); const c = el.getBoundingClientRect(); return c.left >= r.left - 1 && c.right <= r.right + 1; }), 'the chosen chip is not scrolled into view');
    await shot(m, 'HS-AM3-sheet-technique-phone');
    await m.keyboard.press('Escape'); await closed(m);
    // 편집기: Timelapse 시트 안의 Shooting tips 줄
    await m.goto(`${base}${project}/edit`, { waitUntil: 'networkidle' });
    const tabs = m.getByRole('navigation', { name: 'Editor sections' }); await tabs.waitFor({ timeout: 15000 });
    await tabs.getByRole('button').nth(1).click(); await m.getByTestId('shoot-tips-row').waitFor({ timeout: 10000 }); await settle(m);
    expect((await m.getByTestId('shoot-tips-row').boundingBox()).height >= 64 - 1, 'the Shooting tips row is under 64px');
    await shot(m, 'HS-CM1-quick-row-phone');
    await m.getByTestId('shoot-tips-row').click(); await guide(m).waitFor({ timeout: 5000 }); await settle(m);
    expect(await guide(m).getAttribute('data-slug') === 'build-timelapse', 'the phone Quick row should open the current template');
    await noSideways(m, 'phone Quick sheet'); await axe(m, 'phone Quick · guide');
    await m.keyboard.press('Escape'); await closed(m);
    expect(await m.getByTestId('shoot-tips-row').isVisible(), 'Esc closed the Photos sheet too (only the guide should close)');
    await phone.close();

    // 8. ko · ja: 390px에서 글이 넘치지 않는다 (체크리스트 · 표 · 샷 목록 · 칩 · 한 줄 팁) · 제목이 번역된다
    for (const [lang, title, see] of [['ko', '촬영 방법', '촬영 방법 보기'], ['ja', '撮影方法', '撮影方法を見る']]) {
      const c = await phoneCtx([{ name: 'lefa_lang', value: lang, url: base }]); const q = ready(await c.newPage());
      await phoneNew(q);
      expect((await q.getByTestId('shoot-tip-open').innerText()).trim() === see, `${lang}: the link says "${await q.getByTestId('shoot-tip-open').innerText()}"`);
      await noSideways(q, `${lang} phone tip`); await small(q, `${lang} phone tip`, /howto-tip/, 48);
      expect(await q.getByTestId('shoot-tip').evaluate((el) => [...el.querySelectorAll('*')].every((x) => x.scrollWidth <= x.clientWidth + 1 || getComputedStyle(x).overflow !== 'visible')), `${lang}: the tip overflows`);
      await q.getByTestId('shoot-tip-open').click(); await guide(q).waitFor();
      expect(await q.getByRole('dialog', { name: title }).isVisible(), `${lang}: the dialog is not named "${title}"`);
      await shot(q, `HS-E2-sheet-${lang}-phone`);
      for (const g of GUIDES) {
        await q.getByTestId(`shoot-chip-${g.slug}`).click(); await checkGuide(q, g, `${lang} ${g.slug}`);
        const over = await q.evaluate(() => [...document.querySelectorAll('.lf-howto__tips li, .lf-howto__table li, .lf-howto__shots li, .lf-howto__foot, .lf-howto__caption, .lf-howto h3')].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent.slice(0, 30)));
        expect(!over.length, `${lang} ${g.slug}: text wider than its box: ${over.join(' | ')}`);
        await noSideways(q, `${lang} ${g.slug}`);
        const english = await q.getByTestId('shoot-tips').locator('li').allInnerTexts();
        expect(english.every((x) => /[가-힣ぁ-んァ-ン一-龥]/.test(x)), `${lang} ${g.slug}: a checklist line is not translated: ${english.find((x) => !/[가-힣ぁ-んァ-ン一-龥]/.test(x))}`);
      }
      await axe(q, `${lang} phone sheet`);
      await q.keyboard.press('Escape'); await c.close();
    }

    // 9. 데스크톱 ko · ja: 대화상자가 880px 안에 들어가고 넘치지 않는다
    for (const lang of ['ko', 'ja']) {
      const c = await b.newContext({ storageState: await mine.storageState(), viewport: { width: 1440, height: 1100 } });
      await c.addCookies([{ name: 'lefa_lang', value: lang, url: base }, { name: 'lefa_theme', value: 'dark', url: base }]);
      const q = ready(await c.newPage()); await q.goto(`${base}${project}/edit`, { waitUntil: 'networkidle' });
      await (await tipsButton(q)).click(); await guide(q).waitFor(); await settle(q);
      const w = (await q.getByRole('dialog').boundingBox()).width; expect(w <= 880 + 1, `${lang}: the dialog is ${w}px wide`);
      const over = await q.evaluate(() => [...document.querySelectorAll('.lf-howto__tips li, .lf-howto__table li, .lf-howto__shots li, .lf-howto__chip')].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent.slice(0, 30)));
      expect(!over.length, `${lang} desktop: text wider than its box: ${over.join(' | ')}`);
      await shot(q, `HS-E2-guide-${lang}`); await axe(q, `${lang} guide (dark)`);
      await c.close();
    }

    // 10. 프로젝트 정리: 안내는 새 데이터를 만들지 않는다 — 계정에 남는 것은 프로젝트뿐
    await p.goto(`${base}${project}`); await h1(p).filter({ hasText: `Shoot ${RUN}` }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);
    await mine.close();
    expect(!a11y.length, `accessibility problems: ${a11y.join(' | ')}`);
  },
};
