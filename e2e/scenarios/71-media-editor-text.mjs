// Media Lab v2 편집기 · Text · Audio 패널 (D4 MLE04 · MLE05 · MLM03 시트, MEDIA_LAB_V2): 내 작품(E2E Car)으로 프로젝트 → /edit →
// Text: 캡션 더하기 · 문구 쓰기(미리보기에 보인다) · 자리 바꾸기 · 미리보기에서 끌어 옮기기 · 되돌리기 · 크기 · 다시 열어도 남는다 · 바인딩(작품 이름) ·
// Audio: 음원 파일이 없으면 "No audio yet" + Add a music file(올리기 · 되풀이 · 내보내기는 75-media-audio) · 규칙 링크 · No sound ·
// axe(다크 · 라이트, 심각 · 치명 0) · 휴대폰 390px 시트(넘치지 않음 · 44px)
import { AxeBuilder } from '@axe-core/playwright';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab v2 editor: Text and Audio panels (add, edit, move, undo, saved; honest empty music), phone sheet',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/71-${n}.png` }); };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const saved = async (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const scrub = async (page, f) => page.getByTestId('editor-scrub').evaluate((el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true }));
    }, f);
    const overlayTexts = (page) => page.locator('.lf-mle-preview__overlay').allInnerTexts();
    const inspector = (page) => page.getByTestId('text-inspector');
    const num = async (loc) => Number(await loc.inputValue());

    // 1. 프로젝트: 내 작품 E2E Car · Showcase · 9:16
    await p.goto(`${base}/studio/media/new`);
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    const title = `E2E Car · Text ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const edit = `${base}/studio/media/projects/${id}/edit?mode=fine`;
    await p.goto(edit);
    await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
    await saved(p);

    // 2. Text 탭 (MLE04): 다섯 프리셋 · 템플릿의 글자 목록
    await p.locator('.lf-mle-inspector').getByRole('tab', { name: 'Text' }).click();
    const panel = p.locator('.lf-mle-inspector').getByTestId('panel-text');
    await panel.waitFor();
    for (const k of ['title', 'subtitle', 'work-info', 'cta', 'caption']) expect(await panel.getByTestId(`text-add-${k}`).count() === 1, `the ${k} preset is missing`);
    const before = await panel.getByTestId('text-item').count();
    expect(before > 0, 'the template text is not listed');
    await axe(p, 'dark editor · Text panel');

    // 3. 재생 헤드(1 s)에서 캡션 더하기 → 문구 쓰기 → 미리보기에 보인다
    await scrub(p, 30);
    await panel.getByTestId('text-add-caption').click();
    await inspector(p).waitFor();
    const words = panel.getByTestId('text-words');
    await p.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'text-words');
    const phrase = `Hello ${RUN}`;
    await words.fill(phrase);
    await p.waitForFunction((x) => [...document.querySelectorAll('.lf-mle-preview__overlay')].some((e) => e.textContent?.includes(x)), phrase);
    expect(await panel.getByTestId('text-item').count() === before + 1, 'the new text is not in the list');
    expect(Number(await panel.getByTestId('text-start').inputValue()) === 1, 'the text does not start at the playhead');
    // 타임라인의 글자 줄에도 있다
    expect(await p.locator('.lf-mle-tl__clip[data-type="text"]', { hasText: phrase }).count() === 1, 'the text is not on the timeline');

    // 3b. 재생 헤드가 그 글자 구간 밖이어도 문구를 고치면 미리보기가 그 글자 프레임으로 가서 보인다 (고치기 전에는 아무 일도 없어 보였다)
    const frameNow = async () => Number(await p.getByTestId('editor-preview').getAttribute('data-frame'));
    await scrub(p, 0);
    await p.waitForFunction(() => document.querySelector('[data-testid="editor-preview"]')?.getAttribute('data-frame') === '0');
    const phrase2 = `${phrase} again`;
    await words.fill(phrase2);
    await p.waitForFunction((x) => [...document.querySelectorAll('.lf-mle-preview__overlay')].some((e) => e.textContent?.includes(x)), phrase2, { timeout: 5000 });
    expect(await frameNow() >= 30, `the playhead stayed at frame ${await frameNow()} while the words were typed outside the text`);
    await words.fill(phrase);
    await p.waitForFunction((x) => [...document.querySelectorAll('.lf-mle-preview__overlay')].some((e) => e.textContent?.includes(x)), phrase, { timeout: 5000 });

    // 3c. 글자를 고른 채(Title 같은 앞쪽 글자) 재생 헤드를 8초로 옮기고 Add text › Caption: 재생 헤드가 고른 글자 시작으로 튀지 않고, 새 캡션이 8초 근처에서 보인다
    await panel.getByTestId('text-item').first().click();
    await scrub(p, 240);
    await p.waitForFunction(() => document.querySelector('[data-testid="editor-preview"]')?.getAttribute('data-frame') === '240');
    const countBefore = await panel.getByTestId('text-item').count();
    await panel.getByTestId('text-add-caption').click();
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="text-item"]').length === n + 1, countBefore);
    expect(Math.abs(await frameNow() - 240) <= 15, `adding a caption at 8 s moved the playhead to frame ${await frameNow()}`);
    const cap = `Caption ${RUN}`;
    await panel.getByTestId('text-words').fill(cap);
    await p.waitForFunction((x) => [...document.querySelectorAll('.lf-mle-preview__overlay')].some((e) => e.textContent?.includes(x)), cap, { timeout: 5000 }); // 8초 근처에서 바로 보인다
    expect(Math.abs(await frameNow() - 240) <= 15, `typing the caption moved the playhead to frame ${await frameNow()}`);
    // 지우고 처음 자리로 (다음 단계는 앞의 글자를 쓴다)
    await panel.getByTestId('text-delete').click();
    await scrub(p, 30);
    await panel.getByTestId('text-item').filter({ hasText: phrase }).first().click();

    // 4. 자리: Top centre → 위로 · 미리보기에서 끌어 옮기기(안전영역 안) · 되돌리기
    const y0 = await num(panel.getByTestId('text-y'));
    await panel.getByTestId('text-position').selectOption('top-center');
    await p.waitForFunction((y) => Number(document.querySelector('[data-testid="text-y"]')?.value) < y, y0);
    const hb = await p.getByRole('button', { name: `Move text: ${phrase}` }).boundingBox();
    expect(!!hb, 'no drag handle for the text on the preview');
    const yTop = await num(panel.getByTestId('text-y'));
    await p.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await p.mouse.down();
    await p.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2 + 40, { steps: 6 });
    await p.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2 + 80, { steps: 6 });
    await p.mouse.up();
    await p.waitForFunction((y) => Number(document.querySelector('[data-testid="text-y"]')?.value) > y, yTop);
    expect(await panel.getByTestId('text-position').inputValue() === '', 'a dragged text should show “Where you put it”');
    // 끝까지 끌면 안전영역 밖으로도 간다 (슬라이스 TM — 안전영역은 안내일 뿐). 화면 밖으로 사라지지만 않는다 (상자 일부는 미리보기 안)
    const hb2 = await p.getByRole('button', { name: `Move text: ${phrase}` }).boundingBox();
    // 고른 글자는 모서리 · 가장자리에 손잡이(크기 · 폭 · 회전)가 있다 — 가운데를 잡아 끈다 (슬라이스 B)
    const mid2 = { x: hb2.x + hb2.width / 2, y: hb2.y + hb2.height / 2 };
    await p.mouse.move(mid2.x, mid2.y); await p.mouse.down(); await p.mouse.move(mid2.x - 600, mid2.y - 900, { steps: 8 }); await p.mouse.up();
    const safe = await p.locator('.lf-mle-preview__safe').boundingBox();
    const frame = await p.getByTestId('editor-preview').boundingBox();
    const hb3 = await p.getByRole('button', { name: `Move text: ${phrase}` }).boundingBox();
    expect(hb3.x < safe.x - 2 && hb3.y < safe.y - 2, `the text stopped at the safe zone (${hb3.x},${hb3.y} vs ${safe.x},${safe.y})`);
    expect(hb3.x + hb3.width > frame.x + 2 && hb3.y + hb3.height > frame.y + 2, `the text left the screen (${hb3.x},${hb3.y} vs ${frame.x},${frame.y})`);
    // 끌기 하나는 되돌리기 한 단계: 두 번 되돌리면 Top centre 자리
    await p.getByRole('button', { name: 'Undo' }).click();
    await p.getByRole('button', { name: 'Undo' }).click();
    await p.waitForFunction(() => document.querySelector('[data-testid="text-position"]')?.value === 'top-center');
    // 화살표 키로 옮기기 (재생 헤드는 그대로)
    const frameBefore = await p.getByTestId('editor-preview').getAttribute('data-frame');
    await p.getByRole('button', { name: `Move text: ${phrase}` }).focus();
    await p.keyboard.press('ArrowDown');
    await p.waitForFunction(() => document.querySelector('[data-testid="text-position"]')?.value === '');
    expect(await p.getByTestId('editor-preview').getAttribute('data-frame') === frameBefore, 'arrow keys on the text moved the playhead');

    // 5. 크기 · 저장 · 다시 열기
    await panel.getByTestId('text-size').fill('64');
    await panel.getByTestId('text-size').press('Enter');
    await saved(p);
    await shot(p, 'text');
    await p.reload(); await h1(p).filter({ hasText: title }).waitFor();
    await p.locator('.lf-mle-inspector').getByRole('tab', { name: 'Text' }).click();
    await panel.getByTestId('text-item').filter({ hasText: phrase }).click();
    await inspector(p).waitFor();
    expect(await panel.getByTestId('text-size').inputValue() === '64', 'the text size was not saved');
    expect(await panel.getByTestId('text-words').inputValue() === phrase, 'the words were not saved');
    expect((await overlayTexts(p)).some((x) => x.includes(phrase)), 'the saved text is not in the preview');

    // 6. 바인딩: 작품 이름 → 프로젝트 제목이 아니라 작품 정보에서 · "이 영상에서만 바꾸기"는 지금 문구를 옮긴다
    await panel.getByTestId('text-binding').selectOption('title');
    await p.waitForFunction((x) => ![...document.querySelectorAll('.lf-mle-preview__overlay')].some((e) => e.textContent?.includes(x)), phrase);
    const shown = (await overlayTexts(p)).join('|');
    expect(shown.includes('E2E Car'), `the work name is not shown (${shown})`);
    await panel.getByRole('button', { name: 'Change it only for this video' }).click();
    expect((await panel.getByTestId('text-words').inputValue()).includes('E2E Car'), 'the work name was not copied into the words');
    // 지우기 · 되돌리기
    await panel.getByTestId('text-delete').click();
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="panel-text"] [data-testid="text-item"]').length === n, before);
    await p.getByRole('button', { name: 'Undo' }).click();
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="panel-text"] [data-testid="text-item"]').length === n + 1, before);
    await saved(p);

    // 7. Audio 탭 (MLE05): 음원 파일이 없다 → 그렇다고 말한다 · 규칙 링크 · 소리 없음
    await p.locator('.lf-mle-inspector').getByRole('tab', { name: 'Audio' }).click();
    const audio = p.locator('.lf-mle-inspector').getByTestId('panel-audio');
    await audio.getByTestId('audio-empty').waitFor();
    expect((await audio.getByTestId('audio-empty').innerText()).includes('No audio yet'), 'the empty music state is missing');
    expect(await audio.getByRole('link', { name: 'Read the rules' }).getAttribute('href') === '/terms', 'the music rule link is wrong');
    expect(await audio.getByTestId('audio-none').getAttribute('aria-pressed') === 'true', '“No sound” is not shown as chosen');
    expect(await audio.getByTestId('audio-add').count() === 0, 'an add button without a music file');
    await axe(p, 'dark editor · Audio panel');
    await shot(p, 'audio');

    // 8. 라이트 테마에서도 같은 어두운 편집기 — axe (Text 패널 · 고른 글자)
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(edit); await h1(l).filter({ hasText: title }).waitFor();
    await l.locator('.lf-mle-inspector').getByRole('tab', { name: 'Text' }).click();
    await l.locator('.lf-mle-inspector').getByTestId('text-item').filter({ hasText: 'E2E Car' }).first().click();
    await inspector(l).waitFor();
    await axe(l, 'light editor · Text inspector');
    await light.close();

    // 9. 휴대폰 390px: 시트의 Text · Audio (넘치지 않음 · 44px)
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(edit, { waitUntil: 'networkidle' }); await h1(m).first().waitFor(); // 편집기 한 화면: 휴대폰 h1도 프로젝트 이름
    await m.getByRole('button', { name: 'More settings' }).click();
    const sheet = m.getByRole('dialog', { name: 'Settings' }); await sheet.waitFor();
    await sheet.getByRole('tab', { name: 'Text' }).click();
    await sheet.getByTestId('panel-text').waitFor();
    await sheet.getByTestId('text-item').first().click();
    await sheet.getByTestId('text-inspector').waitFor();
    await settle(m);
    const over = await m.evaluate(() => Math.max(document.documentElement.scrollWidth - window.innerWidth, ...[...document.querySelectorAll('.lf-mle-sheet__panel')].map((e) => e.scrollWidth - e.clientWidth)));
    expect(over <= 1, `the phone text sheet is ${over}px wider than the phone`);
    const small = await m.evaluate(() => [...document.querySelectorAll('.lf-mle-sheet [data-testid="panel-text"] :is(button, a, select, input, textarea)')]
      .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.height < 44 || (e.tagName !== 'INPUT' && e.tagName !== 'TEXTAREA' && r.width < 44)); })
      .map((e) => e.getAttribute('aria-label') || e.getAttribute('data-testid') || e.id || e.textContent?.trim()).slice(0, 6));
    expect(!small.length, `targets smaller than 44px in the phone Text panel: ${small.join(', ')}`);
    await axe(m, 'phone sheet · Text');
    await sheet.getByRole('tab', { name: 'Audio' }).click();
    await sheet.getByTestId('audio-empty').waitFor();
    await axe(m, 'phone sheet · Audio');
    await shot(m, 'phone');
    await phone.close();

    // 10. 정리
    await p.goto(`${base}/studio/media/projects/${id}`); await h1(p).first().waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);

    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
