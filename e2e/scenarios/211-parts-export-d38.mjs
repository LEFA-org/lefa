// 구매 목록 내보내기 대조 (D38 S4 · PRD): 서랍의 받기 전 확인 = 표와 같은 줄 수/개수 · 번호/색을 확인하지 않은 줄은 "확인한 항목만 내보내기"를 직접 골랐을 때만 빠지고,
// 뺀 품목과 수량이 서랍과 파일 끝 메모에 적힌다 · 두 파일(구하기 어려운 부품/나머지)은 합쳐서 전체와 같고 겹치지 않는다 + 전체 파일과 함께 가져오지 말라는 안내 ·
// 가격이 없는 줄도 번호/색이 맞으면 들어간다 · 재고가 모자라도 원하는 수량은 그대로 · 파일에 가격 칸이 없다 · axe 라이트 · 다크 · 휴대폰 390px
import { AxeBuilder } from '@axe-core/playwright';
import { ORANGE, overflowX, planForWork, settle, xmlItems, xmlQty } from '../lib-plan.mjs';

export default {
  name: 'the export drawer reconciles with the plan: counts match the table, unconfirmed lines are left out only when chosen (and listed), the two split files add up',
  tags: ['parts', 'plan', 'a11y', 'mobile'],
  async run({ p, b, base, expect, artifacts }) {
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/211-${n}.png` }); };
    const { planUrl } = await planForWork(p, { base, title: `E2E Export ${Date.now().toString(36)}` });
    const get = async (href) => (await p.request.get(new URL(href, base).toString())).text();
    const href = async (loc) => loc.getAttribute('href');

    // 표의 종 수 · 살 수량 (열 머리글 "To buy"의 합).
    const rows = p.getByTestId('plan-table').locator('tbody tr[data-testid=plan-row]');
    const kinds = await rows.count();
    const tableQty = (await rows.locator('.lf-pl__qty').allInnerTexts()).reduce((n, t) => n + Number(t.replace(/\D/g, '')), 0);
    expect(kinds > 0 && tableQty > 0, `the table is empty (${kinds}, ${tableQty})`);
    const unresolved = await p.getByTestId('plan-table').locator('tbody tr[data-unresolved]').count();
    expect(unresolved >= 1, 'the plan has no line that needs a number or colour check (3829c01)');

    await p.getByTestId('plan-export').click();
    const drawer = p.getByTestId('fewest-drawer'); await drawer.waitFor({ timeout: 5000 });
    const count = drawer.getByTestId('fewest-count');
    await count.getByText(/Matches|Doesn’t match/).waitFor({ timeout: 8000 });

    // 1. 내 구매 목록(기본): 확인 안 된 줄도 파일에 들어가고(기본), 서랍의 수는 표와 같다
    expect(await count.getByText(/^Matches/).count() === 1, `the drawer does not match the plan:\n${await count.innerText()}`);
    const wholeNeed = await get(await href(drawer.getByTestId('fewest-xml')));
    expect(xmlItems(wholeNeed).length === kinds && xmlQty(wholeNeed) === tableQty, `the file has ${xmlItems(wholeNeed).length} items / ${xmlQty(wholeNeed)} pieces, the table ${kinds} / ${tableQty}`);
    expect(/<ITEMID>3829c01<\/ITEMID>/.test(wholeNeed), 'the unconfirmed line is missing from the default file');
    expect(!/MAXPRICE/.test(wholeNeed) && !/<PRICE>/.test(wholeNeed), 'the file has a price column');
    expect(!/Left out because/.test(wholeNeed), 'the default file has a left-out memo although nothing was left out');
    // 재고가 빠듯해도 원하는 수량은 그대로: 주황 3004는 ORANGE개 (새것 · 중고로 나뉠 수 있다)
    expect(xmlItems(wholeNeed).filter((x) => x.startsWith('3004:4:')).reduce((n, x) => n + Number(x.split('=')[1]), 0) === ORANGE, `the orange bricks changed: ${xmlItems(wholeNeed)}`);
    expect(await drawer.getByTestId('fewest-left-out').count() === 0, 'the drawer warns about left-out lines before the user chose that');

    // 2. 확인한 항목만 내보내기: 직접 고르면 그 줄만 빠지고, 뺀 것이 서랍에 · 파일 끝에 적힌다
    const only = drawer.getByTestId('fewest-checked-only'); await only.check();
    const left = drawer.getByTestId('fewest-left-out'); await left.waitFor({ timeout: 8000 });
    expect(/×1/.test(await left.innerText()), `the left-out line does not show its quantity:\n${await left.innerText()}`);
    await count.getByText(/^Matches/).waitFor({ timeout: 8000 }); // 파일 + 뺀 것 = 계획
    const link = drawer.getByTestId('fewest-xml'); expect(/unconfirmed=0/.test(await href(link)), 'the checked-only file link does not ask for it');
    const checked = await get(await href(link));
    expect(!/<ITEMID>3829c01<\/ITEMID>/.test(checked), 'the unconfirmed line is still in the checked-only file');
    expect(xmlItems(checked).length === kinds - 1 && xmlQty(checked) === tableQty - 1, `checked-only file: ${xmlItems(checked).length} / ${xmlQty(checked)}`);
    expect(/Left out because you chose to export checked lines only/.test(checked) && /3829c01|Steering/.test(checked.slice(checked.indexOf('Left out'))), `no memo at the end of the file:\n${checked.slice(-400)}`);
    expect(checked.trimEnd().endsWith('-->'), 'the memo is not at the end of the file');
    await shot(p, 'checked-only');
    await only.uncheck(); await left.waitFor({ state: 'detached', timeout: 8000 });

    // 3. 구하기 어려운 부품 먼저: 두 파일 + 안내. 합 = 내 구매 목록, 겹침 없음, 전체 파일과 함께 가져오지 말라는 메모
    await drawer.getByTestId('fewest-choice-rare').check();
    await count.getByText(/^Matches/).waitFor({ timeout: 8000 });
    const rare = await get(await href(drawer.getByTestId('fewest-rare'))); const rest = await get(await href(drawer.getByTestId('fewest-rest')));
    expect(JSON.stringify([...xmlItems(rare), ...xmlItems(rest)].sort()) === JSON.stringify(xmlItems(wholeNeed)), `rare + rest ≠ my purchase list: ${xmlItems(rare)} + ${xmlItems(rest)} vs ${xmlItems(wholeNeed)}`);
    expect(xmlItems(rare).length > 0, 'the hard-to-find file is empty');
    const ids = (x) => xmlItems(x).map((i) => i.split('=')[0]);
    expect(!ids(rare).some((i) => ids(rest).includes(i)), `an item is in both files: ${ids(rare)} / ${ids(rest)}`);
    expect(/Don't import it together with the whole list/.test(rare) && /Don't import it together with the whole list/.test(rest), 'the split files do not warn against importing them with the whole file');
    expect((await drawer.innerText()).includes('doubles the quantities'), 'the drawer does not warn about double import');
    // 확인한 항목만 + 두 파일: 합 + 뺀 것 = 내 구매 목록
    await only.check(); await left.waitFor({ timeout: 8000 });
    const rare2 = await get(await href(drawer.getByTestId('fewest-rare'))); const rest2 = await get(await href(drawer.getByTestId('fewest-rest')));
    expect(xmlQty(rare2) + xmlQty(rest2) + 1 === xmlQty(wholeNeed) && !ids(rare2).concat(ids(rest2)).includes('3829c01'), `checked-only split files: ${xmlQty(rare2)} + ${xmlQty(rest2)} (+1 left out) vs ${xmlQty(wholeNeed)}`);
    expect(/Left out because/.test(rare2) && /Left out because/.test(rest2), 'the split files lack the left-out memo');
    await only.uncheck();

    // 4. 작품 전체: 내 부품과 내가 바꾼 조건을 섞지 않은 작품 부품 목록. 표/계획과 맞다는 말은 하지 않는다
    await drawer.getByTestId('fewest-choice-all').check();
    await count.getByText(/^This file/).waitFor({ timeout: 8000 });
    expect(await count.getByText(/Matches|Doesn’t match/).count() === 0, 'the whole-work file claims to match the plan');
    expect(await drawer.getByTestId('fewest-checked-only').count() === 0, 'the whole-work choice offers checked-only');
    const whole = await get(await href(drawer.getByTestId('fewest-xml')));
    expect(xmlItems(whole).length > 0 && !/MAXPRICE/.test(whole), 'the whole-work file is empty or has a price column');
    // "확인한 항목만"을 켠 채 작품 전체로 바꿔도 그 선택이 새지 않는다: 직접 고르지 않은 줄이 조용히 빠지면 안 된다
    await drawer.getByTestId('fewest-choice-need').check(); await only.check(); await left.waitFor({ timeout: 8000 });
    await drawer.getByTestId('fewest-choice-all').check();
    expect(await only.count() === 0, 'the checked-only box stays on the whole-work choice');
    const leakHref = await href(drawer.getByTestId('fewest-xml'));
    expect(!/unconfirmed=0/.test(leakHref), `the whole-work link still asks for checked-only: ${leakHref}`);
    const whole2 = await get(leakHref);
    expect(JSON.stringify(xmlItems(whole2)) === JSON.stringify(xmlItems(whole)) && !/Left out because/.test(whole2), 'the whole-work file lost lines after checked-only was switched on');
    await drawer.getByTestId('fewest-choice-need').check(); expect(!(await only.isChecked()), 'checked-only was kept after leaving the whole-work choice');
    await drawer.getByTestId('fewest-close').click(); await drawer.waitFor({ state: 'detached' });

    // 5. axe 라이트 · 다크 (확인한 항목만 + 뺀 줄 경고가 보이는 상태)
    const storageState = await p.context().storageState();
    const problems = [];
    for (const theme of ['light', 'dark']) {
      const c = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
      await c.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
      const q = await c.newPage(); await q.goto(planUrl, { waitUntil: 'networkidle' }); await q.waitForSelector('html[data-hydrated]', { state: 'attached' });
      await q.getByTestId('plan-export').click(); const d = q.getByTestId('fewest-drawer'); await d.waitFor();
      await d.getByTestId('fewest-checked-only').check(); await d.getByTestId('fewest-left-out').waitFor({ timeout: 8000 }); await settle(q);
      await shot(q, `left-out-${theme}`);
      const r = await new AxeBuilder({ page: q }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) problems.push(`${theme}: ${v.id} × ${v.nodes.length} — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
      await c.close();
    }
    expect(!problems.length, `axe: ${problems.join('; ')}`);

    // 6. 휴대폰 390px: 시트에서도 같은 대조 · 가로 넘침 없음 · 누르는 칸 44px · 닫으면 연 단추로 초점
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await phone.addInitScript(() => { try { localStorage.setItem('lefa.studioPhoneNotice.v1', String(Date.now())); } catch { /* 저장소를 못 쓰면 그대로 */ } });
    const m = await phone.newPage(); await m.goto(planUrl, { waitUntil: 'networkidle' }); await m.waitForSelector('html[data-hydrated]', { state: 'attached' });
    if (await m.getByTestId('plan-review').isVisible()) await m.getByTestId('plan-review').tap();
    // 판매자 비교 결과가 있으면 아래 고정 바는 "BrickLink에서 구매 준비"(같은 서랍을 연다)가 맡는다
    const bar = m.getByTestId(await m.getByTestId('sp-prepare-bar').count() ? 'sp-prepare-bar' : 'plan-export-bar'); await bar.tap();
    const sheet = m.getByTestId('fewest-drawer'); await sheet.waitFor(); await sheet.getByTestId('fewest-count').getByText(/^Matches/).waitFor({ timeout: 8000 }); await settle(m);
    await sheet.getByTestId('fewest-checked-only').check(); await sheet.getByTestId('fewest-left-out').waitFor({ timeout: 8000 });
    expect(await overflowX(m) <= 1, 'the sheet with a left-out warning scrolls sideways');
    const tiny = await sheet.evaluate((el) => [...el.querySelectorAll('a[href], button, summary, input')].filter((x) => x.offsetParent).map((x) => { const r = (x.closest('label') ?? x).getBoundingClientRect(); return { s: (x.getAttribute('aria-label') ?? x.textContent ?? '').trim().slice(0, 24), w: Math.round(r.width), h: Math.round(r.height) }; }).filter((x) => x.h < 44 || x.w < 44));
    expect(!tiny.length, `targets under 44px in the sheet: ${JSON.stringify(tiny)}`);
    await shot(m, 'phone-left-out');
    await m.keyboard.press('Escape'); await sheet.waitFor({ state: 'detached', timeout: 5000 });
    expect(await bar.evaluate((el) => el === document.activeElement), 'closing the sheet did not return the focus to the bar button');
    await phone.close();
  },
};
