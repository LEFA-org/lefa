// Media Lab Quick "Camera" (편집기 D10 · CAM01~07 · CAMM01~04, MEDIA_LAB_V2 — "Camera path" D9를 바꿨다): 내 작품(E2E Car) → Model Tour(옛 Hero Reveal) → Template 모드 › Details › Camera.
// Auto(배지 · 컷 그림 줄 · 시작/끝 시점 그림 · 미리보기 "Camera: Auto" · 끌기 안내) → 시작 시점 그림을 눌러 편집 칸(오른쪽 칸 전체) → 숫자로 방향(첫 프레임 카메라가 실제로 돈다) →
// 미리보기 끌기 = 되돌리기 한 단계 → Large · Fill the frame(점유율 문장) → 끝 시점 · 디테일 확대 → 너무 가까이(모델 안) = "Needs a look"(그 컷은 Auto) → Fit model →
// Reset to auto(카메라가 처음 그대로) → 편집 아닐 때 미리보기를 끌면 재생 위치 쪽 시점(뒤 절반 = 끝)으로 편집 시작, 글자 위를 끌면 글자가 움직인다 →
// Open in Fine-tune에서 카메라 키프레임 → Template은 "Keyframes"(잠금) → Use Quick camera. axe(다크 · 라이트 쿠키), 폰 390px(Format 시트 → Edit camera, 44px · 가로 넘침 없음),
// 끝 디테일을 Tour에서 다른 클로즈업으로 바꾸면 Needs a look, 컷 구조가 바뀌면(클로즈업으로 시작) Auto로 돌아간다. 끝나면 프로젝트를 지운다.
import { AxeBuilder } from '@axe-core/playwright';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab Camera: Auto by default, start/end view thumbnails, edit a view by panel or by dragging the preview, size and fill, detail, Needs a look, keyframes lock, phone edit mode',
  tags: ['media', 'studio', 'a11y', 'mobile', 'camera'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/141-${n}.png` }); };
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
    const camera = async (page) => (await preview(page).getAttribute('data-camera'))?.split(',').map(Number) ?? null;
    // data-camera는 0.1mm로 반올림한 글자다 — "-0.0" · 반올림 차이가 있어 숫자로 0.15 안이면 같다고 본다
    const sameCamera = (page, want, timeout = 8000) => page.waitForFunction((w) => {
      const c = document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-camera')?.split(',').map(Number);
      return !!c && c.length === w.length && c.every((v, i) => Math.abs(v - w[i]) <= 0.15);
    }, want, { timeout });
    const azimuth = (c) => (Math.atan2(c[0] - c[3], c[2] - c[5]) * 180) / Math.PI;
    const turned = (a, c) => Math.abs(((azimuth(c) - azimuth(a) + 540) % 360) - 180);
    const panel = (page) => page.getByTestId('camera');
    const badge = (page) => panel(page).getByTestId('camera-badge');
    const editor = (page) => page.getByTestId('camera-editor');
    const sizeLine = (page) => editor(page).getByTestId('camera-size-line');
    const noTour = async (page) => { const skip = page.getByRole('button', { name: 'Skip tour' }); if (await skip.isVisible().catch(() => false)) await skip.click(); };
    const modelReady = (page) => page.waitForFunction(() => !!document.querySelector('[data-testid="quick-preview"]') && !document.querySelector('.lf-mq-preview__cover'), null, { timeout: 90000 });

    // 1. 내 작품으로 새 프로젝트 (Source → Setup → 편집기) → Model Tour (클로즈업 둘) → Details
    await p.goto(`${base}/studio/media/new`);
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('radio', { name: '20 s', exact: true }).check({ force: true });
    const title = `E2E Car · Camera ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/(edit|check)/, { timeout: 60000 });
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `${base}/studio/media/projects/${id}`;
    await p.goto(`${project}/edit`);
    await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
    await noTour(p);
    await modelReady(p);
    const card = p.getByTestId('tpl-card-hero-reveal');
    if ((await card.getAttribute('aria-checked')) !== 'true') {
      await card.click(); await p.locator('.ult-toast').filter({ hasText: 'Template changed to Model Tour' }).waitFor({ timeout: 60000 });
      await p.locator('.ult-toast').getByRole('button', { name: 'Close' }).first().click().catch(() => undefined);
      await saved(p);
    }
    const toggle = p.getByTestId('mi-details-toggle');
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
    await panel(p).and(p.locator('[data-state="auto"]')).waitFor({ timeout: 30000 });

    // 2. Auto (CAM01): 배지 · 컷 그림 줄(장면 수만큼) · 시작/끝 시점이 Auto · 흐린 Reset · 미리보기 칩과 끌기 안내 · Details 안 정면 위 (디테일 칸은 Tour 묶음으로 옮겼다 — 템플릿 통합 B)
    expect((await badge(p).innerText()).trim() === 'Auto', `the badge: ${await badge(p).innerText()}`);
    const cuts = panel(p).getByRole('group', { name: 'Cut to place the camera for' }).getByRole('button');
    expect(await cuts.count() === 6, `cut thumbnails: ${await cuts.count()}`);
    expect((await panel(p).getByTestId('camera-start-line').innerText()).startsWith('Auto'), `start view line: ${await panel(p).getByTestId('camera-start-line').innerText()}`);
    expect((await panel(p).getByTestId('camera-end-line').innerText()).startsWith('Auto'), `end view line: ${await panel(p).getByTestId('camera-end-line').innerText()}`);
    expect(await panel(p).getByTestId('camera-reset').isDisabled(), 'Reset to auto is not dimmed while Auto');
    // 2b. 9:16에서 모델이 안전영역을 넘는 컷(2번 Silhouette)은 안내만 뜬다 — 닫을 수 있고, 구도는 그대로 (Reset 흐림 · Auto 배지 그대로)
    const safeGuide = panel(p).getByTestId('camera-safe-guide');
    await cuts.first().click(); expect(await safeGuide.count() === 0, 'the safe-area guide shows on a cut inside the safe zone');
    await cuts.nth(1).click(); await safeGuide.waitFor();
    expect((await safeGuide.innerText()).includes('This is only a guide'), `guide text: ${await safeGuide.innerText()}`);
    expect((await badge(p).innerText()).trim() === 'Auto' && await panel(p).getByTestId('camera-reset').isDisabled(), 'the safe-area guide changed the camera state');
    await safeGuide.getByTestId('camera-safe-guide-close').click();
    expect(await safeGuide.count() === 0, 'the safe-area guide did not close');
    await cuts.first().click(); await cuts.nth(1).click();
    expect(await safeGuide.count() === 0, 'a closed guide came back when the cut was picked again');
    const yOf = async (loc) => (await loc.boundingBox())?.y ?? -1;
    const details = p.getByTestId('mi-details');
    const ys = [await yOf(p.getByTestId('mi-tour')), await yOf(panel(p)), await yOf(details.getByRole('group', { name: 'Which side is the front?' }))];
    expect(ys[0] >= 0 && ys[0] < ys[1] && ys[1] < ys[2], `Camera is not below the Tour group and above Front: ${ys}`);
    expect(await details.getByTestId('detail-spots').count() === 0, 'Details still has the old Detail spots row');
    await cuts.first().click();
    await p.waitForFunction(() => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === '0');
    const guide = p.getByTestId('camera-guide');
    await guide.and(p.locator('[data-state="auto"]')).waitFor();
    expect((await guide.innerText()).includes('Camera: Auto') && (await guide.innerText()).includes('Drag the preview to place the camera'), `the preview chips: ${await guide.innerText()}`);
    // 시점 그림은 실제 그림 (내보내기와 같은 그리기)
    await panel(p).getByTestId('camera-start').locator('img').waitFor({ timeout: 30000 });
    const before = await camera(p);
    expect(before && before.length === 6, `no camera on the preview: ${before}`);
    await cuts.nth(1).click(); const f2start = Number(await preview(p).getAttribute('data-frame')); const cut2Cam = await camera(p);
    await cuts.first().click(); await p.waitForFunction(() => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === '0');
    await axe(p, 'dark camera · auto');
    await shot(p, 'auto');

    // 3. 시작 시점 그림 → 편집 칸 (CAM02): 오른쪽 칸 전체 · 미리보기 칩 "Editing start view" · 도구 줄 · 거리 눈금
    await panel(p).getByTestId('camera-start').click();
    await editor(p).waitFor();
    expect(await p.getByTestId('make-it-yours').getAttribute('aria-label') === 'Camera', 'the right column did not turn into the Camera editor');
    expect(await editor(p).getByTestId('camera-tab-start').getAttribute('aria-selected') === 'true', 'the Start view tab is not selected');
    await p.getByTestId('camera-stage').waitFor();
    expect((await p.getByTestId('camera-chips').innerText()).includes('Editing start view'), `chips: ${await p.getByTestId('camera-chips').innerText()}`);
    await p.getByTestId('camera-tools').waitFor(); await p.getByTestId('camera-scale').waitFor();
    // 숫자 칸으로 방향 90° (오른쪽): 첫 프레임 카메라가 정면 기준 오른쪽으로 돈다 (자동 저장)
    const angleIn = editor(p).getByTestId('camera-angle-input');
    await angleIn.fill('90'); await angleIn.press('Enter'); await saved(p);
    const right = await camera(p);
    expect(Math.abs(((azimuth(right) - 90 + 540) % 360) - 180) < 2, `the start camera is not at 90° (${azimuth(right).toFixed(1)}°)`);
    expect((await p.getByTestId('camera-chips').innerText()).includes('Angle 90° right'), `chips: ${await p.getByTestId('camera-chips').innerText()}`);
    // 편집 중이어도 다른 컷 · 재생 중에는 고정 자세가 아니라 영상 그대로 (리뷰 #167)
    const scrub = (f) => p.getByRole('slider', { name: 'Position in the video' }).evaluate((el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true }));
    }, f);
    await scrub(f2start);
    await sameCamera(p, cut2Cam);
    await scrub(0);
    await sameCamera(p, right);
    await p.getByRole('button', { name: 'Play', exact: true }).click();
    await p.waitForFunction(() => Number(document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame')) > 10, null, { timeout: 8000 });
    expect((await camera(p)).some((v, i) => Math.abs(v - right[i]) > 0.5), 'while playing, the preview still shows the fixed editing camera');
    expect(await p.locator('.lf-mcv-stage__ring').count() === 0, 'the editing ring stays while playing');
    await p.getByRole('button', { name: 'Pause', exact: true }).click();
    await scrub(0);
    // 슬라이더를 키보드로 세 번 → 떠난 뒤 되돌리기 한 번이면 처음 값 (한 번 고친 것 = 한 단계)
    const angleIn2 = editor(p).getByTestId('camera-angle-input');
    const a90 = Number(await angleIn2.inputValue());
    const angleSlider = editor(p).getByRole('slider', { name: 'Angle' });
    await angleSlider.focus();
    for (let k = 0; k < 3; k++) await angleSlider.press('ArrowRight');
    await saved(p);
    expect(Number(await angleIn2.inputValue()) === a90 + 3, `three ArrowRight presses did not turn the angle by 3° (${a90} → ${await angleIn2.inputValue()})`);
    await p.keyboard.press('Tab');
    await editor(p).getByRole('heading', { level: 2 }).first().focus();
    await p.keyboard.press('ControlOrMeta+z'); await saved(p);
    expect(Number(await angleIn2.inputValue()) === a90, `one Undo after the keyboard change did not go back to ${a90}° (${await angleIn2.inputValue()})`);
    await axe(p, 'dark camera · editor');
    await shot(p, 'edit-start');

    // 4. 미리보기를 끌면 돈다 — 한 번 끈 것은 되돌리기 한 단계
    const box = await preview(p).boundingBox();
    await p.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.45); await p.mouse.down();
    for (let i = 1; i <= 8; i++) { await p.mouse.move(box.x + box.width * 0.5 - i * 12, box.y + box.height * 0.45); await p.waitForTimeout(20); }
    await p.mouse.up(); await saved(p);
    const dragged = await camera(p);
    expect(turned(right, dragged) > 10, `dragging did not turn the camera (${azimuth(right).toFixed(1)}° → ${azimuth(dragged).toFixed(1)}°)`);
    await p.keyboard.press('ControlOrMeta+z'); await saved(p);
    await sameCamera(p, right);

    // 5. 모델 크기: Large · Fill the frame — 가로 · 세로 점유율 문장
    await editor(p).getByRole('group', { name: 'Model size in frame' }).getByRole('button', { name: 'Large' }).click(); await saved(p);
    expect(/the model fills \d+% of the width and \d+% of the height/.test(await sizeLine(p).innerText()), `size line: ${await sizeLine(p).innerText()}`);
    await editor(p).getByTestId('camera-fill').click(); await saved(p);
    const fills = /fills (\d+)% of the width and (\d+)% of the height/.exec(await sizeLine(p).innerText());
    expect(fills && (Number(fills[1]) >= 85 || Number(fills[2]) >= 75), `Fill the frame did not reach the width or height limit: ${await sizeLine(p).innerText()}`);

    // 6. 끝 시점 · 디테일 확대 → 너무 가까이(모델 안) = Needs a look (CAM05), 그 컷은 Auto로 돈다 → Fit model
    await editor(p).getByTestId('camera-tab-end').click();
    await p.waitForFunction(() => document.querySelector('[data-testid="camera-stage"]')?.getAttribute('data-side') === 'end');
    // 디테일을 고르고 아주 가까이(160%) 두면 카메라가 모델 안으로 — 디테일 · 방향 · 높이를 차례로 바꿔 보며 찾는다 (같은 모델이라 늘 같은 데서 찾는다)
    const set = async (testId, v) => { const i = editor(p).getByTestId(testId); await i.fill(String(v)); await i.press('Enter'); await saved(p); };
    const chips = editor(p).getByRole('group', { name: 'Zoom to a detail' }).locator('[data-detail]:not([data-detail="model"])');
    let spotName = null; let inside = false;
    for (let c = 0; c < await chips.count() && !inside; c++) {
      const chip = chips.nth(c); const name = (await chip.innerText()).trim();
      await chip.click(); await saved(p);
      expect((await sizeLine(p).innerText()).startsWith(`Zoomed to ${name}`), `size line: ${await sizeLine(p).innerText()}`);
      spotName = name;
      const a0 = Number(await editor(p).getByTestId('camera-angle-input').inputValue());
      // 화면은 편집마다 바로 바뀐다 — 저장을 기다리지 않고 값을 넣어 보고, 찾으면 저장을 기다린다
      const put = async (testId, v) => { const i = editor(p).getByTestId(testId); await i.fill(String(v)); await i.press('Enter'); };
      await put('camera-distance-input', 160);
      const angles = [...new Set([a0 + 180, a0 + 90, a0 - 90, a0 + 135, a0 - 135, 0, 90, 180, -90].map((a) => Math.round(((a + 540) % 360) - 180)))];
      for (const h of [0, 20, -10, 50, 75]) {
        await put('camera-height-input', h);
        for (const a of angles) {
          await put('camera-angle-input', a);
          if ((await sizeLine(p).innerText()).startsWith('Too close')) { inside = true; break; }
        }
        if (inside) break;
      }
      await saved(p);
    }
    expect(inside, `no detail view at 160% put the camera inside the model: ${await sizeLine(p).innerText()}`);
    // 편집 중 미리보기는 모델 안 자세 그대로 (CAM05) — 칩이 말한다
    expect((await p.getByTestId('camera-chips').innerText()).includes('Inside the model'), `chips: ${await p.getByTestId('camera-chips').innerText()}`);
    await editor(p).getByTestId('camera-done').click();
    await editor(p).waitFor({ state: 'detached' });
    expect((await badge(p).innerText()).trim() === 'Needs a look', `the badge with the camera inside the model: ${await badge(p).innerText()}`);
    expect((await panel(p).getByTestId('camera-note').innerText()).includes('inside the model'), `note: ${await panel(p).getByTestId('camera-note').innerText()}`);
    expect(await panel(p).locator('[data-side="end"][data-tone="error"]').count() === 1, 'the end view card is not marked as the one to fix');
    // 닫으면 연 시점 그림으로 포커스가 돌아온다
    await p.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'camera-end', null, { timeout: 5000 });
    await axe(p, 'dark camera · needs a look');
    await shot(p, 'needs-a-look');
    await panel(p).getByTestId('camera-fit').click(); await saved(p);
    // 끝 시점이 고른 디테일을 Tour에서 다른 클로즈업으로 바꾸면 Needs a look (그 컷은 Auto) → 되돌리면 돌아온다 (템플릿 통합 B — 디테일 칸은 Tour 묶음)
    await p.getByTestId('mi-tour-toggle').click();
    const row = p.getByTestId('tour-body').locator('.lf-tr-slot').filter({ hasText: spotName });
    await row.getByTestId('tour-change').click();
    const picker = p.getByRole('dialog', { name: /^Close-up \d$/ });
    await picker.getByTestId('tour-candidate').and(p.locator(':not([disabled]):not([aria-pressed="true"])')).first().click();
    await picker.waitFor({ state: 'hidden' }); await saved(p);
    await p.getByTestId('mi-details-toggle').click();
    await cuts.first().click();
    expect((await badge(p).innerText()).trim() === 'Needs a look', `the badge with the end detail swapped away: ${await badge(p).innerText()}`);
    expect((await panel(p).getByTestId('camera-note').innerText()).includes('isn’t in the tour anymore'), `note: ${await panel(p).getByTestId('camera-note').innerText()}`);
    await axe(p, 'dark camera · spot gone');
    await shot(p, 'spot-off');
    await p.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z'); await saved(p);
    await cuts.first().click();
    expect((await badge(p).innerText()).trim() === 'Custom', `the badge after fixing: ${await badge(p).innerText()}`);
    expect(await cuts.first().getAttribute('data-mark') === 'set', 'cut 1 has no dot');
    expect((await panel(p).getByTestId('camera-note').innerText()).includes('You placed both views'), `note: ${await panel(p).getByTestId('camera-note').innerText()}`);
    await shot(p, 'custom');

    // 7. Reset to auto: 카메라가 처음 값 그대로
    await panel(p).getByTestId('camera-reset').click(); await saved(p);
    expect((await badge(p).innerText()).trim() === 'Auto', `the badge after reset: ${await badge(p).innerText()}`);
    await cuts.first().click();
    await sameCamera(p, before);

    // 8. 편집 아닐 때 미리보기를 끌면 편집 시작: 재생 위치가 컷 뒤 절반이면 끝 시점. 글자 위를 끌면 글자가 움직이고 카메라 편집은 열리지 않는다
    await cuts.nth(1).click();
    const f2 = Number(await preview(p).getAttribute('data-frame'));
    const sec2 = Number(/· ([\d.]+) s$/.exec((await panel(p).getByTestId('camera-cut-name').innerText()).trim())[1]);
    await p.getByRole('slider', { name: 'Position in the video' }).evaluate((el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true }));
    }, f2 + Math.round(sec2 * 30 * 0.75));
    const at2 = Number(await preview(p).getAttribute('data-frame'));
    expect(at2 - f2 >= (sec2 * 30) / 2, `the playhead is not in the second half of cut 2 (frame ${at2}, cut starts ${f2}, ${sec2} s)`);
    // 칸이 그 사이 바뀌어 미리보기 자리가 움직였을 수 있어 (안전영역 안내가 칸 높이를 바꾼다) 다시 잰다
    const box2 = await preview(p).boundingBox();
    await p.mouse.move(box2.x + box2.width * 0.5, box2.y + box2.height * 0.5); await p.mouse.down();
    for (let i = 1; i <= 6; i++) { await p.mouse.move(box2.x + box2.width * 0.5 + i * 10, box2.y + box2.height * 0.5); await p.waitForTimeout(20); }
    await p.mouse.up();
    await editor(p).waitFor();
    const side = await p.getByTestId('camera-stage').getAttribute('data-side');
    expect(side === 'end', `dragging in the second half of cut 2 opened the ${side} view (frame ${at2}, cut starts ${f2})`);
    await saved(p);
    await editor(p).getByTestId('camera-done').click(); await editor(p).waitFor({ state: 'detached' });
    await panel(p).getByTestId('camera-reset').click(); await saved(p);
    // 글자 위 (제목이 보이는 프레임)
    await cuts.first().click();
    const text = p.getByTestId('quick-text').first();
    if (await text.count()) {
      const tb = await text.boundingBox();
      await p.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2); await p.mouse.down();
      for (let i = 1; i <= 5; i++) { await p.mouse.move(tb.x + tb.width / 2 + i * 4, tb.y + tb.height / 2 + i * 2); await p.waitForTimeout(20); }
      await p.mouse.up();
      expect(await editor(p).count() === 0, 'dragging a text opened the camera editor');
      expect(await p.locator('[data-testid="quick-text"][data-selected]').count() === 1, 'dragging a text did not select it');
      await saved(p);
      await p.keyboard.press('Escape');
      await p.keyboard.press('ControlOrMeta+z'); await saved(p);
    }

    // 9. Fine-tune 키프레임이 이긴다: Open in Fine-tune → 키프레임 더하기 → Template은 Keyframes(잠금) → Use Quick camera
    await panel(p).getByTestId('camera-finetune').click();
    await p.waitForURL((u) => u.searchParams.get('mode') === 'fine', { timeout: 15000 });
    await p.getByTestId('panel-camera').waitFor({ timeout: 15000 });
    const add = p.getByTestId('camera-add-keyframe');
    for (let i = 0; i < 12 && await add.isDisabled(); i++) { await p.locator('body').press('ArrowRight'); }
    await add.click(); await saved(p);
    await p.getByRole('radiogroup', { name: 'Editor mode' }).getByRole('radio', { name: 'Template' }).click();
    await p.waitForURL((u) => !u.searchParams.has('mode'), { timeout: 15000 });
    await modelReady(p);
    if ((await p.getByTestId('mi-details-toggle').getAttribute('aria-expanded')) !== 'true') await p.getByTestId('mi-details-toggle').click();
    await cuts.first().click();
    await panel(p).and(p.locator('[data-cut-state="keyframes"]')).waitFor({ timeout: 20000 });
    expect((await badge(p).innerText()).trim() === 'Keyframes', `the badge with Fine-tune keyframes: ${await badge(p).innerText()}`);
    expect(await panel(p).getByTestId('camera-start').isDisabled(), 'a cut with keyframes can still be edited in Quick');
    expect((await panel(p).getByTestId('camera-start-line').innerText()) === 'Set in Fine-tune', `start line: ${await panel(p).getByTestId('camera-start-line').innerText()}`);
    await axe(p, 'dark camera · keyframes');
    await panel(p).getByTestId('camera-use-quick').click(); await saved(p);
    await panel(p).and(p.locator('[data-cut-state="auto"]')).waitFor();

    // 10. 라이트 쿠키 (편집기는 어둡게 덮는다 — 그래도 axe)
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 982 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(`${project}/edit`); await h1(l).filter({ hasText: title }).waitFor(); await noTour(l); await modelReady(l);
    const lt = l.getByTestId('mi-details-toggle'); if ((await lt.getAttribute('aria-expanded')) !== 'true') await lt.click();
    await panel(l).and(l.locator('[data-state="auto"]')).waitFor({ timeout: 30000 });
    await axe(l, 'light camera');
    await panel(l).getByTestId('camera-start').click(); await editor(l).waitFor();
    await axe(l, 'light camera · editor');
    await light.close();

    // 11. 폰 390px (CAMM01 · CAMM02): Format 시트 안 Details의 Camera → 시점 그림 → Edit camera 모드 (위 미리보기 · 도구, 아래 편집 칸) → Done이면 시트로
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(`${project}/edit`); await h1(m).filter({ hasText: title }).waitFor(); await noTour(m); await modelReady(m);
    await m.getByRole('navigation', { name: 'Editor sections' }).getByRole('button').filter({ hasText: 'Format' }).click();
    const fsheet = m.getByRole('dialog', { name: 'Format' }); await fsheet.waitFor();
    await fsheet.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {}))));
    const mcam = fsheet.getByTestId('camera');
    await mcam.and(m.locator('[data-state="auto"]')).waitFor({ timeout: 30000 });
    for (const [n, h, w] of await mcam.getByRole('button').evaluateAll((els) => els.map((e) => [e.getAttribute('data-testid') || e.getAttribute('aria-label') || e.textContent, e.offsetHeight, e.offsetWidth]))) expect(h >= 44 && w >= 44, `a Camera target (${n}) is ${w}×${h}px on the phone`);
    await axe(m, 'phone camera · sheet');
    await shot(m, 'phone-sheet');
    await mcam.getByRole('group', { name: 'Cut to place the camera for' }).getByRole('button').first().click();
    await mcam.getByTestId('camera-start').click();
    const med = m.getByTestId('camera-editor'); await med.waitFor();
    await fsheet.waitFor({ state: 'detached' });
    await m.getByTestId('camera-phone-bar').waitFor();
    for (const [n, h, w] of await m.locator('.lf-mcv-phone').getByRole('button').evaluateAll((els) => els.filter((e) => e.offsetParent).map((e) => [e.getAttribute('data-testid') || e.getAttribute('aria-label') || e.textContent, e.offsetHeight, e.offsetWidth]))) expect(h >= 44 && w >= 44, `an Edit camera target (${n}) is ${w}×${h}px`);
    for (const [n, h] of await med.locator('.ult-slider__control').evaluateAll((els) => els.map((e, i) => [i, e.offsetHeight]))) expect(h >= 44, `slider ${n} is ${h}px tall on the phone`);
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 1, `the phone editor is ${over}px wider than the phone`);
    // 한 손가락 끌기 = 돌리기
    const mb = await preview(m).boundingBox(); const c0 = await camera(m);
    const cdp = await m.context().newCDPSession(m);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) });
    const cx = mb.x + mb.width / 2, cy = mb.y + mb.height / 2;
    await touch('touchStart', [[cx, cy]]); for (let i = 1; i <= 8; i++) { await touch('touchMove', [[cx - i * 8, cy]]); await m.waitForTimeout(20); } await touch('touchEnd', []);
    await m.locator('.lf-mq-save[data-state="saved"]').waitFor({ timeout: 15000 });
    expect(turned(c0, await camera(m)) > 5, 'a one-finger drag on the phone did not turn the camera');
    await axe(m, 'phone camera · edit');
    await shot(m, 'phone-edit');
    await med.getByTestId('camera-done').click();
    await m.getByRole('dialog', { name: 'Format' }).getByTestId('camera').waitFor();
    await phone.close();

    // 12. 컷 구조 바꾸기: Tour의 "Start with a close-up"(예전 Detail Shorts 자리) → 사람이 고른 카메라는 Auto로
    await p.reload(); await h1(p).filter({ hasText: title }).waitFor(); await noTour(p); await modelReady(p);
    if ((await p.getByTestId('mi-details-toggle').getAttribute('aria-expanded')) !== 'true') await p.getByTestId('mi-details-toggle').click();
    await panel(p).waitFor({ timeout: 30000 });
    await cuts.first().click();
    await panel(p).and(p.locator('[data-cut-state="custom"]')).waitFor({ timeout: 30000 });
    await p.getByTestId('mi-tour-toggle').click();
    await p.getByTestId('tour-first').click({ force: true });
    const toast = p.locator('.ult-toast').filter({ hasText: 'The tour starts with a close-up' }); await toast.waitFor();
    expect((await toast.innerText()).includes('Your camera views went back to Auto.'), `the tour toast: ${await toast.innerText()}`);
    await saved(p);
    await p.getByTestId('mi-details-toggle').click();
    await panel(p).and(p.locator('[data-state="auto"]')).waitFor();

    // 13. 정리
    await p.goto(project); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);

    expect(!a11y.length, `accessibility:\n${a11y.join('\n')}`);
  },
};
