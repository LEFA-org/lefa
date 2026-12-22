// Parts 탭 "가격 계산" 필터 (D37 · 2026-12-22): 필터 줄의 버튼 → 팝오버(가격 기준 [수량 기준 부품가(기본) | 평균] · 상태 [새것 | 새것과 중고 포함] 라디오, 바로 반영, Esc로 닫으면 버튼으로 포커스) → ⓘ는 눌러야 설명 →
// 기본에서 벗어나면 주황 점 · 새로 고쳐도 상태 유지 → 줄을 펼쳐 새것 값과 새것과 중고 포함 값을 나란히 보고 이 줄만 고르기 · "전체 설정으로" → 따로 고른 줄이 있을 때 전체를 바꾸면 "전부 바꾸기 / 내가 고른 건 두기" →
// 싼 매물을 다 합쳐도 모자란 줄은 확인한 수만 보이고 줄과 가격 띠에 알린다 → 방문자는 필터를 못 본다 → axe 라이트 · 다크 → 휴대폰 390px: 시트 · 가로 넘침 없음 · 44px
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { createWork } from '../lib.mjs';

// 빨강 흔한 줄 셋 + 주황(BrickLink 4, 가짜 시세에서 드문 색) 3004 × 700 한 줄 — 가짜 시세의 재고(최대 660개)보다 많아서 싼 매물을 다 합쳐도 모자란다
const LDR = ['0 Parts plan', '0 Name: plan.ldr', '0 Author: e2e', '',
  '1 4 0 0 0 1 0 0 0 1 0 0 0 1 3001.dat', '1 4 0 -24 0 1 0 0 0 1 0 0 0 1 3001.dat', '1 4 40 0 0 1 0 0 0 1 0 0 0 1 3004.dat', '1 4 0 -48 0 1 0 0 0 1 0 0 0 1 3022.dat',
  ...Array.from({ length: 700 }, (_, i) => `1 25 ${(i % 35) * 20} ${-72 - Math.floor(i / 35) * 24} 0 1 0 0 0 1 0 0 0 1 3004.dat`), ''].join('\n');

export default {
  name: 'the Parts tab’s pricing filter: basis and condition from one button, per-line new or used, “switch all” when lines were picked, and a short market left unconfirmed',
  tags: ['parts', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, artifacts }) {
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/205-${n}.png` }); };
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
    const file = join(mkdtempSync(join(tmpdir(), 'lefa-e2e-plan-')), 'plan.ldr'); writeFileSync(file, LDR);
    const { url: editor } = await createWork(p, { base, title: `E2E Plan ${Date.now().toString(36)}` });
    await p.setInputFiles('input[name=model]', file);
    await p.getByRole('button', { name: 'Upload' }).click();
    await p.getByText('Ready', { exact: true }).waitFor({ timeout: 30000 });

    const open = async (page, q = '') => { await page.goto(`${editor}?tab=parts${q}`, { waitUntil: 'networkidle' }); await page.waitForSelector('html[data-hydrated]', { state: 'attached' }); return page.locator('#se-panel-parts'); };
    const panel = await open(p);
    const strip = panel.getByRole('region', { name: 'Parts price for the whole work' });
    const calc = strip.getByRole('button', { name: /^(Calculate prices|Refresh prices from BrickLink)$/ });
    await calc.waitFor({ timeout: 8000 }); await calc.click();
    await strip.and(p.locator('[aria-busy=false]')).waitFor({ timeout: 30000 });
    await strip.getByText(/\$\d/).first().waitFor({ timeout: 20000 });
    await open(p);

    const menu = panel.getByTestId('price-menu');
    const pop = p.getByRole('dialog', { name: 'Pricing' });
    const table = panel.getByRole('table', { name: 'Parts list' });
    const amount = async () => { const tot = strip.getByTestId('price-total').or(strip.getByTestId('price-confirmed')).first(); await tot.waitFor(); const m = /\$([\d,.]+)/.exec(await tot.innerText()); return Number((m?.[1] ?? 'NaN').replace(/,/g, '')); }; // 일부만 확인한 금액이면 "Confirmed so far"
    const rowOf = (text) => table.locator('tbody tr:not(.lf-pp__open)', { hasText: text });

    // 1. 버튼: 필터 줄 오른쪽, 정렬 옆. 기본은 수량 기준 부품가 · 새것이라 점이 없다. 가격 띠에는 기준 칩이 없다
    await menu.waitFor();
    expect(/Parts price by quantity/.test(await menu.innerText()) && /New/.test(await menu.innerText()) && !/Average|New and used/.test(await menu.innerText()), `the price button reads “${await menu.innerText()}”`);
    expect(!(await menu.locator('.lf-pp__dot').count()), 'the default shows the changed dot');
    expect(!(await strip.getByRole('group', { name: 'Price basis' }).count()), 'the price strip still has the basis chips');
    expect(await menu.evaluate((el) => !!el.closest('.lf-ps')) && await panel.locator('.lf-pp__bar select').count() === 1, 'the price button is not a chip inside the price summary, or the sort box is not in the filter row');
    expect(!(await strip.getByText(/priced at the average|priced as new/).count()), 'the strip warns before anything is switched');
    await shot(p, 'default');

    // 2. 팝오버: 누르면 열리고 지금 고른 가격 기준에 초점. ⓘ 설명은 눌러야 보인다. 라디오는 화살표 키로 바뀌고 바로 반영된다 (적용 버튼 없음)
    await menu.click(); await pop.waitFor(); await settle(p);
    expect(await menu.getAttribute('aria-expanded') === 'true', 'the button does not say it is open');
    expect(await pop.evaluate((el) => el.contains(document.activeElement)), 'the focus did not move into the popover');
    expect(await pop.getByRole('radio', { name: 'Parts price by quantity' }).isChecked() && await pop.getByRole('radio', { name: 'New', exact: true }).isChecked(), 'the popover does not start at parts price by quantity · new');
    expect(!(await pop.getByRole('button', { name: /^(Apply|Done|Save)/ }).count()), 'the popover has an apply button');
    expect(!(await pop.getByTestId('price-basis-note').count()), 'the explanation shows before ⓘ is pressed');
    await pop.getByTestId('price-basis-help').click();
    const note = await pop.getByTestId('price-basis-note').innerText();
    expect(/weighted by quantity/.test(note) && /lowest unit price first/.test(note) && /Shipping and each shop/.test(note), `the explanation is “${note}”`);
    await shot(p, 'popover');
    await pop.getByTestId('price-basis-help').click();
    expect(!(await pop.getByTestId('price-basis-note').count()), 'ⓘ does not close the explanation');
    const low = await amount();
    await pop.getByRole('radio', { name: 'Parts price by quantity' }).focus(); await p.keyboard.press('ArrowDown'); // 화살표로 평균
    await p.waitForURL(/basis=average/); await menu.getByText('Average').waitFor({ timeout: 8000 });
    await menu.locator('.lf-pp__dot').waitFor();
    expect(await pop.isVisible(), 'the popover closed after a choice');
    const avg = await amount(); expect(low <= avg, `the lowest estimate $${low} is above the average $${avg}`);
    // 평균은 재고 전체의 평균이라 비싼 매물에 끌려 올라간다 — 그래서 기본이 아니다. 다시 기본(수량 기준 부품가)으로: 주소에서 basis가 빠진다
    await pop.getByRole('radio', { name: 'Parts price by quantity' }).click();
    await p.waitForFunction(() => !location.search.includes('basis=')); await menu.getByText('Parts price by quantity').waitFor({ timeout: 8000 });
    expect(await amount() === low, 'going back to the default changed the amount'); expect(!(await menu.locator('.lf-pp__dot').count()), 'the default shows the changed dot');
    // Esc로 닫으면 버튼으로 돌아온다
    await p.keyboard.press('Escape'); await pop.waitFor({ state: 'detached' });
    expect(await menu.evaluate((el) => el === document.activeElement), 'Esc did not return the focus to the price button');

    // 3. 상태: 새것과 중고 포함으로 바꾸면 바로 반영 · 점 · 금액이 늘지 않고(싼 매물부터 채운다), 새로 고쳐도 유지된다 (작품에 저장). 중고만 고르는 선택지는 없다
    // 합계가 아니라 전량을 채운 줄로 견준다: 새것만으로 모자란 줄은 새것과 중고를 함께 보면 더 많은 수량이 확인되어 "확인한 금액"이 커질 수 있다
    const brickSub = async () => { const cells = await rowOf('Brick 2 x 4').or(rowOf('3001')).first().locator('td.lf-pp__r').allInnerTexts(); const v = cells.filter((x) => /^\$\d/.test(x.trim())).map((x) => Number(x.replace(/[^0-9.]/g, ''))); return v[v.length - 1]; };
    const brickNew = await brickSub();
    await menu.click(); await pop.waitFor();
    expect(await pop.getByRole('radio').count() === 4 && !(await pop.getByRole('radio', { name: /^Used$/ }).count()), 'the popover offers a used-only choice, or a wrong number of choices');
    await pop.getByRole('radio', { name: 'New and used' }).click();
    await menu.getByText('New and used').waitFor({ timeout: 30000 });
    await p.waitForFunction(() => !document.querySelector('[data-testid=price-menu-panel] [role=status]'), null, { timeout: 30000 });
    await p.keyboard.press('Escape');
    await strip.getByText(/\$\d/).first().waitFor();
    const lowUsed = await amount();
    await open(p, '&basis=lowest');
    const brickBoth = await brickSub(); expect(brickBoth <= brickNew, `new and used $${brickBoth} for the 3001 line is above new $${brickNew}`);
    expect(/Parts price by quantity/.test(await menu.innerText()) && /New and used/.test(await menu.innerText()), `after a reload the button reads “${await menu.innerText()}”`);
    expect(await amount() === lowUsed, 'the estimate changed after a reload');
    // 기준과 상태는 서로 독립이다: 평균으로 돌려도 중고는 그대로
    await menu.click(); await pop.waitFor(); await pop.getByRole('radio', { name: 'Average' }).click(); await p.waitForFunction(() => location.search.includes('basis=average'));
    await p.waitForFunction(() => /Average/.test(document.querySelector('[data-testid=price-menu]')?.textContent ?? ''), null, { timeout: 8000 });
    expect(/New and used/.test(await menu.innerText()), `changing the basis changed the condition: “${await menu.innerText()}”`);
    await p.keyboard.press('Escape');

    // 4. 줄을 펼치면 새것 값과 중고 값이 나란히, 이 줄만 새것으로 고를 수 있다 → 따로 고른 줄 1개 · 줄에 "새것" 표
    const brick = rowOf('Brick 2 x 4').or(rowOf('3001')).first();
    await brick.getByRole('button', { name: /^Show details for / }).click();
    const plan = table.locator('tr.lf-pp__open').getByTestId('line-plan'); await plan.waitFor();
    const vals = await plan.locator('.lf-pp__pickvalue').allInnerTexts();
    expect(vals.length === 2 && vals.every((v) => /^\$\d/.test(v)), `the two values are ${JSON.stringify(vals)}`);
    const num = (s) => Number(s.replace(/[^0-9.]/g, '')); expect(num(vals[1]) <= num(vals[0]), `new and used ${vals[1]} is dearer than new ${vals[0]}`);
    expect(await plan.getByRole('radio', { name: /^New and used/ }).isChecked(), `the line does not follow the whole list (new and used): new=${await plan.getByRole('radio', { name: /^New(?! and used)/ }).isChecked()} both=${await plan.getByRole('radio', { name: /^New and used/ }).isChecked()} menu=${await menu.innerText()}`);
    expect(!(await plan.getByTestId('line-plan-reset').count()), 'a line that follows the list offers “follow the whole list”');
    await shot(p, 'row-open');
    await plan.locator('label.lf-pp__pick').first().click(); // 첫 칸이 새것
    await plan.getByTestId('line-plan-reset').waitFor({ timeout: 15000 });
    await rowOf('3001').or(rowOf('Brick 2 x 4')).first().getByTestId('mark-cond').waitFor({ timeout: 8000 });
    await menu.click(); await pop.waitFor();
    expect(/Lines you picked yourself: 1/.test(await pop.getByTestId('price-picked').innerText()), 'the popover does not count the picked line');
    await p.keyboard.press('Escape');

    // 5. 줄을 따로 고른 채 전체를 새것으로 바꾸면 한 줄로 묻는다: "내가 고른 건 두기"는 닫기만, "전부 바꾸기"는 따로 고른 것을 지운다
    await menu.click(); await pop.waitFor(); await pop.getByRole('radio', { name: 'New', exact: true }).click();
    const ask = p.getByTestId('bulk-ask'); await ask.waitFor({ timeout: 30000 });
    expect(/You picked 1 lines yourself\. Switch all of them to new\?/.test(await ask.innerText()), `the question is “${await ask.innerText()}”`);
    await shot(p, 'bulk');
    await ask.getByTestId('bulk-keep').click(); await ask.waitFor({ state: 'detached' });
    await menu.click(); await pop.waitFor();
    expect(/Lines you picked yourself: 1/.test(await pop.getByTestId('price-picked').innerText()), 'keeping the picks cleared them');
    await p.keyboard.press('Escape');
    await menu.click(); await pop.waitFor(); await pop.getByRole('radio', { name: 'New and used' }).click(); await ask.waitFor({ timeout: 30000 });
    expect(/Switch all of them to new and used\?/.test(await ask.innerText()), 'the question does not name new and used');
    await ask.getByTestId('bulk-all').click(); await ask.waitFor({ state: 'detached' });
    await p.waitForFunction(() => !document.querySelector('[data-testid=price-picked]'), null, { timeout: 15000 }).catch(() => {});
    await p.keyboard.press('Escape');
    await menu.click(); await pop.waitFor();
    expect(!(await pop.getByTestId('price-picked').count()), 'switch all left picked lines behind');
    await p.keyboard.press('Escape');
    // 전체 설정으로 되돌리기 (한 줄)
    await brick.getByRole('button', { name: /^(Show|Hide) details for / }).click().catch(() => {});

    // 새것과 중고를 함께 보면 가짜 시세의 재고(새것 · 중고 각 최대 660개)를 합쳐 700개를 채울 수 있어서, 모자란 모습은 새것만으로 본다
    await menu.click(); await pop.waitFor(); await pop.getByRole('radio', { name: 'New', exact: true }).click();
    await menu.getByText(/New$/).waitFor({ timeout: 30000 }); await p.waitForFunction(() => !document.querySelector('[data-testid=price-menu-panel] [role=status]'), null, { timeout: 30000 });
    await p.keyboard.press('Escape');
    // 6. 수량 부족: 수량 기준 부품가에서 주황 3004 × 700은 싼 매물을 다 합쳐도 모자라다 — 평균으로 이어 채우지 않고 확인한 수만 보인다.
    //    가격 띠는 완성 합계 대신 "가격 확인 n/m개 · 미확인 이유", 줄에는 "일부만 확인" 표, 펼치면 부족한 수
    await open(p, '&basis=lowest');
    await strip.getByTestId('price-partial').waitFor({ timeout: 10000 });
    expect(/^Prices confirmed: [\d,]+\/[\d,]+ pieces$/.test(await strip.getByTestId('price-partial').innerText()), `the strip says “${await strip.getByTestId('price-partial').innerText()}”`);
    expect(/Short on stock: [\d,]+ pieces/.test(await strip.getByTestId('price-missing').innerText()), `the strip says “${await strip.getByTestId('price-missing').innerText()}”`);
    expect(!(await strip.getByText(/^About \$/).count()), 'the strip shows a finished total while pieces are unconfirmed');
    const orange = table.locator('tbody tr:not(.lf-pp__open)', { has: p.locator('[data-testid=mark-short], [data-testid=mark-partial]') }).first();
    await orange.waitFor(); await orange.getByRole('button', { name: /^Show details for / }).click();
    const short = table.locator('tr.lf-pp__open').getByTestId('status-short'); await short.waitFor();
    expect(/of the 700 needed/.test(await short.innerText()), `the shortage note is “${await short.innerText()}”`);
    // 부분 줄의 비교 카드: 확인된 수량만의 평균에 전량을 곱한 소계를 만들지 않는다 (표의 소계와 같은 값만, 아니면 —)
    const subs = await table.locator('tr.lf-pp__open .lf-pp__picksub').allInnerTexts();
    // 새것 칸은 모자라서 —. 새것과 중고 포함 칸은 중고까지 합치면 700개가 채워질 때만 금액이고, 그때는 단가 × 700 (확인된 일부의 평균에 전량을 곱한 값이 아니라 전량을 채운 값)
    const units = (await table.locator('tr.lf-pp__open .lf-pp__pickvalue').allInnerTexts()).map(num);
    expect(subs.length === 2 && subs[0].trim() === 'Subtotal —', `the New card shows a subtotal for a short line: ${JSON.stringify(subs)}`);
    if (subs[1].trim() !== 'Subtotal —') expect(Math.abs(num(subs[1]) - units[1] * 700) <= num(subs[1]) * 0.01 + 1, `the New and used subtotal ${subs[1]} is not unit ${units[1]} × 700`);
    expect(!(await strip.getByTestId('price-total').count()), 'the strip shows a finished total while the line is short');
    expect(/\$\d/.test(await strip.getByTestId('price-confirmed').innerText()), 'the confirmed-so-far amount is missing');
    await shot(p, 'shortage');
    // 평균 기준에서는 평균으로 이어 채운 줄이 없다 — 있는 재고만큼은 평균 단가로 쳐서 "평균가 기준 추정"으로 보인다
    await open(p, '&basis=average');
    expect(!(await panel.getByTestId('mark-average').count()) && !(await strip.getByTestId('basis-fallback').count()), 'the old “priced at the average” marks are back');

    // 7. 방문자는 필터 버튼을 못 본다
    const guest = await b.newContext({ viewport: { width: 1440, height: 900 } }); const g = await guest.newPage();
    await g.goto(`${editor.replace('/studio', '')}?tab=parts`, { waitUntil: 'networkidle' });
    expect(!(await g.getByTestId('price-menu').count()), 'a visitor sees the price button');
    await guest.close();

    // 8. axe 라이트 · 다크: 닫힌 채 · 팝오버 열린 채 · 줄 펼친 채
    const storageState = await p.context().storageState(); const problems = [];
    for (const theme of ['light', 'dark']) {
      const c = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
      await c.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
      const q = await c.newPage(); await q.goto(`${editor}?tab=parts&basis=lowest`, { waitUntil: 'networkidle' }); await q.waitForSelector('html[data-hydrated]', { state: 'attached' });
      const scan = async (where) => { await settle(q); const r = await new AxeBuilder({ page: q }).withTags(['wcag2a', 'wcag2aa']).analyze();
        for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) problems.push(`${theme} ${where}: ${v.id} × ${v.nodes.length} — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`); };
      await scan('closed');
      await q.getByTestId('price-menu').click(); await q.getByRole('dialog', { name: 'Pricing' }).waitFor(); await q.getByTestId('price-basis-help').click(); await scan('popover');
      await shot(q, `popover-${theme}`); await q.keyboard.press('Escape');
      await q.locator('#se-panel-parts tbody tr:not(.lf-pp__open)', { has: q.locator('[data-testid=mark-short], [data-testid=mark-partial]') }).first().getByRole('button', { name: /^Show details for / }).click();
      await q.locator('#se-panel-parts tr.lf-pp__open [data-testid=line-plan]').waitFor(); await scan('line open'); await shot(q, `row-${theme}`);
      await c.close();
    }
    expect(!problems.length, `axe: ${problems.join('; ')}`);

    // 9. 휴대폰 390px: 필터 줄이 두 줄(칩 · 정렬 + 버튼), 시트로 열림, 가로 넘침 없음, 누르는 칸 44px
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await phone.addInitScript(() => { try { localStorage.setItem('lefa.studioPhoneNotice.v1', String(Date.now())); } catch { /* 저장소를 못 쓰면 그대로 */ } });
    const m = await phone.newPage(); await m.goto(`${editor}?tab=parts&basis=lowest`, { waitUntil: 'networkidle' }); await m.waitForSelector('html[data-hydrated]', { state: 'attached' });
    const wide = () => m.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(await wide() <= 1, `the Parts tab is ${await wide()}px wider than a phone`);
    const mb = await m.getByTestId('price-menu').boundingBox(); expect(mb && mb.height >= 44 - 1 && mb.width >= 150, `the phone price button is ${mb?.width}×${mb?.height}`);
    await shot(m, 'phone');
    await m.getByTestId('price-menu').tap();
    const sheet = m.getByTestId('price-menu-panel'); await sheet.waitFor(); await settle(m);
    expect(await sheet.getAttribute('role') === 'dialog' && await sheet.getAttribute('aria-modal') === 'true', 'the phone popover is not a modal sheet');
    const sb = await sheet.boundingBox(); expect(sb && Math.abs(sb.y + sb.height - 844) <= 1 && sb.width >= 389, `the sheet is not at the bottom: ${JSON.stringify(sb)}`);
    expect(await wide() <= 1, 'the open sheet scrolls the page sideways');
    const tiny = await sheet.evaluate((el) => [...el.querySelectorAll('button, label.lf-pp__opt')].filter((x) => x.offsetParent).map((x) => { const r = x.getBoundingClientRect(); return { s: (x.getAttribute('aria-label') ?? x.textContent ?? '').trim().slice(0, 24), w: Math.round(r.width), h: Math.round(r.height) }; }).filter((x) => x.w < 44 || x.h < 44));
    expect(!tiny.length, `targets under 44px in the sheet: ${JSON.stringify(tiny)}`);
    await shot(m, 'phone-sheet');
    await m.getByRole('button', { name: 'Close' }).tap(); await sheet.waitFor({ state: 'detached' });
    expect(await m.getByTestId('price-menu').evaluate((el) => el === document.activeElement), 'closing the sheet did not return the focus to the button');
    // 폰에서 줄을 펼쳐 고르기: 카드 안에서 두 칸이 44px 이상
    await m.locator('.lf-pp__cards li').first().getByRole('button', { name: /^Show details for / }).tap();
    const picks = m.locator('.lf-pp__cards li .lf-pp__pick').first(); await picks.waitFor();
    for (const x of await m.locator('.lf-pp__cards li .lf-pp__pick').all()) { const bx = await x.boundingBox(); expect(bx && bx.height >= 44 - 1, `a phone pick is ${bx?.height}px tall`); }
    expect(await wide() <= 1, 'the open card scrolls the page sideways');
    await shot(m, 'phone-row');
  },
};
