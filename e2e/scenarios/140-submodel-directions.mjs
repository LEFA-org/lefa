// Media Lab 서브모델별 조립 방향 (슬라이스 W2-C · 디자인 D9 ED21~ED25 · EDM09 · EDM10 · 템플릿 통합 TPL02, MEDIA_LAB_V2): 시드 샘플 Gingerbread House(실제 조립 단계 있음, 53개 서브모델)로 Cinematic Showcase →
// Make it yours 맨 위 Build 묶음: "Auto · Outward" + 단계를 따른다는 안내 한 줄 + 접힌 "Customize per submodel · 53" → 펼침(검색 · 6줄 뒤 스크롤 · 긴 이름 …) →
// 서브모델 하나를 Left로: 칩 · 점 · "1 set by you" · 미리보기가 그 서브모델이 날아오는 프레임으로 가고 부품이 왼쪽(−x)에서 온다(다른 서브모델은 그대로) · 저장 →
// 방향 고르기를 바꿔도 덮어쓴 것이 남는다("Submodels you set keep their own direction.") → Reset all → 새로 고쳐도 · Fine-tune Model 탭에서도 같은 목록 같은 상태 →
// 읽는 중(skeleton) · 서브모델 하나(Sample Car → 안내 한 줄) · Voltron 115개(검색 · 스크롤 · Left) · 단계 없는 사본("Build the model first" 기본 끔 — 안내, 켜면 목록). axe(다크 · 라이트) · 휴대폰 390px(가로 넘침 없음 · 시트 · 44px). 끝나면 프로젝트를 지운다
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { toSource, sourceContinue, miGroup, phoneTab, TPL_V3 } from '../lib.mjs';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab submodel build directions: Auto by default, a closed list of every submodel, set one side (dot, chip, preview, saved), keep overrides, reset, same list in Fine-tune, one-piece and real-step files, phone sheet',
  tags: ['tplmerge', 'media', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, ready, artifacts, model }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/140-${n}.png` }); };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const preview = (page) => page.getByTestId('quick-preview');
    const saved = (page) => page.locator('.lf-mq-save[data-state="saved"]').waitFor({ timeout: 15000 });
    const modelLoaded = (page) => page.waitForFunction(() => !document.querySelector('.lf-mq-preview__cover'), null, { timeout: 90000 });
    const frameOf = async (page) => Number(await preview(page).getAttribute('data-frame'));
    const track = (id) => JSON.parse(sqlRun(`select coalesce((select a::text from media_projects mp, jsonb_array_elements(mp.snapshot->'scenes') sc, jsonb_array_elements(sc->'animationTracks') a
      where mp.id = '${id}' and a->>'kind' = 'assemble' limit 1), 'null')`));

    // 단계를 뺀 모델 (112와 같은 방법): Gingerbread House(저장소 시드, 53개 서브모델) · Sample Car(서브모델 하나)
    const strip = async (from, to) => { const raw = await readFile(from, 'utf8'); await writeFile(to, raw.split('\n').filter((l) => !/\bSTEP\b/.test(l)).join('\n')); return to; };
    const noStepsFile = await strip(resolve('apps/worker/seed/samples/gingerbread-house-10267.mpd'), `${artifacts}/140-ginger-nosteps-${RUN}.mpd`);

    const wizard = async (page, title, pick) => {
      await page.goto(`${base}/studio/media/new${pick.sample ? '?source=sample' : ''}`);
      await toSource(h1(page));
      if (pick.file) { await page.getByRole('radio', { name: /Upload a model/ }).check({ force: true }); await page.getByTestId('mv2-model-input').setInputFiles(pick.file); }
      else await page.getByRole('radio', { name: pick.sample }).first().check({ force: true });
      await sourceContinue(page);
      await page.getByRole('radio', { name: /^9:16/ }).check({ force: true });
      await page.getByRole('radio', { name: '20 s', exact: true }).check({ force: true });
      await page.getByLabel('Project name').fill(title);
      await page.getByRole('button', { name: 'Create project' }).click();
      await page.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/(edit|check)/, { timeout: 60000 });
      return /projects\/([0-9a-f-]{36})/.exec(page.url())[1];
    };
    /** 편집기를 열어 Cinematic Showcase(기본 템플릿)인지 보고 Build 묶음을 연다 (모델이 읽힐 때까지) */
    /** 변환이 끝나지 않았으면 (편집기는 스스로 다시 읽지 않는다) 끝날 때까지 다시 연다 */
    const openEditor = async (page, id, query = '') => {
      for (let i = 0; ; i++) {
        await page.goto(`${base}/studio/media/projects/${id}/edit${query}`);
        await page.getByTestId('make-it-yours').or(page.locator('[role=tab]').first()).waitFor({ timeout: 60000 });
        if (await page.waitForFunction(() => !document.querySelector('.lf-mq-preview__cover'), null, { timeout: 15000 }).then(() => true, () => false)) return;
        if (i >= 8) throw new Error('the 3D model did not get ready');
      }
    };
    const openDetails = async (page, id) => {
      await openEditor(page, id);
      const card = page.getByTestId('tpl-card-cinematic-reveal');
      if ((await card.getAttribute('aria-checked')) !== 'true') {
        await card.click({ timeout: 90000 }); await page.locator('.ult-toast').filter({ hasText: 'Template changed to Cinematic Showcase' }).waitFor({ timeout: 60000 });
        await page.locator('.ult-toast').getByRole('button', { name: 'Close' }).first().click().catch(() => undefined);
      }
      const t = page.getByTestId(`mi-${miGroup('build')}-toggle`);
      if ((await t.getAttribute('aria-expanded')) !== 'true') await t.click();
      await page.getByTestId('build-section').waitFor();
    };
    const build = (page) => page.getByTestId('build-section');
    const rows = (page) => page.getByTestId('sd-row');
    const rowOf = (page, name) => rows(page).filter({ has: page.locator('.lf-sd__text', { hasText: new RegExp(`^${name}$`) }) });
    const pickDir = async (page, row, dir) => {
      await row.getByTestId('sd-chip').click();
      const dlg = page.getByRole('dialog').last(); await dlg.waitFor();
      await settle(page);
      await dlg.getByTestId(`sd-opt-${dir}`).click();
    };
    /** 저장된 스냅샷을 그 프레임에서 평가해 서브모델의 부품이 움직인 합 (보이는 것만) — 미리보기와 같은 evaluate */
    const offsets = async (page, id, frame, subs) => {
      const rev = sqlRun(`select revision_id from media_project_assets where project_id = '${id}' and kind = 'model' limit 1`);
      const snap = JSON.parse(sqlRun(`select snapshot::text from media_projects where id = '${id}'`));
      const lib = `/@fs${resolve('apps/api/src/lib/media-scene/index.ts')}`;
      const run = () => page.evaluate(async ({ snap, rev, frame, subs, lib }) => {
        const M = await import(lib); const D = await import('/src/lib/media/model.ts');
        const m = await D.loadModelData(rev); const info = M.modelInfoOf(m.bounds, m.instances, m.extras);
        const assetId = snap.assets.find((a) => a.kind === 'model').id;
        const out = { boxes: !!info.parts?.length && info.parts.every((x) => Array.isArray(x.box) && x.box.length === 6) }; // 부품 상자(model.glb) — 조립이 놓인 부품을 뚫지 않는 길로 온다
        for (const [name, s] of Object.entries({ saved: snap, plain: { ...snap, scenes: snap.scenes.map((sc) => ({ ...sc, animationTracks: sc.animationTracks.map(({ directions, ...a }) => a) })) } })) {
          const st = M.evaluate(s, frame, { models: { [assetId]: info } }).model.instances;
          for (const sub of subs) {
            const v = [0, 0, 0]; let n = 0;
            for (const i of info.instances) { if (i.submodel !== sub) continue; const x = st[i.id]; if (!x || !x.visible || Math.hypot(...x.offset) < 1e-6) continue; n++; x.offset.forEach((c, k) => { v[k] += c; }); }
            (out[name] ??= {})[sub] = { n, v };
          }
        }
        return out;
      }, { snap, rev, frame, subs, lib });
      for (let i = 0; ; i++) { try { return await run(); } catch (e) { if (i >= 4) throw e; await page.waitForLoadState('load'); await page.waitForTimeout(1500); } }
    };

    // 1. 시드 샘플 Gingerbread House (실제 조립 단계가 있다) → Cinematic Showcase → Build 묶음: 스위치 켬(실제 순서) + Auto · Outward + 단계 안내 + 접힌 목록 (53) — 단계가 있어도 방향 줄은 쓸 수 있다
    const title = `E2E Ginger build ${RUN}`;
    const gid = await wizard(p, title, { sample: /Gingerbread House/ });
    await openDetails(p, gid);
    const bs = build(p);
    expect((TPL_V3 || (await p.getByTestId(`mi-${miGroup('build')}-toggle`).innerText()).includes('Build')) && await p.getByTestId(`mi-${miGroup('build')}-toggle`).getAttribute('aria-expanded') === 'true', 'no open Build group at the top of Make it yours');
    expect((await bs.getByTestId('build-badge').innerText()).trim() === 'Auto', `the Build badge says "${await bs.getByTestId('build-badge').innerText()}", not Auto`);
    expect(await bs.getByTestId('sd-steps').isVisible(), 'no note that the order follows the build steps');
    expect(await p.getByTestId('build-first').isChecked() && /real order/.test(await p.getByTestId('build-first-why').innerText()) && (await bs.getByTestId('build-off').count()) === 0, 'a file with real steps does not say the build follows the real order');
    await bs.getByTestId('sd-toggle').waitFor({ timeout: 30000 });
    expect(await bs.getByTestId('sd-track').isEnabled(), 'the direction line is disabled for a file with build steps');
    expect((await bs.getByTestId('sd-track').innerText()).includes('Auto · Outward'), `the track line says "${await bs.getByTestId('sd-track').innerText()}"`);
    expect((await bs.getByTestId('sd-toggle').getAttribute('aria-expanded')) === 'false' && (await bs.getByTestId('sd-total').innerText()) === '53', 'the list is not closed with 53 submodels');
    expect((await bs.getByTestId('sd-body').count()) === 0, 'a closed list renders its rows');
    await axe(p, 'dark build · closed');
    await shot(p, 'closed');

    // 3. 펼침: 53줄 · 검색창(8개 넘음) · 6줄 뒤 스크롤 · 긴 이름은 … + 이름 전체는 title · "Showing 6 of 53"
    await bs.getByTestId('sd-toggle').click();
    await rows(p).first().waitFor();
    expect((await rows(p).count()) === 53, `${await rows(p).count()} rows, not 53`);
    expect((await bs.getByTestId('sd-search').count()) === 1, 'no search box above 8 submodels');
    const list = bs.getByTestId('sd-list');
    const lb = await list.evaluate((el) => ({ client: el.clientHeight, scroll: el.scrollHeight, row: el.querySelector('li').offsetHeight, scrollable: getComputedStyle(el).overflowY }));
    expect(lb.scroll > lb.client && lb.client <= lb.row * 6 + 4 && lb.client >= lb.row * 6 - 4 && lb.scrollable === 'auto', `the list is ${lb.client}px of ${lb.scroll}px with rows of ${lb.row}px`);
    expect((await list.getAttribute('tabindex')) === '0', 'the scrolling list cannot be reached with the keyboard');
    expect((await bs.getByTestId('sd-foot').innerText()).includes('Showing 6 of 53'), 'no "Showing 6 of 53" line');
    const clip = await rows(p).first().locator('.lf-sd__text').evaluate((el) => getComputedStyle(el).textOverflow);
    expect(clip === 'ellipsis', `long names are not cut with "…" (${clip})`);
    expect(await rows(p).evaluateAll((els) => els.every((li) => li.querySelector('.lf-sd__name').title === li.querySelector('.lf-sd__text').textContent)), 'a name is missing its full title');
    // 검색
    await bs.getByTestId('sd-search').fill('christmas');
    expect((await rows(p).count()) >= 1 && (await rows(p).evaluateAll((els) => els.every((li) => /christmas/i.test(li.textContent)))), 'search did not narrow the list to Christmas');
    expect((await bs.getByTestId('sd-foot').count()) === 0, 'the "Showing" line stays during a search');
    await bs.getByTestId('sd-search').fill('zzzz-nothing');
    expect(await bs.getByTestId('sd-none').isVisible(), 'no empty note for a search with no match');
    await bs.getByTestId('sd-search').fill('');
    expect((await rows(p).count()) === 53, 'clearing the search did not bring the rows back');

    // 4. 서브모델 하나를 Left로: 방향 패널(Default + 7), 칩 · 점 · 배지 · 미리보기가 조립 구간으로 · 저장
    const tree = rowOf(p, 'Christmas tree'); await tree.scrollIntoViewIfNeeded();
    const treeId = Number(await tree.getAttribute('data-submodel'));
    const f0 = await frameOf(p);
    await tree.getByTestId('sd-chip').click();
    const pop = p.getByRole('dialog', { name: 'Christmas tree flies in from…' }); await pop.waitFor();
    expect((await pop.getByRole('button').count()) === 8, `the picker has ${await pop.getByRole('button').count()} choices, not Default + 7`);
    expect((await pop.getByTestId('sd-opt-default').getAttribute('aria-pressed')) === 'true', 'Default is not the marked choice');
    await shot(p, 'picker');
    await axe(p, 'dark build · picker');
    await pop.getByTestId('sd-opt-left').click();
    await pop.waitFor({ state: 'detached' });
    expect((await tree.getByTestId('sd-chip').innerText()).trim() === 'Left' && (await tree.getAttribute('data-set')) !== null && (await tree.getByTestId('sd-dot').count()) === 1, 'the row is not marked as set to Left');
    expect((await bs.getByTestId('build-badge').innerText()).includes('1 set by you'), 'the badge does not say 1 set by you');
    await saved(p);
    const f1 = await frameOf(p);
    expect(f1 !== f0, 'the preview did not move after the change');
    const t1 = track(gid); // 처음 저장된 것 (쇼케이스는 기본 템플릿이라 고치기 전에는 저장된 스냅샷이 없다)
    expect(t1.unit === 'submodel' && t1.order === 'build-step', `the template track is ${t1.unit} / ${t1.order}, not a sub-model track that follows the steps`);
    expect(t1.directions && t1.directions[`submodel:${treeId}`] === 'left' && Object.keys(t1.directions).length === 1 && t1.direction === 'outward', `the saved track is ${JSON.stringify(t1.directions)} / ${t1.direction}`);
    // 미리보기 프레임: 그 서브모델은 왼쪽(−x)에서 날아오고, 다른 서브모델의 움직임은 그대로 (같은 evaluate)
    const other = Number(await rows(p).first().getAttribute('data-submodel'));
    const m1 = await offsets(p, gid, f1, [treeId, other]);
    expect(m1.boxes, 'the model info read in the browser has no part boxes (model.glb head)');
    const tv = m1.saved[treeId];
    expect(tv.n > 0 && tv.v[0] < 0 && Math.abs(tv.v[0]) > Math.hypot(...tv.v) * 0.99, `the sub-model does not fly in from the left at frame ${f1}: ${JSON.stringify(tv)}`);
    expect(JSON.stringify(m1.saved[other]) === JSON.stringify(m1.plain[other]), 'another sub-model moved differently after the change');
    expect(JSON.stringify(m1.saved[treeId]) !== JSON.stringify(m1.plain[treeId]), 'the change did not move that sub-model differently from Auto');

    // 5. 둘째 · 되돌리기(Default) · Reset all
    const second = rows(p).first();
    await pickDir(p, second, 'above');
    expect((await bs.getByTestId('build-badge').innerText()).includes('2 set by you'), 'the badge does not say 2 set by you');
    await pickDir(p, second, 'default');
    expect((await bs.getByTestId('build-badge').innerText()).includes('1 set by you') && (await second.getAttribute('data-set')) === null, 'Default did not clear just that row');
    // 키보드: 칩에서 Enter → 방향을 Enter로 고르면 포커스가 그 줄의 칩으로 돌아온다 (긴 목록에서 자리를 잃지 않는다)
    const kbRow = rows(p).nth(5); const kbId = String(await kbRow.getAttribute('data-submodel'));
    await kbRow.getByTestId('sd-chip').focus(); await p.keyboard.press('Enter');
    const kd = p.getByRole('dialog').last(); await kd.waitFor();
    await kd.getByTestId('sd-opt-right').focus(); await p.keyboard.press('Enter');
    await kd.waitFor({ state: 'detached' });
    await p.waitForFunction((id) => document.activeElement?.getAttribute('data-testid') === 'sd-chip' && document.activeElement.closest('[data-testid="sd-row"]')?.getAttribute('data-submodel') === id, kbId, { timeout: 5000 })
      .catch(async () => { throw new Error(`the focus is on ${await p.evaluate(() => document.activeElement?.tagName + ' ' + (document.activeElement?.getAttribute('data-testid') ?? ''))} after choosing with the keyboard, not the row chip`); });
    expect((await kbRow.getByTestId('sd-chip').innerText()).trim() === 'Right', 'the keyboard choice was not taken');
    await pickDir(p, kbRow, 'default');
    // 트랙 방향을 바꿔도 덮어쓴 것이 남는다
    await bs.getByTestId('sd-track').click();
    const tp = p.getByRole('dialog', { name: 'Each submodel flies in from…' }); await tp.waitFor();
    expect((await tp.getByTestId('sd-opt-default').innerText()).includes('Auto') && (await tp.getByTestId('sd-opt-default').innerText()).includes('Outward'), 'the track picker has no "Auto · Outward" choice');
    await tp.getByTestId('sd-opt-below').click();
    await tp.waitFor({ state: 'detached' });
    expect((await bs.getByTestId('sd-track').innerText()).trim() === 'Below', `the track line says "${await bs.getByTestId('sd-track').innerText()}"`);
    expect(await bs.getByTestId('sd-kept').isVisible(), 'no note that the set rows keep their direction');
    expect((await bs.getByTestId('build-badge').innerText()).includes('1 set by you'), 'the override was lost when the track direction changed');
    await saved(p);
    const t2 = track(gid);
    expect(t2.direction === 'below' && t2.directions[`submodel:${treeId}`] === 'left', `the saved track after the track change: ${JSON.stringify(t2.directions)} / ${t2.direction}`);
    // Auto로 돌아가면 템플릿 방향 (바깥)
    await bs.getByTestId('sd-track').click();
    await p.getByRole('dialog', { name: 'Each submodel flies in from…' }).getByTestId('sd-opt-default').click();
    expect((await bs.getByTestId('sd-track').innerText()).includes('Auto · Outward') && (await bs.getByTestId('sd-kept').count()) === 0, 'Auto did not bring back Auto · Outward');
    // 새 줄 하나 더 (Reset all이 둘 이상을 지우는지)
    await pickDir(p, rows(p).nth(3), 'back');
    expect((await bs.getByTestId('build-badge').innerText()).includes('2 set by you'), 'the badge is not at 2');
    await bs.getByTestId('sd-reset').click();
    expect((await bs.getByTestId('build-badge').innerText()).trim() === 'Auto' && (await rows(p).evaluateAll((els) => els.every((li) => li.getAttribute('data-set') === null))), 'Reset all left a row set');
    expect(await bs.getByTestId('sd-reset').isDisabled(), 'Reset all stays active with nothing set');
    await saved(p);
    expect(track(gid).directions === undefined, 'Reset all left the directions field in the saved track');

    // 6. 되돌리기 한 단계: 편집기 Undo로 방향 하나가 돌아온다 (Reset all → Undo = 둘이 다시)
    await p.getByRole('button', { name: 'Undo', exact: true }).first().click();
    await p.waitForFunction(() => document.querySelector('[data-testid="build-badge"]')?.textContent?.includes('2 set by you'), null, { timeout: 8000 });
    for (let i = 0; i < 40 && Object.keys(track(gid).directions ?? {}).length !== 2; i++) await p.waitForTimeout(500); // 자동 저장이 끝날 때까지
    expect(Object.keys(track(gid).directions ?? {}).length === 2, 'Undo of Reset all was not saved with both directions');

    // 7. 새로 고쳐도 그대로 · Fine-tune Model 탭에도 같은 목록 같은 상태
    await p.reload(); await modelLoaded(p);
    await build(p).getByTestId('sd-toggle').click();
    expect((await build(p).getByTestId('build-badge').innerText()).includes('2 set by you') && (await rowOf(p, 'Christmas tree').getByTestId('sd-chip').innerText()).trim() === 'Left', 'the directions did not survive a reload');
    await p.goto(`${base}/studio/media/projects/${gid}/edit?mode=fine`); await modelLoaded(p).catch(() => undefined);
    await p.getByRole('button', { name: /^2\. Build/ }).or(p.getByRole('button', { name: /2.*Build/ })).first().click();
    await p.getByRole('tab', { name: 'Model' }).click();
    await p.getByTestId('model-animation').first().click();
    const fine = p.getByTestId('model-directions'); await fine.waitFor({ timeout: 30000 });
    await fine.getByTestId('sd-toggle').click();
    expect((await fine.getByTestId('sd-total').innerText()) === '53', 'the Fine-tune list does not have the 53 submodels');
    expect((await fine.getByTestId('sd-track').count()) === 0, 'Fine-tune shows a second track line (the Direction box is already there)');
    expect((await rowOf(p, 'Christmas tree').getByTestId('sd-chip').innerText()).trim() === 'Left', 'the Fine-tune list does not show the same state');
    await pickDir(p, rowOf(p, 'Christmas tree'), 'right');
    await saved(p);
    expect(track(gid).directions[`submodel:${treeId}`] === 'right', 'a change in Fine-tune was not saved');
    await shot(p, 'fine-tune');
    await axe(p, 'dark fine-tune · model directions');
    await p.goto(`${base}/studio/media/projects/${gid}/edit`); await modelLoaded(p);
    await build(p).getByTestId('sd-toggle').click();
    expect((await rowOf(p, 'Christmas tree').getByTestId('sd-chip').innerText()).trim() === 'Right', 'Template mode does not show what Fine-tune set');

    // 8. 읽는 중: 모델 정보가 늦으면 skeleton + "Reading submodels from your file…" (Build는 Auto 그대로)
    let gate; const held = new Promise((res) => { gate = res; });
    await p.route('**/api/revisions/*/parts.json', async (r) => { await held; await r.continue().catch(() => undefined); });
    await p.evaluate((u) => { location.href = u; }, `${base}/studio/media/projects/${gid}/edit`); // goto는 읽기가 끝나길 기다린다 — 일부러 늦춘 파일이라 직접 옮긴다
    await p.getByTestId('sd-loading').waitFor({ timeout: 30000 });
    expect((await p.getByTestId('sd-loading').locator('.lf-sd__skel').count()) === 3 && (await p.getByTestId('sd-track').innerText()).includes('Auto'), 'the loading state is not three skeleton rows with Auto');
    expect(await p.getByTestId('sd-track').isDisabled(), 'the track line can be changed while the file is being read');
    gate(); await p.unroute('**/api/revisions/*/parts.json');
    await p.getByTestId('sd-toggle').waitFor({ timeout: 30000 });

    // 9. axe: 다크 (펼친 목록) · 라이트
    await build(p).getByTestId('sd-toggle').click();
    await axe(p, 'dark build · open list');
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(`${base}/studio/media/projects/${gid}/edit`); await l.getByTestId('make-it-yours').waitFor({ timeout: 60000 }); await modelLoaded(l);
    const lt = l.getByTestId(`mi-${miGroup('build')}-toggle`); if ((await lt.getAttribute('aria-expanded')) !== 'true') await lt.click();
    await build(l).getByTestId('sd-toggle').click(); await rows(l).first().waitFor();
    await axe(l, 'light build · open list');
    await rows(l).first().getByTestId('sd-chip').click(); await l.getByRole('dialog').last().waitFor();
    await axe(l, 'light build · picker');
    await l.keyboard.press('Escape');
    await light.close();

    // 10. 휴대폰 390px: Format 시트 안의 Build, 방향은 바닥 시트 (EDM09 · EDM10) — 가로로 넘치지 않고, 누르는 곳은 44px 이상
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(`${base}/studio/media/projects/${gid}/edit`); await h1(m).filter({ hasText: title }).waitFor(); await modelLoaded(m);
    const tabs = m.getByRole('navigation', { name: 'Editor sections' }).getByRole('button');
    await phoneTab(m, 'Format');
    const fsheet = m.getByRole('dialog', { name: 'Format' }); await fsheet.waitFor(); await settle(m);
    await fsheet.getByTestId('sd-toggle').waitFor({ timeout: 30000 });
    if ((await fsheet.getByTestId('sd-toggle').getAttribute('aria-expanded')) !== 'true') await fsheet.getByTestId('sd-toggle').click();
    await fsheet.getByTestId('sd-row').first().waitFor();
    for (const h of await fsheet.getByRole('button').evaluateAll((els) => els.map((e) => [e.getAttribute('data-testid') || e.textContent.trim().slice(0, 20), e.offsetHeight]))) expect(h[1] >= 44, `a target in the Format sheet (${h[0]}) is ${h[1]}px tall`);
    const searchBox = await fsheet.getByTestId('sd-search').boundingBox();
    expect(searchBox && searchBox.height >= 44, `the phone search box is ${searchBox?.height}px tall`);
    await fsheet.getByTestId('sd-row').nth(2).scrollIntoViewIfNeeded();
    await shot(m, 'phone-list');
    await axe(m, 'phone build · format sheet');
    await fsheet.getByTestId('sd-row').nth(2).getByTestId('sd-chip').click();
    const dir = m.getByRole('dialog').last(); await dir.waitFor(); await settle(m);
    for (const h of await dir.getByRole('button').evaluateAll((els) => els.map((e) => [e.getAttribute('data-testid') || e.getAttribute('aria-label'), e.offsetHeight]))) expect(h[1] >= 44, `a target in the direction sheet (${h[0]}) is ${h[1]}px tall`);
    await shot(m, 'phone-picker');
    await axe(m, 'phone build · direction sheet');
    await dir.getByTestId('sd-opt-front').click();
    await m.getByRole('dialog', { name: 'Format' }).waitFor();
    expect((await fsheet.getByTestId('sd-row').nth(2).getByTestId('sd-chip').innerText()).trim() === 'Front', 'the phone row did not take Front');
    expect((await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 1, 'the phone editor scrolls sideways with the Build list');
    await phone.close();

    // 11. 서브모델 하나 (시드 Sample Car): 목록 대신 안내 한 줄 (단계 안내도 같이)
    const cid = await wizard(p, `E2E Car build ${RUN}`, { sample: /Sample Car/ });
    await openDetails(p, cid);
    await build(p).getByTestId('sd-single').waitFor({ timeout: 30000 });
    expect((await build(p).getByTestId('sd-toggle').count()) === 0, 'a one-piece model shows a list');
    expect((await build(p).getByTestId('sd-track').innerText()).includes('Auto · Above'), `the one-piece track line says "${await build(p).getByTestId('sd-track').innerText()}"`);
    await shot(p, 'single');
    await axe(p, 'dark build · one piece');

    // 12. Voltron (115개, 실제 단계): 검색 · 스크롤 · 서브모델 하나를 Left로 — 미리보기가 그 서브모델의 프레임으로 가고 부품이 왼쪽에서 온다
    const vid = await wizard(p, `E2E Voltron build ${RUN}`, { sample: /Voltron/ });
    await openDetails(p, vid);
    const vb = build(p);
    await vb.getByTestId('sd-toggle').waitFor({ timeout: 30000 });
    expect((await vb.getByTestId('sd-total').innerText()) === '115', `Voltron has ${await vb.getByTestId('sd-total').innerText()} rows, not 115`);
    await vb.getByTestId('sd-toggle').click(); await rows(p).first().waitFor();
    expect((await rows(p).count()) === 115 && (await vb.getByTestId('sd-search').count()) === 1, 'the 115 rows or the search box are missing');
    const vl = await vb.getByTestId('sd-list').evaluate((el) => ({ client: el.clientHeight, scroll: el.scrollHeight, row: el.querySelector('li').offsetHeight }));
    expect(vl.scroll > vl.client && vl.client <= vl.row * 6 + 4, `the Voltron list is ${vl.client}px of ${vl.scroll}px`);
    await vb.getByTestId('sd-search').fill('black');
    expect((await rows(p).count()) >= 1 && (await rows(p).count()) < 115, 'search did not narrow Voltron');
    const lion = rowOf(p, 'Black Lion'); await lion.waitFor();
    const lionId = Number(await lion.getAttribute('data-submodel'));
    await pickDir(p, lion, 'left'); await saved(p);
    const vf = await frameOf(p);
    const mv = await offsets(p, vid, vf, [lionId]);
    expect(mv.saved[lionId].n > 0 && mv.saved[lionId].v[0] < 0 && JSON.stringify(mv.saved[lionId]) !== JSON.stringify(mv.plain[lionId]), `Black Lion does not come from the left at frame ${vf}: ${JSON.stringify(mv.saved[lionId])}`);
    await shot(p, 'voltron');
    await axe(p, 'dark build · voltron');

    // 13. 단계 없는 사본 (STEP 줄을 뺀 Gingerbread): "Build the model first"는 기본 끔(짧은 컷) — 방향은 조립을 켜야 쓴다는 안내, 켜면 같은 목록 (단계 안내는 없다)
    const nid = await wizard(p, `E2E Ginger nosteps ${RUN}`, { file: noStepsFile });
    await openDetails(p, nid);
    expect(!(await p.getByTestId('build-first').isChecked()) && await build(p).getByTestId('build-off').isVisible() && (await build(p).getByTestId('sd-toggle').count()) === 0, 'the no-steps copy does not start with the build off and the directions note');
    await p.waitForFunction(() => !document.querySelector('[data-testid="build-first-row"] input')?.disabled, null, { timeout: 60000 }); // 모델을 읽는 동안은 꺼져 있다
    await p.getByTestId('build-first').check({ force: true });
    await p.waitForFunction(() => /not the real order/.test(document.querySelector('[data-testid="build-first-why"]')?.textContent ?? ''), null, { timeout: 10000 });
    await build(p).getByTestId('sd-toggle').waitFor({ timeout: 30000 });
    expect((await build(p).getByTestId('sd-total').innerText()) === '53' && (await build(p).getByTestId('sd-steps').count()) === 0, 'the no-steps copy does not show 53 rows without the steps note');
    await axe(p, 'dark build · no steps');

    // 14. 정리
    for (const [id, name] of [[gid, title], [cid, `E2E Car build ${RUN}`], [vid, `E2E Voltron build ${RUN}`], [nid, `E2E Ginger nosteps ${RUN}`]]) {
      await p.goto(`${base}/studio/media/projects/${id}`); await h1(p).filter({ hasText: name }).waitFor();
      await p.getByRole('button', { name: 'Delete' }).click();
      await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
      await p.waitForURL(/\/studio\/media$/);
    }
    expect(a11y.length === 0, `accessibility problems:\n${a11y.join('\n')}`);
  },
};

