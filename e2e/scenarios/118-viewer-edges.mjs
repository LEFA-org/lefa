import { AxeBuilder } from '@axe-core/playwright';
import { editorTab } from '../lib.mjs';
// 3D 뷰어 보기 옵션 (테두리 Edges · VE01 · VE05 · VM01 + 품질 Quality · R5): 주인이 Studio Showcase에서 방문자용 테두리를 Bold로 저장 → 처음 온 방문자는 Bold로 본다 →
// 도구 줄 View options 단추(키보드: Enter로 열고 화살표로 고르고 Esc로 닫으면 단추로 돌아온다) → 선이 실제로 그려지는지(끔 · 또렷하게 그림이 다르다) →
// 새로 고쳐도 이 기기에서 고른 것이 남는다 → 품질: Tab으로 품질 칸, Standard를 고르면 바로 바뀌고 새로 고쳐도 남는다, Auto는 저장값을 지우고 자동을 따른다, ?quality=가 먼저 →
// 조립 단계 3D에도 단추 → axe(라이트 · 다크, 창을 연 채) → 휴대폰 390px: 아래 시트에 두 칸이 잘리지 않고, 가로 스크롤 없음, 44px
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
export default {
  name: 'view options: the owner sets the first edges, visitors switch Off · Thin · Bold and Auto · Standard · Realistic, and the choices are remembered on their device',
  tags: ['3d', 'viewer', 'edges', 'quality', 'a11y', 'mobile'],
  async run({ p, b, base, state, expect, ready, artifacts }) {
    const id = state.projectUrl.split('/').pop();
    const work = `${base}/projects/${id}?tab=3d`;
    const errors = []; const a11y = [];
    const settle = (q) => q.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
    const watch = (q) => q.on('pageerror', (e) => errors.push(e.message));
    const edgesOf = (q) => q.locator('.lf-stage').first().getAttribute('data-edges');
    const waitEdges = async (q, v) => { for (let i = 0; i < 40 && (await edgesOf(q)) !== v; i++) await q.waitForTimeout(100); expect((await edgesOf(q)) === v, `the viewer draws edges “${await edgesOf(q)}”, expected “${v}”`); };
    const qualityOf = (q) => q.locator('.lf-stage').first().getAttribute('data-quality');
    const openStage = async (q, url = work) => { await q.goto(url, { waitUntil: 'networkidle' }); await q.locator('.lf-stage__meta').waitFor({ timeout: 30000 }); await q.locator('.lf-stage[data-edges]').waitFor({ timeout: 10000 }); };

    // 1. 주인: Showcase › Edges for visitors = Bold (미리보기 표시도 바뀐다) → 저장
    await p.goto(state.projectUrl);
    await editorTab(p, 'Showcase');
    // D31: 3D 모델 구역의 '방문자용 3D 표시' 카드, 테두리 줄을 펼친다
    if (await p.getByRole('radio', { name: '3D model' }).count()) await p.getByRole('radio', { name: '3D model' }).click();
    await p.getByTestId('dr-edges').click();
    const field = p.getByRole('radiogroup', { name: 'Edges for visitors' });
    expect((await field.getByRole('radio', { name: 'Thin' }).getAttribute('aria-checked')) === 'true', 'the owner default does not start at Thin');
    await field.getByRole('radio', { name: 'Bold' }).click();
    await p.locator('.lf-mp__badge').filter({ hasText: 'Preview · Edges Bold' }).waitFor({ timeout: 30000 });
    await p.getByRole('button', { name: 'Save changes' }).click();
    await p.getByText('Changes saved').first().waitFor({ timeout: 10000 });

    // 2. 처음 온 방문자 (저장된 선택 없음, 움직임 줄이기 — 그림을 비교하려고 돌지 않게)
    const vc = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const v = ready(await vc.newPage()); watch(v);
    try {
      await openStage(v);
      await waitEdges(v, 'bold');
      const btn = v.locator('.lf-stage__tools').getByRole('button', { name: 'View options', exact: true });
      const dlg = v.getByRole('dialog', { name: 'View options' });
      await btn.focus(); await v.keyboard.press('Enter');
      await dlg.waitFor({ timeout: 5000 });
      expect((await dlg.innerText()).includes('The creator’s default is Bold.'), 'the note does not name the owner default');
      const radio = (n) => dlg.getByRole('radiogroup', { name: 'Edges', exact: true }).getByRole('radio', { name: n, exact: true });
      const qradio = (n) => dlg.getByRole('radiogroup', { name: 'Quality', exact: true }).getByRole('radio', { name: n, exact: true });
      expect((await radio('Bold').getAttribute('aria-checked')) === 'true', 'Bold is not selected for a fresh visitor');
      expect(await v.evaluate(() => document.activeElement?.getAttribute('role') === 'radio' && document.activeElement?.getAttribute('aria-checked') === 'true'), 'focus did not move to the selected level');
      await v.keyboard.press('ArrowLeft'); await waitEdges(v, 'thin');
      expect((await radio('Thin').getAttribute('aria-checked')) === 'true', 'the arrow key did not select Thin');
      await v.keyboard.press('ArrowLeft'); await waitEdges(v, 'off');
      const canvas = v.locator('.lf-stage__canvas canvas');
      await v.waitForTimeout(400); const off = await canvas.screenshot();
      await v.keyboard.press('ArrowRight'); await v.keyboard.press('ArrowRight'); await waitEdges(v, 'bold');
      await v.waitForTimeout(400); const bold = await canvas.screenshot();
      expect(!off.equals(bold), 'Off and Bold draw the same picture — no lines were drawn');
      await v.keyboard.press('Escape'); await dlg.waitFor({ state: 'detached', timeout: 5000 });
      expect(await v.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'View options'), 'Esc did not return focus to the View options button');
      // Space로도 열고, 눌러서 고른다
      await v.keyboard.press(' '); await dlg.waitFor({ timeout: 5000 });
      await radio('Thin').click(); await waitEdges(v, 'thin');
      expect((await v.evaluate(() => localStorage.getItem('lefa:edges'))) === 'thin', 'the choice was not stored on this device');
      // 새로 고쳐도 이 기기에서 고른 것이 주인 기본값(Bold)보다 먼저
      await openStage(v); await waitEdges(v, 'thin');
      await btn.click(); await dlg.waitFor({ timeout: 5000 });
      expect((await radio('Thin').getAttribute('aria-checked')) === 'true', 'the remembered choice is not selected after reload');
      await v.mouse.click(5, 5); await dlg.waitFor({ state: 'detached', timeout: 5000 }); // 바깥을 누르면 닫힌다

      // 품질 (R5): 처음은 Auto (저장값 없음) — 기기 · 모델로 정한 값을 그리고, 창에 지금 무엇인지 보인다
      const auto = await qualityOf(v);
      expect(auto === 'standard' || auto === 'realistic', `data-quality is “${auto}”`);
      const autoName = auto === 'realistic' ? 'Realistic' : 'Standard';
      await btn.focus(); await v.keyboard.press('Enter'); await dlg.waitFor({ timeout: 5000 });
      expect((await qradio('Auto').getAttribute('aria-checked')) === 'true', 'Auto is not selected when nothing is stored');
      expect((await dlg.getByTestId('quality-note').innerText()).includes(`Now: ${autoName}`), `the Auto note does not say “Now: ${autoName}”`);
      // 키보드: Tab으로 테두리 칸에서 품질 칸(고른 것)으로, 화살표로 Standard
      await v.keyboard.press('Tab');
      expect(await v.evaluate(() => document.activeElement?.getAttribute('role') === 'radio' && document.activeElement?.textContent === 'Auto'), 'Tab did not move from Edges to the selected Quality option');
      await v.keyboard.press('ArrowRight');
      expect((await qualityOf(v)) === 'standard', 'choosing Standard did not change the open viewer at once');
      expect((await qradio('Standard').getAttribute('aria-checked')) === 'true', 'the arrow key did not select Standard');
      expect((await v.evaluate(() => localStorage.getItem('lefa:quality'))) === 'standard', 'Standard was not stored on this device');
      expect((await dlg.getByTestId('quality-note').innerText()).includes('Remembered on this device.'), 'the note does not say the choice is remembered');
      await qradio('Realistic').click();
      expect((await qualityOf(v)) === 'realistic', 'choosing Realistic did not change the open viewer at once');
      await qradio('Standard').click();
      await v.keyboard.press('Escape'); await dlg.waitFor({ state: 'detached', timeout: 5000 });
      // 새로 고쳐도 Standard
      await openStage(v);
      expect((await qualityOf(v)) === 'standard', `after reload the viewer draws “${await qualityOf(v)}”, expected the stored Standard`);
      await btn.click(); await dlg.waitFor({ timeout: 5000 });
      expect((await qradio('Standard').getAttribute('aria-checked')) === 'true', 'the stored quality is not selected after reload');
      // Auto: 저장값을 지우고 다시 자동을 따른다
      await qradio('Auto').click();
      expect((await v.evaluate(() => localStorage.getItem('lefa:quality'))) === null, 'choosing Auto did not remove lefa:quality');
      expect((await qualityOf(v)) === auto, `Auto draws “${await qualityOf(v)}”, expected the automatic “${auto}”`);
      await v.keyboard.press('Escape'); await dlg.waitFor({ state: 'detached', timeout: 5000 });
      // ?quality= (QA)가 저장값보다 먼저
      await v.evaluate(() => localStorage.setItem('lefa:quality', 'standard'));
      await openStage(v, `${work}&quality=realistic`);
      expect((await qualityOf(v)) === 'realistic', `?quality=realistic did not win over the stored Standard (draws “${await qualityOf(v)}”)`);
      await v.evaluate(() => localStorage.removeItem('lefa:quality'));
      // 조립 단계 3D에도 같은 단추 (VE04)
      await v.goto(`${base}/projects/${id}?tab=instructions`, { waitUntil: 'networkidle' });
      const step = v.locator('.lf-stepstage');
      if (await step.count()) {
        await step.locator('.lf-stage__meta').waitFor({ timeout: 30000 });
        expect(await step.getByRole('button', { name: 'View options', exact: true }).count() === 1, 'no View options button on the build step 3D');
        expect((await step.locator('.lf-stage').getAttribute('data-edges')) === 'thin', 'the build step does not follow the remembered choice');
      }
      if (process.env.E2E_SHOTS === '1') await v.screenshot({ path: `${artifacts}/118-step.png` });
    } finally { await vc.close(); }

    // 3. axe: 창을 연 채 다크 · 라이트 (애니메이션이 끝난 뒤)
    for (const theme of ['dark', 'light']) {
      const c = await b.newContext({ viewport: { width: 1440, height: 900 } });
      await c.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
      const q = ready(await c.newPage()); watch(q);
      try {
        await openStage(q);
        await q.locator('.lf-stage__tools').getByRole('button', { name: 'View options', exact: true }).click();
        await q.getByRole('dialog', { name: 'View options' }).waitFor({ timeout: 5000 });
        await settle(q);
        const r = await new AxeBuilder({ page: q }).include('.lf-stage').include('.lf-edges__panel').withTags(['wcag2a', 'wcag2aa']).analyze();
        for (const x of r.violations.filter((y) => y.impact === 'serious' || y.impact === 'critical')) a11y.push(`${theme}: ${x.id} × ${x.nodes.length} (${x.nodes[0]?.target})`);
        if (process.env.E2E_SHOTS === '1') await q.screenshot({ path: `${artifacts}/118-popover-${theme}.png` });
      } finally { await c.close(); }
    }

    // 4. 휴대폰 390px: 아래 시트, 가로 스크롤 없음, 단추 · 줄 44px
    const mc = await b.newContext(PHONE); const m = ready(await mc.newPage()); watch(m);
    try {
      await openStage(m);
      const btn = m.locator('.lf-stage__tools').getByRole('button', { name: 'View options', exact: true });
      const bb = await btn.boundingBox();
      expect(bb && bb.width >= 44 && bb.height >= 44, `the View options button is ${bb?.width}×${bb?.height}px on a phone`);
      await btn.tap();
      const sheet = m.getByRole('dialog', { name: 'View options' });
      await sheet.waitFor({ timeout: 5000 }); await settle(m);
      expect((await sheet.getAttribute('data-sheet')) !== null, 'the phone does not get a bottom sheet');
      for (const n of ['Off', 'Thin', 'Bold', 'Auto', 'Standard', 'Realistic']) { const r = await sheet.getByRole('radio', { name: n, exact: true }).boundingBox(); expect(r && r.height >= 44 && r.width >= 44, `${n} is ${r?.width}×${r?.height}px on a phone`); }
      // 두 칸이 시트 안에 다 들어간다 (잘리거나 안에서 스크롤하지 않는다), 시트는 화면 안
      const fit = await sheet.evaluate((el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, over: el.scrollHeight - el.clientHeight, vh: innerHeight }; });
      expect(fit.over <= 0 && fit.top >= 0 && fit.bottom <= fit.vh + 1, `the phone sheet does not fit: ${JSON.stringify(fit)}`);
      const done = await sheet.getByRole('button', { name: 'Done' }).boundingBox();
      expect(done && done.height >= 44, 'Done is smaller than 44px');
      const wide = await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(wide <= 0, `the phone page scrolls sideways by ${wide}px with the sheet open`);
      if (process.env.E2E_SHOTS === '1') await m.screenshot({ path: `${artifacts}/118-phone-sheet.png` });
      await sheet.getByRole('radio', { name: 'Off', exact: true }).tap(); await waitEdges(m, 'off');
      await sheet.getByRole('radio', { name: 'Realistic', exact: true }).tap();
      expect((await qualityOf(m)) === 'realistic', 'tapping Realistic on a phone did not change the viewer');
      await sheet.getByRole('button', { name: 'Done' }).tap(); await sheet.waitFor({ state: 'detached', timeout: 5000 });
    } finally { await mc.close(); }

    expect(!a11y.length, `axe: ${a11y.join(' | ')}`);
    expect(!errors.length, `page errors: ${errors.slice(0, 3).join(' | ')}`);
  },
};
