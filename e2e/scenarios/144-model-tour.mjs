// Media Lab 템플릿 통합 B — 모델 투어 (설계 D11 TPL01 · TPL03 · TPL03b · TPL06 · TPLM02, MEDIA_LAB_V2): "Use this template"(Model Tour)으로 내 작품(E2E Car) 9:16 프로젝트 →
// 목록은 4장(Detail Shorts · Gallery Walk 없음), Make it yours 맨 위 Tour 묶음이 펼쳐져 있다: Layout Auto(작은 모델 = Compact) · 클로즈업 둘 · Reset 흐림 →
// Change = 고르기 창(다른 칸이 쓴 것은 흐리게 "In close-up 1") → 고르면 그 칸만 바뀌고 "yours" · "1 set by you" → Use the auto pick로 돌아온다 →
// 클로즈업 늘리기 · 줄이기(길이는 그대로) → Start with a close-up(첫 장면이 클로즈업) → Walk(정면과 크기 장면 · Set by you) → Reset to auto →
// 옛 Detail Shorts 프로젝트(DB의 옛 slug)는 모델 투어가 골라진 채 저장된 장면 그대로 열리고 안내가 한 번만. axe(다크 · 라이트, 고르기 창 포함) ·
// 휴대폰 390px(Tour 시트 · 고르기 바닥 시트, 가로 넘침 없음 · 44px). 끝나면 프로젝트를 지운다
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';

const RUN = Date.now().toString(36);
import { miGroup, TPL_V3, phoneRow } from '../lib.mjs';
export default {
  name: 'Media Lab template merge B: Model Tour — Auto layout, close-ups 1–3, pick where to look closely, start with a close-up, Walk, reset, old Detail Shorts project note, phone sheets',
  tags: ['media', 'studio', 'a11y', 'mobile', 'tour2'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/144-${n}.png` }); };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const preview = (page) => page.getByTestId('quick-preview');
    const saved = (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const card = (page, slug) => page.getByTestId(`tpl-card-${slug}`);
    const tour = (page) => page.getByTestId('tour-body').first();
    const rows = (page) => tour(page).locator('.lf-tr-slot');
    const ready3d = (page) => page.waitForFunction(() => !document.querySelector('.lf-mq-preview__cover') && document.querySelector('[data-testid="tour-body"]')?.getAttribute('data-ready') === 'true', null, { timeout: 60000 });
    const count = async (page) => Number(await tour(page).getByTestId('tour-count').innerText());
    const sceneAtFrame0 = (page) => page.waitForFunction(() => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === '0', null, { timeout: 10000 })
      .then(() => preview(page).getAttribute('data-scene'));
    const toast = (page, text) => page.locator('.ult-toast').filter({ hasText: text }).last();
    const undoToast = async (page, text) => { await toast(page, text).getByRole('button', { name: 'Undo' }).click(); await saved(page); };
    const sceneNames = (page) => page.getByTestId('strip-scene').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? e.textContent ?? ''));

    // 1. 템플릿 화면 → Use this template → E2E Car · 9:16 · 20 s
    await p.goto(`${base}/tools/media/templates/hero-reveal`);
    await h1(p).filter({ hasText: 'Model Tour' }).waitFor();
    await p.getByRole('link', { name: 'Use this template' }).click();
    await p.waitForURL(/\/studio\/media\/new\?template=hero-reveal/);
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('radio', { name: '20 s', exact: true }).check({ force: true });
    const title = `E2E Car · Tour ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 30000 });
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `${base}/studio/media/projects/${id}`;
    await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('lefa-makeit')) localStorage.removeItem(k); });
    await p.goto(`${project}/edit`); await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
    await preview(p).and(p.locator('[data-template="hero-reveal"]')).waitFor();
    await ready3d(p);
    // 처음 열면 재생 헤드는 첫 장면 안 (이름이 둘째 장면부터 나와도 가운데에서 시작하지 않는다 — 프레임 0)
    expect(await preview(p).getAttribute('data-frame') === '0', `the Model Tour opened at frame ${await preview(p).getAttribute('data-frame')}, not 0`);
    expect(await p.getByTestId('strip-scene').first().getAttribute('aria-current') === 'step', 'the Model Tour did not open on its first scene');

    // 2. 목록 (TPL01): 4장 + Blank (Cinematic Assembly가 맨 앞 — 설명서 홍보 둘은 대체되어 없다) · Model Tour가 골라져 있다. Tour 묶음 (TPL03): 맨 위 · 펼쳐짐 · Auto · 클로즈업 둘 · Reset 흐림
    const slugs = await p.getByRole('radiogroup', { name: 'Templates' }).locator('[data-slug]').evaluateAll((els) => els.map((e) => e.getAttribute('data-slug')));
    expect(JSON.stringify(slugs) === JSON.stringify(['cinematic-assembly', 'cinematic-reveal', 'hero-reveal', 'assembly-preview', ...(process.env.E2E_TPL_V3 === '0' ? [] : ['exploded-view', 'infinite-loop', 'satisfying-build-v2', 'build-story', 'cinematic', 'detail-edit']), 'blank']), `the template list: ${slugs.join(', ')}`);
    expect(await card(p, 'hero-reveal').getAttribute('aria-checked') === 'true', 'Model Tour is not the chosen card');
    expect((await card(p, 'hero-reveal').textContent()).includes('Model Tour'), `the Model Tour card: ${await card(p, 'hero-reveal').textContent()}`);
    const groups = await p.locator('[data-testid="make-it-yours"] .lf-mi-group').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
    expect(groups[TPL_V3 ? 2 : 0] === `mi-${miGroup('tour')}` && !groups.includes('mi-build'), `Make it yours groups: ${groups.join(', ')}`);
    expect(await p.getByTestId(`mi-${miGroup('tour')}-toggle`).getAttribute('aria-expanded') === 'true', 'the Tour group is not open at first');
    expect(await tour(p).getByRole('radio', { name: 'Auto' }).getAttribute('aria-checked') === 'true', 'Layout is not Auto');
    expect((await tour(p).getByTestId('tour-layout-why').innerText()).startsWith('Auto chose Compact'), `layout note: ${await tour(p).getByTestId('tour-layout-why').innerText()}`);
    expect(await count(p) === 2 && await rows(p).count() === 2, `close-ups: ${await count(p)} · rows ${await rows(p).count()}`);
    expect(await rows(p).evaluateAll((els) => els.every((e) => e.getAttribute('data-auto') === 'true')), 'a close-up is not the auto pick at first');
    expect(await tour(p).getByTestId('tour-reset').isDisabled(), 'Reset to auto is not dimmed while everything is auto');
    expect(await p.getByTestId('mi-details').getByTestId('detail-spots').count() === 0, 'Details still has the old Detail spots');
    const names0 = await rows(p).locator('b').allInnerTexts();
    const len0 = await p.locator('.lf-mq-transport__scrub').first().getAttribute('max');
    await shot(p, 'auto');
    await axe(p, 'dark tour · auto');

    // 3. 고르기 (TPL03 팝오버): 둘째 칸 Change → 첫 칸의 것은 흐리게 "In close-up 1" → 다른 것을 고르면 그 칸만 바뀐다 · yours · "1 set by you"
    const g0 = await rows(p).nth(1).getAttribute('data-group');
    await rows(p).nth(1).getByTestId('tour-change').click();
    const picker = p.getByRole('dialog', { name: 'Close-up 2' }); await picker.waitFor(); await settle(p);
    const used = picker.locator(`.lf-tr-card[data-group="${await rows(p).nth(0).getAttribute('data-group')}"]`);
    expect(await used.isDisabled() && (await used.innerText()).includes('In close-up 1'), `the close-up 1 candidate: ${await used.innerText()}`);
    expect(await picker.locator(`.lf-tr-card[data-group="${g0}"]`).getAttribute('aria-pressed') === 'true', 'the current pick is not marked');
    expect(await picker.getByTestId('tour-auto-pick').isDisabled(), 'Use the auto pick is not dimmed on an auto close-up');
    await shot(p, 'picker');
    await axe(p, 'dark tour · picker');
    const pick = picker.locator('.lf-tr-card:not([disabled]):not([aria-pressed="true"])').first();
    const g1 = await pick.getAttribute('data-group');
    await pick.click(); await picker.waitFor({ state: 'hidden' }); await saved(p);
    expect(await rows(p).nth(1).getAttribute('data-group') === g1 && await rows(p).nth(1).getAttribute('data-auto') === 'false', 'the picked close-up did not change or is not marked yours');
    expect((await rows(p).nth(1).innerText()).includes('yours'), `row 2: ${await rows(p).nth(1).innerText()}`);
    expect((await tour(p).getByTestId('tour-spots').innerText()).includes('1 set by you'), 'no “1 set by you” badge');
    expect(await rows(p).nth(0).getAttribute('data-group') !== g1, 'the other close-up changed too');
    // 미리보기가 바꾼 장면으로 갔다
    expect(await preview(p).getAttribute('data-scene') === (await rows(p).nth(1).locator('b').innerText()), `the preview is on ${await preview(p).getAttribute('data-scene')}`);
    expect(!(await tour(p).getByTestId('tour-reset').isDisabled()), 'Reset to auto stays dimmed after a pick');
    // Use the auto pick → 처음 것으로
    await rows(p).nth(1).getByTestId('tour-change').click(); await picker.waitFor();
    await picker.getByTestId('tour-auto-pick').click(); await picker.waitFor({ state: 'hidden' }); await saved(p);
    expect(await rows(p).nth(1).getAttribute('data-group') === g0, 'Use the auto pick did not bring the auto pick back');

    // 4. 클로즈업 수: 늘리면(후보가 있으면) 셋, 줄이면 하나 — 영상 길이는 그대로 · Undo
    const more = tour(p).getByTestId('tour-more');
    if (!(await more.isDisabled())) {
      await more.click(); await saved(p);
      expect(await count(p) === 3 && await rows(p).count() === 3, `more close-ups: ${await count(p)}`);
      expect(JSON.stringify((await rows(p).locator('b').allInnerTexts()).slice(0, 2)) === JSON.stringify(names0), 'adding a close-up changed the first two');
      await undoToast(p, 'Close-ups: 3');
    }
    await tour(p).getByTestId('tour-fewer').click(); await saved(p);
    expect(await count(p) === 1 && await rows(p).count() === 1, `fewer close-ups: ${await count(p)}`);
    expect(await p.locator('.lf-mq-transport__scrub').first().getAttribute('max') === len0, 'changing the close-ups changed the length');
    expect(await tour(p).getByTestId('tour-fewer').isDisabled(), 'the stepper goes below one');
    await undoToast(p, 'Close-ups: 1');
    expect(await count(p) === 2, 'undo did not bring the second close-up back');

    // 5. Start with a close-up: 첫 장면이 클로즈업 1
    await tour(p).getByTestId('tour-first').evaluate((e) => e.click()); // Ultima의 스위치는 입력이 화면 밖에 있다 (아래 토스트가 덮을 수도 있어 좌표 대신 요소를 누른다)
    await toast(p, 'The tour starts with a close-up').waitFor(); await saved(p);
    expect(await sceneAtFrame0(p) === names0[0], `the first scene is ${await preview(p).getAttribute('data-scene')}`);
    expect(!(await tour(p).getByTestId('tour-reset').isDisabled()), 'Reset to auto is dimmed with Start with a close-up on');

    // 6. Walk (Set by you): 정면과 크기 장면 → Reset to auto: Compact · 클로즈업 둘 · 영웅 컷부터
    await tour(p).getByRole('radio', { name: 'Walk' }).click();
    await toast(p, 'Tour layout: Walk').waitFor(); await saved(p);
    expect((await tour(p).getByTestId('tour-layout-why').innerText()).startsWith('Walk:'), 'no Walk note');
    expect((await p.getByTestId(`mi-${miGroup('tour')}`).innerText()).includes('Set by you'), 'no Set by you badge on Layout');
    await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="strip-scene"]')].some((e) => /Front and size/.test(e.getAttribute('aria-label') ?? e.textContent ?? '')), null, { timeout: 15000 });
    if (TPL_V3) await p.getByTestId('mi-highlights-toggle').click(); // 새 화면은 묶음이 접혀야 한 줄 값이 보인다
    { const sum = await p.locator(`[data-testid="mi-${miGroup('tour')}"] .lf-mi-group__sum`).innerText();
      // 새 화면의 Highlights 한 줄 값은 "2 close-ups · Set by you" (배치 이름은 펼친 본문에서 본다)
      expect(TPL_V3 ? /^2 close-ups · /.test(sum) : sum === 'Walk · 2 close-ups', `the Tour summary does not follow: ${sum}`); }
    if (TPL_V3) await p.getByTestId('mi-highlights-toggle').click();
    await shot(p, 'walk');
    await tour(p).getByTestId('tour-reset').click(); await saved(p);
    await toast(p, 'Tour reset to auto').waitFor();
    expect(await tour(p).getByRole('radio', { name: 'Auto' }).getAttribute('aria-checked') === 'true' && await tour(p).getByTestId('tour-reset').isDisabled(), 'reset did not bring everything back to auto');
    expect(await sceneAtFrame0(p) === 'Hero', `after reset the first scene is ${await preview(p).getAttribute('data-scene')}`);
    expect(!(await sceneNames(p)).some((n) => /Front and size/.test(n)), 'reset kept the Walk scenes');

    // 7. 라이트 (Tour · 고르기 창)
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(`${project}/edit`); await h1(l).filter({ hasText: title }).waitFor({ timeout: 15000 }); await ready3d(l);
    await axe(l, 'light tour');
    await rows(l).nth(0).getByTestId('tour-change').click(); await l.getByRole('dialog', { name: 'Close-up 1' }).waitFor();
    await axe(l, 'light tour · picker');
    await shot(l, 'picker-light');
    await light.close();

    // 8. 휴대폰 390px (TPLM02): Template 화면의 Tour 줄 → 시트 → Change → 고르기 바닥 시트 (2열). 가로 넘침 없음 · 44px
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(`${project}/edit`); await h1(m).filter({ hasText: title }).waitFor({ timeout: 15000 }); await preview(m).waitFor();
    const over = () => m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(await over() <= 1, 'the phone editor scrolls sideways');
    await phoneRow(m, 'Tour');
    const sheet = m.getByRole('dialog', { name: TPL_V3 ? 'Highlights' : 'Tour' }); await sheet.waitFor(); await settle(m);
    await m.waitForFunction(() => document.querySelector('[role="dialog"] [data-testid="tour-body"]')?.getAttribute('data-ready') === 'true', null, { timeout: 60000 });
    for (const [n, h] of await sheet.locator('button, [role="radio"]').evaluateAll((els) => els.map((e) => [e.getAttribute('aria-label') || e.textContent?.trim(), e.getBoundingClientRect().height])))
      expect(h >= 44, `${n} is ${h}px tall in the Tour sheet`);
    const swh = await sheet.getByTestId('tour-first').evaluate((e) => (e.closest('.ult-choice') ?? e).getBoundingClientRect().height);
    expect(swh >= 44, `the Start with a close-up switch is ${swh}px tall on the phone`);
    expect(await over() <= 1, 'the Tour sheet scrolls sideways');
    await shot(m, 'phone-tour');
    await axe(m, 'phone tour sheet');
    await sheet.getByTestId('tour-change').nth(1).click();
    const msheet = m.getByRole('dialog', { name: 'Close-up 2' }); await msheet.waitFor(); await settle(m);
    expect(await m.getByRole('dialog', { name: TPL_V3 ? 'Highlights' : 'Tour' }).count() === 0, 'the Tour sheet stays open under the picker');
    const cols = await msheet.locator('.lf-tr-card').evaluateAll((els) => new Set(els.slice(0, 4).map((e) => Math.round(e.getBoundingClientRect().left))).size);
    expect(cols === 2, `the phone picker has ${cols} columns`);
    for (const h of await msheet.locator('.lf-tr-card').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(h >= 44, `a candidate is ${h}px tall`);
    expect(await over() <= 1, 'the picker sheet scrolls sideways');
    await shot(m, 'phone-picker');
    await axe(m, 'phone picker sheet');
    await msheet.getByRole('button', { name: 'Close' }).first().click();
    await m.getByRole('dialog', { name: TPL_V3 ? 'Highlights' : 'Tour' }).waitFor(); // 닫으면 Tour 시트로 돌아온다
    await phone.close();

    // 9. 옛 Detail Shorts 프로젝트 (TPL06): DB에 옛 slug — 모델 투어가 골라진 채 저장된 장면 그대로, 안내가 한 번만
    const owner = sql(`select owner_id from media_projects where id = '${id}'`);
    const before = sql(`select snapshot->'scenes' from media_projects where id = '${id}'`);
    sql(`update media_projects set template = 'detail_shorts', snapshot = jsonb_set(snapshot, '{templateSlug}', '"detail-shorts"') where id = '${id}'`);
    sql(`update users set dismissed_hints = array_remove(dismissed_hints, 'media_template_moved') where id = '${owner}'`);
    await p.reload(); await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
    const note = p.getByTestId('template-moved'); await note.waitFor();
    expect((await note.innerText()).includes('This project used Detail Shorts') && (await note.innerText()).includes('now part of Model Tour'), `the note: ${await note.innerText()}`);
    expect(await card(p, 'hero-reveal').getAttribute('aria-checked') === 'true', 'Model Tour is not the chosen card for the old project');
    expect(await preview(p).getAttribute('data-template') === 'detail-shorts', 'the saved scenes did not open as they were');
    expect(sql(`select snapshot->'scenes' from media_projects where id = '${id}'`) === before, 'opening the old project changed its scenes');
    await ready3d(p);
    await axe(p, 'dark old Detail Shorts project');
    await shot(p, 'old-note');
    await p.getByTestId('template-moved-ok').click(); await note.waitFor({ state: 'detached' });

    // 10. 정리
    await p.goto(project); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);
    expect(a11y.length === 0, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
