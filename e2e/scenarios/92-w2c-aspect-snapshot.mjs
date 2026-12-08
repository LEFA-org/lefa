// Media Lab v2 · 비율별 글자 자리 · 얼린 내보내기 판 (W2-3 · ML-023 · ML-020 · API-08 · D-06, MEDIA_LAB_V2): 내 작품(E2E Car)으로 프로젝트 → /edit →
// 하늘색 글자 하나를 9:16에서는 아래 가운데, 위 막대 Shape를 1:1로 바꾸고는 위 가운데로 → 미리보기에서 두 비율의 자리가 다르다 · "Reset for this shape" →
// 두 비율로 스틸 PNG를 실제로 그려 받아 하늘색 글자 픽셀의 세로 위치가 편집기의 자리와 맞는지 →
// 1:1 스틸을 멈춘 뒤(모델 파일을 붙잡아 두고 Cancel) 프로젝트를 바꾼다(1:1 자리 되돌리기) → 작업 화면이 "Made from version"과 바뀐 것을 알리고 →
// Try again이 예전 판(글자가 위)으로 다시 그린다 (영상은 무료 한도 3개라 그룹 실행에서는 이미 다 썼다 — 스틸로 본다). 타임라인의 얹은 것(Elements) 줄 · 나타나기. axe(다크 · 라이트) · 휴대폰 390px
import { AxeBuilder } from '@axe-core/playwright';

const RUN = Date.now().toString(36);
const SKY = [0x7c, 0xc4, 0xf2]; // TEXT_EDIT_CONFIG.colours 'Sky blue'
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
export default {
  name: 'Media Lab v2: text places per aspect in the editor, preview and two real stills; Try again re-renders the frozen version after the project changed',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/92-${n}.png` }); };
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
    }, f);
    const readyTag = (page) => page.getByTestId('export-status').getByText('Ready').waitFor({ timeout: 300000 });
    const settled = (page) => page.waitForFunction(() => { const el = document.querySelector('[data-testid=export-checks]'); return !!el && !el.textContent.includes('Checking this browser'); }, null, { timeout: 60000 });
    /** 미리보기 글자 손잡이의 자리 (상자에 대한 비율 0..1) */
    const handle = (page, phrase) => page.getByRole('button', { name: `Move text: ${phrase}` }).evaluate((el) => ({ top: parseFloat(el.style.top) / 100, height: parseFloat(el.style.height) / 100, left: parseFloat(el.style.left) / 100, width: parseFloat(el.style.width) / 100 }));
    /** 그림 · 영상 한 장에서 하늘색 픽셀의 수와 무게중심 (0..1) */
    const skyIn = (loc, t = null) => loc.evaluate(async (el, [rgb, at]) => {
      if (el.tagName === 'VIDEO') { el.muted = true; el.currentTime = at; await new Promise((r) => el.addEventListener('seeked', r, { once: true })); } else await el.decode();
      const w = el.naturalWidth || el.videoWidth, h = el.naturalHeight || el.videoHeight;
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(el, 0, 0, w, h);
      const d = g.getImageData(0, 0, w, h).data; let n = 0, sx = 0, sy = 0;
      for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - rgb[0]) + Math.abs(d[i + 1] - rgb[1]) + Math.abs(d[i + 2] - rgb[2]) < 40) { const k = i / 4; n++; sx += k % w; sy += Math.floor(k / w); }
      return { n, x: n ? sx / n / w : -1, y: n ? sy / n / h : -1, w, h };
    }, [SKY, t]);

    // 1. 프로젝트: E2E Car · Showcase · 9:16 · 10 s → 편집기
    await p.goto(`${base}/studio/media/new`);
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('radio', { name: /^Showcase/ }).check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('radio', { name: '10 s', exact: true }).check({ force: true });
    const title = `E2E Car · Shapes ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/check$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `/studio/media/projects/${id}`;
    await p.goto(`${base}${project}/edit?mode=fine`);
    await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
    await saved(p);

    // 2. 하늘색 글자 (Call to action) 하나: 1 s에서 · 9:16에서는 아래 가운데
    await scrub(p, 30);
    await p.locator('.lf-mle-inspector').getByRole('tab', { name: 'Text' }).click();
    const panel = p.locator('.lf-mle-inspector').getByTestId('panel-text');
    await panel.getByTestId('text-add-cta').click();
    await panel.getByTestId('text-inspector').waitFor();
    const phrase = `Shapes ${RUN}`;
    await panel.getByTestId('text-words').fill(phrase);
    await panel.getByLabel('Colour').selectOption('#7cc4f2');
    await panel.getByTestId('text-position').selectOption('bottom-center');
    await scrub(p, 45);
    await p.getByRole('button', { name: `Move text: ${phrase}` }).waitFor();
    const tall = await handle(p, phrase);
    expect(tall.top > 0.6, `the 9:16 text is not at the bottom (${JSON.stringify(tall)})`);
    // 비율 고르기: 9:16 (project) 밖에 세 개
    const options = await p.getByTestId('editor-aspect').locator('option').allInnerTexts();
    expect(options.length === 4 && options.filter((x) => x === '9:16 (project)').length === 1, `aspect options: ${options}`);
    expect(await p.getByTestId('shape-note').count() === 0, 'the shape note shows on the project shape');

    // 3. 1:1을 보며 위 가운데로 → 그 비율의 자리만 바뀐다 (9:16은 그대로)
    await p.getByTestId('editor-aspect').selectOption('1:1');
    await p.getByTestId('shape-note').waitFor();
    expect((await p.getByTestId('editor-preview').evaluate((el) => el.clientWidth / el.clientHeight)) > 0.98, 'the preview is not square on 1:1');
    const reflowed = await handle(p, phrase);
    expect(reflowed.top > 0.5, `before moving, 1:1 should reflow the bottom text (${JSON.stringify(reflowed)})`);
    await panel.getByTestId('text-position').selectOption('top-center');
    await p.waitForFunction((x) => { const el = document.querySelector(`[aria-label="Move text: ${x}"]`); return el && parseFloat(el.style.top) < 40; }, phrase);
    const square = await handle(p, phrase);
    await p.getByTestId('shape-reset').waitFor();
    expect((await p.getByRole('link', { name: 'Export', exact: true }).first().getAttribute('href')).endsWith('/export?aspect=1%3A1'), 'the Export link does not carry the shape you are looking at');
    await axe(p, 'dark editor · 1:1 shape');
    await shot(p, 'editor-1x1');
    await p.getByTestId('editor-aspect').selectOption('9:16');
    await p.waitForFunction(() => !document.querySelector('[data-testid="shape-note"]'));
    const back = await handle(p, phrase);
    expect(Math.abs(back.top - tall.top) < 0.001 && await panel.getByTestId('text-position').inputValue() === 'bottom-center', `moving it on 1:1 changed 9:16 (${JSON.stringify(back)} vs ${JSON.stringify(tall)})`);
    expect(square.top < 0.4 && tall.top > 0.6, `the preview places do not differ (9:16 ${tall.top}, 1:1 ${square.top})`);

    // 4. 타임라인: 얹은 것(Elements) 줄 · 그 종류 이름 · 나타나기
    await p.getByRole('button', { name: 'Elements' }).first().click();
    await p.getByTestId('elements-add-rect').click();
    await p.locator('[data-testid="tl-element"]', { hasText: 'Rectangle' }).first().waitFor();
    await p.getByTestId('element-fade-in').selectOption({ label: '0.5 s' });
    await p.getByTestId('element-remove').click();
    await p.waitForFunction(() => !document.querySelector('[data-testid="tl-element"]'));
    await saved(p);

    // 5. 두 비율로 스틸 PNG (그 프레임) — 하늘색 픽셀의 세로 위치가 편집기의 자리 안
    const still = async (aspect, box) => {
      await p.goto(`${base}${project}/export?kind=image&frame=45${aspect === '1:1' ? '&aspect=1%3A1' : ''}`);
      await h1(p).filter({ hasText: 'Export' }).waitFor(); await settled(p);
      expect(await p.getByRole('radio', { name: aspect, exact: true }).getAttribute('aria-checked') === 'true', `${aspect} is not picked`);
      await p.getByRole('radio', { name: 'PNG' }).click();
      await p.getByTestId('export-start').click();
      await p.waitForURL(new RegExp(`${project}/exports/[0-9a-f-]{36}$`));
      await readyTag(p);
      await p.getByTestId('export-version').waitFor();
      const s = await skyIn(p.getByTestId('export-result'));
      expect(s.n > 300, `${aspect}: too few text pixels (${JSON.stringify(s)})`);
      expect(s.y >= box.top - 0.03 && s.y <= box.top + box.height + 0.03, `${aspect}: the text is at y=${s.y.toFixed(3)}, the editor put it at ${box.top.toFixed(3)}–${(box.top + box.height).toFixed(3)}`);
      expect(Math.abs(s.x - 0.5) < 0.12, `${aspect}: the centred text is at x=${s.x.toFixed(3)}`);
      return s;
    };
    const s916 = await still('9:16', tall);
    expect(s916.w === 1080 && s916.h === 1920, `9:16 still is ${s916.w}×${s916.h}`);
    const s11 = await still('1:1', square);
    expect(s11.w === 1080 && s11.h === 1080, `1:1 still is ${s11.w}×${s11.h}`);
    expect(s916.y - s11.y > 0.3, `the two stills put the text in the same place (${s916.y} vs ${s11.y})`);

    // 6. 1:1 스틸 — 모델 파일을 붙잡아 두고 멈춘다(Cancel — 한도에 세지 않는다) → 프로젝트를 바꾼다 (1:1 자리 되돌리기)
    const MANIFEST = '**/api/revisions/*/manifest.json'; const held = [];
    await p.goto(`${base}${project}/export?kind=image&frame=45&aspect=1%3A1`); await h1(p).filter({ hasText: 'Export' }).waitFor(); await settled(p);
    await p.getByRole('radio', { name: 'PNG' }).click();
    await p.route(MANIFEST, (r) => { held.push(r); });
    await p.getByTestId('export-start').click();
    await p.waitForURL(new RegExp(`${project}/exports/[0-9a-f-]{36}$`));
    const stopped = p.url();
    await p.getByTestId('export-cancel').click();
    await p.getByRole('dialog').getByRole('button', { name: 'Stop', exact: true }).click();
    await p.getByTestId('export-status').getByText('Canceled').waitFor({ timeout: 20000 });
    await p.unroute(MANIFEST); for (const r of held) await r.abort().catch(() => undefined);
    await p.reload(); await p.getByTestId('export-retry').waitFor();
    const madeFrom = await p.getByTestId('export-version').innerText();
    const version = Number(/Made from version (\d+) of this project/.exec(madeFrom)?.[1]);
    expect(version > 0 && !madeFrom.includes('changed'), `version line: ${madeFrom}`);
    await p.goto(`${base}${project}/edit?mode=fine`); await h1(p).filter({ hasText: title }).waitFor(); await saved(p);
    await p.getByTestId('editor-aspect').selectOption('1:1');
    await p.locator('.lf-mle-inspector').getByRole('tab', { name: 'Text' }).click();
    await panel.getByTestId('text-item').filter({ hasText: phrase }).click();
    await scrub(p, 45);
    await p.getByTestId('shape-reset').click();
    await p.waitForFunction((x) => { const el = document.querySelector(`[aria-label="Move text: ${x}"]`); return el && parseFloat(el.style.top) > 50; }, phrase);
    await p.waitForFunction(() => !document.querySelector('[data-testid="shape-reset"]'));
    await saved(p);

    // 7. 작업 화면: 그때의 판 · 바뀌었다 · 지금 프로젝트 열기 → Try again은 예전 판(1:1 글자가 위)
    await p.goto(stopped); await p.getByTestId('export-retry').waitFor();
    const line = await p.getByTestId('export-version').innerText();
    expect(line.includes(`Made from version ${version} of this project`) && line.includes('The project has changed since then. Try again makes this version again.'), `version line after the change: ${line}`);
    expect((await p.getByTestId('export-open-now').getAttribute('href')).endsWith(`${project}/edit`), 'no link to the project as it is now');
    await axe(p, 'dark job (cancelled, frozen)');
    await shot(p, 'job-frozen');
    await p.getByTestId('export-retry').click();
    await p.waitForURL((u) => /\/exports\/[0-9a-f-]{36}$/.test(u.pathname) && !stopped.endsWith(u.pathname));
    const retried = p.url();
    await readyTag(p);
    expect((await p.getByTestId('export-version').innerText()).includes(`Made from version ${version} of this project`), 'the retried export is not from the frozen version');
    const v = await skyIn(p.getByTestId('export-result'));
    expect(v.n > 300 && Math.abs(v.y - s11.y) < 0.02, `Try again did not render the old 1:1 place (text at y=${v.y}, was ${s11.y}, ${v.n} px)`);
    await shot(p, 'retried');

    // 8. 라이트 · 휴대폰 390px
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    for (const url of [stopped, retried]) { await l.goto(url, { waitUntil: 'networkidle' }); await l.getByTestId('export-version').waitFor(); await axe(l, `light ${url.replace(base, '')}`); }
    await light.close();
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: IPHONE_UA });
    const m = ready(await phone.newPage());
    await m.goto(stopped, { waitUntil: 'networkidle' }); await m.getByTestId('export-version').waitFor(); await settle(m);
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 1, `the job page is ${over}px wider than the phone`);
    const small = await m.evaluate(() => [...document.querySelectorAll('[data-testid=export-version] a, [data-testid=export-retry]')].filter((e) => e.getBoundingClientRect().height < 44).length);
    expect(small === 0, `${small} job page controls are shorter than 44px on a phone`);
    await axe(m, 'phone job (cancelled, frozen)');
    await phone.close();

    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
