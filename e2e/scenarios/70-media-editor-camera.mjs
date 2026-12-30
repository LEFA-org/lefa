// Media Lab v2 편집기 · Camera 키프레임 (D4 MLE02) · Model 애니메이션 (MLE03), MEDIA_LAB_V2: 내 작품(E2E Car)으로 프로젝트 → /edit →
// Camera 패널: 프리셋 경로 · 재생 위치에 키프레임 더하기 · 시야각 바꾸기(스크럽하면 미리보기 카메라가 따라온다) · 되돌리기 · 다시 하기 ·
// 타임라인 Camera 줄의 다이아몬드 끌기(되돌리기 한 단계) · 다음 키프레임 · 새로 고쳐도 남는다.
// Model 패널: 조립 애니메이션 더하기(미리보기가 바뀐다) · 종류 바꾸기 · Model 줄 막대. axe(다크 · 라이트, 심각 · 치명 0) · 휴대폰 390px 시트(넘치지 않음 · 44px)
// 꺼진 모습은 67이 본다 (/edit 404)
import { AxeBuilder } from '@axe-core/playwright';
import { toSource, sourceContinue } from '../lib.mjs';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab v2 editor camera keyframes and model animation: add, scrub, undo, drag on the timeline, autosave, phone sheet',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/70-${n}.png` }); };
    const a11y = [];
    const axe = async (page, label) => {
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const saved = async (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const preview = (page) => page.getByTestId('editor-preview');
    const scrub = async (page, f) => {
      await page.getByTestId('editor-scrub').evaluate((el, v) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true }));
      }, f);
      await page.waitForFunction((v) => document.querySelector('[data-testid="editor-preview"]')?.getAttribute('data-frame') === String(v), f);
    };
    // 미리보기 그림 (3D는 다음 그리기에서 바뀐다 — 두 번 같은 그림이 나올 때까지). 선택 테두리 · 툴바는 빼고 그려진 내용만 잰다 — 고른 것이 바뀐 것을 그림이 바뀐 것으로 세지 않게
    const picture = async (page) => {
      let last = null;
      for (let i = 0; i < 20; i++) { await page.waitForTimeout(150); const now = await preview(page).screenshot({ style: '[data-testid="selection-layer"], [data-testid="selection-layer"] * { visibility: hidden !important; }' }); if (last && now.equals(last)) return now; last = now; }
      return last;
    };
    const fov = (page) => page.locator('#cam-fov').inputValue();
    const keyRows = (page) => page.getByTestId('camera-keyframes').locator('li');
    // 재생 헤드가 첫 장면 안인가 — 아래 프레임 번호(0..80)는 첫 장면(20초 프로젝트의 Opening, 2.9 s)을 재는 것이라, 장면 길이가 바뀌어 다른 장면을 재게 되면 여기서 걸린다
    const inScene1 = async (page) => await preview(page).getAttribute('data-scene') === await page.getByTestId('tl-scene').first().getAttribute('data-scene');

    // 1. 프로젝트: 내 작품 E2E Car · Showcase(Cinematic Reveal: Opening · Build · Reveal, 20초) · 9:16
    // 개발 서버가 처음 여는 화면의 의존성을 묶는 동안 한 번 다시 불러올 수 있다 (net::ERR_ABORTED) — 그때만 다시 간다
    await p.goto(`${base}/studio/media/new`).catch(async () => { await p.waitForTimeout(2000); await p.goto(`${base}/studio/media/new`); });
    await toSource(h1(p));
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await sourceContinue(p);
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    const title = `E2E Car · Camera ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const edit = `${base}/studio/media/projects/${id}/edit?mode=fine`;
    const open = async (page) => {
      await page.goto(edit).catch(async () => { await page.waitForTimeout(2000); await page.goto(edit); });
      await h1(page).filter({ hasText: title }).waitFor({ timeout: 15000 });
      await page.locator('.lf-mle-preview__gl canvas').first().waitFor({ state: 'attached', timeout: 30000 });
      await page.waitForFunction(() => !document.body.innerText.includes('Loading the 3D model'), null, { timeout: 30000 });
    };
    await open(p);
    await saved(p);

    // 2. Camera 패널 (MLE02): 첫 장면은 Orbit 프리셋 — 프리셋 경로의 키프레임이 보이고, 스크럽하면 자세가 바뀐다
    await p.getByRole('tab', { name: 'Camera' }).click();
    await p.getByTestId('panel-camera').waitFor();
    expect(await p.getByTestId('panel-camera').getByRole('button', { name: 'Orbit', exact: true }).getAttribute('aria-pressed') === 'true', 'the Orbit preset is not shown as chosen');
    const n0 = await keyRows(p).count();
    expect(n0 >= 2, `the preset path should show its keyframes, got ${n0}`);
    expect(await p.getByTestId('tl-camera-key').count() >= n0, 'the timeline Camera row has no keyframe diamonds');
    await scrub(p, 60);
    const pos60 = await p.getByTestId('camera-position').inputValue();
    const pic60 = await picture(p);
    await scrub(p, 80);
    expect(await inScene1(p), 'frame 80 is not in the first scene');
    expect(await p.getByTestId('camera-position').inputValue() !== pos60, 'the camera pose did not change along the orbit');
    expect(!(await picture(p)).equals(pic60), 'the preview camera did not move between frames 60 and 80');
    await scrub(p, 55);
    const pic55 = await picture(p);

    // 3. 재생 위치(60)에 키프레임 더하기 → 그림은 그대로, 목록에 하나 더
    await scrub(p, 60);
    await p.getByTestId('camera-add-keyframe').click();
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="camera-keyframes"] li').length === n + 1, n0);
    expect((await p.getByTestId('camera-where').innerText()).includes('keyframe'), 'the panel does not say which keyframe the playhead is on');
    expect(await p.getByTestId('camera-add-keyframe').isDisabled(), 'Add keyframe should be off on a keyframe');
    expect(await p.getByTestId('camera-position').inputValue() === pos60, 'adding a keyframe moved the camera');
    // 시야각 35 → 70: 그 프레임과 앞뒤 프레임의 미리보기가 바뀐다 (저장된 키프레임을 따라간다)
    const fov0 = await fov(p);
    await p.locator('#cam-fov').fill('70'); await p.locator('#cam-fov').press('Enter');
    await p.waitForFunction(() => document.querySelector('#cam-fov')?.value === '70');
    expect(!(await picture(p)).equals(pic60), 'the preview did not follow the new field of view at frame 60');
    await scrub(p, 55);
    const mid = Number(await fov(p));
    expect(mid > Number(fov0) && mid < 70, `scrubbing to frame 55 (between the keyframes at 50 and 60) should ease between ${fov0}° and 70°, got ${mid}°`);
    expect(!(await picture(p)).equals(pic55), 'the preview camera did not change at frame 55 after the edit');
    await shot(p, 'camera');

    // 4. 되돌리기 · 다시 하기 (편집 하나 = 한 단계)
    await scrub(p, 60);
    await p.getByRole('button', { name: 'Undo' }).click();
    await p.waitForFunction((v) => document.querySelector('#cam-fov')?.value === v, fov0);
    expect(await keyRows(p).count() === n0 + 1, 'undoing the field of view also removed the keyframe');
    await p.getByRole('button', { name: 'Undo' }).click();
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="camera-keyframes"] li').length === n, n0);
    await p.getByRole('button', { name: 'Redo' }).click(); await p.getByRole('button', { name: 'Redo' }).click();
    await p.waitForFunction(() => document.querySelector('#cam-fov')?.value === '70');

    // 5. 타임라인 Camera 줄: 다이아몬드를 끌어 옮긴다 — 되돌리기 한 번에 제자리
    const keysOfScene1 = p.locator('[data-testid="tl-camera"] > div').first().getByTestId('tl-camera-key');
    const target = keysOfScene1.nth(2);
    const label0 = await target.getAttribute('aria-label');
    const box = await target.boundingBox();
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await p.mouse.down();
    for (let i = 1; i <= 6; i++) await p.mouse.move(box.x + box.width / 2 + i * 4, box.y + box.height / 2);
    await p.mouse.up();
    await p.waitForFunction((l) => document.querySelectorAll('[data-testid="tl-camera"] > div')[0]?.querySelectorAll('[data-testid="tl-camera-key"]')[2]?.getAttribute('aria-label') !== l, label0);
    await p.getByRole('button', { name: 'Undo' }).click();
    await p.waitForFunction((l) => document.querySelectorAll('[data-testid="tl-camera"] > div')[0]?.querySelectorAll('[data-testid="tl-camera-key"]')[2]?.getAttribute('aria-label') === l, label0);
    expect(await keyRows(p).count() === n0 + 1 && await fov(p) !== '', 'one undo after the drag went further back than the drag');
    // 다음 키프레임으로 건너뛰기
    await scrub(p, 0);
    await p.getByRole('button', { name: 'Next keyframe' }).click();
    const nextF = Number(await preview(p).getAttribute('data-frame'));
    expect(nextF > 0 && nextF <= 60, `Next keyframe went to frame ${nextF}`);

    // 6. 자동 저장 → 새로 고쳐도 키프레임과 시야각이 남는다
    await saved(p);
    await open(p);
    await p.getByRole('tab', { name: 'Camera' }).click();
    await scrub(p, 60);
    expect(await keyRows(p).count() === n0 + 1, 'the added keyframe was not saved');
    expect(await fov(p) === '70', 'the field of view was not saved');
    await axe(p, 'dark editor (camera)');

    // 7. Model 패널 (MLE03): 첫 장면에 조립 애니메이션 더하기 → 첫 장면의 미리보기가 바뀐다 · Model 줄에 막대
    await p.getByRole('tab', { name: 'Model' }).click();
    await p.getByTestId('panel-model').waitFor();
    await scrub(p, 20); // 카메라 키프레임이 아닌 프레임 (키프레임 위에서는 머리표가 조립 대신 키프레임을 말한다)
    expect(await inScene1(p), 'frame 20 is not in the first scene');
    const before = await picture(p);
    const anims0 = await p.getByTestId('tl-animation').count();
    await p.getByTestId('model-add').click();
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="tl-animation"]').length === n + 1, anims0);
    expect(await p.getByRole('radio', { name: 'Assemble' }).getAttribute('aria-checked') === 'true', 'the new animation is not an assembly');
    expect((await p.getByTestId('model-where').innerText()).includes('Build up'), 'the animation header is missing');
    await scrub(p, 20);
    const badge = await p.getByTestId('preview-badge').innerText();
    expect(/^Assemble · \d\d?% placed$/.test(badge), `the preview badge does not show a half-built model at frame 20: ${badge}`);
    expect(!(await picture(p)).equals(before), 'the assembly did not change the preview');
    await shot(p, 'model');
    // 종류 바꾸기: 분해 → 방향은 바깥으로, 되돌리면 조립
    await p.getByRole('radio', { name: 'Explode' }).click();
    await p.waitForFunction(() => document.querySelector('#anim-dir')?.value === 'outward');
    await p.getByRole('button', { name: 'Undo' }).click();
    await p.waitForFunction(() => document.querySelector('#anim-dir')?.value === 'above');
    await axe(p, 'dark editor (model)');
    await saved(p);

    // 8. 라이트 테마에서도 같은 어두운 작업 테마 — axe
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await open(l);
    await l.getByRole('tab', { name: 'Camera' }).click(); await l.getByTestId('panel-camera').waitFor();
    await axe(l, 'light editor (camera)');
    await l.getByRole('tab', { name: 'Model' }).click(); await l.getByTestId('panel-model').waitFor();
    await axe(l, 'light editor (model)');
    await light.close();

    // 9. 휴대폰 390px: More settings 시트의 Camera · Model — 넘치지 않고 손가락 44px
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(edit, { waitUntil: 'networkidle' }); await h1(m).first().waitFor(); // 편집기 한 화면: 휴대폰 h1도 프로젝트 이름
    await m.getByRole('button', { name: 'More settings' }).and(m.locator(':not([data-testid="seq-more"])')).click(); // 조립 장면의 "조립 방식"에도 같은 이름의 접기 단추(seq-more)가 있다
    const sheet = m.getByRole('dialog', { name: 'Settings' }); await sheet.waitFor();
    for (const tab of ['Camera', 'Model']) {
      await sheet.getByRole('tab', { name: tab }).click();
      await sheet.getByTestId(`panel-${tab.toLowerCase()}`).waitFor();
      await settle(m);
      const fit = await m.evaluate(() => { const el = document.querySelector('.lf-mle-sheet__panel'); return { over: el.scrollWidth - el.clientWidth, page: document.documentElement.scrollWidth - window.innerWidth }; });
      expect(fit.over <= 1 && fit.page <= 1, `the ${tab} sheet is wider than the phone (${fit.over}px, page ${fit.page}px)`);
      const small = await m.evaluate(() => [...document.querySelectorAll('.lf-mle-sheet__panel .lf-mle-cam button, .lf-mle-sheet__panel .lf-mle-cam select, .lf-mle-sheet__panel .lf-mle-cam input')]
        .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height < 44; }).map((e) => e.getAttribute('aria-label') || e.id || e.textContent?.trim()).slice(0, 5));
      expect(!small.length, `${tab} sheet targets shorter than 44px: ${small.join(', ')}`);
      await axe(m, `phone sheet (${tab})`);
    }
    await shot(m, 'phone');
    await m.keyboard.press('Escape'); await sheet.waitFor({ state: 'detached' });
    await phone.close();

    // 10. 정리
    await p.goto(`${base}/studio/media/projects/${id}`); await h1(p).first().waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);

    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
