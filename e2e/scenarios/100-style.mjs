// Media Lab v2 · 스타일 (영상 연출 3.3, MEDIA_LAB_V2): 내 작품(E2E Car)으로 프로젝트 → Quick Create의 Style 줄 →
// "Suggested"는 Premium Product (이름에 car) → Cinematic Diorama, 그다음 Playful Build(배경 Sunny — 모서리 픽셀 · 견본 줄 axe) → 미리보기 첫 프레임의 배경 · 픽셀이 매번 바뀐다 →
// Undo는 Cinematic Diorama로 → 새로 고쳐도 그대로 → 템플릿을 바꿔도 스타일은 남는다 → 직접 바꾼 배경은 먼저 묻는다(Keep mine) →
// 편집기 Scene 패널은 이름만 보이고 Quick Create로 가는 링크. 다른 계정은 404. axe(다크 · 라이트, 심각 · 치명 0) · 휴대폰 390px(넘치지 않음 · 시트의 44px).
// 끝으로 샘플 Gingerbread House(16:9)를 None + 여섯 스타일로 찍어 스타일끼리 그림 거리가 STYLE_CONFIG.minPairDistance 이상인지 잰다.
// E2E_STYLE_SHEET=<폴더>면 PNG · 한 장 모음(styles.png) · 거리표(styles.json)를 남긴다 (사람이 보는 측정)
import { mkdirSync, writeFileSync } from 'node:fs';
import { AxeBuilder } from '@axe-core/playwright';
import { STYLE_CONFIG } from '../../apps/api/src/lib/media-direction-config.ts';
import { toSource, sourceContinue } from '../lib.mjs';

const RUN = Date.now().toString(36);
const SUNNY_TOP = [0xff, 0xd4, 0x5c], SUNNY_BOTTOM = [0xff, 0xf1, 0xcc]; // BACKGROUNDS.sunny
const STYLES = [['premium-product', 'Premium Product'], ['architectural-gallery', 'Architectural Gallery'], ['engineering-showcase', 'Engineering Showcase'],
  ['playful-build', 'Playful Build'], ['cinematic-diorama', 'Cinematic Diorama'], ['instruction-preview', 'Instruction Preview']];
// 한국어 화면의 스타일 이름 (STYLES 순서)
const KO_NAMES = ['프리미엄 제품', '건축 갤러리', '엔지니어링 쇼케이스', '경쾌한 작품', '시네마틱 디오라마', '설명서 미리보기'];
export default {
  name: 'Media Lab v2: pick a style in Quick Create; the preview light and background change, undo, reload and a template switch keep it, the editor shows it; others get 404',
  tags: ['media', 'studio', 'a11y', 'mobile', 'tplmerge'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/100-${n}.png` }); };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    /** 한 곳만 (배경 견본 줄): 심각 · 치명이 아니어도 모두 */
    const axeIn = async (page, selector, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).include(selector).withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(r.passes.length > 0, `${label}: axe found nothing to check in ${selector}`);
      for (const v of r.violations) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const preview = (page) => page.getByTestId('quick-preview');
    const saved = (page) => page.locator('.lf-mq-save[data-state="saved"]').waitFor({ timeout: 15000 });
    const styleNow = (page) => page.getByTestId('style-picker').first().getAttribute('data-style');
    const styleIs = (page, slug) => page.waitForFunction((x) => [...document.querySelectorAll('[data-testid="style-picker"]')].some((e) => e.getAttribute('data-style') === x), slug, { timeout: 10000 });
    /** 미리보기 그림의 해시 — 같은 값이 세 번 연속(약 0.6초) 나오면 다 그린 것으로 본다. not이 있으면 그것과 다를 때까지 */
    const still = async (page, not = null) => page.waitForFunction((avoid) => {
      const c = document.querySelector('.lf-mq-preview__canvas'); if (!c || !c.width) return null;
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 2166136261, lit = 0;
      for (let i = 0; i < d.length; i += 16) { h = Math.imul(h ^ d[i] ^ (d[i + 1] << 8) ^ (d[i + 2] << 16), 16777619) >>> 0; lit += d[i] + d[i + 1] + d[i + 2]; }
      const w = (window.__st ??= { last: null, n: 0 });
      if (w.last === h) w.n++; else { w.last = h; w.n = 0; }
      return w.n >= 3 && lit > 0 && h !== avoid ? h : null;
    }, not, { polling: 200, timeout: 30000 }).then((x) => x.jsonValue());
    const atStart = (page) => page.waitForFunction(() => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === '0');
    const bg = (page) => preview(page).getAttribute('data-background');
    const modelLoaded = (page) => page.waitForFunction(() => !document.querySelector('.lf-mq-preview__cover'), null, { timeout: 60000 });
    /** D5: 스타일 · 배경은 오른쪽 "Make it yours › Look" 안에 있다 */
    const unfoldLook = async (page) => {
      const g = page.locator('.lf-mi [data-testid="mi-look"]');
      if ((await g.locator('[data-testid$="-toggle"]').getAttribute('aria-expanded')) !== 'true') await g.locator('[data-testid$="-toggle"]').click();
      return g;
    };
    const group = async (page) => { const g = await unfoldLook(page); await g.getByRole('group', { name: 'Style', exact: true }).first().waitFor(); return g; };
    // 1. 프로젝트: E2E Car · Showcase · 16:9 · 10 s → Quick Create. 템플릿을 고르지 않은 3D 모델 프로젝트의 기본은 Cinematic Assembly라서, 아래의 처음 모습(스타일 None · 제안 · 배경 studio_dark)이 그대로 맞게 ?template=으로 쇼케이스를 고른다
    await p.goto(`${base}/studio/media/new?template=cinematic-reveal`);
    await toSource(h1(p));
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await sourceContinue(p);
    await p.getByRole('radio', { name: /^16:9/ }).check({ force: true });
    await p.getByRole('radio', { name: '10 s', exact: true }).check({ force: true });
    const title = `E2E Car · Style ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const quickUrl = `${base}/studio/media/projects/${id}/quick`;
    await p.goto(quickUrl);
    await h1(p).filter({ hasText: title }).waitFor();
    await preview(p).and(p.locator('[data-template="cinematic-reveal"]')).waitFor();
    await modelLoaded(p); await p.keyboard.press('Home'); await atStart(p); // 편집기는 작품 이름이 보이는 프레임에서 열린다 (D5) — 처음으로

    // 2. 처음: None, 제안은 Premium Product (작품 분류 Vehicles)
    await group(p);
    expect(await styleNow(p) === 'none', `the style starts as ${await styleNow(p)}`);
    expect(await (await group(p)).getByRole('button', { name: 'None', exact: true }).getAttribute('aria-pressed') === 'true', 'None is not pressed');
    expect((await (await group(p)).getByRole('button', { name: /Premium Product/ }).innerText()).includes('Suggested'), 'Premium Product is not marked Suggested');
    expect(await p.getByText('What this changes').count() === 0, 'None shows a list of changes');
    const bg0 = await bg(p); const h0 = await still(p);

    // 3. Cinematic Diorama → Playful Build: 미리보기가 처음으로 가고, 배경과 그림이 매번 바뀐다
await (await group(p)).getByRole('button', { name: /^Cinematic Diorama/ }).click();
    await styleIs(p, 'cinematic-diorama'); await atStart(p);
    await p.getByText('What this changes').waitFor();
    expect(await p.getByText('Hard cuts, with a short dissolve into the last scene').isVisible(), 'the Cinematic Diorama changes do not mention the dissolve');
    await p.getByText('Style: Cinematic Diorama').first().waitFor();
    const hCine = await still(p, h0);
    await shot(p, 'cinematic');
await (await group(p)).getByRole('button', { name: /^Playful Build/ }).click();
    await styleIs(p, 'playful-build'); await atStart(p);
    await p.waitForFunction(() => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-background') === 'sunny');
    const hPlay = await still(p, hCine);
    expect(new Set([h0, hCine, hPlay]).size === 3, `the start frame did not change (${h0}, ${hCine}, ${hPlay})`);
    expect(bg0 === 'studio_dark', `the template background was ${bg0}`);
    // Playful Build의 배경은 Sunny: 미리보기 모서리(안전영역 밖 — 글자 · 모델 없음)가 위는 따뜻한 노랑, 아래는 크림 (labels BACKGROUNDS.sunny)
    const corners = await p.evaluate(() => {
      const c = document.querySelector('.lf-mq-preview__canvas'); const x = c.getContext('2d'); const at = (px, py) => [...x.getImageData(px, py, 1, 1).data.slice(0, 3)];
      return { top: at(c.width - 3, 2), bottom: at(c.width - 3, c.height - 3) };
    });
    const near = (rgb, want) => rgb.every((v, i) => Math.abs(v - want[i]) <= 14);
    expect(near(corners.top, SUNNY_TOP) && near(corners.bottom, SUNNY_BOTTOM), `the Playful Build preview corners are ${JSON.stringify(corners)}, not the Sunny yellow → cream`);
    const swatches = p.locator('.lf-mi').getByRole('radiogroup', { name: 'Background' });
    expect(await swatches.getByRole('radio', { name: 'Sunny' }).getAttribute('aria-checked') === 'true', 'the Sunny swatch is not checked after Playful Build');
    await axeIn(p, '.lf-mi .lf-mi-swatches', 'dark make-it-yours · background swatches');
    await axe(p, 'dark quick · style picked');
    await shot(p, 'playful');

    // 4. Undo → Cinematic Diorama (그림도 Playful이 아니다)
    await p.getByRole('button', { name: 'Undo' }).first().click();
    await styleIs(p, 'cinematic-diorama');
    const hUndo = await still(p, hPlay);
    expect(hUndo !== hPlay, 'undo did not change the preview back');
    expect(await bg(p) === 'studio_dark', `after undo the background is ${await bg(p)}`);
    await saved(p);

    // 5. 새로 고쳐도 Cinematic Diorama
    await p.reload(); await h1(p).filter({ hasText: title }).waitFor(); await group(p);
    expect(await styleNow(p) === 'cinematic-diorama', `after reload the style is ${await styleNow(p)}`);

    // 6. 템플릿을 바꿔도 스타일은 남는다 (결정 1 — 바로 적용)
    // 바뀌는 템플릿은 자기 배경이 스타일의 배경(studio_dark)과 다른 것이어야 "스타일의 배경이 남는다"를 본다 — Assembly Preview(studio_light). 예전 Instructions Promo(warm_paper)는 지웠고, Cinematic Assembly는 같은 studio_dark라 이 확인이 되지 않는다
    await p.getByTestId('tpl-card-assembly-preview').click();
    await p.locator('.ult-toast').filter({ hasText: 'Template changed to Assembly Preview' }).waitFor();
    await preview(p).and(p.locator('[data-template="assembly-preview"]')).waitFor();
    await styleIs(p, 'cinematic-diorama');
    expect(await bg(p) === 'studio_dark', `after the template switch the background is ${await bg(p)} (the template's own is studio_light)`);
    await saved(p);

    // 7. 직접 바꾼 배경: 다른 스타일은 먼저 묻는다 → Keep mine이면 배경은 그대로 (Make it yours › Look)
    await p.locator('.lf-mi .lf-mi-swatches').getByRole('radio', { name: 'Brick red' }).click();
    await p.waitForFunction(() => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-background') === 'brick_red');
await (await group(p)).getByRole('button', { name: /^Architectural Gallery/ }).click();
    const ask = p.getByRole('dialog', { name: 'Use Architectural Gallery for everything?' }); await ask.waitFor();
    await ask.getByText('You set the background yourself.').waitFor();
    await axe(p, 'dark quick · ask before replacing my background');
    await ask.getByRole('button', { name: 'Keep mine' }).click();
    await styleIs(p, 'architectural-gallery');
    expect(await bg(p) === 'brick_red', `Keep mine changed the background to ${await bg(p)}`);
    await saved(p);

    // 8. 편집기 Scene 패널: 이름만 (읽기), Quick Create로 가는 링크
    await p.goto(`${base}/studio/media/projects/${id}/edit?mode=fine`);
    await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
    const panel = p.locator('.lf-mle-inspector').getByTestId('panel-scene');
    await panel.getByTestId('scene-style').waitFor();
    expect(await panel.getByTestId('scene-style').innerText() === 'Architectural Gallery', `the editor shows ${await panel.getByTestId('scene-style').innerText()}`);
    const link = panel.getByRole('link', { name: 'Change in Template mode' });
    expect((await link.getAttribute('href')) === `/studio/media/projects/${id}/edit`, 'the editor link does not go to Quick Create'); // Quick Create = 편집기 Template 모드 (D5)
    // Scene 패널의 배경 견본에도 Sunny: 이름이 있고 고를 수 있다 (그다음 Brick red로 되돌린다)
    const sceneBg = panel.getByRole('radiogroup', { name: 'Background' });
    await sceneBg.getByRole('radio', { name: 'Sunny' }).click();
    await p.waitForFunction(() => document.querySelector('.lf-mle-inspector [data-testid="panel-scene"] [role="radio"][aria-label="Sunny"]')?.getAttribute('aria-checked') === 'true');
    await axeIn(p, '.lf-mle-inspector .lf-mle-scn-swatches', 'dark editor · scene background swatches');
    await sceneBg.getByRole('radio', { name: 'Brick red' }).click();
    await p.waitForFunction(() => document.querySelector('.lf-mle-inspector [data-testid="panel-scene"] [role="radio"][aria-label="Brick red"]')?.getAttribute('aria-checked') === 'true');
    await p.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    await axe(p, 'dark editor · scene panel style');
    await shot(p, 'editor');
    await link.click(); await p.waitForURL(/\/edit$/); await group(p);

    // 9. 다른 계정은 열 수 없다 (404)
    const other = await b.newContext({ viewport: { width: 1440, height: 900 } }); const q = ready(await other.newPage());
    await q.goto(`${base}/login`); await q.fill('input[name=email]', 'samples@lefa.local'); await q.fill('input[name=password]', 'lefa-demo-1');
    await Promise.all([q.waitForURL((u) => !u.pathname.startsWith('/login')), q.click('button[type=submit]')]);
    await q.goto(quickUrl); await q.getByText('Page not found').first().waitFor({ timeout: 10000 });
    expect(!(await q.locator('body').innerText()).includes(title), 'another account sees the project');
    await other.close();

    // 10. 라이트 · 휴대폰 390px
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(quickUrl); await h1(l).filter({ hasText: title }).waitFor(); await group(l); await l.getByText('What this changes').waitFor();
    await axe(l, 'light quick · style');
    await axeIn(l, '.lf-mi .lf-mi-swatches', 'light make-it-yours · background swatches');
    await light.close();
    // 한국어: 칩 · 고른 이름 · 바뀌는 점 · 편집기 Scene 패널이 모두 한국어 이름 (영어 키는 그대로)
    const koCtx = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await koCtx.addCookies([{ name: 'lefa_lang', value: 'ko', url: base }]);
    const k = ready(await koCtx.newPage());
    await k.goto(quickUrl); await h1(k).filter({ hasText: title }).waitFor();
    const koLook = await unfoldLook(k);
    const koGroup = koLook.getByRole('group', { name: '스타일', exact: true }); await koGroup.waitFor();
    for (const [i, [slug]] of STYLES.entries()) {
      const chip = (await koGroup.locator(`[data-style="${slug}"]`).innerText()).replace('제안', '').trim();
      expect(chip === KO_NAMES[i], `the Korean ${slug} chip reads “${chip}”`);
    }
    expect(await koGroup.getByRole('button', { name: '건축 갤러리' }).getAttribute('aria-pressed') === 'true', 'the Korean chip for the chosen style is not pressed');
    await k.getByText('바뀌는 점').waitFor();
    expect(await k.getByText('Architectural Gallery').count() === 0, 'the Korean Quick Create still shows the English style name');
    await k.goto(`${base}/studio/media/projects/${id}/edit?mode=fine`); await h1(k).filter({ hasText: title }).waitFor({ timeout: 15000 });
    const koStyle = k.locator('.lf-mle-inspector').getByTestId('panel-scene').getByTestId('scene-style');
    await koStyle.waitFor();
    expect(await koStyle.innerText() === '건축 갤러리', `the Korean editor shows ${await koStyle.innerText()}`);
    await koCtx.close();
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(quickUrl); await h1(m).filter({ hasText: title }).waitFor(); await preview(m).waitFor();
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 1, `Quick Create is ${over}px wider than the phone`);
    // 스타일 · 배경은 아래 탭 Look의 바닥 시트 (D5 EDM03 — "Style" 줄 · 시트 이름은 Look)
    await m.locator('.lf-ed5-tabbar').getByRole('button', { name: 'Look' }).click();
    const sheet = m.getByRole('dialog', { name: 'Look' }); await sheet.waitFor();
    await sheet.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {}))));
    for (const h of await sheet.getByRole('button').evaluateAll((els) => els.map((e) => e.offsetHeight))) expect(h >= 44, `a target in the look sheet is ${h}px tall`);
    const sheetOver = await sheet.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(sheetOver <= 1, `the look sheet scrolls sideways by ${sheetOver}px`);
    await axe(m, 'phone make-it-yours · look sheet');
    await shot(m, 'phone-sheet');
    await sheet.getByRole('button', { name: /^Instruction Preview/ }).click();
    // 배경을 직접 바꿨다 — 시트 위에서도 먼저 묻는다
    const ask2 = m.getByRole('dialog', { name: 'Use Instruction Preview for everything?' }); await ask2.waitFor();
    await ask2.getByRole('button', { name: 'Use the style’s' }).click();
    await m.waitForFunction(() => [...document.querySelectorAll('[data-testid="style-picker"]')].some((e) => e.getAttribute('data-style') === 'instruction-preview'));
    await sheet.getByRole('button', { name: 'Done' }).click();
    await sheet.waitFor({ state: 'detached' });
    await m.locator('.lf-mq-save[data-state="saved"]').waitFor({ timeout: 15000 });
    expect(await m.getByTestId('quick-preview').getAttribute('data-background') === 'warm_paper', 'Use the style’s did not replace my background');
    const over2 = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over2 <= 1, `Quick Create is ${over2}px wider than the phone after the sheet`);
    // 휴대폰의 배경 견본: Look 시트의 스와치 — Sunny가 이름을 갖고 44px, 시트가 옆으로 넘치지 않는다
    const sizeOf = (loc) => loc.evaluate((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
    await m.locator('.lf-ed5-tabbar').getByRole('button', { name: 'Look' }).click();
    const look = m.getByRole('dialog', { name: 'Look' }); await look.waitFor();
    await look.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {}))));
    const sunnyPhone = look.getByRole('radiogroup', { name: 'Background' }).getByRole('radio', { name: 'Sunny' });
    const [qw, qh] = await sizeOf(sunnyPhone);
    expect(qw >= 44 && qh >= 44, `the phone Sunny swatch is ${qw}×${qh}px`);
    expect(await look.evaluate((el) => el.scrollWidth - el.clientWidth) <= 1, 'the phone Look sheet scrolls sideways');
    await axeIn(m, '.lf-mi-sheet .lf-mi-swatches', 'phone make-it-yours · background swatches');
    await look.getByRole('button', { name: 'Done' }).click(); await look.waitFor({ state: 'detached' });
    // 휴대폰 편집기의 Scene 카드: 배경은 목록 — Sunny를 고를 수 있고 목록은 44px (고른 뒤 Warm paper로 되돌린다)
    await m.goto(`${base}/studio/media/projects/${id}/edit?mode=fine`, { waitUntil: 'networkidle' });
    await m.getByTestId('phone-scene').first().click();
    const bgSelect = m.getByTestId('panel-scene').getByLabel('Background', { exact: true });
    await bgSelect.selectOption({ label: 'Sunny' });
    await m.waitForFunction(() => document.querySelector('[data-testid="phone-scene"][aria-pressed="true"] .lf-mle-strip__swatch')?.getAttribute('style')?.includes('255, 212, 92') || document.querySelector('[data-testid="phone-scene"][aria-pressed="true"] .lf-mle-strip__swatch')?.getAttribute('style')?.includes('#ffd45c'));
    const [, eh] = await sizeOf(bgSelect);
    expect(eh >= 44, `the phone editor background list is ${eh}px tall`);
    await axeIn(m, '[data-testid="panel-scene"]', 'phone editor · scene background');
    await bgSelect.selectOption('warm_paper');
    await phone.close();

    // 11. 정리
    await p.goto(`${base}/studio/media/projects/${id}`); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);

    // 12. (측정) 샘플 Gingerbread House(16:9)를 None + 여섯 스타일로 두 프레임씩 찍고, 스타일끼리 그림이 충분히 다른지 잰다:
    // 64×36으로 칸 평균을 낸 두 그림의 픽셀마다 RGB 거리 / (255·√3)의 평균, 첫 프레임 · 마지막 프레임의 평균. 여섯 스타일의 모든 쌍이 STYLE_CONFIG.minPairDistance 이상.
    // E2E_STYLE_SHEET=<폴더>면 PNG · 한 장 모음(styles.png) · 거리표(styles.json)를 남긴다 (사람이 보는 측정)
    const sheetDir = process.env.E2E_STYLE_SHEET;
    {
      if (sheetDir) mkdirSync(sheetDir, { recursive: true });
      await p.goto(`${base}/studio/media/new?source=sample&template=cinematic-reveal`);
      await toSource(h1(p));
      await p.getByRole('radio', { name: /Gingerbread House/ }).first().check({ force: true });
      await sourceContinue(p);
      await p.getByRole('radio', { name: /^16:9/ }).check({ force: true });
      await p.getByRole('radio', { name: '10 s', exact: true }).check({ force: true });
      const gTitle = `Gingerbread styles ${RUN}`;
      await p.getByLabel('Project name').fill(gTitle);
      await p.getByRole('button', { name: 'Create project' }).click();
      // 샘플도 파일 확인(/check?auto=1)을 지난다 — 경고가 없으면 저절로 편집기로, 있으면 Continue
      await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/(edit|check\?auto=1)$/);
      if (!p.url().endsWith('/edit')) { await Promise.race([p.waitForURL(/\/edit$/, { timeout: 30000 }), p.getByRole('link', { name: 'Continue' }).waitFor({ timeout: 30000 })]).catch(() => {}); if (!p.url().endsWith('/edit')) await p.getByRole('link', { name: 'Continue' }).click({ timeout: 8000 }).catch(() => undefined); await p.waitForURL(/\/edit$/); }
      const gid = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
      await p.goto(`${base}/studio/media/projects/${gid}/quick`);
      await h1(p).filter({ hasText: gTitle }).waitFor(); await modelLoaded(p);
      await group(p); // 스타일 칩을 그려 둔다 (D5: 오른쪽 Look 묶음 안)
      const sug = await p.locator('.lf-style__chips .ult-chip', { hasText: 'Suggested' }).getAttribute('data-style').catch(() => null);
      // 16:9에서는 안전영역 선이 없다 (Safe zone 단추는 9:16에서만 켜진다)
      const scrub = p.getByRole('slider', { name: 'Position in the video' });
      const last = Number(await scrub.getAttribute('max'));
      const frames = [Math.round(last * 0.1), Math.round(last * 0.85)];
      const cells = [];
      for (const [slug, name] of [['none', 'None (template)'], ...STYLES]) {
        await (await group(p)).locator(`button[data-style="${slug}"]`).click();
        await styleIs(p, slug);
        for (const [k, f] of frames.entries()) {
          await scrub.fill(String(f));
          await p.waitForFunction((x) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === String(x), f);
          await still(p);
          const png = await preview(p).screenshot(sheetDir ? { path: `${sheetDir}/style-${slug}-${k ? 'end' : 'start'}.png` } : {});
          cells.push({ slug, name: `${name}${sug === slug ? ' (suggested)' : ''}`, k, src: `data:image/png;base64,${png.toString('base64')}` });
        }
      }
      const sheetPage = await p.context().newPage(); await sheetPage.setViewportSize({ width: 1304, height: 800 });
      // 거리표: 그림마다 64×36 칸 평균 → 쌍마다 두 프레임 거리의 평균
      const slugs = ['none', ...STYLES.map(([s]) => s)];
      const matrix = await sheetPage.evaluate(async ({ cells, slugs }) => {
        const W = 64, H = 36;
        const small = async (src) => {
          const img = new Image(); img.src = src; await img.decode();
          const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
          const x = c.getContext('2d'); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data;
          const out = new Float64Array(W * H * 3);
          for (let gy = 0; gy < H; gy++) for (let gx = 0; gx < W; gx++) {
            const x0 = Math.floor((gx * c.width) / W), x1 = Math.floor(((gx + 1) * c.width) / W), y0 = Math.floor((gy * c.height) / H), y1 = Math.floor(((gy + 1) * c.height) / H);
            let r = 0, g = 0, b = 0, n = 0;
            for (let y = y0; y < y1; y++) for (let xx = x0; xx < x1; xx++) { const i = (y * c.width + xx) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
            const o = (gy * W + gx) * 3; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n;
          }
          return out;
        };
        const dist = (a, b) => { let s = 0; for (let i = 0; i < a.length; i += 3) s += Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]); return s / (a.length / 3) / (255 * Math.sqrt(3)); };
        const img = {};
        for (const c of cells) (img[c.slug] ??= [])[c.k] = await small(c.src);
        return slugs.map((a) => slugs.map((b) => Math.round(((dist(img[a][0], img[b][0]) + dist(img[a][1], img[b][1])) / 2) * 1000) / 1000));
      }, { cells: cells.map(({ slug, k, src }) => ({ slug, k, src })), slugs });
      console.log(`  style distance (${STYLE_CONFIG.minPairDistance} or more between styles)\n${['', ...slugs].map((x) => x.slice(0, 6).padStart(7)).join('')}\n${matrix.map((row, i) => [slugs[i].slice(0, 6), ...row.map((v) => v.toFixed(3))].map((x) => x.padStart(7)).join('')).join('\n')}`);
      const alike = [];
      for (let i = 1; i < slugs.length; i++) for (let j = i + 1; j < slugs.length; j++) if (matrix[i][j] < STYLE_CONFIG.minPairDistance) alike.push(`${slugs[i]} · ${slugs[j]} ${matrix[i][j]}`);
      if (sheetDir) {
        const html = `<html><body style="margin:0;background:#222;color:#eee;font:14px system-ui"><div style="display:grid;grid-template-columns:repeat(2,640px);gap:8px;padding:8px">${cells.map((c) => `<figure style="margin:0"><img src="${c.src}" style="width:640px;display:block"><figcaption>${c.name} · ${c.k ? 'last scene' : 'first scene'}</figcaption></figure>`).join('')}</div></body></html>`;
        await sheetPage.setContent(html); await sheetPage.screenshot({ path: `${sheetDir}/styles.png`, fullPage: true });
        writeFileSync(`${sheetDir}/styles.json`, JSON.stringify({ suggested: sug, frames, slugs, distance: matrix, minPairDistance: STYLE_CONFIG.minPairDistance }, null, 2));
      }
      await sheetPage.close();
      await p.goto(`${base}/studio/media/projects/${gid}`); await h1(p).filter({ hasText: gTitle }).waitFor();
      await p.getByRole('button', { name: 'Delete' }).click();
      await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
      await p.waitForURL(/\/studio\/media$/);
      expect(!alike.length, `styles look alike (distance under ${STYLE_CONFIG.minPairDistance}): ${alike.join(', ')}`);
    }

    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
