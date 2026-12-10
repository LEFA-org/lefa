// Media Lab v2 · Quick Create (D4 MLQ01 · MLQ02 · MLM02, MEDIA_LAB_V2): 내 작품(E2E Car)으로 새 프로젝트 → 개요의 Quick Create →
// 작품 이름을 고치고(자동 저장) → 템플릿 바꾸기 "keep my content"(글자는 남고 미리보기 · 장면이 바뀐다) → 토스트의 Undo → 내가 고른 배경은 템플릿을 바꿔도 남고 Undo로 그대로 → 새로 고쳐도 저장한 모습.
// 다른 계정은 404. axe(다크 · 라이트, 심각 · 치명 0) · 휴대폰 390px: 가로로 넘치지 않고, 편집은 아래 시트 · 44px.
// 꺼진 모습: E2E_MEDIA_V2=0 — Quick 경로는 404. 앞 시나리오(60 · 65)가 만든 프로젝트가 있을 수 있어 개수는 세지 않는다
import { AxeBuilder } from '@axe-core/playwright';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab v2 Quick Create: edit text, change template keeping content, undo, autosave survives reload; phone sheet; others get 404',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, ready, artifacts }) {
    const on = process.env.E2E_MEDIA_V2 !== '0';
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/69-${n}.png`, fullPage: true }); };
    if (!on) {
      await p.goto(`${base}/studio/media/projects/00000000-0000-4000-8000-000000000000/quick`);
      await p.getByText('Page not found').first().waitFor({ timeout: 10000 });
      return;
    }
    const a11y = [];
    const axe = async (page, label) => {
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const preview = (page) => page.getByTestId('quick-preview');
    const saved = (page) => page.locator('.lf-mq-save[data-state="saved"]').waitFor({ timeout: 15000 });
    const texts = (page) => page.locator('.lf-mq-preview__texts').innerText();
    const toEnd = async (page) => { await page.getByRole('slider', { name: 'Position in the video' }).focus(); await page.keyboard.press('End'); };
    const story = (page) => page.getByTestId('scene-strip').innerText();
    /** D5 Make it yours: 접힌 다섯 묶음 — 필요한 묶음을 편다 */
    const unfold = async (page, id) => {
      const g = page.locator(`[data-testid="mi-${id}"]`);
      if ((await g.locator('[data-testid$="-toggle"]').getAttribute('aria-expanded')) !== 'true') await g.locator('[data-testid$="-toggle"]').click();
      return g;
    };

    // 1. 새 프로젝트 (Showcase → Cinematic Reveal) → 개요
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
    const title = `E2E Car · Quick ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/check$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const quickUrl = `${base}/studio/media/projects/${id}/quick`;
    await p.goto(`${base}/studio/media/projects/${id}`);
    await h1(p).filter({ hasText: title }).waitFor();

    // 2. 개요: Quick Create가 첫 버튼 (템플릿으로 시작한 프로젝트)
    const quick = p.getByRole('link', { name: 'Quick Create' });
    expect(await quick.getAttribute('data-variant') === 'primary', 'Quick Create is not the primary action on the overview');
    await quick.click(); await p.waitForURL(new RegExp(`/projects/${id}/edit$`)); // 편집기 한 화면 (D5): Quick Create = Template 모드

    // 3. Quick Create (MLQ01): 화면 전체 · 템플릿 Cinematic Reveal · 3D 미리보기 · 저장됨
    await preview(p).and(p.locator('[data-template="cinematic-reveal"]')).waitFor();
    await h1(p).filter({ hasText: title }).waitFor();
    expect(await p.locator('.lf-studio__nav').count() === 0, 'the Studio sidebar shows on Quick Create');
    // 미리보기 · 재생 막대가 한 화면에 (1440 × 900)
    const tb = await p.getByRole('button', { name: 'Play', exact: true }).boundingBox();
    expect(tb && tb.y + tb.height <= 900, `the play button is off screen (${tb?.y})`);
    await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 30000 }); // 모델을 다 불러왔다
    await p.getByTestId('tpl-card-cinematic-reveal').waitFor();
    expect(await p.getByTestId('tpl-card-cinematic-reveal').getAttribute('aria-checked') === 'true', 'the current template is not marked');
    expect((await story(p)).includes('Orbit') && (await story(p)).includes('Reveal'), `storyboard: ${await story(p)}`);
    expect(await p.getByRole('radiogroup', { name: 'Editor mode' }).getByRole('radio', { name: 'Fine-tune' }).count() === 1, 'no way to the Fine-tune mode');
    // 재생하면 프레임이 움직인다
    await p.getByRole('button', { name: 'Play', exact: true }).click();
    await p.waitForFunction(() => Number(document.querySelector('[data-testid="quick-preview"]').dataset.frame) > 10, null, { timeout: 10000 });
    await p.getByRole('button', { name: 'Pause' }).click();
    await saved(p);
    await axe(p, 'dark quick');
    await shot(p, 'quick');

    // 4. 작품 이름 고치기 (Make it yours › Words) → 미리보기 글자 · 자동 저장
    const myTitle = `Moon Car ${RUN}`;
    await unfold(p, 'words');
    // 재생 헤드를 작품 이름이 아직 안 나온 곳(첫 프레임)에 두고 고쳐도 미리보기가 그 글자 프레임으로 가서 바로 보인다 (끝으로 따로 옮기지 않는다)
    await p.getByRole('slider', { name: 'Position in the video' }).focus(); await p.keyboard.press('Home');
    const frameOf = async () => Number(await preview(p).getAttribute('data-frame'));
    const before = await frameOf();
    await p.getByRole('textbox', { name: 'Work name' }).fill(myTitle);
    await p.waitForFunction((s) => document.querySelector('.lf-mq-preview__texts')?.textContent.includes(s), myTitle, { timeout: 5000 });
    expect(await frameOf() !== before, `the playhead stayed at frame ${before} while the new work name was typed`);
    await saved(p);
    await toEnd(p);
    await p.waitForFunction((s) => document.querySelector('.lf-mq-preview__texts')?.textContent.includes(s), myTitle, { timeout: 5000 });

    // 5. 템플릿 바꾸기 (결정 1): 묻지 않고 바로 적용 — 되돌리기 토스트가 "무엇이 남고 무엇이 바뀌었는지"를 알려 준다
    const shotBefore = await preview(p).screenshot();
    await p.getByTestId('tpl-card-satisfying-build').click();
    const toast = p.locator('.ult-toast').filter({ hasText: 'Template changed to Satisfying Build' });
    await toast.waitFor();
    const said = await toast.innerText();
    expect(/Kept: .+Changed: /.test(said), `the toast does not say what stays: ${said}`);
    await p.waitForTimeout(400); // 토스트가 다 뜬 뒤 (나타나는 동안의 반투명은 대비 검사를 틀리게 한다)
    await axe(p, 'dark template switch');
    await shot(p, 'switch');
    await preview(p).and(p.locator('[data-template="satisfying-build"][data-background="studio_light"]')).waitFor();
    expect((await story(p)).includes('Build') && (await story(p)).includes('Spin') && !(await story(p)).includes('Orbit'), `storyboard after the switch: ${await story(p)}`);
    expect(await p.getByRole('textbox', { name: 'Work name' }).inputValue() === myTitle, 'the work name was lost when switching');
    await toEnd(p);
    await p.waitForFunction((s) => document.querySelector('.lf-mq-preview__texts')?.textContent.includes(s), myTitle, { timeout: 5000 });
    await p.waitForTimeout(300);
    await toEnd(p);
    const shotAfter = await preview(p).screenshot();
    expect(!shotBefore.equals(shotAfter), 'the preview picture did not change with the template');
    await saved(p);

    // 6. 되돌리기 (토스트의 Undo) → Cinematic Reveal, 글자는 그대로 → 저장 → 새로 고쳐도 그 모습
    await toast.getByRole('button', { name: 'Undo' }).click();
    await preview(p).and(p.locator('[data-template="cinematic-reveal"]')).waitFor();
    expect((await story(p)).includes('Orbit'), 'undo did not bring the scenes back');
    await saved(p);

    // 7. 내가 고른 배경은 템플릿을 바꿔도 남는다 → Undo는 그 전 모습 그대로
    await unfold(p, 'look');
    await p.getByRole('radiogroup', { name: 'Background' }).getByRole('radio', { name: 'Warm paper' }).click();
    await preview(p).and(p.locator('[data-template="cinematic-reveal"][data-background="warm_paper"]')).waitFor();
    await saved(p);
    await p.getByTestId('tpl-card-satisfying-build').click();
    await p.locator('.ult-toast').filter({ hasText: 'Template changed to Satisfying Build' }).waitFor();
    await preview(p).and(p.locator('[data-template="satisfying-build"][data-background="warm_paper"]')).waitFor();
    await saved(p);
    await p.locator('.ult-toast').filter({ hasText: 'Template changed to Satisfying Build' }).getByRole('button', { name: 'Undo' }).click();
    await preview(p).and(p.locator('[data-template="cinematic-reveal"][data-background="warm_paper"]')).waitFor();
    expect((await story(p)).includes('Orbit'), 'undo did not bring the scenes back after the second switch');
    await unfold(p, 'words');
    expect(await p.getByRole('textbox', { name: 'Work name' }).inputValue() === myTitle, 'the work name was lost after the second undo');
    await saved(p);
    await p.reload(); await h1(p).filter({ hasText: title }).waitFor();
    await preview(p).and(p.locator('[data-template="cinematic-reveal"][data-background="warm_paper"]')).waitFor();
    await unfold(p, 'words');
    expect(await p.getByRole('textbox', { name: 'Work name' }).inputValue() === myTitle, 'the work name was not saved');
    expect(await p.getByRole('button', { name: 'Undo' }).isDisabled(), 'a fresh page should have nothing to undo');

    // 8. 다른 계정은 열 수 없다 (404)
    const other = await b.newContext({ viewport: { width: 1440, height: 900 } }); const q = ready(await other.newPage());
    await q.goto(`${base}/login`); await q.fill('input[name=email]', 'samples@lefa.local'); await q.fill('input[name=password]', 'lefa-demo-1');
    await Promise.all([q.waitForURL((u) => !u.pathname.startsWith('/login')), q.click('button[type=submit]')]);
    await q.goto(quickUrl); await q.getByText('Page not found').first().waitFor({ timeout: 10000 });
    expect(!(await q.locator('body').innerText()).includes(myTitle), 'another account sees the project');
    await other.close();

    // 9. 라이트 · 휴대폰 390px (MLM02)
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(quickUrl); await h1(l).filter({ hasText: title }).waitFor(); await preview(l).waitFor();
    await axe(l, 'light quick');
    await light.close();
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(quickUrl); await h1(m).filter({ hasText: title }).waitFor(); await preview(m).waitFor();
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 1, `Quick Create is ${over}px wider than the phone`);
    expect(await m.getByRole('link', { name: 'Export' }).isVisible(), 'no Export button on the phone');
    await m.locator('.lf-ed5-tabbar').getByRole('button', { name: 'Format' }).click();
    const sheet = m.getByRole('dialog', { name: 'Format' }); await sheet.waitFor(); await sheet.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {})))); // 열리는 동안 색이 섞여 있다 — 끝난 뒤에 잰다
    const box = await sheet.boundingBox();
    expect(box && box.y + box.height >= 844 - 2, 'the phone editor is not a bottom sheet');
    for (const h of await sheet.getByRole('button').evaluateAll((els) => els.map((e) => e.offsetHeight))) expect(h >= 44, `a target in the sheet is ${h}px tall`);
    await axe(m, 'phone quick sheet');
    await shot(m, 'phone-sheet');
    // 비율은 휴대폰 시트의 모양 칩 (Format), 1:1로 바꾸고 닫는다 (Done)
    await sheet.getByRole('button', { name: /^1:1/ }).click();
    await sheet.getByRole('button', { name: 'Done' }).click();
    await sheet.waitFor({ state: 'detached' });
    await preview(m).and(m.locator('[data-template="cinematic-reveal"]')).waitFor();
    await m.locator('.lf-mq-save[data-state="saved"]').waitFor({ timeout: 15000 });
    const over2 = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over2 <= 1, `Quick Create is ${over2}px wider than the phone after 1:1`);
    await phone.close();

    // 10. 정리: 지우기
    await p.goto(`${base}/studio/media/projects/${id}`); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);

    expect(!a11y.length, `accessibility problems: ${a11y.join(" · ")}`);
  },
};
