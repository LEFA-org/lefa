// 샘플 모델의 원작자 크레딧 줄 (설계 ED26 · 슬라이스 W2-D): 끌 수 없는 법적 표기가 안전영역(릴스가 가리는 아래 35%) 밖이 아니라 안쪽 맨 아래 줄에 앉고,
// 같은 때 보이는 글자(제목 · 만든 이)는 그 줄 높이만큼 올라간다. 미리보기와 내보낸 스틸(1080 × 1920)이 같다:
// 9:16 스틸에서 y 1248 아래에는 아무 글자도 없고, 크레딧 줄은 y 1209~1248, 만든 이 글자는 그 위. 다른 비율(4:5 · 1:1 · 16:9)의 미리보기에서도 안전영역 안.
// 샘플은 공개할 작품이 없어서 엔딩 문구 칸은 "비공개"가 아니라 "비워 두면 이 줄은 없다". axe(다크) · 휴대폰 390px(가로 넘침 없음). 끝나면 지운다
import { AxeBuilder } from '@axe-core/playwright';
import { openExport, startExport } from '../export-panel.mjs';
import { toSource, sourceContinue } from '../lib.mjs';

const RUN = Date.now().toString(36);
const PAPER = [0xf1, 0xe8, 0xd6]; // BACKGROUNDS.warm_paper
const CREDIT = 'Model: James Jessiman · LDraw sample model';
export default {
  name: 'Media Lab sample credit line: inside the 9:16 safe area at its bottom edge (not under it), the text above it moves up by one line, preview and exported still agree, other aspects stay inside',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/132-${n}.png` }); };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const preview = (page) => page.getByTestId('quick-preview');
    const saved = (page) => page.locator('.lf-mq-save[data-state="saved"]').waitFor({ timeout: 15000 });
    const seekEnd = async (page) => {
      const last = Number(await page.locator('.lf-mq-transport__scrub').getAttribute('max'));
      await page.locator('.lf-mq-transport__scrub').evaluate((el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); }, last);
      await page.waitForFunction((n) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === String(n), last, { timeout: 15000 });
      await page.evaluate(() => document.fonts?.ready); await page.waitForTimeout(500);
      return last;
    };
    const SIZE = { '9:16': [1080, 1920], '4:5': [1080, 1350], '1:1': [1080, 1080], '16:9': [1920, 1080] };
    /** 미리보기의 크레딧 줄과 글자 상자: 안전영역 아래 끝에 닿고, 모든 글자가 그 줄 위 */
    const geometry = async (page, aspect) => {
      const pb = await preview(page).boundingBox(); const safe = (await preview(page).getAttribute('data-safe-box')).split(',').map(Number);
      const cb = await page.getByTestId('credit-line').boundingBox();
      const texts = await page.locator('.lf-mq-preview__texts li').evaluateAll((els) => els.map((e) => ({ t: e.innerText.replace(/\n/g, ' '), y: parseFloat(e.style.top) / 100, h: parseFloat(e.style.height) / 100 })));
      return { pb, safe: { y: safe[1], h: safe[3] }, cb, texts, aspect };
    };

    // 1. 샘플(Sample Car)로 새 프로젝트 · 설명서 홍보 · 9:16
    await p.goto(`${base}/studio/media/new?source=sample`);
    await toSource(h1(p));
    await p.getByRole('radio', { name: /Sample Car/ }).first().check({ force: true });
    await sourceContinue(p);
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    const title = `Sample Car · Credit ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    // 샘플도 파일 확인(/check?auto=1)을 지난다 — 경고가 없으면 저절로 편집기로, 있으면 Continue
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/(edit|check\?auto=1)$/);
    if (!p.url().endsWith('/edit')) { await Promise.race([p.waitForURL(/\/edit$/, { timeout: 30000 }), p.getByRole('link', { name: 'Continue' }).waitFor({ timeout: 30000 })]).catch(() => {}); if (!p.url().endsWith('/edit')) await p.getByRole('link', { name: 'Continue' }).click(); await p.waitForURL(/\/edit$/); }
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const quickUrl = `${base}/studio/media/projects/${id}/quick`;
    const openQuick = async (page = p) => {
      await page.goto(quickUrl); await h1(page).filter({ hasText: title }).waitFor();
      await preview(page).and(page.locator('[data-template="cinematic-reveal"]')).waitFor();
      await page.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 90000 });
    };
    await openQuick();
    { const t = p.locator('[data-testid="mi-look-toggle"]'); if ((await t.getAttribute('aria-expanded')) !== 'true') await t.click(); } // 앞 시나리오(97 등)가 펼쳐 둔 Look을 편집기가 기억한다 — 그대로 누르면 접힌다
    await p.getByRole('radiogroup', { name: 'Background' }).getByRole('radio', { name: 'Warm paper' }).click();
    await saved(p);

    // 2. 9:16: 크레딧 줄은 안전영역(y ≤ 1248) 안 맨 아래, 글자는 모두 그 위
    await seekEnd(p);
    expect((await p.getByTestId('credit-line').innerText()) === CREDIT, `the credit line reads ${await p.getByTestId('credit-line').innerText()}`);
    const g = await geometry(p, '9:16');
    const y1920 = (y) => ((y - g.pb.y) / g.pb.height) * 1920;
    expect(Math.abs(y1920(g.cb.y + g.cb.height) - 1248) < 2, `the credit line box ends at y ${y1920(g.cb.y + g.cb.height).toFixed(1)}, not at the safe bottom 1248`);
    expect(g.texts.length >= 2, `the ending shows ${g.texts.length} texts`);
    for (const t of g.texts) expect((t.y + t.h) * 1920 <= y1920(g.cb.y) + 1.5, `"${t.t}" ends at y ${((t.y + t.h) * 1920).toFixed(0)}, over the credit line top ${y1920(g.cb.y).toFixed(0)}`);
    // 샘플은 공개할 내 작품이 없다 — 엔딩 문구 칸은 "비공개"가 아니라 "샘플이라 넣을 작품 페이지가 없다", 설명서 링크 단추는 꺼진다 (템플릿 통합 C · TPL04b)
    const words = p.locator('[data-testid="mi-words"]');
    if ((await words.locator('[data-testid="mi-words-toggle"]').getAttribute('aria-expanded')) !== 'true') await words.locator('[data-testid="mi-words-toggle"]').click();
    expect((await p.getByTestId('mi-closing-msg').innerText()) === 'This is a sample model, so there is no work page of yours to link. Type your own words instead.', `the sample closing line message: ${await p.getByTestId('mi-closing-msg').innerText()}`);
    expect(await p.getByTestId('mi-closing-link').isDisabled() && !(await p.getByTestId('mi-closing-switch').isChecked()), 'a sample work: the link button is on, or the closing line switch is on with nothing to show');
    await shot(p, 'preview-9x16');
    await axe(p, 'dark quick sample credit 9:16');

    // 3. 내보낸 스틸(마지막 프레임 PNG 1080 × 1920): y 1248 아래에는 아무것도 없고, 크레딧 줄이 y 1209~1248에 있다
    await openExport(p, base, `/studio/media/projects/${id}`, `kind=image&frame=${Number(await p.locator('.lf-mq-transport__scrub').getAttribute('max'))}`);
    await p.getByRole('radio', { name: 'PNG' }).click();
    await startExport(p);
    await p.getByTestId('export-status').getByText('Ready').waitFor({ timeout: 300000 });
    const rows = await p.getByTestId('export-result').evaluate(async (el, bg) => {
      await el.decode();
      const w = el.naturalWidth, h = el.naturalHeight; const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g2 = c.getContext('2d'); g2.drawImage(el, 0, 0); const d = g2.getImageData(0, 0, w, h).data;
      const off = (x, y) => { const i = (y * w + x) * 4; return Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 60; };
      const perRow = []; for (let y = 0; y < h; y++) { let n = 0; for (let x = 0; x < w; x++) if (off(x, y)) n++; perRow.push(n); }
      return { w, h, perRow };
    }, PAPER);
    expect(rows.w === 1080 && rows.h === 1920, `the 9:16 still is ${rows.w}×${rows.h}`);
    const below = rows.perRow.slice(1249).reduce((a, n) => a + n, 0);
    expect(below === 0, `${below} pixels sit under the safe bottom (y > 1248) — the Reels-covered area`);
    const band = rows.perRow.slice(1209, 1249).reduce((a, n) => a + n, 0);
    expect(band > 150, `the credit line is not in the safe area bottom band (y 1209–1248): ${band} pixels`);
    // 만든 이 글자는 그 줄 위: 띠 바로 위(y 1180~1208)는 비어 있다
    const gap = rows.perRow.slice(1209 - 3, 1209).reduce((a, n) => a + n, 0);
    expect(gap < 60, `the creator line touches the credit band (${gap} pixels in y 1206–1208)`);

    // 4. 다른 비율: 크레딧 줄은 안전영역 아래 끝에 닿고 글자는 그 위 (미리보기)
    for (const a of ['4:5', '1:1', '16:9']) {
      await openQuick();
      await p.getByRole('radiogroup', { name: 'Aspect ratio' }).getByRole('radio', { name: a }).click();
      await p.waitForFunction((want) => { const el = document.querySelector('[data-testid="quick-preview"]'); if (!el) return false; const r = el.getBoundingClientRect(); return want === '16:9' ? r.width > r.height * 1.5 : want === '1:1' ? Math.abs(r.width - r.height) < 3 : r.width < r.height; }, a);
      await saved(p); await seekEnd(p);
      const q = await geometry(p, a); const [, H] = SIZE[a];
      const yy = (y) => ((y - q.pb.y) / q.pb.height) * H;
      const zoneBottom = (q.safe.y + q.safe.h) * H;
      expect(Math.abs(yy(q.cb.y + q.cb.height) - zoneBottom) < 2, `${a}: the credit line ends at ${yy(q.cb.y + q.cb.height).toFixed(1)}, the safe bottom is ${zoneBottom.toFixed(1)}`);
      for (const t of q.texts) expect((t.y + t.h) * H <= yy(q.cb.y) + 1.5 && t.y >= q.safe.y - 1e-3, `${a}: "${t.t}" is at ${((t.y) * H).toFixed(0)}–${((t.y + t.h) * H).toFixed(0)}, credit top ${yy(q.cb.y).toFixed(0)}`);
      await shot(p, `preview-${a.replace(':', 'x')}`);
    }

    // 5. 휴대폰 390px: 가로로 넘치지 않는다
    const storageState = await p.context().storageState();
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(quickUrl); await h1(m).filter({ hasText: title }).waitFor(); await preview(m).waitFor();
    await m.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 90000 });
    expect(await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 1, 'the sample project scrolls sideways on the phone');
    await axe(m, 'phone quick sample credit');
    await phone.close();

    // 6. 정리
    await p.goto(`${base}/studio/media/projects/${id}`); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);

    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
