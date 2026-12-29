// Studio IA v2 사진·3D 탭 (S4 · FT-IA-A1 ~ A6, 데스크톱): 빈 상태(사진 · 3D 모델 두 주 동작, 가져오기는 보조) → 사진 세 장(첫 장이 표지) →
// 줄을 골라도 표지는 그대로(큰 미리보기만 바뀐다, 새로 고침 뒤에도) → 순서: 고른 줄의 ↑ · Alt+↓ · 끌어 놓기 → Set as cover →
// 다른 탭이 먼저 표지를 바꿨으면 COVER_CHANGED(쓰지 않고 알린다) → 표지를 빼면 다음 표지를 이름으로 묻는다 →
// Overview에는 표지 썸네일 + "Change in Showcase"만 → 3D 모델: 변환 중에도 다른 탭 · 사진 추가 → 준비되면 "Use this view as cover"가 3D 렌더로 들어가고 모델 버전은 그대로
import { fileURLToPath } from 'node:url';
import { createWork, editorTab } from '../lib.mjs';
const photo = (n) => fileURLToPath(new URL(`../../apps/worker/seed/photos/0${n}.jpg`, import.meta.url));

export default {
  name: 'the Showcase tab holds photos, the cover and the 3D model: selecting is not choosing the cover, rows reorder three ways, and a picture from the 3D view keeps the version',
  tags: ['studio', 'showcase', 'gallery', '3d'],
  async run({ p, b, base, model, expect, artifacts }) {
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/162-${n}.png`, fullPage: true }); };
    // 새 작품은 사진·3D 탭에 내린다 (S3)
    const { url: editor, landed } = await createWork(p, { base, title: `E2E Showcase ${Date.now().toString(36)}` });
    expect(landed === 'showcase', `a new work landed on ?tab=${landed}`);
    const panel = p.locator('#se-panel-showcase');
    const rows = panel.locator('.lf-sc__row');
    const src = (n) => rows.nth(n).locator('.lf-sc__thumb img').getAttribute('src');
    const coverAt = async () => { const n = await rows.count(); for (let i = 0; i < n; i++) if (await rows.nth(i).getAttribute('data-cover')) return i; return -1; };
    const order = async () => { const n = await rows.count(); const out = []; for (let i = 0; i < n; i++) out.push(await src(i)); return out; };

    // 빈 상태 (A1): 두 주 동작 · 가져오기 보조, 도구와 빈 목록은 없다
    await panel.getByRole('heading', { name: 'Add what visitors will see' }).waitFor({ timeout: 8000 });
    expect(await panel.getByRole('button', { name: 'Add photos' }).count() === 1 && await panel.getByText('Add 3D model', { exact: true }).count() === 1, 'the empty Showcase does not offer Add photos and Add 3D model');
    expect(await panel.getByRole('link', { name: 'Import from Instagram or files' }).getAttribute('href') === `/studio/import/new?project=${editor.split('/').pop()}`, 'Import does not go to this work');
    expect(!(await rows.count()) && !(await panel.getByRole('button', { name: 'Set as cover' }).count()), 'the empty state shows rows or tools');
    await shot(p, 'empty');

    // 사진 세 장 → 첫 장이 표지 (A2 → A3)
    await p.setInputFiles('input[type=file][accept^="image/jpeg"][multiple]', [photo(1), photo(2), photo(3)]);
    await rows.nth(2).waitFor({ timeout: 15000 });
    expect(await coverAt() === 0, 'the first photo did not become the cover');
    const first = await order();

    // 고르기 ≠ 표지: 3번을 고르면 큰 미리보기와 테두리만 바뀐다
    await rows.nth(2).locator('.lf-sc__pick').click();
    expect(await rows.nth(2).getAttribute('data-selected') === 'true' && await rows.nth(2).locator('.lf-sc__pick').getAttribute('aria-current') === 'true', 'the clicked row is not selected');
    await panel.locator('.lf-sc__head').getByRole('heading', { name: 'Photo 3' }).waitFor({ timeout: 5000 });
    expect(await panel.locator('.lf-sc__view img').getAttribute('src') === first[2], 'the large preview does not show the selected photo');
    expect(await coverAt() === 0, 'selecting a row changed the cover');
    await shot(p, 'selected');
    await p.reload();
    expect(await coverAt() === 0, 'the cover moved after selecting and reloading');

    // 순서 1: 고른 줄의 ↑ (3 → 2)
    await editorTab(p, 'Showcase');
    await rows.nth(2).locator('.lf-sc__pick').click();
    await rows.nth(2).getByRole('button', { name: 'Move up' }).click();
    await p.getByText('Order saved').first().waitFor({ timeout: 8000 });
    await p.waitForFunction((s) => document.querySelectorAll('#se-panel-showcase .lf-sc__row')[1]?.querySelector('img')?.getAttribute('src') === s, first[2], { timeout: 8000 });
    expect(await coverAt() === 0, 'moving a row changed the cover');
    // 옮긴 뒤에도 초점은 옮긴 줄의 같은 단추에 (줄이 DOM에서 자리를 바꿔도), 몇 번째로 갔는지 읽어 준다
    const idle = () => p.waitForFunction(() => !document.querySelector('#se-panel-showcase .lf-sc__rows[aria-busy]'), null, { timeout: 8000 });
    const focusedRow = () => p.evaluate(() => { const a = document.activeElement; const li = a?.closest('#se-panel-showcase .lf-sc__row'); return li ? `${[...li.parentElement.children].indexOf(li)}:${a.classList.contains('lf-sc__pick') ? 'pick' : a.getAttribute('data-move')}` : a?.tagName ?? null; });
    expect(await focusedRow() === '1:up', `after Move up the focus is on ${await focusedRow()}`);
    expect(await panel.locator('[role=status]').innerText() === 'Moved to 2', 'the move is not announced');
    // 순서 2: 키보드 Alt+↓ 두 번 (1 → 2 → 3), Alt+↑ 한 번 (3 → 2) — 초점은 그 줄을 따라가고, 표지는 자리를 옮겨도 표지
    await rows.nth(0).locator('.lf-sc__pick').focus();
    await idle(); // 저장 중(목록 aria-busy)에는 Alt+화살표를 받지 않는다 (요청이 엇갈려 순서가 섞이지 않게)
    await p.keyboard.press('Alt+ArrowDown');
    await p.waitForFunction((s) => document.querySelectorAll('#se-panel-showcase .lf-sc__row')[1]?.querySelector('img')?.getAttribute('src') === s, first[0], { timeout: 8000 });
    expect(await focusedRow() === '1:pick', `after Alt+↓ the focus is on ${await focusedRow()}`);
    await idle();
    await p.keyboard.press('Alt+ArrowDown');
    await p.waitForFunction((s) => document.querySelectorAll('#se-panel-showcase .lf-sc__row')[2]?.querySelector('img')?.getAttribute('src') === s, first[0], { timeout: 8000 });
    expect(await focusedRow() === '2:pick', `after the second Alt+↓ the focus is on ${await focusedRow()}`);
    expect(await panel.locator('[role=status]').innerText() === 'Moved to 3', 'the second move is not announced');
    await idle();
    await p.keyboard.press('Alt+ArrowUp');
    await p.waitForFunction((s) => document.querySelectorAll('#se-panel-showcase .lf-sc__row')[1]?.querySelector('img')?.getAttribute('src') === s, first[0], { timeout: 8000 });
    expect(await focusedRow() === '1:pick', `after Alt+↑ the focus is on ${await focusedRow()}`);
    await p.getByText('Order saved').first().waitFor({ timeout: 8000 });
    expect(await coverAt() === 1, 'the cover did not move with its row');
    // 순서 3: 끌어 놓기 (3 → 1)
    const before = await order();
    await rows.nth(2).dragTo(rows.nth(0));
    await p.waitForFunction((s) => document.querySelectorAll('#se-panel-showcase .lf-sc__row')[0]?.querySelector('img')?.getAttribute('src') === s, before[2], { timeout: 8000 });
    await p.reload(); await editorTab(p, 'Showcase');
    expect(JSON.stringify(await order()) === JSON.stringify([before[2], before[0], before[1]]), 'the dragged order was not saved');

    // Set as cover (⋯ 메뉴): 표지 배지가 옮겨 가고 Overview 썸네일도 그 사진
    const target = await src(1); // 순서는 이제 [3번, 2번, 1번=표지]
    await rows.nth(1).getByRole('button', { name: /^More for / }).click();
    await p.getByRole('menuitem', { name: 'Set as cover' }).click();
    await p.getByText('Cover updated').first().waitFor({ timeout: 8000 });
    await p.waitForFunction(() => document.querySelectorAll('#se-panel-showcase .lf-sc__row')[1]?.hasAttribute('data-cover'), null, { timeout: 8000 });
    await editorTab(p, 'Overview');
    // 작업실: Overview의 "Photos · 3D" 카드가 표지를 맨 앞에 보여 준다
    const work = process.env.E2E_CREATOR_SPACE !== '0';
    const overview = p.locator('#se-panel-overview');
    const shown = overview.locator(work ? '.lf-wk__thumbs li:first-child' : '.lf-se__coverthumb');
    expect(await shown.locator('img').getAttribute('src') === target, 'Overview does not show the new cover');
    if (work) expect((await shown.innerText()).includes('Cover'), 'the first picture on Overview is not marked as the cover');
    expect(!(await p.locator('#se-panel-overview .lf-sc__row, #se-panel-overview input[type=file][accept^="image/jpeg"]').count()), 'Overview still has the gallery');
    await overview.getByRole('button', { name: work ? 'Add photos or video' : 'Change in Showcase' }).click();
    await p.waitForURL((u) => u.searchParams.get('tab') === 'showcase');

    // 다른 탭이 먼저 표지를 바꿨다 → 이 탭의 Set as cover는 쓰지 않고 알린다 (COVER_CHANGED)
    const other = await b.newContext({ storageState: await p.context().storageState(), viewport: { width: 1440, height: 900 } });
    const q = await other.newPage();
    await q.goto(`${editor}?tab=showcase`, { waitUntil: 'networkidle' }); await q.waitForSelector('html[data-hydrated]', { state: 'attached' });
    await q.locator('#se-panel-showcase .lf-sc__row').nth(0).locator('.lf-sc__pick').click();
    await q.locator('#se-panel-showcase').getByRole('button', { name: 'Set as cover' }).click();
    await q.getByText('Cover updated').first().waitFor({ timeout: 8000 });
    await other.close();
    await rows.nth(2).locator('.lf-sc__pick').click(); // 이 탭은 아직 2번 줄이 표지라고 본다
    await panel.getByRole('button', { name: 'Set as cover' }).click();
    await p.getByText('The cover was changed somewhere else. Check the new cover and choose again.').first().waitFor({ timeout: 8000 });
    await p.waitForFunction(() => document.querySelectorAll('#se-panel-showcase .lf-sc__row')[0]?.hasAttribute('data-cover'), null, { timeout: 8000 });
    expect(await coverAt() === 0, 'a stale tab overwrote the cover chosen in another tab');

    // 표지 빼기: 다음 표지를 이름으로 묻고(Photo 2), 취소하면 그대로, 빼면 그 사진이 표지
    await rows.nth(0).locator('.lf-sc__pick').click();
    await panel.getByTestId('sc-more').click(); await p.getByRole('menuitem', { name: 'Remove from this work' }).click();
    const ask = p.getByRole('dialog', { name: 'Remove the cover?' });
    await ask.getByText('Photo 2 becomes the cover.').waitFor({ timeout: 5000 });
    await shot(p, 'remove-cover');
    await ask.getByRole('button', { name: 'Cancel' }).click(); await ask.waitFor({ state: 'detached' });
    expect(await rows.count() === 3, 'Cancel removed the cover');
    const next = await src(1);
    await panel.getByTestId('sc-more').click(); await p.getByRole('menuitem', { name: 'Remove from this work' }).click();
    await ask.getByRole('button', { name: 'Remove', exact: true }).click();
    await p.getByText('Photo removed').first().waitFor({ timeout: 8000 });
    await p.waitForFunction(() => document.querySelectorAll('#se-panel-showcase .lf-sc__row').length === 2, null, { timeout: 8000 });
    expect(await coverAt() === 0 && await src(0) === next, 'the photo the dialog named did not become the cover');

    // 3D 모델 구역 (D31): 사진 구역 목록에는 모델 줄이 없다 → 구역을 3D 모델로 옮겨 올린다. 변환 중에도 다른 탭으로 가고 사진을 더할 수 있다 (A4)
    // → 준비되면 지금 각도로 표지 (렌더 · 버전 그대로). 사진 구역으로 돌아오면 렌더가 목록에 들어와 있다
    expect(await panel.locator('.lf-sc__row[data-kind=model]').count() === 0 && await panel.getByRole('button', { name: 'Add 3D model' }).count() === 0, 'the photo section still lists the model or offers Add 3D model');
    await p.getByRole('tablist', { name: 'Work sections' }).getByRole('tab', { name: /^3D model/ }).click();
    await panel.getByText('No 3D model yet').waitFor({ timeout: 5000 });
    await panel.getByText('Add 3D model', { exact: true }).waitFor();
    await p.setInputFiles('input[name=model]', model);
    await panel.getByRole('button', { name: 'Upload', exact: true }).click();
    await panel.getByRole('heading', { name: /^3D model · v1/ }).waitFor({ timeout: 15000 });
    await editorTab(p, 'Links'); await editorTab(p, 'Showcase');
    expect(!(await p.locator('#se-panel-overview textarea[name=description]').isDisabled()), 'the form is locked while converting');
    await p.getByRole('tablist', { name: 'Work sections' }).getByRole('tab', { name: /^3D model/ }).click();
    await panel.getByTestId('dr-view').waitFor({ timeout: 60000 });
    await p.locator('.lf-mp__bar').waitFor({ timeout: 60000 });
    expect(await panel.locator('select[aria-label=Version] option').count() === 1, 'the model has more than one version before the picture');
    await shot(p, 'model');
    // 사진 모드가 켜져 있으면 '이 각도를 표지로 바로 쓰기'는 ⋯ 안에, 꺼져 있으면 옛 단추 그대로
    if (await panel.getByTestId('model-more').count()) { await panel.getByTestId('model-more').click(); await p.getByRole('menuitem', { name: 'Use this view as cover' }).click(); }
    else await panel.getByRole('button', { name: 'Use this view as cover' }).click();
    await p.getByText('Saved as the cover').first().waitFor({ timeout: 15000 });
    await p.getByRole('tablist', { name: 'Work sections' }).getByRole('tab', { name: /^Photos/ }).click();
    const render = panel.locator('.lf-sc__row[data-kind=render]');
    await render.waitFor({ timeout: 8000 });
    expect(await render.getAttribute('data-cover') === 'true', 'the picture from the 3D view did not become the cover');
    expect(await render.locator('.lf-sc__kind', { hasText: '3D render' }).count() === 1 && await rows.nth(0).locator('.lf-sc__kind', { hasText: 'Photo' }).count() === 1, 'photos and renders are not labelled apart');
    expect(await panel.getByTestId('sc-to-model').count() === 1, 'the photo section has no card that leads to the 3D model');
    await p.getByRole('tablist', { name: 'Work sections' }).getByRole('tab', { name: /^3D model/ }).click();
    await panel.locator('select[aria-label=Version]').waitFor({ timeout: 8000 });
    const versions = await panel.locator('select[aria-label=Version] option').allInnerTexts();
    expect(versions.length === 1 && versions[0].startsWith('v1'), `making a cover changed the model version: ${versions.join(', ')}`);
    await shot(p, 'render');
  },
};
