// Media Lab v2 편집기 · 글자 모양 · 움직임 · 글자 카드 (슬라이스 C — FT-C01~C07 · CM01~CM03, MEDIA_LAB_V2): 내 작품(E2E Car)으로 프로젝트 →
// Style: Looks(Outline · Caption box) · 글꼴 · 외곽선 · 그림자 · 배경 상자가 미리보기에 보이고, Custom 표시 · 저장 후 다시 열어도 남는다 →
// 내보낸 정지 그림(같은 프레임)이 미리보기와 같은 자리 · 같은 상자 · 같은 외곽선이다 (글꼴을 다 불러온 뒤에 그린다) →
// Animation: 예전 페이드는 In · Fade로 읽힌다 · Rise 같은 프리셋 · 스크럽한 프레임마다 같은 그림(앞뒤로 움직여도) · Loop · Play preview(움직임 줄이기에서는 건너뜀) →
// 글자 카드(Lower third): 연결 글자 2개가 한 번에 들어가고 Undo 한 번에 같이 사라진다 → axe(다크 · 라이트) · 휴대폰 390px 시트(Words · Style · Animation · Time, 넘치지 않음 · 44px)
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';
import { openExport, startExport, exportReady } from '../export-panel.mjs';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab v2 editor: text looks, animation and text cards (preview = exported frame), phone sheet',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/147-${n}.png` }); };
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
    /** 미리보기의 글자 줄 (고른 글자 하나만 있는 프레임에서 — 문구로 찾는다) */
    const overlay = (page, text) => page.locator('.lf-mle-preview__overlay[data-kind="text"]', { hasText: text });
    const lines = (page, text) => overlay(page, text).locator('.lf-mle-txt-line');
    const rel = async (page, loc) => {
      const box = await page.getByTestId('editor-preview').boundingBox(); const r = await loc.first().boundingBox();
      return { x: (r.x - box.x) / box.width, y: (r.y - box.y) / box.height, w: r.width / box.width, h: r.height / box.height };
    };
    const near = (a, b2, tol) => ['x', 'y', 'w', 'h'].every((k) => Math.abs(a[k] - b2[k]) <= tol);

    // 1. 프로젝트: 내 작품 E2E Car · 9:16
    await p.goto(`${base}/studio/media/new`);
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    const title = `E2E Car · Style ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `/studio/media/projects/${id}`;
    const edit = `${base}${project}/edit?mode=fine`;
    await p.goto(edit);
    await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
    await saved(p);
    const total = Number(await p.getByTestId('editor-scrub').getAttribute('max')); // 마지막 프레임

    // 2. 글자 하나: Caption (끝에 4초) — 페이드 0.3초가 In · Fade로 읽힌다
    await p.locator('.lf-mle-inspector').getByRole('tab', { name: 'Text' }).click();
    const panel = panelOf(p); await panel.waitFor();
    await scrub(p, total - 119); // 영상 끝에서 4초 앞: 새 글자가 끝까지 이어져 마지막 프레임(정지 그림)에 보인다
    await panel.getByTestId('text-add-caption').click();
    await inspector(p).waitFor();
    const phrase = `Style ${RUN}`;
    await panel.getByTestId('text-words').fill(phrase);
    await panel.getByTestId('text-size').fill('80'); await panel.getByTestId('text-size').press('Enter');
    await p.waitForFunction((x) => [...document.querySelectorAll('.lf-mle-preview__overlay')].some((e) => e.textContent?.includes(x)), phrase);
    expect(await inspector(p).getByTestId('anim-slots').count() === 1, 'the Animation slots are missing');
    // 칸 이름은 짧게(In · Out · Loop), 고른 효과 이름은 아래 줄 (한국어에서 이름이 칸 안에 끼지 않게)
    const summary = async () => (await inspector(p).getByTestId('anim-summary').innerText()).replace(/\s+/g, ' ');
    expect(/^In Fade Out None Loop None$/.test(await summary()), `the old 0.3 s fade is not read as In Fade: ${await summary()}`);
    expect(await inspector(p).getByTestId('anim-slots').getByRole('radio', { name: 'In Fade', exact: true }).count() === 1, 'the In slot does not carry the effect name for assistive tech');
    expect(await inspector(p).getByTestId('anim-in-length').inputValue() === '0.3', 'the In · Fade length should be the old 0.3 s fade');
    await scrub(p, total);
    await p.waitForFunction((x) => [...document.querySelectorAll('.lf-mle-preview__overlay')].some((e) => e.textContent?.includes(x)), phrase);

    // 3. Style 묶음: 샘플 · Looks · Custom
    expect(await inspector(p).getByTestId('text-sample').count() === 1, 'the style sample is missing');
    expect(await inspector(p).getByTestId('text-looks').getByRole('button').count() === 5, 'there should be five looks');
    expect(await inspector(p).getByTestId('text-look-clean').getAttribute('aria-pressed') === 'true', 'a plain text should show “Clean”');
    await inspector(p).getByTestId('text-look-outline').click();
    await p.waitForFunction((x) => { const l = [...document.querySelectorAll('.lf-mle-preview__overlay[data-kind="text"]')].find((e) => e.textContent?.includes(x))?.querySelector('.lf-mle-txt-line'); return l && parseFloat(getComputedStyle(l).webkitTextStrokeWidth) > 0; }, phrase);
    expect(await inspector(p).getByTestId('text-look-outline').getAttribute('aria-pressed') === 'true', 'Outline is not shown as chosen');
    expect(await inspector(p).getByTestId('text-outline').isChecked(), 'the Outline switch is off after picking the Outline look');
    // 외곽선 두께를 바꾸면 Custom
    await inspector(p).getByTestId('text-outline-width').fill('4'); await inspector(p).getByTestId('text-outline-width').press('Enter');
    await inspector(p).getByTestId('text-look-custom').waitFor();
    expect(await inspector(p).getByTestId('text-look-outline').getAttribute('aria-pressed') === 'false', 'Outline should not stay chosen after an edit');
    // Soft shadow → 그림자 CSS
    await inspector(p).getByTestId('text-look-soft-shadow').click();
    await p.waitForFunction((x) => { const l = [...document.querySelectorAll('.lf-mle-preview__overlay[data-kind="text"]')].find((e) => e.textContent?.includes(x))?.querySelector('.lf-mle-txt-line'); return l && getComputedStyle(l).textShadow !== 'none' && parseFloat(getComputedStyle(l).webkitTextStrokeWidth) === 0; }, phrase);
    // 글꼴: Noto Serif — 불러오는 동안 안내, 다 불러오면 미리보기 글꼴이 바뀐다
    await inspector(p).getByTestId('text-font').selectOption('noto-serif');
    await p.waitForFunction((x) => { const l = [...document.querySelectorAll('.lf-mle-preview__overlay[data-kind="text"]')].find((e) => e.textContent?.includes(x))?.querySelector('.lf-mle-txt-lines'); return l && getComputedStyle(l).fontFamily.includes('Noto Serif KR') && document.fonts.check('400 48px "Noto Serif KR"', 'Style'); }, phrase, { timeout: 30000 });
    await p.waitForFunction(() => !document.querySelector('[data-testid="text-font-loading"]'), null, { timeout: 30000 });
    // 굵기: 이 글꼴이 가진 것만 (Regular · Bold)
    const weights = await inspector(p).locator('select').evaluateAll((els) => els.filter((e) => [...e.options].some((o) => o.text === 'Bold')).map((e) => [...e.options].map((o) => o.text)));
    expect(weights.some((w) => w.join() === 'Regular,Bold'), `Noto Serif should offer only Regular and Bold: ${JSON.stringify(weights)}`);
    // Caption box Look: 글자색 · 배경 상자
    await inspector(p).getByTestId('text-look-caption-box').click();
    await overlay(p, phrase).getByTestId('text-bg').waitFor();
    // 상자 색을 노랑으로 — 차 · 배경에 없는 색이라 내보낸 그림에서 상자만 찾을 수 있다
    await inspector(p).locator('select[id$="-bg-colour"]').selectOption('#f2c94c');
    await p.waitForFunction((x) => [...document.querySelectorAll('.lf-mle-preview__overlay[data-kind="text"]')].find((e) => e.textContent?.includes(x))?.querySelector('[data-testid="text-bg"]')?.style.background.includes('242, 201, 76'), phrase);
    await settle(p); await shot(p, 'caption-box');
    await axe(p, 'dark editor · Style group (caption box)');

    // 4. 저장 · 다시 열어도 남는다
    await saved(p);
    await p.reload(); await h1(p).filter({ hasText: title }).waitFor();
    await p.locator('.lf-mle-inspector').getByRole('tab', { name: 'Text' }).click();
    await panelOf(p).getByTestId('text-item').filter({ hasText: phrase }).click();
    await inspector(p).waitFor();
    await inspector(p).getByTestId('text-look-custom').waitFor(); // 상자 색을 고쳐서 Custom — 저장된 모양이 그대로 읽힌다
    expect(await inspector(p).locator('select[id$="-bg-colour"]').inputValue() === '#f2c94c', 'the background colour was not saved');
    expect(await inspector(p).getByTestId('text-font').inputValue() === 'noto-serif', 'the font was not saved');
    await scrub(p, total);
    await overlay(p, phrase).getByTestId('text-bg').waitFor();

    // 5. 내보낸 정지 그림 = 미리보기 (같은 프레임): 배경 상자가 같은 자리 · 같은 크기 (글꼴을 다 불러온 뒤 그린다)
    await saved(p);
    const previewBg = await rel(p, overlay(p, phrase).getByTestId('text-bg'));
    // 글자 자리(기준선): Noto Serif는 ascent + descent가 1em보다 커서 줄 안의 글자 자리가 글꼴마다 다르다 — 내보낸 글자의 위아래가 미리보기와 같다 (프레임 높이의 1.5% 안)
    const pbox = await p.getByTestId('editor-preview').boundingBox();
    const shotPng = (await p.screenshot({ clip: pbox, animations: 'allow', caret: 'initial' })).toString('base64');
    const previewInk = await p.evaluate(async ({ b64, bg }) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); const bmp = await createImageBitmap(new Blob([bytes]));
      const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; const g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
      const x0 = Math.floor(bg.x * c.width), x1 = Math.ceil((bg.x + bg.w) * c.width), y0 = Math.floor(bg.y * c.height), y1 = Math.ceil((bg.y + bg.h) * c.height);
      const d = g.getImageData(x0, y0, x1 - x0, y1 - y0).data; let i0 = 1e9, i1 = -1;
      for (let y = 0; y < y1 - y0; y++) for (let x = 0; x < x1 - x0; x++) { const k = (y * (x1 - x0) + x) * 4; if (d[k] < 90 && d[k + 1] < 90 && d[k + 2] < 90) { if (y < i0) i0 = y; if (y > i1) i1 = y; } }
      return i1 < 0 ? null : { y0: (y0 + i0) / c.height, y1: (y0 + i1 + 1) / c.height };
    }, { b64: shotPng, bg: previewBg });
    const exported = async (frame, find) => {
      await openExport(p, base, project, `kind=image&frame=${frame}`);
      await p.getByRole('radio', { name: 'PNG' }).click();
      await startExport(p); await exportReady(p);
      return p.getByTestId('export-result').evaluate(async (img, f) => {
        await img.decode(); const w = img.naturalWidth, h = img.naturalHeight; const c = document.createElement('canvas'); c.width = w; c.height = h;
        const g = c.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, w, h).data;
        let x0 = w, y0 = h, x1 = -1, y1 = -1, n = 0;
        for (let y = Math.floor(h * 0.55); y < h; y++) for (let x = 0; x < w; x++) {
          const k = (y * w + x) * 4;
          if (f.kind === 'yellow' ? d[k] > 110 && d[k] - d[k + 2] > 70 && d[k + 1] - d[k + 2] > 45 && d[k] - d[k + 1] < 90 : Math.abs(d[k] - 229) < 25 && Math.abs(d[k + 1] - 103) < 35 && Math.abs(d[k + 2] - 79) < 35) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        }
        // 상자 안의 글자(어두운 픽셀) 위아래 — 글꼴마다 다른 줄 안의 글자 자리(기준선)가 미리보기와 같은지 본다
        let ink = null;
        if (f.kind === 'yellow' && n) {
          let i0 = h, i1 = -1;
          for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const k = (y * w + x) * 4; if (d[k] < 90 && d[k + 1] < 90 && d[k + 2] < 90) { if (y < i0) i0 = y; if (y > i1) i1 = y; } }
          if (i1 >= 0) ink = { y0: i0 / h, y1: (i1 + 1) / h };
        }
        return { w, h, n, ink, box: n ? { x: x0 / w, y: y0 / h, w: (x1 - x0 + 1) / w, h: (y1 - y0 + 1) / h } : null };
      }, find);
    };
    const exA = await exported(total, { kind: 'yellow' });
    expect(exA.n > 500 && exA.box, `no background box in the exported frame: ${JSON.stringify(exA)}`);
    expect(near(exA.box, previewBg, 0.02), `the exported box ${JSON.stringify(exA.box)} differs from the preview ${JSON.stringify(previewBg)}`);
    expect(previewInk && exA.ink && Math.abs(previewInk.y0 - exA.ink.y0) < 0.015 && Math.abs(previewInk.y1 - exA.ink.y1) < 0.015,
      `the exported glyphs ${JSON.stringify(exA.ink)} sit differently in the line than the preview ${JSON.stringify(previewInk)}`);

    // 6. Animation: 새 슬롯 — In · Rise. 스크럽한 프레임마다 같은 그림 (앞뒤로 움직여도)
    const reopen = async () => {
      await p.goto(edit); await h1(p).filter({ hasText: title }).waitFor();
      await p.locator('.lf-mle-inspector').getByRole('tab', { name: 'Text' }).click();
      await panelOf(p).getByTestId('text-item').filter({ hasText: phrase }).click();
      await inspector(p).waitFor();
    };
    await reopen();
    await inspector(p).getByTestId('anim-rise').click();
    const rise = (await inspector(p).getByTestId('anim-summary').innerText()).replace(/\s+/g, ' ');
    expect(/^In Rise /.test(rise), `In Rise is not shown: ${rise}`);
    await inspector(p).getByTestId('anim-in-length').fill('1'); await inspector(p).getByTestId('anim-in-length').press('Enter');
    // 클립 시작 프레임
    const startFrame = Math.round(Number(await inspector(p).getByTestId('text-start').inputValue()) * 30);
    const tf = async (f) => { await scrub(p, f); return p.evaluate((x) => { const o = [...document.querySelectorAll('.lf-mle-preview__overlay[data-kind="text"]')].find((e) => e.textContent?.includes(x)); const l = o?.querySelector('.lf-mle-txt-lines'); return o ? { transform: l.style.transform, opacity: Number(getComputedStyle(o).opacity) } : null; }, phrase); };
    const at3 = await tf(startFrame + 7);
    expect(at3 && /translate\(0px, [1-9]/.test(at3.transform) && at3.opacity < 1, `Rise should lift the text from below at its first frames: ${JSON.stringify(at3)}`);
    const settledAt = await tf(startFrame + 40);
    expect(settledAt && settledAt.transform === '' && settledAt.opacity === 1, `the text should be settled after the In animation: ${JSON.stringify(settledAt)}`);
    const again3 = await tf(startFrame + 7);
    expect(JSON.stringify(again3) === JSON.stringify(at3), `scrubbing away and back changed the picture: ${JSON.stringify(at3)} vs ${JSON.stringify(again3)}`);
    // 그 프레임의 내보낸 그림도 같은 자리 (움직이는 중): 배경 상자가 미리보기와 같다
    await saved(p);
    const previewMid = await rel(p, overlay(p, phrase).getByTestId('text-bg'));
    const exMid = await exported(startFrame + 7, { kind: 'yellow' });
    expect(exMid.n > 200 && exMid.box && near(exMid.box, previewMid, 0.02), `the exported frame in the middle of Rise ${JSON.stringify(exMid.box)} differs from the preview ${JSON.stringify(previewMid)}`);
    await reopen();

    // 외곽선: Outline Look → 내보낸 그림의 빨간 외곽선이 미리보기 글자와 같은 자리 (가운데 · 크기)
    await inspector(p).getByTestId('text-look-outline').click();
    await scrub(p, total);
    await p.waitForFunction((x) => parseFloat(getComputedStyle([...document.querySelectorAll('.lf-mle-preview__overlay[data-kind="text"]')].find((e) => e.textContent?.includes(x))?.querySelector('.lf-mle-txt-line') ?? document.body).webkitTextStrokeWidth) > 0, phrase);
    await saved(p);
    const lineBox = await rel(p, lines(p, phrase));
    const exB = await exported(total, { kind: 'red' });
    expect(exB.n > 200 && exB.box, `no outline in the exported frame: ${JSON.stringify(exB)}`);
    const c = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
    expect(Math.abs(c(exB.box).x - c(lineBox).x) < 0.02 && Math.abs(c(exB.box).y - c(lineBox).y) < 0.02 && Math.abs(exB.box.w - lineBox.w) < 0.05,
      `the exported outline ${JSON.stringify(exB.box)} is not where the preview text is ${JSON.stringify(lineBox)}`);
    await reopen();

    // Looks 칩: 모양을 고르고 저장 → 다시 열어도 그 칩이 눌려 있다 (서버가 키 순서를 바꿔 돌려줘도 같은 모양으로 읽는다)
    for (const look of ['soft-shadow', 'outline', 'caption-box']) {
      await inspector(p).getByTestId(`text-look-${look}`).click();
      await saved(p);
      await reopen();
      expect(await inspector(p).getByTestId(`text-look-${look}`).getAttribute('aria-pressed') === 'true', `after saving and reopening the ${look} look is not shown as chosen`);
      expect(await inspector(p).getByTestId('text-look-custom').count() === 0, `the ${look} look shows “Custom” after reopening`);
    }
    await inspector(p).getByTestId('text-look-outline').click(); await saved(p);

    // Out · Slide (오른쪽으로), 클립 끝 가까이
    await inspector(p).getByTestId('anim-slots').getByRole('radio', { name: /^Out/ }).click();
    await inspector(p).getByTestId('anim-slide').click();
    await inspector(p).getByRole('radio', { name: 'Right' }).click();
    const endFrame = total; // 클립이 영상 끝에서 끝난다
    const out = await tf(endFrame - 1);
    expect(out && /translate\([1-9]/.test(out.transform), `Slide out to the right should shift the text right at the last frame: ${JSON.stringify(out)}`);
    // Typewriter · Letter by letter: 글자별로 보인다 (모두 그대로 있고 일부만 투명)
    await inspector(p).getByTestId('anim-slots').getByRole('radio', { name: /^In/ }).click();
    await inspector(p).getByTestId('anim-letters').click();
    await scrub(p, startFrame + 4);
    const spans = await overlay(p, phrase).locator('.lf-mle-txt-line span').evaluateAll((els) => els.map((e) => Number(e.style.opacity)));
    expect(spans.length > 5 && spans.some((o) => o < 1) && spans.some((o) => o > 0) && spans.join('').length > 0, `Letter by letter should fade the letters in order: ${spans.join(',')}`);
    expect(spans.every((o, i) => i === 0 || o <= spans[i - 1] + 1e-9), `the letters should appear from the first to the last: ${spans.join(',')}`);
    await inspector(p).getByTestId('anim-typewriter').click();
    await scrub(p, startFrame + 4);
    const typed = await overlay(p, phrase).locator('.lf-mle-txt-line span').evaluateAll((els) => els.map((e) => Number(e.style.opacity)));
    expect(typed.some((o) => o === 1) && typed.some((o) => o === 0), `Typewriter should show the first letters only: ${typed.join(',')}`);
    // 문구는 그대로 읽힌다 (보조 기술 · 다른 시나리오가 글을 읽는다)
    expect((await overlay(p, phrase).innerText()).replace(/\s+/g, ' ').includes(phrase), 'the text is no longer readable while it types in');

    // Loop · Float: In이 끝난 뒤 위아래로, 두 프레임은 서로 다르다
    await inspector(p).getByTestId('anim-slots').getByRole('radio', { name: /^Loop/ }).click();
    await inspector(p).getByTestId('anim-float').click();
    expect(await inspector(p).getByTestId('anim-loop-cycle').count() === 1, 'the Loop cycle field is missing');
    await inspector(p).getByTestId('anim-loop-cycle').fill('1'); await inspector(p).getByTestId('anim-loop-cycle').press('Enter');
    const l1 = await tf(startFrame + 60), l2 = await tf(startFrame + 68), l1b = await tf(startFrame + 60);
    expect(l1.transform !== '' && l1.transform !== l2.transform, `Float should move between frames: ${l1.transform} / ${l2.transform}`);
    expect(l1.transform === l1b.transform, 'Float is not the same picture when the same frame is shown again');
    await settle(p); await shot(p, 'animation');
    await axe(p, 'dark editor · Animation group');

    // Play preview: 한 번 재생해 끝난다 · 움직임을 줄이는 기기에서는 재생하지 않는다
    await scrub(p, startFrame);
    await inspector(p).getByTestId('anim-play').click();
    await inspector(p).getByTestId('anim-play').getByText('Stop').waitFor({ timeout: 2000 });
    await p.waitForFunction((f) => Number(document.querySelector('[data-testid="editor-preview"]')?.getAttribute('data-frame')) > f + 2, startFrame, { timeout: 5000 });
    await inspector(p).getByTestId('anim-play').click(); // Stop
    await inspector(p).getByTestId('anim-play').getByText('Play preview').waitFor();
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await scrub(p, startFrame);
    await inspector(p).getByTestId('anim-play').click();
    await p.waitForFunction((f) => Number(document.querySelector('[data-testid="editor-preview"]')?.getAttribute('data-frame')) >= f, startFrame);
    expect(await inspector(p).getByTestId('anim-play').innerText() === 'Play preview', 'with reduced motion the preview should not start playing');
    expect((await inspector(p).innerText()).includes('asks for less motion'), 'reduced motion is not explained');
    await p.emulateMedia({ reducedMotion: 'no-preference' });
    // 길이 한도: 클립의 절반 — 더 길게 넣으면 한도에서 멈춘다 (조용히 자르지 않고 말해 준다)
    await inspector(p).getByTestId('anim-slots').getByRole('radio', { name: /^In/ }).click();
    await inspector(p).getByTestId('anim-in-length').fill('3'); await inspector(p).getByTestId('anim-in-length').press('Enter');
    const len = Number(await inspector(p).getByTestId('text-length').inputValue());
    expect(Number(await inspector(p).getByTestId('anim-in-length').inputValue()) <= len / 2 + 0.05, 'the In length went past half of the clip');
    await saved(p);

    // 7. 글자 카드: Lower third → 연결 글자 2개 · 한 번에 · Undo 한 번에 같이 사라진다
    await inspector(p).getByRole('button', { name: 'Done with this text' }).click();
    await scrub(p, 60);
    const before = await panel.getByTestId('text-item').count();
    for (const k of ['title-card', 'lower-third', 'ending-card']) expect(await panel.getByTestId(`text-card-${k}`).count() === 1, `the ${k} card is missing`);
    await panel.getByTestId('text-card-lower-third').click();
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="panel-text"] [data-testid="text-item"]').length === n + 2, before);
    await p.getByText('Lower third added').waitFor();
    expect(await inspector(p).count() === 1, 'the first card text should be selected');
    const texts = (await panel.getByTestId('text-item').allInnerTexts()).join(' | ');
    expect(texts.includes('E2E Car') && /parts?/.test(texts), `the card should carry the work name and the parts count: ${texts}`);
    // 연결 글자: 직접 쓴 글이 아니다 (바인딩 칸이 작품 값)
    expect(await inspector(p).getByTestId('text-binding').inputValue() === 'title', 'the first card text should be linked to the work name');
    await saved(p);
    await p.locator('.ult-toast').getByRole('button', { name: 'Undo' }).last().click(); // 토스트의 Undo (맨 위 막대의 Undo가 아니다)
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="panel-text"] [data-testid="text-item"]').length === n, before);
    // 카드를 넣은 뒤 다른 편집을 하면 토스트의 Undo는 엉뚱한 것을 되돌리지 않는다 (알림만)
    await panel.getByTestId('text-card-title-card').click();
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="panel-text"] [data-testid="text-item"]').length === n + 2, before);
    await inspector(p).getByTestId('text-size').fill('50'); await inspector(p).getByTestId('text-size').press('Enter');
    await p.locator('.ult-toast').getByRole('button', { name: 'Undo' }).last().click();
    await p.getByText('Something else changed after this card').waitFor();
    expect(await panel.getByTestId('text-item').count() === before + 2, 'the card toast Undo undid something after another edit');
    await p.getByRole('button', { name: 'Undo', exact: true }).first().click(); await p.getByRole('button', { name: 'Undo', exact: true }).first().click(); // 맨 위 막대의 되돌리기: 크기 · 카드
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="panel-text"] [data-testid="text-item"]').length === n, before);
    // Ending card: 작품 주소가 없으면 그 줄만 빠진다고 미리 알린다
    const endingHint = await panel.getByTestId('text-card-ending-card').innerText();
    const want = /Needs/.test(endingHint) ? 2 : 3;
    await panel.getByTestId('text-card-ending-card').click();
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="panel-text"] [data-testid="text-item"]').length === n, before + want);
    await p.locator('.ult-toast').getByRole('button', { name: 'Undo' }).last().click();
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="panel-text"] [data-testid="text-item"]').length === n, before);

    // 7b. 글꼴 파일 요청이 멈춰도 내보내기는 멈추지 않는다: 시간(TEXT_FONT_LOAD) 뒤 대체 글꼴로 그리고 한 줄로 알린다
    await saved(p);
    const stall = () => { /* 응답하지 않는다 */ };
    const stallUrl = /noto-serif.*\.woff2?(\?.*)?$/;
    await p.route(stallUrl, stall);
    await openExport(p, base, project, `kind=image&frame=${total}`);
    await p.getByRole('radio', { name: 'PNG' }).click();
    await startExport(p);
    await p.getByTestId('export-font-notice').waitFor({ timeout: 60000 });
    await exportReady(p, 90000);
    expect((await p.getByTestId('export-font-notice').innerText()).includes('Noto Serif'), 'the font notice should name the font');
    await p.unroute(stallUrl, stall);

    // 8. 라이트 테마에서도 같은 어두운 편집기 — axe (Style · Animation)
    await saved(p);
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(edit); await h1(l).filter({ hasText: title }).waitFor();
    await l.locator('.lf-mle-inspector').getByRole('tab', { name: 'Text' }).click();
    await panelOf(l).getByTestId('text-item').filter({ hasText: phrase }).click();
    await inspector(l).waitFor();
    await axe(l, 'light editor · Style and Animation');
    await light.close();

    // 9. 휴대폰 390px: 시트의 Text — Words · Style · Animation · Time 넷으로 나뉘고, 넘치지 않고, 44px 이상
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(edit, { waitUntil: 'networkidle' }); await h1(m).first().waitFor();
    await m.getByRole('button', { name: 'More settings' }).click();
    const sheet = m.getByRole('dialog', { name: 'Settings' }); await sheet.waitFor();
    await sheet.getByRole('tab', { name: 'Text' }).click();
    await sheet.getByTestId('panel-text').waitFor();
    const check = async (label) => {
      await settle(m);
      const over = await m.evaluate(() => Math.max(document.documentElement.scrollWidth - window.innerWidth, ...[...document.querySelectorAll('.lf-mle-sheet__panel')].map((e) => e.scrollWidth - e.clientWidth)));
      expect(over <= 1, `${label}: the phone sheet is ${over}px wider than the phone`);
      const small = await m.evaluate(() => [...document.querySelectorAll('.lf-mle-sheet [data-testid="panel-text"] :is(button, a, select, input:not([role="switch"]), textarea)')]
        .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.height < 44 || (e.tagName !== 'INPUT' && e.tagName !== 'TEXTAREA' && r.width < 44)); })
        .map((e) => e.getAttribute('aria-label') || e.getAttribute('data-testid') || e.id || e.textContent?.trim()).slice(0, 8));
      expect(!small.length, `${label}: targets smaller than 44px: ${small.join(', ')}`);
      const sw = await m.evaluate(() => [...document.querySelectorAll('.lf-mle-sheet [data-testid="panel-text"] label:has(input[role="switch"])')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height < 44; }).length);
      expect(sw === 0, `${label}: ${sw} switches are smaller than 44px tall`);
      await axe(m, `phone sheet · ${label}`);
    };
    await check('Add text · cards');
    expect(await sheet.getByTestId('text-card-lower-third').count() === 1, 'the cards are missing on the phone');
    await sheet.getByTestId('text-item').filter({ hasText: phrase }).click();
    await sheet.getByTestId('text-inspector').waitFor();
    expect(await sheet.getByTestId('text-parts').getByRole('radio').count() === 4, 'the phone sheet should split the text into four parts');
    for (const part of ['Words', 'Style', 'Animation', 'Time']) {
      await sheet.getByTestId('text-parts').getByRole('radio', { name: part }).click();
      if (part === 'Style') await sheet.getByTestId('text-looks').waitFor();
      if (part === 'Animation') await sheet.getByTestId('anim-presets').waitFor();
      await check(part);
      if (part === 'Style') await shot(m, 'phone-style');
      if (part === 'Animation') await shot(m, 'phone-animation');
    }
    await phone.close();

    // 9b. 작품에 창작자 이름이 없으면 글자 카드가 빠진 정보를 한 줄로 알린다 (조각을 이어 붙인 문장이 아니다)
    await saved(p);
    execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', `update media_projects set snapshot = jsonb_set(snapshot, '{work,creator}', 'null'::jsonb) where id = '${id}'`]);
    await p.goto(edit); await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
    await p.locator('.lf-mle-inspector').getByRole('tab', { name: 'Text' }).click();
    const noCreator = panelOf(p).getByTestId('text-card-title-card'); await noCreator.waitFor();
    const needs = await noCreator.locator('.lf-mle-txt-need').allInnerTexts();
    expect(needs.length === 1 && needs[0] === 'Needs a creator name', `the Title card hint without a creator: ${JSON.stringify(needs)}`);
    expect(!/Needs [^\n]*,/.test(await noCreator.innerText()), 'the missing info is joined into one sentence');

    // 10. 정리
    await p.goto(`${base}${project}`); await h1(p).first().waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);

    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
