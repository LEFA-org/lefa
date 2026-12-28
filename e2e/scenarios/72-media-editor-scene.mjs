// Media Lab v2 편집기 · Scene 패널 · 왼쪽 레일 · 위 막대 (D4 MLE01 · MLM03, MEDIA_LAB_V2): 내 작품(E2E Car)으로 프로젝트 → /edit →
// Scene 패널(이름 · 길이 · 배경 · 템플릿 모습 · 전환 · 이 장면의 안전영역 — 자동 저장, 다시 열어도 남는다) · 레일 Effects · Media ·
// 레일 Templates로 프로젝트 템플릿 바꾸기(확인 대화상자 → 토스트 Undo) · 위 막대 이름 바꾸기(충돌 대화상자 없이 다음 저장) ·
// "Export this frame" → /export?kind=image&frame=<재생 위치> (스틸로 열린다) · 개요가 Advanced(Open editor)를 먼저 · axe(다크 · 라이트) · 휴대폰 390px(넘치지 않음 · 시트의 레일 항목 · 44px)
import { AxeBuilder } from '@axe-core/playwright';
import { toSource, sourceContinue } from '../lib.mjs';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab v2 editor: scene panel, rail templates with undo, rename without a conflict, export this frame, phone',
  tags: ['media', 'studio', 'a11y', 'mobile', 'tplmerge'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return; // 꺼진 모습은 67이 본다
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/72-${n}.png` }); };
    const a11y = [];
    const settle = (page) => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const sideScenes = (page) => page.getByTestId('side-scene');
    const names = async (page) => (await sideScenes(page).allInnerTexts()).map((x) => x.split('\n')[0].replace(/^\d+\.\s*/, '').trim());
    const saved = async (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const scrub = async (page, f) => page.getByTestId('editor-scrub').evaluate((el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true }));
    }, f);
    const conflict = (page) => page.getByRole('dialog', { name: 'This project changed somewhere else' });

    // 1. 프로젝트: 내 작품 E2E Car · Showcase(Cinematic Reveal) · 9:16 · 20 s
    await p.goto(`${base}/studio/media/new`);
    await toSource(h1(p));
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await sourceContinue(p);
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    const title = `E2E Car · Scenes ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `${base}/studio/media/projects/${id}`;
    // 템플릿으로 시작 → 개요는 Quick Create가 먼저
    await p.goto(project); await h1(p).filter({ hasText: title }).waitFor();
    expect(await p.getByRole('link', { name: 'Template', exact: true }).getAttribute('data-variant') === 'primary', 'a template project should open in Quick Create first');

    // 2. 편집기 (MLE01): 레일 · Scene 패널 · 비율
    await p.goto(`${project}/edit?mode=fine`);
    await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
    await saved(p);
    const rail = p.getByRole('navigation', { name: 'Tools' });
    expect(JSON.stringify(await rail.getByRole('button').allInnerTexts()) === JSON.stringify(['Templates', 'Media', 'Scenes', 'Text', 'Audio', 'Elements', 'Effects']), `rail items: ${await rail.getByRole('button').allInnerTexts()}`);
    expect((await p.locator('.lf-mle-scn-aspect').innerText()).includes('9:16'), 'the aspect is not shown in the top bar');
    const panel = p.getByTestId('panel-scene');
    expect(await panel.count() === 1 && !(await panel.getAttribute('data-empty')), 'the Scene panel is still the empty slot');
    await axe(p, 'dark editor');
    await shot(p, 'editor');

    // 3. Scene 패널: 두 번째 장면의 이름 · 길이 · 전환 · 배경 · 템플릿 모습
    await sideScenes(p).nth(1).click();
    await panel.getByLabel('Scene name').fill('Big build');
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="side-scene"]')[1]?.textContent?.includes('Big build'));
    await panel.getByLabel('Length').selectOption('5');
    await p.waitForFunction(() => /0:05/.test(document.querySelectorAll('[data-testid="side-scene"]')[1]?.textContent ?? ''));
    // 전환 고르기 (슬라이스 D): 효과 칩 → 길이 슬라이더 (한도 안의 1 s)
    const chip = (name) => panel.getByTestId('transition-chip').filter({ hasText: new RegExp(`^${name}$`) });
    await chip('Fade').click();
    await panel.getByTestId('transition-length').evaluate((el) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '1'); el.dispatchEvent(new Event('input', { bubbles: true })); });
    await p.waitForFunction(() => document.querySelector('[data-testid="transition-length-value"]')?.textContent === '1 s');
    await panel.getByRole('radio', { name: 'Studio light' }).click();
    expect(await panel.getByRole('radio', { name: 'Studio light' }).getAttribute('aria-checked') === 'true', 'the background swatch did not change');
    // 한 장면만 안전영역 끄기 (보기 설정)
    expect(await p.locator('.lf-mle-preview__safe').count() === 1, 'the safe zone should show by default');
    await panel.getByRole('switch', { name: 'Show the safe zone in this scene' }).uncheck({ force: true });
    await p.waitForFunction(() => document.querySelectorAll('.lf-mle-preview__safe').length === 0);
    await sideScenes(p).first().click();
    await p.waitForFunction(() => document.querySelectorAll('.lf-mle-preview__safe').length === 1);
    await sideScenes(p).nth(1).click();
    // 템플릿 모습 (이 장면만): 배경 · 카메라 · 전환 — 되돌리기 한 단계
    await panel.getByLabel('Template look').selectOption('hero-reveal');
    await panel.getByRole('button', { name: 'Apply', exact: true }).click();
    await p.waitForFunction(() => document.querySelector('[data-testid="panel-scene"] [role="radio"][aria-label="Studio dark"]')?.getAttribute('aria-checked') === 'true'); // Model Tour의 배경 (어두운 스튜디오) — 방금 고른 Studio light에서 바뀐다
    expect(await panel.getByLabel('Template look').inputValue() === 'hero-reveal', 'the template look is not shown as applied');
    await p.getByRole('button', { name: 'Undo' }).first().click();
    await p.waitForFunction(() => document.querySelector('[data-testid="panel-scene"] [role="radio"][aria-label="Studio light"]')?.getAttribute('aria-checked') === 'true');
    await saved(p);
    // 다시 열어도 남는다
    await p.reload(); await h1(p).filter({ hasText: title }).waitFor();
    await sideScenes(p).nth(1).click();
    expect(await panel.getByLabel('Scene name').inputValue() === 'Big build', 'the scene name was not saved');
    expect(await panel.getByLabel('Length').inputValue() === '5', 'the scene length was not saved');
    expect(await chip('Fade').getAttribute('aria-checked') === 'true' && (await panel.getByTestId('transition-length-value').innerText()) === '1 s', 'the transition was not saved');

    // 4. 레일 Effects (장면마다 전환) · Media (모델이 이 장면에)
    await rail.getByRole('button', { name: 'Effects' }).click();
    const fx = p.getByTestId('rail-effect');
    expect(await fx.count() === 2, `expected 2 transitions (scenes 2 and 3), got ${await fx.count()}`);
    await fx.nth(1).selectOption('slide'); await saved(p);
    await rail.getByRole('button', { name: 'Media' }).click();
    const assets = p.getByTestId('rail-asset');
    await assets.first().waitFor();
    expect((await assets.first().innerText()).includes('In this scene'), 'the model should be shown as used by this scene');
    await axe(p, 'dark editor (media drawer)');

    // 5. 레일 Templates: 프로젝트 템플릿 바꾸기 → 바로 적용(결정 1) → 토스트 Undo (글자 · 길이는 그대로)
    await rail.getByRole('button', { name: 'Templates' }).click();
    await p.getByTestId('rail-template').filter({ hasText: 'Assembly Preview' }).click();
    const toast = p.locator('.ult-toast').filter({ hasText: 'Template changed to Assembly Preview' });
    await toast.waitFor();
    const said = await toast.innerText();
    expect(!/Kept:|Changed:|Reset:/.test(said), `the toast says more than the template name (template merge S0): ${said}`);
    await rail.getByRole('button', { name: 'Scenes' }).click();
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="side-scene"]')[0]?.textContent?.includes('Finished model'));
    expect(JSON.stringify(await names(p)) === JSON.stringify(['Finished model', 'Base', 'Build steps', 'Last steps', 'Finished model', 'Ending']), `after the switch: ${await names(p)}`);
    await toast.getByRole('button', { name: 'Undo' }).click();
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="side-scene"]')[1]?.textContent?.includes('Big build'));
    expect(JSON.stringify(await names(p)) === JSON.stringify(['Opening', 'Big build', 'Reveal']), `after undo: ${await names(p)}`);
    // Undo: 템플릿 배경(첫 장면)과 내 배경(둘째 장면) 모두 그 전 그대로
    await sideScenes(p).first().click();
    await p.waitForFunction(() => document.querySelector('[data-testid="panel-scene"] [role="radio"][aria-label="Studio dark"]')?.getAttribute('aria-checked') === 'true');
    await sideScenes(p).nth(1).click();
    await p.waitForFunction(() => document.querySelector('[data-testid="panel-scene"] [role="radio"][aria-label="Studio light"]')?.getAttribute('aria-checked') === 'true');
    await saved(p);

    // 6. 이름 바꾸기 (위 막대 연필): 같은 revision 규칙 — 다음 편집이 충돌 없이 저장된다
    const renamed = `${title} · renamed`;
    await p.getByRole('button', { name: 'Rename' }).click();
    const rn = p.getByRole('dialog', { name: 'Rename project' }); await rn.waitFor();
    await rn.getByLabel('Project name').fill(renamed);
    await rn.getByRole('button', { name: 'Save' }).click();
    await rn.waitFor({ state: 'detached' });
    await h1(p).filter({ hasText: renamed }).waitFor();
    await p.getByRole('button', { name: 'Add scene' }).first().click();
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="side-scene"]').length === 4);
    await saved(p);
    expect(await conflict(p).count() === 0, 'renaming raised an edit conflict');
    await p.reload(); await h1(p).filter({ hasText: renamed }).waitFor();
    expect(await sideScenes(p).count() === 4, 'the edit after renaming was not saved');

    // 7. "Export this frame": 재생 위치의 스틸로 내보내기 화면
    await scrub(p, 200);
    await p.getByTestId('export-menu').click();
    await p.getByRole('menuitem', { name: /Export this frame/ }).click();
    await p.waitForURL((u) => u.pathname === `/studio/media/projects/${id}/edit` && u.searchParams.get('export') === '1' && u.searchParams.get('kind') === 'image' && u.searchParams.get('frame') === '200', { timeout: 15000 });
    await p.getByText('The image is made on this device from the frame you picked in the editor. Nothing is uploaded.').waitFor();

    // 8. 편집기로 열었다 → 개요는 Open editor가 먼저
    await p.goto(project); await h1(p).filter({ hasText: renamed }).waitFor();
    expect(await p.locator('.lf-mproj__actions').getByRole('link', { name: 'Open editor' }).getAttribute('data-variant') === 'primary', 'after opening the Advanced editor the overview should offer it first');

    // 9. 라이트 테마에서도 편집기는 어두운 작업 테마 — axe
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(`${project}/edit?mode=fine`); await h1(l).filter({ hasText: renamed }).waitFor();
    await l.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Templates' }).click();
    await axe(l, 'light editor (templates drawer)');
    await light.close();

    // 10. 휴대폰 390px (MLM03): 넘치지 않는다 · 장면 카드 · 시트의 레일 항목(Templates · Media) · 44px
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(`${project}/edit?mode=fine`, { waitUntil: 'networkidle' }); await h1(m).first().waitFor(); // 편집기 한 화면: 휴대폰 h1도 프로젝트 이름
    const over = async () => m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(await over() <= 1, `the phone editor is ${await over()}px wider than the phone`);
    await m.getByTestId('phone-scene').filter({ hasText: 'Big build' }).click();
    expect(await m.getByTestId('panel-scene').getByLabel('Length').inputValue() === '5', 'the phone scene card does not show the scene length');
    await m.getByRole('button', { name: 'More settings' }).and(m.locator(':not([data-testid="seq-more"])')).click(); // 조립 장면의 "조립 방식" 안에도 같은 이름의 접기 단추(seq-more)가 있다
    const sheet = m.getByRole('dialog', { name: 'Settings' }); await sheet.waitFor();
    expect(JSON.stringify(await sheet.getByRole('tab').allInnerTexts()) === JSON.stringify(['Text', 'Audio', 'Camera', 'Model', 'Templates', 'Media', 'Elements']), `sheet tabs: ${await sheet.getByRole('tab').allInnerTexts()}`);
    await sheet.getByRole('tab', { name: 'Templates' }).click();
    await sheet.getByTestId('rail-template').first().waitFor();
    const small = await m.evaluate(() => [...document.querySelectorAll('.lf-mle-sheet button, .lf-mle-sheet select, .lf-mle-sheet [role="tab"]')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.height < 44 || r.width < 44); }).map((e) => e.getAttribute('aria-label') || e.textContent?.trim()).slice(0, 5));
    expect(!small.length, `targets smaller than 44px in the phone sheet: ${small.join(', ')}`);
    expect(await over() <= 1, 'the phone sheet is wider than the phone');
    await axe(m, 'phone editor (templates sheet)');
    await sheet.getByRole('tab', { name: 'Media' }).click();
    await sheet.getByTestId('rail-asset').first().waitFor();
    await shot(m, 'phone-sheet');
    await m.keyboard.press('Escape'); await sheet.waitFor({ state: 'detached' });
    await axe(m, 'phone editor');
    await phone.close();

    // 11. 정리
    await p.goto(project); await h1(p).first().waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);

    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
