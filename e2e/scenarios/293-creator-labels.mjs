// QR 라벨 · 작가 카드 (창작자 공간): 만든 PNG · PDF의 QR이 실제로 읽혀 짧은 주소와 같고, PDF 한 쪽이 실제 mm 크기다 → 로그인 없이 그 주소가 작품 · 전시관을 연다 →
// 인쇄는 라벨만 → 공개가 아닌 작품은 QR · 내려받기가 없다 → 390px에서 가로로 넘치지 않고 누르는 곳 44px · axe 라이트 · 다크
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { inflateSync } from 'node:zlib';
import { AxeBuilder } from '@axe-core/playwright';
import { findSmallTargets, ready } from '../lib.mjs';

const require = createRequire(import.meta.url);
const jsQR = require('jsqr');

export default {
  name: 'make a QR work label and creator card that really scan, at real print size',
  tags: ['studio', 'creator-space', 'mobile'],
  async run({ b, base, expect, artifacts }) {
    const stamp = Date.now().toString(36);
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const p = ready(await ctx.newPage());
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(`${base}/login`); await p.fill('input[name=email]', 'jun@lefa.local'); await p.fill('input[name=password]', 'lefa-demo-1');
    await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login')), p.click('button[type=submit]')]);

    const canvas = p.locator('.lf-qrl__stage canvas');
    const drawn = () => p.locator('.lf-qrl__stage canvas[data-ready]').waitFor({ timeout: 20000 });
    const download = async (name) => {
      const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name }).click()]);
      return { file: d.suggestedFilename(), bytes: readFileSync(await d.path()) };
    };
    /** PNG를 브라우저가 풀어 준 픽셀로 QR을 읽는다 */
    const scanPng = async (bytes) => {
      const img = await p.evaluate(async (data) => {
        const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0))], { type: 'image/png' }));
        const c = new OffscreenCanvas(bitmap.width, bitmap.height), g = c.getContext('2d');
        g.drawImage(bitmap, 0, 0);
        return { w: bitmap.width, h: bitmap.height, px: Array.from(g.getImageData(0, 0, bitmap.width, bitmap.height).data) };
      }, bytes.toString('base64'));
      return { w: img.w, h: img.h, text: jsQR(Uint8ClampedArray.from(img.px), img.w, img.h)?.data };
    };
    /** PDF의 쪽 크기(pt)와 그 안의 그림에서 읽은 QR */
    const scanPdf = (pdf) => {
      const text = pdf.toString('latin1');
      const box = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(text);
      const [, w, h, len] = /\/Width (\d+) \/Height (\d+) .*?\/FlateDecode \/Length (\d+)/.exec(text).map(Number);
      const at = text.indexOf('stream\n', text.indexOf('/FlateDecode')) + 7;
      const rgb = inflateSync(pdf.subarray(at, at + len)), rgba = new Uint8ClampedArray(w * h * 4).fill(255);
      for (let i = 0; i < w * h; i++) rgba.set(rgb.subarray(i * 3, i * 3 + 3), i * 4);
      return { page: [Number(box[1]), Number(box[2])], text: jsQR(rgba, w, h)?.data };
    };
    /** 로그인하지 않은 창에서 연 주소가 도착한 곳 */
    const visit = async (url) => {
      const c = await b.newContext(); const q = ready(await c.newPage());
      const res = await q.goto(url);
      const at = { status: res.status(), path: new URL(q.url()).pathname };
      await c.close();
      return at;
    };

    await p.goto(`${base}/studio/portfolio/labels`);
    await p.getByRole('heading', { name: 'Make a QR label', level: 1 }).waitFor();
    await p.getByText('Opens without signing in').waitFor();
    await drawn();
    await p.getByText('Actual size 100×70mm').waitFor();
    const url = await canvas.getAttribute('data-url');
    expect(new RegExp(`^${base}/r/[a-z2-9]{6,7}$`).test(url), `not a short address: ${url}`);
    const workId = await p.getByRole('combobox', { name: 'Work' }).inputValue();

    const png = await download('Download PNG');
    expect(/^lefa-label-[a-z2-9]+-100x70mm\.png$/.test(png.file), png.file);
    const shot = await scanPng(png.bytes);
    expect(shot.w === 1181 && shot.h === 827, `PNG is ${shot.w}×${shot.h}`);
    expect(shot.text === url, `PNG QR reads ${shot.text}, want ${url}`);
    const pdf = scanPdf((await download('Download PDF')).bytes);
    expect(pdf.page.join() === '283.465,198.425', `PDF page ${pdf.page}`);
    expect(pdf.text === url, `PDF QR reads ${pdf.text}`);
    // 짧은 주소를 빼고 만들어도 QR은 그대로, A6은 148×105mm
    await p.locator('.lf-qrl__checks label', { hasText: 'Short address' }).click();
    await p.getByRole('radio', { name: 'A6' }).or(p.getByRole('button', { name: 'A6' })).first().click();
    await p.getByText('Actual size 148×105mm').waitFor();
    await drawn();
    const a6 = scanPdf((await download('Download PDF')).bytes);
    expect(a6.page.join() === '419.528,297.638' && a6.text === url, `A6 ${a6.page} ${a6.text}`);
    const open = await visit(url);
    expect(open.status === 200 && open.path === `/projects/${workId}`, `work link went to ${open.path} (${open.status})`);

    // 인쇄: 라벨 그림 하나만, 실제 크기로
    await p.evaluate(() => { window.print = () => { window.__printed = true; }; });
    await p.getByRole('button', { name: 'Print' }).click();
    await p.waitForFunction(() => window.__printed === true);
    await p.emulateMedia({ media: 'print' });
    const printed = await p.evaluate(() => {
      const img = document.querySelector('body > .lf-qrl-print img');
      return { w: img.getBoundingClientRect().width, others: [...document.body.children].filter((e) => !e.classList.contains('lf-qrl-print') && getComputedStyle(e).display !== 'none').length };
    });
    expect(Math.abs(printed.w - (148 / 25.4) * 96) < 2 && printed.others === 0, `print: ${JSON.stringify(printed)}`);
    await p.emulateMedia({ media: null });
    await p.evaluate(() => window.dispatchEvent(new Event('afterprint')));

    // 작가 카드: 90×55mm, QR은 전시관
    await p.getByRole('radio', { name: 'Creator card' }).or(p.getByRole('button', { name: 'Creator card' })).first().click();
    await p.getByText('Actual size 90×55mm').waitFor();
    await drawn();
    await p.waitForFunction((old) => document.querySelector('.lf-qrl__stage canvas')?.dataset.url !== old, url);
    await drawn();
    const cardUrl = await canvas.getAttribute('data-url');
    const card = scanPdf((await download('Download PDF')).bytes);
    expect(card.page.join() === '255.118,155.906' && card.text === cardUrl, `card ${card.page} ${card.text}`);
    expect((await scanPng((await download('Download PNG')).bytes)).text === cardUrl, 'card PNG QR');
    const gallery = await visit(cardUrl);
    expect(gallery.status === 200 && gallery.path === '/@jun', `card link went to ${gallery.path} (${gallery.status})`);

    // 접근성 · 휴대폰
    const audit = async (label) => {
      await p.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))));
      const r = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(r.violations.length === 0, `axe ${label}: ${r.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`).join(', ')}`);
    };
    for (const theme of ['light', 'dark']) {
      for (const [width, height] of [[1440, 900], [390, 844]]) {
        await p.emulateMedia({ colorScheme: theme });
        await p.setViewportSize({ width, height });
        await p.goto(`${base}/studio/portfolio/labels?kind=project&id=${workId}`);
        await drawn();
        await audit(`${theme} ${width}`);
        const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(over <= 0, `${width}px scrolls sideways by ${over}`);
        if (width === 390) {
          const small = (await p.evaluate(findSmallTargets)).filter((x) => !x.inline);
          expect(small.length === 0, `small targets: ${JSON.stringify(small)}`);
        }
        if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/293-${theme}-${width}.png`, fullPage: true });
      }
    }

    // 초안: 미리보기만 — QR · 내려받기 없음. 없는 id는 404
    await p.setViewportSize({ width: 1440, height: 900 });
    await p.goto(`${base}/studio/projects/new`);
    await p.fill('input[name=title]', `E2E label draft ${stamp}`); await p.selectOption('select[name=category]', 'Space');
    await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/), p.getByRole('button', { name: 'Create work' }).click()]);
    const draft = new URL(p.url()).pathname.split('/')[3];
    await p.goto(`${base}/studio/portfolio/labels?kind=project&id=${draft}`);
    await p.getByText('Not open to visitors yet').waitFor();
    await drawn();
    expect(await canvas.getAttribute('data-url') === null, 'a draft got a short address');
    expect(await p.getByRole('button', { name: 'Download PDF' }).count() === 0, 'a draft can be downloaded');
    await audit('draft');
    await p.goto(`${base}/studio/portfolio/labels?kind=project&id=00000000-0000-4000-8000-000000000000`);
    await p.getByText('Page not found').first().waitFor();

    expect(errors.length === 0, `page errors: ${errors.join(' | ')}`);
    await ctx.close();
  },
};
