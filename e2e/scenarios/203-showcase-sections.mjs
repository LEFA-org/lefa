// 사진·3D 탭의 두 구역 (D31 · 사진 / 3D 모델): 구역은 주소(?section=)에 남고 새로 고쳐도 그대로, 사진 구역에는 모델 줄이 없고 3D 모델 구역으로 이어 주는 카드만 있다.
// 3D 모델 구역: 촬영(주) · 기본 시점 · ⋯(표지로 바로) · 촬영한 사진 선반 · 모델 파일 | 방문자용 3D 표시는 한 카드의 줄 네 개 (누른 줄만 펼치고, 접힌 줄의 값도 저장 막대로 저장된다).
// axe 라이트 · 다크, 휴대폰 390px에서 가로 넘침 없음 · 누르는 칸 44px (두 구역 모두)
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AxeBuilder } from '@axe-core/playwright';
import { createWork, editorTab, ready } from '../lib.mjs';
const photo = (n) => fileURLToPath(new URL(`../../apps/worker/seed/photos/0${n}.jpg`, import.meta.url));
const MODEL = fileURLToPath(new URL('../../apps/worker/seed/samples/gingerbread-house-10267.mpd', import.meta.url));
const fixture = (n) => fileURLToPath(new URL(`../fixtures/${n}`, import.meta.url));
const PHOTO_ON = process.env.E2E_PHOTO_MODE !== '0';

export default {
  name: 'the Showcase tab has two sections, Photos and 3D model: the section stays in the address, the 3D display card opens one row at a time, and both sections pass axe, 390px and 44px checks',
  tags: ['studio', 'showcase', '3d', 'a11y', 'mobile'],
  async run({ p, b, base, expect, artifacts }) {
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/203-${n}.png`, fullPage: true }); };
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
    const problems = [];
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) problems.push(`${label}: ${v.id} × ${v.nodes.length} — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const noSideways = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `${label}: the page scrolls sideways`);
    const small = async (page, label) => {
      await settle(page);
      const list = await page.evaluate(() => [...document.querySelectorAll('#se-panel-showcase :is(a[href], button, select, [role=button], [role=radio], summary, label.ult-button)')]
        .filter((el) => el.offsetParent && !el.disabled && !el.closest('[hidden]') && !(el.tagName === 'A' && getComputedStyle(el).display === 'inline') && !el.closest('.lf-mp'))
        .map((el) => { const r = el.getBoundingClientRect(); return { s: `${el.tagName.toLowerCase()}.${[...el.classList].slice(0, 2).join('.')} “${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 24)}”`, w: Math.round(r.width), h: Math.round(r.height) }; })
        .filter((x) => x.w < 44 || x.h < 44));
      expect(!list.length, `${label}: targets under 44px: ${list.slice(0, 6).map((x) => `${x.s} ${x.w}×${x.h}`).join(', ')}`);
    };
    const sectionParam = (page) => new URL(page.url()).searchParams.get('section');

    // 1. 사진 한 장 → 사진 구역이 기본 (주소에 section 없음). 모델이 없으면 3D 모델 구역은 올리는 카드 하나
    const { id: workId, url: editor } = await createWork(p, { base, title: `E2E Sections ${Date.now().toString(36)}` });
    const panel = p.locator('#se-panel-showcase');
    // 위쪽 탭이 구역을 고른다 — 사진도 모델도 없는 새 작품에서도 두 탭이 다 보인다 (안쪽 전환 막대는 없다)
    for (const name of ['Photos', '3D model']) expect(await p.getByRole('tablist', { name: 'Work sections' }).getByRole('tab', { name, exact: true }).isVisible(), `the ${name} tab is missing on an empty work`);
    await p.setInputFiles('input[type=file][accept^="image/jpeg"][multiple]', photo(1));
    await panel.locator('.lf-sc__row').first().waitFor({ timeout: 15000 });
    const tabOf = (name) => p.getByRole('tab', { name, exact: true });
    expect(await tabOf('Photos').getAttribute('aria-selected') === 'true' && !sectionParam(p), 'the Photos tab is not the default for a work with photos');
    expect(await panel.getByTestId('sc-cover-pill').count() === 0, 'the cover pill is gone (the cover is marked on its photo row)');
    // 0b. 3D 렌더 사진(세로로 긴 것 · 정사각)도 큰 미리보기에서 원본 비율 그대로 — 4:3 상자에 잘리지 않고 안에 들어온다 (격자 칸이 그림에 밀려 늘어나면 잘렸다)
    await p.setInputFiles('input[type=file][accept^="image/jpeg"][multiple]', [fixture('render-tall.png'), fixture('render-square.png')]);
    await panel.locator('.lf-sc__row').nth(2).waitFor({ timeout: 15000 });
    execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', `update media set kind = 'render' where mime = 'image/png' and id in (select media_id from project_media where project_id = '${workId}')`]);
    await p.reload(); await panel.locator('.lf-sc__row').nth(2).waitFor({ timeout: 15000 });
    for (const [n, w, h] of [[2, 300, 900], [3, 600, 600]]) {
      await panel.locator('.lf-sc__pick').nth(n - 1).click();
      const img = panel.locator('.lf-sc__view img');
      await img.evaluate((i) => (i.complete ? true : new Promise((r) => i.addEventListener('load', r, { once: true }))));
      const box = await panel.locator('.lf-sc__view').boundingBox(); const r = await img.boundingBox();
      expect(await panel.locator('.lf-sc__view').getAttribute('data-kind') === 'render', `row ${n} is not a render`);
      expect(r.height <= box.height + 1 && r.width <= box.width + 1, `${w}×${h} render: the preview image ${Math.round(r.width)}×${Math.round(r.height)} is bigger than its box ${Math.round(box.width)}×${Math.round(box.height)} (cropped)`);
      const shown = await img.evaluate((i) => { const s = Math.min(i.clientWidth / i.naturalWidth, i.clientHeight / i.naturalHeight); return { w: i.naturalWidth * s, h: i.naturalHeight * s }; });
      expect(Math.abs(shown.w / shown.h - w / h) < 0.02, `${w}×${h} render: shown at ${shown.w.toFixed(0)}×${shown.h.toFixed(0)}, the ratio changed`);
    }
    await p.setViewportSize({ width: 390, height: 844 });
    for (const n of [2, 3]) {
      await panel.locator('.lf-sc__pick').nth(n - 1).click();
      const box = await panel.locator('.lf-sc__view').boundingBox(); const r = await panel.locator('.lf-sc__view img').boundingBox();
      expect(r.height <= box.height + 1 && r.width <= box.width + 1, `phone: render ${n} preview ${Math.round(r.width)}×${Math.round(r.height)} is bigger than its box ${Math.round(box.width)}×${Math.round(box.height)}`);
    }
    await p.setViewportSize({ width: 1440, height: 900 });

    await tabOf('3D model').click();
    await p.waitForURL((u) => u.searchParams.get('section') === 'model');
    await panel.getByText('No 3D model yet').waitFor({ timeout: 5000 });
    expect(await panel.getByTestId('photo-open').count() === 0 && !(await panel.getByTestId('dr-view').isVisible()), 'the 3D model section shows model tools without a model');
    await p.reload(); await panel.getByText('No 3D model yet').waitFor({ timeout: 10000 });
    expect(sectionParam(p) === 'model', 'the section was lost on reload');
    await tabOf('Photos').click(); // 위쪽 탭으로 사진 구역
    await p.waitForURL((u) => u.searchParams.get('section') !== 'model');

    // 2. 모델 올리기 (변환 중에는 3D 모델 구역이 열려 진행을 보여 준다) → 준비
    await tabOf('3D model').click();
    await p.setInputFiles('input[name=model]', MODEL);
    await panel.getByRole('button', { name: 'Upload', exact: true }).click();
    await panel.getByTestId('dr-view').waitFor({ timeout: 90000 });
    await p.locator('.lf-mp__bar').waitFor({ timeout: 60000 });

    // 3. 사진 구역에는 모델 줄이 없고, 3D 모델로 이어 주는 카드가 있다
    await tabOf('Photos').click();
    expect(await panel.locator('.lf-sc__row[data-kind=model]').count() === 0, 'the photo list still has a model row');
    await panel.getByTestId('sc-to-model').waitFor(); await shot(p, 'photos');
    await panel.getByTestId('sc-to-model').click();
    await p.waitForURL((u) => u.searchParams.get('section') === 'model');

    // 4. 3D 모델 구역: 촬영(주) · 기본 시점 · ⋯, 선반, 모델 파일
    const camera = panel.getByRole('group', { name: 'Camera actions' });
    await camera.getByRole('button', { name: 'Use this angle as default view' }).waitFor();
    if (PHOTO_ON) {
      expect((await camera.getByTestId('photo-open').innerText()).length > 0, 'the shoot button is missing in the 3D model section');
      await panel.getByTestId('model-more').click();
      expect(await p.getByRole('menuitem', { name: 'Use this view as cover' }).count() === 1, 'the cover shortcut is not in the ⋯ menu');
      await p.keyboard.press('Escape');
    } else {
      expect(await panel.getByRole('button', { name: 'Use this view as cover' }).count() === 1, 'the old cover button is gone while PHOTO_MODE is off');
    }
    await panel.getByText('Manage versions').waitFor();

    // 5. 방문자용 3D 표시: 한 카드, 줄 네 개, 누른 줄만 펼친다. 접힌 줄의 값도 저장된다
    const rows = ['view', 'rotate', 'edges', 'background'];
    for (const r of rows) expect(await panel.getByTestId(`dr-${r}`).getAttribute('aria-expanded') === 'false', `the ${r} row starts open`);
    await panel.getByTestId('dr-rotate').click();
    await panel.getByTestId('dr-edges').click();
    const open = [];
    for (const r of rows) if (await panel.getByTestId(`dr-${r}`).getAttribute('aria-expanded') === 'true') open.push(r);
    expect(open.join() === 'edges', `rows open after pressing two: ${open.join()}`);
    await panel.getByTestId('dr-background').click();
    await panel.getByRole('radiogroup', { name: 'Background' }).getByRole('radio', { name: 'Studio dark' }).click();
    await p.getByRole('region', { name: 'Unsaved changes' }).getByText(/Background/).waitFor({ timeout: 5000 });
    expect((await panel.getByTestId('dr-background').innerText()).includes('Studio dark'), 'the row does not show the new value');
    await p.getByRole('button', { name: 'Save changes' }).click();
    await p.getByText('Changes saved').first().waitFor({ timeout: 10000 });
    await p.reload(); await panel.getByTestId('dr-background').waitFor({ timeout: 15000 });
    expect((await panel.getByTestId('dr-background').innerText()).includes('Studio dark'), 'the saved background is not shown after reload');
    await shot(p, 'model');

    // 6. axe 라이트 · 다크 (두 구역) — 애니메이션이 끝난 뒤
    for (const theme of ['light', 'dark']) {
      const c = await b.newContext({ viewport: { width: 1360, height: 900 }, storageState: await p.context().storageState() });
      await c.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
      const t = ready(await c.newPage());
      for (const section of ['photos', 'model']) {
        await t.goto(`${editor}?tab=showcase&section=${section}`); await t.locator('#se-panel-showcase .lf-sc').waitFor({ timeout: 15000 });
        if (section === 'model') await t.getByTestId('dr-view').waitFor({ timeout: 30000 });
        await axe(t, `${section} (${theme})`);
      }
      await c.close();
    }

    // 7. 휴대폰 390px: 가로 넘침 없음 · 누르는 칸 44px, 전환 줄은 폭을 다 쓴다
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, storageState: await p.context().storageState() });
    const m = ready(await ctx.newPage());
    for (const section of ['photos', 'model']) {
      await m.goto(`${editor}?tab=showcase&section=${section}`); await m.locator('#se-panel-showcase .lf-sc').waitFor({ timeout: 15000 });
      if (section === 'model') await m.getByTestId('dr-view').waitFor({ timeout: 30000 });
      await noSideways(m, `phone ${section}`); await small(m, `phone ${section}`);
      const topTab = m.getByRole('tab', { name: section === 'photos' ? 'Photos' : '3D model', exact: true });
      expect(await topTab.getAttribute('aria-selected') === 'true' && (await topTab.boundingBox()).height >= 44, `phone ${section}: the top tab is not selected or under 44px`);
      await shot(m, `phone-${section}`);
    }
    await m.getByTestId('dr-edges').tap(); await noSideways(m, 'phone display row open'); await small(m, 'phone display row open');
    await ctx.close();
    expect(!problems.length, `accessibility problems:\n${problems.join('\n')}`);
  },
};
