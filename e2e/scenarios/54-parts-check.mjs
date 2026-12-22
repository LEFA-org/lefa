// S3 · D3 PT01 ~ PT07 · PTM01 · D32: 편집기 Parts 탭에서 가격 띠(처음 → 계산 → 최신 · 다시 눌러도 이미 최신) · 줄을 펼쳐 부품을 확인 · 바꾸고 · 되돌린다 → 거르기 · 정렬 → 내보내기 대화상자(형식 · 확인 안 된 줄의 메모) →
// 공개 작품 페이지는 확인 안 된 부품을 "Unconfirmed"로, 확인한 것은 "Checked by the creator"로 → 키보드로 패널을 열고 닫으면 포커스가 돌아온다 →
// axe(라이트 · 다크) → 휴대폰 390px
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { editorTab, publishProject } from '../lib.mjs';

// 1×2 본색(16) 둘 — 색을 모른다 · 1×2 Flat Silver(179) 하나 — BrickLink에 짝이 없는 색 · 2×2 플레이트 빨강 하나 — 맞음
const LDR = ['0 Parts check', '0 Name: parts-check.ldr', '0 Author: e2e', '',
  '1 16 0 0 0 1 0 0 0 1 0 0 0 1 3004.dat', '1 16 0 -24 0 1 0 0 0 1 0 0 0 1 3004.dat', '1 179 40 0 0 1 0 0 0 1 0 0 0 1 3004.dat', '1 4 0 -48 0 1 0 0 0 1 0 0 0 1 3022.dat', ''].join('\n');

export default {
  name: 'creators check, change and undo part lines; exports and the public page mark unconfirmed parts',
  tags: ['parts', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, artifacts }) {
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/54-${n}.png`, fullPage: true }); };
    const file = join(mkdtempSync(join(tmpdir(), 'lefa-e2e-check-')), 'parts-check.ldr'); writeFileSync(file, LDR);
    await p.goto(`${base}/studio/projects/new`); await p.waitForSelector('html[data-hydrated]', { state: 'attached' }); // 하이드레이션 전에 채우면 칸이 비워진다
    await p.fill('input[name=title]', 'E2E Parts Check'); await p.selectOption('select[name=category]', 'Vehicles');
    await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/), p.getByRole('button', { name: 'Create work' }).click()]);
    const editor = p.url().split('?')[0]; const id = editor.split('/').pop();
    // 모델이 없을 때 (PT06)
    await editorTab(p, 'Parts');
    await p.getByRole('region', { name: 'No parts list yet' }).waitFor({ timeout: 5000 });
    await editorTab(p, 'Showcase');
    await p.setInputFiles('input[name=model]', file);
    await p.getByRole('button', { name: 'Upload' }).click();
    await p.getByText('Ready', { exact: true }).waitFor({ timeout: 30000 });
    await publishProject(p);

    // 1. Parts 탭 (PT01 · D32): 가격 띠(처음: 아직 가격이 없다 · 계산 버튼) · 확인 한 줄 · 확인할 줄이 먼저
    await p.goto(`${editor}?tab=parts`, { waitUntil: 'networkidle' });
    const panel = p.locator('#se-panel-parts');
    const strip = panel.getByRole('region', { name: 'Parts price for the whole work' });
    // 처음이면(캐시에 시세가 없으면) "아직 가격이 없어요 · 가격 계산하기". 앞 시나리오(구매 계획)가 같은 부품의 시세를 캐시에 넣어 뒀으면 금액이 이미 보인다
    const calc = strip.getByRole('button', { name: /^(Calculate prices|Refresh prices from BrickLink)$/ });
    await calc.waitFor({ timeout: 8000 });
    const first = await strip.getByText('No price yet').count() === 1;
    expect(first ? (await calc.innerText()).includes('Calculate prices') : /\$\d|Prices confirmed: /.test(await strip.innerText()), 'the price strip is neither the first state nor the priced state');
    const chips = panel.getByRole('group', { name: 'Show' });
    await chips.getByRole('button', { name: /^Needs a check · 2/ }).waitFor({ timeout: 5000 }); // 알림 줄은 칩의 경고 점으로 합쳐졌다 (D37)
    expect(!(await panel.locator('.lf-pp__notice').count()), 'the separate “parts need a check” line is back');
    const table = panel.getByRole('table', { name: 'Parts list' });
    expect(await table.locator('tbody tr').count() === 3, 'the table does not have three lines');
    if (first) expect(await table.locator('tbody tr').first().getByText(/^Check (number|colour)$/).count() === 1, 'the first line is not one that needs a check');
    expect(!(await panel.locator('.lf-se__kpi').count()), 'the four number cards are back');
    await shot(p, 'parts');
    // 줄을 펼치면 이유와 동작이 보인다 (한 줄씩만 펼쳐진다)
    const openRow = async (row) => { const t = row.getByRole('button', { name: /^Show details for / }); await t.click(); await table.locator('tr.lf-pp__open').waitFor(); return table.locator('tr.lf-pp__open'); };
    const detail = table.locator('tr.lf-pp__open');

    // 2. 거르기 · 정렬
    await chips.getByRole('button', { name: /^Needs a check · 2/ }).click();
    expect(await table.locator('tbody tr').count() === 2, 'Needs a check does not show the two lines');
    await chips.getByRole('button', { name: /^All · 3/ }).click();
    expect(await panel.getByRole('combobox', { name: 'Sort' }).inputValue() === 'open', 'the table does not start with unresolved lines first, then the biggest subtotal');

    // 3. 키보드로 확인 패널을 열고 Esc로 닫으면 연 단추로 포커스가 돌아온다 (PT02)
    const row = table.locator('tbody tr', { hasText: 'Main Colour' });
    await openRow(row);
    const checkBtn = detail.getByRole('button', { name: /^Change / });
    await checkBtn.focus(); await p.keyboard.press('Enter');
    const drawer = p.getByRole('dialog', { name: 'Check a part' });
    await drawer.waitFor({ timeout: 5000 });
    // Drawer는 열린 다음 프레임(requestAnimationFrame)에 포커스를 옮긴다 — 그 한 프레임을 기다린다
    expect(await p.waitForFunction(() => document.querySelector('[role=dialog]')?.contains(document.activeElement), null, { timeout: 3000 }).then(() => true, () => false), 'the focus is not inside the check panel');
    await drawer.getByText('Needs a check 1 of 2').or(drawer.getByText(/Needs a check \d of 2/)).first().waitFor();
    await drawer.getByText('Why it needs a check').waitFor();
    await p.keyboard.press('Escape');
    await drawer.waitFor({ state: 'detached', timeout: 5000 });
    expect(await checkBtn.evaluate((el) => el === document.activeElement), 'closing the panel did not return the focus to its Check button');

    // 4. 확인: 색을 고르고 "Use 3004" → 내가 확인함, 기록이 남는다
    await checkBtn.click(); await drawer.waitFor();
    await drawer.getByRole('combobox', { name: 'BrickLink colour' }).selectOption({ label: 'Blue · BrickLink 7' });
    const use = drawer.getByRole('button', { name: /^Use / });
    const item = (await use.innerText()).replace(/^Use /, '').trim();
    await use.click();
    await p.getByText(`Saved — ${item} is used in every export`).waitFor({ timeout: 8000 });
    await p.keyboard.press('Escape').catch(() => {});
    await drawer.waitFor({ state: 'detached', timeout: 5000 }).catch(async () => { await drawer.getByRole('button', { name: 'Close' }).click(); });
    await detail.getByText(/Checked by you/).waitFor({ timeout: 8000 });
    await chips.getByRole('button', { name: /^Needs a check · 1/ }).waitFor({ timeout: 5000 });
    await panel.getByRole('button', { name: 'Show the changes to this list' }).click();
    await panel.getByText(`You chose ${item} · Blue for Brick 1 x 2`).waitFor({ timeout: 5000 });

    // 5. 되돌리기 → 다시 확인할 줄 → 다시 확인
    await detail.getByRole('button', { name: 'Undo' }).click();
    await detail.getByRole('button', { name: /^Change / }).waitFor({ timeout: 8000 });
    await panel.getByText('You undid your choice for Brick 1 x 2').waitFor({ timeout: 5000 });
    await detail.getByRole('button', { name: /^Change / }).click(); await drawer.waitFor();
    await drawer.getByRole('combobox', { name: 'BrickLink colour' }).selectOption({ label: 'Blue · BrickLink 7' });
    await drawer.getByRole('button', { name: /^Use / }).click();
    await p.getByText(/is used in every export/).first().waitFor({ timeout: 8000 });
    await p.keyboard.press('Escape');
    await detail.getByText(/Checked by you/).waitFor({ timeout: 8000 });
    // 바꾸기: 다른 BrickLink 번호를 직접
    await detail.getByRole('button', { name: /^Change / }).click(); await drawer.waitFor();
    await drawer.getByRole('textbox', { name: 'BrickLink part number' }).fill('3004');
    await drawer.getByRole('combobox', { name: 'BrickLink colour' }).selectOption({ label: 'Black · BrickLink 11' });
    await drawer.getByRole('button', { name: 'Use 3004' }).click();
    await p.getByText('Saved — 3004 is used in every export').waitFor({ timeout: 8000 });
    await p.keyboard.press('Escape');

    // 6. 내보내기 (PT03): CSV · 확인 안 된 줄 빼기 → 받은 파일
    await panel.getByRole('button', { name: 'Export' }).click();
    const dialog = p.getByRole('dialog', { name: 'Export parts list' });
    await dialog.waitFor();
    const download = dialog.locator('a[download]');
    expect(/format=bricklink/.test(await download.getAttribute('href')), 'the export does not start as a Wanted List');
    const xml = await (await p.request.get(new URL(await download.getAttribute('href'), base).toString())).text();
    expect(/<REMARKS>Unconfirmed: the creator hasn’t checked this line — colour has no BrickLink match/.test(xml), `the XML has no note on the unconfirmed line:\n${xml.slice(0, 600)}`);
    expect(/<ITEMID>3004<\/ITEMID>\s*<COLOR>11<\/COLOR>\s*<MINQTY>2<\/MINQTY>/.test(xml), 'the XML does not use the creator’s choice (3004 black × 2)');
    await dialog.getByText('CSV', { exact: true }).click();
    await dialog.getByRole('checkbox', { name: /Include the 1 unconfirmed lines/ }).uncheck({ force: true });
    const href = await download.getAttribute('href');
    expect(/format=bl-csv/.test(href) && /unconfirmed=0/.test(href), `the CSV link is ${href}`);
    const csv = await (await p.request.get(new URL(href, base).toString())).text();
    expect(csv.startsWith('Part,Name,Colour,Quantity,BrickLink ID,BrickLink colour,Check') && /Checked by the creator/.test(csv) && !/Unconfirmed/.test(csv), `the CSV is:\n${csv}`);
    await dialog.getByText(/^\d+ lines · /).last().waitFor();
    await shot(p, 'export');
    await p.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });

    // 7. 가격 계산 (D32): 누르면 계산 중 → 금액 · 줄마다 단가와 합계 · 가격 높은 순이 기본, 다시 누르면 "이미 최신"
    await calc.click();
    await strip.getByRole('button', { name: 'See my purchase cost' }).waitFor({ timeout: 30000 });
    await strip.getByText(/\$\d/).first().waitFor({ timeout: 8000 });
    expect(await panel.getByRole('combobox', { name: 'Sort' }).inputValue() === 'open', 'the sort box changed by itself');
    const priced = await table.locator('tbody tr td.lf-pp__r', { hasText: /^\$\d/ }).count();
    expect(priced >= 2, `the table shows ${priced} price cells after calculating`);
    await panel.getByRole('combobox', { name: 'Sort' }).selectOption('qty');
    expect(/Main Colour/.test(await table.locator('tbody tr').first().innerText()), 'sort by quantity does not put the biggest line first');
    await panel.getByRole('combobox', { name: 'Sort' }).selectOption('subtotal');
    // 다시 계산과 시세 새로고침은 한 단추다: 앞에서 눌렀거나(이미 받은 시세) 여기서 누르면 그 작품은 한 시간 잠기고 남은 시간을 보여 준다
    const again = strip.getByTestId('price-refresh');
    if (await again.isEnabled()) await again.click();
    await strip.getByText(/You can refresh again in \d+ min/).waitFor({ timeout: 30000 });
    expect(await again.isDisabled() && !(await strip.getByRole('button', { name: 'Recalculate' }).count()), 'the refresh button stayed open, or the old “Recalculate” is back');
    await shot(p, 'priced');
    // 7b. 가격 기준 (D33 · 2026-12-22): 수량 기준 부품가(싼 매물부터)가 기본 · 평균을 누르면 주소에 ?basis=average, 금액은 최저가 이상 · 기본으로 돌아오면 주소에서 빠진다
    const amount = async () => { const tot = strip.getByTestId('price-total').or(strip.getByTestId('price-confirmed')).first(); await tot.waitFor(); const m = /\$([\d,.]+)/.exec(await tot.innerText()); return Number((m?.[1] ?? 'NaN').replace(/,/g, '')); }; // 일부만 확인한 금액이면 "Confirmed so far"
    const menu = panel.getByTestId('price-menu');
    expect((await menu.innerText()).includes('Parts price by quantity') && (await menu.innerText()).includes('New'), `the price button reads “${await menu.innerText()}”`);
    expect(!(await menu.locator('.lf-pp__dot').count()), 'the default basis shows the changed dot');
    expect(!(await strip.getByRole('group', { name: 'Price basis' }).count()), 'the old basis chips are still in the price strip');
    const low = await amount();
    await menu.click();
    const pop = panel.getByRole('dialog', { name: 'Pricing' }); await pop.waitFor();
    expect(await pop.getByRole('radio', { name: 'Parts price by quantity' }).isChecked(), 'the cheapest basis is not the default');
    await pop.getByRole('radio', { name: 'Average' }).click();
    await p.waitForURL(/basis=average/);
    await menu.getByText('Average').waitFor({ timeout: 8000 });
    await menu.locator('.lf-pp__dot').waitFor({ timeout: 8000 }); // 기본에서 벗어나면 주황 점
    const avg = await amount();
    expect(low <= avg, `the default (lowest) estimate $${low} is above the average $${avg}`);
    await shot(p, 'average');
    await pop.waitFor(); // 고르면 바로 반영되고 팝오버는 열려 있다
    await pop.getByRole('radio', { name: 'Parts price by quantity' }).click();
    await p.waitForFunction(() => !location.search.includes('basis='));
    await menu.getByText('Parts price by quantity').waitFor({ timeout: 8000 });
    expect(await amount() === low, 'going back to the default changed the amount');
    await p.keyboard.press('Escape'); await pop.waitFor({ state: 'detached' });
    expect(await menu.evaluate((el) => el === document.activeElement), 'closing the price menu did not return the focus to its button');
    // 어림값 (PT04): 출처 · 시각 · 판매자의 가격이 아님
    await panel.getByRole('button', { name: 'How it’s calculated' }).first().click();
    const est = p.getByRole('dialog', { name: 'Estimated cost' });
    await est.waitFor();
    await est.getByText(/Not a quote from a seller|Prices aren’t connected yet|No prices yet/).first().waitFor();
    await est.getByText('Shipping, seller minimum orders, payment fees and import taxes — Lefa has no data on them.').or(est.getByText(/Prices aren’t connected yet/)).first().waitFor();
    await p.keyboard.press('Escape');
    // 표 아래 작은 글은 늘 보인다 (레파는 부품을 팔지 않는다)
    await panel.getByText('Shipping, fees and tax are not included. Each price is the subtotal divided by the quantity.').waitFor();

    // 8. axe: 편집기 Parts 탭 · 확인 패널 (라이트 · 다크)
    const storageState = await p.context().storageState();
    const problems = [];
    for (const theme of ['light', 'dark']) {
      const ctx = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
      await ctx.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
      const q = await ctx.newPage();
      const scan = async (where) => { const r = await new AxeBuilder({ page: q }).withTags(['wcag2a', 'wcag2aa']).analyze();
        for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) problems.push(`${theme} ${where}: ${v.id} × ${v.nodes.length} — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`); };
      await q.goto(`${editor}?tab=parts`, { waitUntil: 'networkidle' }); await q.waitForSelector('html[data-hydrated]', { state: 'attached' });
      await scan('editor parts');
      await q.goto(`${editor}?tab=parts&basis=lowest`, { waitUntil: 'networkidle' }); await q.waitForSelector('html[data-hydrated]', { state: 'attached' });
      await q.getByTestId('price-menu').getByText('Parts price by quantity').waitFor(); await scan('editor parts, lowest basis'); await shot(q, `lowest-${theme}`);
      await q.goto(`${editor}?tab=parts`, { waitUntil: 'networkidle' }); await q.waitForSelector('html[data-hydrated]', { state: 'attached' });
      await q.locator('#se-panel-parts tbody tr').first().getByRole('button', { name: /^Show details for / }).click();
      await q.locator('#se-panel-parts tr.lf-pp__open').waitFor();
      await scan('editor parts, a line open');
      await q.getByTestId('price-menu').click(); await q.getByRole('dialog', { name: 'Pricing' }).waitFor(); await q.waitForTimeout(300);
      await scan('price menu open'); await q.keyboard.press('Escape');
      await q.getByRole('group', { name: 'Show' }).getByRole('button', { name: /^Needs a check/ }).click();
      if (!(await q.locator('#se-panel-parts tr.lf-pp__open').count())) await q.locator('#se-panel-parts tbody tr').first().getByRole('button', { name: /^Show details for / }).click(); // 앞에서 펼친 줄이 이 줄일 수 있다
      await q.locator('#se-panel-parts tr.lf-pp__open').getByRole('button', { name: /^Change / }).first().click();
      await q.getByRole('dialog', { name: 'Check a part' }).waitFor();
      await q.waitForTimeout(500); // 패널이 옆에서 미끄러져 들어오는 동안(200ms)은 글자가 반투명이다
      await scan('check panel');
      await q.keyboard.press('Escape');
      await q.goto(`${base}/projects/${id}?tab=parts`, { waitUntil: 'networkidle' });
      await scan('public parts');
      await ctx.close();
    }
    if (process.env.E2E_A11Y_REPORT === '1') console.log(problems.join('\n'));
    expect(!problems.length, `accessibility problems:\n${problems.join('\n')}`);

    // 9. 공개 작품 페이지 (PT07): 로그인하지 않은 방문자 — Unconfirmed · Checked by the creator, 고친 방법은 보이지 않는다
    const guest = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const g = await guest.newPage();
    await g.goto(`${base}/projects/${id}?tab=parts`, { waitUntil: 'networkidle' });
    await g.getByRole('alert').filter({ hasText: '1 part isn’t confirmed yet' }).waitFor({ timeout: 8000 });
    const pub = g.locator('table', { has: g.getByRole('columnheader', { name: 'Check' }) });
    await pub.locator('tbody tr', { hasText: /Silver/  }).getByText('Unconfirmed').waitFor();
    await pub.locator('tbody tr', { hasText: 'Main Colour' }).getByText('Checked by the creator').waitFor();
    expect(!(await g.getByRole('button', { name: /^(Check|Change|Undo)\b/ }).count()), 'a visitor sees the check or undo buttons');
    expect(!(await g.getByText('Checked by you').count()) && !(await g.getByText('Changes to this list').count()), 'a visitor sees the creator’s editing state');
    const pubXml = await (await g.request.get(new URL(await g.locator('a[download]', { hasText: 'Wanted List (XML)' }).getAttribute('href'), base).toString())).text();
    expect(/<REMARKS>Unconfirmed:/.test(pubXml), 'the public Wanted List download has no note on the unconfirmed line');
    await shot(g, 'public');
    await guest.close();

    // 10. 휴대폰 390px (PTM01): 넘치지 않고, 카드에서 확인 패널을 연다, 내보내기는 아래에
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = await phone.newPage();
    await m.goto(`${editor}?tab=parts`, { waitUntil: 'networkidle' });
    await m.waitForSelector('html[data-hydrated]', { state: 'attached' });
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 1, `the Parts tab is ${over}px wider than a phone`);
    expect(!(await m.locator('#se-panel-parts table').isVisible()), 'the phone still shows the wide table');
    const cards = m.getByRole('list', { name: 'Parts list' });
    await cards.locator('li', { hasText: /Silver/ }).getByRole('button', { name: /^Show details for / }).tap();
    await cards.locator('li', { hasText: /Silver/ }).getByRole('button', { name: /^Change / }).tap();
    await m.getByRole('dialog', { name: 'Check a part' }).waitFor({ timeout: 5000 });
    await shot(m, 'mobile-check');
    await m.keyboard.press('Escape');
    await m.goto(`${editor}?tab=parts&basis=lowest`, { waitUntil: 'networkidle' }); await m.waitForSelector('html[data-hydrated]', { state: 'attached' });
    await m.getByTestId('price-menu').getByText('Parts price by quantity').waitFor();
    const overB = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overB <= 1, `the lowest-basis Parts tab is ${overB}px wider than a phone`);
    { const bx = await m.getByTestId('price-menu').boundingBox(); expect(bx && bx.height >= 44 - 1, `the price button is ${bx?.height}px tall on a phone (touch target)`); }
    await m.getByTestId('price-menu').tap(); await m.getByRole('dialog', { name: 'Pricing' }).waitFor(); await m.waitForTimeout(500);
    for (const r of await m.getByRole('dialog', { name: 'Pricing' }).locator('label.lf-pp__opt').all()) { const bx = await r.boundingBox(); expect(bx && bx.height >= 44 - 1, `a price option is ${bx?.height}px tall on a phone (touch target)`); }
    await shot(m, 'menu-mobile'); await m.keyboard.press('Escape');
    await shot(m, 'lowest-mobile');
    await m.getByRole('button', { name: 'Export' }).waitFor();
    const over2 = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over2 <= 1, `the Parts tab is ${over2}px wider than a phone after the panel`);
    await m.goto(`${base}/projects/${id}?tab=parts`, { waitUntil: 'networkidle' });
    const over3 = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over3 <= 1, `the public Parts tab is ${over3}px wider than a phone`);
    await phone.close();
  },
};
