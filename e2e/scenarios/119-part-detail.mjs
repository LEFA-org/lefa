// 부품 자세히 보기 (D8 · PI01 PIM01 PI03 PIM02 PI05): 작품의 부품 목록에 부품 그림 → 줄을 누르면 자세히 보기 → 큰 그림 · 색 · 지금 가장 싼 값 · 가장 싼 판매자(국가) · 이 작품에서의 쓰임(3D에서 보기).
// 시세 · 판매자는 fake라 밖에 묻지 않는다. BrickLink 그림 서버는 가로채서 한 색은 그림을, 다른 색은 404를 준다(색 네모로 돌아가는지). 방문자에게는 가격 대신 로그인 안내, axe(라이트 · 다크), 휴대폰 390px
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { editorTab, publishProject } from '../lib.mjs';

// 3004 빨강(4) 둘 · 3004 파랑(1) 하나 · 3022 빨강 하나
const LDR = ['0 Part detail', '0 Name: part-detail.ldr', '0 Author: e2e', '',
  '1 4 0 0 0 1 0 0 0 1 0 0 0 1 3004.dat', '1 4 40 0 0 1 0 0 0 1 0 0 0 1 3004.dat', '1 1 80 0 0 1 0 0 0 1 0 0 0 1 3004.dat', '1 4 0 -24 0 1 0 0 0 1 0 0 0 1 3022.dat', ''].join('\n');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

export default {
  name: 'a work’s parts list shows part pictures and opens a part page with the cheapest price, the cheapest sellers by country and where it is in the work',
  tags: ['parts', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect }) {
    const problems = [];
    const file = join(mkdtempSync(join(tmpdir(), 'lefa-e2e-pd-')), 'part-detail.ldr'); writeFileSync(file, LDR);
    // BrickLink 그림 서버: 빨강(5)은 그림, 파랑(7)은 없음 — 밖에 나가지 않는다
    const pictures = (ctx) => ctx.route('https://img.bricklink.com/**', (r) => (/\/PN\/7\//.test(r.request().url()) ? r.fulfill({ status: 404, body: 'no' }) : r.fulfill({ status: 200, contentType: 'image/png', body: PNG })));
    const noPictures = process.env.E2E_PART_IMAGES === 'none'; // 제공처를 none으로 돌린 모습: 그림 대신 색 네모, 출처 표기도 없다
    await pictures(p.context());
    await p.goto(`${base}/studio/projects/new`);
    await p.fill('input[name=title]', 'E2E Part Detail'); await p.selectOption('select[name=category]', 'Vehicles');
    await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/), p.getByRole('button', { name: 'Create work' }).click()]);
    const editor = p.url().split('?')[0]; const id = editor.split('/').pop();
    await editorTab(p, 'Showcase');
    await p.setInputFiles('input[name=model]', file); await p.getByRole('button', { name: 'Upload' }).click();
    await p.getByText('Ready', { exact: true }).waitFor({ timeout: 30000 });
    await publishProject(p);

    // 1. 부품 목록: 그림이 있는 줄은 그림, 그림 서버에 없는 색은 예전의 색 네모
    const open = `${base}/projects/${id}?tab=parts`; await p.waitForTimeout(800); // 공개 직후의 화면 이동이 끝나기를
    await p.goto(open, { waitUntil: 'networkidle' }).catch(async () => { await p.waitForTimeout(1500); await p.goto(open, { waitUntil: 'networkidle' }); }); await p.waitForSelector('html[data-hydrated]', { state: 'attached' });
    const table = p.locator('.lf-ptable table');
    const red = table.locator('tbody tr', { hasText: 'Red' }).filter({ hasText: '3004' }).first(); const blue = table.locator('tbody tr', { hasText: 'Blue' }).first();
    if (noPictures) {
      expect(await table.locator('.lf-ptable__tile--img').count() === 0, 'a picture is shown although the provider is none');
      expect(await p.getByText('Picture source').count() === 0, 'a picture source is shown without pictures');
      await red.getByRole('link', { name: 'Brick 1 x 2', exact: true }).click(); await p.waitForURL(new RegExp(`/parts/3004\\?color=4&work=${id}`));
      expect(await p.locator('.lf-pd__image img').count() === 0 && await p.locator('.lf-pd__image').getAttribute('data-missing') !== null, 'the part page shows a picture although the provider is none');
      return;
    }
    expect(await p.locator('.lf-ptable__credit').getByRole('link', { name: 'BrickLink' }).count() === 1, 'the parts list does not name where the pictures come from');
    await red.locator('.lf-ptable__tile--img img').waitFor({ timeout: 8000 });
    expect((await red.locator('.lf-ptable__tile--img img').getAttribute('src')) === 'https://img.bricklink.com/ItemImage/PN/5/3004.png', 'the red 3004 row has no BrickLink picture address');
    await p.waitForFunction(() => document.querySelectorAll('.lf-ptable tbody tr').length > 0);
    await blue.locator('.lf-ptable__tile').first().waitFor();
    for (let i = 0; i < 20 && (await blue.locator('.lf-ptable__tile--img').count()); i++) await p.waitForTimeout(150); // 404가 나면 색 네모로 돌아온다
    expect(await blue.locator('.lf-ptable__tile--img').count() === 0, 'a colour BrickLink has no picture for did not fall back to the colour square');

    // 2. 줄을 누르면 자세히 보기 (이름 링크 · 줄의 빈 곳 모두)
    await red.getByRole('link', { name: 'Brick 1 x 2', exact: true }).click();
    await p.waitForURL(new RegExp(`/parts/3004\\?color=4&work=${id}`));
    await p.getByRole('heading', { level: 1, name: 'Brick 1 x 2' }).waitFor({ timeout: 8000 });
    expect(await p.locator('.lf-pd__image img').getAttribute('src') === 'https://img.bricklink.com/ItemImage/PN/5/3004.png', 'the big picture is not the BrickLink picture of this colour');
    const credit = p.locator('.lf-pd__credit'); await credit.waitFor();
    expect(/Picture source/.test(await credit.innerText()) && (await credit.getByRole('link', { name: 'View the original' }).getAttribute('href'))?.includes('catalogitem.page?P=3004&idColor=5'), 'the part page does not credit the picture and link to the original');
    await p.goBack(); await p.waitForURL(/tab=parts/);
    await table.locator('tbody tr', { hasText: 'Red' }).filter({ hasText: '3004' }).first().locator('td.lf-ptable__id').click();
    await p.waitForURL(new RegExp(`/parts/3004\\?color=4&work=${id}`));

    // 3. 가장 싼 값 · 가장 싼 판매자 (국가 · 가게 · 수량 · 값, 싼 순서)
    const price = p.getByRole('region', { name: 'Cheapest now' }); await price.waitFor();
    expect(/\d/.test(await price.locator('.lf-pd__price').innerText()), 'the cheapest price has no number');
    expect(/\d[\d,]* lots for sale/.test((await price.innerText()).replace(/\n/g, ' ')) || /lots for sale/.test(await price.innerText()), 'the price card has no lot count');
    const sellers = p.getByRole('region', { name: 'Cheapest sellers' }); const items = sellers.getByRole('listitem');
    // 배송 가능 장소의 기본값은 내 나라(프로필의 나라 · 언어)다 — 나라를 모르면 어디든. 어느 쪽이든 고른 값과 목록이 맞아야 한다
    const shipSel = sellers.getByLabel('Ships to'); const def = await shipSel.inputValue();
    expect(def === 'KR' || def === 'ANY', `unexpected default ship-to place: ${def}`);
    expect((def === 'KR') === !/United States|Australia/.test(await sellers.locator('ol').innerText()), 'the default ship-to place does not match the sellers listed');
    await shipSel.selectOption('ANY'); await p.waitForURL(/ship=ANY/);
    await p.waitForFunction(() => document.querySelectorAll('section[aria-label="Cheapest sellers"] ol li').length === 5, null, { timeout: 8000 });
    expect(await items.count() === 5, `expected five sellers, saw ${await items.count()}`);
    expect(/Cheapest/.test(await items.first().innerText()), 'the first seller is not marked cheapest');
    const unit = async () => (await sellers.locator('.lf-pd__lotprice').allInnerTexts()).map((s) => Number(s.replace(/[^0-9.]/g, '')));
    const u0 = await unit(); expect(u0.every((n, i) => !i || n >= u0[i - 1]), `sellers are not cheapest first: ${u0.join(', ')}`);
    expect(/Japan|South Korea|Germany|United States|Australia/.test(await sellers.innerText()), 'sellers show no country names');
    // 배송지: 한국으로 거르면 멀리 있는 곳은 빠진다 · 중고
    await sellers.getByLabel('Ships to').selectOption('KR'); await p.waitForURL(/ship=KR/);
    await p.waitForFunction(() => { const t = document.querySelector('section[aria-label="Cheapest sellers"] ol')?.textContent ?? ''; return t.length > 0 && !/United States|Australia/.test(t); }, null, { timeout: 8000 })
      .catch(() => { throw new Error('a seller that does not ship to Korea is still listed'); });
    await price.getByRole('button', { name: 'Used' }).click(); await p.waitForURL(/cond=U/);
    expect(await price.getByRole('button', { name: 'Used' }).getAttribute('aria-pressed') === 'true', 'Used is not pressed');

    // 4. 이 작품에서: 색 칩으로 색을 바꾸고, 3D에서 보기
    const where = p.getByRole('region', { name: 'Where it is in this build' });
    expect(/2 pieces/.test(await where.innerText()), `the work uses two red 3004: ${await where.innerText()}`);
    await p.getByRole('link', { name: 'Blue' }).click(); await p.waitForURL(/color=1/);
    expect(await p.getByRole('link', { name: 'Blue' }).getAttribute('aria-current') === 'true', 'the Blue chip is not current');
    expect(/1 piece/.test(await p.getByRole('region', { name: 'Where it is in this build' }).innerText()), 'the blue 3004 count is not 1');
    await p.locator('.lf-pd__image').waitFor();
    await p.getByRole('link', { name: 'Show in 3D' }).click(); await p.waitForURL(new RegExp(`/projects/${id}\\?tab=3d.*part=`), { timeout: 10000 });

    // 5. 방문자: 가격 대신 로그인 안내 (호출 한도를 방문자가 쓰지 못한다)
    const v = await b.newContext({ viewport: { width: 1440, height: 900 } }); await pictures(v); const q = await v.newPage();
    try {
      await q.goto(`${base}/parts/3004?color=4&work=${id}`, { waitUntil: 'networkidle' });
      await q.getByText('Log in to see prices', { exact: true }).waitFor({ timeout: 8000 });
      expect(await q.getByRole('region', { name: 'Cheapest sellers' }).count() === 0, 'a visitor sees sellers');
      expect(await q.locator('.lf-pd__image img').count() === 1, 'a visitor does not see the picture');
    } finally { await v.close(); }

    // 6. axe (라이트 · 다크) · 휴대폰
    for (const theme of ['light', 'dark']) {
      const ctx = await b.newContext({ storageState: await p.context().storageState(), viewport: { width: 1440, height: 900 } }); await pictures(ctx);
      await ctx.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
      const w = await ctx.newPage();
      await w.goto(`${base}/parts/3004?color=4&work=${id}`, { waitUntil: 'networkidle' }); await w.getByRole('region', { name: 'Cheapest sellers' }).waitFor({ timeout: 8000 });
      await w.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
      const r = await new AxeBuilder({ page: w }).withTags(['wcag2a', 'wcag2aa']).include('.lf-pd').analyze();
      for (const x of r.violations.filter((n) => n.impact === 'serious' || n.impact === 'critical')) problems.push(`${theme}: ${x.id} × ${x.nodes.length} — ${x.nodes[0]?.html?.slice(0, 120)}`);
      await ctx.close();
    }
    const m = await b.newContext({ storageState: await p.context().storageState(), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); await pictures(m);
    try {
      const w = await m.newPage();
      await w.goto(`${base}/parts/3004?color=4&work=${id}`, { waitUntil: 'networkidle' }); await w.getByRole('region', { name: 'Cheapest sellers' }).waitFor({ timeout: 8000 });
      expect(await w.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the part page scrolls sideways on a phone');
      for (const loc of [w.getByRole('region', { name: 'Cheapest now' }).getByRole('button', { name: 'Used' }), w.getByLabel('Ships to'), w.getByRole('link', { name: 'Show in 3D' })]) {
        const box = await loc.boundingBox(); expect(box && box.height >= 24 && box.x >= 0 && box.x + box.width <= 390, 'a control is too small or off the phone screen');
      }
      await w.goto(`${base}/projects/${id}?tab=parts`, { waitUntil: 'networkidle' });
      expect(await w.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the parts list scrolls sideways on a phone');
    } finally { await m.close(); }
    expect(!problems.length, `axe: ${problems.join('; ')}`);
  },
};
