// Media Lab 템플릿 개편 S4 · Infinite Loop (MEDIA_TEMPLATES_V3): 샘플 3D 모델 프로젝트 → 갤러리에서 Infinite Loop를 고르면 6초 프로젝트가 되고 Make it yours 맨 위에 Loop 묶음이 생긴다 →
// Variant(Orbit · Expand and collapse · Build and break)를 바꾸면 미리보기 그림이 달라지고 · 길이는 6초 그대로 · 장면 이름이 바뀌고 · Loop check는 "Seamless" · 되돌리기 →
// 내보내기 패널: 엔딩이 기본 꺼짐(Cinematic은 켬) + 안내 한 줄 · 체크리스트 "The loop closes smoothly" · 엔딩을 켜면 경고 + "The loop shows a hitch at the seam"(경고) · 끄면 돌아온다 → 내보내기 시작 →
// ko · axe(라이트 · 다크: Loop 묶음 · 내보내기 패널) · 휴대폰 390px(가로 스크롤 없음 · 44px).
// 이 시나리오만의 새 계정(e2e-*@lefa.local — 끝나면 e2e:cleanup이 지운다)으로 돈다. 3D 샘플 모델이 필요하다(e2e:isolated가 LITOR_PACK_BIN으로 시드한다).
// 꺼진 모습(MEDIA_TEMPLATES_V3 꺼짐)은 별도 서버가 필요해 API 단위 테스트(media-tpl-loop)가 잠근다
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { AxeBuilder } from '@axe-core/playwright';
import { exportSettled, openExport, startExport } from '../export-panel.mjs';
import { findSmallTargets, toSource, sourceContinue } from '../lib.mjs';

const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const VARIANTS = [['orbit', 'Orbit'], ['expand-collapse', 'Expand and collapse'], ['build-break', 'Build and break']];

export default {
  name: 'Media Lab Infinite Loop: the gallery card makes a 6 s project, the Loop group (Variant changes the preview pixels, keeps 6 s, renames the scenes, Loop check Seamless, Undo), export panel ending off by default with the loop notes and checklist, ko, axe, phone',
  tags: ['media', 'studio', 'a11y', 'mobile', 'tplv3'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0' || process.env.E2E_TPL_V3 === '0') return; // 꺼진 모습은 API 단위 테스트
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now(); const handle = `e2e_loop_${stamp.toString(36)}`;
    const cookie = randomBytes(24).toString('base64url');
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-loop-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Loop Maker', '${handle}' from u returning user_id),
      en as (insert into entitlements (user_id, kind, "limit", period, source, starts_at, ends_at, note)
        select user_id, k, 500, 'once', 'grant', now() - interval '1 minute', null, 'e2e: the loop scenario starts an export' from pr, (values ('media_video_monthly'), ('media_image_monthly')) v(k) returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '2 hours' from pr returning user_id)
      select user_id from s`);
    const open = async (theme, viewport, extra = {}) => {
      const ctx = await b.newContext({ viewport, ...extra });
      await ctx.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: theme, url: base }, ...(extra.lang ? [{ name: 'lefa_lang', value: extra.lang, url: base }] : [])]);
      return ctx;
    };
    const dark = await open('dark', { width: 1440, height: 1000 });
    const p = ready(await dark.newPage());
    const errors = []; p.on('pageerror', (e) => errors.push(e.message));
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') { const dir = process.env.E2E_SHOT_DIR ?? artifacts; mkdirSync(dir, { recursive: true }); await page.screenshot({ path: `${dir}/178-${n}.png` }); } };
    const a11y = [];
    const findings = []; // 소스에서 본 문제: 시나리오를 끝까지 돌린 뒤 한꺼번에 실패로 낸다
    const soft = (cond, msg) => { if (!cond) { findings.push(msg); console.log(`FINDING: ${msg}`); } };
    const seamText = async (page) => `${await page.getByTestId('loop-check').getAttribute('data-state')} · ${await page.getByTestId('loop-check-badge').innerText()} · ${await page.getByTestId('loop-check-ratio').innerText().catch(() => '')}`;
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations({ subtree: true }).filter((x) => x.effect?.getComputedTiming().iterations !== Infinity).map((x) => x.finished.catch(() => undefined))));
    const axe = async (page, label, scope) => {
      await settle(page);
      const ab = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']); if (scope) ab.include(scope);
      const r = await ab.analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const small = async (page, label, scope) => {
      await settle(page);
      const list = (await page.evaluate(findSmallTargets)).filter((s) => !s.inline && scope.test(s.sel + s.name));
      expect(!list.length, `${label}: targets under 44px: ${list.slice(0, 6).map((s) => `${s.sel} ${s.name} ${s.w}×${s.h}`).join(', ')}`);
      return list;
    };
    const noSideways = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `${label}: the page scrolls sideways`);
    const skipTour = async (page) => { for (let i = 0; i < 3; i++) { const t = page.getByRole('button', { name: 'Skip tour' }); if (await t.count()) { await t.first().click().catch(() => undefined); await page.waitForTimeout(400); } } };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const saved = (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const snapshotOf = (id) => JSON.parse(sqlRun(`select coalesce(snapshot::text, 'null') from media_projects where id = '${id}'`));
    const savedSnap = async (page, id, pred, label) => {
      for (let i = 0; i < 60; i++) { const s = snapshotOf(id); if (s && pred(s)) return s; await page.waitForTimeout(500); }
      throw new Error(`${label}: the saved project does not have it`);
    };
    const sixSeconds = (s) => s.durationFrames === s.fps * 6 && s.templateSlug === 'infinite-loop';

    /** 미리보기 캔버스를 세 시점(0 · 1/3 · 2/3 지점)에서 64px로 줄인 그림. 같은 값이 두 번 읽힐 때까지 기다린다 */
    const canvas = (page) => page.locator('.lf-mq-preview__canvas');
    const scrubTo = (page, f) => page.locator('.lf-mq-transport__scrub').first().evaluate((el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); }, f);
    const grab = (page) => canvas(page).evaluate((el) => {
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
    const frames = async (page) => {
      const max = Number(await page.locator('.lf-mq-transport__scrub').first().getAttribute('max'));
      const out = [];
      for (const k of [0, 1 / 3, 2 / 3]) { await scrubTo(page, Math.round(max * k)); out.push(await stable(page)); }
      await scrubTo(page, 0);
      return { max, shots: out };
    };
    const SAME = 1.5; const MOVED = 3; // 평균 화소 차이 (0~255)
    const sameLook = (a, c) => a.shots.every((x, i) => dist(x, c.shots[i]) < SAME);
    const diffLook = (a, c) => a.shots.some((x, i) => dist(x, c.shots[i]) > MOVED);

    const card = (page, slug) => page.getByTestId(`tpl-card-${slug}`);
    const stripLines = (page) => page.getByTestId('strip-scene').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
    const variantRadio = (page, name) => page.getByTestId('loop-variant').getByRole('radio', { name, exact: true });
    const undoTop = (page) => page.locator('.lf-ed5-top').getByRole('button', { name: 'Undo' });
    const panel = (page) => page.getByTestId('export-panel');
    const outro = (page) => panel(page).getByTestId('export-outro');
    const checks = (page) => panel(page).getByTestId('export-checks').locator('li').evaluateAll((els) => els.map((e) => ({ state: e.getAttribute('data-state'), text: e.innerText.replace(/\s+/g, ' ').trim() })));
    const flip = async (page, to) => { if ((await outro(page).isChecked()) !== to) await outro(page).locator('xpath=ancestor::label').click(); expect((await outro(page).isChecked()) === to, `the ending did not turn ${to ? 'on' : 'off'}`); };
    const checkItem = async (page, text) => { for (let i = 0; i < 30; i++) { const it = (await checks(page)).find((x) => x.text.includes(text)); if (it) return it; await page.waitForTimeout(200); } return null; };
    const openLoop = async (page) => {
      await page.getByTestId('mi-loop').waitFor();
      if ((await page.getByTestId('mi-loop-toggle').getAttribute('aria-expanded')) !== 'true') await page.getByTestId('mi-loop-toggle').click();
      await page.getByTestId('loop-body').waitFor();
    };

    try {
      // 0. 새 프로젝트 (샘플 3D 모델 · 9:16 · 기본 템플릿)
      await p.goto(`${base}/studio/media/new`);
      await toSource(h1(p)); await p.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 30000 }); await skipTour(p);
      const sampleCard = p.locator('label.lf-mwiz__card', { hasText: 'Try a sample' });
      if (!await sampleCard.count()) throw new Error('178: this database has no sample model — seed it with LITOR_PACK_BIN');
      await sampleCard.click();
      await p.locator('.lf-mwiz__row').first().click();
      await sourceContinue(p);
      await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
      await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
      await p.getByLabel('Project name').fill(`Loop ${stamp.toString(36)}`);
      await p.getByRole('button', { name: 'Create project' }).click();
      await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 60000 });
      const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
      const project = `/studio/media/projects/${id}`;
      await skipTour(p);
      await p.getByTestId('tpl-card-cinematic-reveal').waitFor({ timeout: 30000 });
      expect(await p.getByTestId('mi-loop').count() === 0, 'the Loop group shows before a loop template is picked');

      // 1. 갤러리에서 Infinite Loop → 6초 · Loop 묶음 · 장면 이름
      const loopCard = card(p, 'infinite-loop');
      expect(await loopCard.count() === 1, 'the Infinite Loop card is not in the gallery (is MEDIA_TEMPLATES_V3 on?)');
      expect((await loopCard.innerText()).includes('Infinite Loop'), `the card text: ${await loopCard.innerText()}`);
      await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 }).catch(() => undefined); // 모델을 다 불러온 뒤에 고른다
      await loopCard.scrollIntoViewIfNeeded(); await loopCard.click();
      await p.locator('[data-testid=quick-preview][data-template="infinite-loop"]').waitFor({ timeout: 30000 });
      await p.locator('.ult-toast').filter({ hasText: 'Template changed to Infinite Loop' }).waitFor();
      expect(await loopCard.getAttribute('aria-checked') === 'true', 'the Infinite Loop card is not marked after picking it');
      await saved(p);
      const s1 = await savedSnap(p, id, sixSeconds, 'Infinite Loop saved as 6 s');
      expect(s1.scenes.length === 1 && s1.scenes[0].name === 'Orbit', `the first variant is not Orbit: ${s1.scenes.map((x) => x.name).join(' / ')}`);
      expect((await stripLines(p)).join('|') === '1 Orbit 6.0 s', `the scene strip: ${(await stripLines(p)).join('|')}`);
      await openLoop(p);
      expect((await p.locator('[data-testid="mi-loop"] .lf-mi-group__t').innerText()) === 'Loop', 'the Loop group title');
      expect((await p.locator('[data-testid="mi-loop"] .lf-mi-group__sum').innerText()) === 'Orbit · 6 s', `the Loop summary: ${await p.locator('[data-testid="mi-loop"] .lf-mi-group__sum').innerText()}`);
      expect((await p.locator('.lf-mi-group').first().getAttribute('data-testid')) === 'mi-loop', 'the Loop group is not the first group of Make it yours');
      expect((await p.getByTestId('loop-variant').getByRole('radio').allInnerTexts()).join('|') === 'Orbit|Expand and collapse|Build and break', 'the variant chips');
      expect(await variantRadio(p, 'Orbit').getAttribute('aria-checked') === 'true', 'Orbit is not the first variant');
      expect(await p.getByTestId('loop-variant-why').innerText() === 'The camera circles once and meets itself.', 'the Orbit line');
      soft(await p.getByTestId('loop-check').getAttribute('data-state') === 'ok' && await p.getByTestId('loop-check-badge').innerText() === 'Seamless', `Orbit is not Seamless on the sample model: ${await seamText(p)}`);
      expect(await p.getByTestId('loop-check-text').innerText() === (await p.getByTestId('loop-check').getAttribute('data-state') === 'ok' ? 'The last frame leads smoothly into the first.' : 'The last frame jumps to the first, so the loop shows a hitch. Try Orbit, or make the move shorter.'), 'the Loop check line does not match its state');
      // 세 칩이 오른쪽 칸 안에 다 들어온다 (잘리지 않는다)
      { const box = await p.getByTestId('loop-body').boundingBox(); const chips = await p.getByTestId('loop-variant').getByRole('radio').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { n: e.innerText, r: Math.round(r.right) }; }));
        soft(chips.every((c) => c.r <= box.x + box.width + 1), `the Variant chips overflow the Loop group (group right edge ${Math.round(box.x + box.width)}px; chips ${JSON.stringify(chips)})`); }
      expect(/× a normal frame step \(limit [\d.]+×, TBD\)/.test(await p.getByTestId('loop-check-ratio').innerText()), `the ratio line: ${await p.getByTestId('loop-check-ratio').innerText()}`);
      await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 }).catch(() => undefined);
      const orbit = await frames(p);
      expect(orbit.max === s1.durationFrames - 1, `the scrubber ends at ${orbit.max} (the project has ${s1.durationFrames} frames)`);
      await shot(p, 'orbit');

      // 2. 라이트 · 다크 axe: Loop 묶음이 펼쳐진 편집기 (오른쪽 칸 · 갤러리 포함 전체)
      await axe(p, 'dark editor · Loop group', '[data-testid=loop-body]');
      await axe(p, 'dark editor · whole page (Orbit)');

      // 3. Variant: Expand and collapse → Build and break → Orbit. 미리보기 그림 · 길이 6초 · 장면 이름 · Loop check · 저장
      const seen = { orbit };
      let before = orbit; let beforeName = 'Orbit';
      for (const [slug, name] of VARIANTS.slice(1)) {
        await variantRadio(p, name).click();
        await p.locator('.ult-toast').filter({ hasText: `Loop variant: ${name}` }).waitFor();
        expect(await variantRadio(p, name).getAttribute('aria-checked') === 'true', `${name} is not marked`);
        await saved(p);
        const s = await savedSnap(p, id, (x) => sixSeconds(x) && x.scenes[0].name === (slug === 'build-break' ? 'Break' : name), `${name} saved`);
        expect(sixSeconds(s), `${name}: the project is not 6 s (${s.durationFrames} frames at ${s.fps} fps)`);
        const lines = await stripLines(p);
        expect(lines.join('|') === (slug === 'build-break' ? '1 Break 3.0 s|2 Build 3.0 s' : `1 ${name} 6.0 s`), `${name}: the scene strip is ${lines.join('|')}`);
        expect(await p.locator('[data-testid="mi-loop"] .lf-mi-group__sum').innerText() === `${name} · 6 s`, `${name}: the summary is ${await p.locator('[data-testid="mi-loop"] .lf-mi-group__sum').innerText()}`);
        soft(await p.getByTestId('loop-check').getAttribute('data-state') === 'ok' && await p.getByTestId('loop-check-badge').innerText() === 'Seamless', `${name}: the Loop check is not Seamless: ${await seamText(p)}`);
        const look = await frames(p);
        expect(look.max === orbit.max, `${name}: the length changed (${look.max} vs ${orbit.max})`);
        expect(diffLook(look, before), `${name}: the preview looks the same as ${beforeName}`);
        for (const [other, was] of Object.entries(seen)) expect(diffLook(look, was), `${name}: the preview looks the same as ${other}`);
        seen[slug] = look; before = look; beforeName = name;
        await shot(p, slug);
        await axe(p, `dark editor · Loop group (${name})`, '[data-testid=loop-body]');
      }
      // 되돌리기: 토스트의 Undo가 Build and break → Expand and collapse, 위쪽 Undo가 → Orbit
      await p.locator('.ult-toast').filter({ hasText: 'Loop variant: Build and break' }).getByRole('button', { name: 'Undo' }).click();
      await variantRadio(p, 'Expand and collapse').and(p.locator('[aria-checked=true]')).waitFor();
      await saved(p);
      expect(sameLook(await frames(p), seen['expand-collapse']), 'Undo did not bring Expand and collapse back');
      await undoTop(p).click();
      await variantRadio(p, 'Orbit').and(p.locator('[aria-checked=true]')).waitFor();
      await saved(p);
      expect(sameLook(await frames(p), orbit), 'Undo did not bring Orbit back'); console.log(`Loop check after Undo to Orbit: ${await seamText(p)}`);
      expect((await stripLines(p)).join('|') === '1 Orbit 6.0 s', `after Undo the scene strip is ${(await stripLines(p)).join('|')}`);
      const sBack = await savedSnap(p, id, (x) => sixSeconds(x) && x.scenes.length === 1 && x.scenes[0].name === 'Orbit', 'Undo saved');
      expect(sixSeconds(sBack), 'Undo did not keep the 6 s');
      // 다시 Expand and collapse로 두고 (이후 내보내기 · 점검이 Orbit이 아닌 Variant에서도 되는지) 새로고침해도 그대로
      await variantRadio(p, 'Expand and collapse').click(); await saved(p);
      await p.goto(`${base}${project}/edit`); await skipTour(p);
      await openLoop(p);
      expect(await variantRadio(p, 'Expand and collapse').getAttribute('aria-checked') === 'true', 'after a reload the variant is not kept');
      expect(sameLook(await frames(p), seen['expand-collapse']) || diffLook(await frames(p), orbit), 'after a reload the preview is not the Expand and collapse look');
      await p.getByTestId('mi-loop-toggle').click(); // 접으면 머리글에 값 한 줄
      expect(await p.locator('[data-testid="mi-loop"] .lf-mi-group__sum').innerText() === 'Expand and collapse · 6 s', 'the closed Loop header does not show the variant');
      await openLoop(p);

      // 4. 비교: Cinematic Showcase에서는 엔딩이 켜져 있다 (다른 템플릿의 기본) — 같은 프로젝트에서 템플릿을 바꿔 본다 (Loop 묶음은 사라진다)
      await card(p, 'cinematic-reveal').scrollIntoViewIfNeeded(); await card(p, 'cinematic-reveal').click();
      await p.locator('[data-testid=quick-preview][data-template="cinematic-reveal"]').waitFor({ timeout: 30000 });
      await saved(p);
      expect(await p.getByTestId('mi-loop').count() === 0, 'the Loop group stays after leaving Infinite Loop');
      await openExport(p, base, project); await skipTour(p);
      expect(await outro(p).isChecked() && await outro(p).isEnabled(), 'the ending is not on by default for Cinematic Showcase');
      expect(await panel(p).getByTestId('export-outro-loop-warn').count() === 0 && !(await checks(p)).some((x) => /loop/i.test(x.text)), 'a non-loop template shows loop notes in the export panel');
      expect(!(await panel(p).getByTestId('export-outro-note').innerText()).includes('Loops start'), 'the loop note shows for Cinematic');

      // 5. Infinite Loop로 돌아와 내보내기 패널: 엔딩 꺼짐 · 안내 · 체크리스트
      await p.goto(`${base}${project}/edit`); await skipTour(p);
      await card(p, 'infinite-loop').scrollIntoViewIfNeeded(); await card(p, 'infinite-loop').click();
      await p.locator('[data-testid=quick-preview][data-template="infinite-loop"]').waitFor({ timeout: 30000 });
      await saved(p);
      await savedSnap(p, id, sixSeconds, 'Infinite Loop again saved');
      await openLoop(p);
      await variantRadio(p, 'Orbit').click(); await saved(p); // 방금 Orbit에서 이음새가 안 맞았던 Variant로 내보내기 패널과 같은 답인지 본다
      const editorSeam = await seamText(p); console.log(`editor Loop check after picking Infinite Loop again: ${editorSeam} · ${await variantRadio(p, 'Orbit').getAttribute('aria-checked')}`); // 편집기의 Loop check (모델 정보로 잰다) — 내보내기 패널의 이음새 항목(모델 상자로 잰다)과 같은 답이어야 한다
      await openExport(p, base, project); await skipTour(p);
      expect(await panel(p).getByTestId('export-ending').count() === 1, 'the Ending group is missing');
      expect(await outro(p).isEnabled() && !(await outro(p).isChecked()), 'the ending is not off by default for Infinite Loop');
      expect(await panel(p).getByTestId('export-outro-note').innerText() === 'Loops start with the ending off. With an ending, the end no longer leads into the start.', `the off note: ${await panel(p).getByTestId('export-outro-note').innerText()}`);
      expect(await panel(p).getByTestId('export-outro-loop-warn').count() === 0, 'the loop warning shows while the ending is off');
      const okOrbit = await checkItem(p, 'The loop closes smoothly');
      const hitchOrbit = (await checks(p)).find((x) => x.text.includes('The loop shows a hitch'));
      soft(editorSeam.startsWith('ok') === !!okOrbit, `the editor's Loop check and the export checklist disagree for Orbit: the editor says "${editorSeam}", the export panel has ${okOrbit ? '"The loop closes smoothly"' : hitchOrbit ? `"${hitchOrbit.text}"` : 'no loop item'}`);
      expect(okOrbit || hitchOrbit, `no loop item in the checklist: ${JSON.stringify(await checks(p))}`);
      // 이음새가 맞는 Variant(Expand and collapse)로 바꿔서 엔딩 · 체크리스트를 본다
      await p.goto(`${base}${project}/edit`); await skipTour(p); await openLoop(p);
      await variantRadio(p, 'Expand and collapse').click(); await saved(p);
      expect((await seamText(p)).startsWith('ok'), `Expand and collapse is not Seamless: ${await seamText(p)}`);
      await openExport(p, base, project); await skipTour(p);
      expect(await outro(p).isEnabled() && !(await outro(p).isChecked()), 'the ending is on after changing the variant');
      const okItem = await checkItem(p, 'The loop closes smoothly');
      expect(okItem && okItem.state === 'ok', `no "The loop closes smoothly" item in the checklist: ${JSON.stringify(await checks(p))}`);
      expect(!(await checks(p)).some((x) => x.text.includes('hitch')), 'a hitch item shows while the ending is off');
      await axe(p, 'dark export panel · loop, ending off', '[data-testid=export-panel]');
      await shot(p, 'export-off');

      // 6. 엔딩을 켠다 → 경고 · 체크리스트가 경고로 · 안내 문구는 바뀐다
      await flip(p, true);
      await panel(p).getByTestId('export-outro-loop-warn').waitFor();
      expect(await panel(p).getByTestId('export-outro-loop-warn').innerText() === 'The ending breaks the loop. It will look like a jump when the video repeats.', `the warning: ${await panel(p).getByTestId('export-outro-loop-warn').innerText()}`);
      expect(!(await panel(p).getByTestId('export-outro-note').innerText()).includes('Loops start'), 'the "Loops start with the ending off" note stays with the ending on');
      const warnItem = await checkItem(p, 'The loop shows a hitch at the seam');
      expect(warnItem && warnItem.state === 'warn', `no hitch warning in the checklist: ${JSON.stringify(await checks(p))}`);
      expect(warnItem.text.includes('Turn the ending off to keep the loop.'), `the hitch detail: ${warnItem.text}`);
      expect(!(await checks(p)).some((x) => x.text.includes('The loop closes smoothly')), 'both loop items show at once');
      expect(await panel(p).getByTestId('export-start').isEnabled(), 'the loop warning blocks exporting');
      await axe(p, 'dark export panel · loop, ending on (warning)', '[data-testid=export-panel]');
      await shot(p, 'export-on');

      // 7. 다시 끈다 → 돌아온다
      await flip(p, false);
      await panel(p).getByTestId('export-outro-loop-warn').waitFor({ state: 'detached' });
      expect((await checkItem(p, 'The loop closes smoothly'))?.state === 'ok' && !(await checks(p)).some((x) => x.text.includes('hitch')), 'turning the ending off did not bring the OK item back');
      expect((await panel(p).getByTestId('export-outro-note').innerText()).startsWith('Loops start with the ending off'), 'the off note did not come back');

      // 8. 내보내기 시작 (엔딩 끔 · 1:1 · 720p · 24 fps): 작업이 시작된다 (끝까지는 기다리지 않는다 — 173이 끝까지 본다)
      await panel(p).getByRole('radio', { name: '1:1' }).click(); await panel(p).getByRole('radio', { name: '720p' }).click(); await panel(p).getByRole('radio', { name: '24 fps' }).click();
      await exportSettled(p);
      const job = await startExport(p); expect(!!job, 'no export job started');
      await panel(p).getByTestId('export-status').waitFor({ timeout: 30000 });
      const status = await panel(p).getByTestId('export-status').innerText();
      expect(/Ready|Preparing|Rendering|Working|Making|Queued|Starting|Encoding|Exporting|\d+\s?%/i.test(status), `the export status after Start: ${status}`);
      const jobRow = sqlRun(`select settings->'v2'->'outro' from media_jobs where id = '${job}'`) || sqlRun(`select settings->'v2'->'outro' from media_jobs where media_project_id = '${id}' order by created_at desc limit 1`);
      expect(/"lefa": ?false/.test(jobRow), `the job was saved with the ending on: ${jobRow}`);
      console.log(`export status right after Start: ${status} · job ${job} · outro ${jobRow}`);
      await shot(p, 'export-started');

      // 9. ko 문구 (내보내기 패널 · 편집기)
      {
        const c = await open('dark', { width: 1440, height: 1000 }, { lang: 'ko' }); const q = ready(await c.newPage());
        try {
          await openExport(q, base, project);
          const ending = await q.getByTestId('export-ending').innerText();
          expect(ending.includes('루프 영상은 엔딩이 꺼져 있어요.'), `ko: the ending note is missing: ${ending}`);
          const ks = await q.getByTestId('export-checks').innerText();
          expect(ks.includes('루프 이음새가 자연스러워요'), `ko: the loop checklist item is missing: ${ks}`);
          await q.getByTestId('export-outro').locator('xpath=ancestor::label').click();
          await q.getByTestId('export-outro-loop-warn').waitFor();
          expect((await q.getByTestId('export-outro-loop-warn').innerText()).includes('엔딩이 붙으면 끝에서 처음으로 이어지지 않아요.'), 'ko: the loop warning');
          expect((await q.getByTestId('export-checks').innerText()).includes('루프 이음새가 끊겨 보여요'), 'ko: the hitch item');
          await q.goto(`${base}${project}/edit`); await skipTour(q);
          await q.getByTestId('mi-loop').waitFor();
          const koText = await q.getByTestId('mi-loop').innerText();
          expect(koText.includes('루프') && koText.includes('방식'), `ko: the Loop group: ${koText}`);
          await openLoop(q);
          const body = await q.getByTestId('loop-body').innerText();
          for (const w of ['방식', '펼쳤다 모으기', '쌓았다 부수기', '루프 점검', '매끄러워요']) expect(body.includes(w), `ko: "${w}" is missing from the Loop group: ${body}`);
          expect(!/[A-Za-z]{4,}/.test(body.replace(/TBD|Orbit/g, '')), `ko: untranslated text in the Loop group: ${body}`);
        } finally { await c.close(); }
      }

      // 10. 라이트 테마: 편집기의 Loop 묶음 · 내보내기 패널 axe
      {
        const c = await open('light', { width: 1440, height: 1000 }); const l = ready(await c.newPage());
        try {
          await l.goto(`${base}${project}/edit`); await skipTour(l);
          await openLoop(l);
          await axe(l, 'light editor · Loop group', '[data-testid=loop-body]');
          await axe(l, 'light editor · whole page (Loop)');
          await shot(l, 'light-editor');
          await openExport(l, base, project); await skipTour(l);
          await axe(l, 'light export panel · loop, ending off', '[data-testid=export-panel]');
          await flip(l, true); await l.getByTestId('export-outro-loop-warn').waitFor();
          await axe(l, 'light export panel · loop, ending on (warning)', '[data-testid=export-panel]');
        } finally { await c.close(); }
      }

      // 11. 휴대폰 390px: 내보내기 패널(가로 스크롤 없음 · 엔딩 체크박스 44px) · 편집기의 Loop 묶음
      const phone = await open('light', { width: 390, height: 844 }, { isMobile: true, hasTouch: true, userAgent: IPHONE_UA });
      const m = ready(await phone.newPage());
      try {
        await openExport(m, base, project); await skipTour(m); await settle(m);
        await m.getByTestId('export-ending').scrollIntoViewIfNeeded();
        await noSideways(m, 'export panel at 390px');
        await small(m, 'export panel ending group at 390px', /outro|ending/i);
        await axe(m, 'light phone export panel · loop', '[data-testid=export-panel]');
        await shot(m, 'phone-export');
        await m.goto(`${base}${project}/edit`); await skipTour(m);
        await m.getByTestId('quick-preview').waitFor({ timeout: 30000 });
        await noSideways(m, 'editor at 390px');
        // 폰에는 묶음 줄이 아니라 아래 탭의 시트다: Template 시트에 Loop 줄이 있어야 Variant를 바꿀 수 있다
        await m.getByRole('button', { name: 'Template', exact: true }).click(); await settle(m);
        // Template 시트 안에 Loop 묶음(Variant 칩 + Loop check)이 있다
        await m.getByTestId('loop-variant').waitFor({ timeout: 10000 });
        expect(await m.getByTestId('loop-check').count() === 1, 'the Template sheet shows the Loop check');
        const chips = await m.getByTestId('loop-variant').getByRole('radio').count();
        expect(chips === 3, `three Variant chips on the phone (got ${chips})`);
        const chipBox = await m.getByTestId('loop-variant').evaluate((el) => { const r = el.getBoundingClientRect(); return [...el.querySelectorAll('[role=radio]')].map((c) => { const b = c.getBoundingClientRect(); return { l: b.left, r: b.right, h: b.height, inside: b.left >= r.left - 1 && b.right <= r.right + 1 }; }); });
        expect(chipBox.every((x) => x.inside), 'Variant chips stay inside their box on the phone');
        expect(chipBox.every((x) => x.h >= 44), `Variant chips are at least 44px tall on the phone (${chipBox.map((x) => Math.round(x.h)).join(', ')})`);
        await noSideways(m, 'Loop on the phone');
        await small(m, 'Loop variant chips on the phone', /loop|segmented|radio/i);
        await axe(m, 'light phone editor · Loop sheet');
        // 칩을 눌러 Variant를 바꾼다 (폰에서도 같은 편집)
        await m.getByTestId('loop-variant').getByRole('radio', { name: 'Expand and collapse' }).click(); await settle(m);
        expect(await m.getByTestId('loop-check').getAttribute('data-state') === 'ok', 'Loop check stays Seamless after switching Variant on the phone');
        await shot(m, 'phone-editor');
      } finally { await phone.close(); }

      expect(!errors.length, `page errors: ${errors.slice(0, 3).join(' | ')}`);
      expect(!a11y.length, `a11y: ${a11y.join(' ; ')}`);
      expect(!findings.length, `${findings.length} problem(s) in the source: ${findings.join(' ;; ')}`);
    } catch (e) { await shot(p, 'fail'); throw e; }
  },
};
