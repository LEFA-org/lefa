// 편집기 탭 (S1 · D1): Overview · Showcase · Parts · Links · Publish를 눌러서 · 화살표로 오가고, 주소의 ?tab=이 따라간다 →
// 새로 고침 · 뒤로 가기도 그 탭 → 탭을 바꿔도 고치던 칸이 남고 그 탭에 점이 붙는다 → 공개 전 점검이 남으면 Publish 탭에 표시 →
// Showcase의 천천히 돌기: 공개 페이지 3D가 돌고(동작 줄이기면 가만히), 만지면 멈추고, 끄면 단추도 없다 → 사이드바 Portfolio · Analytics → 휴대폰 390px
import { createWork, editorTab, saveWork } from '../lib.mjs';
export default {
  name: 'the project editor is split into tabs that keep the URL, the form and the attention marks, and Showcase sets auto-rotate',
  tags: ['studio', 'tabs', '3d', 'mobile'],
  async run({ p, b, base, model, expect, artifacts }) {
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/48-${n}.png`, fullPage: true }); };
    const tabs = p.getByRole('tablist', { name: 'Work sections' });
    const selected = async () => (await tabs.getByRole('tab', { selected: true }).innerText()).trim();
    const param = () => new URL(p.url()).searchParams.get('tab');

    // 새 작품은 사진·3D(Showcase) 탭에 내린다 (Studio IA v2). 처음 탭(Overview)은 주소에 적지 않는다
    const { url: editor, id } = await createWork(p, { base, title: 'E2E Tabs' });
    expect((await selected()).startsWith('Photos') && param() === 'showcase', `a new work does not land on Photos (?tab=${param()})`);
    await editorTab(p, 'Overview');
    expect((await selected()).startsWith('Overview') && param() === null, `Overview set ?tab=${param()}`);
    const journal = process.env.E2E_CREATOR_SPACE !== '0'; // 창작자 공간이 켜지면 3D 모델 뒤에 스토리 · 제작 일지 탭이 더 있다
    expect(await tabs.getByRole('tab').count() === (journal ? 9 : 7), 'the editor does not have its tabs (Overview · Photos · 3D model · Story · Build journal · Log & posts · Parts · Links · Publish)');
    // 표지가 없다 → Publish 탭에 할 일 표시
    expect(await tabs.getByRole('tab', { name: 'Publish · Needs attention' }).count() === 1, 'the Publish tab is not marked while the checklist is incomplete');

    // 누르기: 주소가 따라가고 다른 패널은 숨는다. 고치던 칸은 남고 그 탭에 점
    await p.locator('textarea[name=description]').fill('Typed before switching tabs');
    await editorTab(p, 'Showcase');
    expect(param() === 'showcase', `clicking Showcase set ?tab=${param()}`);
    expect(!(await p.locator('textarea[name=description]').isVisible()), 'the Overview panel is still showing');
    // 작업실(journal)은 저절로 저장해 탭의 점 · 저장 막대가 없다
    if (!journal) {
      expect(await tabs.getByRole('tab', { name: 'Overview · Unsaved changes' }).count() === 1, 'the Overview tab does not show its unsaved change');
      await p.getByRole('region', { name: 'Unsaved changes' }).waitFor({ timeout: 5000 });
    }
    await editorTab(p, 'Overview');
    expect(await p.locator('textarea[name=description]').inputValue() === 'Typed before switching tabs', 'switching tabs lost the typed description');
    await saveWork(p);
    expect(await tabs.getByRole('tab', { name: 'Overview', exact: true }).count() === 1, 'the Overview tab is still marked after saving');

    if (journal) {
      // 작업실: 제목을 비우고 다른 탭으로 가도 저장하지 않고, 어느 탭에서나 까닭을 알린다
      await p.locator('input[name=title]').fill('');
      await editorTab(p, 'Links');
      await p.getByTestId('work-save-failed').getByText('Give your project a title.').waitFor({ timeout: 8000 });
      await editorTab(p, 'Overview');
      await p.reload(); await p.locator('input[name=title]').waitFor({ state: 'visible', timeout: 8000 });
      await p.locator('input[name=title]').fill('E2E Tabs');
      await saveWork(p);
    } else {
      // 다른 탭에서 저장하는데 제목이 비었다 → Overview로 돌아가 그 칸을 보여 준다 (숨은 칸은 브라우저 안내를 띄우지 못한다)
      await editorTab(p, 'Links');
      await p.evaluate(() => { const i = document.querySelector('input[name=title]'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); });
      await p.getByRole('button', { name: 'Save changes' }).click();
      await p.waitForURL((u) => !u.searchParams.has('tab'));
      await p.locator('input[name=title]').waitFor({ state: 'visible', timeout: 5000 });
      await p.getByRole('button', { name: 'Discard' }).click();
      await p.waitForFunction(() => document.querySelector('input[name=title]')?.value === 'E2E Tabs', null, { timeout: 5000 });
    }

    // 키보드: → · End · Home (고르면 바로 열린다)
    await tabs.getByRole('tab', { selected: true }).focus();
    await p.keyboard.press('ArrowRight');
    await p.waitForURL((u) => u.searchParams.get('tab') === 'showcase');
    await p.keyboard.press('ArrowRight'); // 사진 → 3D 모델 (같은 ?tab=showcase, section만 다르다)
    await p.waitForURL((u) => u.searchParams.get('section') === 'model');
    if (journal) {
      // 3D 모델 → 스토리: 다른 화면으로 가는 탭이라 화살표로는 초점만 옮긴다 (Enter · 누르기로 연다)
      await p.keyboard.press('ArrowRight');
      expect(await p.evaluate(() => document.activeElement?.getAttribute('id')) === 'se-tab-story', 'the arrow keys did not move the focus to Story');
      await p.waitForTimeout(300);
      expect(new URL(p.url()).pathname === new URL(editor).pathname, `arrowing over Story left the editor (${p.url()})`);
      await p.keyboard.press('ArrowRight'); await p.waitForURL((u) => u.searchParams.get('tab') === 'journal'); // → 제작 일지
    }
    await p.keyboard.press('ArrowRight'); // → 기록·게시물 (?tab=feed)
    await p.waitForURL((u) => u.searchParams.get('tab') === 'feed');
    await p.keyboard.press('ArrowRight');
    await p.waitForURL((u) => u.searchParams.get('tab') === 'parts');
    await tabs.getByRole('tab', { name: 'Parts', selected: true }).waitFor({ timeout: 5000 });
    expect(await p.evaluate(() => document.activeElement?.getAttribute('id')) === 'se-tab-parts', 'the arrow keys did not move the focus to Parts');
    await p.locator('#se-panel-parts').getByText('Upload a 3D model in Showcase to get a parts list.').waitFor();
    await p.keyboard.press('End');
    await p.waitForURL((u) => u.searchParams.get('tab') === 'publish');
    await p.getByRole('list', { name: 'Before you publish' }).waitFor();
    await p.keyboard.press('Home');
    await p.waitForURL((u) => !u.searchParams.has('tab'));

    // 뒤로 가기 → 앞의 탭, 새로 고침 → 그 탭 그대로
    await editorTab(p, 'Links');
    await p.getByRole('region', { name: 'Sales and download links' }).waitFor();
    await editorTab(p, 'Publish');
    await p.goBack();
    await p.waitForURL((u) => u.searchParams.get('tab') === 'links');
    await p.getByRole('region', { name: 'Sales and download links' }).waitFor({ timeout: 5000 });
    expect((await selected()) === 'Links', `back went to ${await selected()}`);
    await p.reload();
    expect((await selected()) === 'Links' && await p.getByRole('region', { name: 'Sales and download links' }).isVisible(), 'reload lost the tab');
    // 탭 주소를 바로 열어도
    await p.goto(`${editor}?tab=publish`);
    await p.getByRole('radiogroup', { name: 'When you publish' }).waitFor({ timeout: 5000 });

    // Showcase: 모델을 올리고, 천천히 돌기는 처음부터 켜져 있다 (방문자용 3D 표시는 3D 모델을 골랐을 때 보인다)
    await editorTab(p, 'Showcase');
    // D31: 방문자용 3D 표시는 한 카드의 줄들 — 누른 줄만 펼쳐진다
    const rotate = p.getByRole('switch', { name: 'Turn slowly when the view opens' });
    await p.setInputFiles('input[name=model]', model);
    await p.getByRole('button', { name: 'Upload' }).click();
    await p.getByRole('button', { name: 'Use this angle' }).waitFor({ timeout: 60000 });
    await p.getByTestId('dr-rotate').click();
    expect(await rotate.isChecked(), 'auto-rotate is not on by default');
    await p.getByRole('toolbar', { name: 'View' }).getByRole('button', { name: 'Reset view' }).click();
    // 배경 · 빠르기 (D1 WE02)는 저장 막대로
    await p.getByTestId('dr-background').click();
    await p.getByRole('radiogroup', { name: 'Background' }).getByRole('radio', { name: 'Studio dark' }).click();
    if (journal) { // 작업실: 버리기 대신 처음 값으로 다시 고른다
      await saveWork(p);
      await p.getByRole('radiogroup', { name: 'Background' }).getByRole('radio', { name: 'Studio light' }).click();
      await saveWork(p);
    } else {
      await p.getByRole('region', { name: 'Unsaved changes' }).getByText(/Background/).waitFor({ timeout: 5000 });
      await p.getByRole('button', { name: 'Discard' }).click();
    }
    expect(param() === 'showcase', 'the upload moved away from Showcase');
    await shot(p, 'showcase');

    // 공개 페이지(주인이 보는 초안)의 3D: 돈다 → 캔버스를 만지면 멈춘다 → 단추로 다시
    const spinButton = (page) => page.getByRole('button', { name: 'Auto-rotate' });
    await p.goto(`${base}/projects/${id}?tab=3d`, { waitUntil: 'networkidle' });
    await p.waitForSelector('.lf-stage__meta', { timeout: 30000 });
    expect(await spinButton(p).getAttribute('aria-pressed') === 'true', 'the public 3D view does not rotate by default');
    await p.locator('.lf-stage__canvas').scrollIntoViewIfNeeded();
    const box = await p.locator('.lf-stage__canvas').boundingBox();
    await p.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5); await p.mouse.down(); await p.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5); await p.mouse.up();
    expect(await spinButton(p).getAttribute('aria-pressed') === 'false', 'touching the model did not stop the rotation');
    await spinButton(p).click();
    expect(await spinButton(p).getAttribute('aria-pressed') === 'true', 'the button did not start the rotation again');
    // 동작 줄이기: 처음부터 가만히 (단추로는 돌릴 수 있다)
    const calm = await b.newContext({ storageState: await p.context().storageState(), viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const q = await calm.newPage();
    await q.goto(`${base}/projects/${id}?tab=3d`, { waitUntil: 'networkidle' });
    await q.waitForSelector('.lf-stage__meta', { timeout: 30000 });
    expect(await spinButton(q).getAttribute('aria-pressed') === 'false', 'the 3D view rotates for someone who asked for less motion');
    await calm.close();

    // 주인이 끄면 저장 막대 → 저장 → 다시 열어도 꺼져 있고, 공개 3D에는 단추도 돌기도 없다
    await p.goto(`${editor}?tab=showcase`);
    await p.getByTestId('dr-rotate').click();
    await rotate.click({ force: true }); // Ultima의 스위치는 입력이 화면 밖에 있다
    if (!journal) {
      await p.getByRole('region', { name: 'Unsaved changes' }).getByText(/Auto-rotate/).waitFor({ timeout: 5000 });
      expect(await tabs.getByRole('tab', { name: '3D model · Unsaved changes' }).count() === 1, 'the 3D model tab does not show its unsaved change');
    }
    await saveWork(p);
    await p.reload();
    await p.getByTestId('dr-rotate').click();
    expect(!(await rotate.isChecked()), 'auto-rotate came back on after saving it off');
    await p.goto(`${base}/projects/${id}?tab=3d`, { waitUntil: 'networkidle' });
    await p.waitForSelector('.lf-stage__meta', { timeout: 30000 });
    expect(!(await spinButton(p).count()), 'the public 3D view still offers auto-rotate after the owner turned it off');
    await p.getByRole('button', { name: 'Full screen' }).waitFor();

    // 사이드바: Portfolio · Analytics(주소는 /studio/stats) · Media(Media Lab, S2)
    await p.goto(`${base}/studio`, { waitUntil: 'networkidle' });
    const nav = p.getByRole('navigation', { name: 'Studio' });
    expect(await nav.getByRole('link', { name: /^(Portfolio|Artist gallery)/ }).getAttribute('href') === '/studio/portfolio', 'Portfolio does not lead to the portfolio page');
    expect(await nav.getByRole('link', { name: 'Analytics' }).getAttribute('href') === '/studio/stats', 'Analytics does not lead to /studio/stats');
    expect(await nav.getByRole('link', { name: 'Media' }).getAttribute('href') === '/studio/media', 'Media does not lead to /studio/media');
    expect(!(await nav.getByRole('link', { name: /^(Stats|Import|Getting started)/ }).count()), 'the sidebar still has Stats, Import or Getting started');
    expect(await nav.getByRole('link', { name: 'Works' }).getAttribute('href') === '/studio/projects', 'Works does not lead to the list');
    expect(await nav.getByRole('group', { name: 'Community' }).getByRole('link').count() === 3, 'the Community group is not Posts, Feedback and Instruction reports');
    expect(await p.getByRole('link', { name: 'Settings' }).first().getAttribute('href') === '/settings', 'no Settings link at the bottom of the sidebar');

    // 휴대폰 390px: 넘치지 않고, 탭을 눌러 오간다
    const phone = await b.newContext({ storageState: await p.context().storageState(), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = await phone.newPage();
    await m.goto(`${editor}?tab=publish`, { waitUntil: 'networkidle' });
    await m.getByRole('radiogroup', { name: 'When you publish' }).waitFor({ timeout: 8000 });
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 1, `the editor is ${over}px wider than a phone`);
    await m.getByRole('tablist', { name: 'Work sections' }).getByRole('tab', { name: /^Links/ }).tap();
    await m.waitForURL((u) => u.searchParams.get('tab') === 'links');
    await m.getByRole('region', { name: 'Sales and download links' }).waitFor({ timeout: 5000 });
    await shot(m, 'mobile');
    // 휴대폰 사이드바 (SM02): ☰로 여는 서랍 → Works로 가면 닫힌다
    await m.goto(`${base}/studio`, { waitUntil: 'networkidle' });
    expect(!(await m.getByRole('navigation', { name: 'Studio' }).isVisible()), 'the sidebar shows on a phone before opening the menu');
    await m.getByRole('button', { name: 'Studio menu' }).tap();
    await m.getByRole('navigation', { name: 'Studio' }).getByRole('link', { name: 'Works' }).tap();
    await m.waitForURL(/\/studio\/projects$/);
    await m.getByRole('navigation', { name: 'Studio' }).waitFor({ state: 'hidden', timeout: 5000 });
    await phone.close();
  },
};
