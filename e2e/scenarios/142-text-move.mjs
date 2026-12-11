// Media Lab 글자 옮기기 · 지우기 (슬라이스 TM — 가이드는 가이드로만, MEDIA_LAB_V2): Cinematic Reveal 프로젝트 → Template 미리보기에서 제목을 눌러 고르고(선택 상자 · 도구 줄)
// 안전영역 아래(아래 35% 안)로 끌어 옮긴다 → 경고 띠는 뜨지만("Only a guide") 글자는 그 자리 → 비율 1:1 → 9:16 · 스타일 · 다시 열기 · 템플릿 바꾸기 뒤에도 그 자리 →
// 화살표 키 1% → Delete로 지우기 · Undo → "원래 자리로"(안전영역 안). axe(다크 · 라이트 쿠키), 폰 390px(탭으로 고르기 · 도구 줄 44px · 가로 넘침 없음 · 지우기 · Undo). 끝나면 프로젝트를 지운다.
import { AxeBuilder } from '@axe-core/playwright';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab text move: click text in the Template preview, drag it past the safe zone (a guide only), it stays through shape, style, reload and template switch, delete with Undo, back to its place, phone',
  tags: ['media', 'studio', 'a11y', 'mobile', 'text'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/142-${n}.png` }); };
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
    const title = (page) => page.locator('[data-testid="quick-text"][data-clip^="text-title"]').first();
    const loaded = (page) => page.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 });
    /** 재생 헤드를 그 프레임으로 (범위 입력 — React onChange) */
    const seek = (page, f) => page.locator('.lf-mq-transport__scrub').evaluate((el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true }));
    }, f);
    /** 제목이 보이는 첫 프레임으로 (지금 보이면 그대로) */
    const toTitle = async (page) => {
      if (await title(page).count()) return;
      const last = Number(await page.locator('.lf-mq-transport__scrub').getAttribute('max'));
      for (let f = 0; f <= last; f += 10) { await seek(page, f); if (await title(page).count()) return; }
      throw new Error('no frame shows the title');
    };
    /** 제목 글자 상자의 가운데 (미리보기 기준 0..1) — 누르는 곳은 44px 이상이라 가운데로 본다 */
    const centre = async (page) => {
      const pb = await preview(page).boundingBox(); const hb = await title(page).boundingBox();
      return { x: (hb.x + hb.width / 2 - pb.x) / pb.width, y: (hb.y + hb.height / 2 - pb.y) / pb.height };
    };
    const safeBottom = async (page) => { const [, y, , h] = (await preview(page).getAttribute('data-safe-box')).split(',').map(Number); return y + h; };
    const near = (a, b, tol = 0.012) => Math.abs(a - b) <= tol;

    // 1. Cinematic Reveal · 9:16 새 프로젝트 → Template 모드
    await p.goto(`${base}/tools/media/templates/cinematic-reveal`);
    await p.getByRole('link', { name: 'Use this template' }).click();
    await p.waitForURL(/\/studio\/media\/new\?template=cinematic-reveal/);
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    const name = `E2E Car · Text move ${RUN}`;
    await p.getByLabel('Project name').fill(name);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/(edit|check)$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `${base}/studio/media/projects/${id}`;
    await p.goto(`${project}/edit`);
    await h1(p).filter({ hasText: name }).waitFor({ timeout: 15000 });
    await preview(p).waitFor(); await loaded(p);
    await toTitle(p);

    // 2. 누르면 고른다: 선택 상자(aria-pressed) · 도구 줄(원래 자리로는 아직 흐림 · 지우기)
    await title(p).click();
    expect(await title(p).getAttribute('aria-pressed') === 'true', 'clicking the title does not select it');
    const tools = p.getByTestId('quick-text-tools');
    await tools.waitFor();
    expect(await p.getByTestId('quick-text-reset').isDisabled(), 'Back to its place is not dimmed before a move');
    const start = await centre(p); const sb = await safeBottom(p);
    expect(start.y < sb, `the template title starts outside the safe zone (${start.y} ≥ ${sb})`);
    await shot(p, 'selected');

    // 3. 끌어서 안전영역 아래로 (아래 35% 안): 경고 띠는 뜨지만 글자는 그 자리 그대로 (밀어 넣지 않는다)
    const pb = await preview(p).boundingBox(); const hb = await title(p).boundingBox();
    const want = sb + (1 - sb) * 0.4;
    await p.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await p.mouse.down();
    await p.mouse.move(hb.x + hb.width / 2, pb.y + want * pb.height, { steps: 8 }); await p.mouse.up();
    await saved(p);
    const low = await centre(p);
    expect(low.y > sb && near(low.y, want, 0.03), `the dragged title is at ${low.y.toFixed(3)} (wanted ≈ ${want.toFixed(3)}, safe zone ends at ${sb.toFixed(3)})`);
    const warn = p.getByTestId('safe-zone-warning');
    await warn.waitFor();
    expect((await p.getByTestId('safe-zone-guide').innerText()).includes('Only a guide'), 'the warning does not say the safe zone is only a guide');
    expect(!(await p.getByTestId('quick-text-reset').isDisabled()), 'Back to its place stays dimmed after a move');
    await p.waitForTimeout(600); // 자리를 다시 정하는 것이 없다 (한참 뒤에도 그대로)
    expect(near((await centre(p)).y, low.y, 0.002), 'the title moved back after the drag');
    await shot(p, 'dragged');
    await axe(p, 'dark selected text');

    // 4. 비율 1:1 → 9:16 · 스타일 · 다시 열기 뒤에도 그 자리
    const ratio = p.getByRole('radiogroup', { name: 'Aspect ratio' });
    // 16:9 · 1:1: 9:16 아래 띠에 둔 제목은 그 비율에서도 안전영역 아래쪽 (모델 위 가운데로 올라오지 않는다) · 화면 안
    for (const a of ['16:9', '1:1']) {
      await ratio.getByRole('radio', { name: a }).click(); await saved(p); await toTitle(p);
      const [, zy, , zh] = (await preview(p).getAttribute('data-safe-box')).split(',').map(Number); const c = (await centre(p)).y;
      expect(c > zy + zh / 2 && c < 1, `in ${a} the moved title is at ${c.toFixed(3)} (safe zone ${zy.toFixed(3)}–${(zy + zh).toFixed(3)})`);
      await shot(p, `aspect-${a.replace(':', 'x')}`);
    }
    await ratio.getByRole('radio', { name: '9:16' }).click(); await saved(p);
    await toTitle(p);
    expect(near((await centre(p)).y, low.y), `after 16:9 · 1:1 → 9:16 the title is at ${(await centre(p)).y.toFixed(3)}, not ${low.y.toFixed(3)}`);
    const look = p.locator('.lf-mi [data-testid="mi-look"]');
    if ((await look.locator('[data-testid$="-toggle"]').getAttribute('aria-expanded')) !== 'true') await look.locator('[data-testid$="-toggle"]').click();
    await look.locator('.ult-chip[data-style="premium-product"]').first().click();
    await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="style-picker"]')].some((e) => e.getAttribute('data-style') === 'premium-product'));
    await saved(p); await toTitle(p);
    expect(near((await centre(p)).y, low.y), `after a style the title is at ${(await centre(p)).y.toFixed(3)}`);
    await p.reload(); await h1(p).filter({ hasText: name }).waitFor(); await preview(p).waitFor(); await loaded(p); await toTitle(p);
    expect(near((await centre(p)).y, low.y), `after reopening the title is at ${(await centre(p)).y.toFixed(3)}`);

    // 5. 템플릿 바꾸기: 새 템플릿의 제목이 옮긴 자리를 이어받는다
    await p.getByTestId('tpl-card-hero-reveal').click();
    await p.locator('.ult-toast').filter({ hasText: 'Template changed to Hero Reveal' }).waitFor();
    await saved(p); await loaded(p); await toTitle(p);
    expect((await centre(p)).y > sb, `after a template switch the title went back inside the safe zone (${(await centre(p)).y.toFixed(3)})`);

    // 6. 화살표 키 1% (재생 헤드는 그대로)
    const frame = await preview(p).getAttribute('data-frame');
    const y0 = (await centre(p)).y;
    await title(p).focus(); await p.keyboard.press('ArrowUp'); await saved(p);
    expect(near((await centre(p)).y, y0 - 0.01, 0.004), `ArrowUp moved the title to ${(await centre(p)).y.toFixed(3)} from ${y0.toFixed(3)}`);
    expect(await preview(p).getAttribute('data-frame') === frame, 'the arrow key moved the playhead');

    // 7. Delete로 지우기 → 토스트 "Text removed" · Undo로 돌아온다 (작품 이름 글자는 Words 스위치를 끈 것과 같다)
    await title(p).click(); await p.keyboard.press('Delete');
    const toast = p.locator('.ult-toast').filter({ hasText: 'Text removed' });
    await toast.waitFor(); await saved(p);
    expect(await title(p).count() === 0, 'the title is still in the preview after Delete');
    await toast.getByRole('button', { name: 'Undo' }).click(); await saved(p); await toTitle(p);
    expect(await title(p).count() === 1, 'Undo did not bring the title back');

    // 8. 원래 자리로: 안전영역 안 템플릿 자리, 경고 띠가 사라진다
    await title(p).click(); await p.getByTestId('quick-text-reset').click(); await saved(p);
    expect((await centre(p)).y < sb, `Back to its place left the title at ${(await centre(p)).y.toFixed(3)}`);
    await p.getByTestId('quick-text-reset').and(p.locator('[disabled]')).waitFor();
    await p.keyboard.press('Escape');
    expect(await title(p).getAttribute('aria-pressed') === 'false', 'Escape does not clear the selection');

    // 9. 라이트 쿠키 axe (고른 글자 · 도구 줄)
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 982 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(`${project}/edit`); await h1(l).filter({ hasText: name }).waitFor(); await preview(l).waitFor(); await loaded(l); await toTitle(l);
    await title(l).click(); await l.getByTestId('quick-text-tools').waitFor();
    await axe(l, 'light selected text');
    await light.close();

    // 10. 폰 390px: 탭으로 고르기 · 누르는 곳 44px · 가로 넘침 없음 · 도구 줄로 지우기 → Undo
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(`${project}/edit`); await h1(m).filter({ hasText: name }).waitFor(); await preview(m).waitFor(); await loaded(m); await toTitle(m);
    await title(m).tap();
    expect(await title(m).getAttribute('aria-pressed') === 'true', 'tapping the title does not select it on the phone');
    await m.getByTestId('quick-text-tools').waitFor();
    for (const [n, h, w] of await m.locator('[data-testid="quick-text-tools"] button, [data-testid="quick-text"]').evaluateAll((els) => els.map((e) => [e.getAttribute('data-testid'), e.offsetHeight, e.offsetWidth]))) expect(h >= 44 && w >= 44, `a text target (${n}) is ${w}×${h}px on the phone`);
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 1, `the phone editor is ${over}px wider than the phone`);
    await axe(m, 'phone selected text');
    await shot(m, 'phone');
    await m.getByTestId('quick-text-remove').tap();
    const mt = m.locator('.ult-toast').filter({ hasText: 'Text removed' }); await mt.waitFor();
    await m.locator('.lf-mq-save[data-state="saved"]').waitFor({ timeout: 15000 });
    await mt.getByRole('button', { name: 'Undo' }).tap();
    await m.locator('.lf-mq-save[data-state="saved"]').waitFor({ timeout: 15000 });
    await phone.close();

    // 11. 정리
    await p.goto(project); await h1(p).filter({ hasText: name }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);

    expect(!a11y.length, `accessibility:\n${a11y.join('\n')}`);
  },
};
