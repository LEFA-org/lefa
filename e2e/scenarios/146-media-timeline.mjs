// Media Lab Fine-tune 타임라인 조작 (슬라이스 A · FT-A01 ~ A08 · AM01, MEDIA_LAB_V2): 내 작품(E2E Car)으로 프로젝트 → Fine-tune →
// 줄 머리의 잠금(잠긴 클립은 안 끌린다 · 이유를 알린다) · 숨김(미리보기에서 빠지고 내보낸 그림에서도 빠진다) · 클립 메뉴(우클릭 · Shift+F10) · 복제(⌘D) · 리플 삭제(같은 줄만) ·
// 앞/뒤 자르기(Q/W) · 복사/붙여넣기(겹치면 다른 줄 · 잠긴 줄은 막는다) · 마커(M · 끌기 · 목록 · 이름 · 다시 열어도 남는다) · 단축키 시트(?) · 글 쓰는 중에는 단축키가 안 먹는다 ·
// 글자 패널의 Unlock / Show 안내 · 되돌리기 한 단계 · axe(다크 · 라이트) · 휴대폰 390px(타임라인 없이 글자 시트의 스위치 · 가로로 안 넘침 · 44px)
// 꺼진 모습: E2E_MEDIA_V2=0 — /edit도 404 (67-media-editor가 본다)
import { AxeBuilder } from '@axe-core/playwright';
import { toSource, sourceContinue } from '../lib.mjs';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab Fine-tune timeline operations: lock and hide tracks, clip menu, duplicate, ripple, cut, copy and paste, markers, shortcut sheet, phone switches',
  tags: ['media', 'studio', 'a11y', 'mobile', 'timeline'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') { await page.waitForTimeout(500); await page.screenshot({ path: `${artifacts}/146-${n}.png` }); } };
    const a11y = [];
    const axe = async (page, label) => {
      // 팝업 · 메뉴 · 시트는 애니메이션이 끝난 뒤에 잰다 (움직이는 동안의 반투명 색으로 대비를 재지 않는다)
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const saved = (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    // 개발 서버가 처음 컴파일하는 동안 이동이 끊기면(ERR_ABORTED) 한 번 더
    const go = async (page, url) => { for (let i = 0; i < 3; i++) { try { await page.goto(url); return; } catch (e) { if (i === 2 || !/ERR_ABORTED/.test(String(e))) throw e; await page.waitForTimeout(1500); } } };
    const scrub = (page, f) => page.getByTestId('editor-scrub').evaluate((el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true }));
    }, f);
    const frameNow = async (page) => Number(await page.getByTestId('editor-preview').getAttribute('data-frame'));
    const lane = (page, track) => page.locator(`[data-testid="tl-lane"][data-track="${track}"]`);
    const clips = (page, track) => lane(page, track).locator('[data-clip]');
    const label = (loc) => loc.getAttribute('aria-label');
    const lens = async (loc) => Number(/, (\d+\.\d) s/.exec(await label(loc))[1]);
    const starts = (page, track) => clips(page, track).evaluateAll((els) => els.map((e) => /, (\d+:\d\d),/.exec(e.getAttribute('aria-label'))[1]).sort());
    const lefts = (page, track) => clips(page, track).evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.left, r.width]).sort((a, b) => a[0] - b[0]));
    const near = (a, b2) => Math.abs(a - b2) <= 1.5;
    const textCount = (page) => page.locator('[data-testid="tl-lane"][data-type="text"] [data-clip]').count();
    const toTop = (page) => page.locator('.lf-mle-tl__body').evaluate((el) => { el.scrollTop = 0; });
    const dragBy = async (page, loc, dx) => {
      await loc.scrollIntoViewIfNeeded();
      const r = await loc.boundingBox(); const x = r.x + r.width / 2; const y = r.y + r.height / 2;
      await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx / 2, y, { steps: 5 }); await page.mouse.move(x + dx, y, { steps: 5 }); await page.mouse.up();
    };
    const toast = (page, text) => page.getByText(text).first();
    const mod = 'ControlOrMeta';

    // 1. 프로젝트 → Fine-tune
    await go(p, `${base}/studio/media/new`);
    await toSource(h1(p));
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await sourceContinue(p);
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    const title = `E2E Car · Timeline ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const edit = `${base}/studio/media/projects/${id}/edit?mode=fine`;
    await p.setViewportSize({ width: 1440, height: 1100 });
    await go(p, edit);
    await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
    await saved(p);
    // 20 s가 한눈에 들어오게 두 번 줄인다 (확대는 편집기가 기억한다 — 다시 열면 100%)
    const zoomed = async () => { for (let i = 0; i < 2; i++) await p.getByRole('button', { name: 'Zoom out' }).click(); };
    await zoomed();
    const T = 'track-text-title'; const SUB = 'track-text-sub';
    await lane(p, T).waitFor();

    // 2. 줄 머리 (FT-A01): 너비 192 · 글자 · 음원 · 요소 줄에 잠금 · 숨김 단추(32px, 이름이 있다), 장면 · 모델 · 카메라 줄엔 없다
    const headW = (await p.locator('.lf-mle-tl__heads').boundingBox()).width;
    expect(Math.abs(headW - 192) <= 1, `the track head is ${headW}px wide, expected 192`);
    const lockTitle = p.getByRole('button', { name: 'Lock Title', exact: true }); const hideTitle = p.getByRole('button', { name: 'Hide Title', exact: true });
    await lockTitle.scrollIntoViewIfNeeded();
    const lb = await lockTitle.boundingBox();
    expect(lb.width >= 32 && lb.height >= 32, `the lock button is ${lb.width}×${lb.height}`);
    expect(await lockTitle.getAttribute('aria-pressed') === 'false' && await hideTitle.getAttribute('aria-pressed') === 'false', 'lock or hide starts on');
    expect(await p.locator('[data-testid="tl-track-head"]').getByRole('button').count() === 2 * await p.getByTestId('tl-track-head').count(), 'every stored track has exactly a lock and a hide button');
    await toTop(p);
    await shot(p, 'heads');

    // 3. 잠그기 (FT-A02): 잠긴 줄의 클립은 안 끌리고 이유가 뜬다, 풀면 끌린다, 끌기는 되돌리기 한 단계
    const late = clips(p, T).nth(1);
    const lateLabel = await label(late);
    await lockTitle.click();
    expect(await lockTitle.getAttribute('aria-pressed') === 'true' && await lane(p, T).getAttribute('data-locked') === 'true', 'locking the track did not show');
    await expect_label(late, lateLabel, true);
    await dragBy(p, late, -150);
    expect(await label(late) === `${lateLabel}, locked`, `a locked clip moved: ${await label(late)}`);
    await p.getByTestId('tl-lock-hint').waitFor({ timeout: 3000 });
    expect((await p.getByTestId('tl-lock-hint').innerText()).includes('Unlock the track'), 'no reason for the refused drag');
    expect(await late.locator('.lf-mle-tl__grip').count() === 0, 'a locked clip still has trim handles');
    await shot(p, 'locked');
    await lockTitle.click();
    // 제목 줄의 두 클립: 처음 장면과 Reveal 장면의 15% 자리 (쇼케이스 2 : 7 : 5를 20초에 늘인 13.9초)
    const atStart = (await starts(p, T)).join();
    expect(atStart === '0:00,0:13', `the title clips start at ${atStart}`);
    await dragBy(p, clips(p, T).nth(1), -150);
    const movedLabel = await label(clips(p, T).nth(1));
    expect(movedLabel !== lateLabel, `the unlocked clip did not move: ${movedLabel}`);
    await p.keyboard.press(`${mod}+z`); // 끌기는 한 단계 (잠금 풀기도 한 단계라, 두 번째 되돌리기는 잠금을 되돌린다)
    expect((await starts(p, T)).join() === atStart, `one undo did not put the dragged clip back: ${await starts(p, T)}`);

    // 4. 숨기기 (FT-A03): 미리보기에서 빠지고, 내보낸 그림에서도 빠진다 (같은 evaluate) — 보일 때 · 숨길 때 · 다시 보일 때의 스틸을 견준다
    await scrub(p, 30);
    const overlays = (page) => page.locator('.lf-mle-preview__overlay .lf-mle-txt-lines').allInnerTexts();
    expect((await overlays(p)).join(' ').includes('E2E Car'), 'the title is not in the preview at 1 s');
    await hideTitle.click();
    expect(await hideTitle.getAttribute('aria-pressed') === 'true' && await lane(p, T).getAttribute('data-hidden') === 'true', 'hiding the track did not show');
    await p.waitForFunction(() => ![...document.querySelectorAll('.lf-mle-preview__overlay .lf-mle-txt-lines')].some((e) => e.textContent.includes('E2E Car')));
    expect((await hideTitle.getAttribute('aria-label')) === 'Hide Title', 'the hide button was renamed');
    await toTop(p); await shot(p, 'hidden');
    await saved(p);
    const project = `/studio/media/projects/${id}`;
    const still = async () => {
      await go(p, `${base}${project}/edit?export=1&kind=image&frame=30`);
      await p.getByTestId('export-panel').getByRole('dialog').waitFor({ timeout: 30000 });
      await p.waitForFunction(() => { const el = document.querySelector('[data-testid=export-checks]'); return !!el && !el.textContent.includes('Checking this browser'); }, null, { timeout: 90000 });
      await p.getByRole('radio', { name: 'PNG' }).click();
      await p.getByTestId('export-panel').getByTestId('export-start').click();
      await p.getByTestId('export-status').getByText('Ready').waitFor({ timeout: 120000 });
      return p.getByTestId('export-result').evaluate(async (img) => {
        await img.decode(); const w = 135, h = 240; const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(img, 0, 0, w, h);
        const d = g.getImageData(0, 0, w, h).data; const out = []; for (let i = 0; i < d.length; i += 4) out.push((d[i] + d[i + 1] + d[i + 2]) / 3); return out;
      });
    };
    const diff = (a, b2) => a.reduce((n, v, i) => n + (Math.abs(v - b2[i]) > 40 ? 1 : 0), 0);
    const hiddenStill = await still();
    await go(p, edit); await lane(p, T).waitFor(); await zoomed();
    expect(await p.getByRole('button', { name: 'Hide Title', exact: true }).getAttribute('aria-pressed') === 'true', 'the hidden track did not survive a reload');
    await p.getByRole('button', { name: 'Hide Title', exact: true }).click(); await saved(p);
    const shownStill = await still();
    await go(p, edit); await lane(p, T).waitFor(); await zoomed(); await scrub(p, 30);
    const shownAgain = await still();
    const textDiff = diff(hiddenStill, shownStill); const noise = diff(shownStill, shownAgain);
    expect(textDiff > 30 && textDiff > noise * 3 + 10, `the exported frame is the same with the track hidden (${textDiff} cells differ, noise ${noise})`);
    await go(p, edit); await lane(p, T).waitFor(); await zoomed();

    // 5. 복제 (⌘D) · 리플 삭제 (⇧⌫, 같은 줄만) · 앞/뒤 자르기 (Q/W) · 되돌리기
    await toTop(p);
    const first = clips(p, T).nth(0);
    await first.click();
    expect(await first.getAttribute('aria-selected') === 'true', 'the clip is not selected');
    const L0 = await lefts(p, T);
    await p.keyboard.press(`${mod}+d`);
    await p.waitForFunction((tr) => document.querySelectorAll(`[data-testid="tl-lane"][data-track="${tr}"] [data-clip]`).length === 3, T);
    const L1 = await lefts(p, T);
    expect(L1.length === 3 && near(L1[1][0], L0[0][0] + L0[0][1]) && near(L1[1][1], L0[0][1]), `the copy is not right after the original: ${JSON.stringify(L1)} vs ${JSON.stringify(L0)}`);
    expect(await lane(p, T).locator('[data-clip][aria-selected="true"]').count() === 1 && near((await lane(p, T).locator('[data-clip][aria-selected="true"]').evaluate((e) => e.getBoundingClientRect().left)), L1[1][0]), 'the copy is not selected');
    await p.keyboard.press(`${mod}+z`);
    await p.waitForFunction((tr) => document.querySelectorAll(`[data-testid="tl-lane"][data-track="${tr}"] [data-clip]`).length === 2, T);
    await p.keyboard.press(`${mod}+Shift+z`);
    await p.waitForFunction((tr) => document.querySelectorAll(`[data-testid="tl-lane"][data-track="${tr}"] [data-clip]`).length === 3, T);
    const subBefore = await starts(p, SUB);
    await clips(p, T).nth(0).click();
    await p.keyboard.press('Shift+Delete');
    await p.waitForFunction((tr) => document.querySelectorAll(`[data-testid="tl-lane"][data-track="${tr}"] [data-clip]`).length === 2, T);
    const L2 = await lefts(p, T); const gap = L0[0][1];
    expect(L2.length === 2 && near(L2[0][0], L0[0][0]) && near(L2[1][0], L1[2][0] - gap), `ripple delete did not pull the later clips left by the deleted length: ${JSON.stringify(L2)}`);
    expect((await starts(p, SUB)).join() === subBefore.join(), 'ripple delete moved clips on another track');
    await p.keyboard.press(`${mod}+z`);
    await p.waitForFunction((tr) => document.querySelectorAll(`[data-testid="tl-lane"][data-track="${tr}"] [data-clip]`).length === 3, T);
    expect(JSON.stringify(await lefts(p, T)) === JSON.stringify(L1), 'one undo did not bring the ripple back');
    // 앞/뒤 자르기: 클립 안에서 W는 뒤를, Q는 앞을 자른다. 밖이면 안내만
    const a = clips(p, T).nth(0);
    const full = await lens(a);
    await a.click(); await scrub(p, 20);
    await p.keyboard.press('w');
    await p.waitForFunction(([tr, n]) => Number(/, (\d+\.\d) s/.exec(document.querySelector(`[data-testid="tl-lane"][data-track="${tr}"] [data-clip]`).getAttribute('aria-label'))[1]) < n, [T, full]);
    const cutAfter = await lens(clips(p, T).nth(0));
    await scrub(p, 10); await p.keyboard.press('q');
    await p.waitForFunction(([tr, n]) => Number(/, (\d+\.\d) s/.exec(document.querySelector(`[data-testid="tl-lane"][data-track="${tr}"] [data-clip]`).getAttribute('aria-label'))[1]) < n, [T, cutAfter]);
    await scrub(p, 200); await p.keyboard.press('w');
    await toast(p, 'Put the playhead inside the clip first').waitFor({ timeout: 5000 });
    await p.keyboard.press(`${mod}+z`); await p.keyboard.press(`${mod}+z`); await p.keyboard.press(`${mod}+z`); // 자르기 둘 + 복제
    await p.waitForFunction((tr) => document.querySelectorAll(`[data-testid="tl-lane"][data-track="${tr}"] [data-clip]`).length === 2, T);

    // 6. 복사 · 붙여넣기: 같은 줄의 빈 자리에, 겹치면 다른 줄로, 잠긴 줄은 막는다
    const sub = clips(p, SUB).nth(0);
    await sub.click(); await p.keyboard.press(`${mod}+c`);
    await toast(p, 'Copied text clip').waitFor({ timeout: 5000 });
    await scrub(p, 150); // 5 s — Second line 줄에 빈 자리
    await p.keyboard.press(`${mod}+v`);
    await toast(p, 'Pasted text clip').waitFor({ timeout: 5000 });
    await p.waitForFunction((tr) => document.querySelectorAll(`[data-testid="tl-lane"][data-track="${tr}"] [data-clip]`).length === 2, SUB);
    expect((await starts(p, SUB)).join() === '0:05,0:14', `the pasted clip is not at the playhead: ${await starts(p, SUB)}`);
    const before = await textCount(p);
    await scrub(p, 430); // 14 s — 이미 클립이 있다: 다른 줄(없으면 새 줄)
    await p.keyboard.press(`${mod}+v`);
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="tl-lane"][data-type="text"] [data-clip]').length === n + 1, before);
    expect((await starts(p, SUB)).length === 2, 'a paste onto an occupied range stayed on the same track');
    await p.keyboard.press(`${mod}+z`); await p.keyboard.press(`${mod}+z`);
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="tl-lane"][data-type="text"] [data-clip]').length === n, before - 1);
    // 잠긴 줄
    await p.getByRole('button', { name: 'Lock Second line', exact: true }).click();
    await clips(p, SUB).nth(0).click(); await scrub(p, 100);
    const lockedCount = await textCount(p);
    await p.keyboard.press(`${mod}+v`);
    await toast(p, 'Can’t paste on a locked track').waitFor({ timeout: 5000 });
    expect(await textCount(p) === lockedCount, 'a paste went onto a locked track');
    await p.getByRole('button', { name: 'Lock Second line', exact: true }).click();

    // 7. 클립 메뉴 (FT-A04): 우클릭 · ⋯ · Shift+F10. 잠근 클립은 Copy · Paste · Unlock만
    await toTop(p);
    const menuClip = clips(p, T).nth(1);
    await menuClip.click({ button: 'right' });
    const menu = p.getByRole('menu', { name: 'Clip actions' });
    await menu.waitFor({ timeout: 5000 });
    const items = await menu.getByRole('menuitem').allInnerTexts();
    for (const want of ['Copy', 'Paste at playhead', 'Duplicate clip', 'Split at playhead', 'Cut before playhead', 'Cut after playhead', 'Lock clip', 'Ripple delete', 'Delete']) {
      expect(items.some((t) => t.includes(want)), `the clip menu has no “${want}”: ${items.join(' | ')}`);
    }
    // 메뉴가 열려 있는 동안 Home / End는 메뉴가 쓴다 (재생 헤드가 움직이면 안 된다)
    const fMenu = await frameNow(p); await p.keyboard.press('End'); await p.keyboard.press('Home');
    expect(await frameNow(p) === fMenu, 'Home / End moved the playhead while the clip menu was open');
    await shot(p, 'menu');
    await axe(p, 'dark editor (clip menu)');
    await menu.getByRole('menuitem', { name: /Lock clip/ }).click();
    await menu.waitFor({ state: 'detached' });
    expect((await label(menuClip)).endsWith(', locked'), 'Lock clip did not lock the clip');
    await menuClip.press('Shift+F10');
    await menu.waitFor({ timeout: 5000 });
    const dis = async (name) => menu.getByRole('menuitem', { name: new RegExp(name) }).isDisabled();
    expect(await dis('Duplicate clip') && await dis('Split at playhead') && await dis('Cut before playhead') && await dis('Ripple delete') && await dis('Delete'), 'a locked clip’s menu still allows editing');
    expect(!(await dis('Copy')) && !(await dis('Unlock clip')), 'a locked clip’s menu does not allow Copy and Unlock');
    await p.keyboard.press('Escape'); await menu.waitFor({ state: 'detached' });
    // 글자 패널: 잠긴 클립은 Unlock 안내 (예전 "타임라인에서" 안내를 대신한다)
    await p.getByRole('tab', { name: 'Text', exact: true }).click();
    await menuClip.click();
    await p.getByTestId('text-locked-note').waitFor({ timeout: 5000 });
    expect(!(await p.getByTestId('text-locked-note').innerText()).includes('on the timeline'), 'the locked hint still points to the timeline');
    await shot(p, 'panel-locked');
    await p.getByTestId('text-unlock').click();
    await p.getByTestId('text-locked-note').waitFor({ state: 'detached' });
    expect(!(await label(menuClip)).endsWith(', locked'), 'Unlock did not unlock the clip');
    // 숨긴 줄: Show 안내
    await hideTitle.click(); await menuClip.click();
    await p.getByTestId('text-hidden-note').waitFor({ timeout: 5000 });
    await p.getByTestId('text-show').click();
    await p.getByTestId('text-hidden-note').waitFor({ state: 'detached' });
    expect(await lane(p, T).getAttribute('data-hidden') === null, 'Show again did not show the track');

    // 8. 마커 (FT-A06): M · 같은 자리는 안내 · 되돌리기 · 목록(이름 · 가기 · 지우기) · 끌기(한 단계) · 다시 열어도 남는다
    await toTop(p);
    const flags = p.getByTestId('tl-marker');
    for (const f of [60, 150, 240]) { await scrub(p, f); await p.keyboard.press('m'); }
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="tl-marker"]').length === 3);
    await p.keyboard.press('m');
    await toast(p, 'There’s already a marker here').waitFor({ timeout: 5000 });
    expect(await flags.count() === 3, 'a second marker was made at the same frame');
    await p.keyboard.press(`${mod}+z`);
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="tl-marker"]').length === 2);
    await p.keyboard.press(`${mod}+Shift+z`);
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="tl-marker"]').length === 3);
    await p.getByTestId('tl-markers').click();
    const rows = p.getByTestId('marker-row');
    await rows.first().waitFor();
    expect(await rows.count() === 3, 'the marker list is not in step with the ruler');
    await rows.nth(1).getByRole('button', { name: /^Go to/ }).last().click();
    expect(await frameNow(p) === 150, `the marker row did not jump to its frame (${await frameNow(p)})`);
    const nameBox = rows.nth(1).getByTestId('marker-name');
    await nameBox.fill('Reveal'); await nameBox.press('Enter');
    await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="tl-marker"]')].some((e) => e.getAttribute('aria-label').includes('Reveal')));
    // 글을 쓰는 중에는 단축키가 안 먹는다
    await nameBox.fill(''); await nameBox.press('m'); await nameBox.press('n'); await nameBox.press('q'); await nameBox.press('w');
    expect(await p.getByTestId('tl-marker').count() === 3 && await p.getByRole('switch', { name: 'Snap' }).isChecked(), 'a shortcut ran while typing in the marker name');
    await nameBox.fill('Reveal'); await nameBox.press('Enter');
    await shot(p, 'markers');
    await axe(p, 'dark editor (marker list)');
    await rows.nth(2).getByTestId('marker-delete').click();
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="tl-marker"]').length === 2);
    await p.keyboard.press('Escape');
    await p.getByTestId('marker-list').waitFor({ state: 'detached' });
    // 키보드로 마커 옮기기: 세 번 눌러도 초점이 그 마커에 남는다 (한 번 옮기면 다시 그려져 초점을 잃던 문제)
    await toTop(p);
    const kb0 = Number(await flags.nth(0).getAttribute('data-frame'));
    await flags.nth(0).focus();
    for (let i = 1; i <= 3; i++) {
      await p.keyboard.press('Alt+ArrowRight');
      await p.waitForFunction(([want]) => document.activeElement?.getAttribute('data-testid') === 'tl-marker' && document.activeElement.getAttribute('data-frame') === String(want), [kb0 + i]);
    }
    await p.keyboard.press('Alt+Shift+ArrowLeft'); // 1초 뒤로 — 초점은 그대로
    await p.waitForFunction(([want]) => document.activeElement?.getAttribute('data-testid') === 'tl-marker' && document.activeElement.getAttribute('data-frame') === String(want), [Math.max(0, kb0 + 3 - 30)]);
    for (let i = 0; i < 4; i++) await p.keyboard.press(`${mod}+z`);
    await p.waitForFunction((f) => document.querySelector('[data-testid="tl-marker"]')?.getAttribute('data-frame') === String(f), kb0);
    // 레인 밖에서 놓아도 끌기는 끝난다 (놓은 뒤 포인터를 움직여도 마커가 따라오지 않는다)
    {
      await toTop(p);
      const r = await flags.nth(0).boundingBox(); const x = r.x + r.width / 2; const y = r.y + r.height / 2;
      await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 60, y - 30, { steps: 4 }); await p.mouse.move(x + 100, 200, { steps: 4 }); await p.mouse.up();
      const after = await flags.nth(0).getAttribute('data-frame');
      await p.mouse.move(x + 200, y, { steps: 4 }); await p.mouse.move(x + 20, y + 40, { steps: 4 });
      expect(await flags.nth(0).getAttribute('data-frame') === after, 'a marker kept following the pointer after it was released outside the lanes');
      await p.keyboard.press(`${mod}+z`);
      await p.waitForFunction((f) => document.querySelector('[data-testid="tl-marker"]')?.getAttribute('data-frame') === String(f), kb0);
    }
    // 끌기: 한 되돌리기 단계
    await toTop(p);
    const flag0 = flags.nth(0); const f0 = Number(await flag0.getAttribute('data-frame'));
    await dragBy(p, flag0, 120);
    const f1 = Number(await flags.nth(0).getAttribute('data-frame'));
    expect(f1 > f0 + 30, `the marker did not move (${f0} → ${f1})`);
    await p.keyboard.press(`${mod}+z`);
    await p.waitForFunction((f) => document.querySelector('[data-testid="tl-marker"]')?.getAttribute('data-frame') === String(f), f0);
    // 스냅 켜고 끄기 (N)
    await p.keyboard.press('n');
    expect(!(await p.getByRole('switch', { name: 'Snap' }).isChecked()), 'N did not turn Snap off');
    await p.keyboard.press('n');
    expect(await p.getByRole('switch', { name: 'Snap' }).isChecked(), 'N did not turn Snap on again');
    const pct = async () => Number(/(\d+)%/.exec(await p.locator('.lf-mle-tl__bar').innerText())[1]);
    const z0 = await pct();
    await p.keyboard.press('-');
    expect(await pct() < z0, 'the minus key did not zoom out');
    await p.keyboard.press('+');
    expect(await pct() === z0, 'the plus key did not zoom back in');
    await saved(p);
    await go(p, edit); await lane(p, T).waitFor(); await zoomed();
    expect(await p.getByTestId('tl-marker').count() === 2, 'the markers did not survive a reload');

    // 9. 단축키 시트 (FT-A07): ? · 단추 · 표와 같은 줄 · Esc로 닫는다
    await p.keyboard.press('?');
    const sheet = p.getByRole('dialog', { name: 'Keyboard shortcuts' });
    await sheet.waitFor({ timeout: 5000 });
    for (const row of ['play', 'frame-step', 'second-step', 'jump', 'split', 'cut-before', 'cut-after', 'delete', 'ripple', 'duplicate', 'copy paste', 'move-clip', 'trim-end', 'marker', 'snap', 'zoom-in zoom-out', 'help', 'undo', 'redo']) {
      expect(await sheet.locator(`[data-shortcut="${row}"]`).count() === 1, `the shortcut sheet has no row “${row}”`);
    }
    await shot(p, 'keys');
    await axe(p, 'dark editor (shortcut sheet)');
    await p.keyboard.press('Escape'); await sheet.waitFor({ state: 'detached' });
    await p.getByTestId('tl-keys').click(); await sheet.waitFor(); await p.keyboard.press('Escape'); await sheet.waitFor({ state: 'detached' });

    // 10. 이 상태(숨긴 줄 · 잠긴 줄 · 마커)로 다크 · 라이트 axe
    await hideTitle.click(); await p.getByRole('button', { name: 'Lock Second line', exact: true }).click(); await saved(p);
    await toTop(p); await shot(p, 'states');
    await axe(p, 'dark editor (locked, hidden, markers)');
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await go(l, edit); await h1(l).filter({ hasText: title }).waitFor({ timeout: 15000 });
    await lane(l, T).waitFor();
    expect(await l.getByTestId('tl-marker').count() === 2 && await lane(l, T).getAttribute('data-hidden') === 'true', 'the light editor does not show the saved states');
    await axe(l, 'light editor (locked, hidden, markers)');
    await l.getByTestId('tl-markers').click(); await l.getByTestId('marker-list').waitFor(); await axe(l, 'light editor (marker list)');
    await light.close();

    const headsBefore = await p.getByTestId('tl-track-head').count();
    // 11. 휴대폰 390px (FT-AM01): 타임라인 없이 글자 시트 맨 위의 스위치 — 가로로 안 넘친다 · 44px · 숨김은 이 글자의 줄
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await go(m, edit); await h1(m).first().waitFor({ timeout: 15000 });
    expect(await m.locator('.lf-mle-tl').count() === 0, 'the phone editor has a timeline');
    await m.getByRole('button', { name: 'More settings' }).click();
    const settings = m.getByRole('dialog', { name: 'Settings' }); await settings.waitFor();
    await settings.getByRole('tab', { name: 'Text', exact: true }).click();
    await settings.getByTestId('text-item').first().click();
    await settings.getByTestId('text-phone-switches').waitFor({ timeout: 5000 });
    const showSw = settings.getByTestId('text-show-switch'); const lockSw = settings.getByTestId('text-lock-switch');
    expect(!(await showSw.isChecked()), 'the hidden Title track shows as visible on the phone');
    await showSw.click({ force: true });
    await m.waitForFunction(() => document.querySelector('[data-testid="text-show-switch"]')?.checked === true);
    // 이 줄에 글자가 둘이라, 끄면 이 글자만 새 트랙으로 옮겨 숨긴다 (다른 글자는 그대로 보인다)
    await showSw.click({ force: true });
    await m.waitForFunction(() => document.querySelector('[data-testid="text-show-switch"]')?.checked === false);
    await saved(m);
    await lockSw.click({ force: true });
    await m.waitForFunction(() => document.querySelector('[data-testid="text-lock-switch"]')?.checked === true);
    expect(await lockSw.isChecked(), 'the lock switch did not turn on');
    const small = await m.evaluate(() => [...document.querySelectorAll('[data-testid="text-phone-switches"] .lf-ftl-phone-switch')].filter((e) => e.getBoundingClientRect().height < 44).map((e) => e.textContent.trim().slice(0, 30)));
    expect(!small.length, `phone switch rows shorter than 44px: ${small.join(', ')}`);
    const swBox = await showSw.evaluate((el) => { const r = (el.closest('label') ?? el).getBoundingClientRect(); return [r.width, r.height]; });
    expect(swBox[1] >= 44 || swBox[0] >= 44, `the phone switch target is ${swBox.join('×')}`);
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 1, `the phone editor is ${over}px wider than the phone`);
    await shot(m, 'phone');
    await axe(m, 'phone editor (text sheet with switches)');
    await phone.close();

    // 폰에서 끈 글자는 새 트랙으로: 데스크톱에서 열면 트랙이 하나 늘었고, 원래 Title 트랙은 보인다
    await go(p, edit); await lane(p, T).waitFor();
    expect(await p.getByTestId('tl-track-head').count() === headsBefore + 1, 'turning Show in the video off on the phone did not give the text its own track');
    expect(await lane(p, T).getAttribute('data-hidden') === null && await clips(p, T).count() === 1, 'the other text on the same track was hidden or moved');
    // 12. 정리
    await go(p, `${base}${project}`); await h1(p).first().waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);

    if (a11y.length) console.log(a11y.join('\n'));
    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);

    // 이 시나리오 안의 도우미: 잠그기 전 라벨에 ", locked"가 붙었는지 (잠긴 줄의 클립 이름이 상태를 말한다)
    async function expect_label(loc, before, lockedNow) {
      const now = await label(loc);
      expect(lockedNow ? now === `${before}, locked` : now === before, `the clip label does not say it is locked: ${now}`);
    }
  },
};
