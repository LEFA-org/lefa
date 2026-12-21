// Media Lab 엔딩 카드와 정직 규칙 (영상 연출 3.5, MEDIA_LAB_V2): 내 작품(E2E Car — 10번에서 공개)으로 9:16 새 프로젝트(Cinematic Showcase) → Quick Create 미리보기의
// 마지막 프레임(evaluate한 글자 그대로)에 작품 이름 · 만든 이 · "View on Lefa" + 작품의 짧은 주소(이 사이트 호스트/r/<slug> — ML-106, 103 시나리오)가 보이고, 글자끼리 · 모델과 겹치지 않고
// 주소가 잘리지 않는다 → 그 주소를 열면 E2E Car 작품 화면 → 16:9로 바꿔도 같다 → 마지막 프레임 스틸 PNG의 가장자리에 모델이 닿지 않는다 →
// 쇼케이스 "Build the model first"(템플릿 통합 S2 — Make it yours 맨 위 Build 묶음): 단계가 있는 E2E Car는 켜진 채 "실제 순서", 조립 단계가 없는 모델(E2E Car 파일에서
// STEP 줄을 뺀 것을 Media Lab에 올린다)은 꺼진 채 짧은 컷("Exterior"), 켜면 보여주기용 조립("Build", 아래 → 위 — "순서는 진짜가 아니에요"), Undo로 다시 짧은 컷 →
// 작품을 비공개로 내리면 주소 줄이 사라지고(이름 · 만든 이는 그대로), 다시 공개하면 돌아온다.
// 엔딩 문구(Make it yours › Words › Closing line): 재생 헤드가 엔딩 밖이어도 쓰는 대로 미리보기에 보이고(재생 헤드가 그 글자로 간다), 주소 줄을 대신하고, 9:16 글자는 모두 안전영역
// (Meta 릴스 값: 위 269 · 아래 1248 px) 안, 비우면 주소 줄이 돌아온다. 설계 ED18~ED27 맞춤(슬라이스 W2-D): 글자 수 카운터 · 안전영역 한 줄 · 한 줄 문구가 제목 바로 위 ·
// 한도(80) 초과는 빨간 표시 + 쓴 글 그대로 + 내보내기 막힘 · 비공개 작품의 안내 · 안전영역 표시(가리는 띠 · Top 14% / Bottom 35% 이름표 · 점선 x 65–1015) · 16:9에서는 단추가 꺼진다 ·
// 안전영역 밖 글자에 "Move up" 경고 · 폰 44px. axe(다크 · 라이트) · 휴대폰 390px(넘치지 않음 · 입력칸 · 스위치 44px). 끝나면 지운다
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { AxeBuilder } from '@axe-core/playwright';
import { publishProject, toSource, sourceContinue, miGroup, phoneTab, TPL_V3 } from '../lib.mjs';
import { openExport, startExport } from '../export-panel.mjs';

const RUN = Date.now().toString(36);
const PAPER = [0xf1, 0xe8, 0xd6]; // BACKGROUNDS.warm_paper
const VISUAL = 'Build the model first';
export default {
  name: 'Media Lab ending card: the work name, the creator and the public work address end the video; unpublishing hides the address; the Build the model first switch is honest and undoable',
  tags: ['media', 'studio', 'a11y', 'mobile', 'tplmerge'],
  async run({ p, b, base, model, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/102-${n}.png` }); };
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
    const host = new URL(base).host;
    const ADDRESS = new RegExp(`^${host.replace(/[.]/g, '\\.')}/r/([a-km-np-z2-9]{6,7})$`);

    /** 마지막 프레임: 미리보기가 evaluate()한 글자 (줄 나눈 그대로) · 상자 · 모델 상자 · 안전영역 */
    const ending = async (page) => {
      const last = Number(await page.locator('.lf-mq-transport__scrub').getAttribute('max'));
      await seek(page, last);
      await page.waitForFunction((n) => { const el = document.querySelector('[data-testid="quick-preview"]'); return el?.getAttribute('data-frame') === String(n) && el.hasAttribute('data-model-box'); }, last, { timeout: 15000 });
      await page.evaluate(() => document.fonts?.ready);
      const el = preview(page);
      const texts = await page.locator('.lf-mq-preview__texts li').evaluateAll((els) => els.map((e) => ({
        text: e.innerText, lines: [...e.querySelectorAll('.lf-mle-txt-lines > div')].map((d) => d.textContent),
        x: parseFloat(e.style.left) / 100, y: parseFloat(e.style.top) / 100, w: parseFloat(e.style.width) / 100, h: parseFloat(e.style.height) / 100,
      })));
      return { last, texts, model: box(await el.getAttribute('data-model-box')), safe: box(await el.getAttribute('data-safe-box')), scene: await el.getAttribute('data-scene') };
    };
    /** D5: 이름 칸은 "Make it yours › Words" 안에 있다 — 읽을 때 편다 */
    const unfoldWords = async (page = p) => {
      const g = page.locator('[data-testid="mi-words"]');
      if ((await g.locator('[data-testid="mi-words-toggle"]').getAttribute('aria-expanded')) !== 'true') await g.locator('[data-testid="mi-words-toggle"]').click();
      return g;
    };
    /** Closing line은 Words 목록의 보통 글 항목 (템플릿 통합 C · TPL04 — 접히지 않는다) */
    const openClosing = async (page = p) => (await unfoldWords(page)).getByTestId('mi-closing-line');
    const count = (page = p) => page.getByTestId('mi-closing-count').innerText();
    /** Build 묶음 (쇼케이스 "Build the model first" 스위치가 그 안에 있다 — Make it yours 맨 위) — 기억한 펼침이 있으면 그대로 */
    const unfoldBuild = async (page = p) => {
      const t = page.getByTestId(`mi-${miGroup('build')}-toggle`);
      if ((await t.getAttribute('aria-expanded')) !== 'true') await t.click();
    };
    const workName = async () => { await unfoldWords(); return p.getByRole('textbox', { name: 'Work name' }).inputValue(); };
    const creator = async () => { await unfoldWords(); return p.getByRole('textbox', { name: 'Creator name' }).inputValue(); };
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();

    /** 엔딩 카드 점검: 이름 · 만든 이 · 주소 줄 하나, 겹치지 않고, 안전영역 안, 주소가 잘리지 않는다 */
    const checkCard = async (label) => {
      const e = await ending(p);
      const name = await workName(); const by = `by ${await creator()}`;
      const all = e.texts.map((t) => t.text.replace(/\n/g, ' '));
      expect(all.includes(name), `${label}: the work name is not on the ending (${all.join(' | ')})`);
      expect(all.includes(by), `${label}: the creator is not on the ending (${all.join(' | ')})`);
      const ctas = e.texts.filter((t) => t.text.startsWith('View on Lefa'));
      expect(ctas.length === 1, `${label}: expected one address line, got ${ctas.length}`);
      const cta = ctas[0];
      const address = cta.lines.slice(1).join('');
      expect(cta.lines[0] === 'View on Lefa' && ADDRESS.test(address), `${label}: the address line reads ${JSON.stringify(cta.lines)}`);
      expect(!cta.lines.some((l) => l.includes('…')), `${label}: the address is cut off: ${JSON.stringify(cta.lines)}`);
      for (const t of e.texts) {
        expect(t.x >= e.safe.x - 1e-3 && t.y >= e.safe.y - 1e-3 && t.x + t.w <= e.safe.x + e.safe.w + 1e-3 && t.y + t.h <= e.safe.y + e.safe.h + 1e-3, `${label}: "${t.text}" leaves the safe zone`);
        const k = overlap(e.model, t) / (t.w * t.h);
        expect(k <= 0.02, `${label}: "${t.text}" covers ${(k * 100).toFixed(1)}% of the model box`);
      }
      for (let i = 0; i < e.texts.length; i++) for (let j = i + 1; j < e.texts.length; j++) expect(overlap(e.texts[i], e.texts[j]) < 1e-6, `${label}: "${e.texts[i].text}" overlaps "${e.texts[j].text}"`);
      expect(e.model.x >= 0 && e.model.y >= 0 && e.model.x + e.model.w <= 1 && e.model.y + e.model.h <= 1, `${label}: the model leaves the frame`);
      return { ...e, address, name, by };
    };

    // 1. 프로젝트: E2E Car · Showcase · 9:16 · 20 s → Quick Create (모델을 다 불러온 뒤)
    await p.goto(`${base}/studio/media/new?template=cinematic-reveal`);
    await toSource(h1(p));
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await sourceContinue(p);
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('radio', { name: '20 s', exact: true }).check({ force: true });
    const title = `E2E Car · Ending ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const quickUrl = `${base}/studio/media/projects/${id}/quick`;
    const openQuick = async (page = p) => {
      await page.goto(quickUrl); await h1(page).filter({ hasText: title }).waitFor();
      await preview(page).and(page.locator('[data-template="cinematic-reveal"]')).waitFor();
      await page.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 });
    };
    await openQuick();
    // 스틸에서 모델 픽셀을 가려내려고 무늬 없는 Warm paper (Make it yours › Look)
    { const t = p.locator('[data-testid="mi-look-toggle"]'); if ((await t.getAttribute('aria-expanded')) !== 'true') await t.click(); } // 앞 시나리오가 펼쳐 둔 것을 기억할 수 있다
    await p.getByRole('radiogroup', { name: 'Background' }).getByRole('radio', { name: 'Warm paper' }).click();
    await saved(p);

    // 2. 9:16 엔딩 카드
    const tall = await checkCard('9:16');
    await shot(p, 'ending-9x16');
    await axe(p, 'dark quick 9:16 ending');

    // 2b. 엔딩 문구: 재생 헤드가 처음에 있어도(엔딩 밖) 쓰는 대로 미리보기에 보이고, 주소 줄을 대신하고, 9:16 글자가 모두 안전영역(위 270 · 아래 1248 px) 안에 있다. 비우면 주소 줄이 돌아온다
    const CLOSING = 'Instructions at my shop';
    // 템플릿 통합 C (TPL04b "Empty · public work"): 보통 글 항목 — 스위치는 켜져 있고 카운터 "0 / 80", 자리 표시는 엔딩이 보일 것 "View on Lefa · <주소>"
    const wg = await unfoldWords();
    expect(await wg.getByTestId('mi-closing-switch').isChecked(), 'for a public work the Closing line switch should be on, but it is off');
    const closing = await openClosing();
    expect(await closing.isVisible(), 'no Closing line box in Words');
    expect((await count()) === '0 / 80', `the empty counter reads ${await count()}`);
    expect((await closing.getAttribute('placeholder')) === `View on Lefa · ${tall.address}`, `the empty public work's placeholder is ${await closing.getAttribute('placeholder')}, not the address ${tall.address}`);
    expect((await p.getByTestId('mi-closing-msg').innerText()) === 'Empty, so the video ends with “View on Lefa” and your work’s address. Public works only.', `the empty public message: ${await p.getByTestId('mi-closing-msg').innerText()}`);
    await seek(p, 0);
    await p.waitForFunction(() => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === '0');
    await closing.fill(CLOSING);
    await p.waitForFunction((x) => [...document.querySelectorAll('.lf-mq-preview__texts li')].some((e) => e.textContent.includes(x)), CLOSING, { timeout: 8000 }); // 재생 헤드를 따로 옮기지 않았다
    expect(Number(await preview(p).getAttribute('data-frame')) > 0, 'typing a closing line did not move the playhead to the ending');
    await saved(p);
    const mine = await ending(p);
    const mineAll = mine.texts.map((t) => t.text.replace(/\n/g, ' '));
    expect(mineAll.includes(CLOSING) && !mineAll.some((x) => x.startsWith('View on Lefa')), `the closing line did not replace the address line: ${mineAll.join(' | ')}`);
    const tallPx = 1920;
    expect(Math.abs(mine.safe.y * tallPx - 269) < 1 && Math.abs((mine.safe.y + mine.safe.h) * tallPx - 1248) < 1, `the 9:16 safe zone is ${Math.round(mine.safe.y * tallPx)}–${Math.round((mine.safe.y + mine.safe.h) * tallPx)} px, not 269–1248`);
    expect(Math.abs(mine.safe.x * 1080 - 65) < 1 && Math.abs((mine.safe.x + mine.safe.w) * 1080 - 1015) < 1, `the 9:16 safe zone is x ${Math.round(mine.safe.x * 1080)}–${Math.round((mine.safe.x + mine.safe.w) * 1080)}, not 65–1015`);
    for (const t of mine.texts) expect(t.y * tallPx >= 269 - 1 && (t.y + t.h) * tallPx <= 1248 + 1, `"${t.text}" is at ${Math.round(t.y * tallPx)}–${Math.round((t.y + t.h) * tallPx)} px, outside the Reels-safe 269–1248`);
    // 카운터 · 안전영역 한 줄 (타이핑하는 대로)
    expect((await count()) === `${CLOSING.length} / 80`, `the counter reads ${await count()} for ${CLOSING.length} characters`);
    expect(await p.getByTestId('mi-closing-msg').getAttribute('data-tone') === 'fits' && /^Fits the safe zone in \d lines?\.$/.test(await p.getByTestId('mi-closing-msg').innerText()), `the safe zone line reads: ${await p.getByTestId('mi-closing-msg').innerText()}`);
    expect(await closing.getAttribute('aria-invalid') === null, 'a closing line inside the limit is marked invalid');
    // 한 줄 문구는 상자 맨 위에 붙지 않고 제목 바로 위에 앉는다 (설계 ED26 "Proposed": 글은 아래 끝에 앉는다)
    const line = mine.texts.find((t) => t.text.replace(/\n/g, ' ') === CLOSING); const titleText = mine.texts.find((t) => t.text === tall.name);
    expect(line.lines.length === 1, `the closing line wrapped to ${line.lines.length} lines`);
    expect(Math.abs((line.y + line.h) - titleText.y) < 0.002, `a one-line closing line floats ${(((titleText.y - (line.y + line.h)) * tallPx)).toFixed(1)} px above the title (box ${line.h * tallPx} px tall)`);
    expect(line.h * tallPx < 60, `the one-line closing line box is ${(line.h * tallPx).toFixed(0)} px tall, a 3-line box`);
    for (let i = 0; i < mine.texts.length; i++) for (let j = i + 1; j < mine.texts.length; j++) expect(overlap(mine.texts[i], mine.texts[j]) < 1e-6, `"${mine.texts[i].text}" overlaps "${mine.texts[j].text}"`);
    await shot(p, 'closing-line');
    await axe(p, 'dark quick 9:16 closing line');
    await closing.fill('');
    await saved(p);
    expect((await checkCard('closing line cleared')).address === tall.address, 'the address line did not come back after clearing the closing line');

    // 2c. 안전영역 표시 (ED26 · ED27): 가리는 띠는 어둡게, 점선이 안전 사각형(x 65–1015 · y 269–1248), 띠마다 이름표. 단추는 9:16에서만 켜진다
    const zoneBtn = p.getByTestId('safe-zone-button');
    expect(await zoneBtn.isEnabled() && await zoneBtn.getAttribute('aria-pressed') === 'true', 'the Safe zone button is not on by default for 9:16');
    const overlay = p.getByTestId('safe-zone-overlay'); await overlay.waitFor();
    const pb = await preview(p).boundingBox(); const lb = await p.getByTestId('safe-zone-line').boundingBox();
    const near = (a, b) => Math.abs(a - b) < 1.5;
    expect(near((lb.x - pb.x) / pb.width * 1080, 65) && near((lb.x + lb.width - pb.x) / pb.width * 1080, 1015) && near((lb.y - pb.y) / pb.height * 1920, 269) && near((lb.y + lb.height - pb.y) / pb.height * 1920, 1248),
      `the dashed line is x ${((lb.x - pb.x) / pb.width * 1080).toFixed(0)}–${((lb.x + lb.width - pb.x) / pb.width * 1080).toFixed(0)}, y ${((lb.y - pb.y) / pb.height * 1920).toFixed(0)}–${((lb.y + lb.height - pb.y) / pb.height * 1920).toFixed(0)}`);
    expect(await p.getByTestId('safe-zone-top').innerText() === 'Top 14%' && await p.getByTestId('safe-zone-bottom').innerText() === 'Bottom 35%', 'the band labels are not Top 14% / Bottom 35%');
    const shade = await p.getByTestId('safe-zone-line').evaluate((e) => { const c = getComputedStyle(e); return { shadow: c.boxShadow, style: c.borderTopStyle }; });
    expect(/rgba\(0, 0, 0, 0\.4/.test(shade.shadow) && shade.style === 'dashed', `the covered bands are not darkened or the line is not dashed: ${JSON.stringify(shade)}`);
    expect(await p.getByTestId('safe-zone-warning').count() === 0, 'a warning shows although every text is inside the safe zone');
    await shot(p, 'safe-zone-overlay');
    await axe(p, 'dark quick 9:16 safe zone overlay');
    await zoneBtn.click(); expect(await p.getByTestId('safe-zone-overlay').count() === 0, 'Safe zone off still draws the overlay');
    await zoneBtn.click(); await overlay.waitFor();

    // 2d. 한도(80자) 초과: 쓴 글은 그대로 두고 빨간 카운터 · 테두리(aria-invalid) · "23 characters too many" — 내보내기는 줄일 때까지 막힌다
    const OVER = 'Free step-by-step guide and the full parts list for this gingerbread house: lefa.pics/gingerbread-house';
    expect(Array.from(OVER).length === 103, `the over-limit sample is ${Array.from(OVER).length} characters`);
    await closing.fill(OVER); await saved(p);
    expect((await count()) === '103 / 80' && (await closing.inputValue()) === OVER, `over the limit: counter ${await count()}, kept ${(await closing.inputValue()).length} characters`);
    expect(await closing.getAttribute('aria-invalid') === 'true' && await p.getByTestId('mi-closing-msg').getAttribute('data-tone') === 'over', 'over the limit: the box is not marked invalid');
    expect((await p.getByTestId('mi-closing-msg').innerText()).includes('23 characters too many. Shorten it to 80 or fewer.'), `over message: ${await p.getByTestId('mi-closing-msg').innerText()}`);
    const red = await p.getByTestId('mi-closing-count').evaluate((e) => getComputedStyle(e).color);
    expect(red !== await p.getByTestId('mi-closing-line').evaluate((e) => getComputedStyle(e).color), 'the over counter is not coloured differently');
    await shot(p, 'closing-over');
    await axe(p, 'dark quick closing line over the limit');
    await p.reload(); await h1(p).filter({ hasText: title }).waitFor(); await openClosing();
    expect((await closing.inputValue()) === OVER, 'the over-limit text was not kept after reload');
    await openExport(p, base, `/studio/media/projects/${id}`);
    const blockedChecks = await p.getByTestId('export-checks').innerText();
    expect(blockedChecks.includes('The closing line is too long') && blockedChecks.includes('103 characters and the limit is 80'), `the export checks do not block on the closing line: ${blockedChecks}`);
    expect(await p.getByTestId('export-panel').getByTestId('export-start').isDisabled(), 'Start export is enabled with a closing line over the limit');
    await openQuick(); await openClosing();
    await closing.fill(Array.from(OVER).slice(0, 80).join('')); await saved(p);
    expect((await count()) === '80 / 80' && await closing.getAttribute('aria-invalid') === null, `at the limit the counter reads ${await count()}`);
    await openExport(p, base, `/studio/media/projects/${id}`);
    expect(!(await p.getByTestId('export-checks').innerText()).includes('The closing line is too long') && await p.getByTestId('export-panel').getByTestId('export-start').isEnabled(), 'an 80-character closing line still blocks export');
    await openQuick(); await openClosing();
    await closing.fill(''); await saved(p);
    expect((await checkCard('after the over-limit test')).address === tall.address, 'the address line did not come back after clearing the long closing line');

    // 3. 그 짧은 주소가 실제 작품 화면으로 보낸다
    const anon = await b.newContext({ viewport: { width: 1280, height: 900 } }); const a = ready(await anon.newPage());
    await a.goto(`http://${tall.address}`); await h1(a).filter({ hasText: 'E2E Car' }).first().waitFor({ timeout: 15000 });
    const workId = /\/projects\/([0-9a-f-]{36})$/.exec(new URL(a.url()).pathname)?.[1]; expect(!!workId, `the short address opened ${a.url()}`);
    await anon.close();

    // 4. 16:9로 바꿔도 이름 · 만든 이 · 같은 주소, 겹치지 않는다
    await p.getByRole('radiogroup', { name: 'Aspect ratio' }).getByRole('radio', { name: '16:9' }).click(); // Template 모드의 비율은 미리보기 아래 한 곳 (D5)
    await p.waitForFunction(() => { const el = document.querySelector('[data-testid="quick-preview"]'); return !!el && el.getBoundingClientRect().width > el.getBoundingClientRect().height * 1.5; });
    await saved(p);
    const wideBtn = p.getByTestId('safe-zone-button');
    expect(await wideBtn.isDisabled() && (await wideBtn.getAttribute('title')) === 'The safe zone is for 9:16 videos.', 'the Safe zone button is not disabled with its tooltip at 16:9');
    expect(await p.getByTestId('safe-zone-overlay').count() === 0, 'the safe zone overlay is still drawn at 16:9');
    const wide = await checkCard('16:9');
    expect(wide.address === tall.address, `16:9 shows another address (${wide.address})`);
    await shot(p, 'ending-16x9');

    // 5. 마지막 프레임 스틸 PNG — 모델이 가장자리에 닿지 않는다(잘리지 않았다), 가운데에는 모델이 있다
    const project = `/studio/media/projects/${id}`;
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
      let n = 0; for (let y = Math.floor(h * 0.1); y < Math.floor(h * 0.5); y++) for (let x = Math.floor(w * 0.3); x < Math.floor(w * 0.7); x++) if (off(x, y)) n++;
      return { w, h, edge, n };
    }, PAPER);
    expect(px.w === 1920 && px.h === 1080, `the 16:9 still is ${px.w}×${px.h}`);
    expect(px.edge === 0, `${px.edge} pixels touch the edge of the still`);
    expect(px.n > 20000, `the model is missing from the middle of the still: ${JSON.stringify(px)}`);

    // 6. 단계가 있는 E2E Car: 스위치는 켜진 채 "실제 순서"를 말한다. 단계를 뺀 같은 차를 올린 프로젝트: 켜진 채 보여주기용 조립("순서는 진짜가 아니에요"), 끄면 짧은 컷, Undo로 다시 조립
    await openQuick(); await unfoldBuild();
    await p.getByTestId('build-first').waitFor();
    expect(await p.getByTestId('build-first').isChecked() && /real order/.test(await p.getByTestId('build-first-why').innerText()) && !/not the real order/.test(await p.getByTestId('build-first-why').innerText()),
      `a model with real steps: ${await p.getByTestId('build-first-why').innerText()}`);
    const flat = `${artifacts}/E2E No Steps ${RUN}.ldr`;
    // 변환기는 낱말 STEP이 든 메타 줄(주석 포함)을 모두 단계로 센다 — 그런 줄을 다 뺀다
    await writeFile(flat, (await readFile(model, 'utf8')).split(/\r?\n/).filter((l) => !/^\s*0\b.*\b(step|rotstep)\b/i.test(l)).join('\n'));
    await p.goto(`${base}/studio/media/new?template=cinematic-reveal`);
    await toSource(h1(p));
    await p.getByRole('radio', { name: /Upload a model/ }).check({ force: true });
    await p.getByTestId('mv2-model-input').setInputFiles(flat);
    await p.locator('.lf-mwiz__files').getByText(`E2E No Steps ${RUN}.ldr`).waitFor();
    await sourceContinue(p);
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('radio', { name: '20 s', exact: true }).check({ force: true });
    const flatTitle = `E2E No Steps ${RUN} · Reel`;
    await p.getByLabel('Project name').fill(flatTitle);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/check\?auto=1$/, { timeout: 30000 }); // 올린 모델 파일은 파일 확인에서 변환을 본다 (단계 없음 메모가 있어 편집기로 저절로 가지 않는다)
    const flatId = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    // 경고가 있으면(단계 없음) 저절로 넘어가지 않고 Continue가 편집기로 간다
    await h1(p).filter({ hasText: /Your model is ready, with 1 note/ }).waitFor({ timeout: 120000 });
    await p.waitForTimeout(3000);
    expect(/\/check\?auto=1$/.test(p.url()), `a model with a note moved on by itself: ${p.url()}`);
    await p.getByRole('link', { name: 'Continue' }).click(); await p.waitForURL(new RegExp(`/projects/${flatId}/edit$`));
    await p.goto(`${base}/studio/media/projects/${flatId}/quick`); await h1(p).filter({ hasText: flatTitle }).waitFor();
    await preview(p).and(p.locator('[data-template="cinematic-reveal"]')).waitFor();
    await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 });
    await unfoldBuild();
    const visual = p.locator('.lf-mq-visual');
    await visual.waitFor();
    // 올린 모델은 공개 작품이 없다 — 엔딩에 주소 줄이 없다 (이름 · 만든 이는 있다)
    const flatEnd = (await ending(p)).texts.map((t) => t.text.replace(/\n/g, ' '));
    expect(!flatEnd.some((x) => x.startsWith('View on Lefa')) && flatEnd.some((x) => x.startsWith('by ')), `the uploaded model's ending: ${flatEnd.join(' | ')}`);
    await seek(p, 0);
    const sw = p.getByRole('switch', { name: VISUAL });
    await p.waitForFunction(() => !document.querySelector('.lf-mq-visual input')?.disabled, null, { timeout: 30000 }); // 모델을 읽는 동안은 꺼져 있다
    // 단계가 없으면 기본은 끔 — 짧은 컷 (내보낸 영상에는 "실제 순서가 아니에요" 표시가 없어 지어낸 조립을 기본으로 두지 않는다)
    expect(!(await sw.isChecked()), 'the build is on by default for a file without steps');
    expect((await visual.innerText()).includes('instead of a made-up build'), 'the switch does not say why the build is replaced');
    const sceneAt = (name) => p.waitForFunction((n) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-scene') === n, name, { timeout: 10000 });
    await visual.getByText(VISUAL).click();
    expect(await sw.isChecked(), 'the switch did not turn on');
    await sceneAt('Build'); // 미리보기가 그 자리로 간다
    expect((await visual.innerText()).includes('not the real order'), 'switched on, the line does not say the order is not real');
    await shot(p, 'build-on');
    await axe(p, 'dark quick · build on');
    await p.locator('.lf-ed5-top').getByRole('button', { name: 'Undo' }).click();
    await p.waitForFunction(() => !document.querySelector('.lf-mq-visual input')?.checked);
    await sceneAt('Exterior');
    await saved(p);
    await p.reload(); await h1(p).filter({ hasText: flatTitle }).waitFor(); await unfoldBuild(); await visual.waitFor();
    expect(!(await sw.isChecked()), 'after undo and reload the build is on');
    const flatQuick = `${base}/studio/media/projects/${flatId}/quick`;

    // 7. 작품을 비공개로 내리면 주소 줄이 사라진다 (이름 · 만든 이는 그대로). 다시 공개하면 돌아온다
    const workUrl = `${base}/studio/projects/${workId}?tab=publish`;
    // 공개일 때 설명서 링크를 넣어 둔다 — 공개를 내리면 그 주소는 더는 열리지 않는다 (리뷰: 끝 글에 남은 옛 주소를 알린다)
    await openQuick(); await (await openClosing()).fill(''); await p.getByTestId('mi-closing-link').click(); await saved(p);
    expect(await (await openClosing()).inputValue() === `Instructions: ${tall.address}`, 'Add my instructions link did not fill the work address');
    const pick = (group, name) => p.getByRole('radiogroup', { name: group }).locator('label.ult-choice').filter({ has: p.getByRole('radio', { name, exact: true }) }).click();
    await p.goto(workUrl);
    await p.getByRole('radiogroup', { name: 'Who can see it' }).waitFor({ timeout: 10000 });
    await pick('Who can see it', 'Private');
    await p.getByRole('radiogroup', { name: 'When you publish' }).waitFor({ timeout: 10000 });
    try {
      await openQuick();
      const e = await ending(p);
      const all = e.texts.map((t) => t.text.replace(/\n/g, ' '));
      expect(!all.some((x) => x.startsWith('View on Lefa')), `the address line is still there after unpublishing: ${all.join(' | ')}`);
      // 끝 글에 남은 옛 주소: 경고 한 줄 + Remove the link (점검에도 같은 판정 — 막지 않는다)
      await openClosing();
      const stale = p.getByTestId('mi-closing-stale'); await stale.waitFor();
      expect((await stale.innerText()).includes('The link in your closing line no longer opens a public page.'), `the stale link warning reads ${await stale.innerText()}`);
      await shot(p, 'closing-stale');
      await axe(p, 'dark quick closing line, stale link');
      await p.getByTestId('mi-closing-stale-remove').click(); await saved(p);
      await stale.waitFor({ state: 'detached' });
      // 비공개 작품(ED20 "Empty · private work"): 자리 표시는 "Nothing shown", 안내는 "주소를 보이지 않는다"
      const pc = await openClosing();
      expect((await pc.getAttribute('placeholder')) === 'Nothing shown' && (await count()) === '0 / 80', `private: placeholder ${await pc.getAttribute('placeholder')}, counter ${await count()}`);
      const pmsg = await p.getByTestId('mi-closing-msg').innerText();
      expect(pmsg === 'This work is private, so it has no page address to link. Publish it first, or type your own link.', `private message: ${pmsg}`);
      expect(await p.getByTestId('mi-closing-link').isDisabled(), 'Add my instructions link is enabled for a private work');
      await shot(p, 'closing-private');
      await axe(p, 'dark quick closing line, private work');
      expect(all.includes(tall.name) && all.includes(tall.by), `the name or creator went missing after unpublishing: ${all.join(' | ')}`);
      await shot(p, 'unpublished');
    } finally {
      await p.goto(workUrl);
      await p.getByRole('radiogroup', { name: 'When you publish' }).waitFor({ timeout: 10000 });
      await pick('When you publish', 'Public');
      await publishProject(p);
    }
    await openQuick();
    expect((await checkCard('republished')).address === tall.address, 'the address did not come back after publishing again');

    // 8. 라이트 테마 axe · 휴대폰 390px (넘치지 않음 · 스위치 44px)
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await openQuick(l); await axe(l, 'light quick · ending project');
    await l.goto(flatQuick); await h1(l).filter({ hasText: flatTitle }).waitFor(); await unfoldBuild(l); await l.locator('.lf-mq-visual').waitFor();
    await axe(l, 'light quick · build switch');
    await light.close();
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(flatQuick); await h1(m).filter({ hasText: flatTitle }).waitFor(); await preview(m).waitFor();
    await settle(m);
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 1, `Quick Create is ${over}px wider than the phone`);
    // 휴대폰: 템플릿 목록 아래에 "Build the model first" 스위치가 있고(44px), Words 시트의 엔딩 문구 칸은 44px 이상
    if (TPL_V3) { await phoneTab(m, 'Motion'); await m.getByRole('dialog', { name: 'Motion' }).waitFor(); await settle(m); } // 새 화면: Build 스위치는 Motion 시트 안
    const vis = TPL_V3 ? m.getByRole('dialog', { name: 'Motion' }) : m.locator('.lf-mq-visual');
    await vis.first().waitFor();
    const target = await vis.locator('.ult-choice').first().evaluate((e) => e.getBoundingClientRect().height);
    expect(target >= 44, `the build switch is ${target}px tall on the phone`);
    if (TPL_V3) await m.getByRole('dialog', { name: 'Motion' }).getByRole('button', { name: 'Done' }).click();
    await phoneTab(m, 'Words');
    const wsheet = m.getByRole('dialog', { name: TPL_V3 ? 'Text' : 'Words' }); await wsheet.waitFor(); await settle(m);
    const tbox = await wsheet.locator('.lf-mi-closing__head .ult-choice').boundingBox();
    expect(tbox.height >= 44, `the Closing line switch is ${tbox.height}px tall on the phone`);
    const cbox = await wsheet.getByTestId('mi-closing-line').boundingBox();
    expect(cbox.height >= 44, `the Closing line box is ${cbox.height}px tall on the phone`);
    expect(await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 1, 'the Words sheet scrolls sideways on the phone');
    await axe(m, 'phone words sheet · closing line');
    await wsheet.getByRole('button', { name: 'Done' }).click();
    await axe(m, 'phone quick');
    await shot(m, 'phone');
    // 8b. 안전영역 밖 글자 (끌어서 아래 35%로 내려 둔 것처럼 상자를 14% 내린다): 경고 띠 "… are in the bottom 35%." + "Move up" — 점검의 clamp_text 고침 그대로, 한꺼번에 올라가고 되돌릴 수 있다.
    // 데스크톱 → 폰(44px) 순서. 폰의 오른쪽 위 모서리 단추(EDM11)도 본다
    await openQuick();
    // 프로젝트는 4번에서 16:9로 바뀌었다 — 안전영역은 9:16에서만 있으니 되돌린다
    await p.getByRole('radiogroup', { name: 'Aspect ratio' }).getByRole('radio', { name: '9:16' }).click();
    await p.waitForFunction(() => { const el = document.querySelector('[data-testid="quick-preview"]'); return !!el && el.getBoundingClientRect().height > el.getBoundingClientRect().width * 1.5; });
    await saved(p);
    const mc = await openClosing();
    await mc.fill('Instructions at my shop'); await saved(p);
    const rev = Number(sql(`select revision from media_projects where id = '${id}'`));
    sql(`update media_projects set snapshot = jsonb_set(snapshot, '{tracks}', (select jsonb_agg(case when t->>'type' = 'text' then jsonb_set(t, '{clips}', (select jsonb_agg(jsonb_set(c, '{box,y}', to_jsonb(((c->'box'->>'y')::float + 0.14)))) from jsonb_array_elements(t->'clips') c)) else t end) from jsonb_array_elements(snapshot->'tracks') t)), revision = ${rev + 1} where id = '${id}' and revision = ${rev}`);
    await openQuick();
    const lastF = Number(await p.locator('.lf-mq-transport__scrub').getAttribute('max')); await seek(p, lastF);
    await p.waitForFunction((n) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === String(n), lastF);
    const warn = p.getByTestId('safe-zone-warning'); await warn.waitFor({ timeout: 10000 });
    expect((await warn.innerText()).startsWith('Title and closing line are in the bottom 35%.'), `the warning reads: ${await warn.innerText()}`);
    expect(await p.getByTestId('safe-zone-overlay').getAttribute('data-hit') !== null, 'the dashed line does not turn red when text is outside the safe zone');
    const redLine = await p.getByTestId('safe-zone-line').evaluate((e) => getComputedStyle(e).borderTopColor);
    expect(redLine === 'rgb(255, 123, 107)', `the dashed line is ${redLine}, not red`);
    await openClosing(); expect(await p.getByTestId('mi-closing-msg').getAttribute('data-tone') === 'warn' && (await p.getByTestId('mi-closing-msg').innerText()).startsWith('Runs into the bottom 35%'), `the Closing line field says: ${await p.getByTestId('mi-closing-msg').innerText()}`);
    await shot(p, 'safe-zone-warning');
    await axe(p, 'dark quick safe zone warning');
    const before = await ending(p);
    expect(before.texts.some((t) => (t.y + t.h) * tallPx > 1248 + 1), 'the shifted text is not below 1248 px');
    await p.getByTestId('safe-zone-moveup').click();
    await warn.waitFor({ state: 'detached', timeout: 10000 });
    const moved = await ending(p);
    for (const t of moved.texts) expect(t.y * tallPx >= 269 - 1 && (t.y + t.h) * tallPx <= 1248 + 1, `after Move up "${t.text}" is at ${Math.round(t.y * tallPx)}–${Math.round((t.y + t.h) * tallPx)} px`);
    for (let i = 0; i < moved.texts.length; i++) for (let j = i + 1; j < moved.texts.length; j++) expect(overlap(moved.texts[i], moved.texts[j]) < 1e-6, `after Move up "${moved.texts[i].text}" overlaps "${moved.texts[j].text}"`);
    expect(moved.texts.length === before.texts.length, 'Move up changed how many texts are shown');
    await p.locator('.lf-ed5-top').getByRole('button', { name: 'Undo' }).click(); // 한 단계로 되돌린다
    await warn.waitFor({ timeout: 10000 });
    await saved(p);
    const m2 = ready(await phone.newPage()); await m2.goto(quickUrl); await h1(m2).filter({ hasText: title }).waitFor(); await preview(m2).waitFor();
    await m2.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 });
    await seek(m2, lastF);
    const wphone = m2.getByTestId('safe-zone-warning'); await wphone.waitFor({ timeout: 10000 });
    const mu = await m2.getByTestId('safe-zone-moveup').boundingBox();
    const corner = await m2.locator('.lf-mq-preview__corner button').boundingBox();
    expect(mu.height >= 44 && corner.width >= 44 && corner.height >= 44, `phone: Move up is ${mu.height}px tall, the Safe zone corner button ${corner.width}×${corner.height}`);
    expect(await m2.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 1, 'the phone preview with a warning scrolls sideways');
    await settle(m2); await shot(m2, 'phone-safe-zone');
    await axe(m2, 'phone quick safe zone warning');
    await m2.getByTestId('safe-zone-moveup').click(); await wphone.waitFor({ state: 'detached', timeout: 10000 });
    await m2.locator('.lf-mq-save[data-state="saved"]').waitFor({ timeout: 15000 });
    await m2.close();

    await phone.close();

    // 9. 정리 (올린 모델의 숨은 작품도 함께 지워진다)
    for (const [pid, name] of [[id, title], [flatId, flatTitle]]) {
      await p.goto(`${base}/studio/media/projects/${pid}`); await h1(p).filter({ hasText: name }).waitFor();
      await p.getByRole('button', { name: 'Delete' }).click();
      await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
      await p.waitForURL(/\/studio\/media$/);
    }

    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
