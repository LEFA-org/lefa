// Media Lab Quick "Camera" 도크 (편집기 D15 옵션 C, MEDIA_LAB_V2): 내 작품(E2E Car) → Model Tour → Details › Camera › 시작 시점 →
// 오른쪽 칸은 그대로 Make it yours · 시점 편집은 영상 바로 아래 도크 한 줄 (영상과 같은 칸 안) → 영상 크기는 도크가 열릴 때 한 번만 줄고, 안내 · 칩 · 시점 바꾸기로 다시 변하지 않는다 →
// 시작/끝 세그먼트(직접 정한 시점만 점, Auto/Custom 글자 · 썸네일 없음) · 아이콘 단추 셋(이름은 툴팁 · aria-label만, 글자 없음) · Reset은 고른 시점이 직접 정한 것일 때만 · Fit model은 두 번 누르기와 같은 일 ·
// Open in Fine-tune · 한 번만 보이는 조작 안내(첫 끌기 또는 ×로 닫고 이 브라우저에만 기억, localStorage를 못 읽어도 동작) · 디테일 칩 · Esc/Done · axe(다크 · 라이트) ·
// 태블릿 폭(768 · 820 · 1024 · 1280)에서 도크가 넘치지 않음 · 끌어서 연 도크에도 안내가 보임 · 관성 중 단추가 이김 ·
// 폰 390px: 영상 밑 시트(칩이 있어도 영상 430px 이상, 안내는 영상 위에 뜸, 누르는 것 48px, 가로로 넘치지 않음, 시트 높이가 변하지 않음) → 정리
import { AxeBuilder } from '@axe-core/playwright';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab Camera dock: one row under the preview, view dots, three icon buttons, one-time tip, fixed height, phone sheet',
  tags: ['media', 'studio', 'a11y', 'mobile', 'camera', 'dock'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/152-${n}.png` }); };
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
    const panel = (page) => page.getByTestId('camera');
    const dock = (page) => page.getByTestId('camera-editor');
    const view = (page) => page.getByTestId('camera-drag');
    const noTour = async (page) => { const skip = page.getByRole('button', { name: 'Skip tour' }); if (await skip.isVisible().catch(() => false)) await skip.click(); };
    const modelReady = (page) => page.waitForFunction(() => !!document.querySelector('[data-testid="quick-preview"]') && !document.querySelector('.lf-mq-preview__cover'), null, { timeout: 90000 });
    const camera = async (page) => (await preview(page).getAttribute('data-camera'))?.split(',').map(Number) ?? null;
    const dist = (c) => Math.hypot(c[0] - c[3], c[1] - c[4], c[2] - c[5]);
    const still = async (page, ms = 500) => {
      let prev = null; let since = Date.now(); const end = Date.now() + 15000;
      while (Date.now() < end) {
        const c = (await camera(page)).join(',');
        if (c !== prev) { prev = c; since = Date.now(); } else if (Date.now() - since >= ms) return c.split(',').map(Number);
        await page.waitForTimeout(40);
      }
      throw new Error('the camera never settled');
    };
    const drag = async (page, [x0, y0], [x1, y1]) => {
      await page.mouse.move(x0, y0); await page.mouse.down();
      for (let i = 1; i <= 8; i++) { await page.mouse.move(x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * i) / 8); await page.waitForTimeout(25); }
      await page.mouse.up();
    };
    const same = (a, c, msg) => expect(Math.abs(a.width - c.width) <= 1 && Math.abs(a.height - c.height) <= 1 && Math.abs(a.x - c.x) <= 1 && Math.abs(a.y - c.y) <= 1, `${msg}: ${JSON.stringify(a)} → ${JSON.stringify(c)}`);
    /** 도크의 단추 · 칩 · 세그먼트 중 눌리는 것의 크기 */
    const small = (page, min) => dock(page).getByRole('button').evaluateAll((els, m) => els.filter((e) => e.offsetParent).map((e) => [e.getAttribute('data-testid') || e.getAttribute('aria-label') || e.textContent, e.offsetWidth, e.offsetHeight]).filter(([, w, h]) => w < m || h < m), min);

    // 1. 내 작품으로 새 프로젝트 → Model Tour → Details › Camera
    await p.goto(`${base}/studio/media/new`);
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('radio', { name: '20 s', exact: true }).check({ force: true });
    const title = `E2E Car · Dock ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/(edit|check)/, { timeout: 60000 });
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `${base}/studio/media/projects/${id}`;
    await p.goto(`${project}/edit`);
    await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
    await noTour(p); await modelReady(p);
    const card = p.getByTestId('tpl-card-hero-reveal');
    if ((await card.getAttribute('aria-checked')) !== 'true') {
      await card.click(); await p.locator('.ult-toast').filter({ hasText: 'Template changed to Model Tour' }).waitFor({ timeout: 60000 });
      await p.locator('.ult-toast').getByRole('button', { name: 'Close' }).first().click().catch(() => undefined);
      await saved(p);
    }
    const toggle = p.getByTestId('mi-details-toggle');
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
    await panel(p).and(p.locator('[data-state="auto"]')).waitFor({ timeout: 30000 });
    await panel(p).getByRole('group', { name: 'Cut to place the camera for' }).getByRole('button').first().click();
    await p.waitForFunction(() => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === '0');
    // 안내는 이 브라우저에 아직 기억이 없을 때만 — 시작은 늘 안 본 것으로
    await p.evaluate(() => { try { localStorage.removeItem('lefa.media.cameraTip'); } catch { /* 없어도 */ } });
    await p.reload(); await h1(p).filter({ hasText: title }).waitFor(); await noTour(p); await modelReady(p);
    if ((await p.getByTestId('mi-details-toggle').getAttribute('aria-expanded')) !== 'true') await p.getByTestId('mi-details-toggle').click();
    await panel(p).and(p.locator('[data-state="auto"]')).waitFor({ timeout: 30000 });
    await panel(p).getByRole('group', { name: 'Cut to place the camera for' }).getByRole('button').first().click();

    // 2. 열기 전: 도크 없음 → 열면 영상은 한 번 줄고, 오른쪽 칸은 그대로 Make it yours
    expect(await dock(p).count() === 0, 'the dock is on the screen before the camera editor opened');
    const boxBefore = await preview(p).boundingBox();
    await panel(p).getByTestId('camera-start').click();
    await dock(p).waitFor(); await view(p).and(p.locator('[data-editing][data-side="start"]')).waitFor(); await settle(p); await p.waitForTimeout(300);
    const box = await preview(p).boundingBox();
    expect(box.height < boxBefore.height - 40, `the video did not make room for the dock (${boxBefore.height} → ${box.height})`);
    expect(await p.getByTestId('make-it-yours').getAttribute('aria-label') === 'Make it yours', 'the right column is not Make it yours while the camera editor is open');
    expect(await p.getByTestId('camera-back').count() === 0 && await p.locator('.lf-mcv-ed, .lf-mcv-ed__tabs, .lf-mcv-ed__mini').count() === 0, 'the old camera column (back button, tabs, thumbnails) is still there');

    // 3. 도크는 영상 칸 안 영상 바로 아래, 칸 폭 그대로 · 시작/끝 세그먼트 · 아이콘 단추 셋 · Done · 디테일 칩 · 안내
    const wrap = await p.locator('.lf-mq-preview__wrap').boundingBox(); const d = await dock(p).boundingBox();
    expect(await p.locator('.lf-mq-preview__wrap').getByTestId('camera-editor').count() === 1, 'the dock is not inside the preview panel');
    expect(d.y >= box.y + box.height - 1 && d.y + d.height <= wrap.y + wrap.height + 1, `the dock is not under the video (video ends ${box.y + box.height}, dock ${d.y}–${d.y + d.height}, panel ends ${wrap.y + wrap.height})`);
    expect(Math.abs(d.width - (wrap.width - 24)) <= 2, `the dock is not the width of the preview panel (${d.width} in ${wrap.width})`);
    const seg = (sd) => dock(p).getByTestId(`camera-tab-${sd}`);
    expect(await seg('start').getAttribute('aria-pressed') === 'true' && await seg('end').getAttribute('aria-pressed') === 'false', 'Start view is not the pressed one');
    expect(await dock(p).locator('.lf-cdock__dot').count() === 0, 'an Auto cut already has a dot');
    expect(await dock(p).getByTestId('camera-badge').count() === 0 && !/Auto|Custom/.test(await dock(p).innerText()), `the dock still has an Auto/Custom text: ${(await dock(p).innerText()).replace(/\n+/g, ' | ')}`);
    expect(await dock(p).locator('img').count() === 0, 'the dock still has thumbnails');
    for (const [t, name] of [['camera-view-reset', 'Reset to auto'], ['camera-view-fit', 'Fit model'], ['camera-view-finetune', 'Open in Fine-tune']]) {
      const btn = dock(p).getByTestId(t);
      expect(await btn.getAttribute('aria-label') === name && (await btn.innerText()).trim() === '', `${t} has no name, or shows text on the button`);
      expect(await dock(p).getByRole('button', { name, exact: true }).count() === 1, `no button named ${name}`);
    }
    expect(await dock(p).getByTestId('camera-view-reset').isDisabled(), 'Reset to auto is on while nothing was set');
    expect(await dock(p).getByTestId('camera-view-fit').isEnabled() && await dock(p).getByTestId('camera-view-finetune').isEnabled(), 'Fit model or Open in Fine-tune is off');
    expect(await seg('start').evaluate((e) => e === document.activeElement), 'the focus did not go to the picked view when the dock opened');
    expect(await dock(p).getByTestId('camera-done').isVisible(), 'no Done');
    const chips = dock(p).getByRole('group', { name: 'Zoom to a detail' });
    expect(await chips.locator('[data-detail="model"]').getAttribute('aria-pressed') === 'true' && await chips.locator('[data-detail]:not([data-detail="model"])').count() >= 1, 'the detail chips are not there, or Whole model is not the pressed one');
    expect(await dock(p).getByText('Zoom to a detail', { exact: true }).isVisible().catch(() => false) === false, 'the detail chips still have a visible title');
    // 툴팁 (이름은 마우스를 올리면, 꺼진 단추도)
    await dock(p).getByTestId('camera-view-fit').hover();
    await p.getByRole('tooltip').filter({ hasText: 'Fit model' }).waitFor({ timeout: 4000 });
    await dock(p).getByTestId('camera-view-reset').hover();
    await p.getByRole('tooltip').filter({ hasText: 'Reset to auto' }).waitFor({ timeout: 4000 });
    const tooSmall = await small(p, 44);
    expect(!tooSmall.length, `a dock target is smaller than 44px: ${JSON.stringify(tooSmall)}`);
    // 조작 안내 한 줄 (처음이라 켜져 있다)
    const tip = dock(p).getByTestId('camera-tip');
    expect((await tip.innerText()).trim() === 'Drag to turn · Scroll to zoom · Right-drag to move', `tip: ${await tip.innerText()}`);
    expect(await tip.getByRole('button', { name: 'Close' }).count() === 1, 'the tip has no Close button');
    await shot(p, 'open-tip'); await axe(p, 'dark dock · tip on');

    // 4. 영상은 다시 변하지 않는다: 안내가 닫혀도 · 끝 시점으로 바꿔도 · 칩을 눌러도 같은 자리 같은 크기
    const mid = [box.x + box.width / 2, box.y + box.height / 2];
    const c0 = await camera(p);
    await drag(p, mid, [mid[0] + 100, mid[1]]);
    await still(p); await saved(p);
    expect(await dock(p).getByTestId('camera-tip').count() === 0, 'the tip is still on after the first drag');
    same(box, await preview(p).boundingBox(), 'the video changed size when the tip closed');
    same(d, await dock(p).boundingBox(), 'the dock moved when the tip closed');
    // 이 브라우저에만 기억: localStorage에 닫았다고 있고 (계정 데이터가 아니다)
    expect(await p.evaluate(() => localStorage.getItem('lefa.media.cameraTip')) === 'done', 'the closed tip is not remembered in localStorage');

    // 5. 점: 직접 정한 시작 시점에만 · Reset이 켜진다 · 끝 시점은 점 없음 · 글자 배지 없음
    expect(await seg('start').locator('.lf-cdock__dot').count() === 1 && await seg('end').locator('.lf-cdock__dot').count() === 0, 'the dot is not only on the start view');
    expect((await seg('start').getAttribute('aria-label')).includes('Custom'), `the dot has no name for a screen reader: ${await seg('start').getAttribute('aria-label')}`);
    expect(await dock(p).getByTestId('camera-view-reset').isEnabled(), 'Reset to auto is dimmed after the start view was set');
    await shot(p, 'start-set'); await axe(p, 'dark dock · start set');
    // 끝 시점으로: 재생 헤드가 그 프레임으로 가고 Reset은 꺼진다 (이 시점은 Auto) · 칩을 눌러도 영상 크기는 그대로
    await seg('end').click(); await view(p).and(p.locator('[data-side="end"]')).waitFor();
    await p.waitForFunction(() => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') !== '0');
    expect(await dock(p).getByTestId('camera-view-reset').isDisabled(), 'Reset to auto is on for an End view that was not set');
    same(box, await preview(p).boundingBox(), 'the video changed size when the End view was picked');
    const e0 = await still(p);
    await chips.locator('[data-detail]:not([data-detail="model"])').first().click(); await saved(p);
    expect(await chips.locator('[data-detail]:not([data-detail="model"])').first().getAttribute('aria-pressed') === 'true', 'the detail chip is not pressed');
    expect((await still(p)).some((v, i) => Math.abs(v - e0[i]) > 1), 'zooming to a detail did not move the end camera');
    expect(await seg('end').locator('.lf-cdock__dot').count() === 1 && await seg('start').locator('.lf-cdock__dot').count() === 1, 'both views should have a dot now');
    same(box, await preview(p).boundingBox(), 'the video changed size when a detail chip was pressed');
    same(d, await dock(p).boundingBox(), 'the dock moved when a detail chip was pressed');
    // Reset는 고른(끝) 시점만 Auto로 — 점이 끝에서만 사라진다
    await dock(p).getByTestId('camera-view-reset').click(); await saved(p);
    expect(await seg('end').locator('.lf-cdock__dot').count() === 0 && await seg('start').locator('.lf-cdock__dot').count() === 1, 'Reset to auto did not clear only the End view dot');
    expect(await dock(p).getByTestId('camera-view-reset').isDisabled(), 'Reset to auto stays on after it cleared the view');
    await seg('start').click(); await view(p).and(p.locator('[data-side="start"]')).waitFor();
    await p.waitForFunction(() => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === '0');

    // 6. Fit model = 두 번 누르기 · Home과 같은 일 (방향은 그대로, 크기 · 옮김만 맞춘다)
    await p.mouse.move(mid[0], mid[1]); await p.mouse.wheel(0, -300); await still(p);
    await view(p).dblclick({ position: { x: 40, y: 40 } });
    const viaDouble = await still(p);
    await p.mouse.move(mid[0], mid[1]); await p.mouse.wheel(0, -300); await still(p);
    expect(dist(await camera(p)) < dist(viaDouble) * 0.95, 'the wheel did not bring the camera closer before Fit model');
    await dock(p).getByTestId('camera-view-fit').click();
    const viaButton = await still(p); await saved(p);
    expect(viaDouble.every((v, i) => Math.abs(v - viaButton[i]) < 0.6), `the Fit model button and a double-click do not fit to the same place (${viaDouble} / ${viaButton})`);
    // 한 번 누른 것 = 되돌리기 한 단계
    await p.keyboard.press('ControlOrMeta+z'); await still(p);
    expect(dist(await camera(p)) < dist(viaButton) * 0.95, 'one Undo did not take back Fit model');
    await saved(p);

    // 6b. 끌고 놓은 뒤 관성이 남은 동안 단추를 눌러도 단추가 이긴다 (남은 움직임이 다음 프레임에 옛 시점으로 덮어쓰지 않는다 — 포인터 · 키 없이 눌러도: 화면 읽기 · 음성)
    await p.mouse.move(mid[0], mid[1]); await p.mouse.down();
    for (let i = 1; i <= 5; i++) { await p.mouse.move(mid[0] + i * 24, mid[1]); await p.waitForTimeout(16); }
    await p.mouse.up();
    await dock(p).getByTestId('camera-view-fit').evaluate((el) => el.click());
    const fitted = await still(p); await saved(p);
    await view(p).focus(); await p.keyboard.press('Home');
    const homed = await still(p);
    expect(fitted.every((v, i) => Math.abs(v - homed[i]) < 0.6), `Fit model pressed while the drag was still coasting was overwritten by the coasting (${fitted} / ${homed})`);

    // 7. 키보드: 화살표는 그대로 통한다 · Esc = Done (아래 9번)
    await view(p).focus(); await p.keyboard.press('ArrowLeft'); await still(p); await saved(p);
    await p.keyboard.press('Tab'); // 끌기 층 다음은 도크의 단추들 (키보드로도 닿는다)
    expect(await dock(p).evaluate((e) => e.contains(document.activeElement)) || await p.evaluate(() => !!document.activeElement?.closest('.lf-ed5-col, .lf-ed5-center')), 'Tab went nowhere from the camera view');

    // 8. 도크 밖의 일: Open in Fine-tune은 그 컷의 Camera 탭 (마지막에 한다 — 화면이 바뀐다)
    // 9. 안내는 한 번만: 다시 열어도 없다 · 기억을 지우면 다시 보인다 · ×로 닫아도 같다 · localStorage를 못 읽어도 동작한다
    await p.keyboard.press('Escape'); await dock(p).waitFor({ state: 'detached' });
    same(boxBefore, await preview(p).boundingBox(), 'the video did not come back to its size when the camera editor closed');
    await panel(p).getByTestId('camera-start').click(); await dock(p).waitFor();
    expect(await dock(p).getByTestId('camera-tip').count() === 0, 'the tip came back after it was closed');
    await p.keyboard.press('Escape'); await dock(p).waitFor({ state: 'detached' });
    await p.evaluate(() => localStorage.removeItem('lefa.media.cameraTip'));
    await p.reload(); await h1(p).filter({ hasText: title }).waitFor(); await noTour(p); await modelReady(p);
    if ((await p.getByTestId('mi-details-toggle').getAttribute('aria-expanded')) !== 'true') await p.getByTestId('mi-details-toggle').click();
    await panel(p).getByTestId('camera-start').click(); await dock(p).waitFor();
    await dock(p).getByTestId('camera-tip').waitFor();
    const open2 = await preview(p).boundingBox();
    await dock(p).getByTestId('camera-tip-close').click();
    await dock(p).getByTestId('camera-tip').waitFor({ state: 'detached' });
    same(open2, await preview(p).boundingBox(), 'the video changed size when the tip was closed with ×');
    expect(await p.evaluate(() => localStorage.getItem('lefa.media.cameraTip')) === 'done', '× did not remember the closed tip');
    // 오른쪽 칸 Details › Camera는 그대로 — 편집 중에도 열려 있고 Done이면 연 시점으로 포커스
    expect(await panel(p).getByTestId('camera-end').isVisible(), 'Details › Camera went away while the camera editor is open');
    await dock(p).getByTestId('camera-done').click(); await dock(p).waitFor({ state: 'detached' });
    await p.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'camera-start', null, { timeout: 5000 });

    // 9b. 끌어서 도크를 열어도 안내는 보인다 (그 끌기는 세지 않는다) — 열린 뒤 첫 끌기에서 닫힌다
    await p.evaluate(() => localStorage.removeItem('lefa.media.cameraTip'));
    await p.reload(); await h1(p).filter({ hasText: title }).waitFor(); await noTour(p); await modelReady(p);
    expect(await dock(p).count() === 0, 'the dock is open on a fresh load');
    if ((await p.getByTestId('mi-details-toggle').getAttribute('aria-expanded')) !== 'true') await p.getByTestId('mi-details-toggle').click();
    await panel(p).getByRole('group', { name: 'Cut to place the camera for' }).getByRole('button').nth(1).click(); // 글자가 없는 컷 (글자 위를 끌면 글자가 움직인다)
    await p.waitForTimeout(400);
    const fb = await preview(p).boundingBox();
    await drag(p, [fb.x + fb.width * 0.5, fb.y + fb.height * 0.5], [fb.x + fb.width * 0.5 + 90, fb.y + fb.height * 0.5]);
    await dock(p).waitFor(); await still(p);
    await dock(p).getByTestId('camera-tip').waitFor({ timeout: 4000 });
    expect(await p.evaluate(() => localStorage.getItem('lefa.media.cameraTip')) !== 'done', 'opening the dock by dragging already used up the tip');
    const fb2 = await preview(p).boundingBox();
    await drag(p, [fb2.x + fb2.width * 0.5, fb2.y + fb2.height * 0.5], [fb2.x + fb2.width * 0.5 - 60, fb2.y + fb2.height * 0.5]);
    await dock(p).getByTestId('camera-tip').waitFor({ state: 'detached' });
    expect(await p.evaluate(() => localStorage.getItem('lefa.media.cameraTip')) === 'done', 'the first drag in the open dock did not close the tip');
    await p.keyboard.press('Escape'); await dock(p).waitFor({ state: 'detached' });

    // 9c. 좁은 가운데 칸 (태블릿 폭 768 · 820 · iPad 가로 1024, 그리고 1280): 도크의 단추 · 세그먼트 · Done이 도크 밖으로 넘치지 않고 44px 이상, 영상 아래 칸 안에 있다
    if (!(await panel(p).count())) { const tg = p.getByTestId('mi-details-toggle'); if ((await tg.getAttribute('aria-expanded')) !== 'true') await tg.click(); }
    for (const width of [768, 820, 1024, 1280]) {
      await p.setViewportSize({ width, height: 900 }); await p.waitForTimeout(400);
      await panel(p).getByTestId('camera-start').scrollIntoViewIfNeeded().catch(() => undefined);
      await panel(p).getByTestId('camera-start').click(); await dock(p).waitFor(); await settle(p); await p.waitForTimeout(300);
      const dk = await dock(p).boundingBox(); const wr = await p.locator('.lf-mq-preview__wrap').boundingBox(); const vb = await preview(p).boundingBox();
      const parts = await dock(p).locator('.lf-cdock__segs button, .lf-cdock__tools button, .lf-cdock__done').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [e.getAttribute('data-testid') || e.textContent, r.left, r.right, r.width, r.height]; }));
      const out = parts.filter(([, l, r]) => l < dk.x - 1 || r > dk.x + dk.width + 1);
      expect(!out.length, `at ${width}px the dock overflows (${dk.width}px wide): ${JSON.stringify(out)}`);
      expect(await dock(p).evaluate((e) => e.scrollWidth <= e.clientWidth + 1), `at ${width}px the dock is wider than itself`);
      expect(!parts.filter(([, , , w, h]) => w < 44 || h < 44).length, `at ${width}px a dock button is under 44px: ${JSON.stringify(parts.filter(([, , , w, h]) => w < 44 || h < 44))}`);
      expect(dk.x >= wr.x - 1 && dk.x + dk.width <= wr.x + wr.width + 1 && dk.y >= vb.y + vb.height - 1 && dk.y + dk.height <= wr.y + wr.height + 1, `at ${width}px the dock is not inside the preview panel under the video (${JSON.stringify({ dk, wr, vb })})`);
      expect(await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 1, `at ${width}px the page scrolls sideways`);
      if (width === 820) await shot(p, 'tablet-820');
      await p.keyboard.press('Escape'); await dock(p).waitFor({ state: 'detached' });
    }
    await p.setViewportSize({ width: 1440, height: 982 }); await p.waitForTimeout(300);

    // 10. 저장소를 못 읽는 브라우저(비공개 모드 등): 안내는 늘 보이고 닫기도 동작한다 (기억만 못 한다)
    const blocked = await b.newContext({ storageState: await p.context().storageState(), viewport: { width: 1440, height: 982 } });
    await blocked.addInitScript(() => { const bad = () => { throw new DOMException('blocked', 'SecurityError'); }; Object.defineProperty(window, 'localStorage', { get: bad }); });
    const bp = ready(await blocked.newPage());
    const errors = []; bp.on('pageerror', (e) => errors.push(String(e)));
    await bp.goto(`${project}/edit`); await h1(bp).filter({ hasText: title }).waitFor(); await noTour(bp); await modelReady(bp);
    if ((await bp.getByTestId('mi-details-toggle').getAttribute('aria-expanded')) !== 'true') await bp.getByTestId('mi-details-toggle').click();
    await panel(bp).getByTestId('camera-start').click(); await dock(bp).waitFor();
    await dock(bp).getByTestId('camera-tip').waitFor();
    await dock(bp).getByTestId('camera-tip-close').click();
    await dock(bp).getByTestId('camera-tip').waitFor({ state: 'detached' });
    expect(!errors.length, `a blocked localStorage threw: ${errors.join(' | ')}`);
    await blocked.close();

    // 11. 라이트 쿠키: 도크 열린 모습 axe (안내 켠 채)
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 982 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.addInitScript(() => { try { localStorage.removeItem('lefa.media.cameraTip'); } catch { /* 없어도 */ } });
    await l.goto(`${project}/edit`); await h1(l).filter({ hasText: title }).waitFor(); await noTour(l); await modelReady(l);
    const lt = l.getByTestId('mi-details-toggle'); if ((await lt.getAttribute('aria-expanded')) !== 'true') await lt.click();
    await panel(l).getByTestId('camera-start').click(); await dock(l).waitFor(); await dock(l).getByTestId('camera-tip').waitFor();
    expect(!(await small(l, 44)).length, 'a dock target is smaller than 44px in the light theme');
    await shot(l, 'light-tip'); await axe(l, 'light dock · tip on');
    await light.close();
    // 11b. 라이트 쿠키 · 폰: 시트가 열린 모습 axe
    const lightPhone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await lightPhone.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    await lightPhone.addInitScript(() => { try { localStorage.removeItem('lefa.media.cameraTip'); } catch { /* 없어도 */ } });
    const lm = ready(await lightPhone.newPage());
    await lm.goto(`${project}/edit`); await h1(lm).filter({ hasText: title }).waitFor(); await noTour(lm); await modelReady(lm);
    await lm.getByRole('navigation', { name: 'Editor sections' }).getByRole('button').filter({ hasText: 'Format' }).click();
    const lsheet = lm.getByRole('dialog', { name: 'Format' }); await lsheet.waitFor();
    await lsheet.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {}))));
    await panel(lsheet).waitFor({ timeout: 30000 });
    await panel(lsheet).getByRole('group', { name: 'Cut to place the camera for' }).getByRole('button').first().click();
    await panel(lsheet).getByTestId('camera-start').click();
    await dock(lm).waitFor(); await lm.getByTestId('camera-tip').waitFor(); await lsheet.waitFor({ state: 'detached' });
    await shot(lm, 'phone-light-tip'); await axe(lm, 'light phone dock · tip on');
    await lightPhone.close();

    // 12. 폰 390px: Format 시트 → Camera → 시작 시점 → 영상 밑 시트 (한 화면, 누르는 것 48px, 가로로 넘치지 않는다, 칩 · 안내가 나타나도 시트 높이는 그대로)
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await phone.addInitScript(() => { try { localStorage.removeItem('lefa.media.cameraTip'); } catch { /* 없어도 */ } });
    const m = ready(await phone.newPage());
    await m.goto(`${project}/edit`); await h1(m).filter({ hasText: title }).waitFor(); await noTour(m); await modelReady(m);
    await m.getByRole('navigation', { name: 'Editor sections' }).getByRole('button').filter({ hasText: 'Format' }).click();
    const fsheet = m.getByRole('dialog', { name: 'Format' }); await fsheet.waitFor();
    await fsheet.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {}))));
    await panel(fsheet).waitFor({ timeout: 30000 });
    await panel(fsheet).getByRole('group', { name: 'Cut to place the camera for' }).getByRole('button').first().click();
    await panel(fsheet).getByTestId('camera-start').click();
    await dock(m).waitFor(); await m.getByTestId('camera-phone-bar').waitFor(); await view(m).and(m.locator('[data-editing]')).waitFor();
    await fsheet.waitFor({ state: 'detached' }); await settle(m); await m.waitForTimeout(300);
    const pd = await dock(m).boundingBox(); const pv = await preview(m).boundingBox();
    expect(pd.y >= pv.y + pv.height - 1 && pd.y + pd.height <= 844 + 1, `the phone sheet is not under the video and on the screen (video ends ${pv.y + pv.height}, sheet ${pd.y}–${pd.y + pd.height})`);
    expect(Math.abs(pd.width - 390) <= 1, `the phone sheet is not the full width (${pd.width})`);
    expect(pv.height >= 430, `the video on the phone is only ${pv.height}px tall (a cut with detail chips)`);
    expect(await m.locator('.lf-ed5-modebar').count() === 0, 'the Template/Fine-tune bar is still on the phone while the camera is edited');
    expect(await m.locator('.lf-mq-preview__wrap').getByTestId('camera-tip').count() === 1 && await dock(m).getByTestId('camera-tip').count() === 0, 'the phone tip is not floating over the video');
    const phoneSmall = await small(m, 44);
    expect(!phoneSmall.length, `a phone dock target is smaller than 44px: ${JSON.stringify(phoneSmall)}`);
    for (const [n, h, w] of await m.locator('.lf-mcv-phone').getByRole('button').evaluateAll((els) => els.filter((e) => e.offsetParent).map((e) => [e.getAttribute('data-testid') || e.getAttribute('aria-label') || e.textContent, e.offsetHeight, e.offsetWidth]))) expect(h >= 44 && w >= 44, `an Edit camera target (${n}) is ${w}×${h}px on the phone`);
    expect(await dock(m).getByTestId('camera-done').isVisible() && await dock(m).getByTestId('camera-tab-start').isVisible() && await dock(m).getByTestId('camera-view-fit').isVisible(), 'the phone sheet misses Done, the view buttons or Fit model');
    expect((await m.getByTestId('camera-tip').innerText()).trim() === 'Drag to turn · Pinch to zoom · Two fingers to move', `phone tip: ${await m.getByTestId('camera-tip').innerText()}`);
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 1, `the phone editor is ${over}px wider than the phone`);
    await shot(m, 'phone-tip'); await axe(m, 'phone dock · tip on');
    // 한 손가락 끌기 = 돌리기 · 안내가 닫혀도 시트와 영상은 그대로
    const cdp = await m.context().newCDPSession(m);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) });
    const cx = pv.x + pv.width / 2, cy = pv.y + pv.height / 2; const t0 = await camera(m);
    await touch('touchStart', [[cx, cy]]); for (let i = 1; i <= 8; i++) { await touch('touchMove', [[cx - i * 8, cy]]); await m.waitForTimeout(20); } await touch('touchEnd', []);
    await still(m); await saved(m);
    same(pd, await dock(m).boundingBox(), 'the phone sheet moved when the tip closed');
    same(pv, await preview(m).boundingBox(), 'the phone video changed size when the tip closed');
    expect(await m.getByTestId('camera-tip').count() === 0, 'the phone tip is still on after the first drag');
    const t1 = await camera(m);
    expect(t0.some((v, i) => Math.abs(v - t1[i]) > 1), 'a one-finger drag on the phone did not turn the camera');
    expect(await dock(m).getByTestId('camera-tab-start').locator('.lf-cdock__dot').count() === 1, 'the start view has no dot after the drag on the phone');
    await shot(m, 'phone-edited'); await axe(m, 'phone dock · edited');
    await dock(m).getByTestId('camera-done').click();
    await m.getByRole('dialog', { name: 'Format' }).getByTestId('camera').waitFor();
    await phone.close();

    // 13. Open in Fine-tune: 그 컷의 Camera 탭으로 (도크의 세 번째 단추)
    await p.goto(`${project}/edit`); await h1(p).filter({ hasText: title }).waitFor(); await noTour(p); await modelReady(p);
    if ((await p.getByTestId('mi-details-toggle').getAttribute('aria-expanded')) !== 'true') await p.getByTestId('mi-details-toggle').click();
    await panel(p).getByRole('group', { name: 'Cut to place the camera for' }).getByRole('button').first().click();
    await panel(p).getByTestId('camera-start').click(); await dock(p).waitFor();
    await dock(p).getByTestId('camera-view-finetune').click();
    await p.waitForURL((u) => u.searchParams.get('mode') === 'fine', { timeout: 15000 });
    await p.getByTestId('panel-camera').waitFor({ timeout: 15000 });
    expect(await dock(p).count() === 0, 'the dock is still on the screen in Fine-tune');

    // 14. 정리
    await p.goto(project); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);

    expect(!a11y.length, `accessibility:\n${a11y.join('\n')}`);
  },
};
