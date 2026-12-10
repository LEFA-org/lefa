// Media Lab Quick "Camera path" (편집기 D9 · ED13~ED17 · EDM06/07, MEDIA_LAB_V2): Hero Reveal 프로젝트 → Template 모드 › Details의 Camera path.
// Auto(배지 · 미리보기 "Camera: Auto") → 컷 1의 From = Right · Above → 미리보기 지도 · 시작 표시, 첫 프레임 카메라 위치가 실제로 바뀐다 → To = Whole model(끝 상자) →
// 끝을 디테일 칸으로 두고 그 칸을 끄면 "Needs a look" + "Turn … on" → 켜면 돌아온다 → Reset to auto(카메라가 처음 값 그대로) →
// 다른 컷 구조의 템플릿으로 바꾸면 Auto로 돌아가고 알림이 말한다. axe(다크 · 라이트 쿠키), 폰 390px(Format 시트 → 컷 시트, 44px · 가로 넘침 없음). 끝나면 프로젝트를 지운다.
import { AxeBuilder } from '@axe-core/playwright';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab Camera path: Auto by default, steer From and To per cut, preview map, error when the end spot is off, reset, template switch rule, phone sheet',
  tags: ['media', 'studio', 'a11y', 'mobile', 'camera'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/140-${n}.png` }); };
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
    const camera = async (page) => (await preview(page).getAttribute('data-camera'))?.split(',').map(Number) ?? null;
    const azimuth = (c) => (Math.atan2(c[0] - c[3], c[2] - c[5]) * 180) / Math.PI;
    const badge = (page) => page.getByTestId('camera-path').getByTestId('camera-path-badge');

    // 1. 디렉터 템플릿(Hero Reveal · 디테일 둘)으로 새 프로젝트 → Template 모드 · Details 펼치기
    await p.goto(`${base}/tools/media/templates/hero-reveal`);
    await h1(p).filter({ hasText: 'Hero Reveal' }).waitFor();
    await p.getByRole('link', { name: 'Use this template' }).click();
    await p.waitForURL(/\/studio\/media\/new\?template=hero-reveal/);
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    const title = `E2E Car · Camera ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/check$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `${base}/studio/media/projects/${id}`;
    await p.goto(`${project}/edit`);
    await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
    await preview(p).waitFor();
    await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 });
    const toggle = p.getByTestId('mi-details-toggle');
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
    const cam = p.getByTestId('camera-path');
    await cam.and(p.locator('[data-state="auto"]')).waitFor({ timeout: 20000 });

    // 2. Auto (ED13): 배지 Auto · 컷 칩이 장면 수만큼 · From/To 모두 Auto · 흐린 Reset · 미리보기 "Camera: Auto" · Details 안에서 디테일 칸 아래 · 정면 위
    expect((await badge(p).innerText()).trim() === 'Auto', `the badge: ${await badge(p).innerText()}`);
    const chips = cam.getByRole('group', { name: 'Cut to steer' }).getByRole('button');
    expect(await chips.count() === 6, `cut chips: ${await chips.count()}`);
    expect((await cam.getByTestId('camera-from').innerText()).trim() === 'Auto' && (await cam.getByTestId('camera-to').innerText()).trim() === 'Auto', 'From/To do not start on Auto');
    expect(await cam.getByTestId('camera-reset').isDisabled(), 'Reset to auto is not dimmed while Auto');
    const yOf = async (loc) => (await loc.boundingBox())?.y ?? -1;
    const details = p.getByTestId('mi-details');
    const ys = [await yOf(details.getByTestId('detail-spots').first()), await yOf(cam), await yOf(details.getByRole('group', { name: 'Which side is the front?' }))];
    expect(ys[0] >= 0 && ys[0] < ys[1] && ys[1] < ys[2], `Camera path is not between Detail spots and Front: ${ys}`);
    await chips.first().click();
    await p.waitForFunction(() => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === '0');
    await p.getByTestId('camera-guide').and(p.locator('[data-state="auto"]')).waitFor();
    expect((await p.getByTestId('camera-guide').innerText()).includes('Camera: Auto'), 'the preview has no “Camera: Auto” chip');
    const before = await camera(p);
    expect(before && before.length === 6, `no camera on the preview: ${before}`);
    await axe(p, 'dark camera path · auto');
    await shot(p, 'auto');

    // 3. From = Right · Above (ED15 팝오버): 배지 Set by you · 칩 점 · 미리보기 지도(시작 90°) · 시작 표시 · 카메라가 실제로 오른쪽에서 시작
    await cam.getByTestId('camera-from').click();
    const fromPick = p.getByTestId('camera-from-picker'); await fromPick.waitFor();
    await fromPick.getByRole('group', { name: 'Start from' }).getByRole('button', { name: 'Right' }).click();
    await fromPick.getByRole('group', { name: 'Height' }).getByRole('button', { name: 'Above' }).click();
    await saved(p);
    expect(await fromPick.getByRole('button', { name: 'Right' }).getAttribute('aria-pressed') === 'true', 'Right is not pressed');
    await axe(p, 'dark camera path · from popover');
    await shot(p, 'from-popover');
    await p.keyboard.press('Escape');
    await fromPick.waitFor({ state: 'detached' });
    expect((await badge(p).innerText()).trim() === 'Set by you', `the badge after From: ${await badge(p).innerText()}`);
    expect((await cam.getByTestId('camera-from').innerText()).trim() === 'Right, above', `From reads: ${await cam.getByTestId('camera-from').innerText()}`);
    expect(await chips.first().getAttribute('data-set') !== null, 'cut 1 has no dot');
    expect((await cam.getByTestId('camera-path-note').innerText()).includes('Starts from the right, a little above.'), `note: ${await cam.getByTestId('camera-path-note').innerText()}`);
    const guide = p.getByTestId('camera-guide');
    await guide.and(p.locator('[data-state="set"]')).waitFor();
    expect(Math.abs(Number(await guide.getAttribute('data-start-deg')) - 90) < 0.6, `the map starts at ${await guide.getAttribute('data-start-deg')}°`);
    expect((await p.getByTestId('camera-start-tag').innerText()).includes('Start · right, above'), 'no start tag');
    const after = await camera(p);
    const turned = Math.abs(((azimuth(after) - azimuth(before) + 540) % 360) - 180);
    expect(turned > 20, `the first frame camera did not move to the right (${azimuth(before).toFixed(1)}° → ${azimuth(after).toFixed(1)}°)`);
    const el = (c) => (Math.asin((c[1] - c[4]) / Math.hypot(c[0] - c[3], c[1] - c[4], c[2] - c[5])) * 180) / Math.PI;
    expect(Math.abs(el(after) - 32) < 1, `the first frame is not at the Above height (${el(after).toFixed(1)}°)`);

    // 4. To = Whole model (ED16): 끝 상자 · "End · Whole model"
    await cam.getByTestId('camera-to').click();
    const toPick = p.getByTestId('camera-to-picker'); await toPick.waitFor();
    expect(await toPick.locator('[data-end]').count() >= 3, 'the To list has no detail spots');
    await toPick.locator('[data-end="model"]').click();
    await saved(p);
    await p.keyboard.press('Escape');
    expect((await cam.getByTestId('camera-to').innerText()).trim() === 'Whole model', `To reads: ${await cam.getByTestId('camera-to').innerText()}`);
    await p.getByTestId('camera-end-box').waitFor();
    expect((await p.getByTestId('camera-end-tag').innerText()).includes('End · Whole model'), 'no end tag');
    await shot(p, 'set');

    // 5. 끝을 디테일 칸(두 번째)으로 → 그 칸을 끄면 "Needs a look"(오류 · Auto로 돈다) · "Turn … on" → 켜면 다시 Set by you
    await cam.getByTestId('camera-to').click(); await toPick.waitFor();
    const spotEnd = toPick.locator('[data-end]:not([data-end="model"])').nth(1);
    const spotName = (await spotEnd.locator('.lf-clamp1').first().innerText()).trim();
    await spotEnd.click(); await saved(p);
    await p.keyboard.press('Escape');
    expect((await cam.getByTestId('camera-to').innerText()).trim() === spotName, `To reads ${await cam.getByTestId('camera-to').innerText()}, not ${spotName}`);
    const spots = p.getByTestId('detail-spots');
    await spots.getByRole('switch').nth(1).click({ force: true }); await saved(p); // Ultima의 스위치는 입력이 화면 밖에 있다
    expect((await badge(p).innerText()).trim() === 'Needs a look', `the badge with the end spot off: ${await badge(p).innerText()}`);
    await chips.first().click();
    expect((await cam.getByTestId('camera-path-note').innerText()).includes('is turned off in Detail spots'), `note: ${await cam.getByTestId('camera-path-note').innerText()}`);
    expect((await cam.getByTestId('camera-to').innerText()).trim() === `${spotName}, off`, `To reads: ${await cam.getByTestId('camera-to').innerText()}`);
    await p.getByTestId('camera-guide').and(p.locator('[data-state="error"]')).waitFor();
    await axe(p, 'dark camera path · error');
    await shot(p, 'error');
    await cam.getByTestId('camera-spot-on').click(); await saved(p);
    expect((await badge(p).innerText()).trim() === 'Set by you', `the badge after turning the spot on: ${await badge(p).innerText()}`);

    // 6. Reset to auto: 카메라가 처음 값 그대로
    await chips.first().click();
    await cam.getByTestId('camera-reset').click(); await saved(p);
    expect((await badge(p).innerText()).trim() === 'Auto', `the badge after reset: ${await badge(p).innerText()}`);
    expect(await chips.first().getAttribute('data-set') === null, 'cut 1 still has a dot');
    await p.waitForFunction((x) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-camera') === x, before.map((v) => v.toFixed(1)).join(','), { timeout: 8000 });

    // 7. 라이트 쿠키 (편집기는 어둡게 덮는다 — 그래도 axe)
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 982 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(`${project}/edit`); await h1(l).filter({ hasText: title }).waitFor(); await preview(l).waitFor();
    await l.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 });
    const lt = l.getByTestId('mi-details-toggle'); if ((await lt.getAttribute('aria-expanded')) !== 'true') await lt.click();
    await l.getByTestId('camera-path').and(l.locator('[data-state="auto"]')).waitFor({ timeout: 20000 });
    await axe(l, 'light camera path');
    await light.close();

    // 8. 폰 390px (EDM06 · EDM07): Format 시트 안 Details에 Camera path → From을 누르면 "Camera path · Cut n" 시트, 44px, 가로 넘침 없음
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(`${project}/edit`); await h1(m).filter({ hasText: title }).waitFor(); await preview(m).waitFor();
    const tabs = m.getByRole('navigation', { name: 'Editor sections' }).getByRole('button');
    await tabs.filter({ hasText: 'Format' }).click();
    const fsheet = m.getByRole('dialog', { name: 'Format' }); await fsheet.waitFor();
    await fsheet.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {}))));
    const mcam = fsheet.getByTestId('camera-path');
    await mcam.and(m.locator('[data-state="auto"]')).waitFor({ timeout: 30000 });
    for (const [n, h, w] of await mcam.getByRole('button').evaluateAll((els) => els.map((e) => [e.getAttribute('data-testid') || e.textContent, e.offsetHeight, e.offsetWidth]))) expect(h >= 44 && w >= 44, `a Camera path target (${n}) is ${w}×${h}px on the phone`);
    await mcam.getByTestId('camera-from').click();
    const csheet = m.getByRole('dialog', { name: /Camera path · Cut \d/ }); await csheet.waitFor();
    await csheet.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {}))));
    await csheet.getByRole('group', { name: 'Start from' }).getByRole('button', { name: 'Left' }).click();
    await m.locator('.lf-mq-save[data-state="saved"]').waitFor({ timeout: 15000 });
    expect((await csheet.getByTestId('camera-from').innerText()).trim().startsWith('Left,'), `the phone sheet From: ${await csheet.getByTestId('camera-from').innerText()}`);
    for (const [n, h] of await csheet.getByRole('button').evaluateAll((els) => els.map((e) => [e.getAttribute('data-testid') || e.textContent, e.offsetHeight]))) expect(h >= 44, `a target in the camera sheet (${n}) is ${h}px tall`);
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 1, `the phone editor is ${over}px wider than the phone`);
    await axe(m, 'phone camera path sheet');
    await shot(m, 'phone-sheet');
    await csheet.getByRole('button', { name: 'Done' }).click(); await csheet.waitFor({ state: 'detached' });
    await fsheet.getByRole('button', { name: 'Done' }).click();
    await phone.close();

    // 9. 템플릿 바꾸기: 컷 구조가 다른 Detail Shorts로 → 경로는 Auto로, 알림이 말한다
    await p.reload(); await h1(p).filter({ hasText: title }).waitFor(); await preview(p).waitFor();
    await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 });
    await p.getByTestId('camera-path').and(p.locator('[data-state="set"]')).waitFor({ timeout: 20000 });
    await p.getByTestId('tpl-card-detail-shorts').click();
    const toast = p.locator('.ult-toast').filter({ hasText: 'Template changed to Detail Shorts' });
    await toast.waitFor();
    expect((await toast.innerText()).includes('your camera paths (back to Auto)'), `the switch toast: ${await toast.innerText()}`);
    await saved(p);
    await p.getByTestId('camera-path').and(p.locator('[data-state="auto"]')).waitFor();

    // 10. 정리
    await p.goto(project); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);

    expect(!a11y.length, `accessibility:\n${a11y.join('\n')}`);
  },
};
