// Media Lab v2 · Quick Create 빈 곳 (W1C, MEDIA_LAB_V2): 내 작품(E2E Car)으로 프로젝트 → 편집기(Template 모드) →
// 장면 조작은 Fine-tune(더하기 · 복제 · 지우기 · 길이 — Template 모드의 장면 줄은 디자인상 보는 곳), 되돌리기. 크기 글자(Words): 모델에서 잰 값이 미리보기에 → 직접 넣기 · 단위 →
// 비율 16:9로 바꾸면 글자가 안전영역 안 → "Blank" 목적(묻고 장면 하나로) · 되돌리기 → 새로 고쳐도 저장한 모습 → 편집기 Text 패널에서 같은 크기 · 입력 칸.
// axe(다크, 심각 · 치명 0) · 휴대폰 390px(Scenes · Words 시트, 누르는 자리 44px, 가로로 넘치지 않는다). 끝나면 프로젝트를 지운다
import { AxeBuilder } from '@axe-core/playwright';
import { toSource, sourceContinue, phoneRow, phoneTab, TPL_V3 } from '../lib.mjs';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab v2 Quick Create gaps: storyboard add/duplicate/delete/length/camera, size text from the model and typed, text reflow on aspect change, Blank, phone Scenes sheet',
  tags: ['media', 'studio', 'a11y', 'mobile', 'tplmerge'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/82-${n}.png`, fullPage: true }); };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const preview = (page) => page.getByTestId('quick-preview');
    const saved = (page) => page.locator('.lf-mq-save[data-state="saved"]').waitFor({ timeout: 15000 });
    const story = (page) => page.getByTestId('scene-strip');
    const scenes = async (page) => (await story(page).locator('[data-testid="strip-scene"]').evaluateAll((els) => els.map((e) => (e.querySelector('.lf-clamp1')?.textContent ?? '').replace(/^\d+\s*/, '').trim())));
    const total = async (page) => (await page.locator('.lf-mle-transport__time, .lf-mq-transport__time').first().innerText()).split('/')[1].split('·')[0].trim();
    const toEnd = async (page) => { await page.getByRole('slider', { name: 'Position in the video' }).focus(); await page.keyboard.press('End'); };
    // Template 모드 미리보기의 글자 목록, Fine-tune 미리보기는 겹쳐 그린 글자 (편집기 D5 — 한 화면에 둘 중 하나)
    const textsHave = (page, s) => page.waitForFunction((x) => document.querySelector('.lf-mq-preview__texts, [data-testid="editor-preview"]')?.textContent.includes(x), s, { timeout: 8000 });
    /** D5 Make it yours: 접힌 다섯 묶음 — 필요한 묶음을 편다 */
    const unfold = async (page, id) => {
      const g = page.locator(`[data-testid="mi-${id}"]`);
      if ((await g.locator('[data-testid$="-toggle"]').getAttribute('aria-expanded')) !== 'true') await g.locator('[data-testid$="-toggle"]').click();
      return g;
    };

    // 1. 새 프로젝트 (E2E Car · Cinematic Showcase · 9:16 · 20 s) → Quick Create. 템플릿을 고르지 않은 3D 모델 프로젝트의 기본은 Cinematic Assembly(길이는 모델이 정한다)라서, 이 시나리오의 장면 줄 · 20 s가 그대로 맞게 ?template=으로 쇼케이스를 고른다
    await p.goto(`${base}/studio/media/new?template=cinematic-reveal`);
    await toSource(h1(p));
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await sourceContinue(p);
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('radio', { name: '20 s', exact: true }).check({ force: true });
    const title = `E2E Car · W1C ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const quickUrl = `${base}/studio/media/projects/${id}/quick`;
    await p.goto(quickUrl);
    await preview(p).and(p.locator('[data-template="cinematic-reveal"]')).waitFor();
    await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 30000 }); // 모델을 다 불러왔다
    expect(JSON.stringify(await scenes(p)) === JSON.stringify(['Opening', 'Build', 'Reveal']), `storyboard: ${await scenes(p)}`);
    expect(await total(p) === '0:20', `total ${await total(p)}`);

    // 2. 장면 조작은 Fine-tune으로 (D5: Template 모드의 장면 줄은 보는 곳 — 디자인 ED01): 더하기 · 복제 · 지우기 · 길이. 같은 이력(되돌리기 한 단계)
    await p.getByRole('radiogroup', { name: 'Editor mode' }).getByRole('radio', { name: 'Fine-tune' }).click();
    await p.getByTestId('editor-preview').waitFor();
    const tl = p.locator('.lf-mle-tl');
    const lane = tl.getByRole('listbox', { name: 'Scenes' });
    await lane.getByRole('option', { name: /Opening/ }).first().waitFor();
    const laneScene = async () => (await lane.getByRole('option').count());
    await lane.getByRole('option', { name: /Opening/ }).first().click();
    await tl.getByRole('button', { name: 'Duplicate scene' }).click();
    await p.waitForFunction((n) => document.querySelectorAll('.lf-mle-tl__lane[aria-label="Scenes"] [role="option"]').length === n, 4, { timeout: 15000 });
    expect(await laneScene() === 4, `after duplicate: ${await laneScene()}`);
    expect(await total(p) === '0:23', `total after duplicate ${await total(p)}`); // 쇼케이스 첫 장면 3초
    // 복제본 지우기: 고른 장면(Opening copy)을 지운다
    await tl.getByRole('button', { name: 'Duplicate scene' }).waitFor();
    const options = lane.getByRole('option');
    await options.nth(1).click();
    await tl.getByRole('button', { name: 'Delete selected' }).click();
    await p.waitForFunction((n) => document.querySelectorAll('.lf-mle-tl__lane[aria-label="Scenes"] [role="option"]').length === n, 3, { timeout: 15000 });
    // 지운 뒤에도 제목 · 창작자 글자는 마지막 장면에 남는다
    await p.getByTestId('editor-scrub').focus(); await p.keyboard.press('End');
    await textsHave(p, 'E2E Car');
    await tl.getByRole('button', { name: 'Add scene' }).click();
    await p.waitForFunction((n) => document.querySelectorAll('.lf-mle-tl__lane[aria-label="Scenes"] [role="option"]').length === n, 4, { timeout: 15000 });
    // 더한 장면이 골라져 있고, 길이를 줄인다 (장면마다 0.5 s — D5의 길이 칩이 아닌 Inspector)
    const inspector = p.locator('.lf-mle-inspector').getByTestId('panel-scene');
    await lane.getByRole('option', { name: /Scene 4/ }).first().click(); // 고른 장면 뒤에 들어간다 (끝이 아닐 수 있다)
    await inspector.getByLabel('Length').selectOption('5');
    await p.waitForFunction(() => document.querySelector('.lf-mle-transport__time')?.textContent.includes('/ 0:25'), null, { timeout: 15000 });
    await saved(p);
    // 되돌리기: 길이 → 더하기 (이력 하나)
    await p.locator('.lf-ed5-top').getByRole('button', { name: 'Undo' }).click();
    await p.locator('.lf-ed5-top').getByRole('button', { name: 'Undo' }).click();
    await p.waitForFunction((n) => document.querySelectorAll('.lf-mle-tl__lane[aria-label="Scenes"] [role="option"]').length === n, 3);
    expect(await total(p) === '0:20', `total after undo ${await total(p)}`);
    await saved(p);
    // 다시 Template 모드로 (장면 줄에서 이름만 본다)
    await p.getByRole('radiogroup', { name: 'Editor mode' }).getByRole('radio', { name: 'Template' }).click();
    await preview(p).waitFor();
    expect((await scenes(p)).length === 3, `after scene ops: ${await scenes(p)}`);

    // 3. 크기 글자 (ML-019, Make it yours › Words): 모델에서 잰 값 → 켜면 미리보기 끝에 나온다 → 직접 넣기 → 단위 바꾸기
    await unfold(p, 'words');
    const size = p.getByTestId('size-input').first();
    await p.getByRole('switch', { name: 'Size', exact: true }).click({ force: true }); // Ultima의 스위치는 입력이 화면 밖에 있다 — 켜야 크기 칸이 보인다 (D5 Words)
    await size.getByText(/^Measured from the 3D model: .+ cm\. Type it in to change it\.$/).waitFor();
    await toEnd(p); await textsHave(p, ' cm');
    await size.getByLabel('Length (cm)').fill('30');
    await size.getByLabel('Width (cm)').fill('12');
    await size.getByLabel('Height (cm)').fill('8');
    await toEnd(p); await textsHave(p, '30 × 12 × 8 cm');
    await size.getByLabel('Unit').selectOption('mm');
    await toEnd(p); await textsHave(p, '300 × 120 × 80 mm');
    await size.getByText('Typed in: 300 × 120 × 80 mm').waitFor();
    await saved(p);
    await axe(p, 'dark quick · size');

    // 4. 비율 16:9 (ML-023): 미리보기의 모든 글자가 안전영역 상자 안
    await p.getByRole('radiogroup', { name: 'Aspect ratio' }).getByRole('radio', { name: '16:9' }).click(); // Template 모드의 비율은 미리보기 아래 한 곳 (D5)
    await preview(p).waitFor();
    await toEnd(p); await textsHave(p, '300 × 120 × 80 mm');
    const outside = await p.evaluate(() => {
      // 안전영역 선은 9:16에서만 그린다 (Template 모드) — 16:9에서는 미리보기의 data-safe-box(0..1)로 같은 상자를 본다
      const pv = document.querySelector('[data-testid="quick-preview"]'); const pr = pv.getBoundingClientRect();
      const [sx, sy, sw, sh] = pv.getAttribute('data-safe-box').split(',').map(Number);
      const z = { left: pr.left + sx * pr.width, top: pr.top + sy * pr.height, right: pr.left + (sx + sw) * pr.width, bottom: pr.top + (sy + sh) * pr.height };
      return [...document.querySelectorAll('.lf-mq-preview__texts li')].map((li) => li.getBoundingClientRect())
        .filter((r) => r.left < z.left - 1 || r.top < z.top - 1 || r.right > z.right + 1 || r.bottom > z.bottom + 1).length;
    });
    expect(outside === 0, `${outside} text boxes are outside the 16:9 safe zone`);
    await saved(p);

    // 5. 템플릿 갤러리 (결정 1): 묻지 않고 바로 적용 — 글자(크기)는 남는다 → 토스트의 Undo는 그 전 모습 그대로
    await p.getByTestId('tpl-card-cinematic-assembly').click();
    const toast = p.locator('.ult-toast').filter({ hasText: 'Template changed to Cinematic Assembly' });
    await toast.waitFor();
    await preview(p).and(p.locator('[data-template="cinematic-assembly"]')).waitFor();
    await saved(p);
    await toEnd(p); await textsHave(p, '300 × 120 × 80 mm'); // 글자(크기)는 템플릿을 바꿔도 남는다
    await toast.getByRole('button', { name: 'Undo' }).click();
    await preview(p).and(p.locator('[data-template="cinematic-reveal"]')).waitFor();
    await saved(p);

    // 6. 새로 고쳐도 그 모습 (16:9 · 크기 · 장면 셋)
    await p.reload(); await h1(p).filter({ hasText: title }).waitFor();
    await preview(p).and(p.locator('[data-template="cinematic-reveal"]')).waitFor();
    expect((await scenes(p)).length === 3, `after reload: ${await scenes(p)}`);
    await toEnd(p); await textsHave(p, '300 × 120 × 80 mm');

    // 7. 편집기 Text 패널: 같은 크기 글자 · 같은 입력 칸 (빙빙 도는 안내 없이)
    await p.goto(`${base}/studio/media/projects/${id}/edit?mode=fine`); await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
    await p.locator('.lf-mle-inspector').getByRole('tab', { name: 'Text' }).click();
    const panel = p.locator('.lf-mle-inspector').getByTestId('panel-text');
    await panel.getByTestId('text-item').filter({ hasText: '300 × 120 × 80 mm' }).first().click();
    const insp = p.getByTestId('text-inspector');
    await insp.getByText('Typed in for this project. Clear the boxes to use the size from the 3D model.').waitFor();
    await insp.getByTestId('size-input').waitFor();
    expect(!(await insp.innerText()).includes('Pick “Your own words”'), 'the size hint still sends people elsewhere');
    await axe(p, 'dark editor · size text');
    await shot(p, 'editor-size');

    // 8. 휴대폰 390px (MLM02 · EDM): Scenes 줄 → 아래 시트, 누르는 자리 44px, 장면 더하기 · 가로로 넘치지 않는다. Text 줄은 Make it yours › Words 시트
    const storageState = await p.context().storageState();
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(quickUrl); await h1(m).filter({ hasText: title }).waitFor(); await preview(m).waitFor();
    await phoneRow(m, 'Scenes');
    const sheet = m.getByRole('dialog', { name: 'Scenes' }); await sheet.waitFor(); await settle(m);
    await sheet.getByRole('button', { name: /^1\. Opening/ }).click();
    await sheet.getByRole('group', { name: 'Settings for Opening' }).waitFor(); await settle(m);
    for (const h of await sheet.locator('button, select, input').evaluateAll((els) => els.filter((e) => e.offsetParent).map((e) => `${e.getAttribute('aria-label') || e.textContent.trim().slice(0, 20)}:${e.getBoundingClientRect().height}`))) {
      expect(Number(h.split(':').pop()) >= 44, `a target in the Scenes sheet is too small: ${h}`);
    }
    await axe(m, 'phone quick · scenes sheet');
    await shot(m, 'phone-scenes');
    await sheet.getByRole('button', { name: 'Add a scene after this one' }).click();
    await m.waitForFunction(() => document.querySelectorAll('[role="dialog"] [aria-label="Storyboard"] > li').length === 4);
    await sheet.getByRole('button', { name: 'Done' }).click();
    await sheet.waitFor({ state: 'detached' });
    await m.locator('.lf-mq-save[data-state="saved"]').waitFor({ timeout: 15000 });
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 1, `Quick Create is ${over}px wider than the phone`);
    await phoneTab(m, 'Words');
    const tsheet = m.getByRole('dialog', { name: TPL_V3 ? 'Text' : 'Words' }); await tsheet.waitFor(); await settle(m);
    await tsheet.getByTestId('size-input').waitFor();
    for (const h of await tsheet.getByTestId('size-input').locator('input, select').evaluateAll((els) => els.map((e) => (e.closest('.ult-input__control, .ult-select') ?? e).getBoundingClientRect().height)) /* 누르는 칸 = 입력을 감싼 상자 */) expect(h >= 44, `a size box on the phone is ${h}px tall`);
    await phone.close();

    // 9. 정리
    await p.goto(`${base}/studio/media/projects/${id}`); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);

    expect(!a11y.length, `accessibility problems: ${a11y.join(' · ')}`);
  },
};
