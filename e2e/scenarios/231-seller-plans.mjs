// 구매 계획 3가지 비교 (SELLER_PLANS · S5): 구매 계획 맨 위 카드 3장(부품값 최저 · 균형(추천) · 판매자 최소)과 합계 · 카드를 고르면 판매자별 표와 아래 합계가 바뀐다 · 배송지를 바꾸면 다시 계산(다른 나라는 세금 미포함) ·
// 진행 줄(한 문장 role=status) · 못 채운 부품 경고 하나 · 매장 링크(?itemID) · 목록 복사(기존 Wanted List XML) · 꺼짐 · 한도 · 실패 안내 ·
// 작품 Parts 탭 요약 카드(같은 합계 · 구매 계획 링크 · 창작자용 선택기 없음) · axe 라이트 · 다크 · 휴대폰 390px 가로 넘침 없음 · 누르는 칸 44px.
// E2E_SELLER_PLANS=0 으로 돌리면 꺼진 모습만 본다: 응답에 sellerPlans 키가 없고 화면은 예전 그대로
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';
import { num, overflowX, planForWork, settle, xmlItems, xmlQty } from '../lib-plan.mjs';

const IDS = ['cheapest', 'balanced', 'fewest'];

// 계산 근거 상자(접힘이 기본): 펼쳐 설명 문구를 본다
const openBasis = async (page) => { const tr = page.getByTestId('sp-basis-box').locator('.ult-accordion__trigger'); if (await tr.getAttribute('aria-expanded') !== 'true') await tr.click(); await page.getByTestId('sp-ship-legend').evaluate((el) => new Promise((r) => { const t0 = Date.now(); const f = () => (!el.closest('[inert]') || Date.now() - t0 > 3000 ? r() : requestAnimationFrame(f)); f(); })); await page.waitForTimeout(250); };

// 실제/추정 칩이 깨지지 않았는지: 아이콘 14px · 아이콘과 글자가 한 줄(세로 가운데) · 둘 사이 간격 · 칩 높이 고정 · 금액 숫자와 겹치지 않음
const chipProblems = (page) => page.evaluate(() => {
  const out = []; const chips = [...document.querySelectorAll('.lf-ps__chip')].filter((c) => c.getClientRects().length);
  if (!chips.length) out.push('no chips on the page');
  const amounts = [...document.querySelectorAll('[data-testid=sp-card-ship], [data-testid=sp-seller-ship], [data-testid=sp-card-total]')].filter((a) => a.getClientRects().length).map((a) => a.getBoundingClientRect());
  for (const c of chips) {
    const r = c.getBoundingClientRect(); const svg = c.querySelector('svg').getBoundingClientRect(); const lab = c.querySelector('.ult-tag__label'); const tr = document.createRange(); const tn = [...lab.childNodes].find((n) => n.nodeType === 3); if (!tn) { out.push('chip has no text'); continue; } tr.selectNodeContents(tn); const t = tr.getBoundingClientRect();
    const name = c.textContent.trim();
    if (Math.round(r.height) !== 22) out.push(`${name}: height ${r.height}`);
    if (Math.round(svg.width) !== 14 || Math.round(svg.height) !== 14) out.push(`${name}: icon ${svg.width}x${svg.height}`);
    if (Math.abs((svg.top + svg.height / 2) - (r.top + r.height / 2)) > 1.5) out.push(`${name}: icon is off the vertical centre`);
    if (Math.abs((t.top + t.height / 2) - (r.top + r.height / 2)) > 2.5) out.push(`${name}: text is off the vertical centre`);
    if (t.left - svg.right < 3) out.push(`${name}: icon touches the text (${(t.left - svg.right).toFixed(1)}px)`);
    if (svg.left - r.left < 6 || r.right - t.right < 6) out.push(`${name}: icon or text touches the outline`);
    if (c.scrollWidth > c.clientWidth + 1) out.push(`${name}: content overflows the chip`);
    if (getComputedStyle(c).whiteSpace !== 'nowrap') out.push(`${name}: label can wrap`);
    for (const a of amounts) if (r.left < a.right && r.right > a.left && r.top < a.bottom && r.bottom > a.top) out.push(`${name}: overlaps an amount`);
  }
  return out;
});

export default {
  name: 'seller plans: 3 cards with totals and a recommended balanced plan, plan choice changes the seller table and bottom total, destination recompute, progress line, one uncovered alert, store links, copy list, off/limit/failed, studio parts summary, axe, phone',
  tags: ['parts', 'plan', 'sellers', 'a11y', 'mobile'],
  async run({ p, b, base, expect, artifacts }) {
    const OFF = process.env.E2E_SELLER_PLANS === '0';
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/231-${n}.png`, fullPage: true }); };
    // 공용 계정은 앞 시나리오들이 판매자 조회 횟수(한 시간에 6번)를 이미 썼다 — 이 시나리오의 시작 조건으로 그 횟수를 비운다
    execFileSync('psql', [process.env.DATABASE_URL, '-c', "delete from rate_hits where key like 'seller-plans:%'"], { stdio: 'ignore' });
    const { id: workId, listId, planUrl } = await planForWork(p, { base, title: `E2E Sellers ${Date.now().toString(36)}` });
    const loadJson = async (page, dest) => page.evaluate(async ({ listId, dest }) => {
      const q = dest ? `&dest=${dest}` : '';
      const r = await fetch(`/api/load/wanted-plan?__p=${encodeURIComponent(JSON.stringify({ id: listId }))}&__path=/library/wanted/${listId}/plan${q}`, { credentials: 'same-origin' });
      return JSON.parse(await r.text());
    }, { listId, dest });

    // 0. 꺼짐: 응답에 키가 없고, 화면은 예전 그대로 (3가지 비교 · 구매 비용 카드 없음)
    if (OFF) {
      await p.waitForTimeout(2500); await p.goto(planUrl, { waitUntil: 'networkidle' });
      const j = await loadJson(p);
      expect(j.json?.data && !('sellerPlans' in j.json.data), 'the load response has a sellerPlans key although the flag is off');
      expect(await p.getByTestId('seller-plans').count() === 0 && await p.getByTestId('plan-summary').isVisible(), 'the plan screen changed although the flag is off');
      expect(await p.getByTestId('sp-bar').count() === 0, 'the 3-plan bottom bar is on the page although the flag is off');
      await p.goto(`${base}/projects/${workId}?tab=parts`, { waitUntil: 'networkidle' });
      expect(await p.getByTestId('seller-plans-card').count() === 0, 'the Parts tab shows the 3-plan card although the flag is off');
      return;
    }

    // 1. 결과가 나올 때까지 (계획이 막 끝난 직후라 판매자 작업이 도는 중일 수 있다 — 진행 줄이 나올 수도 있다)
    const cardsBox = p.getByTestId('sp-cards');
    for (let i = 0; i < 40 && !(await cardsBox.isVisible().catch(() => false)); i++) { await p.waitForTimeout(1500); if (!(await p.getByTestId('sp-progress').isVisible().catch(() => false))) await p.reload({ waitUntil: 'networkidle' }); }
    await cardsBox.waitFor({ timeout: 5000 });
    const card = (id) => p.getByTestId(`sp-card-${id}`);
    const totalOf = async (id) => num(await card(id).getByTestId('sp-card-total').innerText());

    // 2. 카드 3장: 순서 · 합계 · 균형이 추천이고 처음 골라져 있다 · 추천 표시는 한 곳
    const order = await p.locator('[data-testid=sp-cards] .lf-ps__plan').evaluateAll((els) => els.map((e) => e.dataset.plan));
    expect(JSON.stringify(order) === JSON.stringify(IDS), `the card order is ${order}`);
    const totals = {}; for (const id of IDS) { totals[id] = await totalOf(id); expect(totals[id] > 0, `${id} total is ${totals[id]}`); }
    expect(/Lowest parts price/.test(await card('cheapest').innerText()) && /Cheapest on parts alone\. Shipping may cost more\./.test(await card('cheapest').innerText()) && !/Lowest price/.test(await p.getByTestId('sp-cards').innerText()), `the cheapest card is named: ${(await card('cheapest').innerText()).slice(0, 120)}`);
    // 안내 줄은 하나로 묶여 접혀 있다(기본 접힘, 한 줄 요약 + 44px 펼침 단추). 펼치면 항목별 설명이 나온다
    { const tr = p.getByTestId('sp-basis-box').locator('.ult-accordion__trigger'); const tb = await tr.boundingBox();
      expect(await tr.getAttribute('aria-expanded') === 'false' && tb && tb.height >= 43.5, `the basis box trigger: ${JSON.stringify(tb)} ${await tr.getAttribute('aria-expanded')}`);
      expect(/Includes estimates/.test(await p.getByTestId('sp-basis-sum').innerText()) && await p.getByTestId('sp-ship-legend').evaluate((el) => !!el.closest('[inert]')), 'the collapsed box has no summary or already shows the details');
      expect(await p.locator('.lf-ps__note').count() <= 2, 'too many grey note lines are always visible');
      await openBasis(p); expect(await tr.getAttribute('aria-expanded') === 'true' && /Actual = .*Estimate = /.test(await p.getByTestId('sp-ship-legend').innerText()), 'the shipping legend does not explain Actual/Estimate'); }
    { const cp0 = await chipProblems(p); expect(!cp0.length, `chips: ${[...new Set(cp0)].join(' | ')}`); }
    expect(await p.getByTestId('sp-radio-balanced').isChecked(), 'the balanced plan is not selected first');
    expect(await p.getByTestId('sp-recommended').count() === 1 && await card('balanced').getByTestId('sp-recommended').count() === 1, 'the recommended tag is not only on the balanced card');
    expect(totals.balanced <= totals.cheapest + 1 && totals.balanced <= totals.fewest + 1, `balanced is not the lowest total: ${JSON.stringify(totals)}`);
    expect(await p.getByRole('radiogroup').count() >= 1, 'the cards are not a radiogroup');
    // 카드 4줄: 부품 + 배송 + 수수료 + 세금(있을 때) = 합계 (반올림 3 이내), 배송비는 실제/추정 표시가 있다 (색이 아니라 글자)
    for (const id of IDS) {
      const rows = await card(id).locator('.lf-ps__rows .lf-ps__r dd').allInnerTexts();
      const [parts, ship, fee, tax] = rows;
      const sum = num(parts) + num(ship) + num(fee) + (/Not included/.test(tax) ? 0 : num(tax));
      expect(Math.abs(sum - totals[id]) <= 3, `${id}: rows add to ${sum}, card says ${totals[id]}`);
      expect(/Actual|Estimate/.test(await card(id).locator('.lf-ps__r').nth(1).innerText()), `${id}: the shipping row has no actual/estimate label`);
    }
    // 세금이 0원이어도 근거가 보인다: 근거가 추정이면 세금 줄에 '추정' 칩 + 카드 아래 한 줄(면세 문턱 …), 0원이 사실처럼 보이는 카드가 없다
    for (const id of IDS) {
      const taxRow = card(id).locator('.lf-ps__r').nth(3); const basis = card(id).getByTestId('sp-card-taxbasis');
      const taxTxt = await taxRow.innerText(); const hasChip = await taxRow.locator('.lf-ps__chip').count() === 1; const bt = await basis.innerText().catch(() => '');
      if (/Not included/.test(taxTxt)) continue;
      expect(hasChip === /estimate|duty-free|country|rules/i.test(bt) && (hasChip ? bt.length > 0 : true), `${id}: tax row "${taxTxt.replace(/\n/g, ' ')}" and basis "${bt}" disagree`);
      if (num(taxTxt.split('\n').pop()) === 0 && hasChip) expect(/under the duty-free threshold/.test(bt), `${id}: zero tax has no reason: "${bt}"`);
    }
    const kr = { ...totals };
    const note0 = await p.getByTestId('sp-tax-note').textContent().catch(() => '');
    expect(/Korea/.test(note0) && /estimate/i.test(note0), `the Korea tax note is not worded as an estimate: ${note0}`);
    await shot(p, 'cards');

    // 3. 카드를 고르면 표와 합계가 바뀐다 (표의 판매자 수 = 카드의 택배 수 · 판매자 소계 합 = 카드의 부품 줄 · 배송 합 = 카드의 배송 줄)
    const money = (s) => num(s);
    const tableSum = async () => ({
      n: await p.getByTestId('sp-seller').count(),
      sub: (await p.getByTestId('sp-seller-sub').allInnerTexts()).reduce((a, s) => a + money(s), 0),
      ship: (await p.getByTestId('sp-seller-ship').allInnerTexts()).reduce((a, s) => a + money(s), 0),
    });
    const seen = {};
    for (const id of ['cheapest', 'fewest', 'balanced']) {
      await card(id).locator('input[type=radio]').check({ force: true });
      await p.waitForFunction((x) => document.querySelector('[data-testid=sp-table]')?.getAttribute('data-plan') === x, id);
      const t = await tableSum();
      const parcels = Number(/(\d+) parcels?/.exec(await card(id).locator('.lf-ps__pk').innerText())?.[1]);
      expect(t.n === parcels, `${id}: ${t.n} seller sections for ${parcels} parcels`);
      expect(Math.abs(t.sub - num(await card(id).getByTestId('sp-card-parts').innerText())) <= 3, `${id}: seller subtotals ${t.sub} differ from the card parts row`);
      expect(Math.abs(t.ship - num(await card(id).getByTestId('sp-card-ship').innerText())) <= 3, `${id}: seller shipping ${t.ship} differs from the card shipping row`);
      expect(await p.getByTestId('sp-sum-total').innerText().then(num) === totals[id], `${id}: the summary total does not follow the selected card`);
      expect((await p.getByTestId('sp-bar-total').textContent()).trim() === (await card(id).getByTestId('sp-card-total').innerText()).trim(), `${id}: the bottom bar total does not follow the selected card`);
      seen[id] = (await p.getByTestId('sp-seller').locator('.lf-ps__sid b').allInnerTexts()).join(',');
    }
    expect(new Set(Object.values(seen)).size >= 2, `the seller table is the same for every plan: ${JSON.stringify(seen)}`);

    // 4. 매장 링크 (판매자 매장 · 그 부품 줄의 ?itemID) · 목록 복사 (기존 Wanted List XML — 보이는 수량과 같다)
    const store = p.getByTestId('sp-store').first();
    const sh = await store.getAttribute('href');
    expect(/^https:\/\/store\.bricklink\.com\/[^/?]+$/.test(sh ?? '') && await store.getAttribute('target') === '_blank' && /noopener/.test(await store.getAttribute('rel') ?? ''), `the store link is ${sh}`);
    const lotLink = p.getByTestId('sp-lot-link').first(); const lh = await lotLink.getAttribute('href');
    expect(/^https:\/\/store\.bricklink\.com\/[^/?]+\?itemID=\d+$/.test(lh ?? '') && await lotLink.getAttribute('target') === '_blank', `the lot link is ${lh}`);
    await p.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
    const first = p.getByTestId('sp-seller').first();
    const more = first.getByTestId('sp-more'); if (await more.count()) await more.click();
    const shown = (await first.getByTestId('sp-lot').locator('.lf-ps__q').allInnerTexts()).reduce((a, s) => a + Number(/×([\d,]+)/.exec(s)[1].replace(/,/g, '')), 0);
    await first.getByTestId('sp-copy').click();
    const xml = await p.evaluate(() => navigator.clipboard.readText());
    expect(/^<INVENTORY>/.test(xml) && xmlItems(xml).length >= 1, `the copied list is not a Wanted List: ${xml.slice(0, 120)}`);
    expect(xmlQty(xml) === shown, `copied ${xmlQty(xml)} pieces, the seller section shows ${shown}`);
    await p.getByText(/Copied the list for/).first().waitFor({ timeout: 4000 });

    // 5. 배송지: 미국 → 주소 쿼리가 바뀌고 다시 계산한 값 · 다른 나라 → 세금 미포함(세 카드 모두) + 안내 · 한국으로 돌아오면 처음 합계
    const dest = p.getByTestId('sp-dest');
    await dest.selectOption('US'); await p.waitForURL(/[?&]dest=US/);
    // 미국: 합계가 한국과 달라질 때까지(다시 계산) 기다린다. 세금 안내는 추정(원산지 어림 포함)이거나 미포함 상자 — 어느 쪽이든 세금을 단정하지 않는다
    await p.waitForFunction((k) => document.querySelector('[data-testid=sp-card-balanced] [data-testid=sp-card-total]')?.textContent !== k, await card('balanced').getByTestId('sp-card-total').textContent(), { timeout: 15000 });
    expect(await p.getByTestId('sp-tax-note').count() + await p.getByTestId('sp-tax-none').count() >= 1 && !/no duty/.test(await p.getByTestId('sp-tax-note').textContent().catch(() => '')), 'the US view has no tax note (or still shows the Korea one)');
    const us = {}; for (const id of IDS) us[id] = await totalOf(id);
    expect(IDS.some((id) => us[id] !== kr[id]), `US totals equal the Korea totals: ${JSON.stringify(us)}`);
    await dest.selectOption('other'); await p.waitForURL(/[?&]dest=other/);
    await p.getByTestId('sp-tax-none').waitFor({ timeout: 15000 });
    expect(await p.getByTestId('sp-tax-none').isVisible(), 'the tax-not-included line is hidden (it must stay visible)');
    expect(await p.getByTestId('sp-card-tax-none').count() === 3, 'not all three cards say the tax is not included for another country');
    expect(await p.getByTestId('sp-tax-note').count() === 0, 'another country still shows a tax estimate note');
    await shot(p, 'other-country');
    await dest.selectOption('KR'); await p.waitForURL(/[?&]dest=KR/);
    await p.waitForFunction(() => /Korea/.test(document.querySelector('[data-testid=sp-tax-note]')?.textContent ?? ''), null, { timeout: 15000 });
    for (const id of IDS) expect(await totalOf(id) === kr[id], `${id}: going back to Korea gave ${await totalOf(id)} instead of ${kr[id]}`);

    // 6. 서랍: 아래 합계 옆 주 버튼이 BrickLink 구매 준비 서랍을 열고, 닫으면 초점이 돌아온다
    await p.getByTestId('sp-prepare').click(); const drawer = p.getByTestId('fewest-drawer'); await drawer.waitFor();
    // 확인할 줄이 있으면 서랍 맨 위에 한 줄 + 버튼: 누르면 서랍이 닫히고 확인할 부품 줄로 간다 (옛 하단 바의 "확인할 N종 보기" 자리)
    if (await drawer.getByTestId('fewest-review').count()) {
      const go = drawer.getByTestId('fewest-review-go'); const gb = await go.boundingBox(); expect(gb && gb.height >= 43.5, `the review button is ${gb?.height}px tall`);
      await go.click(); await drawer.waitFor({ state: 'detached' }); await p.getByTestId('plan-table').waitFor();
      await p.getByTestId('sp-prepare').click(); await drawer.waitFor();
    }
    await p.keyboard.press('Escape'); await drawer.waitFor({ state: 'detached' });
    expect(await p.evaluate(() => document.activeElement?.getAttribute('data-testid')) === 'sp-prepare', 'focus did not return to the prepare button');

    // 7. 진행 줄 · 한도 · 실패 · 꺼짐: 응답의 상태만 바꿔 본다 (진행 줄은 한 문장 role=status, 카드는 틀만, 구매 준비 버튼은 없다)
    const patch = (fn) => p.route('**/api/load/wanted-plan**', async (route) => { const r = await route.fetch(); const j = JSON.parse(await r.text()); if (j.json?.data?.sellerPlans) fn(j.json.data.sellerPlans); await route.fulfill({ response: r, body: JSON.stringify(j) }); });
    await patch((s) => { s.state = 'running'; s.progress = { asked: 34, total: 120, phase: 'sellers' }; s.plans = []; s.rows = {}; });
    await p.goto(planUrl, { waitUntil: 'networkidle' });
    const line = p.getByTestId('sp-progress-line'); await line.waitFor();
    expect(/Checking sellers 34\/120…/.test(await line.innerText()) && await line.getAttribute('role') === 'status', `the progress line is "${await line.innerText()}" (${await line.getAttribute('role')})`);
    expect(await p.getByTestId('sp-skeleton').isVisible() && await p.getByTestId('sp-prepare').count() === 0 && await p.getByTestId('sp-cards').count() === 0, 'the loading state offers cards or a prepare button');
    expect(await p.getByTestId('plan-summary').isVisible() && await p.getByTestId('plan-table').isVisible(), 'the single-price plan is not shown while sellers are being checked');
    await shot(p, 'progress'); await p.unroute('**/api/load/wanted-plan**');
    for (const [state, tid, text] of [['limit', 'sp-limit', /paused for now/], ['failed', 'sp-failed', /didn’t finish/], ['off', 'sp-off', /no seller comparison/]]) {
      await patch((s) => { s.state = state; s.plans = []; s.rows = {}; s.progress = null; });
      await p.goto(planUrl, { waitUntil: 'networkidle' });
      const box = p.getByTestId(tid); await box.waitFor();
      expect(text.test(await box.innerText()) && await p.getByTestId('sp-cards').count() === 0 && await p.getByTestId('plan-summary').isVisible(), `${state}: wrong message or the single plan is gone`);
      if (state === 'limit') { // 결과가 없으면 서랍은 예전 문구 그대로 (판매자 비교를 말하지 않는다)
        await p.getByTestId('plan-export').click(); const dr = p.getByTestId('fewest-drawer'); await dr.waitFor();
        expect(!/Lefa compared sellers/.test(await dr.innerText()), 'the drawer talks about the seller comparison although there is no result');
        await p.keyboard.press('Escape'); await dr.waitFor({ state: 'detached' });
      }
      await p.unroute('**/api/load/wanted-plan**');
    }

    // 7b. 계약 필드: 수수료 추정 칩 · 균형 = 판매자 최소 안내(카드는 3장 그대로) · 배송 확인 못 함(판매자 머리글 + 카드 아래 한 줄)
    await patch((x) => { x.balancedSameAsFewest = true; for (const c of x.plans) c.feeEstimated = true; x.coverage.shipsUnchecked = { sellers: 2 }; if (x.rows.balanced?.[0]) x.rows.balanced[0].shipsKnown = false; });
    await p.goto(planUrl, { waitUntil: 'networkidle' });
    await p.getByTestId('sp-cards').waitFor();
    expect(await p.locator('[data-testid^=sp-card-]:is([data-plan])').count() === 3, 'the cards were merged');
    expect(/Same plan as Fewest sellers\./.test(await card('balanced').innerText()) && /Same plan as Balanced\./.test(await card('fewest').innerText()) && await card('cheapest').getByTestId('sp-same-cheapest').count() === 0, 'the same-plan lines are wrong');
    for (const id of IDS) expect(await card(id).locator('.lf-ps__r').nth(2).locator('.lf-ps__chip').count() === 1, `${id}: the payment fee row has no Estimate chip`);
    expect(/Payment fee: Estimate/.test(await p.getByTestId('sp-fee-legend').textContent()), 'no payment fee legend');
    expect(/Couldn’t confirm that 2 sellers ship to this destination/.test(await p.getByTestId('sp-ships-unchecked').innerText()), `unchecked line: ${await p.getByTestId('sp-ships-unchecked').innerText()}`);
    expect(await p.getByTestId('sp-ships-unknown').count() === 1 && /Couldn’t confirm this seller ships here/.test(await p.getByTestId('sp-ships-unknown').innerText()), 'the seller header has no unconfirmed-shipping line');
    expect(await p.getByTestId('sp-ships-unchecked').isVisible(), 'the unconfirmed-shipping line is hidden'); // 접지 않고 항상 보인다
    expect(await p.getByTestId('seller-plans').locator('[role=alert]').count() === 0, 'a warning alert was used for unconfirmed shipping');
    { const cp1 = await chipProblems(p); expect(!cp1.length, `chips (fee estimate): ${[...new Set(cp1)].join(' | ')}`); }
    await shot(p, 'contract-fields'); await p.unroute('**/api/load/wanted-plan**');

    // 8. 못 채운 부품: 균형의 첫 판매자를 응답에서 빼면 그 부품들이 "못 채운 부품" 경고 하나 + 표로 나온다 (색이 아니라 글자, 경고 상자는 하나)
    const dropFirst = (s) => { for (const id of IDS) if (s.rows[id]?.length) { const gone = s.rows[id].shift(); const c = s.plans.find((x) => x.id === id); c.short = { lines: gone.lots.length, pieces: gone.lots.reduce((a, l) => a + l.qty, 0) }; } s.state = 'partial'; };
    await patch(dropFirst);
    await p.goto(planUrl, { waitUntil: 'networkidle' });
    const alertBox = p.getByTestId('sp-uncovered'); await alertBox.waitFor();
    expect(await p.getByTestId('seller-plans').locator('[role=alert]').count() === 1, 'the plan block has more than one alert box');
    expect(/Parts not covered: \d+/.test(await alertBox.innerText()), `uncovered alert: ${await alertBox.innerText()}`);
    expect(await p.getByTestId('sp-gap').isVisible(), 'no table of uncovered parts');
    await alertBox.getByRole('button', { name: 'See these parts' }).click();
    expect(await p.evaluate(() => document.activeElement?.id) === 'sp-gap-h', 'the alert action does not move focus to the uncovered parts');
    await shot(p, 'uncovered');

    // 9. axe 라이트 · 다크 (못 채운 부품 경고가 있는 화면 + 배송비 설명 펼침)
    const storageState = await p.context().storageState();
    const problems = [];
    for (const theme of ['light', 'dark']) {
      const c = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
      await c.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
      const q = await c.newPage();
      await q.route('**/api/load/wanted-plan**', async (route) => { const r = await route.fetch(); const j = JSON.parse(await r.text()); if (j.json?.data?.sellerPlans) dropFirst(j.json.data.sellerPlans); await route.fulfill({ response: r, body: JSON.stringify(j) }); });
      await q.goto(planUrl, { waitUntil: 'networkidle' }); await q.waitForSelector('html[data-hydrated]', { state: 'attached' });
      await openBasis(q); await settle(q);
      const cp = await chipProblems(q); if (cp.length) problems.push(`${theme}: chips: ${[...new Set(cp)].join(' | ')}`);
      const r = await new AxeBuilder({ page: q }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) problems.push(`${theme}: ${v.id} × ${v.nodes.length} — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
      await c.close();
    }
    expect(!problems.length, `axe: ${problems.join('; ')}`);
    await p.unroute('**/api/load/wanted-plan**');

    // 10. 작품 Parts 탭 요약: 같은 세 합계 · 추천 표시 · 구매 계획으로 가는 링크(배송지 포함) · 방문자에게 무엇을 보일지 고르는 선택기는 없다
    await p.goto(`${base}/projects/${workId}?tab=parts`, { waitUntil: 'networkidle' });
    const sc = p.getByTestId('seller-plans-card'); await sc.waitFor();
    for (const id of IDS) expect(num(await sc.getByTestId(`spc-total-${id}`).innerText()) === kr[id], `${id}: the Parts tab total ${await sc.getByTestId(`spc-total-${id}`).innerText()} is not ${kr[id]}`);
    expect(/Lowest parts price/.test(await sc.getByTestId('spc-cheapest').innerText()) && !/Lowest price/.test(await sc.innerText()), 'the Parts tab card does not name the cheapest plan Lowest parts price');
    expect(await sc.getByText('Recommended').count() === 1 && await sc.getByTestId('spc-balanced').getByText('Recommended').count() === 1, 'the recommended mark is not only on Balanced');
    expect(new RegExp(`/library/wanted/${listId}/plan\\?dest=KR$`).test(await sc.getByTestId('seller-plans-open').getAttribute('href') ?? ''), 'the details link does not go to the plan with the destination');
    expect(/Korea/.test(await sc.getByTestId('spc-dest').innerText()), 'no destination line');
    expect(await sc.getByRole('radio').count() + await sc.getByRole('tab').count() + await sc.getByRole('combobox').count() === 0 && !/visitors?/i.test(await sc.innerText()), 'the summary has a creator-side selector for what visitors see');
    await shot(p, 'studio-parts');
    await sc.getByTestId('seller-plans-open').click(); await p.waitForURL(/\/plan\?dest=KR$/);
    await p.getByTestId('seller-plans').waitFor();
    for (const theme of ['light', 'dark']) {
      const c = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
      await c.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
      const q = await c.newPage(); await q.goto(`${base}/projects/${workId}?tab=parts`, { waitUntil: 'networkidle' }); await q.getByTestId('seller-plans-card').waitFor();
      const r = await new AxeBuilder({ page: q }).withTags(['wcag2a', 'wcag2aa']).analyze();
      const v = r.violations.filter((x) => (x.impact === 'serious' || x.impact === 'critical') && x.nodes.some((n) => n.target.join(' ').includes('lf-spc')));
      expect(!v.length, `axe on the Parts tab card (${theme}): ${v.map((x) => x.id).join(', ')}`);
      await c.close();
    }

    // 11. 휴대폰 390px: 선택한 카드만 펼침 · 합계와 주 버튼은 아래 고정 바 · 가로 넘침 없음 · 누르는 칸 44px (두 화면 모두)
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await phone.addInitScript(() => { try { localStorage.setItem('lefa.studioPhoneNotice.v1', String(Date.now())); } catch { /* 저장소를 못 쓰면 그대로 */ } });
    const m = await phone.newPage(); await m.goto(planUrl, { waitUntil: 'networkidle' }); await m.waitForSelector('html[data-hydrated]', { state: 'attached' });
    await m.getByTestId('sp-cards').waitFor();
    expect(await overflowX(m) <= 1, `the plan scrolls sideways on a phone (${await overflowX(m)}px)`);
    const bar = m.getByTestId('sp-bar'); await bar.waitFor();
    const bb = await bar.boundingBox(); expect(bb && Math.abs(bb.y + bb.height - 844) <= 1 && await bar.evaluate((el) => getComputedStyle(el).position === 'fixed'), `the bar is not fixed at the bottom: ${JSON.stringify(bb)}`);
    expect(await m.locator('.lf-pl__bar').isVisible().catch(() => false) === false, 'the old single-plan bar is shown next to the 3-plan bar');
    expect(await m.getByTestId('sp-card-balanced').locator('.lf-ps__rows').isVisible() && !(await m.getByTestId('sp-card-cheapest').locator('.lf-ps__rows').isVisible()), 'on the phone only the selected card is expanded');
    await m.getByTestId('sp-card-cheapest').tap();
    await m.waitForFunction(() => document.querySelector('[data-testid=sp-table]')?.getAttribute('data-plan') === 'cheapest');
    expect(await m.getByTestId('sp-card-cheapest').locator('.lf-ps__rows').isVisible() && !(await m.getByTestId('sp-card-balanced').locator('.lf-ps__rows').isVisible()), 'the selected card did not expand on the phone');
    expect(num(await m.getByTestId('sp-bar-total').innerText()) === kr.cheapest, 'the phone bar total does not follow the selection');
    expect(await overflowX(m) <= 1, 'an expanded card scrolls the phone sideways');
    expect(await m.getByTestId('sp-ship-legend').evaluate((el) => !!el.closest('[inert]')), 'the legend is open by default on the phone'); await openBasis(m); expect(await m.getByTestId('sp-ship-legend').isVisible() && await overflowX(m) <= 1, 'the shipping legend is missing or scrolls the phone sideways');
    const cpm = await chipProblems(m); expect(!cpm.length, `chips on the phone: ${[...new Set(cpm)].join(' | ')}`);
    const tiny = await m.evaluate(() => [...document.querySelectorAll('.lf-ps button, .lf-ps a, .lf-ps select, .lf-ps input[type=radio], .lf-ps summary')].filter((x) => x.getClientRects().length).map((x) => ({ x, r: x.getBoundingClientRect() })).filter(({ r }) => r.width > 0 && (r.height < 43.5 || r.width < 43.5)).map(({ x, r }) => `${x.tagName}.${String(x.className).slice(0, 30)} ${Math.round(r.width)}×${Math.round(r.height)}`));
    expect(!tiny.length, `targets under 44px on the phone plan: ${[...new Set(tiny)].join(' | ')}`);
    await shot(m, 'phone');
    const pp = await phone.newPage(); await pp.goto(`${base}/projects/${workId}?tab=parts`, { waitUntil: 'networkidle' }); await pp.getByTestId('seller-plans-card').waitFor();
    expect(await overflowX(pp) <= 1, `the Parts tab scrolls sideways on a phone (${await overflowX(pp)}px)`);
    const tiny2 = await pp.evaluate(() => [...document.querySelectorAll('.lf-spc a, .lf-spc button')].filter((x) => x.getClientRects().length).map((x) => ({ x, r: x.getBoundingClientRect() })).filter(({ r }) => r.height < 43.5).map(({ x, r }) => `${x.tagName} ${Math.round(r.width)}×${Math.round(r.height)}`));
    expect(!tiny2.length, `targets under 44px on the Parts tab card: ${tiny2.join(' | ')}`);
    await phone.close();
  },
};
