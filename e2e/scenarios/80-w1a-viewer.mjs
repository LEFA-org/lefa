// Media Lab v2 편집기 미리보기 (W1A — D4 MLE01 · MLE02 · MLE03, ML-007 · ML-016 · ML-018 · R-02), MEDIA_LAB_V2: 내 작품(E2E Car)으로 프로젝트 → /edit →
// 뷰포트 도구: Orbit 끌기 = 재생 위치의 카메라 키프레임 하나(되돌리기 한 단계) · Fit · 머리표("Keyframe 2 of 3 · 0:08.5", "Assemble · 62% placed") ·
// 미리보기 반 해상도(캔버스가 정말 절반) · Select로 부품 하나 골라 강조(Model 패널 대상 "The part you picked") ·
// Scene 패널 조명(프리셋 · 밝기 · 초기화 — 미리보기가 바뀌고 새로 고쳐도 남는다). axe(다크, 심각 · 치명 0)
import { AxeBuilder } from '@axe-core/playwright';
import { toSource, sourceContinue } from '../lib.mjs';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab v2 editor preview: orbit and fit write a camera keyframe, half resolution, pick a part to highlight, scene lighting',
  tags: ['media', 'studio', 'a11y'],
  async run({ p, base, expect, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (n) => { if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/80-${n}.png` }); };
    const a11y = [];
    const axe = async (label) => {
      await p.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
      const r = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = () => p.getByRole('heading', { level: 1 });
    const saved = () => p.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const preview = () => p.getByTestId('editor-preview');
    const scrub = async (f) => {
      await p.getByTestId('editor-scrub').evaluate((el, v) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true }));
      }, f);
      await p.waitForFunction((v) => document.querySelector('[data-testid="editor-preview"]')?.getAttribute('data-frame') === String(v), f);
    };
    // 3D는 다음 그리기에서 바뀐다 — 두 번 같은 그림이 나올 때까지
    const picture = async () => {
      let last = null;
      for (let i = 0; i < 20; i++) { await p.waitForTimeout(150); const now = await preview().screenshot(); if (last && now.equals(last)) return now; last = now; }
      return last;
    };
    const keyRows = () => p.getByTestId('camera-keyframes').locator('li');
    const canvas = () => p.locator('.lf-mle-preview__gl canvas').first();
    const tab = async (name) => { await p.getByRole('tab', { name, exact: true }).click(); await p.getByTestId(`panel-${name.toLowerCase()}`).waitFor(); };

    // 1. 프로젝트: E2E Car · Showcase(Cinematic Showcase: Opening 3 s · Build 10 s · Reveal 7 s) · 9:16
    await p.goto(`${base}/studio/media/new`).catch(async () => { await p.waitForTimeout(2000); await p.goto(`${base}/studio/media/new`); });
    await toSource(h1());
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await sourceContinue(p);
    await h1().filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    const title = `E2E Car · Viewer ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const edit = `${base}/studio/media/projects/${id}/edit?mode=fine`;
    const open = async () => {
      await p.goto(edit).catch(async () => { await p.waitForTimeout(2000); await p.goto(edit); });
      await h1().filter({ hasText: title }).waitFor({ timeout: 15000 });
      await canvas().waitFor({ state: 'attached', timeout: 30000 });
      await p.waitForFunction(() => !document.body.innerText.includes('Loading the 3D model'), null, { timeout: 30000 });
    };
    await open();
    await saved();

    // 2. 도구 줄 (MLE01): Orbit이 먼저 골라져 있다
    const tools = p.getByTestId('viewport-tools');
    await tools.waitFor();
    expect(await p.getByTestId('viewport-orbit').getAttribute('aria-pressed') === 'true', 'Orbit is not the starting tool');
    expect(await p.getByTestId('viewport-select').getAttribute('aria-pressed') === 'false', 'Select should not be on yet');

    // 3. Orbit 끌기 → 재생 위치(60)에 카메라 키프레임 하나, 그림이 바뀐다. 되돌리기 한 번에 제자리
    await tab('Camera');
    await scrub(60);
    const n0 = await keyRows().count();
    const before = await picture();
    const bb = await canvas().boundingBox();
    const cx = bb.x + bb.width / 2, cy = bb.y + bb.height * 0.45;
    await p.mouse.move(cx, cy); await p.mouse.down();
    for (let i = 1; i <= 8; i++) await p.mouse.move(cx + i * 12, cy + i * 2);
    await p.mouse.up();
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="camera-keyframes"] li').length === n + 1, n0, { timeout: 5000 });
    expect(/keyframe \d+ of \d+/.test(await p.getByTestId('camera-where').innerText()), 'the playhead is not on the new keyframe');
    const afterOrbit = await picture();
    expect(!afterOrbit.equals(before), 'dragging with Orbit did not turn the preview camera');
    // 머리표: "Keyframe i of n · 0:02.0"
    const badge = p.getByTestId('preview-badge');
    await p.waitForFunction(() => document.querySelector('[data-testid="preview-badge"]')?.getAttribute('data-kind') === 'keyframe');
    const badgeText = await badge.innerText();
    expect(/^Keyframe \d+ of \d+ · 0:02\.0$/.test(badgeText.trim()), `the keyframe badge reads "${badgeText}"`);
    // 누르기만 하면 (끌지 않으면) 키프레임을 만들지 않는다
    await p.mouse.click(cx, cy); await p.waitForTimeout(500);
    expect(await keyRows().count() === n0 + 1, 'a plain click on the preview changed the camera keyframes');
    await p.getByRole('button', { name: 'Undo' }).click();
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="camera-keyframes"] li').length === n, n0);
    expect((await picture()).equals(before), 'one undo did not bring the camera back');
    await shot('orbit');

    // 4. Fit: 재생 위치의 키프레임을 모델 전체가 들어오게 — 키프레임이 생기고 프레이밍 경고가 없다
    await scrub(70);
    await p.getByTestId('viewport-fit').click();
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="camera-keyframes"] li').length === n + 1, n0);
    expect(!(await p.getByTestId('camera-framing').count()), 'after Fit the model is still partly outside the frame');
    await p.getByRole('button', { name: 'Undo' }).click();
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="camera-keyframes"] li').length === n, n0);

    // 5. 미리보기 해상도 (R-02): 반으로 고르면 캔버스가 정말 절반 크기로 그린다
    const ratio = () => canvas().evaluate((c) => c.width / c.clientWidth);
    const full = await ratio();
    await p.getByTestId('preview-quality').selectOption('half');
    await p.waitForFunction(() => document.querySelector('[data-testid="preview-quality-state"]')?.textContent === 'Preview · half resolution');
    const half = await ratio();
    expect(Math.abs(half - full / 2) < 0.05, `half resolution draws at ${half} px per CSS px (full is ${full})`);
    await p.getByTestId('preview-quality').selectOption('full');
    await p.waitForFunction((r) => { const c = document.querySelector('.lf-mle-preview__gl canvas'); return Math.abs(c.width / c.clientWidth - r) < 0.05; }, full);
    expect((await p.getByTestId('preview-quality-state').innerText()) === 'Preview · full resolution', 'the quality label did not go back');

    // 6. 조립 머리표 (MLE03): Assembly 장면 안 — "Assemble · n% placed"
    // Build 장면의 카메라는 조립을 따라가며 구역마다 키프레임을 둔다(#299). 재생 위치가 키프레임 위면 머리표는 키프레임이라, 270 근처에서 키프레임이 아닌 첫 프레임을 본다
    let onAssemble = false;
    for (const f of [150 + 120, 150 + 121, 150 + 122, 150 + 123]) {
      await scrub(f);
      if (await p.waitForFunction(() => document.querySelector('[data-testid="preview-badge"]')?.getAttribute('data-kind') === 'assemble', null, { timeout: 1500 }).then(() => true, () => false)) { onAssemble = true; break; }
    }
    expect(onAssemble, `no assembly badge near frame 270 (the badge reads "${await badge.innerText().catch(() => '')}")`);
    const placed = (await badge.innerText()).trim();
    const pct = Number(/^Assemble · (\d+)% placed$/.exec(placed)?.[1] ?? NaN);
    expect(pct > 0 && pct < 100, `the assembly badge reads "${placed}"`);

    // 7. Select로 부품 하나 고르기 → 강조 (ML-016): 강조 애니메이션이 생기고 Model 패널 대상은 "The part you picked"
    await scrub(60);
    await p.getByTestId('viewport-select').click();
    expect(await p.getByTestId('viewport-select').getAttribute('aria-pressed') === 'true', 'Select did not turn on');
    const plain = await picture();
    let got = false;
    for (const [fx, fy] of [[0.5, 0.45], [0.5, 0.5], [0.45, 0.5], [0.55, 0.45], [0.5, 0.4], [0.5, 0.55]]) {
      await p.mouse.click(bb.x + bb.width * fx, bb.y + bb.height * fy);
      if (await p.getByTestId('picked-part').waitFor({ timeout: 1500 }).then(() => true, () => false)) { got = true; break; }
    }
    expect(got, 'clicking the model with Select did not pick a part');
    const anims0 = await p.getByTestId('tl-animation').count();
    await p.getByTestId('picked-highlight').click();
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="tl-animation"]').length === n + 1, anims0);
    await p.getByTestId('panel-model').waitFor();
    expect(await p.getByRole('radio', { name: 'Highlight' }).getAttribute('aria-checked') === 'true', 'the new animation is not a highlight');
    expect((await p.locator('#anim-parts option:checked').innerText()).trim() === 'The part you picked', 'the Model panel does not show the picked part as the target');
    expect(!(await p.getByTestId('picked-part').count()), 'the pick stayed after highlighting');
    // 강조가 한창일 때: 머리표 "Highlight · one part", 그림이 바뀐다 (외곽선 · 나머지 흐리게)
    // 새 강조는 3초(90프레임)로 놓이는데 Opening 장면이 3초라 장면 전체(0–90)로 붙잡힌다(addAnimation이 장면 안으로 맞춘다). 그 한가운데(45)가 한창, 처음(0)이 아직 안 켜진 때
    await scrub(45);
    await p.waitForFunction(() => document.querySelector('[data-testid="preview-badge"]')?.getAttribute('data-kind') === 'highlight');
    expect((await badge.innerText()).trim() === 'Highlight · one part', 'the highlight badge is wrong');
    await scrub(0);
    const unlit = await picture();
    await scrub(45);
    expect(!(await picture()).equals(unlit), 'the highlight did not change the preview');
    expect(plain.length > 0, 'no preview picture');
    await shot('highlight');
    await axe('dark editor (viewport tools)');

    // 8. 조명 (ML-018): Scene 패널 Look — 프리셋 · 밝기, 미리보기가 바뀌고 초기화가 켜진다
    await p.getByTestId('viewport-orbit').click();
    await scrub(30);
    await tab('Scene');
    const lit = await picture();
    expect(await p.getByTestId('scene-light-reset').isDisabled(), 'Reset lighting should be off at the default');
    await p.getByTestId('scene-lighting').selectOption('dramatic');
    expect(!(await picture()).equals(lit), 'the Dramatic lighting did not change the preview');
    await p.getByTestId('scene-light-brightness').evaluate((el) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '1.6'); el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await p.waitForFunction(() => document.querySelector('[data-testid="scene-light-brightness"]')?.getAttribute('aria-valuetext') === '160%');
    expect(!(await p.getByTestId('scene-light-reset').isDisabled()), 'Reset lighting did not turn on');
    await axe('dark editor (lighting)');
    await shot('lighting');
    await saved();

    // 9. 새로 고쳐도 조명이 남는다 · 초기화
    await open();
    await scrub(30);
    await tab('Scene');
    expect(await p.getByTestId('scene-lighting').inputValue() === 'dramatic', 'the lighting preset was not saved');
    await p.getByTestId('scene-light-reset').click();
    await p.waitForFunction(() => document.querySelector('[data-testid="scene-lighting"]')?.value === 'studio-3-point');
    expect(await p.getByTestId('scene-light-reset').isDisabled(), 'Reset lighting did not go back to the default');
    await saved();

    // 10. 정리
    await p.goto(`${base}/studio/media/projects/${id}`); await h1().first().waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);

    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
