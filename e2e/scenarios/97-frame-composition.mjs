// Media Lab 구도 (계획 3.1 · 3.2, MEDIA_LAB_V2): 내 작품(E2E Car)으로 16:9 · 9:16 새 프로젝트(Cinematic Reveal) → Quick Create 미리보기의 처음 · 가운데 · 끝에서
// 모델 상자(미리보기가 evaluate()한 카메라로 투영한 data-model-box)가 안전영역을 0.70 이상 채우고 화면 안이며 보이는 글자(제목 · 이름)와 겹치지 않는다 →
// 16:9 끝 프레임을 스틸 PNG로 실제로 그려 받아(배경 Warm paper) 가장자리 띠에 배경이 아닌 픽셀이 없다(모델이 잘리지 않았다) · 가운데에는 모델이 있다 →
// "Before you export"에 글자-모델 겹침 경고가 없다. axe(다크 · 라이트) · 휴대폰 390px(가로로 넘치지 않는다, 재생 단추 44px). 끝나면 프로젝트를 지운다
import { AxeBuilder } from '@axe-core/playwright';
import { openExport, startExport } from '../export-panel.mjs';
import { toSource, sourceContinue, openGroup } from '../lib.mjs';

const RUN = Date.now().toString(36);
const PAPER = [0xf1, 0xe8, 0xd6]; // BACKGROUNDS.warm_paper
const FILL_MIN = 0.7; // DIRECTION_CONFIG.fill.min
const ENDING_FILL_MIN = 0.5; // ENDING_CONFIG.minFill — 엔딩 카드에 행동 유도(작품 주소 줄)가 보이면 글자가 아래를 더 차지한다 (영상 연출 3.5)
const FILL_MAX = 0.96; // DIRECTION_CONFIG.fill.max (+ 키프레임 보간)
export default {
  name: 'Media Lab framing: the model fills the safe area and stays clear of the title at 16:9 and 9:16, and a real still is not clipped',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/97-${n}.png` }); };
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
    const seek = (page, f) => page.locator('.lf-mq-transport__scrub').evaluate((el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true }));
    }, f);
    const box = (s) => { const [x, y, w, h] = s.split(',').map(Number); return { x, y, w, h }; };
    const overlap = (a, c) => Math.max(0, Math.min(a.x + a.w, c.x + c.w) - Math.max(a.x, c.x)) * Math.max(0, Math.min(a.y + a.h, c.y + c.h) - Math.max(a.y, c.y));

    /** 새 프로젝트: E2E Car · Showcase(Cinematic Reveal) → Quick Create, 모델을 다 불러올 때까지 */
    const create = async (aspect) => {
      await p.goto(`${base}/studio/media/new`);
      await toSource(h1(p));
      await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
      await sourceContinue(p);
      await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
      await p.getByRole('radio', { name: new RegExp(`^${aspect}`) }).check({ force: true });
      const title = `E2E Car · Frame ${aspect} ${RUN}`;
      await p.getByLabel('Project name').fill(title);
      await p.getByRole('button', { name: 'Create project' }).click();
      await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/);
      const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
      await p.goto(`${base}/studio/media/projects/${id}/quick`);
      await preview(p).and(p.locator('[data-template="cinematic-reveal"]')).waitFor();
      await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 30000 });
      return { id, title };
    };

    /** 미리보기 한 프레임: 모델 상자 · 안전영역 · 보이는 글자 상자 */
    const frameAt = async (f) => {
      await seek(p, f);
      await p.waitForFunction((n) => { const el = document.querySelector('[data-testid="quick-preview"]'); return el?.getAttribute('data-frame') === String(n) && el.hasAttribute('data-model-box'); }, f, { timeout: 10000 });
      const el = preview(p);
      const model = box(await el.getAttribute('data-model-box')); const safe = box(await el.getAttribute('data-safe-box'));
      const texts = await p.locator('.lf-mq-preview__texts li').evaluateAll((els) => els.filter((e) => Number(e.style.opacity || 1) > 0).map((e) => ({
        text: e.textContent, x: parseFloat(e.style.left) / 100, y: parseFloat(e.style.top) / 100, w: parseFloat(e.style.width) / 100, h: parseFloat(e.style.height) / 100,
      })));
      return { model, safe, texts, scene: await el.getAttribute('data-scene') };
    };

    const checkProject = async (aspect) => {
      const made = await create(aspect);
      const last = Number(await p.locator('.lf-mq-transport__scrub').getAttribute('max'));
      // Build의 마지막 프레임은 장면 경계로 찾는다 (장면 길이가 바뀌어도 그대로다)
      let buildEnd = 0;
      for (let hi = last; buildEnd < hi;) { const mid = Math.ceil((buildEnd + hi) / 2); if ((await frameAt(mid)).scene === 'Reveal') hi = mid - 1; else buildEnd = mid; }
      for (const [label, f] of [['start', 15], ['middle', Math.round(last / 2)], ['build-end', buildEnd], ['end', last]]) {
        const { model, safe, texts, scene } = await frameAt(f);
        const fill = Math.max(model.w / safe.w, model.h / safe.h);
        const card = label === 'end' && texts.some((t) => t.text.startsWith('View on Lefa'));
        // Build 장면의 카메라는 지금 조립되는 구역을 따라가므로(#299) 가운데 프레임은 모델 전체를 채우지 않는다. 전체가 보이는 마지막 와이드(build-end)에서 채움을 본다
        const following = label === 'middle' && scene === 'Build';
        if (!following) expect(fill >= (card ? ENDING_FILL_MIN : FILL_MIN) && fill <= FILL_MAX, `${aspect} ${label} (${scene}): the model fills ${fill.toFixed(3)} of the safe area`);
        expect(model.x >= 0 && model.y >= 0 && model.x + model.w <= 1 && model.y + model.h <= 1, `${aspect} ${label}: the model leaves the frame ${JSON.stringify(model)}`);
        for (const t of texts) {
          const k = overlap(model, t) / (t.w * t.h);
          expect(k <= 0.02, `${aspect} ${label}: "${t.text}" covers ${(k * 100).toFixed(1)}% of the model box`);
        }
        if (label === 'end') {
          expect(texts.length >= 1, `${aspect}: no title at the end`);
          // 세로형은 모델이 제목 띠(제목 · 창작자 · 주소) 위에. 부품 수 글자("61 parts")는 쇼케이스의 Reveal이 따로 얹는 것이라 띠가 아니다 — 모델을 덮지 않는지는 위의 겹침 검사가 본다
          const band = texts.filter((t) => !/^[\d,]+ parts?$/.test(t.text));
          if (aspect !== '16:9') expect(band.length > 0 && model.y + model.h < Math.min(...band.map((t) => t.y)), `${aspect}: the model is not above the title (model bottom ${(model.y + model.h).toFixed(3)}, texts ${texts.map((t) => `"${t.text}" y=${t.y.toFixed(3)}`).join(' | ')})`);
        }
      }
      await shot(p, `quick-${aspect.replace(':', 'x')}`);
      return { ...made, last };
    };

    // 1. 16:9 · 9:16 미리보기 — 처음 · 가운데 · 끝
    const wide = await checkProject('16:9');
    // 2. 스틸 PNG의 배경을 무늬 없는 Warm paper로 (모델 픽셀을 가려내려고) — Make it yours › Look
    await openGroup(p.locator('[data-testid="mi-look-toggle"]'));
    await p.getByRole('radiogroup', { name: 'Background' }).getByRole('radio', { name: 'Warm paper' }).click();
    await saved(p);
    await axe(p, 'dark quick 16:9');
    const tall = await checkProject('9:16');
    await axe(p, 'dark quick 9:16');

    // 3. 16:9 끝 프레임 스틸 PNG — 내보내기 점검에 겹침 경고가 없고, 그림 가장자리에 모델이 닿지 않는다
    const project = `/studio/media/projects/${wide.id}`;
    await openExport(p, base, project, `kind=image&frame=${wide.last}`);
    const checks = await p.getByTestId('export-checks').innerText();
    expect(!/covers the model/.test(checks), `the export checks warn about text over the model: ${checks}`);
    await p.getByRole('radio', { name: 'PNG' }).click();
    await startExport(p);
    await p.getByTestId('export-status').getByText('Ready').waitFor({ timeout: 300000 });
    const px = await p.getByTestId('export-result').evaluate(async (el, bg) => {
      await el.decode();
      const w = el.naturalWidth, h = el.naturalHeight; const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); g.drawImage(el, 0, 0); const d = g.getImageData(0, 0, w, h).data;
      const off = (x, y) => { const i = (y * w + x) * 4; return Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 60; };
      let edge = 0; const band = 3;
      for (let x = 0; x < w; x++) for (let k = 0; k < band; k++) { if (off(x, k)) edge++; if (off(x, h - 1 - k)) edge++; }
      for (let y = 0; y < h; y++) for (let k = 0; k < band; k++) { if (off(k, y)) edge++; if (off(w - 1 - k, y)) edge++; }
      // 모델 픽셀: 글자 띠(아래 1/4) 위에서 배경이 아닌 것의 상자
      let x0 = w, x1 = 0, y0 = h, y1 = 0, n = 0;
      for (let y = 0; y < Math.floor(h * 0.72); y++) for (let x = 0; x < w; x++) if (off(x, y)) { n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      return { w, h, edge, n, box: n ? { x: x0 / w, y: y0 / h, w: (x1 - x0) / w, h: (y1 - y0) / h } : null };
    }, PAPER);
    expect(px.w === 1920 && px.h === 1080, `the 16:9 still is ${px.w}×${px.h}`);
    expect(px.edge === 0, `${px.edge} model pixels touch the edge of the still`);
    expect(px.n > 20000 && px.box && px.box.h > 0.35, `the model is too small or missing in the still: ${JSON.stringify(px)}`);

    // 4. 라이트 테마 axe · 휴대폰 390px
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(`${base}/studio/media/projects/${tall.id}/quick`); await preview(l).waitFor();
    await axe(l, 'light quick 9:16');
    await light.close();
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(`${base}/studio/media/projects/${tall.id}/quick`); await h1(m).filter({ hasText: tall.title }).waitFor(); await preview(m).waitFor();
    await settle(m);
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 1, `Quick Create is ${over}px wider than the phone`);
    for (const h of await m.locator('.lf-mq-transport__buttons button').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(h >= 44, `a play button on the phone is ${h}px tall`);
    await axe(m, 'phone quick 9:16');
    await shot(m, 'phone');
    await phone.close();

    // 5. 정리
    for (const x of [wide, tall]) {
      await p.goto(`${base}/studio/media/projects/${x.id}`); await h1(p).filter({ hasText: x.title }).waitFor();
      await p.getByRole('button', { name: 'Delete' }).click();
      await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
      await p.waitForURL(/\/studio\/media$/);
    }
    expect(!a11y.length, `accessibility problems: ${a11y.join(' · ')}`);
  },
};
