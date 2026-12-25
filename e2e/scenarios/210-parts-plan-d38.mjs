// 개인 구매 계획 화면 (D38 S2): 위에 "내가 더 살 부품 N개" + "예상 부품가"(배송비 별도) + 줄어든 금액 문장 · 오른쪽 요약 하나 · "내 부품 사용" 스위치 ·
// "금액이 달라진 이유" = 단계 합이 정확히 맞을 때만 · 5열 표(부품 · 색상 · 살 수량 · 단가 · 소계 + 상태) · 줄 펼침(전체 · 보유 · 살 수량) ·
// 전부 보유(추가 구매 필요 없음 · 0원) · 재고 확인 실패(다시 시도 · 작품 전체 금액만) · axe 라이트 · 다크 · 휴대폰 390px(요약 + 카드 + 아래 고정 바) · 44px
import { AxeBuilder } from '@axe-core/playwright';
import { blXml, importParts, num, overflowX, planForWork, settle } from '../lib-plan.mjs';

export default {
  name: 'the personal purchase plan: one summary, my parts switch, an exact “why the amount changed”, five columns, expandable lines, nothing to buy, stock check failed',
  tags: ['parts', 'plan', 'a11y', 'mobile'],
  async run({ p, b, base, expect, artifacts }) {
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/210-${n}.png`, fullPage: true }); };
    // 내 부품: 빨강 3022 하나 (이 작품의 3022 빨강 둘 중 하나를 채운다). 공유 계정이라 앞 시나리오가 넣은 것이 더 있을 수 있다 — "0개"를 가정하지 않는다
    await importParts(p, { base, xml: blXml([['3022', 5, 1]]) });
    const { planUrl, listUrl } = await planForWork(p, { base, title: `E2E Plan ${Date.now().toString(36)}` });
    const sum = p.getByTestId('plan-summary');

    // 1. 요약: 살 부품 수 · 예상 부품가 · 배송비 별도 · 내 부품 효과 문장
    const pieces = num(await sum.getByTestId('plan-pieces').innerText()); const total = num(await sum.getByTestId('plan-total').innerText());
    expect(pieces > 0 && total > 0, `the summary shows ${pieces} pieces / ${total}`);
    expect((await sum.innerText()).includes('Shipping not included'), 'the summary does not say shipping is separate');
    expect(!/\b\d+ (shops?|sellers?)\b/i.test(await sum.innerText()), 'the summary claims a number of shops');
    await sum.getByTestId('plan-effect').waitFor({ timeout: 3000 });
    expect(/\d+/.test(await sum.getByTestId('plan-effect').innerText()), 'the effect sentence has no number');
    expect(await sum.getByTestId('plan-use-mine').count() === 1, 'there is no “Use my parts” switch in the summary');
    // 단추 하나: 번호 · 색을 확인할 줄이 있어도 데스크톱은 내보내기가 주 동작
    expect(await sum.getByTestId('plan-export').isVisible(), 'the summary has no export button');

    // 2. 금액이 달라진 이유: 접혀 있다. 펼치면 단계 합이 예상 부품가와 정확히 같다
    expect(await sum.getByTestId('plan-breakdown').count() === 0, 'the explanation shows before it is opened');
    await sum.getByTestId('plan-why').click();
    const why = sum.getByTestId('plan-breakdown'); await why.waitFor();
    // 값이 0인 단계 줄은 숨긴다: 처음(작품 전체)과 마지막(예상 부품가) 사이에 0이 아닌 줄만 있고, 보이는 줄을 더하면 합계가 된다
    const vals = (await why.locator('dd').allInnerTexts()).map(num);
    expect(vals.length >= 3 && vals.every((v, i) => i === 0 || i === vals.length - 1 || v !== 0), `the explanation shows a zero step: ${vals}`);
    const tot = vals.at(-1);
    expect(vals.slice(0, -1).reduce((a, c) => a + c, 0) === tot && tot === total, `the steps do not add up: ${vals} (summary ${total})`);
    expect(vals[1] < 0, `the own-parts step is ${vals[1]}, not a saving`);
    expect(!(await why.innerText()).includes('Price update'), 'a 0 “Price update” row is shown');
    // 효과 문장의 값 = 내 부품 단계 (3022 하나)
    const effect = await sum.getByTestId('plan-effect').innerText();
    expect(/Using 1 piece of my parts/.test(effect) && num(effect.replace(/^.*it is\s*/, '')) === -vals[1], `the effect sentence “${effect}” does not match the own-parts step ${vals[1]}`);
    await shot(p, 'breakdown');

    // 3. 표: 부품 · 색상 · 살 수량 · 단가 · 소계 + 상태 (넘는 열이 없다)
    const table = p.getByTestId('plan-table');
    const heads = (await table.locator('thead th').allInnerTexts()).map((x) => x.trim()).filter(Boolean);
    expect(heads.filter((h) => h !== 'Details').length === 6 && heads.slice(0, 5).join('|') === 'Part|Colour|To buy|Unit price|Subtotal', `the table headers are: ${heads}`);
    expect(await table.locator('tbody tr[data-testid=plan-row]').count() > 0, 'the table has no rows');
    // 해결할 줄(번호 확인)이 먼저, 그다음 소계 큰 순
    const subs = (await table.locator('tbody tr[data-testid=plan-row]:not([data-unresolved]) .lf-pl__sub').allInnerTexts()).map(num).filter((x) => !Number.isNaN(x));
    expect(JSON.stringify(subs) === JSON.stringify([...subs].sort((a, c) => c - a)), `the rows are not sorted by subtotal: ${subs}`);
    expect(await table.locator('tbody tr[data-testid=plan-row]').first().getAttribute('data-unresolved') !== null, 'the line that needs a check is not first');
    // 줄 펼침: 전체 · 보유 · 살 수량이 같은 자리에
    const firstOwned = table.locator('tbody tr[data-testid=plan-row]:not([data-unresolved])').first();
    await firstOwned.locator('.lf-pl__tog').click();
    const nums = table.getByTestId('plan-detail-nums'); await nums.waitFor();
    const dts = (await nums.locator('dt').allInnerTexts()).map((x) => x.trim());
    expect(dts.length === 3, `the line detail shows ${dts}`);
    const dd = (await nums.locator('dd').allInnerTexts()).map((x) => num(x.replace('−', '-')));
    expect(Math.abs(dd[0]) - Math.abs(dd[1]) === dd[2], `whole − owned ≠ to buy: ${dd}`);
    await shot(p, 'row-open');
    await firstOwned.locator('.lf-pl__tog').click();

    // 4. 내 부품 사용 끄기 → 작품 전체 수량으로 다시 계획한다: "내가 더 살 부품 N개"는 없고 "전체 예상 부품가"가 나온다 (금액은 늘거나 같고, 효과 문장은 사라진다)
    await sum.getByTestId('plan-use-mine').click({ force: true });
    await sum.getByTestId('plan-pieces').waitFor({ state: 'detached', timeout: 40000 });
    await sum.getByTestId('plan-total').waitFor({ timeout: 40000 });
    expect((await sum.innerText()).includes('Parts price for the whole work'), 'the whole-work summary does not say it is the whole-work price');
    const total2 = num(await sum.getByTestId('plan-total').innerText());
    expect(total2 >= total && await sum.getByTestId('plan-effect').count() === 0, `without my parts: ${total2} (before ${total}), effect ${await sum.getByTestId('plan-effect').count()}`);
    expect(await p.getByTestId('plan-table').locator('thead th').nth(2).innerText() === 'Qty', 'the whole-work table header is not “Qty”');
    await shot(p, 'whole');
    // 내 부품을 쓰지 않는 계획: "내 구매 목록"은 작품 전체와 같은 수량이라 카드를 숨기고 작품 전체가 기본이다
    await sum.getByTestId('plan-export').click(); const wd = p.getByTestId('fewest-drawer'); await wd.waitFor();
    expect(await wd.getByTestId('fewest-choice-need').count() === 0 && await wd.getByTestId('fewest-choice-all').isChecked(), 'with my parts off, the drawer still offers “My purchase list” (without my parts) as the default');
    await p.keyboard.press('Escape'); await wd.waitFor({ state: 'detached' });
    await sum.getByTestId('plan-use-mine').click({ force: true });
    await sum.getByTestId('plan-pieces').waitFor({ timeout: 40000 });
    expect(num(await sum.getByTestId('plan-pieces').innerText()) === pieces && num(await sum.getByTestId('plan-total').innerText()) === total, 'switching my parts back on does not give the same plan');

    // 5. 재고 확인 실패: 목록 화면에서 계획으로 들어갈 때 응답의 stock을 실패로 바꾼다 (화면 안 이동은 브라우저가 데이터를 읽는다)
    await p.goto(listUrl, { waitUntil: 'networkidle' });
    await p.route('**/api/load/wanted-plan**', async (route) => { const r = await route.fetch(); const j = JSON.parse(await r.text()); if (j.json?.data) j.json.data.stock = 'failed'; await route.fulfill({ response: r, body: JSON.stringify(j) }); });
    await p.getByRole('link', { name: 'Plan purchase' }).click(); await p.waitForURL(/\/plan$/);
    const fail = p.getByTestId('plan-stock-failed'); await fail.waitFor({ timeout: 15000 });
    expect(await p.getByTestId('plan-retry').isVisible(), 'a failed stock check has no retry button');
    expect(await p.getByTestId('plan-use-mine').isDisabled().catch(() => true), 'the my-parts switch stays usable while the check failed');
    expect(await p.getByTestId('plan-effect').count() === 0, 'a saving is claimed although the check failed');
    expect(await p.getByTestId('plan-breakdown').count() === 0, 'a breakdown is shown although the check failed');
    expect(num(await p.getByTestId('plan-total').innerText()) >= total, 'the failed state does not show the whole-work price');
    await shot(p, 'stock-failed');
    // 재고를 못 읽었을 때는 내 부품이 빠졌는지 알 수 없다: 서랍은 작품 전체만 준다
    await p.getByTestId('plan-export').click(); const fd = p.getByTestId('fewest-drawer'); await fd.waitFor();
    expect(await fd.getByTestId('fewest-choice-need').count() === 0 && await fd.getByTestId('fewest-choice-rare').count() === 0 && await fd.getByTestId('fewest-choice-all').isChecked(), 'a failed stock check still offers files that may already be without my parts');
    await p.keyboard.press('Escape'); await fd.waitFor({ state: 'detached' });
    // 이전 결과는 지우지 않는다 + 내보내기는 작품 전체가 먼저
    await p.unroute('**/api/load/wanted-plan**');
    await p.getByTestId('plan-retry').click();
    await fail.waitFor({ state: 'detached', timeout: 15000 });

    // 6. 전부 보유: 작품에서 만든 목록은 만들 때 내 부품을 이미 뺀 것이라, 부품 페이지에서 직접 만든 목록("내 부품으로 채워진 것")으로 본다.
    //    내 빨강 3022를 넉넉히 넣고 → 부품 페이지의 "Add to Wanted List"로 새 목록 → 계획: 추가 구매 필요 없음 · 0원
    await importParts(p, { base, xml: blXml([['3022', 5, 40]]) });
    await p.goto(`${base}/parts/3022`, { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'Add to Wanted List' }).click();
    const dlg = p.getByRole('dialog'); await dlg.getByLabel('Colour').selectOption({ label: 'Red' }); await dlg.getByLabel('Quantity').fill('2'); await dlg.getByLabel('List').selectOption('');
    await dlg.getByRole('button', { name: 'Add', exact: true }).click(); await dlg.waitFor({ state: 'detached', timeout: 8000 });
    await p.goto(`${base}/library?tab=wanted`, { waitUntil: 'networkidle' });
    await p.getByRole('link', { name: /My wanted parts/ }).first().click(); await p.waitForURL(/\/library\/wanted\/[0-9a-f-]{36}$/);
    await p.getByRole('link', { name: 'Plan purchase' }).click(); await p.waitForURL(/\/plan$/);
    await p.getByRole('button', { name: 'Make a plan' }).click();
    const nothing = p.getByTestId('plan-nothing'); await nothing.waitFor({ timeout: 40000 });
    expect(num(await p.getByTestId('plan-total').innerText()) === 0, `the all-owned state shows ${await p.getByTestId('plan-total').innerText()}`);
    expect(await p.getByTestId('plan-table').count() === 0, 'the all-owned plan still shows a table of things to buy');
    expect(await p.getByTestId('plan-see-whole').count() === 1, 'the all-owned state has no way to look at the whole work');
    expect(await p.getByTestId('plan-export').count() === 0 || !(await p.getByTestId('plan-export').isVisible()), 'the all-owned state offers an export');
    await shot(p, 'nothing');

    // 7. axe 라이트 · 다크 (펼친 이유 · 펼친 줄)
    const storageState = await p.context().storageState();
    const problems = [];
    for (const theme of ['light', 'dark']) {
      const c = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
      await c.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
      const q = await c.newPage(); await q.goto(planUrl, { waitUntil: 'networkidle' }); await q.waitForSelector('html[data-hydrated]', { state: 'attached' });
      await q.getByTestId('plan-why').click(); await q.getByTestId('plan-breakdown').waitFor();
      await q.getByTestId('plan-table').locator('.lf-pl__tog').first().click(); await q.getByTestId('plan-detail-nums').waitFor(); await settle(q);
      const r = await new AxeBuilder({ page: q }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) problems.push(`${theme}: ${v.id} × ${v.nodes.length} — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
      await c.close();
    }
    expect(!problems.length, `axe: ${problems.join('; ')}`);

    // 8. 휴대폰 390px: 요약 → 카드 → 아래 고정 바(금액 + 동작 하나). 가로 넘침 없음, 누르는 칸 44px
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await phone.addInitScript(() => { try { localStorage.setItem('lefa.studioPhoneNotice.v1', String(Date.now())); } catch { /* 저장소를 못 쓰면 그대로 */ } });
    const m = await phone.newPage(); await m.goto(planUrl, { waitUntil: 'networkidle' }); await m.waitForSelector('html[data-hydrated]', { state: 'attached' });
    expect(await overflowX(m) <= 1, `the plan scrolls sideways on a phone (${await overflowX(m)}px)`);
    expect(await m.locator('[data-testid=plan-table] thead').evaluate((el) => getComputedStyle(el).display === 'none'), 'the phone keeps the table header');
    // 아래 고정 바: 판매자 인지 3가지 비교(SELLER_PLANS, E2E 기본 켬)가 켜져 있으면 예전 단일 계획 바는 숨고 3가지 비교의 바(sp-bar)가 그 자리를 쓴다 (#315, 231이 따로 본다).
    // 꺼져 있을 때(E2E_SELLER_PLANS=0)만 예전 바와 "확인할 N종 보기 → 내보내기" 흐름을 본다
    const withSellers = await m.locator('.lf-pl[data-sellers]').count() === 1;
    const pbar = m.getByTestId(withSellers ? 'sp-bar' : 'plan-bar'); await pbar.waitFor();
    const pb = await pbar.boundingBox(); expect(pb && Math.abs(pb.y + pb.height - 844) <= 1, `the bar is not at the bottom: ${JSON.stringify(pb)}`);
    expect(await pbar.evaluate((el) => getComputedStyle(el).position === 'fixed'), 'the phone bar is not fixed');
    expect(await pbar.locator('button').count() === 1, 'the phone bar has more than one action');
    if (withSellers) expect(await m.getByTestId('plan-bar').isVisible() === false, 'the single-plan bar shows next to the 3-plan bar');
    else {
      // 확인할 줄이 있으면 첫 동작은 "확인할 N종 보기", 누르면 그 줄로 가고 다음 동작은 내보내기
      const review = m.getByTestId('plan-review');
      if (await review.count()) { await review.tap(); await m.getByTestId('plan-export-bar').waitFor({ timeout: 5000 }); }
    }
    // "확인할 N종 보기"는 그 줄을 펼쳐 보여 준다. 아직 안 펼쳐졌으면 첫 줄을 누른다
    await m.getByTestId('plan-detail-nums').first().waitFor({ timeout: 2500 }).catch(() => m.getByTestId('plan-table').locator('.lf-pl__tog').first().tap()); // 펼치는 것은 잠시 뒤라 먼저 기다린 다음에만 누른다
    await m.getByTestId('plan-detail-nums').first().waitFor({ timeout: 8000 }).catch(async () => { throw new Error(`the opened line is not visible: ${JSON.stringify(await m.getByTestId('plan-detail-nums').evaluateAll((els) => els.map((e) => ({ d: getComputedStyle(e).display, r: e.getBoundingClientRect().toJSON(), tr: getComputedStyle(e.closest('tr')).display, td: getComputedStyle(e.closest('td')).display }))))}`); }); await settle(m);
    expect(await overflowX(m) <= 1, 'an opened line scrolls the phone sideways');
    const tiny = await m.evaluate(() => [...document.querySelectorAll('.lf-pl button, .lf-pl a.ult-button, .lf-pl summary, .lf-pl label')].filter((x) => x.offsetParent).map((x) => ({ x, r: x.getBoundingClientRect() })).filter(({ r }) => r.width > 0 && (r.height < 44 || r.width < 44)).map(({ x, r }) => `${x.tagName}.${x.className} ${(x.getAttribute('aria-label') ?? x.textContent ?? '').trim().slice(0, 24)} ${Math.round(r.width)}x${Math.round(r.height)}`));
    expect(!tiny.length, `targets under 44px on the phone plan: ${[...new Set(tiny)].join(' | ')}`);
    await shot(m, 'phone');
    await phone.close();
  },
};
