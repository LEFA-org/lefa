// Studio 부품 탭 S1 (D38): 가격 요약 한 장(금액 · 계산 기준 · 시세 시각 옆 다시 계산 · 기준 칩 · 주 버튼 하나) → 계산하면 role=status로 알리고 주 버튼이 "내 구매 비용 보기"로 바뀐다 →
// 확인할 항목 한 줄 + "확인하기"(Esc로 닫으면 그 버튼으로 초점 복귀) → 칩(전체 · 확인 필요 · 개별 설정) · 정렬 하나(미해결 먼저가 기본) →
// 표 열(부품 · 색상 · 필요 수량 · 단가 · 소계 · 상태): 숫자 열 오른쪽, 글자 열 왼쪽, 소계와 상태 사이 간격 → 줄 펼침(원본 번호 · 맞춘 부품 · 이 줄만 비교) → 가격 기준 팝오버 초점 복귀 →
// 판매자 적게 사기 카드는 없다 → axe 라이트 · 다크 → 휴대폰 390px: 가로 넘침 없음 · 누르는 칸 44px
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { createWork, findSmallTargets } from '../lib.mjs';

// 1×2 본색(16) 둘 — 색을 모른다 · 1×2 Flat Silver(179) 하나 — BrickLink에 짝이 없는 색 · 2×2 플레이트 빨강 하나 — 맞음 · 빨강 3001 — 맞음
const LDR = ['0 Studio parts D38', '0 Name: d38.ldr', '0 Author: e2e', '',
  '1 16 0 0 0 1 0 0 0 1 0 0 0 1 3004.dat', '1 16 0 -24 0 1 0 0 0 1 0 0 0 1 3004.dat', '1 179 40 0 0 1 0 0 0 1 0 0 0 1 3004.dat', '1 4 0 -48 0 1 0 0 0 1 0 0 0 1 3022.dat', '1 4 0 -72 0 1 0 0 0 1 0 0 0 1 3001.dat', ''].join('\n');

export default {
  name: 'the Parts tab has one price summary with one main button, a review line, one sort box, a unified table and an expanding line — and it works on a phone',
  tags: ['parts', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, artifacts }) {
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/206-${n}.png` }); };
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
    const file = join(mkdtempSync(join(tmpdir(), 'lefa-e2e-d38-')), 'd38.ldr'); writeFileSync(file, LDR);
    const { url: editor } = await createWork(p, { base, title: `E2E Studio D38 ${Date.now().toString(36)}` });
    await p.setInputFiles('input[name=model]', file);
    await p.getByRole('button', { name: 'Upload' }).click();
    await p.getByText('Ready', { exact: true }).waitFor({ timeout: 30000 });

    const open = async (page, q = '') => { await page.goto(`${editor}?tab=parts${q}`, { waitUntil: 'networkidle' }); await page.waitForSelector('html[data-hydrated]', { state: 'attached' }); return page.locator('#se-panel-parts'); };
    const panel = await open(p);
    const strip = panel.getByRole('region', { name: 'Parts price for the whole work' });

    // 1. 요약 한 장: 계산 기준 · 기준 칩(요약 안) · 주 버튼 하나. 판매자 적게 사기 카드는 없다
    await strip.waitFor({ timeout: 8000 });
    const first = await strip.getByText('No price yet').count() === 1; // 앞 시나리오가 같은 부품의 시세를 캐시에 넣어 뒀으면 처음부터 금액이 보인다
    expect(await strip.getByRole('button', { name: 'How it’s calculated' }).count() === 1, 'the summary has no “How it’s calculated”');
    expect(await strip.getByTestId('price-menu').count() === 1, 'the price basis chip is not inside the summary');
    expect(!(await panel.getByTestId('fewest-card').count()) && !(await panel.getByText('Prepare to buy on BrickLink').count()), 'the “Prepare to buy on BrickLink” card is still on the Parts tab');
    const mains = strip.locator('.lf-ps__cta [data-variant=primary]'); // 주 버튼은 하나. 시세 새로고침은 그 아래의 보조 단추라 세지 않는다
    expect(await mains.count() === 1, `the summary has ${await mains.count()} main buttons`);
    if (first) { expect((await mains.innerText()).includes('Calculate prices'), 'the first main button is not “Calculate prices”'); await shot(p, 'before'); }
    // 계산: 끝나면 role=status가 알리고, 주 버튼은 "내 구매 비용 보기", 그 아래에 "시세 새로고침" (옛 "다시 계산"과 하나로 합쳤다)
    const calc = strip.getByRole('button', { name: /^(Calculate prices|Refresh prices from BrickLink)$/ }); // 시세가 이미 있으면 같은 단추가 새로고침이다
    await calc.click();
    await strip.and(p.locator('[aria-busy=false]')).waitFor({ timeout: 30000 });
    await strip.getByRole('button', { name: 'See my purchase cost' }).waitFor({ timeout: 20000 });
    await strip.locator('[role=status]').filter({ hasText: /Prices (updated|are already)/ }).first().waitFor({ state: 'attached', timeout: 10000 });
    expect(!(await strip.getByRole('button', { name: 'Recalculate' }).count()) && await strip.getByTestId('price-refresh').count() === 1, 'the old “Recalculate” is back, or there is not exactly one refresh button');
    expect(await strip.locator('.lf-ps__cta [data-variant=primary]').count() === 1, 'there is more than one main button after calculating'); // 시세 새로고침은 보조 단추라 주 버튼으로 세지 않는다
    await open(p);
    // 금액: 전량 확인이면 완성 합계 하나, 일부만이면 "확인 n/m개" + 확인한 금액 (완성 합계처럼 보이는 큰 금액을 만들지 않는다)
    const sumEl = panel.getByRole('region', { name: 'Parts price for the whole work' });
    const nTotal = await sumEl.getByTestId('price-total').count(); const nPart = await sumEl.getByTestId('price-partial').count();
    expect(nTotal + nPart === 1, `the summary shows ${nTotal} totals and ${nPart} partial headlines`);
    if (nTotal) expect(/\$\d/.test(await sumEl.getByTestId('price-total').innerText()), 'the total has no amount');
    else { expect(/^Prices confirmed: [\d,]+\/[\d,]+ pieces$/.test(await sumEl.getByTestId('price-partial').innerText()), 'the partial headline is not “Prices confirmed: n/m pieces”'); expect(/\$\d/.test(await sumEl.getByTestId('price-confirmed').innerText()), 'the confirmed-so-far amount is missing'); }
    await shot(p, 'done');

    // 1b. 시세 새로고침 (2026-12-22): "내 구매 비용 보기" 아래의 보조 단추. 이미 받은 시세도 다시 물어 값을 새로 계산하고, 그 작품은 한 시간 동안 다시 못 누른다 (서버가 센다).
    // 잠긴 동안은 남은 분을 단추 아래에 보여 주고, 새로 고쳐도 잠겨 있다
    const refreshBtn = strip.getByTestId('price-refresh');
    expect(await refreshBtn.count() === 1 && await refreshBtn.getAttribute('aria-label') === 'Refresh prices from BrickLink', 'the refresh button is missing or has no label');
    expect((await strip.locator('.lf-ps__cta').evaluate((el) => [...el.querySelectorAll('button')].map((x) => x.textContent?.trim()))).join('|').includes('See my purchase cost'), 'the refresh button replaced “See my purchase cost”');
    if (first) { // 처음 계산이었으면 새로고침은 아직 안 썼다: 열려 있고 한 시간에 한 번이라고 말한다
      expect(await refreshBtn.isEnabled() && /once every 60 min/.test(await strip.getByTestId('price-refresh-note').innerText()), 'the refresh button is locked before it was used, or does not say it is once an hour');
      await refreshBtn.click();
    } // 이미 받아 둔 시세여서 위 계산 단추가 새로고침이었으면 이미 쓴 것이다
    await strip.getByText(/You can refresh again in \d+ min/).waitFor({ timeout: 30000 });
    await strip.and(p.locator('[aria-busy=false]')).waitFor({ timeout: 30000 });
    expect(await refreshBtn.isDisabled(), 'the refresh button is still enabled right after refreshing');
    expect(/You can refresh again in (59|60) min/.test(await strip.getByTestId('price-refresh-note').innerText()), `the wait note reads “${await strip.getByTestId('price-refresh-note').innerText()}”`);
    await open(p);
    expect(await refreshBtn.isDisabled() && /You can refresh again in \d+ min/.test(await strip.getByTestId('price-refresh-note').innerText()), 'the refresh lock was lost after a reload');
    await shot(p, 'refreshed');

    // 2. 확인할 항목 한 줄 + 확인하기 → 패널 → Esc → 초점이 확인하기로 돌아온다
    const review = panel.getByTestId('review-line');
    await review.waitFor({ timeout: 5000 });
    expect(/kinds? need(s)? a number or colour check/.test(await review.innerText()), `the review line is “${await review.innerText()}”`);
    const reviewBtn = review.getByRole('button', { name: 'Review' });
    await reviewBtn.focus(); await p.keyboard.press('Enter');
    const dlg = p.getByRole('dialog', { name: 'Check a part' }); await dlg.waitFor({ timeout: 5000 });
    await p.keyboard.press('Escape'); await dlg.waitFor({ state: 'detached', timeout: 5000 });
    expect(await reviewBtn.evaluate((el) => el === document.activeElement), 'closing the check panel did not return the focus to “Review”');

    // 3. 칩 · 정렬은 하나
    const chips = panel.getByRole('group', { name: 'Show' });
    await chips.getByRole('button', { name: /^All · / }).waitFor(); await chips.getByRole('button', { name: /^Needs a check · / }).waitFor(); await chips.getByRole('button', { name: /^Own choice · 0/ }).waitFor();
    expect(await panel.getByRole('combobox', { name: 'Sort' }).count() === 1, 'there is more than one sort box');
    expect(await panel.getByRole('combobox', { name: 'Sort' }).inputValue() === 'open', 'the sort box does not start at “unresolved first”');
    const table = panel.getByRole('table', { name: 'Parts list' });
    // 미해결 먼저: 처음 줄들은 번호 · 색을 확인할 줄
    const n = await review.innerText(); const todo = Number(/\d+/.exec(n)?.[0] ?? '1');
    const head = await table.locator('tbody tr:not(.lf-pp__open)').evaluateAll((trs, k) => trs.slice(0, k).map((t) => t.getAttribute('data-status')), todo);
    expect(head.every((s) => s === 'check' || s === 'missing'), `the first ${todo} lines are ${JSON.stringify(head)}`);

    // 4. 표 열: 순서 · 정렬(숫자 오른쪽, 글자 왼쪽) · 소계와 상태 사이 간격
    const heads = await table.locator('thead th').allInnerTexts();
    expect(JSON.stringify(heads.slice(0, 6)) === JSON.stringify(['Part', 'Colour', 'Qty', 'Unit price', 'Subtotal', 'Status']), `the columns are ${JSON.stringify(heads)}`);
    const align = await table.locator('thead th').evaluateAll((ths) => ths.slice(0, 6).map((t) => getComputedStyle(t).textAlign));
    expect(JSON.stringify(align) === JSON.stringify(['left', 'left', 'right', 'right', 'right', 'left']) || JSON.stringify(align) === JSON.stringify(['start', 'start', 'right', 'right', 'right', 'start']), `the header alignment is ${JSON.stringify(align)}`);
    const cellsAlign = await table.locator('tbody tr:not(.lf-pp__open)').first().locator('td').evaluateAll((tds) => tds.slice(0, 6).map((t) => getComputedStyle(t).textAlign));
    expect(cellsAlign[2] === 'right' && cellsAlign[3] === 'right' && cellsAlign[4] === 'right' && cellsAlign[0] !== 'right' && cellsAlign[5] !== 'right', `the cell alignment is ${JSON.stringify(cellsAlign)}`);
    const gap = await table.locator('tbody tr:not(.lf-pp__open)').first().evaluate((tr) => { const c = tr.querySelectorAll('td'); const a = c[4].querySelector('*') ?? c[4]; const s = c[5].querySelector('*') ?? c[5]; const r1 = document.createRange(); r1.selectNodeContents(c[4]); const r2 = document.createRange(); r2.selectNodeContents(c[5]); return r2.getBoundingClientRect().left - r1.getBoundingClientRect().right; });
    expect(gap >= 24, `the gap between Subtotal and Status is ${Math.round(gap)}px`);
    await shot(p, 'table');

    // 4b. 데스크톱 폭마다 부품 칸이 읽힌다 — 오른쪽 320px 칸은 1400px 아래에서 표 아래로 간다 (1280px에서 이름이 한 글자씩 서던 문제)
    const size = p.viewportSize();
    for (const width of [1100, 1280, 1366, 1399, 1400, 1440]) {
      await p.setViewportSize({ width, height: 900 });
      const m = await panel.evaluate((el) => ({ part: el.querySelector('.lf-tb tbody tr td').getBoundingClientRect().width, table: el.querySelector('.lf-tb').getBoundingClientRect().right, rail: el.querySelector('.lf-pc__rail').getBoundingClientRect(), over: document.documentElement.scrollWidth - innerWidth }));
      expect(m.part >= 140, `at ${width}px the Part column is ${Math.round(m.part)}px`);
      expect(m.over <= 1, `at ${width}px the Parts tab is ${m.over}px wider than the screen`);
      expect((m.rail.left >= m.table) === (width >= 1400), `at ${width}px the side column is ${m.rail.left >= m.table ? 'beside' : 'below'} the table`);
      await shot(p, `w${width}`);
    }
    await p.setViewportSize(size);

    // 5. 줄 펼침: 원본 번호 · BrickLink에서 맞춘 부품 · 이 줄만 비교
    const row = table.locator('tbody tr:not(.lf-pp__open)').first();
    await row.getByRole('button', { name: /^Show details for / }).click();
    const open1 = table.locator('tr.lf-pp__open'); await open1.waitFor();
    for (const w of ['Original number', 'Matched on BrickLink', 'Compare for this line only']) expect((await open1.innerText()).includes(w), `the open line has no “${w}”`);
    expect(await open1.getByRole('button', { name: /^Change / }).count() >= 1, 'the open line has no Change button');
    await shot(p, 'row-open');
    await row.getByRole('button', { name: /^Hide details for / }).click();

    // 6. 가격 기준 팝오버: Esc로 닫으면 칩으로 초점이 돌아온다
    const menu = strip.getByTestId('price-menu');
    await menu.click(); const pop = p.getByRole('dialog', { name: 'Pricing' }); await pop.waitFor(); await settle(p);
    await p.keyboard.press('Escape'); await pop.waitFor({ state: 'detached' });
    expect(await menu.evaluate((el) => el === document.activeElement), 'closing the price popover did not return the focus to the chip');

    // 7. axe 라이트 · 다크: 닫힌 채 · 줄 펼친 채 · 팝오버 열린 채
    const storageState = await p.context().storageState(); const problems = [];
    for (const theme of ['light', 'dark']) {
      const c = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
      await c.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
      const q = await c.newPage(); await q.goto(`${editor}?tab=parts`, { waitUntil: 'networkidle' }); await q.waitForSelector('html[data-hydrated]', { state: 'attached' });
      const scan = async (where) => { await settle(q); const r = await new AxeBuilder({ page: q }).withTags(['wcag2a', 'wcag2aa']).analyze();
        for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) problems.push(`${theme} ${where}: ${v.id} × ${v.nodes.length} — ${v.nodes.slice(0, 2).map((x) => x.target.join(' ')).join(' | ')}`); };
      await scan('closed'); await shot(q, `desktop-${theme}`);
      await q.locator('#se-panel-parts tbody tr:not(.lf-pp__open)').first().getByRole('button', { name: /^Show details for / }).click();
      await q.locator('#se-panel-parts tr.lf-pp__open').waitFor(); await scan('line open'); await shot(q, `row-${theme}`);
      await q.getByTestId('price-menu').click(); await q.getByRole('dialog', { name: 'Pricing' }).waitFor(); await scan('popover'); await q.keyboard.press('Escape');
      await c.close();
    }
    expect(!problems.length, `axe: ${problems.join('; ')}`);

    // 8. 휴대폰 390px: 가로 넘침 없음 · 표 대신 카드 · 누르는 칸 44px (요약 · 확인하기 · 칩 · 카드)
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await phone.addInitScript(() => { try { localStorage.setItem('lefa.studioPhoneNotice.v1', String(Date.now())); } catch { /* 저장소를 못 쓰면 그대로 */ } });
    const m = await phone.newPage(); await m.goto(`${editor}?tab=parts`, { waitUntil: 'networkidle' }); await m.waitForSelector('html[data-hydrated]', { state: 'attached' });
    const wide = () => m.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(await wide() <= 1, `the Parts tab is ${await wide()}px wider than a phone`);
    expect(!(await m.locator('#se-panel-parts table').isVisible()), 'the phone still shows the wide table');
    await m.locator('.lf-pp__cards li').first().getByRole('button', { name: /^Show details for / }).tap();
    await m.locator('.lf-pp__cards li .lf-tb__map').first().waitFor();
    expect(await wide() <= 1, 'the open card scrolls the page sideways');
    const small = (await m.evaluate(findSmallTargets)).filter((s) => !s.inline && /lf-ps|lf-tb|lf-pp__pick|lf-pp__cardtop|lf-st|ult-chip|lf-pp__sort|lf-pp__trigger|lf-pp__link/.test(s.sel));
    expect(!small.length, `targets under 44px on a phone: ${JSON.stringify(small)}`);
    const rb = await m.getByTestId('price-refresh').boundingBox();
    expect(rb && rb.height >= 43 && rb.x >= 0 && rb.x + rb.width <= 391, `the refresh button on a phone is ${JSON.stringify(rb)}`);
    await shot(m, 'phone');
    await phone.close();
  },
};
