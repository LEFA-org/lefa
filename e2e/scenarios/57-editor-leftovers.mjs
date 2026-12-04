// S1 남은 것 (WE04 · WE06 · WEM02 · IMP-02): Links 탭에서 줄을 바로 고치고(https만 — 칸을 떠나면 알려 주고, 저장 막대가 고칠 수를 센다) 손잡이 · 키보드로 순서를 바꿔 한 번에 저장 →
// 저장이 실패하면(서버가 줄을 거절 · 연결이 끊김) 고치던 값은 그대로, 무엇을 고칠지와 다시 해 보기 → 갤러리에 동영상(WebM)을 올리면 포스터가 생기고 표지는 되지 않으며
// 키보드로 순서를 바꾼다 → 공개 페이지는 포스터로 보여 주고 스스로 틀지 않으며, 파일은 이어 받기(Range)가 된다 → 휴대폰 390px: 저장 막대 · 공개 막대가 화면 아래에 붙는다 → axe
import { fileURLToPath } from 'node:url';
import { AxeBuilder } from '@axe-core/playwright';
import { editorTab, expect, publishProject } from '../lib.mjs';
const photo = fileURLToPath(new URL('../../apps/worker/seed/photos/00.jpg', import.meta.url));
const video = fileURLToPath(new URL('../../apps/api/test/fixtures/media/turn-9x16.webm', import.meta.url));
export default {
  name: 'the Links tab edits rows in place and keeps them when a save fails, gallery videos get a poster and never autoplay, and phone save bars stick',
  tags: ['studio', 'links', 'video', 'mobile', 'a11y'],
  async run({ p, b, base, artifacts }) {
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/57-${n}.png`, fullPage: true }); };
    const stamp = Date.now().toString(36);
    await p.goto(`${base}/studio/projects/new`);
    await p.fill('input[name=title]', `E2E Leftovers ${stamp}`); await p.selectOption('select[name=category]', 'Vehicles');
    await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/), p.getByRole('button', { name: 'Create work' }).click()]);
    const editor = p.url().split('?')[0]; const id = editor.split('/').pop();
    await p.setInputFiles('input[type=file][accept^="image/jpeg"][multiple]', photo);
    await p.locator('#se-panel-overview figure.lf-se__shot').first().waitFor({ timeout: 10000 });

    // ── Links (WE04): 빈 상태에서 줄을 더하고 그 자리에서 고친다
    await editorTab(p, 'Links');
    const links = p.getByRole('region', { name: 'Sales and download links' });
    const bar = p.locator('.lf-se__savebar');
    await links.getByRole('button', { name: 'Add a link' }).click();
    const rows = links.getByRole('list', { name: 'Your links' }).locator(':scope > li');
    const row = (n) => rows.nth(n);
    await row(0).getByLabel('Name').fill('Instructions on Rebrickable');
    await row(0).getByLabel('Link').fill('rebrickable.com/mocs/MOC-57/');
    await row(0).getByLabel('Sale status').selectOption({ label: 'Free' });
    await links.getByRole('button', { name: 'Add link' }).first().click();
    await row(1).getByLabel('Name').fill('Shop');
    await row(1).getByLabel('Link').fill('http://my-shop.example.org/elephant');
    await row(1).getByLabel('Name').focus(); // 칸을 떠나면 바로 알려 준다
    await row(1).getByText('Links need to start with https://.').waitFor({ timeout: 5000 });
    expect(await row(1).getAttribute('data-invalid') === 'true', 'the wrong row is not marked');
    await bar.getByText('Unsaved changes · Links · 1 link needs fixing').waitFor({ timeout: 5000 });
    expect(await p.getByRole('tablist', { name: 'Work sections' }).getByRole('tab', { name: 'Links · Needs attention' }).count() === 1, 'the Links tab is not marked while a link needs fixing');
    // 틀린 줄이 있으면 저장하지 않고 그 칸으로
    await bar.getByRole('button', { name: 'Save changes' }).click();
    await p.waitForFunction(() => document.activeElement?.getAttribute('data-link-url')?.startsWith('new-'), null, { timeout: 5000 });
    expect(await row(1).getByLabel('Link').inputValue() === 'http://my-shop.example.org/elephant', 'the wrong link was cleared');
    await row(1).getByLabel('Link').fill('https://my-shop.example.org/elephant');
    await row(1).getByLabel('Sale status').selectOption({ label: 'Paid' });
    // 순서: 손잡이에 포커스하고 ↑ (WE04의 끌기 손잡이 = 키보드로도)
    await row(1).getByRole('button', { name: 'Move Shop', exact: true }).focus();
    await p.keyboard.press('ArrowUp');
    expect(await row(0).getByLabel('Name').inputValue() === 'Shop', 'the arrow key did not move the row up');
    // 미리보기는 저장 전의 줄로 (WE04 How it looks on your work page)
    await p.getByRole('region', { name: 'How it looks on your work page' }).getByText('Instructions on Rebrickable').waitFor();
    await shot(p, 'links-edit');

    // ── WE06: 서버가 한 줄을 거절한다 → 아무것도 바뀌지 않고, 고치던 값은 그대로 · 무엇을 고칠지
    await p.route('**/api/rpc/external-links/saveExternalLinks', (route) => route.continue({ postData: route.request().postData().replace('https://my-shop.example.org', 'http://my-shop.example.org') }));
    await bar.getByRole('button', { name: 'Save changes' }).click();
    const fail = p.getByRole('alert').filter({ hasText: 'Couldn’t save your links' });
    await fail.waitFor({ timeout: 8000 });
    await fail.getByText('“Shop”: Links need to start with https://. Fix it and save again. Your other links are unchanged.').waitFor();
    expect(await row(0).getByLabel('Link').inputValue() === 'https://my-shop.example.org/elephant' && await rows.count() === 2, 'the failed save lost the typed rows');
    await bar.getByText('Couldn’t save').waitFor();
    await fail.getByRole('button', { name: 'Fix the link' }).click();
    expect(await p.evaluate(() => document.activeElement?.getAttribute('data-link-url')) !== null, 'Fix the link did not move to the link');
    await shot(p, 'links-fail');
    await p.unroute('**/api/rpc/external-links/saveExternalLinks');
    // 서버 오류(500과 같은 봉투) → 다시 해 보기
    await p.route('**/api/rpc/external-links/saveExternalLinks', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ json: { error: 'Something went wrong.' } }) }));
    await bar.getByRole('button', { name: 'Retry' }).click();
    const offline = p.getByRole('alert').filter({ hasText: 'Couldn’t save your changes' });
    await offline.getByText('Check your connection and try again. Your edits are still here.').waitFor({ timeout: 10000 });
    expect(await rows.count() === 2 && await row(1).getByLabel('Name').inputValue() === 'Instructions on Rebrickable', 'the offline save lost the rows');
    await p.unroute('**/api/rpc/external-links/saveExternalLinks');
    await offline.getByRole('button', { name: 'Try again' }).click();
    await p.getByText('Changes saved').waitFor({ timeout: 8000 });
    await p.waitForFunction(() => !document.querySelector('.lf-se__savebar:not([data-idle])'), null, { timeout: 5000 });
    await p.reload();
    expect(await row(0).getByLabel('Name').inputValue() === 'Shop' && await row(1).getByLabel('Link').inputValue() === 'https://rebrickable.com/mocs/MOC-57/', 'the saved order or address is wrong after reload');
    expect(await row(0).getByLabel('Sale status').inputValue() === 'paid:available', 'the sale status was not saved');

    // ── 갤러리 동영상 (IMP-02): 포스터 · 길이, 표지가 되지 않는다, 키보드로 순서
    await editorTab(p, 'Overview');
    await p.setInputFiles('input[type=file][accept*="video/webm"]', video);
    await p.getByText('Video added').waitFor({ timeout: 20000 });
    const shots = p.locator('#se-panel-overview figure.lf-se__shot');
    await shots.nth(1).and(p.locator('[data-kind=video]')).waitFor({ timeout: 8000 });
    const clip = shots.nth(1);
    expect(await clip.locator('img').count() === 1, 'the video has no poster in the gallery');
    expect(!(await clip.getByRole('button', { name: 'Make cover' }).count()), 'a video can be made the cover');
    const earlier = clip.getByRole('button', { name: 'Move video 2 earlier' });
    await earlier.focus();
    await p.waitForFunction(() => getComputedStyle(document.activeElement.closest('.lf-photo__order')).opacity === '1', null, { timeout: 3000 }).catch(() => { throw new Error('the order buttons stay invisible when focused'); });
    await p.keyboard.press('Enter');
    await p.getByText('Order saved').waitFor({ timeout: 8000 });
    await shots.nth(0).and(p.locator('[data-kind=video]')).waitFor({ timeout: 8000 });
    await shot(p, 'gallery');

    // ── 공개 페이지: 포스터로 보이고, 열어도 스스로 틀지 않는다. 파일은 이어 받기(206)
    await publishProject(p);
    const guest = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const g = await guest.newPage();
    await g.goto(`${base}/projects/${id}?tab=gallery`, { waitUntil: 'networkidle' });
    const open = g.getByRole('button', { name: 'Open video' });
    await open.waitFor({ timeout: 8000 });
    expect(/\/files\/media\/.+\.jpg$/.test(await open.locator('img').getAttribute('src')), 'the public gallery does not show the video poster');
    await open.click();
    const player = g.locator('.lf-lightbox video');
    await player.waitFor({ timeout: 5000 });
    await g.waitForTimeout(800);
    expect(await player.evaluate((v) => v.paused && !v.autoplay && !!v.poster && v.controls), 'the opened video plays by itself or has no poster/controls');
    const src = new URL(await player.getAttribute('src'), base).toString();
    const part = await g.request.get(src, { headers: { range: 'bytes=0-99' } });
    expect(part.status() === 206 && part.headers()['content-range']?.startsWith('bytes 0-99/'), `the video does not answer byte ranges: ${part.status()}`);
    await g.keyboard.press('Escape');
    await shot(g, 'public-gallery');

    // ── axe: Links 탭(줄 · 실패 상태 없이) · 공개 갤러리
    const problems = [];
    const scan = async (page, where) => { const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) problems.push(`${where}: ${v.id} × ${v.nodes.length} — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`); };
    await p.goto(`${editor}?tab=links`, { waitUntil: 'networkidle' });
    await scan(p, 'editor links');
    await p.goto(`${editor}`, { waitUntil: 'networkidle' });
    await scan(p, 'editor overview');
    await scan(g, 'public gallery');
    await guest.close();

    // ── 휴대폰 390px (WEM02 · WEM01): Links는 늘 아래에 "Save links", Publish는 공개 막대가 화면 아래에 붙는다 (sticky)
    const phone = await b.newContext({ storageState: await p.context().storageState(), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = await phone.newPage();
    const stuck = (sel) => m.evaluate((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r ? Math.round(innerHeight - r.bottom) : null; }, sel);
    await m.goto(`${editor}?tab=links`, { waitUntil: 'networkidle' });
    await m.waitForSelector('html[data-hydrated]', { state: 'attached' });
    const save = m.locator('.lf-se__savebar').getByRole('button', { name: 'Save links' });
    await save.waitFor({ timeout: 8000 });
    expect(await save.isDisabled(), 'Save links is enabled with nothing to save');
    expect(await stuck('.lf-se__savebar') === 0, `the phone save bar is not at the bottom of the screen (${await stuck('.lf-se__savebar')}px)`);
    await m.locator('#se-panel-links li').first().getByLabel('Name').fill('Shop (phone)');
    expect(!(await save.isDisabled()), 'Save links stays disabled after an edit');
    await scan(m, 'phone links');
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 1, `the Links tab is ${over}px wider than a phone`);
    await shot(m, 'phone-links');
    await save.tap();
    await m.getByText('Changes saved').waitFor({ timeout: 8000 });
    await m.goto(`${editor}?tab=publish`, { waitUntil: 'networkidle' });
    await m.waitForSelector('html[data-hydrated]', { state: 'attached' });
    await m.getByRole('button', { name: 'Unpublish…' }).waitFor({ timeout: 8000 });
    expect(await stuck('.lf-se__publishbar') === 0, `the phone publish bar is not at the bottom of the screen (${await stuck('.lf-se__publishbar')}px)`);
    expect(!(await m.locator('.lf-se__savebar').count()), 'the Publish tab shows an empty save bar on a phone');
    await shot(m, 'phone-publish');
    await phone.close();
    expect(!problems.length, `accessibility problems:\n${problems.join('\n')}`);
  },
};
