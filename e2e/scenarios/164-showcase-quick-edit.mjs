// Studio IA v2 빠른 편집 Touch up (S5 · FT-IA-B1 · BM1, 스펙 인수 테스트 2): 데스크톱 옆 패널 · 휴대폰 아래 시트.
// 순서를 바꾼 뒤 다듬기를 열고 바꾸다 취소(버튼 · Esc) → 사진 · 순서 · 표지 그대로, 초점은 연 단추로 → 키보드(+ · 방향키 · R · C를 누르고 있으면 원본) · 비교 →
// 1:1로 적용 → 같은 자리에 다듬은 사진, 표지 그대로 → 다시 열면 Restore original → 적용하면 원본이 돌아온다 → ⋯에서 표지 다듬기(표지도 따라간다) →
// 휴대폰 390px: 아래 시트, 가로 넘침 없음, 누르는 칸 44px, 단추만으로 적용, axe 라이트 · 다크(애니메이션이 끝난 뒤)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AxeBuilder } from '@axe-core/playwright';
import { createWork, editorTab, ready } from '../lib.mjs';
// SOI 바로 뒤에 EXIF(Orientation = 6: 오른쪽으로 90도 돌려 보기) 조각을 끼운다 (156-media-physical-input과 같은 조각)
const EXIF6 = Buffer.from([0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0]);
const rotated6 = (path) => { const b = readFileSync(path); return { name: 'rotated-6.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([b.subarray(0, 2), EXIF6, b.subarray(2)]) }; };
const photo = (n) => fileURLToPath(new URL(`../../apps/worker/seed/photos/0${n}.jpg`, import.meta.url));

export default {
  name: 'Touch up crops, turns and compares a photo in place: cancel keeps the photo and order, apply keeps the position and cover, restore brings the original back, and the phone sheet passes axe',
  tags: ['studio', 'showcase', 'quick-edit', 'mobile', 'a11y'],
  async run({ p, b, base, expect, artifacts }) {
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/164-${n}.png`, fullPage: true }); };
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
    const problems = [];
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).include('.lf-qe').withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) problems.push(`${label}: ${v.id} × ${v.nodes.length} — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const noSideways = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `${label}: the page scrolls sideways`);
    const small = async (page, label) => {
      await settle(page);
      const list = await page.evaluate(() => [...document.querySelectorAll('.lf-qe :is(button, [role=button], [role=radio])')]
        .filter((el) => el.offsetParent && !el.closest('[hidden]'))
        .map((el) => { const r = el.getBoundingClientRect(); return { s: `${el.tagName.toLowerCase()} “${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 24)}”`, w: Math.round(r.width), h: Math.round(r.height) }; })
        .filter((x) => x.w < 44 || x.h < 44));
      expect(!list.length, `${label}: targets under 44px: ${list.slice(0, 6).map((x) => `${x.s} ${x.w}×${x.h}`).join(', ')}`);
    };

    const { url: editor } = await createWork(p, { base, title: `E2E Touch up ${Date.now().toString(36)}` });
    const panel = p.locator('#se-panel-showcase'); const rows = panel.locator('.lf-sc__row');
    const qe = p.locator('.lf-qe'); const stage = qe.locator('.lf-qe__stage');
    const srcs = async () => panel.locator('.lf-sc__row .lf-sc__thumb img').evaluateAll((els) => els.map((e) => e.getAttribute('src')));
    const coverAt = async () => { const n = await rows.count(); for (let i = 0; i < n; i++) if (await rows.nth(i).getAttribute('data-cover')) return i; return -1; };
    const opened = async () => { await qe.waitFor({ timeout: 8000 }); await p.waitForFunction(() => !document.querySelector('.lf-qe__loading'), null, { timeout: 15000 }); };
    const focused = () => p.evaluate(() => { const a = document.activeElement; return a?.closest('.lf-qe') ? 'qe' : a?.hasAttribute('data-touchup') ? 'touchup' : a?.classList.contains('lf-sc__pick') ? `pick:${[...a.closest('ol').children].indexOf(a.closest('li'))}` : a?.getAttribute('aria-haspopup') ? 'more' : a?.tagName; });

    // 넷째 사진은 EXIF 방향 6(가로 파일을 세로로 보이게 한 사진) — 아래에서 취소 길을 이 사진으로도 본다
    const asFile = (path) => ({ name: path.split('/').pop(), mimeType: 'image/jpeg', buffer: readFileSync(path) });
    await p.setInputFiles('input[type=file][accept^="image/jpeg"][multiple]', [asFile(photo(1)), asFile(photo(2)), asFile(photo(3)), rotated6(photo(4))]);
    await rows.nth(3).waitFor({ timeout: 15000 });

    // 인수 테스트 2: 순서를 바꾸고(3 → 2) 다듬기를 열어 이것저것 바꾼 뒤 취소하면 아무것도 바뀌지 않는다
    await rows.nth(2).locator('.lf-sc__pick').click();
    await rows.nth(2).getByRole('button', { name: 'Move up' }).click();
    await p.getByText('Order saved').first().waitFor({ timeout: 8000 });
    await p.waitForFunction(() => !document.querySelector('#se-panel-showcase .lf-sc__rows[aria-busy]'), null, { timeout: 8000 });
    const before = await srcs();
    expect(await coverAt() === 0, 'the cover moved before touching up');
    const touchUp = panel.locator('.lf-sc__actions').getByRole('button', { name: 'Touch up' });
    await touchUp.click(); await opened();
    expect(await panel.locator('.lf-sc').isHidden(), 'the Showcase list stays visible behind the Touch up panel');
    expect(await focused() === 'qe' && await stage.evaluate((el) => el === document.activeElement), 'the crop frame does not get the focus on open');
    expect(await qe.locator('.lf-qe__head h2').innerText() === 'Photo 2', 'Touch up opened another photo');
    expect(await qe.getByRole('button', { name: 'Restore original' }).count() === 0, 'Restore original shows for a photo that was never touched up');
    // 키보드: + 확대 · 방향키 · R 돌리기 (모양 안내가 따라온다)
    await p.keyboard.press('+'); await p.keyboard.press('+');
    expect(await qe.locator('.lf-qe__pct').innerText() === '120 %', `+ does not zoom: ${await qe.locator('.lf-qe__pct').innerText()}`);
    await p.keyboard.press('ArrowRight');
    await qe.locator('[role=status]').filter({ hasText: /position \d+% across, \d+% down/ }).waitFor({ state: 'attached', timeout: 3000 }); // 방향키로 옮기면 새 위치를 읽어 준다
    await p.keyboard.press('r');
    await qe.getByRole('radiogroup', { name: 'Shape' }).getByRole('radio', { name: '16:9' }).click();
    await qe.getByText('Touching up · 16:9').waitFor({ timeout: 3000 });
    await shot(p, 'changed');
    await qe.locator('.lf-qe__foot').getByRole('button', { name: 'Cancel' }).click();
    await qe.waitFor({ state: 'detached', timeout: 5000 });
    expect(await focused() === 'touchup', `after Cancel the focus is on ${await focused()}, not Touch up`);
    // Esc도 취소
    await touchUp.click(); await opened(); await p.keyboard.press('-'); await p.keyboard.press('Escape');
    await qe.waitFor({ state: 'detached', timeout: 5000 });
    await p.waitForTimeout(500);
    expect(JSON.stringify(await srcs()) === JSON.stringify(before), 'cancelling changed the photos or their order');
    await p.reload(); await editorTab(p, 'Showcase');
    expect(JSON.stringify(await srcs()) === JSON.stringify(before) && await coverAt() === 0, 'after cancelling and reloading the photos, order or cover changed');

    // EXIF 방향 6 사진(넷째): 브라우저가 바로잡아 보여 주고(세로), 다듬다가 취소하면 파일도 사진 목록도 그대로 — 취소는 방향을 건드리지 않는다
    const bytesOf = (src) => p.evaluate(async (u) => { const buf = await (await fetch(u, { credentials: 'same-origin' })).arrayBuffer(); const d = await crypto.subtle.digest('SHA-256', buf); return `${buf.byteLength}:${[...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('')}`; }, src);
    const turnedRow = rows.nth(3);
    const shown = await turnedRow.locator('.lf-sc__thumb img').evaluate((img) => ({ w: img.naturalWidth, h: img.naturalHeight, src: img.getAttribute('src') }));
    expect(shown.h > shown.w, `the orientation-6 photo is not shown upright (${shown.w}×${shown.h}) — the fixture or the upload lost the EXIF turn`);
    const turnedBefore = await bytesOf(shown.src);
    await turnedRow.locator('.lf-sc__pick').click();
    // 크기 옵션을 무시하는 브라우저(iOS Safari)처럼: 미리보기를 줄이라는 옵션을 떼고 읽게 해서 캔버스로 줄이는 길을 태운다 (이 길이 깨지면 미리보기가 안 열린다)
    await p.evaluate(() => { const real = window.createImageBitmap.bind(window); window.__qeStripped = 0; window.createImageBitmap = (src, opts) => { if (opts && 'resizeWidth' in opts) { window.__qeStripped++; return real(src); } return real(src, opts); }; });
    await touchUp.click(); await opened();
    expect(await p.evaluate(() => window.__qeStripped) >= 1, 'the preview did not go through the canvas path');
    await qe.getByRole('radiogroup', { name: 'Shape' }).getByRole('radio', { name: '1:1' }).click();
    await p.keyboard.press('r'); await p.keyboard.press('+'); await p.keyboard.press('ArrowLeft');
    await qe.locator('.lf-qe__foot').getByRole('button', { name: 'Cancel' }).click();
    await qe.waitFor({ state: 'detached', timeout: 5000 });
    await p.waitForTimeout(500);
    await p.reload(); await editorTab(p, 'Showcase'); // 새로고침이 가짜 createImageBitmap도 걷어 낸다
    const afterTurned = await rows.nth(3).locator('.lf-sc__thumb img').evaluate((img) => ({ w: img.naturalWidth, h: img.naturalHeight, src: img.getAttribute('src') }));
    expect(afterTurned.src === shown.src && afterTurned.h > afterTurned.w, `cancelling on the rotated photo changed it (${shown.src} ${shown.w}×${shown.h} → ${afterTurned.src} ${afterTurned.w}×${afterTurned.h})`);
    expect(await bytesOf(afterTurned.src) === turnedBefore, 'cancelling on the rotated photo changed the stored file');

    // 비교 · C를 누르고 있으면 원본 → 1:1로 적용: 같은 자리에 다듬은 사진, 표지 그대로
    await rows.nth(1).locator('.lf-sc__pick').click();
    // ⋯에서 다른 줄(3번)을 열었다가 취소하면 고른 줄은 그대로 2번 (스펙 §4.4 "기존 선택으로 복귀"), 초점은 그 줄의 ⋯로
    await rows.nth(2).getByRole('button', { name: 'More for Photo 3' }).click();
    await p.getByRole('menuitem', { name: 'Touch up' }).click(); await opened();
    expect(await qe.locator('.lf-qe__head h2').innerText() === 'Photo 3', 'Touch up from the menu opened another photo');
    await qe.locator('.lf-qe__foot').getByRole('button', { name: 'Cancel' }).click();
    await qe.waitFor({ state: 'detached', timeout: 5000 });
    expect(await rows.nth(1).getAttribute('data-selected') === 'true', 'cancelling Touch up from the menu changed the selected row');
    expect(await focused() === 'more', `after cancelling from the menu the focus is on ${await focused()}`);
    await touchUp.click(); await opened();
    // 키보드 · 단추로 바꾸면 화면 읽기에 한 줄로 알린다
    await qe.getByRole('radiogroup', { name: 'Shape' }).getByRole('radio', { name: '1:1' }).click();
    await stage.focus(); await p.keyboard.press('+');
    await qe.locator('[role=status]').filter({ hasText: '1:1 · zoom 110% · turned 0°' }).waitFor({ timeout: 3000 });
    await p.keyboard.press('-');
    await qe.getByRole('button', { name: 'Zoom in' }).click();
    const compare = qe.getByRole('radiogroup', { name: 'Compare' });
    await compare.getByRole('radio', { name: 'Original' }).click();
    expect(await stage.getAttribute('data-view') === 'original', 'Compare › Original does not show the original');
    await compare.getByRole('radio', { name: 'Edited' }).click();
    await stage.focus(); await p.keyboard.down('c');
    expect(await stage.getAttribute('data-view') === 'original', 'holding C does not show the original');
    await p.keyboard.up('c');
    expect(await stage.getAttribute('data-view') === 'edited', 'letting go of C does not go back to the edit');
    await shot(p, 'desktop-panel');
    await qe.getByRole('button', { name: 'Apply' }).click();
    await p.getByText('Photo touched up').first().waitFor({ timeout: 15000 });
    await qe.waitFor({ state: 'detached', timeout: 5000 });
    await p.waitForFunction((old) => document.querySelectorAll('#se-panel-showcase .lf-sc__row .lf-sc__thumb img')[1]?.getAttribute('src') !== old, before[1], { timeout: 8000 });
    const applied = await srcs();
    expect(applied[0] === before[0] && applied[2] === before[2] && applied[3] === before[3] && applied.length === 4, 'applying moved or dropped other photos');
    expect(await coverAt() === 0, 'touching up photo 2 changed the cover');
    expect(await rows.nth(1).getAttribute('data-selected') === 'true', 'the touched-up photo is not selected after Apply');
    const dims = await panel.locator('.lf-sc__head .lf-caption').innerText();
    const [w, h] = dims.split(' · ').pop().split(' × ').map(Number);
    expect(w && w === h, `the touched-up photo is not square: ${dims}`);
    expect(await focused() === 'touchup', `after Apply the focus is on ${await focused()}, not Touch up`);

    // 다시 열면 원본으로 되돌리기 → 적용하면 원본 사진이 같은 자리에
    await touchUp.click(); await opened();
    await qe.getByRole('button', { name: 'Restore original' }).click();
    await qe.getByText('Apply puts the original photo back in this place.').waitFor({ timeout: 3000 });
    await qe.getByRole('button', { name: 'Apply' }).click();
    await p.getByText('Original photo is back').first().waitFor({ timeout: 15000 });
    await p.waitForFunction((want) => document.querySelectorAll('#se-panel-showcase .lf-sc__row .lf-sc__thumb img')[1]?.getAttribute('src') === want, before[1], { timeout: 8000 });

    // ⋯ 메뉴에서 표지 다듬기 → 표지도 다듬은 사진으로, 초점은 그 줄로
    await rows.nth(0).getByRole('button', { name: 'More for Photo 1' }).click();
    await p.getByRole('menuitem', { name: 'Touch up' }).click(); await opened();
    await qe.getByRole('button', { name: 'Zoom in' }).click(); await qe.getByRole('button', { name: 'Move left' }).click();
    await qe.getByRole('button', { name: 'Apply' }).click();
    await p.getByText('Photo touched up').first().waitFor({ timeout: 15000 });
    await p.waitForFunction((old) => document.querySelector('#se-panel-showcase .lf-sc__row .lf-sc__thumb img')?.getAttribute('src') !== old, before[0], { timeout: 8000 });
    expect(await coverAt() === 0, 'the touched-up cover is no longer the cover');
    await p.waitForFunction(() => document.activeElement?.classList.contains('lf-sc__pick'), null, { timeout: 5000 }).catch(() => {});
    expect(await focused() === 'pick:0', `after touching up from the menu the focus is on ${await focused()}`);

    // 휴대폰 390px: 아래 시트, 단추만으로 적용, 44px, 가로 넘침 없음, axe 라이트 · 다크
    const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
    for (const theme of ['light', 'dark']) {
      const c = await b.newContext({ ...phone, storageState: await p.context().storageState() });
      await c.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
      const m = ready(await c.newPage());
      await m.goto(`${editor}?tab=showcase`);
      const mrows = m.locator('#se-panel-showcase .lf-sc__row'); await mrows.nth(2).waitFor({ timeout: 8000 });
      await mrows.nth(2).locator('.lf-sc__pick').tap();
      await m.locator('#se-panel-showcase .lf-sc__actions').getByRole('button', { name: 'Touch up' }).tap();
      const sheet = m.locator('.lf-qe');
      await sheet.waitFor({ timeout: 8000 }); await m.waitForFunction(() => !document.querySelector('.lf-qe__loading'), null, { timeout: 15000 });
      expect(await sheet.evaluate((el) => getComputedStyle(el).position) === 'fixed' && await sheet.getAttribute('aria-modal') === 'true', `${theme}: Touch up is not a sheet on a phone`);
      expect(await sheet.getByText('Or press and hold the photo to see the original.').count() === 1, `${theme}: the phone hint is missing`);
      await noSideways(m, `phone sheet (${theme})`); await small(m, `phone sheet (${theme})`);
      await axe(m, `phone sheet (${theme})`);
      await shot(m, `phone-${theme}`);
      if (theme === 'dark') {
        const keep = await mrows.nth(2).locator('.lf-sc__thumb img').getAttribute('src');
        await sheet.getByRole('radiogroup', { name: 'Shape' }).getByRole('radio', { name: '4:5' }).tap();
        await sheet.getByRole('button', { name: 'Move right' }).tap();
        await sheet.getByRole('button', { name: 'Apply' }).tap();
        await m.getByText('Photo touched up').first().waitFor({ timeout: 15000 });
        await sheet.waitFor({ state: 'detached', timeout: 5000 });
        await m.waitForFunction((old) => document.querySelectorAll('#se-panel-showcase .lf-sc__row .lf-sc__thumb img')[2]?.getAttribute('src') !== old, keep, { timeout: 8000 });
        await noSideways(m, 'phone after Apply');
      }
      await c.close();
    }
    // 데스크톱 패널도 axe (라이트 · 다크)
    for (const theme of ['light', 'dark']) {
      const c = await b.newContext({ storageState: await p.context().storageState(), viewport: { width: 1440, height: 900 } });
      await c.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
      const d = ready(await c.newPage());
      await d.goto(`${editor}?tab=showcase`); await d.locator('#se-panel-showcase .lf-sc__row').first().waitFor({ timeout: 8000 });
      await d.locator('#se-panel-showcase .lf-sc__actions').getByRole('button', { name: 'Touch up' }).click();
      await d.locator('.lf-qe').waitFor({ timeout: 8000 }); await d.waitForFunction(() => !document.querySelector('.lf-qe__loading'), null, { timeout: 15000 });
      await axe(d, `desktop panel (${theme})`); await small(d, `desktop panel (${theme})`);
      await c.close();
    }
    expect(!problems.length, `accessibility problems:\n${problems.join('\n')}`);
  },
};
