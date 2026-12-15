// Media Lab v2 · 부품 숨기기 · X-ray · 라벨 (ML-102) · 모델 버전 바꾸기 (ML-119), MEDIA_LAB_V2:
// 새 작품(차 v1)으로 프로젝트 → 편집기: Select로 고른 부품 숨기기(미리보기가 바뀌고 "Hidden · one part") · 라벨(부품까지 선) · Model 패널 "Hide parts"(마지막 조립 단계) · X-ray(모델 전체, 그림이 바뀐다) →
// 이 프레임의 스틸을 실제로 그려 받아 라벨 선의 끝 점 · 가운데가 미리보기와 같은 자리에 라벨 색으로 있는지 → Studio에서 마지막 단계를 뺀 v2를 올리고 →
// 개요 "Use another version": v2를 고르면 마지막 단계를 숨기던 것이 "will be removed", 확인하고 바꾸기 → Undo(v1로 그대로) → 다시 v2 → 편집기에서 그 애니메이션이 없다.
// 파일 확인 화면에도 "Use another version". axe(다크 · 라이트, 심각 · 치명 0) · 휴대폰 390px(넘치지 않음 · 44px)
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { AxeBuilder } from '@axe-core/playwright';
import { editorTab } from '../lib.mjs';
import { openExport, startExport } from '../export-panel.mjs';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab v2 hide, X-ray and labels in preview and export, and switching a project to a new model version',
  tags: ['media', 'studio', 'a11y'],
  async run({ p, b, base, model, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/96-${n}.png` }); };
    const a11y = [];
    const axe = async (page, label) => {
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page = p) => page.getByRole('heading', { level: 1 });
    const saved = () => p.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const preview = () => p.getByTestId('editor-preview');
    const scrub = async (f) => {
      await p.getByTestId('editor-scrub').evaluate((el, v) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true }));
      }, f);
      await p.waitForFunction((v) => document.querySelector('[data-testid="editor-preview"]')?.getAttribute('data-frame') === String(v), f);
    };
    const picture = async () => {
      let last = null;
      for (let i = 0; i < 20; i++) { await p.waitForTimeout(150); const now = await preview().screenshot(); if (last && now.equals(last)) return now; last = now; }
      return last;
    };
    const canvas = () => p.locator('.lf-mle-preview__gl canvas').first();
    const tab = async (name) => { await p.getByRole('tab', { name, exact: true }).click(); await p.getByTestId(`panel-${name.toLowerCase()}`).waitFor(); };
    const anims = () => p.getByTestId('tl-animation').count();
    /** Select로 모델의 부품 하나 고르기 (모델 가운데 근처 몇 곳을 눌러 본다) */
    const pick = async () => {
      if ((await p.getByTestId('viewport-select').getAttribute('aria-pressed')) !== 'true') await p.getByTestId('viewport-select').click();
      const bb = await canvas().boundingBox();
      for (const [fx, fy] of [[0.5, 0.45], [0.5, 0.5], [0.45, 0.5], [0.55, 0.45], [0.5, 0.4], [0.5, 0.55], [0.42, 0.42], [0.58, 0.55]]) {
        await p.mouse.click(bb.x + bb.width * fx, bb.y + bb.height * fy);
        if (await p.getByTestId('picked-part').waitFor({ timeout: 1500 }).then(() => true, () => false)) return true;
      }
      return false;
    };

    // 0. v2 파일: 마지막 조립 단계의 부품을 뺀다 (남은 줄의 순서는 그대로라 같은 부품 ID)
    const lines = readFileSync(model, 'utf8').split('\n');
    const lastPart = lines.findLastIndex((l) => l.startsWith('1 '));
    const cut = lines.findLastIndex((l, i) => i < lastPart && l.trim() === '0 STEP');
    expect(cut > 0, 'the model file has no build steps');
    const v2 = lines.filter((l, i) => !(i > cut && l.startsWith('1 '))).join('\n');
    expect(v2.split('\n').filter((l) => l.startsWith('1 ')).length < lines.filter((l) => l.startsWith('1 ')).length, 'the v2 file still has every part');
    const v2path = `${artifacts}/96-car-v2.ldr`; writeFileSync(v2path, v2);

    // 1. 새 작품 + v1
    const workTitle = `E2E W3H ${RUN}`;
    await p.goto(`${base}/studio/projects/new`);
    await p.fill('input[name=title]', workTitle);
    await p.selectOption('select[name=category]', 'Vehicles');
    await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/), p.getByRole('button', { name: 'Create work' }).click()]);
    const workUrl = p.url().split('?')[0];
    await editorTab(p, 'Showcase');
    await p.setInputFiles('input[name=model]', model);
    await p.getByRole('button', { name: 'Upload' }).click();
    await p.getByText('Ready', { exact: true }).waitFor({ timeout: 45000 });

    // 2. 그 작품으로 Media 프로젝트 (Showcase · 9:16 · 10 s)
    await p.goto(`${base}/studio/media/new`);
    await h1().filter({ hasText: 'What do you want to start from?' }).waitFor();
    await p.getByRole('radio', { name: new RegExp(workTitle) }).first().check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await h1().filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('radio', { name: '10 s', exact: true }).check({ force: true });
    const title = `W3H ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `/studio/media/projects/${id}`;
    await p.goto(`${base}${project}/check`); // 편집기로 바로 와서, 파일 확인은 주소로 연다
    await h1().filter({ hasText: /Your model is ready/ }).waitFor({ timeout: 20000 });
    expect(await p.getByTestId('check-use-another-version').count() === 1, 'the file check page has no “Use another version”');

    // 3. 편집기: 숨기기 (Select로 고른 부품) — 같은 프레임의 그림이 바뀌고 머리표 "Hidden · one part"
    await p.goto(`${base}${project}/edit?mode=fine`);
    await h1().filter({ hasText: title }).waitFor({ timeout: 15000 });
    await canvas().waitFor({ state: 'attached', timeout: 30000 });
    await p.waitForFunction(() => !document.body.innerText.includes('Loading the 3D model'), null, { timeout: 30000 });
    await saved();
    await scrub(30);
    const plain = await picture();
    expect(await pick(), 'clicking the model with Select did not pick a part');
    const n0 = await anims();
    await p.getByTestId('picked-hide').click();
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="tl-animation"]').length === n + 1, n0);
    await p.getByTestId('panel-model').waitFor();
    expect(await p.getByRole('radio', { name: 'Hide' }).getAttribute('aria-checked') === 'true', 'the new animation is not a Hide');
    expect((await p.locator('#anim-parts option:checked').innerText()).trim() === 'The part you picked', 'the hide does not target the picked part');
    await scrub(31); await scrub(30);
    await p.waitForFunction(() => document.querySelector('[data-testid="preview-badge"]')?.getAttribute('data-kind') === 'hide');
    expect((await p.getByTestId('preview-badge').innerText()).trim() === 'Hidden · one part', 'the hide badge is wrong');
    const hidden = await picture();
    expect(!hidden.equals(plain), 'hiding a part did not change the preview');
    await shot(p, 'hide');

    // 4. 라벨 (Select로 고른 다른 부품): 글자 + 부품까지 선. 선의 끝 = 그 부품의 화면 자리
    await scrub(40);
    expect(await pick(), 'could not pick a part for the label');
    await p.getByTestId('picked-label').click();
    // 라벨은 짧게 나타난다(페이드) — 다 보이는 프레임(50)에서 잰다
    await scrub(50);
    await p.getByTestId('label-leaders').locator('g').first().waitFor({ timeout: 5000 });
    const lead = await p.getByTestId('label-leaders').locator('g').first().evaluate((g) => {
      const l = g.querySelector('line'); return { x: Number(g.dataset.x), y: Number(g.dataset.y), x1: Number(l.getAttribute('x1')), y1: Number(l.getAttribute('y1')), x2: Number(l.getAttribute('x2')), y2: Number(l.getAttribute('y2')), color: l.getAttribute('stroke') };
    });
    const box = await preview().boundingBox();
    expect(lead.x > 0 && lead.x < 1 && lead.y > 0 && lead.y < 1, `the label points off screen: ${JSON.stringify(lead)}`);
    expect(Math.abs(lead.x2 / box.width - lead.x) < 0.01 && Math.abs(lead.y2 / box.height - lead.y) < 0.01, 'the line does not end at the part');
    // 라벨은 Model 패널 목록에도
    await tab('Model');
    await p.getByTestId('model-labels').waitFor();
    expect(await p.getByTestId('model-label').count() === 1, 'the label is not in the Model panel list');

    // 5. Model 패널: 마지막 조립 단계 숨기기 · X-ray(모델 전체) — X-ray는 그림을 바꾼다
    await scrub(30);
    await p.getByTestId('viewport-orbit').click();
    const n1 = await anims();
    await p.getByTestId('model-add-hide').click();
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="tl-animation"]').length === n + 1, n1);
    expect(/^Parts from step \d+$/.test((await p.locator('#anim-parts option:checked').innerText()).trim()), 'the panel hide does not start with a build step');
    const beforeXray = await picture();
    await p.getByTestId('model-add-xray').click();
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="tl-animation"]').length === n + 2, n1);
    expect(await p.getByRole('radio', { name: 'X-ray' }).getAttribute('aria-checked') === 'true', 'the new animation is not an X-ray');
    expect((await p.locator('#anim-parts option:checked').innerText()).trim() === 'Whole model', 'the X-ray does not start with the whole model');
    await p.getByLabel('Opacity').waitFor();
    await scrub(31); await scrub(30);
    expect(!(await picture()).equals(beforeXray), 'X-ray did not change the preview');
    await shot(p, 'xray');
    await axe(p, 'dark editor (hide, X-ray, label)');
    await saved();

    // 6. 그 프레임(50)의 스틸: 선 끝 점과 선 가운데가 미리보기와 같은 자리에 라벨 색으로
    await openExport(p, base, project, 'kind=image&frame=50');
    await p.getByRole('radio', { name: 'PNG' }).click();
    await startExport(p);
    await p.getByTestId('export-status').getByText('Ready').waitFor({ timeout: 300000 });
    const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const mid = { x: (lead.x1 + lead.x2) / 2 / box.width, y: (lead.y1 + lead.y2) / 2 / box.height };
    const got = await p.getByTestId('export-result').evaluate(async (img, pts) => {
      await img.decode(); const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      // 그 자리 둘레 3 × 3 중 라벨 색에 가장 가까운 것
      return { size: [c.width, c.height], near: pts.map((q) => { let best = 1e9; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const d = g.getImageData(Math.round(q.x * c.width) + dx, Math.round(q.y * c.height) + dy, 1, 1).data;
        best = Math.min(best, Math.abs(d[0] - q.c[0]) + Math.abs(d[1] - q.c[1]) + Math.abs(d[2] - q.c[2])); } return best; }) };
    }, [{ x: lead.x, y: lead.y, c: hex(lead.color) }, { x: mid.x, y: mid.y, c: hex(lead.color) }]);
    expect(got.size[0] === 1080 && got.size[1] === 1920, `the still is ${got.size}`);
    expect(got.near[0] < 40, `no label dot at the part in the exported still (colour distance ${got.near[0]})`);
    expect(got.near[1] < 40, `no label line in the exported still (colour distance ${got.near[1]})`);
    await shot(p, 'still');

    // 7. Studio에서 v2 (마지막 단계가 없다)
    await p.goto(`${workUrl}/versions`, { waitUntil: 'networkidle' });
    await p.setInputFiles('input[name=model]', v2path);
    await p.getByRole('button', { name: 'Upload', exact: true }).click();
    await p.getByRole('link', { name: 'Compare versions' }).waitFor({ timeout: 60000 });

    // 7b. 첫 컷의 카메라가 새 버전에 없는 디테일(없는 부품 묶음)을 확대하도록 저장해 둔다 — 편집기를 닫은 지금 직접 쓴다 (스냅샷에 맞는 모양)
    const gone = { from: null, to: null, end: { angleDeg: 0, heightDeg: 10, size: 1, detail: { name: null, focus: { targetIds: ['e2e-part-that-v2-lacks'], box: { min: [0, 0, 0], max: [10, 10, 10] }, yawDeg: null } } } };
    execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', `update media_projects set snapshot = jsonb_set(snapshot, '{scenes,0,cameraTrack,options,path}', '${JSON.stringify(gone)}'::jsonb) where id = '${id}'`]);

    // 8. 개요 → Use another version: v2가 골라져 있고 마지막 단계 숨기기가 지워진다고 말한다
    await p.goto(`${base}${project}`); await h1().filter({ hasText: title }).waitFor();
    expect((await p.locator('.lf-mfacts').innerText()).includes('v1 · locked'), 'the project is not on v1');
    await p.getByTestId('use-another-version').click();
    await p.waitForURL(new RegExp(`${project}/model`));
    await h1().filter({ hasText: 'Use another version of the model' }).waitFor();
    const picked = p.getByTestId('model-version').filter({ has: p.locator('input:checked') });
    expect((await picked.innerText()).startsWith('v2'), 'v2 is not chosen');
    expect((await p.getByTestId('model-version').filter({ hasText: 'Used by this project' }).locator('input').isDisabled()), 'the version in use can be picked');
    await p.getByTestId('model-impact').waitFor();
    const impact = await p.getByTestId('model-impact').innerText();
    expect(impact.includes('“Hide” will be removed'), `the step hide is not listed as removed: ${impact}`);
    expect(await p.getByTestId('model-switch').isDisabled(), 'Switch is on before agreeing to remove');
    // 카메라 컷 줄: 컷 이름 목록과 설명 문장이 두 줄로 나뉜다 (한 문장에 이어 붙이지 않는다)
    expect(impact.includes('camera cut to check'), `the camera cut is not listed: ${impact}`);
    const subs = p.getByTestId('model-impact-sub');
    expect(await subs.count() === 2, `the camera cut line has ${await subs.count()} sub lines`);
    expect((await subs.nth(0).innerText()).trim() === 'Opening', `the cut names line: ${await subs.nth(0).innerText()}`);
    expect((await subs.nth(1).innerText()).startsWith('The detail these cuts zoom to isn’t in the new version'), `the explanation line: ${await subs.nth(1).innerText()}`);
    await axe(p, 'dark model version');
    await shot(p, 'version');
    await p.getByText(/^Remove the .+ listed above$/).click();
    await p.getByTestId('model-switch').click();
    await p.getByTestId('model-switched').waitFor({ timeout: 15000 });
    expect((await p.getByTestId('model-switched').innerText()).includes('Switched to v2'), 'no switched note');

    // 9. Undo → v1 그대로, 다시 v2
    await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="model-version"]')].some((el) => el.textContent.includes('Used by this project') && el.textContent.startsWith('v2')));
    await p.getByTestId('model-undo').click();
    await p.getByText('Back on v1').first().waitFor({ timeout: 15000 });
    await p.goto(`${base}${project}`); await h1().filter({ hasText: title }).waitFor();
    expect((await p.locator('.lf-mfacts').innerText()).includes('v1 · locked'), 'Undo did not go back to v1');
    await p.getByTestId('use-another-version').click();
    await p.getByTestId('model-impact').waitFor();
    await p.getByText(/^Remove the .+ listed above$/).click();
    await p.getByTestId('model-switch').click();
    await p.getByTestId('model-switched').waitFor({ timeout: 15000 });
    await p.goto(`${base}${project}`); await h1().filter({ hasText: title }).waitFor();
    expect((await p.locator('.lf-mfacts').innerText()).includes('v2 · locked'), 'the project is not on v2');

    // 10. 편집기: 마지막 단계 숨기기는 없고 다른 것(고른 부품 숨기기 · X-ray · 라벨)은 그대로 열린다
    await p.goto(`${base}${project}/edit?mode=fine`);
    await h1().filter({ hasText: title }).waitFor({ timeout: 15000 });
    await p.waitForFunction(() => !document.body.innerText.includes('Loading the 3D model'), null, { timeout: 30000 });
    await tab('Model');
    // 전에는 n1 + 2개 (고른 부품 숨기기 · 단계 숨기기 · X-ray). 단계 숨기기는 빠지고, 고른 부품이 v2에 없으면 그 숨기기도 빠진다
    const names = await p.getByTestId('model-animation').allInnerTexts();
    expect(names.filter((n) => n.startsWith('X-ray')).length === 1, `the X-ray did not survive the switch: ${names}`);
    const after = await anims();
    expect(after === n1 + 1 || after === n1, `the step hide is still on the timeline (${after} animations, ${n1 + 2} before)`);
    expect(await p.getByTestId('model-label').count() <= 1, 'labels doubled after the switch');

    // 11. 라이트 · 휴대폰 390px
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(`${base}${project}/model`, { waitUntil: 'networkidle' }); await h1(l).filter({ hasText: 'Use another version of the model' }).waitFor();
    await axe(l, 'light model version');
    await light.close();
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(`${base}${project}/model`, { waitUntil: 'networkidle' }); await h1(m).filter({ hasText: 'Use another version of the model' }).waitFor();
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 1, `the model version page is ${over}px wider than the phone`);
    for (const el of [m.getByTestId('model-version').first(), m.getByRole('link', { name: 'Cancel' })]) {
      const bb = await el.boundingBox();
      expect(bb && bb.height >= 44, `a target is ${bb?.height}px tall on a phone`);
    }
    await shot(m, 'phone');
    await phone.close();

    // 12. 정리
    await p.goto(`${base}${project}`); await h1().first().waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);
    expect(!a11y.length, `accessibility problems: ${a11y.join(" · ")}`);
  },
};
