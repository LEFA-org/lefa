// Media Lab v2 · 편집기 한 화면 (D5 껍데기 — ED01 Template · ED05 Fine-tune, MEDIA_LAB_V2): 내 작품(E2E Car)으로 새 프로젝트 →
// 예전 /quick 주소는 /edit(Template)로 넘어간다 · 미리보기는 작품 이름이 다 보이는 프레임에서 열린다 → 작품 이름을 고치고 바로 Fine-tune으로 (다시 읽지 않는다: 고친 것 · 재생 헤드가 그대로) →
// Fine-tune에서 되돌리기 · 다시 하기 · 고른 장면 · 타임라인 확대가 모드를 오가도 남는다 → /export는 내보내기 패널이 있으면 편집기(?export=1)로, 아직이면 예전 화면.
// 밝은 테마로 설정해도 편집기는 어둡고 모드를 바꿔도 그대로 · 위 막대 axe(어둡게, 심각 · 치명 0) · 위 막대를 키보드로 지나간다 · 휴대폰 390px에서 가로로 넘치지 않는다.
// 꺼진 모습: E2E_MEDIA_V2=0 — /edit · /quick 모두 404
import { AxeBuilder } from '@axe-core/playwright';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab v2 editor shell: one page for Template and Fine-tune, edits/undo/playhead survive mode switches, redirects, dark only, keyboard, phone',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, ready, artifacts }) {
    const on = process.env.E2E_MEDIA_V2 !== '0';
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/110-${n}.png` }); };
    if (!on) {
      for (const tail of ['edit', 'quick', 'edit?mode=fine']) {
        await p.goto(`${base}/studio/media/projects/00000000-0000-4000-8000-000000000000/${tail}`);
        await p.getByText('Page not found').first().waitFor({ timeout: 10000 });
      }
      return;
    }
    const a11y = [];
    const axe = async (page, label, scope) => {
      let ab = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']); if (scope) ab = ab.include(scope);
      const r = await ab.analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const mode = (page) => page.getByRole('radiogroup', { name: 'Editor mode' });
    const toMode = (page, name) => mode(page).getByRole('radio', { name }).click();
    const saved = (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const workName = (page) => page.getByRole('textbox', { name: 'Work name' });
    const frameOf = (page, id) => page.getByTestId(id).getAttribute('data-frame').then(Number);
    /** 편집기 바탕(가운데 칸)의 밝기 0..1 — 어두운 테마면 낮다 */
    const lum = (page) => page.locator('.lf-ed5-center').evaluate((el) => { const m = getComputedStyle(el).backgroundColor.match(/\d+/g).map(Number); return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255; });
    const noReload = async (page) => { await page.evaluate(() => { window.__shell110 = 'kept'; }); return () => page.evaluate(() => window.__shell110 === 'kept'); };

    // 1. 새 프로젝트 (Showcase → Cinematic Reveal, 9:16 · 20 s)
    await p.goto(`${base}/studio/media/new`);
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await h1(p).filter({ hasText: 'What is the video for?' }).waitFor();
    await p.getByRole('radio', { name: /^Showcase/ }).check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('radio', { name: '20 s', exact: true }).check({ force: true });
    const title = `E2E Car · Shell ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/check$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `${base}/studio/media/projects/${id}`;

    // 2. 예전 Quick 주소 → 편집기 Template 모드 (화면 전체, 어두운 테마)
    await p.goto(`${project}/quick`);
    await p.waitForURL((u) => u.pathname === `/studio/media/projects/${id}/edit` && !u.searchParams.has('mode'), { timeout: 15000 });
    await h1(p).filter({ hasText: title }).waitFor();
    expect(await mode(p).getByRole('radio', { name: 'Template' }).getAttribute('aria-checked') === 'true', 'the editor does not open in Template mode');
    expect(await p.locator('.lf-ed5[data-theme="dark"]').count() === 1, 'the editor is not in the dark theme');
    expect(await p.locator('.lf-studio__nav').count() === 0, 'the Studio sidebar shows in the editor');
    // 크기 (ED00): 위 막대 56 · 왼쪽 320 · 오른쪽 360 (1440 × 900)
    const size = await p.evaluate(() => ({ top: document.querySelector('.lf-ed5-top')?.getBoundingClientRect().height, left: document.querySelector('.lf-ed5-col--left')?.getBoundingClientRect().width, right: document.querySelector('.lf-ed5-col--right')?.getBoundingClientRect().width }));
    expect(size.top === 56 && size.left === 320 && size.right === 360, `shell sizes ${JSON.stringify(size)}`);

    // 3. 미리보기는 작품 이름이 다 보이는 프레임에서 열린다 (0프레임이 아니라). 이름 칸은 Make it yours › Words 안 — D5
    await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 });
    await p.locator('[data-testid="mi-words-toggle"]').click();
    const name0 = await workName(p).inputValue();
    expect(!!name0, 'the project has no work name');
    const opened = await frameOf(p, 'quick-preview');
    const titleShown = await p.locator('.lf-mq-preview__texts li').evaluateAll((els, n) => els.some((e) => e.textContent.includes(n) && Number(getComputedStyle(e).opacity) >= 0.99), name0);
    expect(titleShown, `the preview opens on frame ${opened} where the title “${name0}” is not fully visible`);
    expect(await p.getByTestId('scene-strip').getByRole('button').count() >= 2, 'no scene strip under the preview');
    await shot(p, 'template');
    await axe(p, 'dark template top bar', '.lf-ed5-top');
    await axe(p, 'dark template');

    // 4. 고치고 바로 Fine-tune으로: 다시 읽지 않고, 고친 것 · 재생 헤드가 그대로 (Words는 벌써 펼쳤다)
    const kept = await noReload(p);
    const name1 = `${name0} ${RUN}`;
    await workName(p).fill(name1);
    const at = await frameOf(p, 'quick-preview');
    await toMode(p, 'Fine-tune');
    await p.waitForURL((u) => u.searchParams.get('mode') === 'fine');
    await p.getByTestId('editor-preview').waitFor();
    expect(await kept(), 'switching to Fine-tune reloaded the page');
    expect(await frameOf(p, 'editor-preview') === at, `the playhead moved from ${at} to ${await frameOf(p, 'editor-preview')} when switching modes`);
    await p.waitForFunction((n) => [...document.querySelectorAll('.lf-mle-preview__overlay')].some((e) => e.textContent.includes(n)), name1, { timeout: 15000 });
    await shot(p, 'fine');
    await axe(p, 'dark fine-tune top bar', '.lf-ed5-top');

    // 5. Fine-tune: 되돌리기 · 다시 하기는 Template에서 한 편집에도 (이력 하나)
    const undo = p.locator('.lf-ed5-top').getByRole('button', { name: 'Undo' });
    const redo = p.locator('.lf-ed5-top').getByRole('button', { name: 'Redo' });
    await undo.click();
    await p.waitForFunction((n) => ![...document.querySelectorAll('.lf-mle-preview__overlay')].some((e) => e.textContent.includes(n)), name1);
    await redo.click();
    await p.waitForFunction((n) => [...document.querySelectorAll('.lf-mle-preview__overlay')].some((e) => e.textContent.includes(n)), name1);
    // 고른 장면 · 확대 · 재생 헤드를 바꾸고 Template에 다녀온다
    await p.getByTestId('side-scene').nth(1).click();
    await p.getByRole('button', { name: 'Zoom in' }).click();
    const zoom = await p.locator('.lf-mle-tl__bar [aria-live="polite"]').innerText();
    const f2 = await frameOf(p, 'editor-preview');
    await toMode(p, 'Template');
    await p.getByTestId('quick-preview').waitFor();
    expect(await workName(p).inputValue() === name1, 'the edit made before switching is gone in Template mode');
    expect(await frameOf(p, 'quick-preview') === f2, 'the playhead did not survive the switch to Template');
    await toMode(p, 'Fine-tune');
    await p.getByTestId('editor-preview').waitFor();
    expect(await p.getByTestId('side-scene').nth(1).getAttribute('aria-pressed') === 'true', 'the selected scene was lost after switching modes');
    expect(await p.locator('.lf-mle-tl__bar [aria-live="polite"]').innerText() === zoom, 'the timeline zoom was lost after switching modes');
    expect(await kept(), 'switching modes reloaded the page');
    await saved(p);

    // 6. 위 막대를 키보드로: 돌아가기 → Media Lab → 이름 바꾸기 → 모드(←/→로 바꾼다) → … → Export
    await p.locator('.lf-ed5-top .lf-mle-back').focus();
    const stops = [];
    for (let i = 0; i < 12; i++) {
      const it = await p.evaluate(() => { const e = document.activeElement; return { name: e?.getAttribute('aria-label') || e?.textContent?.trim() || '', role: e?.getAttribute('role') || e?.tagName.toLowerCase(), inBar: !!e?.closest('.lf-ed5-top') }; });
      if (!it.inBar) break;
      stops.push(it.role === 'radio' ? `radio:${it.name}` : it.name);
      if (it.name === 'Export') break;
      await p.keyboard.press('Tab');
    }
    const order = ['Back to the project', 'Media Lab', 'Rename', 'radio:Fine-tune', 'Undo', 'Export'];
    expect(order.every((n, i) => stops.indexOf(n) >= 0 && (i === 0 || stops.indexOf(n) > stops.indexOf(order[i - 1]))), `top bar keyboard order: ${stops.join(' → ')}`);
    await mode(p).getByRole('radio', { name: 'Fine-tune' }).focus();
    await p.keyboard.press('ArrowLeft');
    await p.waitForURL((u) => !u.searchParams.has('mode'));
    await p.getByTestId('quick-preview').waitFor();
    expect(await kept(), 'the keyboard mode switch reloaded the page');

    // 7. Export: 패널이 있으면 편집기 위(?export=1), 아직이면 예전 내보내기 화면. /export도 같은 곳으로
    const exportHref = await p.locator('.lf-ed5-top [data-export-trigger]').getAttribute('href');
    const panel = new URL(exportHref, base).pathname.endsWith('/edit');
    await p.goto(`${project}/export`);
    if (panel) await p.waitForURL((u) => u.pathname.endsWith(`/projects/${id}/edit`) && u.searchParams.get('export') === '1', { timeout: 15000 });
    else { await p.waitForURL((u) => u.pathname.endsWith(`/projects/${id}/export`)); await h1(p).filter({ hasText: 'Export' }).waitFor(); }

    // 8. 밝은 테마로 설정해도 어둡다 — 두 모드에서 같은 바탕
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 982 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(`${project}/edit`); await h1(l).filter({ hasText: title }).waitFor(); await l.getByTestId('quick-preview').waitFor();
    // 라이트 쿠키는 문서에 적용된다 (편집기가 열려 있는 동안에는 어둡게 덮는다 — D5, data-theme-pref로 본다)
    expect(await l.evaluate(() => [document.documentElement.dataset.themePref, document.documentElement.dataset.theme].join(' ')) === 'light dark', `the light theme cookie: ${await l.evaluate(() => document.documentElement.dataset.themePref)}`);
    const darkT = await lum(l);
    await toMode(l, 'Fine-tune'); await l.getByTestId('editor-preview').waitFor();
    const darkF = await lum(l);
    expect(darkT < 0.2 && darkF < 0.2 && Math.abs(darkT - darkF) < 0.01, `the editor follows the light theme or flips between modes (${darkT.toFixed(3)} / ${darkF.toFixed(3)})`);
    expect(await l.locator('.lf-ed5[data-theme="dark"]').count() === 1, 'the editor lost the dark theme with the light site theme');
    await axe(l, 'light-pref fine-tune top bar', '.lf-ed5-top');
    await shot(l, 'light-pref-fine');
    await light.close();

    // 9. 휴대폰 390px: 두 모드 모두 가로로 넘치지 않는다 · 아래 탭 줄 (44px 이상)
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(`${project}/edit`); await h1(m).filter({ hasText: title }).waitFor(); await m.getByTestId('quick-preview').waitFor();
    // 되돌리기 · 다시 하기로 저장된 모습에 돌아온 편집은 이 기기에 남지 않는다 — 다른 기기 · 다음 방문에 되살리기를 묻지 않는다
    expect(await m.getByText('Some changes from your last visit weren’t saved.').count() === 0, 'an undone-and-redone edit came back as an unsaved draft');
    const overT = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overT <= 1, `the template editor is ${overT}px wider than the phone`);
    const tabs = m.getByRole('navigation', { name: 'Editor sections' }).getByRole('button');
    expect(await tabs.count() === 5, `the phone tab bar has ${await tabs.count()} tabs`);
    for (const h of await tabs.evaluateAll((els) => els.map((e) => Math.min(e.offsetHeight, e.offsetWidth)))) expect(h >= 44, `a phone tab is ${h}px`);
    for (const h of await m.locator('.lf-ed5-top a, .lf-ed5-top button').evaluateAll((els) => els.filter((e) => !e.disabled).map((e) => e.offsetHeight))) expect(h >= 44, `a phone top bar target is ${h}px tall`);
    await tabs.filter({ hasText: 'Format' }).click();
    const sheet = m.getByRole('dialog', { name: 'Format' }); await sheet.waitFor();
    await sheet.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {}))));
    await axe(m, 'phone template format sheet');
    await sheet.getByRole('button', { name: 'Done' }).click();
    await toMode(m, 'Fine-tune'); await m.getByTestId('editor-preview').waitFor();
    const overF = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overF <= 1, `the fine-tune editor is ${overF}px wider than the phone`);
    await axe(m, 'phone fine-tune');
    await shot(m, 'phone-fine');
    await phone.close();

    // 10. 다른 계정은 404
    const other = await b.newContext({ viewport: { width: 1440, height: 900 } }); const q = ready(await other.newPage());
    await q.goto(`${base}/login`); await q.fill('input[name=email]', 'samples@lefa.local'); await q.fill('input[name=password]', 'lefa-demo-1');
    await Promise.all([q.waitForURL((u) => !u.pathname.startsWith('/login')), q.click('button[type=submit]')]);
    for (const tail of ['edit', 'edit?mode=fine', 'quick']) { await q.goto(`${project}/${tail}`); await q.getByText('Page not found').first().waitFor({ timeout: 10000 }); }
    await other.close();

    // 11. 정리: 지우기
    await p.goto(project); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);
    expect(a11y.length === 0, `accessibility:\n${a11y.join('\n')}`);
  },
};
