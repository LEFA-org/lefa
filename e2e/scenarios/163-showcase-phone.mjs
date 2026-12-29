// Studio IA v2 사진·3D 탭 휴대폰 390px (S4 · FT-IA-AM1 ~ AM3, 스펙 인수 테스트 1): 사진 한 장으로 시작해 Media Lab을 한 번도 열지 않고
// 표지 확인 → 미리보기 → 공개까지. 빈 상태 → 사진 한 장(표지) → 두 번째 사진을 ⋯의 Move up으로 올리고(끌지 않고) Set as cover → 다시 첫 사진을 표지로 →
// 미리보기(Publish 탭의 Preview) → 공개. 순서는 미리보기 → 목록 → 고른 자료의 동작, 가로 넘침 없음, 누르는 칸 44px, axe 라이트 · 다크(애니메이션이 끝난 뒤)
import { fileURLToPath } from 'node:url';
import { AxeBuilder } from '@axe-core/playwright';
import { backToEditor, createWork, editorTab, openPublishCheck, publishProject, ready } from '../lib.mjs';
const photo = (n) => fileURLToPath(new URL(`../../apps/worker/seed/photos/0${n}.jpg`, import.meta.url));

export default {
  name: 'on a 390px phone a work is finished with one photo in Showcase without opening Media Lab, with no sideways scroll, 44px targets and no axe problems',
  tags: ['studio', 'showcase', 'mobile', 'a11y'],
  async run({ p, b, base, expect, artifacts }) {
    const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/163-${n}.png`, fullPage: true }); };
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
    const problems = [];
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) problems.push(`${label}: ${v.id} × ${v.nodes.length} — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const noSideways = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `${label}: the page scrolls sideways`);
    // 사진·3D 패널 안의 누르는 것 (보이는 것만, 글 속 링크는 뺀다)
    const small = async (page, label) => {
      await settle(page);
      const list = await page.evaluate(() => [...document.querySelectorAll('#se-panel-showcase :is(a[href], button, select, [role=button], label.ult-button)')]
        .filter((el) => el.offsetParent && !el.disabled && !el.closest('[hidden]') && !(el.tagName === 'A' && getComputedStyle(el).display === 'inline'))
        .map((el) => { const r = el.getBoundingClientRect(); return { s: `${el.tagName.toLowerCase()}.${[...el.classList].slice(0, 2).join('.')} “${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 24)}”`, w: Math.round(r.width), h: Math.round(r.height) }; })
        .filter((x) => x.w < 44 || x.h < 44));
      expect(!list.length, `${label}: targets under 44px: ${list.slice(0, 6).map((x) => `${x.s} ${x.w}×${x.h}`).join(', ')}`);
    };

    // 새 작품은 데스크톱에서 만들고(S3 createWork), 그다음은 모두 휴대폰
    const { url: editor, id } = await createWork(p, { base, title: `E2E Phone Showcase ${Date.now().toString(36)}` });
    const ctx = await b.newContext({ ...phone, storageState: await p.context().storageState() });
    const m = ready(await ctx.newPage());
    const visited = []; m.on('framenavigated', (f) => { if (f === m.mainFrame()) visited.push(new URL(f.url()).pathname); });
    const panel = m.locator('#se-panel-showcase'); const rows = panel.locator('.lf-sc__row');

    // 빈 상태 (AM1) · 두 구역 (D31: 사진 / 3D 모델 — 폭을 다 쓰는 전환 줄)
    await m.goto(`${editor}?tab=showcase`);
    await panel.getByRole('heading', { name: 'Add what visitors will see' }).waitFor({ timeout: 8000 });
    await noSideways(m, 'empty Showcase'); await small(m, 'empty Showcase');
    await shot(m, 'empty');

    // 사진 한 장 → 그 사진이 표지 (AM2): 미리보기 → 목록 → 동작 순서
    await m.setInputFiles('input[type=file][accept^="image/jpeg"][multiple]', photo(1));
    await rows.first().waitFor({ timeout: 15000 });
    expect(await rows.first().getAttribute('data-cover') === 'true', 'the only photo is not the cover');
    await panel.getByText('Your first photo became the cover. You can change it any time.').waitFor();
    const y = async (sel) => (await panel.locator(sel).first().boundingBox()).y;
    expect(await y('.lf-sc__view') < await y('.lf-sc__actions') && await y('.lf-sc__actions') < await y('.lf-sc__rows'), 'the phone order is not preview → actions → list');
    expect(await m.getByRole('tab', { name: 'Photos', exact: true }).boundingBox().then((r) => r.height >= 44), 'the Photos tab is under 44px on a phone');
    await noSideways(m, 'one photo'); await small(m, 'one photo');
    await shot(m, 'one-photo');

    // 두 번째 사진: ⋯ → Move up (끌지 않고) → Set as cover → 다시 첫 사진을 표지로
    await m.setInputFiles('input[type=file][accept^="image/jpeg"][multiple]', photo(2));
    await rows.nth(1).waitFor({ timeout: 15000 });
    const second = await rows.nth(1).locator('.lf-sc__thumb img').getAttribute('src');
    await rows.nth(1).getByRole('button', { name: 'More for Photo 2' }).tap();
    await settle(m); await small(m, 'row menu');
    // 메뉴는 패널 밖(포털)에 뜬다 — 항목도 44px
    const items = await m.locator('[role=menu] .lf-sc__menuitem').evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return `${el.textContent.trim()} ${Math.round(r.width)}×${Math.round(r.height)}`; }));
    expect(items.length >= 4 && items.every((x) => { const [w, h] = x.split(' ').pop().split('×').map(Number); return w >= 44 && h >= 44; }), `row menu items under 44px: ${items.join(', ')}`);
    await m.getByRole('menuitem', { name: 'Move up' }).tap();
    await m.getByText('Order saved').first().waitFor({ timeout: 8000 });
    await m.waitForFunction((s) => document.querySelector('#se-panel-showcase .lf-sc__row .lf-sc__thumb img')?.getAttribute('src') === s, second, { timeout: 8000 });
    expect(await rows.nth(1).getAttribute('data-cover') === 'true', 'moving a photo changed the cover');
    await rows.nth(0).locator('.lf-sc__pick').tap();
    await panel.locator('.lf-sc__actions').getByRole('button', { name: 'Set as cover' }).tap();
    await m.getByText('Cover updated').first().waitFor({ timeout: 8000 });
    await m.waitForFunction(() => document.querySelector('#se-panel-showcase .lf-sc__row')?.hasAttribute('data-cover'), null, { timeout: 8000 });
    await shot(m, 'cover');

    // axe 라이트 · 다크 (같은 화면, 애니메이션이 끝난 뒤)
    await axe(m, 'phone Showcase (light)');
    for (const theme of ['light', 'dark']) {
      const c = await b.newContext({ ...phone, storageState: await ctx.storageState() });
      await c.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
      const t = ready(await c.newPage());
      await t.goto(`${editor}?tab=showcase`); await t.locator('#se-panel-showcase .lf-sc__row').first().waitFor({ timeout: 8000 });
      await axe(t, `phone Showcase (${theme})`); await noSideways(t, `Showcase (${theme})`);
      await c.close();
    }

    // 미리보기 → 공개 (Publish 탭). 작업실의 미리보기는 게시 확인 화면의 "방문자로 미리보기"
    await editorTab(m, 'Publish');
    const work = process.env.E2E_CREATOR_SPACE !== '0';
    if (work) await openPublishCheck(m);
    const preview = work ? m.getByRole('link', { name: 'Preview as a visitor' }) : m.locator('#se-panel-publish').getByRole('link', { name: 'Preview' });
    const href = `/projects/${id}${work ? '?preview=1' : ''}`;
    expect(await preview.getAttribute('href') === href, 'Publish has no preview of the work');
    await preview.tap(); await m.waitForURL((u) => u.pathname + u.search === href);
    await m.locator('img').first().waitFor({ timeout: 8000 });
    await m.goBack();
    if (work) { await m.waitForURL(new RegExp(`/projects/${id}/publish`)); await noSideways(m, 'publish check'); await backToEditor(m, id); } else await m.waitForURL(/tab=publish/);
    await publishProject(m);
    expect((await fetch(new URL(`/projects/${id}`, base))).status === 200, 'a visitor cannot open the published work');
    expect(!visited.some((x) => x.startsWith('/studio/media')), `Media Lab opened on the way: ${visited.filter((x) => x.startsWith('/studio/media')).join(', ')}`);
    await shot(m, 'published');
    await ctx.close();
    expect(!problems.length, `accessibility problems:\n${problems.join('\n')}`);
  },
};
