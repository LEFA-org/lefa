// Media Lab 조립 · 덩어리 나누기 화면 (MEDIA_ASSEMBLY_V1): 샘플 3D 모델(Gingerbread House) 프로젝트 →
// 켜짐(E2E_ASM=1): 조립이 기본인 프로젝트(?template=assembly)를 처음 열면 화면이 저절로 한 번 뜬다 (뒤로 가면 그대로 · 새로고침해도 다시 안 뜬다 · 추천대로 만들면 아무것도 저장하지 않는다). 모델 투어 등에서 조립 카드를 골라 바꿀 때는 뜨지 않고, 저장해 둔 덩어리 · 속도가 그대로 돌아온다 →
// 덩어리를 고르면 누르기는 고른 덩어리의 부품만 잡는다 (앞을 가린 비친 부품은 지나쳐서 안쪽 부품이 눌린다 — 고르지 않았을 때는 그대로) →
// 덩어리 합치기 · 순서 바꾸기 · 나누기(부품 고르기) · 부품 옮기기(3D를 눌러 팝업) · 고정 각도 + 안내 · 속도 · 받침 경고(막지 않는다) · 추천으로 되돌리기 →
// "이대로 만들기"는 장면(sequence.settings.groups)에 저장하고 미리보기가 조립으로 바뀐다 · 조립 패널의 단추로 다시 열기 (바꾸면 토스트 + 되돌리기, 추천으로 되돌리면 저장이 지워진다) →
// 속도 슬라이더 아래 "더 느리게 못 가요" 한 줄 (큰 모델) → axe(다크 · 라이트) · 휴대폰 390px(가로 스크롤 없음 · 44px).
// 꺼짐(E2E_ASM 없이): 조립 카드가 없어 이 화면에 닿을 길이 없다 (옛 갤러리는 250이 본다).
// 이 시나리오만의 새 계정(e2e-*@lefa.local — 끝나면 e2e:cleanup이 지운다)으로 돈다. 3D 샘플 모델이 필요하다(e2e:isolated가 LITOR_PACK_BIN으로 시드한다).
// 스크린샷: E2E_SHOTS=1 E2E_SHOT_DIR=<폴더>
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { AxeBuilder } from '@axe-core/playwright';
import { findSmallTargets, phoneTab, sourceContinue, toSource } from '../lib.mjs';

const SLUG = 'assembly';
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
export default {
  name: 'Media Lab Assembly chunks: the screen opens before the template changes (Back leaves it alone, the recommendation stores nothing), chunks merge · reorder · split · move parts · lock the angle · change speed, a chunk built before its support only warns, "Build this way" saves the chunks and the Assembly panel reopens them (undoable, reset clears them), the slow-limit line shows for a big model, light and dark pass axe and the phone has no sideways scroll and 44 px targets',
  tags: ['media', 'studio', 'a11y', 'mobile', 'tplv3'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0' || process.env.E2E_TPL_V3 === '0') return;
    if (process.env.E2E_ASM !== '1') return; // 꺼진 모습(조립 카드 없음 · 옛 갤러리 그대로)은 250
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now(); const handle = `e2e_chk_${stamp.toString(36)}`;
    const cookie = randomBytes(24).toString('base64url');
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-chk-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Chunk Maker', '${handle}' from u returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '2 hours' from pr returning user_id)
      select user_id from s`);
    const open = async (theme, viewport, extra = {}) => {
      const ctx = await b.newContext({ viewport, ...extra });
      await ctx.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: theme, url: base }]);
      return ctx;
    };
    const dark = await open('dark', { width: 1440, height: 1000 });
    const p = ready(await dark.newPage());
    const errors = []; p.on('pageerror', (e) => errors.push(e.message));
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations({ subtree: true }).filter((x) => x.effect?.getComputedTiming().iterations !== Infinity).map((x) => x.finished.catch(() => undefined))));
    const axe = async (page, label, scope) => {
      await settle(page);
      const ab = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']); if (scope) ab.include(scope);
      const r = await ab.analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') { const dir = process.env.E2E_SHOT_DIR ?? artifacts; mkdirSync(dir, { recursive: true }); await page.screenshot({ path: `${dir}/${n}.png` }); } };
    const small = async (page, label, scope) => {
      await settle(page);
      const list = (await page.evaluate(findSmallTargets)).filter((s) => !s.inline && scope.test(s.sel + s.name));
      expect(!list.length, `${label}: targets under 44px: ${list.slice(0, 6).map((s) => `${s.sel} ${s.name} ${s.w}×${s.h}`).join(', ')}`);
    };
    const noSideways = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `${label}: the page scrolls sideways`);
    const skipTour = async (page) => { for (let i = 0; i < 3; i++) { const t = page.getByRole('button', { name: 'Skip tour' }); if (await t.count()) { await t.first().click().catch(() => undefined); await page.waitForTimeout(400); } } };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const card = (page, slug) => page.getByTestId(`tpl-card-${slug}`);
    const preview = (page) => page.getByTestId('quick-preview');
    const snapshotOf = (id) => JSON.parse(sqlRun(`select coalesce(snapshot::text, 'null') from media_projects where id = '${id}'`));
    const savedSnap = async (page, id, pred, label) => {
      for (let i = 0; i < 60; i++) { const s = snapshotOf(id); if (s && pred(s)) return s; await page.waitForTimeout(500); }
      throw new Error(`${label}: the saved project does not have it`);
    };
    const groupsOf = (s) => s?.scenes?.[1]?.sequence?.settings?.groups;
    const screen = (page) => page.getByTestId('chunks-screen');
    const cards = (page) => page.locator('[data-testid^="chunks-card-"]');
    const nameOfCard = (page, n) => page.getByTestId(`chunks-select-${n}`).locator('.lf-chk-card__name b').innerText();
    const counts = async (page) => (await page.locator('.lf-chk-card__count').allInnerTexts()).map((x) => Number(/(\d+)/.exec(x)?.[1]));
    const summary = (page) => page.getByTestId('chunks-summary').innerText();
    const chunkCount = async (page) => Number(/(\d+)/.exec(await summary(page))?.[1]);
    const select = async (page, n) => { const b2 = page.getByTestId(`chunks-select-${n}`); if ((await b2.getAttribute('aria-expanded')) !== 'true') await b2.click(); await page.getByTestId(`chunks-card-${n}`).getByTestId('chunks-speed').waitFor(); };
    // 번호표 자리(화면 좌표)를 눌러 그 부품을 고른다 — 번호표는 눌림을 막지 않고, 대표 부품 위에 있다
    // 순서 · 합치기 · 나누기 단추는 한 줄이고 카드 밖으로 나가지 않는다 (영어 · 한국어 · 일본어 문구 모두 — 문구는 짧게 둔다)
    const oneRow = async (page, label) => {
      const r = await page.evaluate(() => { const card = document.querySelector('[data-testid^="chunks-card-"][data-on]'); const c = card.getBoundingClientRect(); const rows = ['chunks-up', 'chunks-down', 'chunks-merge', 'chunks-split'].map((id) => card.querySelector(`[data-testid="${id}"]`).getBoundingClientRect()); return { tops: rows.map((x) => Math.round(x.top)), over: rows.some((x) => x.right > c.right - 4 || x.left < c.left) }; });
      expect(Math.max(...r.tops) - Math.min(...r.tops) < 6 && !r.over, `${label}: the order · merge · split buttons are not on one row inside the card (${JSON.stringify(r)})`);
    };
    const clickBadge = async (page, n) => {
      const badge = page.getByTestId(`chunks-badge-${n}`);
      await page.waitForFunction((k) => document.querySelector(`[data-testid="chunks-badge-${k}"]`)?.dataset.shown === '1', n, { timeout: 15000 });
      const r = await badge.boundingBox();
      await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
    };
    const waitLoaded = async (page) => { await page.getByTestId('chunks-canvas').locator('canvas').waitFor({ timeout: 60000 }); await page.waitForFunction(() => document.querySelectorAll('[data-testid^="chunks-badge-"][data-shown="1"]').length > 0, null, { timeout: 60000 }); };
    const motionOpen = async (page) => { const body = page.getByTestId('mi-motion-body'); if (!(await body.count())) await page.getByTestId('mi-motion-toggle').click(); await body.waitFor({ timeout: 15000 }); };
    mkdirSync(artifacts, { recursive: true });

    try {
      // ── 프로젝트 만들기 (조립이 아직 아닌 상태로 시작) — query가 있으면 마법사 주소에 붙인다 (?template=assembly)
      const createProject = async (name, query = '') => {
        await p.goto(`${base}/studio/media/new${query}`);
        await toSource(h1(p)); await p.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 30000 }); await skipTour(p);
        const sampleCard = p.locator('label.lf-mwiz__card', { hasText: 'Try a sample' });
        if (!await sampleCard.count()) throw new Error('252: this database has no sample model — seed it with LITOR_PACK_BIN');
        await sampleCard.click();
        await p.locator('.lf-mwiz__row', { hasText: 'Gingerbread House' }).click();
        await sourceContinue(p);
        await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
        await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
        await p.getByLabel('Project name').fill(name);
        await p.getByRole('button', { name: 'Create project' }).click();
        await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 60000 });
        return /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
      };
      // 0. 조립이 아닌 템플릿으로 시작한 프로젝트에서 조립 카드를 고르면 화면이 뜨지 않고 바로 바뀐다 (모델 투어 등에서 조립으로 바꿀 때 다시 묻지 않는다)
      const idT = await createProject(`Chunks switch ${stamp.toString(36)}`);
      await skipTour(p);
      await card(p, SLUG).waitFor({ timeout: 30000 });
      await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 }).catch(() => undefined);
      const startSlug = (await preview(p).getAttribute('data-template'));
      expect(startSlug !== SLUG, 'a new project already is Assembly');
      await p.waitForTimeout(1500); await skipTour(p);
      await card(p, SLUG).scrollIntoViewIfNeeded(); await card(p, SLUG).click();
      await p.locator(`[data-testid=quick-preview][data-template="${SLUG}"]`).waitFor({ timeout: 30000 });
      await p.waitForTimeout(2500);
      expect(await screen(p).count() === 0, 'switching to Assembly from another template opened the chunks screen');
      expect(snapshotOf(idT)?.templateSlug === SLUG || !!(await savedSnap(p, idT, (x) => x.templateSlug === SLUG, 'Assembly saved')), 'the switch did not reach Assembly');

      // 1. 조립이 기본인 프로젝트(?template=assembly)를 처음 열면 화면이 저절로 한 번 뜬다 · 추천이 색 · 번호표로 보인다
      const id = await createProject(`Chunks ${stamp.toString(36)}`, '?template=assembly');
      await screen(p).waitFor({ timeout: 60000 });
      expect(await screen(p).getAttribute('role') === 'dialog', 'the chunks screen is not a dialog');
      expect(await screen(p).getAttribute('data-theme') === 'dark', 'the dark site theme gives a light screen');
      expect(await screen(p).getAttribute('data-kind') === 'adopt', `the screen kind: ${await screen(p).getAttribute('data-kind')}`);
      await waitLoaded(p); await settle(p);
      const sum0 = await summary(p); const n0 = await chunkCount(p);
      expect(/^\d+ recommended · \d[\d,]* parts?$/.test(sum0), `the summary: ${sum0}`);
      expect(n0 >= 3 && (await cards(p).count()) === n0, `the chunk cards: ${await cards(p).count()} of ${n0}`);
      const parts0 = await counts(p); const total0 = parts0.reduce((a, c) => a + c, 0);
      expect((await p.getByTestId('chunks-build').innerText()).includes('Build with the recommendation'), 'the primary button is not "Build with the recommendation"');
      expect(await p.getByTestId('chunks-reset').count() === 0, 'Reset shows before any change');
      expect(await p.getByTestId('chunks-chip').isVisible(), 'the colour chip is missing');
      const shown = await p.locator('[data-testid^="chunks-badge-"][data-shown="1"]').count();
      expect(shown >= 2, `number badges in the 3D view: ${shown}`);
      await shot(p, 'chunks-desktop-dark-recommended');
      await axe(p, 'dark chunks, recommended', '[data-testid=chunks-screen]');

      // 2. 뒤로: 아무것도 저장되지 않는다. 한 번 본 것으로 쳐서 새로고침해도 다시 뜨지 않는다 (조립 패널의 단추로는 언제든)
      await p.getByTestId('chunks-back').click();
      await screen(p).waitFor({ state: 'detached', timeout: 10000 });
      { const saved = snapshotOf(id); expect(await preview(p).getAttribute('data-template') === SLUG && (!saved || (saved.templateSlug === SLUG && groupsOf(saved) === undefined)), 'Back changed the project'); }
      await p.goto(`${base}/studio/media/projects/${id}/edit`); await preview(p).waitFor({ timeout: 30000 }); await skipTour(p); await p.waitForTimeout(2500);
      expect(await screen(p).count() === 0, 'the chunks screen opened again after a refresh');

      // 3. Esc도 같다 (화면이 닫힌다) → 조립 패널의 단추로 다시 열어서 고친다
      await motionOpen(p); await p.getByTestId('asm-chunks-open').click(); await screen(p).waitFor(); await waitLoaded(p);
      await p.keyboard.press('Escape'); await screen(p).waitFor({ state: 'detached', timeout: 10000 });
      await p.getByTestId('asm-chunks-open').click(); await screen(p).waitFor(); await waitLoaded(p);

      // 4. 합치기: 아래와 합치면 덩어리가 하나 줄고 부품 수가 합쳐진다 · "이대로 만들기" · "추천으로 되돌리기"가 나온다
      await select(p, 2);
      expect((await p.getByTestId('chunks-card-2').getByTestId('chunks-merge').innerText()).includes('Merge down'), 'the merge button text');
      await oneRow(p, 'desktop');
      const two = parts0[1] + parts0[2];
      await p.getByTestId('chunks-card-2').getByTestId('chunks-merge').click();
      expect((await chunkCount(p)) === n0 - 1 && /edited/.test(await summary(p)), `after the merge: ${await summary(p)}`);
      const merged = await counts(p); expect(merged[1] === two && merged.reduce((a, c) => a + c, 0) === total0, `merged counts ${merged.join(',')} (want ${two} in the second)`);
      expect((await p.getByTestId('chunks-build').innerText()).includes('Build this way'), 'the primary button after an edit');
      await p.getByTestId('chunks-reset').waitFor();

      // 5. 추천으로 되돌리기: 처음 모습으로 (이름 · 개수 · 단추)
      await p.getByTestId('chunks-reset').click();
      expect((await chunkCount(p)) === n0 && /recommended/.test(await summary(p)), `after Reset: ${await summary(p)}`);
      expect(await p.getByTestId('chunks-reset').count() === 0, 'Reset still shows after Reset');
      expect((await p.getByTestId('chunks-build').innerText()).includes('Build with the recommendation'), 'the primary button after Reset');

      // 5b. 덩어리를 고르면 그 덩어리만 불투명하고 나머지는 비친다 (번호표도 흐리게) · 다시 누르면 전체 보기 · 고르면 누르기는 고른 덩어리의 부품만 잡는다
      const focusOf = (page) => screen(page).getAttribute('data-focus');
      const fadedBadges = (page) => page.locator('[data-testid^="chunks-badge-"][data-faded]').count();
      expect(await focusOf(p) === null && await fadedBadges(p) === 0, 'a chunk is focused before any was picked');
      await p.getByTestId('chunks-select-2').click(); await settle(p);
      const f2 = await focusOf(p); expect(!!f2, 'picking a chunk card did not focus it');
      expect(await p.getByTestId('chunks-badge-2').getAttribute('data-faded') === null && await fadedBadges(p) >= 1, 'the other chunks\' badges are not faded');
      expect(await p.getByTestId('chunks-card-2').getAttribute('data-on') !== null && await p.getByTestId('chunks-card-2').getByTestId('chunks-speed').isVisible(), 'the picked chunk lost its controls');
      await p.waitForTimeout(500); await shot(p, '투명-데스크톱-덩어리고름');
      await p.getByTestId('chunks-select-3').click(); expect(await focusOf(p) !== f2, 'picking another chunk kept the old focus'); await p.waitForTimeout(500); await shot(p, '투명-데스크톱-다른덩어리');
      // 덩어리를 고른 동안 누르기는 고른 덩어리의 부품만 잡는다: 가장 안쪽 덩어리(1)를 고르고 화면 한가운데를 훑어 누르면, 앞을 가린 바깥 덩어리의 부품이 아니라 늘 1번 덩어리의 부품이 잡힌다
      // (고르지 않은 전체 보기에서는 같은 자리에서 바깥 덩어리가 잡힌다 — 그래서 이 검사가 뜻을 가진다)
      const sweep = async (want) => {
        const box = await p.getByTestId('chunks-canvas').boundingBox(); const hits = [];
        for (let gy = 0; gy < 7; gy++) for (let gx = 0; gx < 7; gx++) {
          await p.mouse.click(box.x + box.width * (0.2 + 0.6 * gx / 6), box.y + box.height * (0.2 + 0.6 * gy / 6));
          await p.waitForTimeout(120);
          if (await p.getByTestId('chunks-popup').count()) { hits.push(await p.locator('.lf-chk-pop__d').innerText()); await p.keyboard.press('Escape'); await p.getByTestId('chunks-popup').waitFor({ state: 'detached' }); }
          if (want === 'focus' && (await focusOf(p)) === null) throw new Error('the focus was lost while tapping');
        }
        return hits;
      };
      await p.getByTestId('chunks-select-1').click(); await settle(p);
      const inner = await nameOfCard(p, 1);
      const focusedHits = await sweep('focus');
      expect(focusedHits.length >= 3, `taps that grabbed a part with chunk 1 focused: ${focusedHits.length}`);
      expect(focusedHits.every((h) => h.endsWith(` in ${inner}`)), `a tap grabbed a part of another chunk while ${inner} was focused: ${[...new Set(focusedHits)].slice(0, 4).join(' | ')}`);
      // 안쪽 부품이 잡힌 모습을 남긴다 (팝업이 "… in 1번 덩어리")
      { const box = await p.getByTestId('chunks-canvas').boundingBox(); let got = false;
        for (let gy = 0; gy < 7 && !got; gy++) for (let gx = 0; gx < 7 && !got; gx++) { await p.mouse.click(box.x + box.width * (0.3 + 0.4 * gx / 6), box.y + box.height * (0.3 + 0.4 * gy / 6)); await p.waitForTimeout(150); got = (await p.getByTestId('chunks-popup').count()) > 0; }
        expect(got, 'no tap grabbed a part of the focused chunk'); await settle(p); await p.waitForTimeout(400); await shot(p, '덩어리-고름-안쪽부품-잡힘'); await p.keyboard.press('Escape'); await p.getByTestId('chunks-popup').waitFor({ state: 'detached' }); }
      await p.getByTestId('chunks-select-1').click(); // 다시 누르면 전체 보기
      expect(await focusOf(p) === null, 'clicking chunk 1 again did not return to the full view');
      const fullHits = await sweep('full');
      expect(fullHits.some((h) => !h.endsWith(` in ${inner}`)), `in the full view every tap grabbed chunk 1 — the check above proves nothing: ${[...new Set(fullHits)].join(' | ')}`);
      await p.getByTestId('chunks-select-2').click(); await settle(p); // 이 아래 검사들은 2번을 고른 모습에서 이어 간다
      await p.getByTestId('chunks-select-3').click(); await settle(p);
      // 고른 덩어리를 다시 누르면 전체 보기
      const nowOn = await p.locator('[data-testid^="chunks-card-"][data-on]').getAttribute('data-testid'); const nn = nowOn.replace('chunks-card-', '');
      await p.getByTestId(`chunks-select-${nn}`).click();
      expect(await focusOf(p) === null && await fadedBadges(p) === 0, 'clicking the picked chunk again did not return to the full view');
      await p.waitForTimeout(500); await shot(p, '투명-데스크톱-전체보기');

      // 6. 나누기: 부품 고르기 → 3D에서 부품을 눌러 고르기 → 새 덩어리로 (한 덩어리에서 부품을 다 고르면 막는다)
      await select(p, 1);
      await p.getByTestId('chunks-card-1').getByTestId('chunks-split').click();
      await p.getByTestId('chunks-split-banner').waitFor();
      expect(await p.getByTestId('chunks-split-go').isDisabled(), 'Make a new chunk is on with nothing picked');
      await clickBadge(p, 1);
      await p.waitForFunction(() => /1 selected|1 part selected/.test(document.querySelector('[data-testid="chunks-split-banner"]')?.textContent ?? ''), null, { timeout: 8000 });
      await shot(p, 'chunks-desktop-dark-split');
      await p.getByTestId('chunks-split-go').click();
      expect((await chunkCount(p)) === n0 + 1, `after the split: ${await summary(p)}`);
      const split = await counts(p); expect(split.reduce((a, c) => a + c, 0) === total0 && split.includes(1), `split counts ${split.join(',')}`);
      await p.getByTestId('chunks-split-banner').waitFor({ state: 'detached' });
      // 나누기를 취소하면 고른 것이 사라진다
      await select(p, 1); await p.getByTestId('chunks-card-1').getByTestId('chunks-split').click(); await p.getByTestId('chunks-split-cancel').click();
      await p.getByTestId('chunks-split-banner').waitFor({ state: 'detached' });

      // 7. 부품 옮기기: 3D의 부품을 누르면 팝업 → 다른 덩어리를 누르면 옮겨진다 (옛 덩어리가 비면 지워진다)
      const before = await counts(p);
      await clickBadge(p, 3);
      await p.getByTestId('chunks-popup').waitFor({ timeout: 10000 });
      expect(await p.getByTestId('chunks-popup').getAttribute('role') === 'dialog', 'the part popup is not a dialog');
      await shot(p, 'chunks-desktop-dark-popup');
      await axe(p, 'dark chunks, part popup', '[data-testid=chunks-popup]');
      // 눌린 자리의 부품이 든 덩어리는 "Already here"로 꺼져 있다 (앞을 가린 다른 덩어리의 부품이 눌릴 수도 있어 번호표 자리가 아니라 꺼진 줄로 안다)
      const rows = await p.locator('[data-testid^="chunks-move-"]').evaluateAll((els) => els.map((e) => ({ n: Number(e.getAttribute('data-testid').replace('chunks-move-', '')), off: e.disabled })));
      const from = rows.filter((r) => r.off).map((r) => r.n); expect(from.length === 1, `rows that are off in the popup: ${JSON.stringify(rows)}`);
      expect((await p.getByTestId(`chunks-move-${from[0]}`).innerText()).includes('Already here'), 'the current chunk does not say Already here');
      const to = from[0] === 1 ? 2 : 1;
      await p.getByTestId(`chunks-move-${to}`).click();
      await p.getByTestId('chunks-popup').waitFor({ state: 'detached' });
      const after = await counts(p);
      const gone = before[from[0] - 1] === 1; // 하나뿐인 덩어리면 비어서 지워진다
      if (!gone) expect(after[from[0] - 1] === before[from[0] - 1] - 1 && after[to - 1] === before[to - 1] + 1, `the part did not move: ${before.join(',')} → ${after.join(',')} (from ${from[0]} to ${to})`);
      else expect(after.length === before.length - 1 && after.reduce((a2, c) => a2 + c, 0) === total0, `the emptied chunk stayed: ${before.join(',')} → ${after.join(',')}`);
      // 팝업은 Esc로 닫는다 (화면은 그대로)
      await clickBadge(p, 2); await p.getByTestId('chunks-popup').waitFor(); await p.keyboard.press('Escape');
      await p.getByTestId('chunks-popup').waitFor({ state: 'detached' }); expect(await screen(p).count() === 1, 'Esc on the popup closed the whole screen');

      // 8. 순서: 아래로 · 위로 (첫 덩어리는 위로 못 간다). 추천에서 다시 시작한다 — 첫 덩어리를 한 칸 내리면 그 위에 얹는 덩어리가 받침보다 먼저 지어진다
      await p.getByTestId('chunks-reset').click(); await p.getByTestId('chunks-reset').waitFor({ state: 'detached' });
      await select(p, 1);
      expect(await p.getByTestId('chunks-card-1').getByTestId('chunks-up').isDisabled(), 'the first chunk can go up');
      const c0 = await counts(p);
      await p.getByTestId('chunks-card-1').getByTestId('chunks-down').click();
      const c1 = await counts(p);
      expect(c1[0] === c0[1] && c1[1] === c0[0] && c1.length === c0.length, `the order did not change: ${c0.join(',')} → ${c1.join(',')}`); // 이름 없는 덩어리는 "Chunk {자리}"라 자리를 따라간다 — 부품 수로 본다
      // 받침 경고: 받침(첫 덩어리)이 한 칸 뒤로 가면 그 위에 얹는 덩어리가 받침보다 먼저 지어진다 — 경고만 뜨고 막지 않는다
      await p.locator('.lf-chk-card__warn').first().waitFor({ timeout: 8000 });
      expect(await p.locator('.lf-chk-card__warn').count() >= 1, 'no card shows a warning after the base moved later');
      await select(p, 1);
      await p.getByTestId('chunks-warn').waitFor();
      expect((await p.getByTestId('chunks-foot-note').innerText()).includes('You can still build it this way'), `the footer: ${await p.getByTestId('chunks-foot-note').innerText()}`);
      expect(await p.getByTestId('chunks-build').isEnabled(), 'a warning blocks the build');
      await shot(p, 'chunks-desktop-dark-warning');
      await axe(p, 'dark chunks, warning', '[data-testid=chunks-screen]');
      await select(p, 2); await p.getByTestId('chunks-card-2').getByTestId('chunks-up').click(); // 받침을 다시 앞으로
      await p.locator('.lf-chk-card__warn').waitFor({ state: 'detached', timeout: 8000 });

      // 9. 고정 각도: "지금 각도로 고정" → 안내 한 줄 · 카드 아래 줄 · 3D 위 칩 / "자동"으로 돌아간다
      await select(p, 1);
      const ang = p.getByTestId('chunks-card-1').getByTestId('chunks-angle');
      await ang.getByRole('radio', { name: 'Lock the current angle' }).click();
      await p.getByTestId('chunks-angle-note').waitFor();
      expect((await p.getByTestId('chunks-angle-note').innerText()).includes('won’t turn'), 'the angle note is missing the "won’t turn" line');
      expect((await p.getByTestId('chunks-select-1').innerText()).includes('Fixed'), 'the card does not say Fixed');
      expect((await p.getByTestId('chunks-chip').innerText()).includes('angle fixed'), `the chip: ${await p.getByTestId('chunks-chip').innerText()}`);
      await shot(p, 'chunks-desktop-dark-fixed');
      await axe(p, 'dark chunks, fixed angle', '[data-testid=chunks-screen]');

      // 10. 속도: 빠르게 → 카드 아래 줄에 보인다
      await select(p, 2);
      await p.getByTestId('chunks-card-2').getByTestId('chunks-speed').getByRole('radio', { name: 'Faster' }).click();
      expect((await p.getByTestId('chunks-select-2').innerText()).includes('Faster'), 'the card does not say Faster');

      // 11. 이대로 만들기: 장면에 덩어리가 저장된다 (각도 · 속도 포함) · 되돌리기 토스트
      const wantChunks = await chunkCount(p);
      await p.getByTestId('chunks-build').click();
      await screen(p).waitFor({ state: 'detached', timeout: 30000 });
      await p.locator('.ult-toast').filter({ hasText: 'Assembly chunks' }).first().waitFor();
      const s1 = await savedSnap(p, id, (x) => x.templateSlug === SLUG && !!groupsOf(x), 'the chunks saved');
      const g1 = groupsOf(s1);
      expect(g1.length === wantChunks, `${g1.length} chunks saved, ${wantChunks} on the screen`);
      expect(g1.some((g) => g.view && g.view !== 'auto' && Number.isFinite(g.view.yawDeg) && Number.isFinite(g.view.elevationDeg)), 'no fixed angle saved');
      expect(g1.some((g) => g.speed === 2), 'no faster chunk saved');
      expect(g1.reduce((a, g) => a + g.parts.length, 0) === total0, 'the saved chunks lost or doubled parts');
      expect(s1.scenes.map((x) => x.name).join('/') === 'Hook/Assembly/Reveal', `scenes: ${s1.scenes.map((x) => x.name).join(' / ')}`);

      // 11b. 모델 투어로 바꿨다가 조립으로 돌아와도 화면이 뜨지 않고, 저장해 둔 덩어리 · 속도가 그대로 돌아온다 (투어에 있는 동안은 direction.asmKeep이 기억한다)
      const TOUR = 'hero-reveal';
      await card(p, TOUR).scrollIntoViewIfNeeded(); await card(p, TOUR).click();
      await p.locator(`[data-testid=quick-preview][data-template="${TOUR}"]`).waitFor({ timeout: 30000 });
      const sTour = await savedSnap(p, id, (x) => x.templateSlug === TOUR, 'the Model tour saved');
      expect(JSON.stringify(sTour.direction?.asmKeep?.groups) === JSON.stringify(g1), 'the Model tour did not remember the chunks');
      expect(await screen(p).count() === 0, 'the chunks screen opened on the way to the Model tour');
      await card(p, SLUG).scrollIntoViewIfNeeded(); await card(p, SLUG).click();
      await p.locator(`[data-testid=quick-preview][data-template="${SLUG}"]`).waitFor({ timeout: 30000 });
      const sBack = await savedSnap(p, id, (x) => x.templateSlug === SLUG && !!groupsOf(x), 'back to Assembly with the chunks');
      await p.waitForTimeout(2500);
      expect(await screen(p).count() === 0, 'going from the Model tour back to Assembly opened the chunks screen again');
      expect(JSON.stringify(groupsOf(sBack)) === JSON.stringify(g1), 'the chunks changed on the way through the Model tour');
      expect(sBack.direction?.asmKeep === undefined, 'Assembly still carries the remembered chunks next to the scene ones');

      // 12. 조립 패널의 단추: 다시 열고 (저장된 것으로 시작) 그대로 닫으면 아무것도 안 바뀐다
      await motionOpen(p); await p.getByTestId('asm-chunks').waitFor({ timeout: 15000 });
      expect((await p.getByTestId('asm-chunks-open').innerText()).includes(`Split into chunks · ${wantChunks}`), `the panel button: ${await p.getByTestId('asm-chunks-open').innerText()}`);
      await shot(p, 'chunks-desktop-dark-panel-button');
      await axe(p, 'dark editor, chunks button', '[data-testid=asm-chunks]');
      await p.getByTestId('asm-chunks-open').click(); await screen(p).waitFor(); await waitLoaded(p);
      expect(await screen(p).getAttribute('data-kind') === 'reopen', 'the panel button did not open the reopen screen');
      expect((await chunkCount(p)) === wantChunks && /edited/.test(await summary(p)), `the reopened summary: ${await summary(p)}`);
      await p.getByTestId('chunks-build').click(); await screen(p).waitFor({ state: 'detached' });
      expect(JSON.stringify(groupsOf(snapshotOf(id))) === JSON.stringify(g1), 'building the same chunks again changed the saved ones');

      // 13. 다시 열어서 덩어리를 하나 합치면 저장이 바뀌고 되돌리기 토스트가 나온다 · 되돌리면 이전 것이 돌아온다
      await p.getByTestId('asm-chunks-open').click(); await screen(p).waitFor(); await waitLoaded(p);
      await select(p, 1); await p.getByTestId('chunks-card-1').getByTestId('chunks-merge').click();
      await p.getByTestId('chunks-build').click(); await screen(p).waitFor({ state: 'detached' });
      const s2 = await savedSnap(p, id, (x) => groupsOf(x)?.length === wantChunks - 1, 'the merged chunks saved');
      const toast = p.locator('.ult-toast').filter({ hasText: 'Assembly chunks' }); await toast.first().waitFor({ timeout: 10000 });
      await toast.first().getByRole('button', { name: 'Undo' }).click();
      await savedSnap(p, id, (x) => JSON.stringify(groupsOf(x)) === JSON.stringify(g1), 'Undo brought the chunks back');
      expect(groupsOf(s2).length === wantChunks - 1, 'the merge was not saved');

      // 14. 추천으로 되돌리고 만들면 저장된 덩어리가 지워진다 (그룹 없음 = 추천 순서 그대로)
      await p.getByTestId('asm-chunks-open').click(); await screen(p).waitFor(); await waitLoaded(p);
      await p.getByTestId('chunks-reset').click();
      expect((await p.getByTestId('chunks-build').innerText()).includes('Build with the recommendation'), 'the button after Reset on reopen');
      await p.getByTestId('chunks-build').click(); await screen(p).waitFor({ state: 'detached' });
      await savedSnap(p, id, (x) => x.templateSlug === SLUG && groupsOf(x) === undefined, 'the stored chunks were cleared');

      // 15. 속도 슬라이더 아래 한 줄: 큰 모델은 더 느리게 못 가요 (Auto에서만)
      await p.getByTestId('asm-speed').waitFor({ timeout: 15000 });
      await p.getByTestId('asm-speed-limited').waitFor({ timeout: 15000 });
      expect((await p.getByTestId('asm-speed-limited').innerText()).includes('can’t go slower than'), `the slow-limit line: ${await p.getByTestId('asm-speed-limited').innerText()}`);
      await shot(p, 'chunks-desktop-dark-slow-limit');

      // 16. 라이트: 다시 열기 화면과 패널 단추가 axe를 지난다 (편집기는 늘 어둡지만 이 화면은 사이트 테마를 따른다)
      const light = await open('light', { width: 1440, height: 900 });
      const l = ready(await light.newPage());
      try {
        await l.goto(`${base}/studio/media/projects/${id}/edit`); await preview(l).waitFor({ timeout: 30000 }); await skipTour(l);
        await motionOpen(l); await l.getByTestId('asm-chunks-open').click(); await screen(l).waitFor(); await waitLoaded(l); await settle(l);
        expect(await screen(l).getAttribute('data-theme') === 'light', 'the chunks screen does not follow the light site theme');
        await shot(l, 'chunks-desktop-light'); await axe(l, 'light chunks screen', '[data-testid=chunks-screen]');
        await select(l, 1); await l.getByTestId('chunks-card-1').getByTestId('chunks-angle').getByRole('radio', { name: 'Lock the current angle' }).click(); await settle(l);
        await axe(l, 'light chunks screen, fixed angle', '[data-testid=chunks-screen]');
        await l.keyboard.press('Escape'); await screen(l).waitFor({ state: 'detached' });
      } finally { await light.close(); }

      // 16b. 처음부터 조립인 프로젝트(?template=assembly): 덩어리를 고른 적이 없으면 처음 연 때 화면이 뜬다 (템플릿은 그대로). 넘기면 다시 열리지 않는다
      const id2 = await createProject(`Chunks adopt ${stamp.toString(36)}`, '?template=assembly');
      await screen(p).waitFor({ timeout: 60000 }); await waitLoaded(p);
      expect(await screen(p).getAttribute('data-kind') === 'adopt', `the screen kind for an Assembly project: ${await screen(p).getAttribute('data-kind')}`);
      expect(await preview(p).getAttribute('data-template') === SLUG || snapshotOf(id2)?.templateSlug === SLUG, 'the ?template=assembly project is not Assembly');
      expect((await p.getByTestId('chunks-build').innerText()).includes('Build with the recommendation'), 'the primary button on the first open');
      const nA = await chunkCount(p);
      await shot(p, 'chunks-desktop-dark-adopt');
      await p.getByTestId('chunks-build').click(); await screen(p).waitFor({ state: 'detached' });
      expect(await p.locator('.ult-toast').filter({ hasText: 'Assembly chunks' }).count() === 0, 'the recommendation answered with a toast');
      await p.goto(`${base}/studio/media/projects/${id2}/edit`); await preview(p).waitFor({ timeout: 30000 }); await skipTour(p); await p.waitForTimeout(2500);
      expect(await screen(p).count() === 0, 'a project that was already answered opens the chunks screen again');
      expect(groupsOf(snapshotOf(id2)) === undefined, 'answering with the recommendation stored chunks');
      // 고쳐서 넘기면 저장된다 (되돌리기 토스트) — 다른 프로젝트로 한 번 더
      const id3 = await createProject(`Chunks adopt2 ${stamp.toString(36)}`, '?template=assembly');
      await screen(p).waitFor({ timeout: 60000 }); await waitLoaded(p);
      await select(p, 1); await p.getByTestId('chunks-card-1').getByTestId('chunks-merge').click();
      expect((await chunkCount(p)) === nA - 1, 'the merge on the first open');
      await p.getByTestId('chunks-build').click(); await screen(p).waitFor({ state: 'detached' });
      await savedSnap(p, id3, (x) => x.templateSlug === SLUG && groupsOf(x)?.length === nA - 1, 'the chunks saved from the first open');
      // 닫기(Back)만 해도 넘긴 것으로 친다
      const id4 = await createProject(`Chunks adopt3 ${stamp.toString(36)}`, '?template=assembly');
      await screen(p).waitFor({ timeout: 60000 }); await waitLoaded(p); await p.getByTestId('chunks-back').click(); await screen(p).waitFor({ state: 'detached' });
      await p.goto(`${base}/studio/media/projects/${id4}/edit`); await preview(p).waitFor({ timeout: 30000 }); await skipTour(p); await p.waitForTimeout(2500);
      expect(await screen(p).count() === 0, 'Back did not count as answered');

      // 17. 휴대폰 390px: 가로 스크롤 없음 · 44px · 같은 화면이 세로로 쌓인다 (아래 버튼은 붙어 있다)
      const phone = await open('light', { width: 390, height: 844 }, { isMobile: true, hasTouch: true, userAgent: IPHONE_UA });
      const m = ready(await phone.newPage());
      try {
        await m.goto(`${base}/studio/media/projects/${id}/edit`); await preview(m).waitFor({ timeout: 30000 }); await skipTour(m); await settle(m);
        await phoneTab(m, 'Motion'); await settle(m);
        await m.getByTestId('asm-chunks-open').waitFor({ timeout: 15000 });
        await small(m, 'the chunks button on the phone', /asm-chunks/);
        await m.getByTestId('asm-chunks-open').click(); await screen(m).waitFor({ timeout: 15000 }); await waitLoaded(m); await settle(m);
        await noSideways(m, 'chunks screen at 390px');
        expect(await screen(m).getAttribute('data-phone') !== null, 'the phone layout is off at 390px');
        await small(m, 'the chunks screen on the phone', /chunks|lf-chk/);
        const foot = await m.getByTestId('chunks-build').boundingBox(); expect(foot && foot.y + foot.height <= 844 + 1 && foot.height >= 44, `the build button is not on screen / under 44px: ${JSON.stringify(foot)}`);
        const dims = await m.evaluate(() => { const hs = (q) => [...document.querySelectorAll(`.lf-chk ${q}`)].map((e) => Math.round(e.getBoundingClientRect().height)); const bs = [...document.querySelectorAll('.lf-chk__badge[data-shown="1"]')].map((e) => Math.round(e.getBoundingClientRect().width)); return { badge: Math.max(...bs), seg: hs('.ult-segmented__item'), acts: hs('.lf-chk-acts .ult-button') }; });
        expect(dims.badge <= 24, `the phone number badges are ${dims.badge}px`); expect(dims.seg.every((x) => x <= 33) && dims.acts.every((x) => x <= 33), `the phone buttons are thicker than the mockup: ${JSON.stringify(dims)}`);
        const bx = await m.locator('.lf-chk__badge[data-shown="1"]').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
        let tight = 0; for (let i = 0; i < bx.length; i++) for (let j = i + 1; j < bx.length; j++) if (Math.hypot(bx[i][0] - bx[j][0], bx[i][1] - bx[j][1]) < 19) tight++;
        expect(tight === 0, `${tight} phone number badges overlap`);
        await m.getByTestId('chunks-select-2').click(); await settle(m); await m.waitForTimeout(500);
        expect(!!(await screen(m).getAttribute('data-focus')) && await m.locator('[data-testid^="chunks-badge-"][data-faded]').count() >= 1, 'the phone did not focus the picked chunk');
        await noSideways(m, 'chunks screen at 390px, chunk picked'); await shot(m, '투명-폰-덩어리고름');
        await m.getByTestId('chunks-select-2').click(); expect(await screen(m).getAttribute('data-focus') === null, 'the phone did not return to the full view');
        await shot(m, 'chunks-phone-light-recommended'); await axe(m, 'light phone chunks screen', '[data-testid=chunks-screen]');
        await select(m, 2); await oneRow(m, 'phone');
        await m.getByTestId('chunks-card-2').getByTestId('chunks-angle').getByRole('radio', { name: 'Lock the current angle' }).click(); await settle(m);
        await noSideways(m, 'chunks screen at 390px, fixed angle'); await small(m, 'the chunks screen on the phone, fixed angle', /chunks|lf-chk/);
        await shot(m, 'chunks-phone-light-fixed'); await axe(m, 'light phone chunks screen, fixed angle', '[data-testid=chunks-screen]');
        // 폰에는 머리말 줄이 없어 "Reset to recommended"는 위쪽 줄의 아이콘 단추다 (고친 때만)
        expect(await m.getByTestId('chunks-reset').isVisible(), 'no Reset on the phone after an edit');
        await small(m, 'Reset on the phone', /chunks-reset/);
        await m.getByTestId('chunks-reset').click(); await m.getByTestId('chunks-reset').waitFor({ state: 'detached', timeout: 8000 });
        await m.getByTestId('chunks-back').click(); await screen(m).waitFor({ state: 'detached' });
      } finally { await phone.close(); }

      expect(!errors.length, `page errors: ${errors.slice(0, 3).join(' | ')}`);
      expect(!a11y.length, `a11y: ${a11y.join(' ; ')}`);
      console.log(`252: ${n0} recommended chunks, ${total0} parts — merge · reset · split · move · order · warning · angle · speed · build · reopen · undo · reset-clears`);
    } catch (e) {
      await p.screenshot({ path: `${artifacts}/252-failure.png` }).catch(() => undefined);
      throw e;
    }
  },
};
