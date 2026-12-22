// Media Lab 템플릿 통합 C (설계 D11 TPL01 · TPL04 · TPL04b · TPLM03, MEDIA_LAB_V2): 끝 글(Closing line) = 설명서 링크.
// 예전에는 Instructions Promo(지웠다 — 옛 주소는 쇼케이스로 열린다)의 끝 장면 "Get the instructions"가 이 줄이었다. 끝 글 · "Add my instructions link"는 엔딩이 있는 모든 템플릿의 기능이라
// 그대로 Cinematic Showcase(3D 모델 프로젝트의 기본 · 마지막 장면 Reveal)에서 본다. Words가 펼쳐진 채 열리는 것은 Instructions Promo만이었으니 이제는 접힌 채 열리고 사람이 펼친다.
// 내 작품(E2E Car — 10번에서 공개)으로 Cinematic Showcase 9:16 새 프로젝트 → 갤러리 카드 "Cinematic Showcase · Open, build, reveal." → Words를 펼치면 Closing line은
// 보통 글 항목(스위치 켬 · "0 / 80" · 자리 표시 "View on Lefa · <주소>") → "Add my instructions link"가 칸을 "Instructions: <이 사이트 호스트>/r/<slug>"로 채우고 "Link added" ·
// 마지막 장면(Reveal)의 마지막 글 → Remove the link → 쓴 글 뒤에 붙이기 → 미리보기에서 그 글을 눌러 도구 줄(이름 · 고치기 · 위로 · 아래로 · 원래 자리로 · 지우기):
// 위로 · 아래로 한 줄씩, 고치기는 Words 칸으로 포커스, Delete로 지우면 스위치가 꺼지고 Undo로 돌아온다 → 스위치 끔/켬 → 다시 열어도 그대로 →
// 샘플(Sample Car) Cinematic Showcase: 단추가 꺼지고 까닭, 쓴 끝 글은 원작자(CC BY) 줄 위 → axe(다크 · 라이트) · 폰 390px(가로 넘침 없음 · 44px · 시트의 위로 · 아래로 · 지우기 · 미리보기 고치기 → Words 시트). 끝나면 지운다
import { AxeBuilder } from '@axe-core/playwright';
import { toSource, sourceContinue, phoneTab } from '../lib.mjs';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab instructions link (Cinematic Showcase ending): the closing line is an ordinary text item, Add my instructions link fills or appends the work address as the last line, click it in the preview to edit, move or delete',
  tags: ['media', 'studio', 'a11y', 'mobile', 'tplmerge', 'text'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/145-${n}.png` }); };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const preview = (page) => page.getByTestId('quick-preview');
    const saved = (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const loaded = (page) => page.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 90000 });
    const host = new URL(base).host;
    const ADDRESS = new RegExp(`^${host.replace(/[.]/g, '\\.')}/r/[a-km-np-z2-9]{6,7}$`);
    const seekEnd = async (page) => {
      const last = Number(await page.locator('.lf-mq-transport__scrub').getAttribute('max'));
      await page.locator('.lf-mq-transport__scrub').evaluate((el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); }, last);
      await page.waitForFunction((n) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === String(n), last, { timeout: 15000 });
      await page.evaluate(() => document.fonts?.ready);
      return last;
    };
    /** 마지막 프레임에 그려진 글자 (줄을 이은 글 · 상자 0..1) */
    const endTexts = (page) => page.locator('.lf-mq-preview__texts li').evaluateAll((els) => els.map((e) => ({ t: e.innerText.replace(/\n/g, ' '), y: parseFloat(e.style.top) / 100, h: parseFloat(e.style.height) / 100 })));
    const words = (page) => page.locator('[data-testid="mi-words"]');
    const unfoldWords = async (page = p) => { const t = words(page).getByTestId('mi-words-toggle'); if ((await t.getAttribute('aria-expanded')) !== 'true') await t.click(); };
    const closing = (page = p) => page.getByTestId('mi-closing-line');
    const linkText = (page) => page.locator('[data-testid="quick-text"][data-clip^="text-cta"]');
    const centreY = async (page) => { const pb = await preview(page).boundingBox(); const hb = await linkText(page).boundingBox(); return (hb.y + hb.height / 2 - pb.y) / pb.height; };
    const newProject = async (source, pick, title) => {
      await p.goto(`${base}/studio/media/new?template=cinematic-reveal${source ? `&source=${source}` : ''}`);
      await toSource(h1(p));
      await p.getByRole('radio', { name: pick }).first().check({ force: true });
      await sourceContinue(p);
      await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
      await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
      await p.getByLabel('Project name').fill(title);
      await p.getByRole('button', { name: 'Create project' }).click();
      await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/(edit|check\?auto=1)$/);
      if (!p.url().endsWith('/edit')) { await Promise.race([p.waitForURL(/\/edit$/, { timeout: 30000 }), p.getByRole('link', { name: 'Continue' }).waitFor({ timeout: 30000 })]).catch(() => {}); if (!p.url().endsWith('/edit')) await p.getByRole('link', { name: 'Continue' }).click({ timeout: 8000 }).catch(() => undefined); await p.waitForURL(/\/edit$/); }
      return /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    };
    const open = async (page, id, title) => {
      await page.goto(`${base}/studio/media/projects/${id}/edit`); await h1(page).filter({ hasText: title }).waitFor({ timeout: 15000 });
      await preview(page).and(page.locator('[data-template="cinematic-reveal"]')).waitFor(); await loaded(page);
    };

    // 1. 내 작품 · Cinematic Showcase · 9:16 → 편집기 Template 모드
    const title = `E2E Car · Instructions ${RUN}`;
    const id = await newProject('', /E2E Car/, title);
    // 펼친 묶음은 템플릿마다 localStorage에 기억된다(앞 시나리오가 펼쳐 둔 값이 남는다) — 처음 열 때의 기본(Words는 접힘)을 보려면 기억을 비운다
    await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('lefa-makeit')) localStorage.removeItem(k); });
    await open(p, id, title);
    // 갤러리 카드 (TPL01): 이름 · 한 줄 설명. 골라져 있다
    const card = p.getByTestId('tpl-card-cinematic-reveal');
    // 좁은 칸에서는 한 줄 설명을 CSS가 숨긴다 — 글은 DOM에서 본다
    const cardName = await card.locator('.lf-c5-card__name').textContent(); const cardDesc = await card.locator('.lf-c5-card__desc').textContent();
    expect(cardName === 'Cinematic Showcase' && cardDesc === 'Open, build, reveal.', `the template card reads ${cardName} · ${cardDesc}`);
    expect(await card.getAttribute('aria-checked') === 'true', 'Cinematic Showcase is not the picked card (the default for a 3D model project)');
    // 지운 설명서 홍보 · 시네마틱 조립 카드는 없다 (112 · 143이 목록 전체를 본다)
    expect(await p.getByTestId('tpl-card-instructions-promo-light').count() === 0 && await p.getByTestId('tpl-card-cinematic-assembly').count() === 0, 'a retired template card is still in the gallery');

    // 2. Words는 접힌 채 열린다 (Instructions Promo만 펼쳤다) → 펼치면 Closing line은 보통 글 항목: 스위치 켬 · 0 / 80 · 엔딩이 보일 것 "View on Lefa · <주소>" · 단추가 넣을 글
    expect(await words(p).getByTestId('mi-words-toggle').getAttribute('aria-expanded') !== 'true', 'Words is open by default in Cinematic Showcase');
    await unfoldWords();
    await closing().waitFor();
    expect(await p.getByTestId('mi-closing-switch').isChecked() && await p.getByTestId('mi-closing-count').innerText() === '0 / 80', `empty public: switch ${await p.getByTestId('mi-closing-switch').isChecked()}, counter ${await p.getByTestId('mi-closing-count').innerText()}`);
    const ph = await closing().getAttribute('placeholder');
    expect(ph.startsWith('View on Lefa · ') && ADDRESS.test(ph.slice('View on Lefa · '.length)), `the empty placeholder is ${ph}`);
    const address = ph.slice('View on Lefa · '.length); const LINE = `Instructions: ${address}`;
    expect(await p.getByTestId('mi-closing-link-adds').innerText() === `Adds “${LINE}”.`, `the button note reads ${await p.getByTestId('mi-closing-link-adds').innerText()}`);
    expect((await p.getByTestId('mi-words-note').innerText()) === 'These words change this video only. Click a line in the preview to edit, move or delete it.', 'the Words note does not say to click a line in the preview');
    await shot(p, 'empty');
    await axe(p, 'dark words · closing line empty');

    // 3. Add my instructions link: 칸이 채워지고 "Link added" · Remove the link. 미리보기는 엔딩으로 가서 마지막 장면의 마지막 글로 보인다 ("View on Lefa" 줄을 대신한다)
    await p.getByTestId('mi-closing-link').click(); await saved(p);
    expect(await closing().inputValue() === LINE, `the button filled ${await closing().inputValue()}`);
    await p.getByTestId('mi-closing-link-added').waitFor();
    expect(await p.getByTestId('mi-closing-link').count() === 0 && await p.getByTestId('mi-closing-link-remove').isVisible(), 'the button did not turn into Link added + Remove the link');
    expect(await p.getByTestId('mi-closing-count').innerText() === `${LINE.length} / 80`, `the counter reads ${await p.getByTestId('mi-closing-count').innerText()}`);
    expect(/^Fits the safe zone in \d lines?\. This is the last line of the video\.$/.test(await p.getByTestId('mi-closing-msg').innerText()), `the line reads ${await p.getByTestId('mi-closing-msg').innerText()}`);
    await seekEnd(p);
    expect(await preview(p).getAttribute('data-scene') === 'Reveal', `the last scene is ${await preview(p).getAttribute('data-scene')}`);
    const end1 = await endTexts(p);
    expect(end1.some((x) => x.t === LINE) && !end1.some((x) => x.t.startsWith('View on Lefa')), `the ending shows ${end1.map((x) => x.t).join(' | ')}`);
    await shot(p, 'link-added');
    await axe(p, 'dark words · link added');

    // 4. Remove the link → 비고, 쓴 글이 있으면 그 뒤에 붙인다 (바꾸지 않는다)
    await p.getByTestId('mi-closing-link-remove').click(); await saved(p);
    expect(await closing().inputValue() === '' && await p.getByTestId('mi-closing-link').isEnabled(), 'Remove the link did not empty the line');
    const OWN = 'Free build guide for this car';
    await closing().fill(OWN); await saved(p);
    expect(await p.getByTestId('mi-closing-link-adds').innerText() === `Adds “${LINE}” after your text.`, `with own text the note reads ${await p.getByTestId('mi-closing-link-adds').innerText()}`);
    await p.getByTestId('mi-closing-link').click(); await saved(p);
    expect(await closing().inputValue() === `${OWN} · ${LINE}`, `appending made ${await closing().inputValue()}`);
    await p.getByTestId('mi-closing-link-remove').click(); await saved(p);
    expect(await closing().inputValue() === OWN, `removing the appended link left ${await closing().inputValue()}`);
    await closing().fill(''); await saved(p);
    await p.getByTestId('mi-closing-link').click(); await saved(p);

    // 5. 미리보기에서 그 글을 누르면 도구 줄: 이름 "Closing line" · 고치기 · 위로 · 아래로 · 원래 자리로 · 지우기
    await seekEnd(p);
    await linkText(p).click();
    const tools = p.getByTestId('quick-text-tools'); await tools.waitFor();
    // 이름표는 미리보기 폭이 넉넉할 때만 (데스크톱 9:16 미리보기는 좁아 위로 · 아래로까지) — 있으면 "Closing line"
    if (await p.getByTestId('quick-text-name').count()) expect(await p.getByTestId('quick-text-name').innerText() === 'Closing line', 'the toolbar does not name the closing line');
    expect(await p.getByTestId('quick-text-edit').getAttribute('aria-label') === 'Edit the closing line', 'the closing line toolbar has no named edit button');
    for (const t of ['quick-text-edit', 'quick-text-up', 'quick-text-down', 'quick-text-reset', 'quick-text-remove']) expect(await p.getByTestId(t).count() === 1, `the closing line toolbar has no ${t}`);
    // 누르는 곳 44px는 폰(터치)에서 본다 (10번) — 데스크톱 도구 줄은 #165와 같은 40px
    await shot(p, 'toolbar');
    await axe(p, 'dark preview · closing line selected');
    const y0 = await centreY(p);
    await p.getByTestId('quick-text-up').click(); await saved(p);
    const y1 = await centreY(p);
    expect(y1 < y0 - 0.005, `Move up moved the line from ${y0.toFixed(3)} to ${y1.toFixed(3)}`);
    expect(await p.getByTestId('quick-text-reset').isEnabled(), 'Back to its place is dimmed after Move up');
    await p.getByTestId('quick-text-down').click(); await saved(p);
    expect(Math.abs(await centreY(p) - y0) < 0.003, `Move down did not bring the line back (${(await centreY(p)).toFixed(3)} vs ${y0.toFixed(3)})`);
    // 끌어 옮기기 (#165와 같다): 조금 위로
    { const pb = await preview(p).boundingBox(); const hb = await linkText(p).boundingBox();
      await p.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await p.mouse.down(); await p.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2 - pb.height * 0.05, { steps: 6 }); await p.mouse.up(); await saved(p); }
    expect(await centreY(p) < y0 - 0.02, `dragging did not move the closing line (${(await centreY(p)).toFixed(3)})`);
    await p.getByTestId('quick-text-reset').click(); await saved(p);
    expect(Math.abs(await centreY(p) - y0) < 0.003, 'Back to its place did not return the closing line');
    // 고치기 → Words의 Closing line 칸으로 포커스 (Words를 접어 두어도 펼친다)
    await words(p).getByTestId('mi-words-toggle').click();
    expect(await closing().count() === 0, 'Words did not fold');
    await linkText(p).click(); await p.getByTestId('quick-text-edit').click();
    await p.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'mi-closing-line', null, { timeout: 5000 });
    expect(await words(p).getByTestId('mi-words-toggle').getAttribute('aria-expanded') === 'true', 'Edit did not open Words');
    // Delete로 지우기 = 스위치를 끈 것: 글이 사라지고 스위치가 꺼진다, 토스트 Undo로 돌아온다
    await seekEnd(p);
    await linkText(p).click(); await p.keyboard.press('Delete');
    const toast = p.locator('.ult-toast').filter({ hasText: 'Text removed' }); await toast.waitFor(); await saved(p);
    expect(await linkText(p).count() === 0 && !(await p.getByTestId('mi-closing-switch').isChecked()) && await closing().inputValue() === '', 'deleting the closing line in the preview did not turn its switch off');
    await toast.getByRole('button', { name: 'Undo' }).click(); await saved(p);
    expect(await closing().inputValue() === LINE && await p.getByTestId('mi-closing-switch').isChecked(), 'Undo did not bring the closing line back');

    // 6. 스위치 끔 → 엔딩에 끝 글이 없다. 켬 → 작품 주소 줄 ("View on Lefa")
    await p.getByTestId('mi-closing-switch').click({ force: true }); await saved(p);
    await seekEnd(p);
    expect(!(await endTexts(p)).some((x) => x.t === LINE || x.t.startsWith('View on Lefa')), 'the switch off still shows a closing line');
    expect((await p.getByTestId('mi-closing-msg').innerText()) === 'Off, so the video ends without a closing line.', `switch off says ${await p.getByTestId('mi-closing-msg').innerText()}`);
    await p.getByTestId('mi-closing-switch').click({ force: true }); await saved(p);
    await seekEnd(p);
    expect((await endTexts(p)).some((x) => x.t.startsWith('View on Lefa')), 'switching on did not bring the address line back');
    await p.getByTestId('mi-closing-link').click(); await saved(p);

    // 7. 한도를 넘게 붙여도 주소는 잘리지 않고 빨간 카운터 (쓴 글은 그대로 — 줄일 때까지 내보내기가 막힌다)
    await closing().fill('a'.repeat(60)); await saved(p);
    await p.getByTestId('mi-closing-link').click(); await saved(p);
    expect((await closing().inputValue()).endsWith(address) && await p.getByTestId('mi-closing-msg').getAttribute('data-tone') === 'over', `over the limit: ${await closing().inputValue()} · ${await p.getByTestId('mi-closing-msg').innerText()}`);
    await shot(p, 'over');
    await closing().fill(''); await p.getByTestId('mi-closing-link').click(); await saved(p);

    // 8. 다시 열어도 그대로 (저장되는 것은 장면 JSON의 글자 하나)
    await p.reload(); await h1(p).filter({ hasText: title }).waitFor(); await preview(p).waitFor(); await loaded(p); await unfoldWords();
    expect(await closing().inputValue() === LINE, `after reload the closing line is ${await closing().inputValue()}`);

    // 9. 라이트 쿠키 axe
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 982 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await open(l, id, title); await unfoldWords(l); await axe(l, 'light words · link added');
    await seekEnd(l); await linkText(l).click(); await l.getByTestId('quick-text-tools').waitFor(); await axe(l, 'light preview · closing line selected');
    await light.close();

    // 10. 폰 390px: 가로 넘침 없음 · Words 시트의 끝 글(스위치 · 단추 · "This line in the video" 위로 · 아래로 · 지우기 44px) · 미리보기에서 고치기 → Words 시트 (TPLM03)
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await open(m, id, title);
    expect(await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 1, 'the phone editor scrolls sideways');
    await phoneTab(m, 'Words');
    let sheet = m.getByRole('dialog', { name: process.env.E2E_TPL_V3 === '0' ? 'Words' : 'Text' }); await sheet.waitFor(); await settle(m);
    await sheet.getByTestId('mi-closing-tools').scrollIntoViewIfNeeded();
    for (const [n, h, w] of await sheet.locator('[data-testid="mi-closing-tools"] button, [data-testid="mi-closing-link-remove"]').evaluateAll((els) => els.map((e) => [e.getAttribute('data-testid'), e.offsetHeight, e.offsetWidth]))) expect(h >= 44 && w >= 44, `phone ${n} is ${w}×${h}px`);
    expect((await sheet.locator('.lf-mi-closing__head .ult-choice').boundingBox()).height >= 44, 'the phone Closing line switch is under 44px');
    expect(await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 1, 'the Words sheet scrolls sideways on the phone');
    await shot(m, 'phone-sheet');
    await axe(m, 'phone words sheet · closing line');
    await sheet.getByTestId('mi-closing-up').tap(); await m.locator('[data-testid="save-state"][data-state="saved"]').waitFor({ timeout: 15000 });
    await sheet.getByTestId('mi-closing-down').tap(); await m.locator('[data-testid="save-state"][data-state="saved"]').waitFor({ timeout: 15000 });
    await sheet.getByRole('button', { name: 'Done' }).tap(); await sheet.waitFor({ state: 'detached' });
    await seekEnd(m);
    await linkText(m).tap(); await m.getByTestId('quick-text-tools').waitFor();
    for (const [n, h, w] of await m.locator('[data-testid="quick-text-tools"] button').evaluateAll((els) => els.map((e) => [e.getAttribute('data-testid'), e.offsetHeight, e.offsetWidth]))) expect(h >= 44 && w >= 44, `phone toolbar ${n} is ${w}×${h}px`);
    expect(await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 1, 'the phone preview toolbar scrolls sideways');
    await m.getByTestId('quick-text-edit').tap();
    sheet = m.getByRole('dialog', { name: process.env.E2E_TPL_V3 === '0' ? 'Words' : 'Text' }); await sheet.waitFor();
    await m.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'mi-closing-line', null, { timeout: 5000 });
    await sheet.getByTestId('mi-closing-remove').tap();
    const mt = m.locator('.ult-toast').filter({ hasText: 'Text removed' }); await mt.waitFor();
    expect(await sheet.getByTestId('mi-closing-line').inputValue() === '', 'the phone trash did not remove the closing line');
    await mt.getByRole('button', { name: 'Undo' }).tap();
    await m.waitForFunction((v) => document.querySelector('[data-testid="mi-closing-line"]')?.value === v, LINE, { timeout: 5000 });
    await m.locator('[data-testid="save-state"][data-state="saved"]').waitFor({ timeout: 15000 });
    await phone.close();

    // 11. 샘플(Sample Car) · Cinematic Showcase: 단추는 꺼지고 까닭, 쓴 끝 글은 원작자 줄 위 (안전영역 안 맨 아래 띠 — 겹치지 않는다)
    const sTitle = `Sample Car · Instructions ${RUN}`;
    const sid = await newProject('sample', /Sample Car/, sTitle);
    await open(p, sid, sTitle); await unfoldWords();
    expect(await p.getByTestId('mi-closing-link').isDisabled(), 'the link button is on for a sample');
    expect((await p.getByTestId('mi-closing-msg').innerText()) === 'This is a sample model, so there is no work page of yours to link. Type your own words instead.', `sample: ${await p.getByTestId('mi-closing-msg').innerText()}`);
    const LONG = 'Free step-by-step guide for this car at my shop';
    await closing().fill(LONG); await saved(p);
    expect((await p.getByTestId('mi-closing-link-why').innerText()).startsWith('This is a sample model'), 'with text typed, the disabled button does not say why');
    await seekEnd(p); await p.waitForTimeout(300);
    const pb = await preview(p).boundingBox(); const cb = await p.getByTestId('credit-line').boundingBox();
    const creditTop = (cb.y - pb.y) / pb.height;
    const mine = (await endTexts(p)).find((x) => x.t === LONG);
    expect(!!mine, `the sample ending does not show the closing line: ${(await endTexts(p)).map((x) => x.t).join(' | ')}`);
    expect(mine.y + mine.h <= creditTop + 0.002, `the closing line ends at ${(mine.y + mine.h).toFixed(3)}, over the credit line top ${creditTop.toFixed(3)}`);
    await shot(p, 'sample');
    await axe(p, 'dark sample · closing line');

    // 12. 정리
    for (const [pid, name] of [[id, title], [sid, sTitle]]) {
      await p.goto(`${base}/studio/media/projects/${pid}`); await h1(p).filter({ hasText: name }).waitFor();
      await p.getByRole('button', { name: 'Delete' }).click();
      await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
      await p.waitForURL(/\/studio\/media$/);
    }
    expect(!a11y.length, `accessibility:\n${a11y.join('\n')}`);
  },
};
