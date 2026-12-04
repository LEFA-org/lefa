// S3 · D3 PT01 ~ PT07 · PTM01: 편집기 Parts 탭에서 부품을 확인 · 바꾸고 · 되돌린다 → 거르기 · 찾기 → 내보내기 대화상자(형식 · 확인 안 된 줄의 메모) →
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
    await p.goto(`${base}/studio/projects/new`);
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

    // 1. Parts 탭 (PT01): 숫자 · 안내 · 확인할 줄이 먼저
    await p.goto(`${editor}?tab=parts`, { waitUntil: 'networkidle' });
    const panel = p.locator('#se-panel-parts');
    const kpi = async (name) => (await panel.locator('.lf-se__kpi', { hasText: name }).locator('b').innerText()).trim();
    expect(await kpi('Needs a check') === '2' && await kpi('Matched to BrickLink') === '1' && await kpi('Checked by you') === '0', `the counts are ${await kpi('Matched to BrickLink')}/${await kpi('Needs a check')}/${await kpi('Checked by you')}`);
    await panel.getByRole('alert').filter({ hasText: '2 parts need a check' }).waitFor({ timeout: 5000 });
    const table = panel.getByRole('table', { name: 'Parts list' });
    expect(/Check/.test(await table.locator('tbody tr').first().innerText()), 'the first line is not one that needs a check');
    await shot(p, 'parts');

    // 2. 거르기 · 찾기
    const chips = panel.getByRole('group', { name: 'Show' });
    await chips.getByRole('button', { name: /^Needs a check · 2/ }).click();
    expect(await table.locator('tbody tr').count() === 2, 'Needs a check does not show the two lines');
    await chips.getByRole('button', { name: /^Not found · 0/ }).click();
    await table.getByText('No parts match.').waitFor();
    await chips.getByRole('button', { name: /^All · 3/ }).click();
    await panel.getByRole('searchbox', { name: 'Search parts' }).or(panel.getByRole('textbox', { name: 'Search parts' })).fill('plate');
    expect(await table.locator('tbody tr').count() === 1, 'search for “plate” does not leave one line');
    await panel.getByRole('searchbox', { name: 'Search parts' }).or(panel.getByRole('textbox', { name: 'Search parts' })).fill('');

    // 3. 키보드로 확인 패널을 열고 Esc로 닫으면 연 단추로 포커스가 돌아온다 (PT02)
    const row = table.locator('tbody tr', { hasText: 'Main Colour' });
    const checkBtn = row.getByRole('button', { name: /^Check / });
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
    await row.getByText('Checked by you').waitFor({ timeout: 8000 });
    expect(await kpi('Checked by you') === '1' && await kpi('Needs a check') === '1', 'the counts did not move after the check');
    await panel.getByRole('region', { name: 'Changes to this list' }).getByText(`You chose ${item} · Blue for Brick 1 x 2`).waitFor({ timeout: 5000 });

    // 5. 되돌리기 → 다시 확인할 줄 → 다시 확인
    await row.getByRole('button', { name: 'Undo' }).click();
    await row.getByRole('button', { name: /^Check / }).waitFor({ timeout: 8000 });
    await panel.getByRole('region', { name: 'Changes to this list' }).getByText('You undid your choice for Brick 1 x 2').waitFor({ timeout: 5000 });
    await row.getByRole('button', { name: /^Check / }).click(); await drawer.waitFor();
    await drawer.getByRole('combobox', { name: 'BrickLink colour' }).selectOption({ label: 'Blue · BrickLink 7' });
    await drawer.getByRole('button', { name: /^Use / }).click();
    await p.getByText(/is used in every export/).first().waitFor({ timeout: 8000 });
    await p.keyboard.press('Escape');
    await row.getByText('Checked by you').waitFor({ timeout: 8000 });
    // 바꾸기: 다른 BrickLink 번호를 직접
    await row.getByRole('button', { name: /^Change / }).click(); await drawer.waitFor();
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

    // 7. 어림값 (PT04): 출처 · 시각 · 판매자의 가격이 아님
    await panel.getByRole('button', { name: 'Estimate cost' }).click();
    const est = p.getByRole('dialog', { name: 'Estimated cost' });
    await est.waitFor();
    await est.getByText(/Not a quote from a seller|Prices aren’t connected yet|No prices yet/).first().waitFor();
    await est.getByText('Shipping, seller minimum orders, payment fees and import taxes — Lefa has no data on them.').or(est.getByText(/Prices aren’t connected yet/)).first().waitFor();
    await p.keyboard.press('Escape');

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
      await q.locator('#se-panel-parts tbody tr', { hasText: /Silver/  }).getByRole('button', { name: /^Check / }).click();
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
    await cards.locator('li', { hasText: /Silver/  }).getByRole('button', { name: /^Check / }).tap();
    await m.getByRole('dialog', { name: 'Check a part' }).waitFor({ timeout: 5000 });
    await shot(m, 'mobile-check');
    await m.keyboard.press('Escape');
    await m.getByRole('button', { name: 'Export' }).waitFor();
    const over2 = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over2 <= 1, `the Parts tab is ${over2}px wider than a phone after the panel`);
    await m.goto(`${base}/projects/${id}?tab=parts`, { waitUntil: 'networkidle' });
    const over3 = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over3 <= 1, `the public Parts tab is ${over3}px wider than a phone`);
    await phone.close();
  },
};
