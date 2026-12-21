// Media Lab 영상 길이 Auto · 목표 · Manual: 새 프로젝트 마법사에는 길이 칩이 없고 한 줄 안내만 있다 → 만들기 됨 (snapshot.length = auto) →
// 편집기 Format의 Length 칩(Auto · 15 · 30 · 60 · 90 · 직접 입력)이 길이를 바꾸고 length 필드에 저장 → 새로 고쳐도 유지 →
// Fine-tune에서 장면 길이를 직접 바꾸면 Manual → Auto 칩으로 복귀 → 내보내기는 90초를 막지 않고 큰 값(177초)에서 "오래 걸려요"를 알린다 (제작 단계에는 렌더 비용 말이 없다) →
// 390px 가로 스크롤 없음 · 터치 44px · axe 라이트 · 다크. 자기 계정을 만들고 프로젝트는 끝에 지운다
import { AxeBuilder } from '@axe-core/playwright';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { openExport } from '../export-panel.mjs';
import { findSmallTargets, toSource, sourceContinue } from '../lib.mjs';

export default {
  name: 'Media Lab video length: no length chips in the wizard, Length chips (Auto · 15 · 30 · 60 · 90 · custom) change and save the length, Manual after a hand edit, export warns on long videos and never blocks 90 s',
  tags: ['media', 'studio', 'a11y', 'mobile', 'length'],
  async run({ b, base, expect, ready }) {
    if (process.env.E2E_MEDIA_V2 === '0' || process.env.E2E_TPL_V3 === '0') return;
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now(); const handle = `e2e_length_${stamp.toString(36)}`;
    const cookie = randomBytes(24).toString('base64url');
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-length-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Length Maker', '${handle}' from u returning user_id),
      en as (insert into entitlements (user_id, kind, "limit", period, source, starts_at, ends_at, note)
        select user_id, k, 500, 'once', 'grant', now() - interval '1 minute', null, 'e2e: the length scenario opens the export panel' from pr, (values ('media_video_monthly'), ('media_image_monthly')) v(k) returning user_id),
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
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const skipTour = async (page) => { for (let i = 0; i < 3; i++) { const t = page.getByRole('button', { name: 'Skip tour' }); if (await t.count()) { await t.first().click().catch(() => undefined); await page.waitForTimeout(300); } } };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const row = (id) => JSON.parse(sqlRun(`select json_build_object('d', duration_s, 'len', snapshot->'length', 'frames', (snapshot->>'durationFrames')::int, 'fps', (snapshot->>'fps')::int, 'has', snapshot is not null)::text from media_projects where id = '${id}'`));
    const until = async (page, id, pred, label) => { let r; for (let i = 0; i < 60; i++) { r = row(id); if (r.has && pred(r)) return r; await page.waitForTimeout(500); } throw new Error(`${label}: ${JSON.stringify(r)}`); };
    const time = (page) => page.locator('.lf-mq-transport__time').first().innerText();
    const lengthGroup = (page) => page.getByRole('group', { name: 'Length' });
    const pressed = async (page, name) => (await lengthGroup(page).getByRole('button', { name, exact: true }).getAttribute('aria-pressed')) === 'true';
    const openFormat = async (page) => { const t = page.getByTestId('mi-format-toggle'); if ((await t.getAttribute('aria-expanded')) !== 'true') await t.click(); await lengthGroup(page).waitFor(); };
    let id = null;
    try {
      // 1. 마법사: 길이 칩이 없고 한 줄 안내 → 만들기가 된다
      await p.goto(`${base}/studio/media/new?template=satisfying-build-v2`);
      await toSource(h1(p)); await p.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 30000 }); await skipTour(p);
      const sampleCard = p.locator('label.lf-mwiz__card', { hasText: 'Try a sample' });
      if (!await sampleCard.count()) throw new Error('214: this database has no sample model — seed it with LITOR_PACK_BIN');
      await sampleCard.click();
      await p.locator('.lf-mwiz__row').first().click();
      await sourceContinue(p);
      await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
      await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
      expect(await p.getByRole('radiogroup', { name: 'Length' }).count() === 0, 'the wizard still has length chips');
      expect(await p.getByRole('radio', { name: /^\d+ s$/ }).count() === 0, 'the wizard still has a length radio');
      const note = await p.getByTestId('wizard-length-note').innerText();
      expect(/length is set to fit the template/i.test(note), `the wizard note is "${note}"`);
      await p.getByLabel('Project name').fill(`Length ${stamp.toString(36)}`);
      await p.getByRole('button', { name: 'Create project' }).click();
      await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 60000 });
      id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
      await skipTour(p);
      expect(sqlRun(`select duration_s from media_projects where id = '${id}'`) === '20', 'the new project did not start at the default length');
      await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 }).catch(() => undefined);

      // 2. Format: Auto가 눌려 있고, 칩 · 직접 입력이 있다 (제작 단계에는 렌더 비용 얘기가 없다)
      await openFormat(p);
      const chipNames = (await lengthGroup(p).getByRole('button').allInnerTexts()).map((x) => x.trim());
      expect(chipNames.join(',') === 'Auto,15 s,30 s,60 s,90 s', `the length chips are ${chipNames}`);
      expect(await pressed(p, 'Auto'), 'Auto is not the chosen length');
      expect(await p.getByTestId('mi-length-custom').count() === 1, 'the custom field is missing');
      const body = await p.getByTestId('mi-format').innerText();
      expect(!/render|export|slow|laptop/i.test(body), `the Format group talks about rendering cost: ${body.slice(0, 120)}`);
      await axe(p, 'dark length chips');

      // 3. 칩이 길이를 바꾸고 length 필드에 저장된다: 90 → 30 → 직접 입력 45
      await lengthGroup(p).getByRole('button', { name: '90 s', exact: true }).click();
      await p.waitForFunction(() => /1:30/.test(document.querySelector('.lf-mq-transport__time')?.textContent ?? ''), null, { timeout: 15000 });
      let r = await until(p, id, (x) => x.d === 90 && x.len?.mode === 'target' && x.len.seconds === 90, '90 s saved');
      expect(r.frames === 90 * r.fps, `the saved length is ${r.frames} frames`);
      await p.reload({ waitUntil: 'networkidle' }); await skipTour(p); await openFormat(p);
      expect(await pressed(p, '90 s') && /1:30/.test(await time(p)), 'the 90 s choice did not survive a reload');
      await lengthGroup(p).getByRole('button', { name: '30 s', exact: true }).click();
      await p.waitForFunction(() => /0:30/.test(document.querySelector('.lf-mq-transport__time')?.textContent ?? ''), null, { timeout: 15000 });
      r = await until(p, id, (x) => x.d === 30 && x.len?.seconds === 30, '30 s saved');
      await p.getByTestId('mi-length-custom').fill('45');
      await p.getByTestId('mi-length-custom-set').click();
      await p.waitForFunction(() => /0:45/.test(document.querySelector('.lf-mq-transport__time')?.textContent ?? ''), null, { timeout: 15000 });
      r = await until(p, id, (x) => x.d === 45 && x.len?.mode === 'target' && x.len.seconds === 45, 'custom 45 s saved');
      await p.getByTestId('mi-length-custom').fill('999');
      expect(await p.getByTestId('mi-length-custom-set').isDisabled(), 'a custom length over the limit can be set');

      // 4. Full Build: 자기 Auto 산식을 가진 조립 템플릿만 보인다 (지금은 없다 — 켜도 달라지는 것이 없는 토글을 보이지 않는다)
      expect(await p.getByTestId('mi-length-fullbuild').count() === 0, 'Full Build shows for a template that does not read it');
      expect(await pressed(p, '15 s') === false && /0:45/.test(await time(p)), 'the chosen length changed');

      // 4b. Cinematic Assembly는 자기 Auto 산식이 있다: 템플릿을 바꿔도 고른 길이(45 s)는 이어지고, Full Build 토글이 보이며, 켜면 모든 부품이 따로 나와 Auto의 길이가 늘어난다
      await p.getByTestId('tpl-card-cinematic-assembly').click();
      r = await until(p, id, (x) => x.d === 45 && x.len?.mode === 'target' && x.len.seconds === 45, 'the 45 s target carried into Cinematic Assembly');
      await openFormat(p);
      await p.getByTestId('mi-length-fullbuild').waitFor({ timeout: 10000 });
      await lengthGroup(p).getByRole('button', { name: 'Auto', exact: true }).click();
      const autoRow = await until(p, id, (x) => x.len?.mode === 'auto' && !x.len.fullBuild && x.d !== 45, 'Auto saved for Cinematic Assembly');
      // 개별로 나오는 부품 수 (조립 트랙 중 한 번에 하나씩 움직이는 것: maxMovingParts 3 = 하이라이트 + 날아오기). 길이는 모델이 작으면 그대로일 수 있다 (부품 수 × 0.14초가 Auto 길이보다 짧을 때) — 늘어나는 것은 개별 부품 수다
      const individual = () => Number(sqlRun(`select coalesce(sum(jsonb_array_length(t->'targetIds')), 0) from media_projects m, jsonb_array_elements(m.snapshot->'scenes') sc, jsonb_array_elements(sc->'animationTracks') t where m.id = '${id}' and t->>'kind' = 'assemble' and (t->>'maxMovingParts')::int = 3`));
      const autoIndividual = individual();
      await p.getByTestId('mi-length-fullbuild').click({ force: true });
      const full = await until(p, id, (x) => x.len?.mode === 'auto' && x.len.fullBuild === true, 'Full Build saved');
      const fullIndividual = individual();
      expect(full.d >= autoRow.d && fullIndividual > autoIndividual, `Full Build did not show more parts one by one (${autoIndividual} -> ${fullIndividual} parts, ${autoRow.d} s -> ${full.d} s)`);
      await p.getByTestId('mi-length-fullbuild').click({ force: true });
      const off = await until(p, id, (x) => x.len?.mode === 'auto' && !x.len.fullBuild, 'Full Build off saved');
      expect(off.d === autoRow.d && individual() === autoIndividual, `turning Full Build off did not bring back the Auto result (${autoRow.d} s / ${autoIndividual} vs ${off.d} s / ${individual()})`);
      await p.getByTestId('mi-length-custom').fill('45'); await p.getByTestId('mi-length-custom-set').click();
      await until(p, id, (x) => x.d === 45 && x.len?.mode === 'target', 'the 45 s target again');

      // 5. Manual: Fine-tune에서 장면 길이를 직접 바꾸면 Manual — Auto 칩으로 돌아온다
      await p.goto(`${base}/studio/media/projects/${id}/edit?mode=fine`); await h1(p).waitFor({ timeout: 20000 }); await skipTour(p);
      const rail = p.getByRole('navigation', { name: 'Tools' });
      if (!(await p.getByTestId('side-scene').count())) await rail.getByRole('button', { name: 'Scenes' }).click();
      await p.getByTestId('side-scene').first().waitFor({ timeout: 20000 });
      await p.getByTestId('side-scene').first().click();
      await p.locator('.lf-mle-inspector').getByTestId('panel-scene').getByLabel('Length').selectOption('3');
      r = await until(p, id, (x) => x.len?.mode === 'manual', 'Manual saved');
            await p.goto(`${base}/studio/media/projects/${id}/edit`); await skipTour(p); await openFormat(p);
      expect((await lengthGroup(p).getByRole('button', { name: /^Manual/ }).count()) === 1, 'the Manual chip is not shown');
      await lengthGroup(p).getByRole('button', { name: 'Auto', exact: true }).click();
      r = await until(p, id, (x) => x.len?.mode === 'auto', 'Auto saved again');
      expect(r.len.seconds === undefined, 'an auto length kept seconds');
      expect(r.d !== 45, 'Auto kept the hand-edited length');

      // 6. 내보내기: 90초는 막지 않고, 177초(직접 입력 최대)는 "오래 걸려요"를 알린다 — 막지 않는다
      await p.goto(`${base}/studio/media/projects/${id}/edit`); await skipTour(p); await openFormat(p);
      await lengthGroup(p).getByRole('button', { name: '90 s', exact: true }).click();
      await until(p, id, (x) => x.d === 90, '90 s again');
      await openExport(p, base, `/studio/media/projects/${id}`);
      let checks = p.getByTestId('export-panel').getByTestId('export-checks');
      expect(!/too long/i.test(await checks.innerText()), `the export panel blocks a 90 s video: ${(await checks.innerText()).slice(0, 200)}`);
      expect(await p.getByTestId('export-panel').getByTestId('export-start').isEnabled(), 'Start export is disabled for 90 s');
      await p.goto(`${base}/studio/media/projects/${id}/edit`); await skipTour(p); await openFormat(p);
      await p.getByTestId('mi-length-custom').fill('177');
      await p.getByTestId('mi-length-custom-set').click();
      await until(p, id, (x) => x.d === 177, '177 s saved');
      await openExport(p, base, `/studio/media/projects/${id}`);
      checks = p.getByTestId('export-panel').getByTestId('export-checks');
      const text = await checks.innerText();
      expect(/will take a while to make/i.test(text) && /seconds on a recent laptop/i.test(text), `the export panel does not warn about a long render: ${text.slice(0, 300)}`);
      expect(await p.getByTestId('export-panel').getByTestId('export-start').isEnabled(), 'Start export is disabled for 177 s');
      await axe(p, 'dark export warning');

      // 7. 폰 390px: 가로 스크롤 없음 · 터치 44px · axe
      const storageState = await p.context().storageState();
      const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const m = ready(await phone.newPage());
      await m.goto(`${base}/studio/media/projects/${id}/edit`); await skipTour(m);
      const tabs = m.getByRole('navigation', { name: 'Editor sections' });
      await tabs.getByRole('button', { name: 'More' }).click();
      await m.getByTestId('mi-more').getByRole('button', { name: /Format/ }).click();
      await lengthGroup(m).waitFor();
      await settle(m);
      const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over <= 1, `the Format sheet made the phone page ${over}px wider`);
      const small = (await m.evaluate(findSmallTargets)).filter((x) => !x.inline);
      expect(small.length === 0, `the Format sheet has targets under 44px: ${JSON.stringify(small.slice(0, 3))}`);
      await axe(m, 'phone length sheet');
      await phone.close();

      // 8. axe 라이트: 새 프로젝트 마법사(길이 안내 줄)
      const light = await open('light', { width: 1280, height: 900 });
      const lp = ready(await light.newPage());
      await lp.goto(`${base}/studio/media/new`);
      await toSource(h1(lp)); await skipTour(lp);
      await axe(lp, 'light wizard');
      await light.close();
      expect(!errors.length, `page errors: ${errors.slice(0, 3).join(' | ')}`);
      expect(!a11y.length, `a11y: ${a11y.join(' ; ')}`);
    } finally {
      if (id) sqlRun(`delete from media_projects where id = '${id}'`);
      await dark.close().catch(() => undefined);
    }
  },
};
