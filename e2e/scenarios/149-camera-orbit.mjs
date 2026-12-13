// Media Lab Quick "Camera" 직접 조작 (three.js OrbitControls의 느낌, MEDIA_LAB_V2): 내 작품(E2E Car) → Model Tour → Details › Camera › 시작 시점 →
// 미리보기에는 수치 · 칩 · 안내문 · 도구 줄 · 거리 눈금이 없다 (시점 도크는 150-camera-dock) → 끌면 모델 둘레를 같은 거리로 돈다(가로 · 세로 같은 속도 · 놓은 뒤 관성) · 바닥 아래로 못 내려간다 →
// 휠 = 확대 · 오른쪽 끌기 · Shift 끌기 = 옮기기 · 두 번 누르기와 Home = 맞추기 · 키보드(화살표 · + − · Shift+화살표) → 한 몸짓(관성까지) = 되돌리기 한 단계 →
// 디테일 시점도 모델 속으로 들어가지 않는다(Needs a look이 되지 않는다) → axe(다크 · 라이트) → 폰 390px(한 손가락 돌리기 · 두 손가락 확대 · 옮기기, 44px, 가로로 넘치지 않음) → 정리
import { AxeBuilder } from '@axe-core/playwright';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab Camera orbit: drag turns the camera around the model at one distance with inertia, wheel zoom, pan, fit, keys, no readouts, phone pinch',
  tags: ['media', 'studio', 'a11y', 'mobile', 'camera', 'orbit'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/149-${n}.png` }); };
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
    const editor = (page) => page.getByTestId('camera-editor');
    const view = (page) => page.getByTestId('camera-drag');
    const noTour = async (page) => { const skip = page.getByRole('button', { name: 'Skip tour' }); if (await skip.isVisible().catch(() => false)) await skip.click(); };
    const modelReady = (page) => page.waitForFunction(() => !!document.querySelector('[data-testid="quick-preview"]') && !document.querySelector('.lf-mq-preview__cover'), null, { timeout: 90000 });

    // 카메라 읽기: data-camera = 위치 3 + 바라보는 점 3 (mm, 0.1 단위)
    const camera = async (page) => (await preview(page).getAttribute('data-camera'))?.split(',').map(Number) ?? null;
    const az = (c) => (Math.atan2(c[0] - c[3], c[2] - c[5]) * 180) / Math.PI;
    const el = (c) => { const d = [c[0] - c[3], c[1] - c[4], c[2] - c[5]]; return (Math.asin(d[1] / Math.hypot(...d)) * 180) / Math.PI; };
    const dist = (c) => Math.hypot(c[0] - c[3], c[1] - c[4], c[2] - c[5]);
    const turn = (a, c) => ((az(c) - az(a) + 540) % 360) - 180;
    /** 카메라가 `ms` 동안 그대로일 때까지 (관성이 멎을 때까지) */
    const still = async (page, ms = 500) => {
      let prev = null; let since = Date.now(); const end = Date.now() + 15000;
      while (Date.now() < end) {
        const c = (await camera(page)).join(',');
        if (c !== prev) { prev = c; since = Date.now(); } else if (Date.now() - since >= ms) return c.split(',').map(Number);
        await page.waitForTimeout(40);
      }
      throw new Error('the camera never settled');
    };
    const modelBox = async (page) => (await preview(page).getAttribute('data-model-box')).split(',').map(Number);
    const centreOf = ([x, y, w, h]) => [x + w / 2, y + h / 2];
    const drag = async (page, [x0, y0], [x1, y1], o = {}) => {
      const steps = o.steps ?? 8;
      if (o.shift) await page.keyboard.down('Shift');
      await page.mouse.move(x0, y0); await page.mouse.down({ button: o.button ?? 'left' });
      for (let i = 1; i <= steps; i++) { await page.mouse.move(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps); await page.waitForTimeout(o.gap ?? 25); }
      await page.mouse.up({ button: o.button ?? 'left' });
      if (o.shift) await page.keyboard.up('Shift');
    };

    // 1. 내 작품으로 새 프로젝트 → Model Tour → Details › Camera → 시작 시점 편집
    await p.goto(`${base}/studio/media/new`);
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('radio', { name: '20 s', exact: true }).check({ force: true });
    const title = `E2E Car · Orbit ${RUN}`;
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
    const cuts = panel(p).getByRole('group', { name: 'Cut to place the camera for' }).getByRole('button');
    await cuts.first().click();
    await p.waitForFunction(() => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === '0');
    await panel(p).getByTestId('camera-start').locator('img').waitFor({ timeout: 30000 });

    // 2. 보기 상태: Auto면 미리보기 위에 아무 이름표도 없다 (Needs a look만 작은 이름표) · Details에는 줄 설명 · 안내문 · "작아 보임" 줄이 없다
    expect(await p.getByTestId('camera-guide').count() === 0, `Auto still shows a pill on the preview: ${await p.getByTestId('camera-guide').allInnerTexts()}`);
    expect(await panel(p).getByTestId('camera-note').count() === 0, `an Auto cut still has a note: ${await panel(p).getByTestId('camera-note').allInnerTexts()}`);
    const panelText = await panel(p).innerText();
    for (const gone of ['whole model', 'Fills', '% of', 'Model looks small', 'safe area', 'Auto frames the model', 'Drag the preview']) expect(!panelText.includes(gone), `the Camera panel still says "${gone}": ${panelText.replace(/\n+/g, ' | ')}`);
    expect(await panel(p).getByTestId('camera-small').count() === 0 && await panel(p).getByTestId('camera-safe-guide').count() === 0, 'a "looks small" / safe-area bar is back');
    await panel(p).getByTestId('camera-start').click();
    await editor(p).waitFor();
    await view(p).and(p.locator('[data-editing][data-side="start"]')).waitFor();

    // 3. 편집 중에도 수치 · 칩 · 안내문 · 도구 줄 · 거리 눈금 · 슬라이더가 없다 — 끌기 층만 (이름 · 키 안내는 화면 읽기용)
    const gone = ['camera-tools', 'camera-scale', 'camera-angle', 'camera-height', 'camera-distance', 'camera-chips', 'camera-fill', 'camera-closer', 'camera-farther', 'camera-size-line'];
    for (const t of gone) expect(await p.getByTestId(t).count() === 0, `${t} is still on the screen`);
    expect(await p.locator('.lf-mcv-pill, .lf-mcv-stage__ring, .lf-mcv-stage__cam, .lf-mcv-stage__hint, .lf-mcv-tools, .lf-mcv-scale').count() === 0, 'a camera chip, ring, hint or tool is on the preview');
    expect(await editor(p).getByRole('slider').count() === 0 && await editor(p).locator('input').count() === 0, 'the camera editor still has sliders or number boxes');
    const editorText = await editor(p).innerText();
    expect(!/[°%]/.test(editorText), `the camera editor still shows a degree or percent readout: ${editorText.replace(/\n+/g, ' | ')}`);
    for (const t of ['Model size in frame', 'Place the camera', 'Fill the frame', 'Closer', 'Farther', 'Angle', 'Height', 'Distance']) expect(!editorText.includes(t), `the camera editor still says "${t}"`);
    // 영상 칸 안의 도크(Start view · Done · 조작 안내)는 150-camera-dock이 본다 — 여기는 영상 위에 수치 · 칩 · 안내문이 없다는 것
    const previewText = await p.locator('.lf-mq-preview').evaluate((el) => { const c = el.cloneNode(true); c.querySelector('.lf-mq-preview__dock')?.remove(); return c.textContent ?? ''; });
    expect(!/[°%]|Drag to|Editing|Angle|Fills/.test(previewText.replace(/Top \d+%|Bottom \d+%/g, '')), `the preview still shows camera text: ${previewText.replace(/\n+/g, ' | ')}`);
    expect(await view(p).getAttribute('role') === 'application' && await view(p).getAttribute('aria-label') === 'Camera view', 'the drag surface has no name for a screen reader');
    const helpId = await view(p).getAttribute('aria-describedby');
    expect((await p.locator(`[id="${helpId}"]`).innerText()).includes('Arrow keys turn the camera'), 'the key help is not linked to the drag surface');
    expect(await p.locator(`[id="${helpId}"]`).evaluate((e) => e.getBoundingClientRect().width <= 1), 'the key help is visible on the screen');
    await shot(p, 'edit');
    await axe(p, 'dark orbit · editing');

    // 4. 끌기 = 모델 둘레를 같은 거리로 돈다 (처음 거리 · 높이 그대로, 방위만 바뀐다). 가로 · 세로 같은 속도, 미리보기 높이만큼 끌면 360°
    const box = await preview(p).boundingBox();
    const mid = [box.x + box.width / 2, box.y + box.height * 0.5];
    const c0 = await camera(p);
    await drag(p, mid, [mid[0] + 100, mid[1]]);
    const c1 = await still(p); await saved(p);
    const turned = turn(c0, c1);
    expect(turned < -20, `dragging right did not turn the model with the hand (${turned.toFixed(1)}°)`);
    expect(Math.abs(turned + (100 * 360) / box.height) < 4, `100px across the ${box.height}px preview turned ${turned.toFixed(1)}°, not ${((100 * 360) / box.height).toFixed(1)}°`);
    expect(Math.abs(dist(c1) / dist(c0) - 1) < 0.01, `the camera distance changed while turning (${dist(c0).toFixed(1)} → ${dist(c1).toFixed(1)} mm)`);
    expect(Math.abs(el(c1) - el(c0)) < 1, `the height changed while turning sideways (${el(c0).toFixed(1)}° → ${el(c1).toFixed(1)}°)`);
    // 세로로 같은 만큼 끌면 높이가 같은 속도로 바뀐다 (위로 올라가는 쪽)
    // (영상 높이에 따라 한계(최대 높이)에 닿지 않게 미리보기 높이의 10%만큼 — 시점 도크가 영상 높이를 줄인다)
    const dy = Math.round(box.height * 0.1);
    await drag(p, mid, [mid[0], mid[1] + dy]);
    const c2 = await still(p);
    expect(Math.abs(el(c2) - el(c1) - (dy * 360) / box.height) < 4, `${dy}px down raised the camera ${(el(c2) - el(c1)).toFixed(1)}°, not as fast as across (${((dy * 360) / box.height).toFixed(1)}°)`);
    expect(Math.abs(dist(c2) / dist(c1) - 1) < 0.01 && Math.abs(turn(c1, c2)) < 1, 'turning up changed the distance or the side');
    // 바닥 아래로 못 내려간다 · 위로도 한계에서 멈춘다 (뒤집히지 않는다)
    await drag(p, mid, [mid[0], mid[1] - 330], { steps: 14 });
    const lo = await still(p);
    expect(el(lo) > -0.5 && el(lo) < 0.5, `pulling past the floor left the camera at ${el(lo).toFixed(1)}°`);
    await drag(p, mid, [mid[0], mid[1] + 330], { steps: 14 }); await drag(p, mid, [mid[0], mid[1] + 300], { steps: 12 });
    const hi = await still(p);
    expect(el(hi) > 60 && el(hi) <= 80.5, `pulling past the top left the camera at ${el(hi).toFixed(1)}°`);
    expect(Math.abs(dist(hi) / dist(c0) - 1) < 0.01 && Math.abs(turn(c1, hi)) < 1, 'turning to the limits changed the distance or flipped the side');
    await saved(p);

    // 5. 놓은 뒤에도 움직임이 이어지다 멎는다 (관성). 빠르게 끌어 놓으면 놓은 자리보다 더 간다
    await p.keyboard.press('Home'); await still(p);
    const k0 = await camera(p);
    await p.mouse.move(mid[0], mid[1]); await p.mouse.down();
    for (let i = 1; i <= 5; i++) { await p.mouse.move(mid[0] + i * 24, mid[1]); await p.waitForTimeout(16); }
    await p.mouse.up();
    const atUp = await camera(p);
    const final = await still(p);
    expect(Math.abs(turn(k0, final)) - Math.abs(turn(k0, atUp)) > 2, `the camera did not keep turning after the mouse was released (${turn(k0, atUp).toFixed(1)}° at release, ${turn(k0, final).toFixed(1)}° at rest)`);
    await saved(p);

    // 6. 한 번 끈 것(관성까지) = 되돌리기 한 단계
    const before = await still(p);
    await drag(p, mid, [mid[0] - 90, mid[1]]);
    await still(p); await saved(p);
    expect(Math.abs(turn(before, await camera(p))) > 10, 'the drag did not turn the camera');
    await p.keyboard.press('ControlOrMeta+z');
    await still(p);
    expect(Math.abs(turn(before, await camera(p))) < 0.5 && Math.abs(dist(await camera(p)) / dist(before) - 1) < 0.005, `one Undo did not take back the whole drag and its coasting (${turn(before, await camera(p)).toFixed(1)}° left)`);
    await saved(p);

    // 7. 휠 = 확대: 위로 굴리면 가까이 (100px = ×0.95), 모델은 화면 가운데에 머문다 (커서 자리가 아니라 모델 쪽으로). 한 번에 굴린 것은 한 단계
    const w0 = await still(p); const b0 = centreOf(await modelBox(p));
    await p.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.2);
    await p.mouse.wheel(0, -200);
    const w1 = await still(p); const b1 = centreOf(await modelBox(p));
    expect(Math.abs(dist(w1) / dist(w0) - 0.95 ** 2) < 0.01, `a wheel of -200px changed the distance by ×${(dist(w1) / dist(w0)).toFixed(3)}, not ×${(0.95 ** 2).toFixed(3)}`);
    expect(Math.abs(b1[0] - b0[0]) < 0.03 && Math.abs(b1[1] - b0[1]) < 0.03, `the wheel moved the model on the screen (${b0.map((v) => v.toFixed(2))} → ${b1.map((v) => v.toFixed(2))})`);
    await p.mouse.wheel(0, 300);
    const w2 = await still(p);
    expect(Math.abs(dist(w2) / dist(w1) - 0.95 ** -3) < 0.015, `a wheel of +300px changed the distance by ×${(dist(w2) / dist(w1)).toFixed(3)}`);
    await saved(p);
    await p.keyboard.press('ControlOrMeta+z'); await still(p);
    expect(Math.abs(dist(await camera(p)) / dist(w1) - 1) < 0.01, 'Undo after the second wheel did not go back to the first one');
    await p.keyboard.press('ControlOrMeta+z'); await still(p);
    expect(Math.abs(dist(await camera(p)) / dist(w0) - 1) < 0.01, 'a second Undo did not go back to before the wheel');
    await saved(p);

    // 8. 옮기기: 오른쪽 끌기 · Shift + 끌기 = 모델이 손을 따라온다 (거리 · 방향은 그대로). 컨텍스트 메뉴가 뜨지 않는다.
    //    모델이 화면 가장자리까지 가면 멈추니, 여유가 더 있는 쪽으로 끈다
    const p0 = await still(p); const bx0 = await modelBox(p); const m0 = centreOf(bx0);
    const roomR = 0.98 - (bx0[0] + bx0[2]), roomL = bx0[0] - 0.02;
    const sign = roomR >= roomL ? 1 : -1; const px = Math.max(20, Math.min(60, Math.floor(0.8 * Math.max(roomR, roomL) * box.width)));
    await drag(p, mid, [mid[0] + sign * px, mid[1]], { button: 'right' });
    await still(p);
    const m1 = centreOf(await modelBox(p));
    expect(Math.abs(m1[0] - m0[0] - (sign * px) / box.width) < 0.03, `a right-drag of ${sign * px}px moved the model ${(m1[0] - m0[0]).toFixed(3)} of the width, not ${((sign * px) / box.width).toFixed(3)}`);
    expect(Math.abs(m1[1] - m0[1]) < 0.02, 'a sideways right-drag moved the model up or down');
    expect(Math.abs(dist(await camera(p)) / dist(p0) - 1) < 0.02, 'panning changed the camera distance');
    expect(await p.locator('[role="menu"]').count() === 0, 'the right button opened a menu');
    await drag(p, mid, [mid[0] - sign * px, mid[1]], { shift: true });
    await still(p);
    const m2 = centreOf(await modelBox(p));
    expect(Math.abs(m2[0] - m0[0]) < 0.03, `Shift+drag did not move the model back (${m0[0].toFixed(3)} → ${m2[0].toFixed(3)})`);
    await saved(p);
    // 모델이 화면에 들어갈 크기면 끌어도 화면 밖으로 나가지 않는다
    await drag(p, mid, [mid[0] + 330, mid[1]], { button: 'right', steps: 12 });
    await still(p);
    const edge = await modelBox(p);
    expect(edge[0] + edge[2] <= 1.001 && edge[0] >= -0.001, `a long right-drag took the model off the screen (${edge.map((v) => v.toFixed(2))})`);
    await saved(p);

    // 9. 맞추기: 두 번 누르기 · Home이 같은 자리로 (방향은 그대로, 크기 · 옮김만 맞춘다)
    await view(p).dblclick({ position: { x: 40, y: 40 } });
    const f1 = await still(p);
    await drag(p, mid, [mid[0] + 70, mid[1]], { button: 'right' }); await p.mouse.wheel(0, -300); await still(p);
    await view(p).focus(); await p.keyboard.press('Home');
    const f2 = await still(p);
    expect(f1.every((v, i) => Math.abs(v - f2[i]) < 0.6), `Home and a double-click do not fit to the same place (${f1} / ${f2})`);
    await saved(p);

    // 10. 키보드: 화살표 = 돌리기 (한 번 5°) — 이어서 누른 것은 되돌리기 한 단계, Ctrl+Z 같은 다른 곳 단축키는 그대로 통한다. + − = 확대, Shift + 화살표 = 옮기기
    const q0 = await still(p);
    await view(p).focus();
    for (let i = 0; i < 3; i++) await p.keyboard.press('ArrowLeft');
    const q1 = await still(p);
    expect(Math.abs(turn(q0, q1) - 15) < 1.5, `three ArrowLeft presses turned the camera ${turn(q0, q1).toFixed(1)}°, not 15°`);
    expect(Math.abs(dist(q1) / dist(q0) - 1) < 0.01, 'the arrow keys changed the camera distance');
    await saved(p);
    await p.keyboard.press('ControlOrMeta+z');
    const q3 = await still(p);
    expect(Math.abs(turn(q0, q3)) < 1 && Math.abs(dist(q3) / dist(q0) - 1) < 0.01, `one Undo did not take back the three key presses (${turn(q0, q3).toFixed(1)}° left)`);
    await saved(p); await view(p).focus();
    await p.keyboard.press('-'); const q2 = await still(p);
    expect(Math.abs(dist(q2) / dist(q3) - 1 / 0.85) < 0.015, `- changed the distance by ×${(dist(q2) / dist(q3)).toFixed(3)}, not ×${(1 / 0.85).toFixed(3)}`);
    await p.keyboard.press('-'); const q2c = await still(p);
    await p.keyboard.press('+'); const q2b = await still(p);
    expect(Math.abs(dist(q2b) / dist(q2c) - 0.85) < 0.015, `+ changed the distance by ×${(dist(q2b) / dist(q2c)).toFixed(3)}, not ×0.85`);
    const qm = centreOf(await modelBox(p));
    await p.keyboard.press('Shift+ArrowRight'); await p.keyboard.press('Shift+ArrowRight'); await still(p);
    expect(centreOf(await modelBox(p))[0] > qm[0] + 0.04, `two Shift+ArrowRight presses did not move the model to the right (${qm[0].toFixed(3)} → ${centreOf(await modelBox(p))[0].toFixed(3)})`);
    await saved(p);

    // 11. Start · End: 끝 시점은 따로 — 편집 칸의 탭, Reset to auto는 그 시점만
    await editor(p).getByTestId('camera-tab-end').click();
    await view(p).and(p.locator('[data-side="end"]')).waitFor();
    await p.waitForFunction(() => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') !== '0');
    const e0 = await still(p);
    await drag(p, mid, [mid[0] + 80, mid[1] - 30]);
    const e1 = await still(p); await saved(p);
    expect(Math.abs(turn(e0, e1)) > 10, 'dragging the end view did not turn it');
    await editor(p).getByTestId('camera-view-reset').click();
    const e2 = await still(p); await saved(p);
    expect(e2.every((v, i) => Math.abs(v - e0[i]) < 0.6), 'Reset to auto did not bring the end view back');
    await editor(p).getByTestId('camera-tab-start').click();
    await view(p).and(p.locator('[data-side="start"]')).waitFor();
    expect(await editor(p).getByTestId('camera-view-reset').isEnabled(), 'the start view lost what was placed when the end view was reset');

    // 12. 디테일 시점도 모델 속으로 들어가지 않는다: 디테일로 확대한 뒤 사방으로 돌리고 가까이 가도 Done 뒤 배지는 Custom (Needs a look이 아니다)
    const chips = editor(p).getByRole('group', { name: 'Zoom to a detail' }).locator('[data-detail]:not([data-detail="model"])');
    expect(await chips.count() >= 1, 'the cut has no detail to zoom to');
    await chips.first().click(); await still(p); await saved(p);
    for (const [dx, dy] of [[260, 0], [-330, 0], [0, 200], [300, -120], [-260, 80]]) { await drag(p, mid, [mid[0] + dx, mid[1] + dy], { steps: 12 }); await p.mouse.wheel(0, -400); await still(p); }
    await saved(p);
    await shot(p, 'detail');
    await editor(p).getByTestId('camera-done').click();
    await editor(p).waitFor({ state: 'detached' });
    expect((await panel(p).getByTestId('camera-badge').innerText()).trim() === 'Custom', `orbiting a detail ended in "${await panel(p).getByTestId('camera-badge').innerText()}"`);
    expect(await panel(p).getByTestId('camera-note').count() === 0, `a note is on the Camera panel: ${await panel(p).getByTestId('camera-note').allInnerTexts()}`);
    await shot(p, 'panel');
    await axe(p, 'dark orbit · panel');

    // 13. 라이트 쿠키: 편집 중 axe (편집기는 어둡게 덮는다 — 그래도)
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 982 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(`${project}/edit`); await h1(l).filter({ hasText: title }).waitFor(); await noTour(l); await modelReady(l);
    const lt = l.getByTestId('mi-details-toggle'); if ((await lt.getAttribute('aria-expanded')) !== 'true') await lt.click();
    await panel(l).getByTestId('camera-start').click(); await editor(l).waitFor(); await view(l).and(l.locator('[data-editing]')).waitFor();
    await axe(l, 'light orbit · editing');
    await light.close();

    // 14. 폰 390px: Format 시트 → Camera → 시작 시점 → Edit camera (미리보기 + 편집 칸). 한 손가락 = 돌리기, 두 손가락 = 확대 · 옮기기, 도구 줄 · 눈금 없음, 누르는 것 44px, 가로로 넘치지 않는다
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(`${project}/edit`); await h1(m).filter({ hasText: title }).waitFor(); await noTour(m); await modelReady(m);
    await m.getByRole('navigation', { name: 'Editor sections' }).getByRole('button').filter({ hasText: 'Format' }).click();
    const fsheet = m.getByRole('dialog', { name: 'Format' }); await fsheet.waitFor();
    await fsheet.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {}))));
    await panel(fsheet).waitFor({ timeout: 30000 });
    await panel(fsheet).getByRole('group', { name: 'Cut to place the camera for' }).getByRole('button').first().click();
    await panel(fsheet).getByTestId('camera-start').click();
    await editor(m).waitFor(); await m.getByTestId('camera-phone-bar').waitFor(); await view(m).and(m.locator('[data-editing]')).waitFor();
    await fsheet.waitFor({ state: 'detached' });
    for (const t of gone) expect(await m.getByTestId(t).count() === 0, `${t} is on the phone screen`);
    expect(await m.locator('.lf-mcv-pill, .lf-mcv-stage__hint, .lf-mcv-tools, .lf-mcv-scale').count() === 0, 'a chip, hint or tool is on the phone preview');
    for (const [n, h, w] of await m.locator('.lf-mcv-phone').getByRole('button').evaluateAll((els) => els.filter((e) => e.offsetParent).map((e) => [e.getAttribute('data-testid') || e.getAttribute('aria-label') || e.textContent, e.offsetHeight, e.offsetWidth]))) expect(h >= 44 && w >= 44, `an Edit camera target (${n}) is ${w}×${h}px on the phone`);
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 1, `the phone editor is ${over}px wider than the phone`);
    const mb = await preview(m).boundingBox(); const cdp = await m.context().newCDPSession(m);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) });
    const cx = mb.x + mb.width / 2, cy = mb.y + mb.height / 2;
    const t0 = await camera(m);
    await touch('touchStart', [[cx, cy]]); for (let i = 1; i <= 8; i++) { await touch('touchMove', [[cx - i * 10, cy]]); await m.waitForTimeout(20); } await touch('touchEnd', []);
    const t1 = await still(m); await saved(m);
    expect(turn(t0, t1) > 20, `a one-finger swipe left turned the camera ${turn(t0, t1).toFixed(1)}°`);
    expect(Math.abs(dist(t1) / dist(t0) - 1) < 0.01, 'a one-finger swipe changed the camera distance');
    // 두 손가락을 벌리면 가까이, 오므리면 멀리
    await touch('touchStart', [[cx - 30, cy], [cx + 30, cy]]);
    for (let i = 1; i <= 8; i++) { await touch('touchMove', [[cx - 30 - i * 8, cy], [cx + 30 + i * 8, cy]]); await m.waitForTimeout(20); }
    await touch('touchEnd', []);
    const t2 = await still(m);
    expect(dist(t2) / dist(t1) < 0.7, `spreading two fingers changed the distance by ×${(dist(t2) / dist(t1)).toFixed(2)}`);
    expect(Math.abs(turn(t1, t2)) < 1.5, 'pinching turned the camera');
    // (폰 영상은 시점 도크 때문에 좁다 — 손가락은 영상 안에서 시작한다)
    const hw = Math.floor(mb.width / 2) - 10; const closing = (hw - 10) / 8;
    await touch('touchStart', [[cx - hw, cy], [cx + hw, cy]]);
    for (let i = 1; i <= 8; i++) { await touch('touchMove', [[cx - hw + i * closing, cy], [cx + hw - i * closing, cy]]); await m.waitForTimeout(20); }
    await touch('touchEnd', []);
    const t3 = await still(m);
    expect(dist(t3) / dist(t2) > 1.4, `pinching two fingers closer changed the distance by ×${(dist(t3) / dist(t2)).toFixed(2)}`);
    // 두 손가락을 함께 옮기면 모델이 따라온다
    const tm0 = centreOf(await modelBox(m));
    await touch('touchStart', [[cx - 30, cy], [cx + 30, cy]]);
    for (let i = 1; i <= 8; i++) { await touch('touchMove', [[cx - 30 + i * 4, cy], [cx + 30 + i * 4, cy]]); await m.waitForTimeout(20); }
    await touch('touchEnd', []);
    await still(m);
    const tm1 = centreOf(await modelBox(m));
    expect(tm1[0] - tm0[0] > 0.02, `two fingers moving together did not move the model (${tm0[0].toFixed(3)} → ${tm1[0].toFixed(3)})`);
    await saved(m);
    await shot(m, 'phone');
    await axe(m, 'phone orbit · edit');
    await editor(m).getByTestId('camera-done').click();
    await m.getByRole('dialog', { name: 'Format' }).getByTestId('camera').waitFor();
    await phone.close();

    // 15. 정리
    await p.goto(project); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);

    expect(!a11y.length, `accessibility:\n${a11y.join('\n')}`);
  },
};
