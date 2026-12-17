// Media Lab 글자는 모델 위에 얹힌다 (MEDIA_LAB_V2): Cinematic Showcase · 내 작품(E2E Car) → Template 미리보기에서 제목을 모델 한가운데로 끌어 올려도 모델의 크기 · 자리가
// 그대로이고(data-model-box — 끄는 동안 매 걸음 같은 값), 미리보기 상자의 크기도 그대로이며(고르기 · 끌기 · 놓기 · 도구 줄 · 안전영역 띠), 글자는 모델 위에 그려진다
// (DOM 순서 · 글자를 숨겼을 때와 화면이 다르다) → 아래 비율 · 다시 열기 · 원래 자리로 뒤에도 모델이 같다 → Fine-tune에서도 끌어 옮겨 같은 일(편집기 미리보기 data-model-box · 크기)
// → 내보낸 정지 그림에서 글자 상자(노란 배경)가 모델 위에 통째로 그려진다 → axe(다크 · 라이트) · 폰 390px(탭으로 고르기 · 화살표 키로 옮기기 · 44px · 가로 넘침 없음). 끝나면 프로젝트를 지운다.
import { AxeBuilder } from '@axe-core/playwright';
import { openExport, startExport, exportReady } from '../export-panel.mjs';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab text over the model: a moved text sits on top, the model keeps its size and place, the preview never resizes, export draws the text over the model, phone',
  tags: ['media', 'studio', 'a11y', 'mobile', 'text'],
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
    const savedQ = (page) => page.locator('.lf-mq-save[data-state="saved"]').waitFor({ timeout: 15000 });
    const savedF = (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const title = (page) => page.locator('[data-testid="quick-text"][data-clip^="text-title"]').first();
    const loaded = (page) => page.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 });
    const seekQ = (page, f) => page.locator('.lf-mq-transport__scrub').evaluate((el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true }));
    }, f);
    const seekF = (page, f) => page.getByTestId('editor-scrub').evaluate((el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true }));
    }, f).then(() => page.waitForFunction((v) => document.querySelector('[data-testid="editor-preview"]')?.getAttribute('data-frame') === String(v), f));
    /** 제목이 보이는 첫 프레임 (지금 보이면 그대로) */
    const toTitle = async (page) => {
      if (await title(page).count()) return;
      const last = Number(await page.locator('.lf-mq-transport__scrub').getAttribute('max'));
      for (let f = 0; f <= last; f += 10) { await seekQ(page, f); if (await title(page).count()) return; }
      throw new Error('no frame shows the title');
    };
    const near = (a, c, tol) => Math.abs(a - c) <= tol;
    /** 미리보기 상자 · 모델 상자(0..1)를 지금 읽는다. sel = 미리보기 요소의 test id */
    const read = async (page, id) => {
      const el = page.getByTestId(id); const r = await el.boundingBox(); const m = (await el.getAttribute('data-model-box'))?.split(',').map(Number) ?? null;
      return { w: r.width, h: r.height, x: r.x, y: r.y, model: m && { x: m[0], y: m[1], w: m[2], h: m[3] } };
    };
    const sameView = (a, c, label) => {
      expect(near(a.w, c.w, 0.6) && near(a.h, c.h, 0.6) && near(a.x, c.x, 0.6) && near(a.y, c.y, 0.6), `${label}: the preview moved or resized (${a.w.toFixed(1)}×${a.h.toFixed(1)}@${a.x.toFixed(1)},${a.y.toFixed(1)} → ${c.w.toFixed(1)}×${c.h.toFixed(1)}@${c.x.toFixed(1)},${c.y.toFixed(1)})`);
    };
    const sameModel = (a, c, label) => {
      expect(a.model && c.model, `${label}: no model box to compare`);
      expect(['x', 'y', 'w', 'h'].every((k) => near(a.model[k], c.model[k], 0.0006)), `${label}: the model changed — ${JSON.stringify(a.model)} → ${JSON.stringify(c.model)}`);
    };
    const share = (box, m) => { // 글자 상자(미리보기 기준 0..1) 중 모델 상자와 겹치는 몫
      const ox = Math.max(0, Math.min(box.x + box.w, m.x + m.w) - Math.max(box.x, m.x)), oy = Math.max(0, Math.min(box.y + box.h, m.y + m.h) - Math.max(box.y, m.y));
      return (ox * oy) / (box.w * box.h);
    };
    const relBox = (loc, pb) => loc.boundingBox().then((r) => ({ x: (r.x - pb.x) / pb.width, y: (r.y - pb.y) / pb.height, w: r.width / pb.width, h: r.height / pb.height }));
    const drag = async (page, from, to, each) => {
      await page.mouse.move(from.x, from.y); await page.mouse.down();
      const steps = 8;
      for (let i = 1; i <= steps; i++) { await page.mouse.move(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps); await page.waitForTimeout(90); if (each) await each(i); }
      await page.mouse.up();
    };

    // 1. Cinematic Showcase · 9:16 새 프로젝트 → Template 모드
    await p.goto(`${base}/tools/media/templates/cinematic-reveal`);
    await p.getByRole('link', { name: 'Use this template' }).click();
    await p.waitForURL(/\/studio\/media\/new\?template=cinematic-reveal/);
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    const name = `E2E Car · Text over ${RUN}`;
    await p.getByLabel('Project name').fill(name);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/(edit|check)$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `${base}/studio/media/projects/${id}`;
    await p.goto(`${project}/edit`);
    await h1(p).filter({ hasText: name }).waitFor({ timeout: 15000 });
    await preview(p).waitFor(); await loaded(p);
    await toTitle(p);
    await p.waitForFunction(() => !!document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-model-box'), null, { timeout: 15000 });
    const frame = Number(await preview(p).getAttribute('data-frame'));
    const wrapBox = () => p.locator('.lf-mq-preview__wrap').boundingBox();
    const v0 = await read(p, 'quick-preview'); const w0 = await wrapBox();
    expect(v0.model.w > 0.2 && v0.model.h > 0.1, `the model box looks wrong before the move: ${JSON.stringify(v0.model)}`);

    // 2. 제목을 고르고 모델 한가운데로 끌기: 끄는 동안 매 걸음 모델 상자 · 미리보기 크기가 같다 (고르기 · 도구 줄이 뜰 때도)
    await title(p).click(); await p.getByTestId('quick-text-tools').waitFor();
    const vSel = await read(p, 'quick-preview'); sameView(v0, vSel, 'selecting'); sameModel(v0, vSel, 'selecting');
    expect(near((await wrapBox()).height, w0.height, 0.6), 'the preview column changed height when the text was selected');
    await shot(p, 'quick-selected');
    const pb = await preview(p).boundingBox(); const hb = await title(p).boundingBox();
    // 모델 가운데로 끈다 (가로도 — 모델은 그림자까지 가운데에 맞춰 옆으로 앉을 수 있다)
    const aim = { x: pb.x + (v0.model.x + v0.model.w / 2) * pb.width, y: pb.y + (v0.model.y + v0.model.h / 2) * pb.height };
    await drag(p, { x: hb.x + hb.width / 2, y: hb.y + hb.height / 2 }, aim, async (i) => {
      const v = await read(p, 'quick-preview'); sameView(v0, v, `dragging step ${i}`); sameModel(v0, v, `dragging step ${i}`);
    });
    await savedQ(p); await p.waitForTimeout(400);
    const vDrop = await read(p, 'quick-preview'); sameView(v0, vDrop, 'after the drop'); sameModel(v0, vDrop, 'after the drop');
    const pb1 = await preview(p).boundingBox();
    const over = await relBox(title(p), pb1);
    expect(share(over, vDrop.model) > 0.5, `the dragged title (${JSON.stringify(over)}) is not over the model (${JSON.stringify(vDrop.model)})`);
    await shot(p, 'quick-over-model');

    // 3. 글자는 모델 위에 그려진다: DOM 순서(그림 → 글자) · 글자를 숨기면 그 자리 화면이 달라진다 (모델 뒤에 가려졌다면 같을 것)
    const order = await p.evaluate(() => { const c = document.querySelector('.lf-mq-preview__canvas'); const u = document.querySelector('ul.lf-mq-preview__texts'); return !!c && !!u && !!(c.compareDocumentPosition(u) & Node.DOCUMENT_POSITION_FOLLOWING); });
    expect(order, 'the text layer is not after the picture in the preview');
    const m = vDrop.model;
    // 글자 모양이 실제로 그려진 자리 (상자 전체가 아니라 글줄의 글자들) ∩ 모델 상자
    const glyph = await p.evaluate(() => { const l = document.querySelector('ul.lf-mq-preview__texts li .lf-mle-txt-line'); if (!l) return null; const r = document.createRange(); r.selectNodeContents(l); const b = r.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; });
    expect(glyph && glyph.width > 20, 'no text line in the preview');
    const clip = { x: Math.max(glyph.x, pb1.x + m.x * pb1.width), y: Math.max(glyph.y, pb1.y + m.y * pb1.height), width: 0, height: 0 };
    clip.width = Math.min(glyph.x + glyph.width, pb1.x + (m.x + m.w) * pb1.width) - clip.x; clip.height = Math.min(glyph.y + glyph.height, pb1.y + (m.y + m.h) * pb1.height) - clip.y;
    expect(clip.width > 20 && clip.height > 8, `no area where the title letters and the model meet (${JSON.stringify(clip)})`);
    await p.keyboard.press('Escape'); // 고른 표시(노란 선)는 두 장 모두 빠지게
    await p.waitForTimeout(200);
    const withText = (await p.screenshot({ clip })).toString('base64');
    await p.addStyleTag({ content: 'ul.lf-mq-preview__texts{visibility:hidden !important}' });
    const without = (await p.screenshot({ clip })).toString('base64');
    const differs = await p.evaluate(async ([a, c]) => {
      const load = (s) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = `data:image/png;base64,${s}`; });
      const [x, y] = await Promise.all([load(a), load(c)]);
      const cv = document.createElement('canvas'); cv.width = x.width; cv.height = x.height; const g = cv.getContext('2d', { willReadFrequently: true });
      g.drawImage(x, 0, 0); const d1 = g.getImageData(0, 0, cv.width, cv.height).data; g.clearRect(0, 0, cv.width, cv.height); g.drawImage(y, 0, 0); const d2 = g.getImageData(0, 0, cv.width, cv.height).data;
      let n = 0; for (let k = 0; k < d1.length; k += 4) if (Math.abs(d1[k] - d2[k]) + Math.abs(d1[k + 1] - d2[k + 1]) + Math.abs(d1[k + 2] - d2[k + 2]) > 90) n++;
      return n / (d1.length / 4);
    }, [withText, without]);
    expect(differs > 0.12, `hiding the text barely changes the picture where it meets the model (${(differs * 100).toFixed(1)}% of the pixels) — the text is not drawn over the model`);
    await p.evaluate(() => { for (const s of [...document.querySelectorAll('style')]) if (s.textContent?.includes('visibility:hidden !important')) s.remove(); });

    // 4. 그 뒤에도 모델이 같다: 다른 비율 · 다시 열기 · 스타일 · 원래 자리로 (옮긴 글자가 모델을 밀지 않는다)
    const ratio = p.getByRole('radiogroup', { name: 'Aspect ratio' });
    for (const a of ['16:9', '9:16']) { await ratio.getByRole('radio', { name: a }).click(); await savedQ(p); await loaded(p); await toTitle(p); }
    await seekQ(p, frame); await p.waitForFunction((f) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === String(f), frame);
    const vBack = await read(p, 'quick-preview'); sameModel(v0, vBack, 'after 16:9 → 9:16');
    await p.reload(); await h1(p).filter({ hasText: name }).waitFor(); await preview(p).waitFor(); await loaded(p);
    await seekQ(p, frame); await p.waitForFunction((f) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === String(f) && !!document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-model-box'), frame);
    const vOpen = await read(p, 'quick-preview'); sameModel(v0, vOpen, 'after reopening'); sameView(v0, vOpen, 'after reopening');
    await title(p).click(); await p.getByTestId('quick-text-reset').click(); await savedQ(p); await p.waitForTimeout(300);
    const vReset = await read(p, 'quick-preview'); sameModel(v0, vReset, 'after Back to its place');
    await p.keyboard.press('Escape');

    // 4b. Template: 제목은 글자 상자(화면 폭의 대부분)가 아니라 그려진 글자만큼 테두리 · 누르는 자리가 잡히고, 오른쪽 끝으로 끌어도 테두리 · 단추가 미리보기 안에 있다 (9:16 · 16:9).
    //     안전영역 안쪽 끝까지 끌면 "안전영역 밖" 띠가 뜨지 않는다 (저장한 상자도 안전영역 안으로 좁혀진다)
    const within = (r, w, tol = 1) => r.x >= w.x - tol && r.y >= w.y - tol && r.x + r.width <= w.x + w.width + tol && r.y + r.height <= w.y + w.height + tol;
    for (const a of ['16:9', '9:16']) {
      await ratio.getByRole('radio', { name: a }).click(); await savedQ(p); await loaded(p); await toTitle(p);
      await title(p).click(); await p.getByTestId('quick-text-tools').waitFor();
      const pbA = await preview(p).boundingBox(); const zA = (await preview(p).getAttribute('data-safe-box')).split(',').map(Number);
      const fr0 = await title(p).getByTestId('quick-text-frame').boundingBox();
      expect(fr0.width < pbA.width * 0.8, `${a}: the selection frame (${Math.round(fr0.width)}px) is as wide as the text box, not the drawn title`);
      const hit0 = await title(p).boundingBox(); expect(near(hit0.x + hit0.width / 2, fr0.x + fr0.width / 2, 1.5), `${a}: the title button is not centred on the frame`);
      const cy = fr0.y + fr0.height / 2;
      // 안전영역 안쪽 끝까지 → 띠 없음
      await drag(p, { x: fr0.x + fr0.width / 2, y: cy }, { x: pbA.x + (zA[0] + zA[2]) * pbA.width - fr0.width / 2 - 8, y: cy });
      await savedQ(p); await p.waitForTimeout(300);
      expect(await p.getByTestId('safe-zone-warning').count() === 0, `${a}: the safe-zone strip shows although the drawn title is inside the safe zone`);
      // 미리보기 오른쪽 밖까지
      const fr1 = await title(p).getByTestId('quick-text-frame').boundingBox();
      await drag(p, { x: fr1.x + fr1.width / 2, y: cy }, { x: pbA.x + pbA.width + 150, y: cy });
      await savedQ(p); await p.waitForTimeout(300);
      const fr2 = await title(p).getByTestId('quick-text-frame').boundingBox(); const hit2 = await title(p).boundingBox(); const pbB = await preview(p).boundingBox();
      expect(within(fr2, pbB), `${a}: the selection frame sticks out of the preview: ${JSON.stringify(fr2)} vs ${JSON.stringify(pbB)}`);
      expect(within(hit2, pbB), `${a}: the title button sticks out of the preview: ${JSON.stringify(hit2)}`);
      expect(near(fr2.x + fr2.width, pbB.x + pbB.width, 8), `${a}: the title did not stop at the right edge (${fr2.x + fr2.width} vs ${pbB.x + pbB.width})`);
      await shot(p, `quick-right-edge-${a.replace(':', 'x')}`);
      // 화살표 키로 더 밀어도 나가지 않는다
      await title(p).focus();
      for (let i = 0; i < 5; i++) await p.keyboard.press('Shift+ArrowRight');
      await p.waitForTimeout(300);
      expect(within(await title(p).getByTestId('quick-text-frame').boundingBox(), pbB), `${a}: the selection frame left the preview with the arrow keys`);
      await p.getByTestId('quick-text-reset').click(); await savedQ(p); await p.waitForTimeout(300);
      await p.keyboard.press('Escape');
    }
    await seekQ(p, frame); await p.waitForFunction((f) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === String(f), frame);

    // 5. Fine-tune: 눌러 고르기 → 끌어 모델 위로 · 더 위로 — 편집기 미리보기 크기 · 모델 상자가 끝까지 같다 (인스펙터 · 툴바가 떠도)
    await p.goto(`${project}/edit?mode=fine`);
    await h1(p).filter({ hasText: name }).waitFor({ timeout: 15000 });
    await p.getByTestId('editor-preview').waitFor(); await savedF(p);
    await seekF(p, frame);
    await p.waitForFunction(() => !!document.querySelector('[data-testid="editor-preview"]')?.getAttribute('data-model-box'), null, { timeout: 30000 });
    await p.waitForTimeout(800);
    const f0 = await read(p, 'editor-preview');
    sameModel(v0, f0, 'Fine-tune shows the same model box as Template');
    const hitF = p.getByRole('button', { name: /^Move text: E2E/ }).first();
    await hitF.waitFor(); await hitF.click(); await p.getByTestId('selection-frame').first().waitFor();
    await p.getByRole('toolbar', { name: /Actions for/ }).waitFor();
    await p.waitForTimeout(300);
    const fSel = await read(p, 'editor-preview'); sameView(f0, fSel, 'Fine-tune: selecting'); sameModel(f0, fSel, 'Fine-tune: selecting');
    await shot(p, 'fine-selected');
    const sf = await p.getByTestId('selection-frame').first().boundingBox(); const fpb = await p.getByTestId('editor-preview').boundingBox();
    const centreF = { x: sf.x + sf.width / 2, y: sf.y + sf.height / 2 };
    const toModel = { x: fpb.x + (f0.model.x + f0.model.w / 2) * fpb.width, y: fpb.y + (f0.model.y + f0.model.h / 2) * fpb.height };
    await drag(p, centreF, toModel, async (i) => { const v = await read(p, 'editor-preview'); sameView(f0, v, `Fine-tune drag step ${i}`); sameModel(f0, v, `Fine-tune drag step ${i}`); });
    await savedF(p); await p.waitForTimeout(300);
    const fOver = await read(p, 'editor-preview'); sameView(f0, fOver, 'Fine-tune: dropped over the model'); sameModel(f0, fOver, 'Fine-tune: dropped over the model');
    const sf2 = await p.getByTestId('selection-frame').first().boundingBox(); const fpb2 = await p.getByTestId('editor-preview').boundingBox();
    expect(share({ x: (sf2.x - fpb2.x) / fpb2.width, y: (sf2.y - fpb2.y) / fpb2.height, w: sf2.width / fpb2.width, h: sf2.height / fpb2.height }, fOver.model) > 0.5, 'Fine-tune: the dropped text is not over the model');
    await shot(p, 'fine-over-model');
    await axe(p, 'dark Fine-tune · text over the model selected');
    // 위쪽 끝까지 (모델 위 → 모델 밖 → 화면 위쪽): 모델은 어디서도 같다
    const sf3 = await p.getByTestId('selection-frame').first().boundingBox();
    await drag(p, { x: sf3.x + sf3.width / 2, y: sf3.y + sf3.height / 2 }, { x: sf3.x + sf3.width / 2, y: fpb.y + fpb.height * 0.06 }, async (i) => { sameModel(f0, await read(p, 'editor-preview'), `Fine-tune drag to the top, step ${i}`); });
    await savedF(p);

    // 5b. Position 프리셋 (Clip.moved를 안 붙이는 길): 위 · 모델 한가운데로 놓아도 모델 상자 · 미리보기 크기는 그대로
    const posSel = p.getByTestId('text-position');
    for (const place of ['top-center', 'middle-center']) {
      await posSel.selectOption(place); await savedF(p); await p.waitForTimeout(300);
      const v = await read(p, 'editor-preview'); sameView(f0, v, `Position ${place}`); sameModel(f0, v, `Position ${place}`);
    }
    {
      const pf = await p.getByTestId('selection-frame').first().boundingBox(); const ep = await p.getByTestId('editor-preview').boundingBox();
      expect(share({ x: (pf.x - ep.x) / ep.width, y: (pf.y - ep.y) / ep.height, w: pf.width / ep.width, h: pf.height / ep.height }, f0.model) > 0.4, 'Position › Middle center does not put the title over the model');
    }

    // 5c. 다른 비율(16:9)을 보며 끌기 (그 비율의 따로 둔 자리 — Clip.moved를 안 붙이는 길): 그 비율의 모델 상자 · 미리보기 크기는 끄는 동안 그대로, 프로젝트 비율로 돌아오면 모델도 그대로
    const aspectSel = p.getByTestId('editor-aspect');
    await aspectSel.selectOption('16:9'); await p.waitForTimeout(800);
    await p.waitForFunction(() => !!document.querySelector('[data-testid="editor-preview"]')?.getAttribute('data-model-box'), null, { timeout: 15000 });
    const g0 = await read(p, 'editor-preview');
    expect(g0.w > g0.h, `the 16:9 preview is not wide (${g0.w}×${g0.h})`);
    const hitW = p.getByRole('button', { name: /^Move text: E2E/ }).first();
    await hitW.waitFor(); await hitW.click(); await p.getByTestId('selection-frame').first().waitFor();
    await p.waitForTimeout(300);
    const gSel = await read(p, 'editor-preview'); sameView(g0, gSel, '16:9: selecting'); sameModel(g0, gSel, '16:9: selecting');
    const sw = await p.getByTestId('selection-frame').first().boundingBox(); const wpb = await p.getByTestId('editor-preview').boundingBox();
    // 선택 상자는 그려진 글자에 맞는다 (상자 폭이 아니다) — 글자 가운데를 모델 가운데에 놓는다
    await drag(p, { x: sw.x + sw.width / 2, y: sw.y + sw.height / 2 }, { x: wpb.x + (g0.model.x + g0.model.w / 2) * wpb.width, y: wpb.y + (g0.model.y + g0.model.h / 2) * wpb.height }, async (i) => {
      const v = await read(p, 'editor-preview'); sameView(g0, v, `16:9 drag step ${i}`); sameModel(g0, v, `16:9 drag step ${i}`);
    });
    await savedF(p); await p.waitForTimeout(300);
    const gOver = await read(p, 'editor-preview'); sameView(g0, gOver, '16:9: dropped'); sameModel(g0, gOver, '16:9: dropped');
    const sw2 = await p.getByTestId('selection-frame').first().boundingBox();
    expect(share({ x: (sw2.x - wpb.x) / wpb.width, y: (sw2.y - wpb.y) / wpb.height, w: sw2.width / wpb.width, h: sw2.height / wpb.height }, g0.model) > 0.3, '16:9: the dropped text is not over the model');
    await shot(p, 'fine-16x9-over-model');
    await aspectSel.selectOption('9:16'); await p.waitForTimeout(800);
    await p.waitForFunction(() => !!document.querySelector('[data-testid="editor-preview"]')?.getAttribute('data-model-box'), null, { timeout: 15000 });
    sameModel(f0, await read(p, 'editor-preview'), 'back in the project shape');
    await p.getByRole('button', { name: /^Move text: E2E/ }).first().click(); await p.getByTestId('selection-frame').first().waitFor();

    // 6. 내보낸 정지 그림: 글자 상자(노란 배경)가 모델 위에 통째로 그려진다 — 글자를 다시 모델 한가운데로 둔 채
    const sf4 = await p.getByTestId('selection-frame').first().boundingBox();
    await drag(p, { x: sf4.x + sf4.width / 2, y: sf4.y + sf4.height / 2 }, { x: sf4.x + sf4.width / 2, y: fpb.y + (f0.model.y + f0.model.h / 2) * fpb.height });
    await savedF(p);
    const inspector = p.getByTestId('text-inspector'); await inspector.waitFor();
    await inspector.getByTestId('text-look-caption-box').click();
    await inspector.locator('select[id$="-bg-colour"]').selectOption('#f2c94c');
    await p.waitForFunction(() => [...document.querySelectorAll('.lf-mle-preview__overlay[data-kind="text"]')].some((e) => e.querySelector('[data-testid="text-bg"]')?.style.background.includes('242, 201, 76')));
    await savedF(p); await p.waitForTimeout(300);
    const bgEl = p.locator('.lf-mle-preview__overlay[data-kind="text"]').getByTestId('text-bg').first();
    const bgR = await bgEl.boundingBox(); const ep = await p.getByTestId('editor-preview').boundingBox();
    const want = { x: (bgR.x - ep.x) / ep.width, y: (bgR.y - ep.y) / ep.height, w: bgR.width / ep.width, h: bgR.height / ep.height };
    const mBox = (await read(p, 'editor-preview')).model;
    expect(share(want, mBox) > 0.5, `the caption box (${JSON.stringify(want)}) is not over the model (${JSON.stringify(mBox)})`);
    await openExport(p, base, `/studio/media/projects/${id}`, `kind=image&frame=${frame}`);
    await p.getByRole('radio', { name: 'PNG' }).click();
    await startExport(p); await exportReady(p);
    const ex = await p.getByTestId('export-result').evaluate(async (img, w) => {
      await img.decode(); const W = img.naturalWidth, H = img.naturalHeight; const c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, W, H).data;
      const x0 = Math.floor(w.x * W), x1 = Math.ceil((w.x + w.w) * W), y0 = Math.floor(w.y * H), y1 = Math.ceil((w.y + w.h) * H);
      let n = 0, total = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { total++; const k = (y * W + x) * 4; if (d[k] > 200 && d[k] - d[k + 2] > 90 && d[k + 1] - d[k + 2] > 60 && d[k] - d[k + 1] < 90) n++; }
      return { n, total, share: n / total };
    }, want);
    // 글자(흰색)가 상자 일부를 덮으므로 노란 몫은 절반 남짓 — 모델이 위에 그려졌다면 그만큼 모델 색이 섞여 훨씬 적다
    expect(ex.share > 0.45, `the exported text box is mostly hidden: ${(ex.share * 100).toFixed(0)}% yellow (${JSON.stringify(ex)}) — the model is drawn over the text`);

    // 7. 라이트 쿠키 axe (Template 미리보기에서 모델 위 글자 고르기)
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 982 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(`${project}/edit`); await h1(l).filter({ hasText: name }).waitFor(); await preview(l).waitFor(); await loaded(l); await toTitle(l);
    await title(l).click(); await l.getByTestId('quick-text-tools').waitFor();
    await axe(l, 'light Template · text over the model selected');
    await light.close();

    // 8. 폰 390px: 탭으로 고르기 · 화살표 키로 모델 위로 옮기기 — 미리보기 크기 · 모델 상자는 그대로, 누르는 곳 44px, 가로 넘침 없음
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const mp = ready(await phone.newPage());
    await mp.goto(`${project}/edit`); await h1(mp).filter({ hasText: name }).waitFor(); await preview(mp).waitFor(); await loaded(mp); await toTitle(mp);
    await mp.waitForFunction(() => !!document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-model-box'), null, { timeout: 15000 });
    const q0 = await read(mp, 'quick-preview');
    await title(mp).tap();
    expect(await title(mp).getAttribute('aria-pressed') === 'true', 'tapping the title does not select it on the phone');
    await mp.getByTestId('quick-text-tools').waitFor();
    const qSel = await read(mp, 'quick-preview'); sameView(q0, qSel, 'phone: selecting'); sameModel(q0, qSel, 'phone: selecting');
    await title(mp).focus();
    for (let i = 0; i < 12; i++) await mp.keyboard.press('ArrowUp');
    await savedQ(mp); await mp.waitForTimeout(300);
    const qMoved = await read(mp, 'quick-preview'); sameView(q0, qMoved, 'phone: after moving with the arrow keys'); sameModel(q0, qMoved, 'phone: after moving with the arrow keys');
    for (const [n, h, w] of await mp.locator('[data-testid="quick-text-tools"] button, [data-testid="quick-text"]').evaluateAll((els) => els.map((e) => [e.getAttribute('data-testid'), e.offsetHeight, e.offsetWidth]))) expect(h >= 44 && w >= 44, `a text target (${n}) is ${w}×${h}px on the phone`);
    const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow <= 1, `the phone editor is ${overflow}px wider than the phone`);
    await axe(mp, 'phone · text over the model selected');
    await shot(mp, 'phone');
    await phone.close();

    // 9. 정리
    await p.goto(project); await h1(p).filter({ hasText: name }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);

    expect(!a11y.length, `accessibility:\n${a11y.join('\n')}`);
  },
};
