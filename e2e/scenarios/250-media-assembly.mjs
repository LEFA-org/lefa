// Media Lab 조립 재설계 S2 · 조립 템플릿 + 조립 스타일 (MEDIA_ASSEMBLY_V1): 샘플 3D 모델(Gingerbread House) 프로젝트 →
// 켜짐(E2E_ASM=1): 갤러리의 3D 카드는 조립 · 모델 투어 둘(조립이 먼저 — 지금 쓰는 템플릿 카드는 고른 채로 남는다), 옛 3D 카드는 숨는다 → 조립을 고르면 장면 셋(Hook · Assembly · Reveal) ·
// Make it yours · Motion에 "Assembly style"(설명서처럼 · 퍼져서 모이기), 옛 조립 방식 고르기(Directional · Layer · Wave …)는 이 화면에 없다 → 스타일을 바꾸면 미리보기 그림 · 저장된 장면(direction.motion.variant · 조립 종류)이 바뀌고
// 길이 · 글자는 그대로, 되돌리기로 돌아온다 → 끝까지 내보내기 시작(영상 + 엔딩 카드) → axe(라이트 · 다크) · 휴대폰 390px(가로 스크롤 없음 · 44px).
// 조립 속도 슬라이더(설계 4.1): Auto에서 바꾸면 영상 길이가 바뀌고 "About {n}s of assembly"가 따라온다 · 되돌리기 · 목표 길이(30 s)에서는 슬라이더 없이 한 줄 · 휴대폰에서 눌러 바꾼다(44px) · 라이트 · 다크 axe.
// 꺼짐(기본 — E2E_ASM 없이): 갤러리에 조립 카드가 없고 옛 3D 카드가 그대로이며 Motion에 조립 스타일이 없다 (같은 시나리오를 한 번 더 돌린다).
// 이 시나리오만의 새 계정(e2e-*@lefa.local — 끝나면 e2e:cleanup이 지운다)으로 돈다. 3D 샘플 모델이 필요하다(e2e:isolated가 LITOR_PACK_BIN으로 시드한다).
// 스크린샷: E2E_SHOTS=1 E2E_SHOT_DIR=<폴더>
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { AxeBuilder } from '@axe-core/playwright';
import { readMedia } from '../../apps/api/src/lib/media-files.ts';
import { OUTRO_CONFIG } from '../../apps/api/src/lib/media-outro-config.ts';
import { exportReady, exportSettled, openExport, startExport } from '../export-panel.mjs';
import { findSmallTargets, phoneTab, sourceContinue, toSource } from '../lib.mjs';

const SLUG = 'assembly';
const OLD_3D = ['cinematic-reveal', 'exploded-assembly', 'dynamic-assembly', 'assembly-preview', 'exploded-view', 'infinite-loop', 'satisfying-build-v2', 'build-story', 'cinematic', 'detail-edit'];
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
export default {
  name: 'Media Lab Assembly: with the switch on the 3D gallery has Assembly and Model Tour only, the Assembly style (By the manual · Spread and gather) changes the preview and the saved scenes and can be undone, the export starts, light and dark pass axe and the phone has no sideways scroll and 44 px targets; with it off the old gallery is unchanged',
  tags: ['media', 'studio', 'a11y', 'mobile', 'tplv3'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0' || process.env.E2E_TPL_V3 === '0') return; // 꺼진 모습은 API 단위 테스트
    const ON = process.env.E2E_ASM === '1';
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now(); const handle = `e2e_asm_${stamp.toString(36)}`;
    const cookie = randomBytes(24).toString('base64url');
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-asm-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Assembly Maker', '${handle}' from u returning user_id),
      en as (insert into entitlements (user_id, kind, "limit", period, source, starts_at, ends_at, note)
        select user_id, k, 500, 'once', 'grant', now() - interval '1 minute', null, 'e2e: the assembly scenario starts an export' from pr, (values ('media_video_monthly'), ('media_image_monthly')) v(k) returning user_id),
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
    const cardIds = async (page) => {
      const read = () => page.locator('[data-slug]').evaluateAll((els) => els.filter((e) => /^tpl-card-/.test(e.getAttribute('data-testid') ?? '') && !/^tpl-card-bar-/.test(e.getAttribute('data-testid'))).map((e) => e.getAttribute('data-slug')));
      let list = await read(); for (let i = 0; i < 20 && list.length < 2; i++) { await page.waitForTimeout(500); list = await read(); }
      return list;
    };
    const card = (page, slug) => page.getByTestId(`tpl-card-${slug}`);
    const preview = (page) => page.getByTestId('quick-preview');
    const panel = (page) => page.getByTestId('export-panel');
    const snapshotOf = (id) => JSON.parse(sqlRun(`select coalesce(snapshot::text, 'null') from media_projects where id = '${id}'`));
    const savedSnap = async (page, id, pred, label) => {
      for (let i = 0; i < 60; i++) { const s = snapshotOf(id); if (s && pred(s)) return s; await page.waitForTimeout(500); }
      throw new Error(`${label}: the saved project does not have it`);
    };
    const scrubTo = (page, f) => page.locator('.lf-mq-transport__scrub').first().evaluate((el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, f);
    const grab = (page) => page.locator('.lf-mq-preview__canvas').evaluate((el) => {
      const t = document.createElement('canvas'); t.width = 48; t.height = Math.max(1, Math.round((48 * el.height) / el.width));
      const g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(el, 0, 0, t.width, t.height);
      return Array.from(g.getImageData(0, 0, t.width, t.height).data);
    });
    const dist = (a, c) => { let s = 0; const n = Math.min(a.length, c.length); for (let i = 0; i < n; i++) s += Math.abs(a[i] - c[i]); return s / n; };
    const stable = async (page) => {
      let prev = await grab(page);
      for (let i = 0; i < 40; i++) { await page.waitForTimeout(250); const cur = await grab(page); if (dist(prev, cur) < 0.3 && cur.some((v, k) => k % 4 === 3 && v > 0)) return cur; prev = cur; }
      return prev;
    };
    const at = async (page, f) => { await scrubTo(page, f); await page.waitForFunction((n) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === String(n), f, { timeout: 15000 }); return stable(page); };
    const MOVED = 1.2; // 평균 화소 차이 (0~255)
    mkdirSync(artifacts, { recursive: true });

    const makeProject = async (name) => {
      await p.goto(`${base}/studio/media/new`);
      await toSource(h1(p)); await p.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 30000 }); await skipTour(p);
      const sampleCard = p.locator('label.lf-mwiz__card', { hasText: 'Try a sample' });
      if (!await sampleCard.count()) throw new Error('250: this database has no sample model — seed it with LITOR_PACK_BIN');
      await sampleCard.click();
      await p.locator('.lf-mwiz__row', { hasText: 'Gingerbread House' }).click();
      await sourceContinue(p);
      await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
      await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
      await p.getByLabel('Project name').fill(name);
      await p.getByRole('button', { name: 'Create project' }).click();
      await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 60000 });
      const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
      await skipTour(p);
      await card(p, 'cinematic-reveal').or(card(p, SLUG)).first().waitFor({ timeout: 30000 });
      await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 }).catch(() => undefined);
      return id;
    };
    const motionOpen = async (page) => {
      const body = page.getByTestId('mi-motion-body');
      if (!(await body.count())) await page.getByTestId('mi-motion-toggle').click();
      await body.waitFor({ timeout: 15000 });
    };
    const styleSeg = (page) => page.getByTestId('asm-style-seg');

    try {
      const id = await makeProject(`Assembly ${stamp.toString(36)}`);
      const first = await cardIds(p);
      if (!ON) {
        // ── 꺼짐: 옛 갤러리 그대로 (조립 카드 없음 · 옛 3D 카드 있음), Motion에 조립 스타일 없음
        expect(!first.includes(SLUG), `the Assembly card is in the gallery with the switch off: ${first.join(', ')}`);
        for (const s of ['cinematic-reveal', 'exploded-assembly', 'dynamic-assembly', 'hero-reveal']) expect(first.includes(s), `the old card ${s} is missing with the switch off: ${first.join(', ')}`);
        await card(p, 'exploded-assembly').scrollIntoViewIfNeeded(); await card(p, 'exploded-assembly').click();
        await p.locator('[data-testid=quick-preview][data-template="exploded-assembly"]').waitFor({ timeout: 30000 });
        await motionOpen(p);
        expect(await p.getByTestId('asm-body').count() === 0, 'the Assembly style shows for an old template');
        await axe(p, 'dark editor, switch off');
        expect(!errors.length, `page errors: ${errors.slice(0, 3).join(' | ')}`);
        expect(!a11y.length, `a11y: ${a11y.join(' ; ')}`);
        console.log('250 (switch off): old gallery unchanged');
        return;
      }

      // ── 켜짐 1. 새 프로젝트는 옛 기본(Cinematic Showcase)으로 시작하므로 그 카드는 고른 채로 남는다. 숨겨진 옛 3D 카드는 없고, 조립이 모델 투어보다 앞이다
      expect(first.includes(SLUG) && first.includes('hero-reveal'), `the gallery lacks Assembly or Model Tour: ${first.join(', ')}`);
      expect(first.indexOf(SLUG) < first.indexOf('hero-reveal'), `Assembly is not before Model Tour: ${first.join(', ')}`);
      for (const s of OLD_3D.filter((x) => x !== 'cinematic-reveal')) expect(!first.includes(s), `the old 3D card ${s} is still in the gallery: ${first.join(', ')}`);
      const asmCard = card(p, SLUG);
      expect((await asmCard.innerText()).includes('Assembly'), `the card text: ${await asmCard.innerText()}`);
      await shot(p, 'desktop-dark-gallery');

      // 2. 조립을 고른다: 장면 셋 · 저장 · 카드는 둘뿐
      await asmCard.scrollIntoViewIfNeeded(); await asmCard.click();
      // 갤러리에서 조립으로 바꿀 때는 덩어리 나누기 화면이 뜨지 않는다 (#321 — 처음부터 조립인 프로젝트를 처음 열 때만. 화면 자체는 252)
      await p.locator(`[data-testid=quick-preview][data-template="${SLUG}"]`).waitFor({ timeout: 30000 });
      await p.locator('.ult-toast').filter({ hasText: 'Template changed to Assembly' }).waitFor();
      expect(await p.getByTestId('chunks-screen').count() === 0, 'the chunk screen opens when switching to Assembly from the gallery');
      const s0 = await savedSnap(p, id, (x) => x.templateSlug === SLUG, 'Assembly saved');
      expect(s0.scenes.map((x) => x.name).join('/') === 'Hook/Assembly/Reveal', `scenes: ${s0.scenes.map((x) => x.name).join(' / ')}`);
      expect(!s0.direction?.motion?.variant, `a style is saved by default: ${JSON.stringify(s0.direction)}`);
      expect(s0.scenes[1].sequence?.kind === 'guided', `the default Assembly scene is ${s0.scenes[1].sequence?.kind}`);
      const two = (await cardIds(p)).filter((x) => x !== 'blank'); // 빈 프로젝트 카드는 3D 템플릿이 아니다
      expect(two.length === 2 && two[0] === SLUG && two[1] === 'hero-reveal', `with Assembly picked the 3D cards are: ${two.join(', ')}`);

      // 3. Make it yours · Motion: 조립 스타일 · 옛 조립 방식 고르기는 없다
      await motionOpen(p);
      await p.getByTestId('asm-body').waitFor({ timeout: 15000 });
      const names = await styleSeg(p).getByRole('radio').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? e.innerText.trim()));
      expect(names.join('|') === 'By the manual|Spread and gather', `the styles: ${names.join('|')}`);
      expect(await styleSeg(p).getByRole('radio', { name: 'By the manual' }).isChecked(), 'By the manual is not on by default');
      expect((await p.getByTestId('asm-style-desc').innerText()).length > 10, 'the style has no one-line description');
      expect(await p.getByTestId('asm-nosteps').count() === 0, 'the Gingerbread House has steps but the no-steps note shows');
      const body = await p.locator('body').innerText();
      for (const word of ['Directional', 'Wave', 'Floating', 'Submodel', 'Assembly sequence']) expect(!body.includes(word), `the old assembly sequence choice "${word}" shows on the Assembly screen`);
      await shot(p, 'desktop-dark-motion');
      await axe(p, 'dark editor, Assembly style', '[data-testid=asm-body]');

      // 4. 스타일을 바꾼다: 미리보기 그림 · 저장된 장면이 바뀌고 길이 · 글자는 그대로
      const mid = (s) => s.scenes[0].durationFrames + Math.round(s.scenes[1].durationFrames * 0.5);
      const before = await at(p, mid(s0));
      await styleSeg(p).getByRole('radio', { name: 'Spread and gather' }).click();
      await p.locator('.ult-toast').filter({ hasText: 'Assembly style: Spread and gather' }).waitFor();
      const s1 = await savedSnap(p, id, (x) => x.direction?.motion?.variant === 'exploded', 'exploded style saved');
      expect(s1.scenes[1].sequence?.kind === 'spread', `the Assembly scene is ${s1.scenes[1].sequence?.kind}, not spread`);
      expect(s1.templateSlug === SLUG && s1.scenes.map((x) => x.name).join('/') === 'Hook/Assembly/Reveal', 'the style change changed the template or the scene names');
      expect(JSON.stringify(s1.tracks.filter((t) => t.type === 'text').map((t) => t.clips.map((c) => c.text?.binding))) === JSON.stringify(s0.tracks.filter((t) => t.type === 'text').map((t) => t.clips.map((c) => c.text?.binding))), 'the style change changed the text');
      expect(await styleSeg(p).getByRole('radio', { name: 'Spread and gather' }).isChecked(), 'the chosen style is not marked');
      const after = await at(p, mid(s1));
      expect(dist(before, after) > MOVED, `the preview did not change with the style (${dist(before, after).toFixed(2)})`);
      await shot(p, 'desktop-dark-motion-exploded');

      // 5. 되돌리기: 설명서처럼으로 돌아오고 저장된 스타일이 사라진다
      await p.locator('.ult-toast').filter({ hasText: 'Assembly style' }).getByRole('button', { name: 'Undo' }).click();
      const s2 = await savedSnap(p, id, (x) => !x.direction?.motion?.variant && x.scenes[1].sequence?.kind === 'guided', 'undo saved');
      expect(JSON.stringify(s2.scenes) === JSON.stringify(s0.scenes), 'after Undo the scenes are not the same as before');
      expect(await styleSeg(p).getByRole('radio', { name: 'By the manual' }).isChecked(), 'By the manual is not marked after Undo');
      // 다시 퍼져서 모이기로 두고 내보낸다
      await styleSeg(p).getByRole('radio', { name: 'Spread and gather' }).click();
      await savedSnap(p, id, (x) => x.direction?.motion?.variant === 'exploded', 'exploded style saved again');

      // 6. 다시 열어도 스타일이 남는다 · 화면에 설명이 따라온다
      await p.goto(`${base}/studio/media/projects/${id}/edit`); await preview(p).waitFor({ timeout: 30000 }); await skipTour(p); await motionOpen(p);
      expect(await styleSeg(p).getByRole('radio', { name: 'Spread and gather' }).isChecked(), 'the style is lost after reopening');

      // 7. 내보내기 시작 (끝까지)
      await openExport(p, base, `/studio/media/projects/${id}`); await skipTour(p);
      await panel(p).getByRole('radio', { name: '1:1' }).click(); await panel(p).getByRole('radio', { name: '720p' }).click(); await panel(p).getByRole('radio', { name: '24 fps' }).click();
      await exportSettled(p);
      await axe(p, 'dark export panel', '[data-testid=export-panel]');
      await startExport(p, null); await exportReady(p, 480000);
      await panel(p).getByRole('heading', { name: 'Your video is ready' }).waitFor();
      const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), panel(p).getByTestId('export-download').click()]);
      const file = `${artifacts}/250-assembly.mp4`; await d.saveAs(file);
      const info = readMedia(new Uint8Array(await readFile(file)));
      expect(info?.format === 'mp4', `the export is not an MP4: ${JSON.stringify(info)}`);
      expect(Math.abs((info.durationSec ?? 0) - (s1.durationFrames / s1.fps + OUTRO_CONFIG.seconds)) < 0.4, `the video is ${info.durationSec}s, the project ${s1.durationFrames / s1.fps} s + the ${OUTRO_CONFIG.seconds} s ending card`);
      console.log(`250 export: ${info.durationSec}s`);

      // 8. 라이트
      const light = await open('light', { width: 1440, height: 900 });
      const l = ready(await light.newPage());
      try {
        await l.goto(`${base}/studio/media/projects/${id}/edit`); await preview(l).waitFor({ timeout: 30000 }); await skipTour(l);
        await motionOpen(l); await l.getByTestId('asm-body').waitFor();
        await axe(l, 'light editor, Assembly style', '[data-testid=asm-body]'); await axe(l, 'light editor, whole page');
        await shot(l, 'desktop-light-motion');
      } finally { await light.close(); }

      // 9. 휴대폰 390px (밝은 화면): 가로 스크롤 없음 · 터치 44px · 조립 스타일은 Motion 시트
      const phone = await open('light', { width: 390, height: 844 }, { isMobile: true, hasTouch: true, userAgent: IPHONE_UA });
      const m = ready(await phone.newPage());
      try {
        await m.goto(`${base}/studio/media/projects/${id}/edit`); await preview(m).waitFor({ timeout: 30000 }); await skipTour(m); await settle(m);
        await noSideways(m, 'editor at 390px');
        expect((await preview(m).getAttribute('data-template')) === SLUG, 'the phone editor did not open Assembly');
        await phoneTab(m, 'Motion'); await settle(m);
        await m.getByTestId('asm-style-seg').waitFor({ timeout: 10000 });
        const chips = await m.getByTestId('asm-style-seg').getByRole('radio').count();
        expect(chips === 2, `two style chips on the phone (got ${chips})`);
        const box = await m.getByTestId('asm-style-seg').evaluate((el) => { const r = el.getBoundingClientRect(); return [...el.querySelectorAll('[role=radio]')].map((c) => { const q = c.getBoundingClientRect(); return { h: q.height, inside: q.left >= r.left - 1 && q.right <= r.right + 1 && q.right <= innerWidth + 1 }; }); });
        expect(box.every((x) => x.inside), 'the style chips leave their box on the phone');
        expect(box.every((x) => x.h >= 44), `the style chips are under 44px tall on the phone (${box.map((x) => Math.round(x.h)).join(', ')})`);
        await noSideways(m, 'Assembly style sheet at 390px');
        await small(m, 'Assembly style chips on the phone', /asm|segmented|radio/i);
        await axe(m, 'light phone editor, Assembly style');
        await m.getByTestId('asm-style-seg').getByRole('radio', { name: 'By the manual' }).click(); await settle(m);
        await savedSnap(p, id, (x) => !x.direction?.motion?.variant, 'the phone switched the style back');
        await shot(m, 'phone-light-motion');
        await m.goto(`${base}/studio/media/projects/${id}/edit`); await preview(m).waitFor({ timeout: 30000 }); await skipTour(m); // 열려 있는 Motion 시트를 닫는 대신 다시 연다
        await phoneTab(m, 'Template'); await settle(m);
        await noSideways(m, 'Template sheet at 390px');
        await small(m, 'gallery cards on the phone', /tpl-card/);
        await shot(m, 'phone-light-gallery');
      } finally { await phone.close(); }

      // 9b. 조립 속도 (설계 4.1): 지금은 설명서처럼 · Auto. 손잡이를 키보드로 한 칸 올리면 영상이 짧아지고 되돌리면 그대로 돌아온다
      const speedBox = (page) => page.getByTestId('asm-speed');
      const thumb = (page) => speedBox(page).getByRole('slider', { name: 'Assembly speed' });
      const aboutSeconds = async (page) => Number(/(\d+)/.exec(await speedBox(page).getByTestId('asm-speed-about').innerText())?.[1]);
      const sceneSeconds = (s) => Math.max(1, Math.round(s.scenes[1].durationFrames / s.fps));
      const openSpeed = async (page) => {
        await page.goto(`${base}/studio/media/projects/${id}/edit`); await preview(page).waitFor({ timeout: 30000 }); await skipTour(page); await motionOpen(page);
        await speedBox(page).waitFor({ timeout: 15000 }); await page.waitForFunction(() => !document.querySelector('[data-testid="asm-speed"] [role=slider][aria-disabled]'), null, { timeout: 60000 });
      };
      await openSpeed(p);
      const a0 = await savedSnap(p, id, (x) => !x.direction?.motion?.variant && x.scenes[1].sequence?.kind === 'guided', 'guided before the speed slider');
      expect(await thumb(p).getAttribute('aria-valuetext') === '1×', `the speed starts at ${await thumb(p).getAttribute('aria-valuetext')}`);
      expect(await aboutSeconds(p) === sceneSeconds(a0), `About ${await aboutSeconds(p)}s, the assembly scene is ${sceneSeconds(a0)}s`);
      const speedText = await speedBox(p).innerText();
      expect(speedText.includes('Slower') && speedText.includes('Faster'), `the slider ends are not named: ${speedText}`);
      await thumb(p).focus(); await p.keyboard.press('ArrowRight');
      await p.locator('.ult-toast').filter({ hasText: 'Assembly speed: 1.25×' }).waitFor();
      const a1 = await savedSnap(p, id, (x) => x.scenes[1].sequence?.settings?.speed === 1.25, 'speed 1.25 saved');
      expect(a1.durationFrames < a0.durationFrames && a1.scenes[1].durationFrames < a0.scenes[1].durationFrames, `faster did not shorten the video (${a0.durationFrames} → ${a1.durationFrames})`);
      expect(a1.scenes.map((x) => x.name).join('/') === 'Hook/Assembly/Reveal', 'the speed change changed the scenes');
      expect(await thumb(p).getAttribute('aria-valuetext') === '1.25×', 'the slider does not show 1.25×');
      expect(await aboutSeconds(p) === sceneSeconds(a1), `About ${await aboutSeconds(p)}s after the change, the scene is ${sceneSeconds(a1)}s`);
      await p.locator('.ult-toast').filter({ hasText: 'Assembly speed' }).getByRole('button', { name: 'Undo' }).click();
      await savedSnap(p, id, (x) => x.scenes[1].sequence?.settings === undefined && x.durationFrames === a0.durationFrames, 'the speed change undone');
      await thumb(p).focus(); await p.keyboard.press('ArrowLeft');
      const slow = await savedSnap(p, id, (x) => x.scenes[1].sequence?.settings?.speed === 0.75, 'speed 0.75 saved');
      expect(slow.durationFrames > a0.durationFrames, `slower did not lengthen the video (${a0.durationFrames} → ${slow.durationFrames})`);
      await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');
      await savedSnap(p, id, (x) => x.scenes[1].sequence?.settings?.speed === 1.5, 'speed 1.5 saved');
      // 화면 캡처 · axe: 새로 연 화면(알림 없음)에서 다크 · 라이트
      const shootSpeed = async (page, name) => { await speedBox(page).scrollIntoViewIfNeeded(); await settle(page); await shot(page, name); };
      await openSpeed(p);
      expect(await thumb(p).getAttribute('aria-valuetext') === '1.5×', 'the speed is lost after reopening');
      await axe(p, 'dark editor, Assembly speed', '[data-testid=asm-body]'); await shootSpeed(p, 'speed-desktop-dark');
      const lightSpeed = await open('light', { width: 1440, height: 900 });
      try {
        const l2 = ready(await lightSpeed.newPage()); await openSpeed(l2);
        await axe(l2, 'light editor, Assembly speed', '[data-testid=asm-body]'); await shootSpeed(l2, 'speed-desktop-light');
      } finally { await lightSpeed.close(); }

      // 9c. 휴대폰 390px: Motion 시트의 슬라이더를 눌러 바꾼다 (가로 스크롤 없음 · 44px), 라이트 · 다크
      for (const theme of ['light', 'dark']) {
        const phoneSpeed = await open(theme, { width: 390, height: 844 }, { isMobile: true, hasTouch: true, userAgent: IPHONE_UA });
        try {
          const m2 = ready(await phoneSpeed.newPage());
          await m2.goto(`${base}/studio/media/projects/${id}/edit`); await preview(m2).waitFor({ timeout: 30000 }); await skipTour(m2); await settle(m2);
          await phoneTab(m2, 'Motion'); await speedBox(m2).waitFor({ timeout: 15000 });
          await m2.waitForFunction(() => !document.querySelector('[data-testid="asm-speed"] [role=slider][aria-disabled]'), null, { timeout: 60000 });
          await speedBox(m2).scrollIntoViewIfNeeded(); await settle(m2);
          const control = speedBox(m2).locator('.ult-slider__control');
          const box = await control.boundingBox();
          expect(box.height >= 44 && box.x >= 0 && box.x + box.width <= 390, `the slider on the phone is ${Math.round(box.width)}×${Math.round(box.height)} at x=${Math.round(box.x)}`);
          await noSideways(m2, `Assembly speed sheet at 390px (${theme})`);
          await small(m2, `Assembly speed on the phone (${theme})`, /ult-slider/);
          await axe(m2, `${theme} phone editor, Assembly speed`);
          await shootSpeed(m2, `speed-phone-${theme}`);
          if (theme === 'light') {
            await control.tap({ position: { x: box.width - 2, y: box.height / 2 } });
            const top = await savedSnap(p, id, (x) => x.scenes[1].sequence?.settings?.speed === 2, 'the phone set the fastest speed'); // 샘플(1461부품)의 빠른 쪽 끝 (#328에서 자연 길이가 절반이 돼 1.75 → 2)
            expect(top.durationFrames < a0.durationFrames, 'the fastest speed is not shorter');
          }
        } finally { await phoneSpeed.close(); }
      }

      // 9d. 목표 길이: 슬라이더 대신 한 줄. Auto로 돌아오면 고른 속도가 다시 걸린다
      await openSpeed(p);
      const openFormat = async (page) => { const t = page.getByTestId('mi-format-toggle'); if ((await t.getAttribute('aria-expanded')) !== 'true') await t.click(); await page.getByRole('group', { name: 'Length' }).waitFor(); };
      await openFormat(p); await p.getByRole('group', { name: 'Length' }).getByRole('button', { name: '30 s', exact: true }).click();
      await savedSnap(p, id, (x) => x.length?.mode === 'target' && x.length.seconds === 30, 'the 30 s target saved');
      await motionOpen(p); await speedBox(p).getByTestId('asm-speed-target').waitFor({ timeout: 15000 });
      expect((await speedBox(p).getByTestId('asm-speed-target').innerText()) === 'The target length sets the assembly speed.', 'the target line');
      expect(await speedBox(p).getByRole('slider').count() === 0, 'the slider shows with a target length');
      expect((await speedBox(p).getByTestId('asm-speed-overlap').innerText()).trim() === 'At this length, parts may overlap as they fly in.', 'a 30 s target for 1461 parts has no overlap line');
      await axe(p, 'dark editor, Assembly speed with a target', '[data-testid=asm-body]'); await shootSpeed(p, 'speed-desktop-dark-target');
      await openFormat(p); await p.getByRole('group', { name: 'Length' }).getByRole('button', { name: 'Auto', exact: true }).click();
      await savedSnap(p, id, (x) => x.length?.mode === 'auto' && x.scenes[1].sequence?.settings?.speed === 2, 'Auto applies the chosen speed again');
      await motionOpen(p); await thumb(p).focus(); await p.keyboard.press('Home');
      // 느린 쪽 끝은 모델의 자연 길이가 정한다 (본편 한도 안에 드는 가장 느린 칸 — 샘플은 0.5 또는 0.75): 슬라이더가 보이는 끝값이 저장돼야 한다
      const slowest = Number((await thumb(p).getAttribute('min')) ?? (await thumb(p).getAttribute('aria-valuemin'))); expect(slowest >= 0.25 && slowest < 1, `the slowest speed ${slowest}`);
      await savedSnap(p, id, (x) => x.scenes[1].sequence?.settings?.speed === slowest, 'Home picks the slowest speed');
      for (let i = 0; i < Math.round((1 - slowest) / 0.25); i++) await p.keyboard.press('ArrowRight');
      await savedSnap(p, id, (x) => x.scenes[1].sequence?.settings === undefined, '1× stores no speed');

      // 9e. 저장값(2×)이 빠른 쪽 끝을 넘으면 화면은 끝값이고, 끝을 누르면 그 속도로 다시 만든다.
      //     샘플의 Auto 끝은 이제 2×(저장할 수 있는 가장 큰 값)라서, 1.25×로 줄인 길이의 Manual 장면에서 본다 (Manual의 끝은 장면 길이가 정한다)
      await p.keyboard.press('ArrowRight');
      await savedSnap(p, id, (x) => x.scenes[1].sequence?.settings?.speed === 1.25, 'speed 1.25 before the Manual check');
      sqlRun(`update media_projects set snapshot = jsonb_set(jsonb_set(snapshot, '{scenes,1,sequence,settings}', '{"speed":2}'), '{length}', '{"mode":"manual"}') where id = '${id}'`);
      await openSpeed(p);
      const fastest = Number((await thumb(p).getAttribute('max')) ?? (await thumb(p).getAttribute('aria-valuemax'))); expect(fastest > 1 && fastest < 2, `the fastest speed of the Manual scene ${fastest}`);
      expect(await thumb(p).getAttribute('aria-valuetext') === `${fastest}×`, `a stored 2× shows ${await thumb(p).getAttribute('aria-valuetext')}`);
      await thumb(p).focus(); await p.keyboard.press('End');
      await savedSnap(p, id, (x) => x.scenes[1].sequence?.settings?.speed === fastest, 'End applies the fastest speed over a stored 2×');

      // 9f. Manual 조립 장면이 안전 길이보다 짧으면 겹침 줄이 뜨고 빠르게 할 수 없다
      await openFormat(p); await p.getByRole('group', { name: 'Length' }).getByRole('button', { name: '30 s', exact: true }).click();
      await savedSnap(p, id, (x) => x.length?.mode === 'target' && x.length.seconds === 30, 'the 30 s target saved again');
      sqlRun(`update media_projects set snapshot = jsonb_set(snapshot #- '{scenes,1,sequence,settings}', '{length}', '{"mode":"manual"}') where id = '${id}'`);
      await p.goto(`${base}/studio/media/projects/${id}/edit`); await preview(p).waitFor({ timeout: 30000 }); await skipTour(p); await motionOpen(p);
      await speedBox(p).getByTestId('asm-speed-overlap').waitFor({ timeout: 60000 });
      expect(await thumb(p).getAttribute('aria-disabled') === 'true', 'a short Manual scene can still be sped up');
      await axe(p, 'dark editor, Assembly speed with a short Manual scene', '[data-testid=asm-body]'); await shootSpeed(p, 'speed-desktop-dark-manual');
      await openFormat(p); await p.getByRole('group', { name: 'Length' }).getByRole('button', { name: 'Auto', exact: true }).click();
      await savedSnap(p, id, (x) => x.length?.mode === 'auto', 'back to Auto');

      // 10. Fine-tune 장면 속성: 조립 템플릿에는 "Assembly sequence" 섹션이 없다(스타일은 Motion에서 고른다). guided 장면이 선택 상자에 나오는 화면에서는 "By the manual"이 골라져 보인다
      //     (화면에서는 만들 수 없는 상태라, 저장된 templateSlug를 비워 섹션이 나오게 한다)
      const sceneSection = async () => {
        await p.goto(`${base}/studio/media/projects/${id}/edit?mode=fine`); await h1(p).waitFor({ timeout: 20000 }); await skipTour(p);
        if (!(await p.getByTestId('side-scene').count())) await p.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Scenes' }).click();
        await p.getByTestId('side-scene').nth(1).click();
        const panelScene = p.locator('.lf-mle-inspector').getByTestId('panel-scene'); await panelScene.waitFor({ timeout: 15000 });
        return panelScene.getByTestId('seq-section');
      };
      await savedSnap(p, id, (x) => x.scenes[1].sequence?.kind === 'guided', 'guided before the scene panel check');
      expect(await (await sceneSection()).count() === 0, 'the Assembly template shows the Assembly sequence section');
      sqlRun(`update media_projects set snapshot = jsonb_set(snapshot, '{templateSlug}', 'null') where id = '${id}'`);
      const seq = await sceneSection(); await seq.waitFor({ timeout: 15000 });
      await p.waitForFunction(() => !document.querySelector('[data-testid="seq-wait"]'), null, { timeout: 60000 });
      const select = seq.getByTestId('seq-kind-select');
      expect(await select.inputValue() === 'guided', `the select shows ${await select.inputValue()} for a guided scene`);
      expect((await select.locator('option:checked').innerText()) === 'By the manual', 'the selected option is not By the manual');
      await axe(p, 'dark scene panel, guided', '[data-testid=seq-section]');
      await shot(p, 'desktop-dark-scene-panel');

      expect(!errors.length, `page errors: ${errors.slice(0, 3).join(' | ')}`);
      expect(!a11y.length, `a11y: ${a11y.join(' ; ')}`);
    } finally {
      await dark.close().catch(() => undefined);
    }
  },
};
