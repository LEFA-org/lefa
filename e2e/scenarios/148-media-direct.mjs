// Media Lab v2 편집기 · 미리보기에서 직접 조작 (슬라이스 B — FT-B01~B08 · BM01~BM04, MEDIA_LAB_V2): 내 작품(E2E Car)으로 프로젝트 →
// 글자를 눌러 고르면 선택 상자 · 모서리 · 변 · 회전 손잡이 · 툴바 → 모서리 끌기 = 글자 크기(한도에서 멈춤) · 변 끌기 = 폭 · 회전(15° 붙기 · Alt 자유) · 옮기기(가운데 붙기 · 안전영역 밖은 안내만) ·
// 키보드로 같은 일([ ] · Alt+↑↓ · 손잡이에서 화살표 · Esc) → 한 번 끄는 것은 되돌리기 한 단계 → 돌린 글자는 내보낸 정지 그림과 미리보기가 같은 자리 →
// 요소(도형)도 눌러 고르고(비율 자유 · 겹치면 다시 눌러 아래 것) · 잠금 · 숨긴 줄 → 장면 툴바 → axe(다크 · 라이트) · 휴대폰 390px(손잡이 · 툴바 44px, 가로로 넘치지 않음)
import { AxeBuilder } from '@axe-core/playwright';
import { openExport, startExport, exportReady } from '../export-panel.mjs';
import { toSource, sourceContinue } from '../lib.mjs';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab v2 editor: direct manipulation on the preview (handles, resize, turn, snap, toolbar, keyboard, phone)',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/148-${n}.png` }); };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const saved = (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const scrub = (page, f) => page.getByTestId('editor-scrub').evaluate((el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true }));
    }, f).then(() => page.waitForFunction((v) => document.querySelector('[data-testid="editor-preview"]')?.getAttribute('data-frame') === String(v), f));
    const inspector = (page) => page.getByTestId('text-inspector');
    const panelOf = (page) => page.locator('.lf-mle-inspector').getByTestId('panel-text');
    const num = async (loc) => Number(await loc.inputValue());
    const centre = async (loc) => { const r = await loc.boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
    const drag = async (page, from, to, o = {}) => {
      await page.mouse.move(from.x, from.y); await page.mouse.down();
      await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 }); await page.mouse.move(to.x, to.y, { steps: 6 });
      if (o.beforeUp) await o.beforeUp();
      await page.mouse.up();
    };
    // 알림(토스트)이 미리보기 아래쪽을 덮고 있으면 누르기가 막힌다 — 사라질 때까지
    const noToasts = (page) => page.waitForFunction(() => !document.querySelector('.ult-toast'), null, { timeout: 15000 });
    // 되돌리면 고른 복사본이 사라져 선택이 첫 장면으로 가고, 편집기가 재생 헤드를 그 장면 처음으로 옮긴다 — 그것을 기다린 뒤 원하는 프레임으로
    const backTo = async (page, f) => { await page.waitForFunction(() => document.querySelector('[data-testid="editor-preview"]')?.getAttribute('data-frame') === '0', null, { timeout: 5000 }).catch(() => undefined); await scrub(page, f); };
    const who = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid=text-handle][aria-pressed=true]')].map((e) => e.getAttribute('aria-label')).join(','));
    const frameBox = (page) => page.getByTestId('selection-frame').first();
    const undo = (page) => page.getByRole('button', { name: 'Undo', exact: true }).first().click();

    // 1. 프로젝트 (E2E Car · 9:16) → Fine-tune
    await p.goto(`${base}/studio/media/new`);
    await toSource(h1(p));
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await sourceContinue(p);
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    const title = `E2E Car · Direct ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `/studio/media/projects/${id}`;
    const edit = `${base}${project}/edit?mode=fine`;
    await p.goto(edit);
    await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
    await saved(p);
    const total = Number(await p.getByTestId('editor-scrub').getAttribute('max'));

    // 2. 글자 하나 (영상 끝에서 4초) 만들고 고르면: 선택 상자 · 손잡이 · 툴바 (role=toolbar · 이름 있는 단추)
    await p.locator('.lf-mle-inspector').getByRole('tab', { name: 'Text' }).click();
    const panel = panelOf(p); await panel.waitFor();
    await scrub(p, total - 119);
    await panel.getByTestId('text-add-caption').click();
    await inspector(p).waitFor();
    const phrase = `Direct ${RUN}`;
    await panel.getByTestId('text-words').fill(phrase);
    await scrub(p, total);
    const hitText = () => p.getByRole('button', { name: `Move text: ${phrase}` });
    await hitText().waitFor();
    await hitText().click();
    await frameBox(p).waitFor();
    for (const k of ['nw', 'ne', 'se', 'sw', 'w', 'e', 'rotate']) expect(await p.getByTestId(`handle-${k}`).count() === 1, `the ${k} handle is missing on a selected text`);
    const tb = p.getByRole('toolbar', { name: /Actions for/ }); await tb.waitFor();
    for (const k of ['sel-edit', 'sel-style', 'sel-animation', 'sel-duplicate', 'sel-lock', 'sel-delete']) {
      const btn = tb.getByTestId(k); expect(await btn.count() === 1, `the toolbar button ${k} is missing`);
      expect(!!(await btn.getAttribute('aria-label')), `the toolbar button ${k} has no name`);
    }
    for (const k of ['nw', 'se', 'w', 'rotate']) expect(!!(await p.getByTestId(`handle-${k}`).getAttribute('aria-label')), `the ${k} handle has no name`);
    await shot(p, 'selected');
    await axe(p, 'dark editor · selected text with handles and toolbar');

    
    // 3. 모서리 끌기 = 글자 크기: 키워지고, 한 번 끈 것은 되돌리기 한 단계
    const size0 = await num(inspector(p).getByTestId('text-size'));
    const se = await centre(p.getByTestId('handle-se'));
    await drag(p, se, { x: se.x + 50, y: se.y + 20 }, { beforeUp: async () => { const t = await p.getByTestId('selection-readout').innerText(); expect(/px/.test(t), `no size readout while resizing (${JSON.stringify(t)})`); } });
    await p.waitForFunction((n) => Number(document.querySelector('[data-testid="text-size"]')?.value) > n, size0);
    const size1 = await num(inspector(p).getByTestId('text-size'));
    expect(size1 > size0, `resizing from the corner did not grow the text (${size0} → ${size1})`);
    await undo(p);
    await p.waitForFunction((n) => Number(document.querySelector('[data-testid="text-size"]')?.value) === n, size0);
    // 끝까지 끌면 한도(200)에서 멈추고 이유를 읽어 준다 (에러 상자 없음)
    const se2 = await centre(p.getByTestId('handle-se'));
    await drag(p, se2, { x: se2.x + 900, y: se2.y + 900 }, { beforeUp: async () => {
      expect(/Largest size/.test(await p.getByTestId('selection-limit').innerText()) || /Largest size/.test(await p.getByTestId('selection-readout').innerText()), 'the readout does not say it stopped at the largest size'); } });
    expect(await num(inspector(p).getByTestId('text-size')) <= 200, 'the text grew past the largest size');
    await undo(p);
    await p.waitForFunction((n) => Number(document.querySelector('[data-testid="text-size"]')?.value) === n, size0);

    // 4. 변 끌기 = 폭
    const fw0 = await frameBox(p).boundingBox(); const w0 = fw0.width;
    const e = await centre(p.getByTestId('handle-e'));
    await drag(p, e, { x: e.x - 40, y: e.y });
    await p.waitForFunction((w) => { const f = document.querySelector('[data-testid="selection-frame"]'); return f && f.getBoundingClientRect().width < w - 10; }, w0);
    expect(Math.abs((await frameBox(p).boundingBox()).x - fw0.x) < 1.5, 'the far side of the selection frame moved while dragging the near side handle');
    await undo(p);

    // 5. 회전: 15° 붙기 (Alt = 자유) · 패널의 Rotation에 같은 값 · 미리보기에 rotate()
    // 돌리는 중심은 글자 상자(줄바꿈 폭)의 가운데이고 손잡이는 그려진 글자 위에 있다 — 끌기를 시작한 자리에서 deg만큼 중심을 돌린 자리로 끈다
    const c0 = await centre(p.locator('.lf-mle-preview__overlay[data-kind="text"]', { hasText: phrase })); const rh = await centre(p.getByTestId('handle-rotate'));
    const R = 140; const a0 = (Math.atan2(rh.x - c0.x, -(rh.y - c0.y)) * 180) / Math.PI;
    const at = (deg) => ({ x: c0.x + R * Math.sin(((a0 + deg) * Math.PI) / 180), y: c0.y - R * Math.cos(((a0 + deg) * Math.PI) / 180) });
    await drag(p, rh, at(-33), { beforeUp: async () => { expect(/Snaps every 15/.test(await p.getByTestId('selection-readout').innerText()), 'the snap hint is not shown while turning'); } });
    await p.waitForFunction(() => document.querySelector('[data-testid="text-rotation"]') && Number(document.querySelector('[data-testid="text-rotation"]').value) !== 0);
    expect(await num(inspector(p).getByTestId('text-rotation')) === -30, `the turn did not snap to 15° steps: ${await num(inspector(p).getByTestId('text-rotation'))}`);
    await p.waitForFunction((x) => [...document.querySelectorAll('.lf-mle-preview__overlay[data-kind="text"]')].find((e) => e.textContent?.includes(x))?.style.transform === 'rotate(-30deg)', phrase, { timeout: 5000 }).catch(async () => { throw new Error(`the preview does not turn the text: ${await p.evaluate((x) => JSON.stringify([...document.querySelectorAll('.lf-mle-preview__overlay')].map((e) => [e.dataset.kind, e.style.transform, e.textContent?.slice(0, 20)])), phrase)} rot=${await inspector(p).getByTestId('text-rotation').inputValue()}`); });
    await undo(p);
    await p.waitForFunction(() => Number(document.querySelector('[data-testid="text-rotation"]')?.value) === 0);
    const rh2 = await centre(p.getByTestId('handle-rotate'));
    await p.keyboard.down('Alt');
    await drag(p, rh2, at(37));
    await p.keyboard.up('Alt');
    await p.waitForFunction(() => Number(document.querySelector('[data-testid="text-rotation"]')?.value) === 37);
    await inspector(p).getByTestId('text-rotation-reset').click();
    await p.waitForFunction(() => Number(document.querySelector('[data-testid="text-rotation"]')?.value) === 0);

    // 6. 옮기기: 가운데선에 붙고(가이드 + 이름표) · 안전영역 밖은 막지 않고 안내만 · Move inside
    await panel.getByTestId('text-position').selectOption('top-left');
    await frameBox(p).waitFor();
    const fb = await frameBox(p).boundingBox(); const pv = await p.getByTestId('editor-preview').boundingBox();
    const from = { x: fb.x + fb.width / 2, y: fb.y + fb.height / 2 };
    const centreX = pv.x + pv.width / 2; // 상자 가운데가 미리보기 가운데에서 4px 안이 되게 끈다
    await drag(p, from, { x: from.x + (centreX - from.x) + 4, y: from.y + 30 }, { beforeUp: async () => {
      expect(await p.locator('.lf-mle-sel-guide[data-axis="x"]').count() === 1 && /Centre/.test(await p.locator('.lf-mle-sel-guide[data-axis="x"]').innerText()), 'no Centre guide while moving near the middle');
      expect(/X /.test(await p.getByTestId('selection-readout').innerText()), 'no position readout while moving'); } });
    await p.waitForFunction(() => Math.abs(Number(document.querySelector('[data-testid="text-x"]')?.value) + 0) > 0);
    const fb2 = await frameBox(p).boundingBox();
    expect(Math.abs(fb2.x + fb2.width / 2 - centreX) < 1.5, `the text did not snap to the middle (${fb2.x + fb2.width / 2} vs ${centreX})`);
    await undo(p);
    // 안전영역 밖으로 (아래로 멀리) — 막지 않는다
    const fb3 = await frameBox(p).boundingBox(); const f3 = { x: fb3.x + fb3.width / 2, y: fb3.y + fb3.height / 2 };
    await drag(p, f3, { x: f3.x, y: pv.y + pv.height - 6 });
    await p.getByTestId('safe-note').waitFor();
    expect(await p.getByTestId('safe-tint').count() === 1, 'the outside of the safe zone is not tinted');
    await p.getByTestId('safe-note-move').click();
    await p.waitForFunction(() => !document.querySelector('[data-testid="safe-note"]'));
    await undo(p); await undo(p);

    // 6b. 선택 상자 · 누르는 자리는 그려진 글자에 맞는다: 글자 상자는 화면 폭의 대부분이라도 상자는 글자 폭이고, 글자를 오른쪽 끝으로 끌어도 미리보기 밖으로 나가지 않는다
    const inside = (r, within) => r.x >= within.x - 1 && r.y >= within.y - 1 && r.x + r.width <= within.x + within.width + 1 && r.y + r.height <= within.y + within.height + 1;
    const textBox = await p.locator('.lf-mle-preview__overlay[data-kind="text"]', { hasText: phrase }).boundingBox();
    const fit0 = await frameBox(p).boundingBox(); const hit0 = await hitText().boundingBox();
    expect(fit0.width < textBox.width - 20, `the selection frame (${Math.round(fit0.width)}px) is as wide as the text box (${Math.round(textBox.width)}px), not the drawn text`);
    expect(Math.abs(hit0.width - fit0.width) < 2 && Math.abs(hit0.x - fit0.x) < 2, 'the hit box is not the same as the selection frame');
    const fit0c = { x: fit0.x + fit0.width / 2, y: fit0.y + fit0.height / 2 }; const xBefore = await num(inspector(p).getByTestId('text-x'));
    await drag(p, fit0c, { x: pv.x + pv.width + 120, y: fit0c.y - 60 }); // 미리보기 오른쪽 밖까지
    await p.waitForFunction((n) => Number(document.querySelector('[data-testid="text-x"]')?.value) > n, xBefore);
    const fit1 = await frameBox(p).boundingBox(); const hit1 = await hitText().boundingBox();
    expect(inside(fit1, pv), `the selection frame sticks out of the preview after moving the text right: ${JSON.stringify(fit1)} vs ${JSON.stringify(pv)}`);
    expect(inside(hit1, { x: pv.x, y: pv.y - 10, width: pv.width, height: pv.height + 20 }), `the hit box sticks out of the preview: ${JSON.stringify(hit1)}`); // 세로는 아주 작은 글자를 누를 수 있게 넓힌 만큼 (hitMinPx)
    expect(Math.abs(fit1.x + fit1.width - (pv.x + pv.width)) < 2, `the text did not stop at the right edge of the preview (${fit1.x + fit1.width} vs ${pv.x + pv.width})`);
    await shot(p, 'moved-right');
    for (const k of ['ne', 'se']) expect(inside(await p.getByTestId(`handle-${k}`).boundingBox(), { x: pv.x - 20, y: pv.y - 20, width: pv.width + 40, height: pv.height + 40 }), `the ${k} handle is off the preview`);
    // 끌어 옮기면 저장하는 줄바꿈 폭이 글자에 맞게 좁아져 안전영역 안내(= 품질 점검과 같은 상자)가 글자와 맞는다 — 가장자리면 안내가 뜨고, Move inside가 안전영역 안으로 넣어 안내가 사라진다
    const narrowed = (await p.locator('.lf-mle-preview__overlay[data-kind="text"]', { hasText: phrase }).boundingBox()).width;
    expect(narrowed < textBox.width - 20 && narrowed < fit1.width + 30, `the stored text box was not narrowed to the drawn text when moving (${Math.round(narrowed)}px vs text ${Math.round(fit1.width)}px)`);
    await p.getByTestId('safe-note').waitFor();
    await p.getByTestId('safe-note-move').click();
    await p.waitForFunction(() => !document.querySelector('[data-testid="safe-note"]'));
    expect(inside(await frameBox(p).boundingBox(), pv), 'the selection frame left the preview after Move inside');
    await undo(p); await undo(p);

    // 6c. 키보드: 변 손잡이의 →는 저장한 상자 폭에서 시작해 넓어진다 (글자 폭으로 줄지 않는다) · Alt+Shift+↑ 글자 크기는 글자의 왼쪽 위 모서리가 제자리라 왼쪽 · 위로 밀려 나가지 않는다
    const boxEl = p.locator('.lf-mle-preview__overlay[data-kind="text"]', { hasText: phrase });
    const bw0 = (await boxEl.boundingBox()).width;
    await p.getByTestId('handle-e').focus(); await p.keyboard.press('Shift+ArrowRight');
    await p.waitForFunction(({ x, w }) => { const e = [...document.querySelectorAll('.lf-mle-preview__overlay[data-kind="text"]')].find((n) => n.textContent?.includes(x)); return !!e && e.getBoundingClientRect().width > w + 1; }, { x: phrase, w: bw0 }, { timeout: 5000 }).catch(async () => { throw new Error(`the stored text box did not widen from the side handle with → (${bw0}px → ${(await boxEl.boundingBox()).width}px)`); });
    await undo(p);
    const nw0 = await frameBox(p).boundingBox(); const sz0 = await num(inspector(p).getByTestId('text-size'));
    await hitText().focus(); await p.keyboard.press('Alt+Shift+ArrowUp');
    await p.waitForFunction((n) => Number(document.querySelector('[data-testid="text-size"]')?.value) > n, sz0);
    const nw1 = await frameBox(p).boundingBox();
    expect(nw1.x >= nw0.x - 1.5 && nw1.y >= nw0.y - 1.5 && inside(nw1, pv), `the text moved up or left while growing (${JSON.stringify(nw0)} → ${JSON.stringify(nw1)})`);
    await undo(p);
    await panel.getByTestId('text-position').selectOption('bottom-center');

    // 7. 키보드: [ ] 돌리기 · Alt+↑↓ 크기 · 손잡이에서 화살표 · Esc = 장면
    await hitText().focus();
    await p.keyboard.press(']');
    await p.waitForFunction(() => Number(document.querySelector('[data-testid="text-rotation"]')?.value) === 1);
    await p.keyboard.press('Shift+]');
    await p.waitForFunction(() => Number(document.querySelector('[data-testid="text-rotation"]')?.value) === 15);
    await p.keyboard.press('[');
    const s2 = await num(inspector(p).getByTestId('text-size'));
    await p.keyboard.press('Alt+ArrowUp');
    await p.waitForFunction((n) => Number(document.querySelector('[data-testid="text-size"]')?.value) > n, s2);
    await p.getByTestId('handle-rotate').focus();
    await p.keyboard.press('ArrowLeft');
    await p.waitForFunction(() => Number(document.querySelector('[data-testid="text-rotation"]')?.value) === 13 || Number(document.querySelector('[data-testid="text-rotation"]')?.value) === 14);
    await p.getByTestId('handle-se').focus();
    const s3 = await num(inspector(p).getByTestId('text-size'));
    await p.keyboard.press('ArrowUp');
    await p.waitForFunction((n) => Number(document.querySelector('[data-testid="text-size"]')?.value) > n, s3);
    await inspector(p).getByTestId('text-rotation-reset').click();

    // 8. 돌린 글자: 내보낸 정지 그림 = 미리보기 (같은 프레임) — 노란 배경 상자를 20° 돌려 상자 전체가 같은 자리
    await inspector(p).getByTestId('text-look-caption-box').click();
    await inspector(p).locator('select[id$="-bg-colour"]').selectOption('#f2c94c');
    await inspector(p).getByTestId('text-rotation').fill('20'); await inspector(p).getByTestId('text-rotation').press('Enter');
    await p.waitForFunction((x) => [...document.querySelectorAll('.lf-mle-preview__overlay[data-kind="text"]')].find((e) => e.textContent?.includes(x))?.style.transform === 'rotate(20deg)', phrase);
    await saved(p);
    const prevBox = await p.getByTestId('editor-preview').boundingBox();
    const bg = await p.locator('.lf-mle-preview__overlay[data-kind="text"]', { hasText: phrase }).getByTestId('text-bg').boundingBox();
    const previewBg = { x: (bg.x - prevBox.x) / prevBox.width, y: (bg.y - prevBox.y) / prevBox.height, w: bg.width / prevBox.width, h: bg.height / prevBox.height };
    await openExport(p, base, project, `kind=image&frame=${total}`);
    await p.getByRole('radio', { name: 'PNG' }).click();
    await startExport(p); await exportReady(p);
    const ex = await p.getByTestId('export-result').evaluate(async (img) => {
      await img.decode(); const w = img.naturalWidth, h = img.naturalHeight; const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, w, h).data;
      let x0 = w, y0 = h, x1 = -1, y1 = -1, n = 0;
      for (let y = Math.floor(h * 0.54); y < h; y++) for (let x = 0; x < w; x++) {
        const k = (y * w + x) * 4;
        if (d[k] > 200 && d[k] - d[k + 2] > 90 && d[k + 1] - d[k + 2] > 60 && d[k] - d[k + 1] < 90) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      return { n, box: n ? { x: x0 / w, y: y0 / h, w: (x1 - x0 + 1) / w, h: (y1 - y0 + 1) / h } : null };
    });
    expect(ex.n > 300 && ex.box, `no turned box in the exported frame: ${JSON.stringify(ex)}`);
    expect(['x', 'y', 'w', 'h'].every((k) => Math.abs(ex.box[k] - previewBg[k]) < 0.02), `the turned text differs between the export ${JSON.stringify(ex.box)} and the preview ${JSON.stringify(previewBg)}`);
    await p.goto(edit); await h1(p).filter({ hasText: title }).waitFor();
    await p.locator('.lf-mle-inspector').getByRole('tab', { name: 'Text' }).click();
    await panelOf(p).getByTestId('text-item').filter({ hasText: phrase }).click();
    await inspector(p).waitFor();
    expect(await num(inspector(p).getByTestId('text-rotation')) === 20, 'the rotation was not saved');
    await scrub(p, total);
    await inspector(p).getByTestId('text-rotation-reset').click();

    const MID = 160;
    // 9. 툴바: Style · Animation은 패널의 그 묶음으로 · Duplicate · Lock(손잡이 없음 + 안내) · Delete · Undo
    await hitText().click();
    await p.getByTestId('sel-style').click();
    await p.waitForFunction(() => { const h = [...document.querySelectorAll('.lf-mle-inspector h3')].find((x) => x.textContent === 'Style'); if (!h) return false; const r = h.getBoundingClientRect(); const box = document.querySelector('.lf-mle-inspector').getBoundingClientRect(); return r.top >= box.top - 2 && r.top < box.top + 220; }, null, { timeout: 5000 });
    // 복제는 원본 바로 뒤에 자리가 있어야 한다 — 글자를 5초로 당겨 둔다 (이 뒤로는 그 프레임에서 본다)
    await inspector(p).getByTestId('text-start').fill('5'); await inspector(p).getByTestId('text-start').press('Enter');
    await scrub(p, MID);
    await hitText().click();
    const items0 = await panel.getByTestId('text-item').count();
    await p.getByTestId('sel-duplicate').click();
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="panel-text"] [data-testid="text-item"]').length === n + 1, items0);
    await undo(p);
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="panel-text"] [data-testid="text-item"]').length === n, items0);
    await backTo(p, MID);
    await noToasts(p);
    try { await hitText().click({ timeout: 6000 }); } catch (err) {
      const info = await p.evaluate((x) => { const hs = [...document.querySelectorAll('[data-testid=text-handle]')]; const h = hs.find((e) => e.getAttribute('aria-label')?.includes(x)); const r = h?.getBoundingClientRect(); const top = r ? document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) : null; return { handles: hs.length, frame: document.querySelector('[data-testid=editor-preview]')?.getAttribute('data-frame'), rect: r && [r.x, r.y, r.width, r.height], top: top ? `${top.tagName}.${top.className}[${top.getAttribute('data-testid')}]` : null }; }, phrase);
      throw new Error(`click failed ${JSON.stringify(info)} :: ${String(err).split('\n').slice(0, 8).join(' / ')}`);
    }
    await p.getByTestId('sel-lock').click();
    await p.getByTestId('selection-locked').waitFor();
    expect(await p.getByTestId('handle-se').count() === 0 && await p.getByTestId('handle-rotate').count() === 0, 'a locked text still has handles');
    expect(/Locked/.test(await hitText().getAttribute('title') ?? ''), 'a locked text has no tooltip');
    const xLocked = await num(inspector(p).getByTestId('text-x'));
    const lb = await centre(hitText());
    await drag(p, lb, { x: lb.x - 40, y: lb.y - 30 });
    expect(await num(inspector(p).getByTestId('text-x')) === xLocked, 'a locked text moved');
    await p.getByTestId('sel-lock').click();
    await p.getByTestId('handle-se').waitFor();
    await p.getByTestId('sel-delete').click();
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="panel-text"] [data-testid="text-item"]').length === n - 1, items0);
    await undo(p);
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="panel-text"] [data-testid="text-item"]').length === n, items0);
    await backTo(p, MID);
    await saved(p);

    // 10. 요소(도형): 미리보기에서 눌러 고르기 · 모서리(비율 자유 · Shift = 비율) · 변 손잡이는 없다 · 겹치면 다시 눌러 아래 것 · 숨긴 줄
    await p.getByRole('button', { name: 'Elements' }).first().click();
    await p.getByTestId('elements-add-rect').click();
    await p.getByTestId('elements-add-rect').click();
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="element-handle"]').length === 2);
    const topHandle = p.locator('[data-testid="element-handle"][aria-pressed="true"]'); await topHandle.waitFor();
    const first = await topHandle.getAttribute('data-clip');
    expect(await p.getByTestId('handle-e').count() === 0 && await p.getByTestId('handle-se').count() === 1, 'an element should have corner handles but no side handles');
    expect(await p.getByTestId('handle-rotate').count() === 1, 'an element has no turn handle');
    await p.getByTestId('selection-frame').first().waitFor();
    // 같은 자리를 다시 누르면 그 아래 것 (TBD)
    const spot = await centre(topHandle);
    await p.mouse.click(spot.x, spot.y); // 처음 누르는 것은 그것을 고르기만 한다
    expect(await p.locator('[data-testid="element-handle"][aria-pressed="true"]').getAttribute('data-clip') === first, 'the first click on an overlapped spot should just pick the top one');
    await p.mouse.click(spot.x, spot.y);
    await p.waitForFunction((cid) => document.querySelector('[data-testid="element-handle"][aria-pressed="true"]')?.getAttribute('data-clip') !== cid, first);
    // 모서리를 끌면 도형은 비율이 자유
    const f0 = await frameBox(p).boundingBox();
    const sh = await centre(p.getByTestId('handle-se'));
    await drag(p, sh, { x: sh.x + 40, y: sh.y + 5 });
    await p.waitForFunction((w) => { const f = document.querySelector('[data-testid="selection-frame"]'); return f && f.getBoundingClientRect().width > w + 20; }, f0.width);
    const f1 = await frameBox(p).boundingBox();
    expect(Math.abs(f1.width / f1.height - f0.width / f0.height) > 0.05, 'a shape should resize freely (the proportion should change)');
    await undo(p);
    // 툴바: Opacity
    await p.getByTestId('sel-opacity').click();
    await p.getByTestId('sel-opacity-range').fill('50');
    await p.waitForFunction(() => Number(document.querySelector('[data-testid="element-opacity"]')?.value) === 50);
    // 키보드: ] 돌리기 · Esc → 장면
    await p.locator('[data-testid="element-handle"][aria-pressed="true"]').focus();
    await p.keyboard.press(']');
    await p.waitForFunction(() => Number(document.querySelector('[data-testid="element-rotation"]')?.value) === 1);
    // 숨긴 줄: 그려지지 않고 점선 자리표시만 · 손잡이 없음
    await p.getByRole('button', { name: /^Hide Shape/ }).first().click();
    await p.getByTestId('selection-hidden').waitFor();
    expect(await p.getByTestId('handle-se').count() === 0, 'a hidden element still has handles');
    await p.getByRole('button', { name: /^Show Shape|^Hide Shape/ }).first().click();
    await p.locator('[data-testid="element-handle"][aria-pressed="true"]').focus();
    await p.keyboard.press('Escape');
    await p.getByTestId('scene-selected').waitFor();

    // 11. 장면 툴바 (손잡이 없음): Split · Length · Transition · Duplicate scene · Delete scene
    const stb = p.getByRole('toolbar', { name: /Actions for/ }); await stb.waitFor();
    for (const k of ['sel-split', 'sel-length', 'sel-transition', 'sel-duplicate', 'sel-delete']) expect(await stb.getByTestId(k).count() === 1, `the scene toolbar button ${k} is missing`);
    expect(await p.getByTestId('handle-se').count() === 0, 'a selected scene should have no handles');
    await stb.getByTestId('sel-length').click();
    await p.waitForFunction(() => document.activeElement?.tagName === 'SELECT');
    // Esc는 한 단계씩, 빈 곳을 누르면 글자 · 요소 대신 장면
    await hitText().click();
    await frameBox(p).waitFor();
    const pvb = await p.getByTestId('editor-preview').boundingBox();
    await p.mouse.click(pvb.x + pvb.width * 0.5, pvb.y + pvb.height * 0.03); // 빈 곳 (위쪽 가운데 — 글자가 안전영역 아래로 자라면 아래에 안내가 뜬다)
    await p.getByTestId('scene-selected').waitFor({ timeout: 5000 });
    await shot(p, 'scene');
    await saved(p);

    // 11b. 고른 장면과 재생 헤드의 장면이 다를 때: 눌러서 다른 장면이 지워지면 안 된다.
    // 툴바는 미리보기 위에 뜨므로, 미리보기가 고른 장면을 보여 줄 때만 뜬다 (이름 · 그림 · 단추의 대상이 같은 장면)
    const blocks = p.getByTestId('tl-scene');
    const sceneRows = () => blocks.evaluateAll((els) => els.map((x) => ({ id: x.dataset.scene, name: x.querySelector('.lf-clamp1').textContent })));
    const shows = (sid) => p.waitForFunction((v) => document.querySelector('[data-testid="editor-preview"]')?.getAttribute('data-scene') === v, sid, { timeout: 5000 });
    const count = (n) => p.waitForFunction((v) => document.querySelectorAll('[data-testid="tl-scene"]').length === v, n, { timeout: 5000 });
    const rows = await sceneRows();
    expect(rows.length >= 2 && rows[0].name !== rows[1].name, `this check needs two differently named scenes: ${JSON.stringify(rows)}`);
    await blocks.nth(0).click(); await shows(rows[0].id);
    await p.getByRole('button', { name: 'Next scene' }).click(); await shows(rows[1].id);
    expect(await blocks.nth(0).getAttribute('aria-selected') === 'true', 'moving the playhead changed the selected scene');
    if (await stb.count()) {
      const said = await stb.getAttribute('aria-label');
      await stb.getByTestId('sel-delete').click(); await count(rows.length - 1);
      const left = (await sceneRows()).map((x) => x.id);
      expect(false, `the preview shows "${rows[1].name}" and the toolbar says "${said}", but its Delete removed "${rows.find((x) => !left.includes(x.id)).name}"`);
    }
    expect(await p.getByTestId('scene-selected').count() === 0, 'the preview is outlined as selected while it shows another scene');
    // 고른 장면으로 돌아오면 다시 뜨고, 이름의 장면이 지워진다
    await p.getByRole('button', { name: 'Previous scene' }).click(); await shows(rows[0].id); await stb.waitFor();
    expect(await stb.getAttribute('aria-label') === `Actions for ${rows[0].name}`, `the toolbar does not name the scene on screen: ${await stb.getAttribute('aria-label')}`);
    await stb.getByTestId('sel-delete').click(); await count(rows.length - 1);
    expect((await sceneRows()).every((x) => x.id !== rows[0].id), `Delete did not remove "${rows[0].name}"`);
    await undo(p); await count(rows.length);
    await saved(p);

    // 12. 라이트 테마에서도 같은 어두운 편집기 — axe (글자를 고른 상태)
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(edit); await h1(l).filter({ hasText: title }).waitFor();
    await scrub(l, MID);
    await l.getByRole('button', { name: `Move text: ${phrase}` }).click();
    await l.getByTestId('selection-frame').waitFor();
    await axe(l, 'light editor · selected text');
    await light.close();

    // 13. 휴대폰 390px: 손잡이 + 아래 툴바 (44px 이상, 가로로 넘치지 않음) · Edit/Style은 시트의 그 묶음으로
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(edit, { waitUntil: 'networkidle' }); await h1(m).first().waitFor();
    await m.getByTestId('text-handle').first().waitFor({ timeout: 15000 });
    // 글자 위에 도형이 겹쳐 있다 (앞에서 더한 것) — 눌림은 pickAt이 정하지만 이 확인은 다른 단추에 덮이지 않은 자리를 눌러 글자를 고른다
    const free = await m.evaluate(() => {
      for (const b of document.querySelectorAll('[data-testid=text-handle]')) {
        const r = b.getBoundingClientRect();
        for (let i = 1; i <= 7; i++) for (let j = 1; j <= 5; j++) { const x = r.x + (r.width * i) / 8, y = r.y + (r.height * j) / 6; if (document.elementFromPoint(x, y) === b) return { x, y }; }
      }
      return null;
    });
    expect(!!free, 'every part of every text on the phone is covered by another handle');
    await m.touchscreen.tap(free.x, free.y);
    await m.getByTestId('phone-selection-bar').waitFor();
    const over = await m.evaluate(() => Math.max(document.documentElement.scrollWidth - window.innerWidth, 0));
    expect(over <= 1, `the phone is ${over}px wider than the screen with a text selected`);
    const small = await m.evaluate(() => [...document.querySelectorAll('[data-testid="phone-selection-bar"] button, [data-testid="selection-frame"] button')]
      .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.width < 44 || r.height < 44); }).map((e) => e.getAttribute('data-testid') || e.getAttribute('aria-label') || e.textContent.trim()).slice(0, 8));
    expect(!small.length, `phone targets smaller than 44px: ${small.join(', ')}`);
    expect(await m.getByTestId('handle-rotate').count() === 1 && await m.getByTestId('handle-se').count() === 1, 'the phone selection has no handles');
    await shot(m, 'phone-text');
    await axe(m, 'phone · selected text with the bottom toolbar');
    await m.getByTestId('sel-style').tap();
    const sheet = m.getByRole('dialog', { name: 'Settings' }); await sheet.waitFor();
    await sheet.getByTestId('text-looks').waitFor({ timeout: 5000 }); // Style 묶음이 열렸다
    await m.getByRole('button', { name: 'Close' }).tap();
    await m.getByTestId('phone-selection-done').tap();
    await m.getByTestId('sel-split').waitFor(); // 장면 툴바
    const small2 = await m.evaluate(() => [...document.querySelectorAll('[data-testid="phone-selection-bar"] button')].filter((e) => { const r = e.getBoundingClientRect(); return r.width < 44 || r.height < 44; }).length);
    expect(small2 === 0, 'the phone scene toolbar has targets smaller than 44px');
    await shot(m, 'phone-scene');
    // 폰: 아래 툴바는 고른 장면의 이름을 말한다. 재생 헤드가 다른 장면에 있으면 Split이 그 장면을 나누므로 꺼 둔다
    const bar = m.getByTestId('phone-selection-bar'); const strip = m.getByTestId('phone-scene');
    const names = async () => (await strip.allTextContents()).map((x) => x.replace(/^\d+\. /, ''));
    const phoneShows = (sid) => m.waitForFunction((v) => document.querySelector('[data-testid="editor-preview"]')?.getAttribute('data-scene') === v, sid, { timeout: 5000 });
    const list = await names();
    await strip.nth(1).tap(); await phoneShows(rows[1].id);
    await strip.nth(0).tap(); await phoneShows(rows[0].id);
    await m.getByRole('button', { name: 'Next scene' }).tap(); await phoneShows(rows[1].id);
    expect(await bar.locator('b').textContent() === list[0], `the phone bar should name the selected scene "${list[0]}": ${await bar.locator('b').textContent()}`);
    if (!(await m.getByTestId('sel-split').isDisabled())) {
      // 장면 한가운데로 옮겨 눌러 본다 (끝에서는 나눌 수 없다)
      const mid = await m.getByTestId('editor-scrub').evaluate((el) => Number(el.value)) + 20; await scrub(m, mid);
      await m.getByTestId('sel-split').tap(); await m.waitForTimeout(500);
      expect(false, `the phone bar says "${list[0]}" but its Split changed the scenes to ${JSON.stringify(await names())}`);
    }
    await m.getByTestId('sel-delete').tap();
    await m.waitForFunction((n) => document.querySelectorAll('[data-testid="phone-scene"]').length === n, list.length - 1, { timeout: 5000 });
    expect((await names()).join() === list.slice(1).join(), `the phone bar's Delete should remove "${list[0]}": ${JSON.stringify(await names())}`);
    await phone.close();

    // 14. 정리
    await p.goto(`${base}${project}`); await h1(p).first().waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);

    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
