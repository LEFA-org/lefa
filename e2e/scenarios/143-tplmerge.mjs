// Media Lab 템플릿 통합 A (설계 D11 TPL01 · TPL02 · TPL02b · TPL06 · TPLM01, MEDIA_LAB_V2): 내 작품(E2E Car — 실제 조립 단계 있음)으로 새 프로젝트 → 편집기 Template 모드 →
// 목록은 6장(지운 Satisfying Build · Technical Showcase Light 없음), Cinematic Showcase가 골라져 있고 Make it yours 맨 위 Build 묶음이 펼쳐져 있다 →
// "Build the model first"는 켜진 채 실제 순서를 말하고, 장면 나눔 한 줄 "Opening 3 s · Build 10 s · Reveal 7 s" → 끄면 짧은 컷("Exterior") · "Quick cuts" · 토스트 Undo로 다시 →
// 템플릿을 바꾸면 토스트는 이름만("Template changed to …" + Undo, 요약 없음) → 옛 Satisfying Build 프로젝트(DB의 옛 slug)는 쇼케이스가 골라진 채 열리고 안내가 한 번만
// (Got it → 새로 고쳐도 없다). axe(다크 · 라이트) · 휴대폰 390px(가로 넘침 없음 · 스위치와 안내 단추 44px). 끝나면 프로젝트를 지운다
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';
import { toSource, sourceContinue, miGroup, TPL_V3, phoneTab } from '../lib.mjs';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab template merge A: Cinematic Showcase with Build the model first, name-only switch toast, old Satisfying Build project opens with a one-time note',
  tags: ['media', 'studio', 'a11y', 'mobile', 'tplmerge'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/143-${n}.png` }); };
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
    const sceneAt = (page, name) => page.waitForFunction((n) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-scene') === n, name, { timeout: 15000 });
    const modelReady = (page) => page.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 });

    // 1. 새 프로젝트 (E2E Car · Cinematic Showcase · 9:16 · 20 s) → 편집기 Template 모드. 템플릿을 고르지 않은 3D 모델 프로젝트의 기본은 Cinematic Assembly라서, 이 시나리오가 보는 쇼케이스(Build 묶음 · 옛 Satisfying Build 이사)는 ?template=으로 고른다
    await p.goto(`${base}/studio/media/new?template=cinematic-reveal`);
    await toSource(h1(p));
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await sourceContinue(p);
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('radio', { name: '20 s', exact: true }).check({ force: true });
    const title = `E2E Car · Showcase ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 30000 });
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `${base}/studio/media/projects/${id}`;
    await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('lefa-makeit')) localStorage.removeItem(k); });
    await p.goto(`${project}/edit`); await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
    await preview(p).and(p.locator('[data-template="cinematic-reveal"]')).waitFor();
    await modelReady(p);

    // 2. 목록 (TPL01): 4장 + Blank (템플릿 통합 B — Detail Shorts · Gallery Walk는 모델 투어로 · Cinematic Assembly가 맨 앞에 — 설명서 홍보 둘은 대체되어 없다), 쇼케이스가 골라져 있다
    const gal = p.getByRole('radiogroup', { name: 'Templates' });
    await gal.getByRole('radio', { name: /Cinematic Showcase/ }).waitFor();
    const slugs = await gal.locator('[data-slug]').evaluateAll((els) => els.map((e) => e.getAttribute('data-slug')));
    expect(JSON.stringify(slugs) === JSON.stringify(['cinematic-assembly', 'cinematic-reveal', 'hero-reveal', 'assembly-preview', ...(process.env.E2E_TPL_V3 === '0' ? [] : ['exploded-view', 'infinite-loop', 'satisfying-build-v2', 'build-story', 'cinematic', 'detail-edit']), 'blank']), `the template list: ${slugs.join(', ')}`);
    expect(await card(p, 'cinematic-reveal').getAttribute('aria-checked') === 'true', 'Cinematic Showcase is not the chosen card');
    expect((await card(p, 'cinematic-reveal').innerText()).includes(TPL_V3 ? '20 s' : '20 s · 3 scenes'), `the Showcase card meta: ${await card(p, 'cinematic-reveal').innerText()}`);

    // 3. Build 묶음 (TPL02): 맨 위 · 처음부터 펼쳐짐, 스위치 켬 + 실제 순서, 길이 칩, 장면 나눔 한 줄, 서브모델 방향
    const groups = await p.locator('[data-testid="make-it-yours"] .lf-mi-group').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
    // 새 화면(V3): Build는 Motion 묶음 안으로 (Look · Motion · Highlights · Audio · Branding + Text · Format · Details), 쇼케이스는 Motion이 처음부터 펼쳐짐
    if (TPL_V3) expect(groups.join() === 'mi-look,mi-motion,mi-highlights,mi-sound,mi-branding,mi-words,mi-format,mi-details', `Make it yours groups: ${groups.join(', ')}`);
    else expect(groups[0] === 'mi-build' && groups.length === 6, `Make it yours groups: ${groups.join(', ')}`);
    expect(await p.getByTestId(`mi-${miGroup('build')}-toggle`).getAttribute('aria-expanded') === 'true', 'the Build group is not open by default');
    if (!TPL_V3) expect(/Build first · 20 s/.test(await p.getByTestId('mi-build-toggle').innerText()), `the Build summary: ${await p.getByTestId('mi-build-toggle').innerText()}`);
    const sw = p.getByRole('switch', { name: 'Build the model first' });
    await p.waitForFunction(() => !document.querySelector('[data-testid="build-first-row"] input')?.disabled, null, { timeout: 30000 });
    expect(await sw.isChecked(), 'the build is off by default');
    expect(/real order/.test(await p.getByTestId('build-first-why').innerText()), `a file with steps: ${await p.getByTestId('build-first-why').innerText()}`);
    expect((await p.getByTestId('mi-build-split').innerText()).trim() === 'Opening 3 s · Build 10 s · Reveal 7 s', `the scene split: ${await p.getByTestId('mi-build-split').innerText()}`);
    await p.getByTestId('mi-build-body').getByTestId('build-section').waitFor();
    await shot(p, 'build-on');
    await axe(p, 'dark build group · on');

    // 4. 끄기 → 짧은 컷 · 줄 · 요약이 바뀐다 · 미리보기가 그 자리로 → 토스트 Undo로 다시 조립
    await p.getByTestId('build-first-row').getByText('Build the model first').click();
    expect(!(await sw.isChecked()), 'the switch did not turn off');
    await sceneAt(p, 'Exterior');
    expect(/quick cuts/.test(await p.getByTestId('build-first-why').innerText()), `switched off: ${await p.getByTestId('build-first-why').innerText()}`);
    expect((await p.getByTestId('mi-build-split').innerText()).trim() === 'Opening 3 s · Quick cuts 10 s · Reveal 7 s', `the scene split when off: ${await p.getByTestId('mi-build-split').innerText()}`);
    expect(await p.getByTestId('build-off').isVisible(), 'no note that directions need the build');
    const offToast = p.locator('.ult-toast').filter({ hasText: 'Quick cuts instead of the build' }); await offToast.waitFor();
    await shot(p, 'build-off');
    await axe(p, 'dark build group · off');
    await saved(p);
    await offToast.getByRole('button', { name: 'Undo' }).click();
    await p.waitForFunction(() => document.querySelector('[data-testid="build-first-row"] input')?.checked);
    await sceneAt(p, 'Build');
    await saved(p);

    // 5. 템플릿 바꾸기 토스트 (S0): 이름만 + Undo
    await card(p, 'hero-reveal').click();
    const toast = p.locator('.ult-toast').filter({ hasText: 'Template changed to Model Tour' }); await toast.waitFor();
    const said = (await toast.innerText()).trim();
    expect(!/Kept|Changed/.test(said) && said.includes('Undo'), `the switch toast: ${said}`);
    await p.waitForTimeout(400);
    await shot(p, 'toast');
    expect(await p.getByTestId('mi-build').count() === 0, 'Model Tour shows the Showcase Build group');
    await toast.getByRole('button', { name: 'Undo' }).click();
    await preview(p).and(p.locator('[data-template="cinematic-reveal"]')).waitFor();
    await saved(p);

    // 6. 옛 Satisfying Build 프로젝트 (TPL06): DB에 옛 slug — 쇼케이스가 골라진 채 열리고, 안내가 모델 카드 아래에 한 번만
    const owner = sql(`select owner_id from media_projects where id = '${id}'`);
    sql(`update media_projects set template = 'satisfying_build', snapshot = jsonb_set(snapshot, '{templateSlug}', '"satisfying-build"') where id = '${id}'`);
    sql(`update users set dismissed_hints = array_remove(dismissed_hints, 'media_template_moved') where id = '${owner}'`);
    await p.reload(); await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
    const note = p.getByTestId('template-moved'); await note.waitFor();
    expect((await note.innerText()).includes('This project used Satisfying Build') && (await note.innerText()).includes('now part of Cinematic Showcase'), `the note: ${await note.innerText()}`);
    expect(await card(p, 'cinematic-reveal').getAttribute('aria-checked') === 'true', 'the merged template is not the chosen card for the old project');
    expect(await preview(p).getAttribute('data-template') === 'satisfying-build', 'the saved scenes did not open as they were');
    await modelReady(p);
    await shot(p, 'old-note');
    await axe(p, 'dark old project note');
    // 라이트
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(`${project}/edit`); await h1(l).filter({ hasText: title }).waitFor({ timeout: 15000 }); await l.getByTestId('template-moved').waitFor();
    await axe(l, 'light old project note · build group');
    await shot(l, 'old-note-light');
    await light.close();
    // 휴대폰 390px: 가로로 넘치지 않는다 · 스위치 · 안내 단추 44px
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(`${project}/edit`); await h1(m).filter({ hasText: title }).waitFor({ timeout: 15000 });
    await m.getByTestId('template-moved').waitFor(); await settle(m);
    expect((await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 1, 'the phone editor scrolls sideways');
    for (const t of [m.getByTestId('template-moved-ok'), m.getByTestId('template-moved').getByRole('button', { name: 'Close' })]) {
      const bx = await t.boundingBox(); expect(bx && bx.height >= 44 && bx.width >= 44, `a note button is ${bx?.width}×${bx?.height}px on the phone`);
    }
    if (TPL_V3) { await phoneTab(m, 'Motion'); await m.getByRole('dialog', { name: 'Motion' }).waitFor(); await settle(m); } // 새 화면: Build 스위치는 Motion 시트 안
    const vis = TPL_V3 ? m.getByRole('dialog', { name: 'Motion' }) : m.locator('.lf-mq-visual');
    await vis.first().waitFor();
    const swh = await vis.locator('.ult-choice').first().evaluate((e) => e.getBoundingClientRect().height);
    expect(swh >= 44, `the build switch is ${swh}px tall on the phone`);
    await shot(m, 'phone');
    await axe(m, 'phone old project note');
    if (TPL_V3) await m.getByRole('dialog', { name: 'Motion' }).getByRole('button', { name: 'Done' }).click();
    await phone.close();
    // Got it → 사라지고, 새로 고쳐도 다시 보이지 않는다
    await p.getByTestId('template-moved-ok').click();
    await note.waitFor({ state: 'detached' });
    await p.waitForTimeout(800);
    expect(sql(`select 'media_template_moved' = any(dismissed_hints) from users where id = '${owner}'`) === 't', 'the dismissal was not stored');
    await p.reload(); await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 }); await preview(p).waitFor();
    await p.waitForTimeout(500);
    expect(await p.getByTestId('template-moved').count() === 0, 'the note came back after Got it');

    // 7. 정리
    await p.goto(project); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);
    expect(a11y.length === 0, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
