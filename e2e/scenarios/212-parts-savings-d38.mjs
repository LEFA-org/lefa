// 절약 제안 + 3D 확인 (D38 S3): 구매 계획 위의 "아낄 수 있는 방법" 카드(모양 · 조립 영향, 변경마다 예상 절감액) · "3D에서 확인"(원본 · 변경 후) ·
// 적용하면 예상 부품가가 보인 절감액만큼 정확히 줄고 그 제안은 목록에서 사라진다(알림의 실행 취소로 돌아온다) · 더 보기 없이 한 목록으로 이어진다 · 부품 카드는 통째로 BrickLink 링크 ·
// "원본 유지"는 다시 보이기로 되돌린다 · 원본 조건으로 돌아가기 ·
// 닫으면 누른 단추로 초점이 돌아온다 · axe 라이트 · 다크(카드 + 3D 확인) · 휴대폰 390px 가로 넘침 없음 · 누르는 칸 44px
import { AxeBuilder } from '@axe-core/playwright';
import { num, overflowX, planForWork, settle } from '../lib-plan.mjs';

export default {
  name: 'savings suggestions: cards with look/build impact, check in 3D, apply and undo change the price by exactly the shown saving, keep original, reset, focus returns, axe, phone',
  tags: ['parts', 'plan', 'savings', 'a11y', 'mobile'],
  async run({ p, b, base, expect, artifacts }) {
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/212-${n}.png`, fullPage: true }); };
    const { id: workId, listId, planUrl } = await planForWork(p, { base, title: `E2E Savings ${Date.now().toString(36)}` });
    const sum = p.getByTestId('plan-summary'); const sec = p.getByTestId('savings');
    await sec.waitFor({ timeout: 15000 });
    await sec.scrollIntoViewIfNeeded(); await p.waitForTimeout(200); // 3가지 비교가 위에 있으면 카드가 화면 밖이다 — content-visibility로 그리지 않은 카드는 innerText가 비어 있다
    const total = async (page = p) => num(await page.getByTestId('plan-summary').getByTestId('plan-total').innerText());
    const t0 = await total();

    // 1. 카드: 제목 · 절감액(양수) · 모양 · 조립 영향 · 배송비 별도 · 판매자 수를 말하지 않는다
    const cards = sec.getByTestId('sv-card');
    expect(await cards.count() >= 1, 'there is no suggestion card');
    const c0 = cards.first();
    const text = await sec.innerText();
    expect(/(Same look|Hidden from outside)/.test(text) && /Same build/.test(text), `a card has no look/build impact: ${text.slice(0, 200)}`);
    expect(text.includes('Shipping, fees and tax are not included.'), 'the section does not say shipping is separate');
    expect(!/\b\d+ (shops?|sellers?|stores?)\b/i.test(text), 'the section claims a number of shops');
    // 같은 화면의 옛 "Substitutes to review"는 독립 절감액을 더한 금액 문구와 일괄 승인을 보이지 않는다 (새 구역의 금액과 어긋나고, 색 변경을 3D 확인 없이 한꺼번에 적용하게 된다)
    const oldPanel = p.getByRole('region', { name: 'Substitutes to review' });
    if (await oldPanel.count()) {
      const ot = await oldPanel.innerText();
      expect(!/could save/.test(ot), `the old substitutes panel adds up a different saving: ${ot.slice(0, 300)}`);
      expect(await oldPanel.getByRole('button', { name: /^Approve all/ }).count() === 0, 'the old substitutes panel still approves a whole kind at once');
    }
    const sv0 = Math.abs(num(await c0.getByTestId('sv-saving').innerText()));
    expect(sv0 > 0, `the first card saves ${sv0}`);
    const savings = (await sec.getByTestId('sv-saving').allInnerTexts()).map((x) => Math.abs(num(x)));
    expect(JSON.stringify(savings) === JSON.stringify([...savings].sort((a, c) => c - a)), `the cards are not sorted by saving: ${savings}`);
    // 더 보기 없이 한 목록: "모두 보기" 단추가 없다 · 구매 표에도 "더 보기"가 없다 · 부품 이름은 BrickLink 새 탭 링크
    expect(await p.getByTestId('sv-all').count() === 0 && await p.getByTestId('plan-more').count() === 0, 'a "see all" / "show more" button is still on the plan');
    expect(!/See all/.test(text), `the suggestions still have a "See all" label: ${text.slice(0, 200)}`);
    expect(await sec.getByTestId('sv-bl').count() === 0, 'the suggestion card title became a BrickLink link, which was not asked for');
    const blRow = p.getByTestId('plan-bl').first(); const rowHref = await blRow.getAttribute('href');
    expect(/^https:\/\/www\.bricklink\.com\/v2\/catalog\/catalogitem\.page\?P=/.test(rowHref ?? '') && await blRow.getAttribute('target') === '_blank' && /noopener/.test(await blRow.getAttribute('rel') ?? ''), `the part name in the table is not a BrickLink link: ${rowHref}`);
    // 부품 카드(줄)를 어디 눌러도 "그 줄 단가 기준에서 가장 싼 판매자의 매장"이 새 탭으로 열린다 (E2E는 가짜 판매자: 가장 싼 곳은 japan_shop).
    // 응답이 늦으면 탭이 먼저 열리고 "찾는 중"이 live 영역에 보이며, 실패하면 그 부품 · 색 판매 목록으로 간다. 줄 안의 펼치기 단추는 이동하지 않고 줄을 편다
    await p.context().route(/bricklink\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'ok' }));
    const rowsAll = p.getByTestId('plan-table').locator('tr[data-testid=plan-row]');
    expect(await rowsAll.filter({ hasNot: p.getByTestId('plan-bl') }).count() >= 1 && await rowsAll.filter({ hasText: 'Check part number' }).first().getByTestId('plan-bl').count() === 0, 'a line whose part number is unconfirmed is linked to BrickLink');
    const row0 = rowsAll.filter({ has: p.getByTestId('plan-bl') }).filter({ hasNot: p.locator('.lf-pl__each', { hasText: '—' }) }).first(); // 단가가 있는 줄(번호 확인이 필요한 줄은 링크가 없다)
    const STORE = 'https://store.bricklink.com/japan_shop?itemID=700000000';
    let slow = true; await p.route(/\/api\/rpc\/store-link\/cheapestStore/, async (r) => { if (slow) await new Promise((x) => setTimeout(x, 900)); await r.continue(); });
    const live = p.getByTestId('plan-finding');
    expect(await live.getAttribute('role') === 'status' && await live.getAttribute('aria-live') === 'polite' && (await live.textContent())?.trim() === '', 'the "finding the store" live region is missing or not empty at rest');
    const [pop] = await Promise.all([p.context().waitForEvent('page', { timeout: 8000 }), row0.locator('.lf-pl__sub').click({ force: true })]); // 가운데 칸은 이름 링크의 ::after가 덮고 있어 force로 실제 마우스 클릭만 보낸다
    await live.filter({ hasText: 'Finding the cheapest store' }).waitFor({ timeout: 3000 }); // 탭은 먼저 열렸고, 응답을 기다리는 동안 상태가 읽힌다
    expect(await row0.getAttribute('data-finding') === 'true' && await row0.getByTestId('plan-bl').getAttribute('aria-busy') === 'true', 'the row does not show it is finding the store');
    await pop.waitForURL(STORE, { waitUntil: 'commit', timeout: 8000 });
    expect(pop.url() === STORE, `the card opened ${pop.url()}, not the cheapest seller's store ${STORE}`);
    expect(await pop.evaluate(() => window.opener === null), 'the store tab can reach back to the plan (noopener lost)');
    await pop.close(); expect(p.url() === planUrl || /\/plan/.test(p.url()), 'clicking the card moved the plan page itself');
    await p.waitForFunction(() => document.querySelector('[data-testid=plan-finding]')?.textContent?.trim() === '', null, { timeout: 3000 }); // 끝나면 "찾는 중"이 지워진다
    // 키보드: 이름 링크에서 Enter도 같은 동작
    slow = false;
    await row0.getByTestId('plan-bl').focus();
    const [kpop] = await Promise.all([p.context().waitForEvent('page', { timeout: 8000 }), p.keyboard.press('Enter')]);
    await kpop.waitForURL(STORE, { waitUntil: 'commit', timeout: 8000 }); await kpop.close();
    // 조회가 실패하면(서버가 오류로 답함) 기존 링크: 그 부품 · 색 판매 목록
    await p.unroute(/\/api\/rpc\/store-link\/cheapestStore/); await p.route(/\/api\/rpc\/store-link\/cheapestStore/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ error: 'lookup failed' }) }));
    const [fpop] = await Promise.all([p.context().waitForEvent('page', { timeout: 8000 }), row0.locator('.lf-pl__sub').click({ force: true })]);
    await fpop.waitForURL(/bricklink\.com\/v2\/catalog\/catalogitem\.page\?P=/, { waitUntil: 'commit', timeout: 10000 });
    const href0 = await row0.getByTestId('plan-bl').getAttribute('href');
    expect(fpop.url().split('#')[0] === href0.split('#')[0], `the fallback opened ${fpop.url()}, not the part's listing ${href0}`);
    await fpop.close(); await p.unroute(/\/api\/rpc\/store-link\/cheapestStore/);
    // 응답이 10초(설정값)보다 늦으면: 탭은 열려 있고, 기다리다 그 부품 · 색 판매 목록으로 간다. 그 사이 다른 줄을 눌러도 그 줄이 같이 처리된다
    await p.route(/\/api\/rpc\/store-link\/cheapestStore/, async (r) => { await new Promise((x) => setTimeout(x, 12500)); await r.continue().catch(() => {}); });
    const rowB = rowsAll.filter({ has: p.getByTestId('plan-bl') }).filter({ hasNot: p.locator('.lf-pl__each', { hasText: '—' }) }).nth(1);
    const hasB = await rowB.count() > 0;
    const tSlow = Date.now();
    const [spop] = await Promise.all([p.context().waitForEvent('page', { timeout: 8000 }), row0.locator('.lf-pl__sub').click({ force: true })]);
    const [bpop] = hasB ? await Promise.all([p.context().waitForEvent('page', { timeout: 8000 }), rowB.locator('.lf-pl__sub').click({ force: true })]) : [null]; // 첫 줄을 찾는 중에 다른 줄을 누른다
    await spop.waitForURL(/bricklink\.com\/v2\/catalog\/catalogitem\.page\?P=/, { waitUntil: 'commit', timeout: 15000 });
    expect(Date.now() - tSlow >= 9500 && Date.now() - tSlow < 12400, `the slow lookup was not cut off by the wait limit (${Date.now() - tSlow}ms)`);
    if (bpop) { await bpop.waitForURL(/bricklink\.com\/v2\/catalog\/catalogitem\.page\?P=/, { waitUntil: 'commit', timeout: 15000 }); await bpop.close(); }
    await spop.close(); await p.unroute(/\/api\/rpc\/store-link\/cheapestStore/);
    // 팝업이 막혀 window.open이 null이면 이 탭에서 그 부품 · 색 판매 목록으로 간다. 판매자 조회가 꺼진 환경(운영)에서는 순수 링크: 빈 탭 · 서버 호출 없이 바로 판매 목록 탭
    const ctxx = p.context(); const q = await ctxx.newPage(); let asked = 0;
    await q.route(/\/api\/rpc\/store-link\//, (r) => { asked++; r.continue(); });
    await q.route(/\/api\/load\/wanted-plan/, async (r) => { const res = await r.fetch(); const body = (await res.text()).replace('"storeLink":true', '"storeLink":false'); await r.fulfill({ response: res, body }); });
    await q.goto(planUrl); const qrow = q.getByTestId('plan-table').locator('tr[data-testid=plan-row]').filter({ has: q.getByTestId('plan-bl') }).first(); await qrow.waitFor({ timeout: 15000 });
    const lbl = await qrow.getByTestId('plan-bl').getAttribute('aria-label');
    expect(/ on BrickLink \(opens in a new tab\)$/.test(lbl ?? '') && !/cheapest/.test(lbl ?? ''), `with the seller lookup off the link label is "${lbl}"`);
    const [opq] = await Promise.all([ctxx.waitForEvent('page', { timeout: 8000 }), qrow.locator('.lf-pl__sub').click({ force: true })]);
    await opq.waitForURL(/bricklink\.com\/v2\/catalog\/catalogitem\.page\?P=/, { waitUntil: 'commit', timeout: 8000 }); await opq.close();
    expect(asked === 0, `the plan asked the server for a store ${asked} time(s) with the seller lookup off`);
    await q.close();
    const r2 = await ctxx.newPage(); await r2.addInitScript(() => { window.open = () => null; });
    await r2.goto(planUrl); const rrow = r2.getByTestId('plan-table').locator('tr[data-testid=plan-row]').filter({ has: r2.getByTestId('plan-bl') }).first(); await rrow.waitFor({ timeout: 15000 });
    const hrefR = await rrow.getByTestId('plan-bl').getAttribute('href');
    await Promise.all([r2.waitForURL((u) => u.href.split('#')[0] === hrefR.split('#')[0], { waitUntil: 'commit', timeout: 8000 }), rrow.locator('.lf-pl__sub').click({ force: true })]);
    await r2.close();
    let extra = 0; const onPage = () => { extra++; }; p.context().on('page', onPage);
    await row0.locator('.lf-pl__tog').click(); await p.waitForTimeout(500); p.context().off('page', onPage);
    expect(extra === 0 && await row0.locator('.lf-pl__tog').getAttribute('aria-expanded') === 'true', 'the details button inside the card opened BrickLink instead of the details');
    await row0.locator('.lf-pl__tog').click();
    await shot(p, 'cards');

    // 2. 3D에서 확인: 위에 덮는 화면 · 원본 / 변경 후 · 같은 절감액 · 닫으면 누른 단추로 초점이 돌아온다
    const opener = c0.getByTestId('sv-check'); await opener.click();
    const view = p.getByTestId('sv-check-view'); await view.waitFor({ timeout: 5000 });
    expect(await view.getAttribute('role') === 'dialog', 'the 3D check is not a dialog');
    await settle(p);
    expect(await view.evaluate((el) => el.contains(document.activeElement)), 'focus did not move into the 3D check');
    expect(Math.abs(num(await view.getByTestId('sv-check-saving').innerText())) === sv0, 'the 3D check shows a different saving than the card');
    expect(await view.getByTestId('sv-canvas').count() === 1, 'the 3D check has no 3D view');
    const tog = view.locator('.lf-svc__toggle');
    expect(await tog.getByText('Original', { exact: true }).count() === 1 && await tog.getByText('After change', { exact: true }).count() === 1, 'the 3D check has no original / after switch');
    await tog.getByText('Original', { exact: true }).click(); await tog.getByText('After change', { exact: true }).click();
    await shot(p, 'check');
    await p.keyboard.press('Escape'); await view.waitFor({ state: 'detached', timeout: 5000 });
    expect(await opener.evaluate((el) => el === document.activeElement), 'focus did not return to “Check in 3D”');

    // 3. 적용: 예상 부품가가 보인 절감액만큼 정확히 줄고, 그 제안은 목록에서 사라진다. 적용 요약과 원본 조건으로 돌아가기가 목록 밖에 남는다
    const firstTitle0 = await c0.locator('h3').innerText(); const nCards = await cards.count();
    const titles = () => p.evaluate(() => [...document.querySelectorAll('[data-testid=sv-card] h3')].map((h) => h.textContent));
    await c0.getByTestId('sv-apply').click();
    await p.getByTestId('sv-applied').waitFor({ timeout: 20000 });
    await settle(p);
    const t1 = await total();
    expect(t0 - t1 === sv0, `applying changed the price by ${t0 - t1}, not ${sv0} (before ${t0}, after ${t1})`);
    expect(await p.locator('[data-testid=savings] [data-status=applied]').count() === 0 && !(await titles()).includes(firstTitle0), 'the applied suggestion is still in the list');
    expect(await cards.count() === nCards - 1, `the list has ${await cards.count()} cards after applying, expected ${nCards - 1}`);
    expect(await sec.getByTestId('sv-reset').count() === 1, 'there is no back to the original conditions after applying');

    // 4. 적용 직후 초점은 "적용한 변경" 줄로 간다. 새로고침해도(알림이 사라져도) 줄과 원본으로 돌아가기가 남고, 줄의 실행 취소로 하나만 거둔다
    expect(await p.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'sv-applied-sum'), 'focus was lost after applying (it should move to the "Applied changes" line)');
    await p.reload({ waitUntil: 'networkidle' }); await p.waitForSelector('html[data-hydrated]', { state: 'attached' });
    await p.getByTestId('sv-applied').waitFor({ timeout: 15000 }); await settle(p);
    expect(await total() === t1 && await sec.getByTestId('sv-reset').count() === 1, 'the applied change did not survive a reload');
    expect(/Applied changes · 1/.test(await p.getByTestId('sv-applied-sum').innerText()), 'the applied line does not say how many changes are applied');
    await p.getByTestId('sv-applied-sum').click();
    const arow = p.getByTestId('sv-applied-row'); expect(await arow.count() === 1 && (await arow.innerText()).includes(firstTitle0), 'the applied change is not listed with its title in the applied line');
    await arow.getByTestId('sv-undo').click();
    await p.getByTestId('sv-applied').waitFor({ state: 'detached', timeout: 20000 });
    await settle(p);
    expect(await total() === t0, `undo did not restore the price: ${await total()} (was ${t0})`);
    expect((await titles()).includes(firstTitle0) && await cards.count() === nCards, 'undo did not bring the suggestion back to the list');

    // 5. 원본 유지: 금액은 그대로, 카드에 "원본 유지" 표시와 "다시 보이기" 단추
    const first = sec.getByTestId('sv-card').first(); const firstTitle = await first.locator('h3').innerText();
    await first.getByTestId('sv-keep').click();
    // 원본 유지한 제안은 같은 목록의 끝으로 가서 "원본을 그대로 쓰기로 했어요"로 남는다
    await p.waitForFunction((tt) => [...document.querySelectorAll('[data-testid=sv-card][data-status=kept] h3')].some((h) => h.textContent === tt), firstTitle, { timeout: 20000 });
    expect(await total() === t0, 'keeping the original changed the price');
    await sec.locator('[data-status=kept]').first().getByTestId('sv-again').click();
    await p.waitForFunction(() => !document.querySelector('[data-testid=savings] [data-status=kept]'), null, { timeout: 20000 });

    // 6. 원본 조건으로 돌아가기: 둘 이상 적용했어도 한 번에 처음으로
    const n = Math.min(2, await sec.locator('[data-status=offered]').count());
    for (let i = 0; i < n; i++) {
      const before = await sec.locator('[data-status=offered]').count();
      await sec.locator('[data-status=offered]').first().getByTestId('sv-apply').click();
      await p.waitForFunction((k) => document.querySelectorAll('[data-testid=savings] [data-status=offered]').length < k, before, { timeout: 20000 });
      await settle(p);
    }
    await settle(p);
    expect(await total() < t0, 'applying two suggestions did not lower the price');
    await sec.getByTestId('sv-reset').click();
    await p.getByTestId('sv-applied').waitFor({ state: 'detached', timeout: 20000 });
    expect(await total() === t0, `going back to the original conditions did not restore the price: ${await total()} (was ${t0})`);
    await p.reload({ waitUntil: 'networkidle' });
    expect(await total() === t0 && await p.getByTestId('sv-applied').count() === 0, 'the original conditions did not survive a reload');

    // 6a. 모두 적용: 목록은 높이가 정해져 안에서 스크롤된다 · 한 번에 적용하면 "모두 적용하면" 문구의 금액만큼 줄고 · 알림의 실행 취소로 한 번에 처음으로
    {
      const list = p.getByTestId('sv-list'); const nList = await sec.getByTestId('sv-card').count();
      const [ch, sh] = await list.evaluate((e) => [e.clientHeight, e.scrollHeight]);
      expect(ch <= 520, `the suggestion list is ${ch}px tall (should be capped)`);
      if (nList >= 4) expect(sh > ch && (await list.evaluate((e) => getComputedStyle(e).overflowY)) === 'auto', `${nList} cards do not scroll inside the list (${ch}/${sh})`);
      expect(await list.getAttribute('tabindex') === '0' && !!(await list.getAttribute('aria-label')), 'the scrolling list is not keyboard reachable / named');
      const allSave = num((/about\s+(\S+)\s+more/.exec(await sec.getByTestId('sv-combined').innerText()) ?? [])[1]);
      expect(allSave > 0, `the combined saving reads ${allSave}`);
      await sec.getByTestId('sv-apply-all').click();
      await p.getByTestId('sv-applied').waitFor({ timeout: 20000 }); await settle(p);
      await p.waitForFunction(() => document.querySelectorAll('[data-testid=savings] [data-status=offered]').length === 0, null, { timeout: 20000 });
      expect(t0 - await total() === allSave, `apply all changed the price by ${t0 - await total()}, not the shown ${allSave}`);
      expect(await sec.getByTestId('sv-apply-all').count() === 0, 'the apply-all button is still there after everything was applied');
      await p.getByRole('button', { name: 'Undo', exact: true }).first().click(); // 알림의 실행 취소: 방금 적용한 것 모두
      await p.waitForFunction(() => document.querySelectorAll('[data-testid=savings] [data-status=offered]').length > 0, null, { timeout: 20000 }); await settle(p);
      expect(await total() === t0 && await p.getByTestId('sv-applied').count() === 0, `undo did not restore the original price: ${await total()} (was ${t0})`);
    }

    // 6a-2. 작품 Parts 탭: 내 구매 계획이 낸 제안의 요약 카드 (개수 · 가장 큰 몇 개) + 같은 구매 계획 화면으로 가는 링크. 폰에서도 가로로 넘치지 않는다
    {
      await p.goto(`${base}/projects/${workId}?tab=parts`, { waitUntil: 'networkidle' });
      const tz = p.getByTestId('savings-teaser'); await tz.waitFor({ timeout: 15000 });
      const rowsN = await tz.getByTestId('savings-teaser-row').count();
      expect(rowsN >= 1 && rowsN <= 3, `the Parts tab summary lists ${rowsN} suggestions`);
      expect(/Found \d+ ways? to save/.test(await tz.innerText()), `the summary does not say how many: ${(await tz.innerText()).slice(0, 160)}`);
      expect(await tz.getByTestId('savings-teaser-open').getAttribute('href') === `/library/wanted/${listId}/plan`, 'the summary does not open the purchase plan');
      await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(300);
      expect(await overflowX(p) <= 0, 'the Parts tab scrolls sideways on a phone with the summary');
      await p.setViewportSize({ width: 1280, height: 900 });
      await p.goto(planUrl, { waitUntil: 'networkidle' }); await sec.waitFor({ timeout: 15000 });
    }

    // 6b. 계획이 오래됐으면(수량을 고쳤다) 적용을 막고 안내한다. 그래도 계획은 읽을 수 있다
    const listUrl = planUrl.replace(/\/plan$/, '');
    await p.goto(listUrl, { waitUntil: 'networkidle' });
    const qty = p.locator('table.lf-inv tbody tr').first().getByLabel(/^Quantity to plan for /).first();
    await qty.fill(String(Number(await qty.inputValue()) + 1)); await qty.blur(); await p.waitForTimeout(1500);
    await p.goto(planUrl, { waitUntil: 'networkidle' });
    await p.getByRole('alert').filter({ hasText: 'This plan is out of date' }).waitFor({ timeout: 8000 });
    await sec.getByTestId('sv-stale').waitFor({ timeout: 5000 });
    const applies = sec.getByTestId('sv-apply');
    expect(await applies.count() >= 1 && (await applies.evaluateAll((els) => els.every((e) => e.disabled))), 'a suggestion can still be applied on an out-of-date plan');
    await p.getByRole('alert').filter({ hasText: 'This plan is out of date' }).getByRole('button', { name: 'Plan again' }).click();
    await p.getByTestId('plan-summary').waitFor({ timeout: 40000 });
    await sec.waitFor({ timeout: 20000 });
    await p.waitForFunction(() => !document.querySelector('[data-testid=sv-stale]'), null, { timeout: 20000 });

    // 7. axe 라이트 · 다크 (카드, 그리고 3D 확인을 연 화면)
    const storageState = await p.context().storageState(); const problems = [];
    for (const theme of ['light', 'dark']) {
      const c = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
      await c.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
      const q = await c.newPage(); await q.goto(planUrl, { waitUntil: 'networkidle' }); await q.waitForSelector('html[data-hydrated]', { state: 'attached' });
      await q.getByTestId('savings').waitFor(); await settle(q);
      const scan = async (where) => { const r = await new AxeBuilder({ page: q }).withTags(['wcag2a', 'wcag2aa']).analyze(); for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) problems.push(`${theme} ${where}: ${v.id} × ${v.nodes.length} — ${v.nodes.slice(0, 2).map((x) => x.target.join(' ')).join(' | ')}`); };
      await scan('cards');
      if (process.env.E2E_SHOTS === '1') await q.screenshot({ path: `${artifacts}/212-${theme}-cards.png`, fullPage: true });
      await q.getByTestId('sv-check').first().click(); await q.getByTestId('sv-check-view').waitFor(); await settle(q);
      await scan('3d-check');
      if (process.env.E2E_SHOTS === '1') await q.screenshot({ path: `${artifacts}/212-${theme}-check.png` });
      await c.close();
    }
    expect(!problems.length, `axe: ${problems.join('; ')}`);

    // 8. 휴대폰 390px: 가로 넘침 없음 · 누르는 칸 44px · 3D 확인도 화면 안에 들어온다
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await phone.addInitScript(() => { try { localStorage.setItem('lefa.studioPhoneNotice.v1', String(Date.now())); } catch { /* 저장소를 못 쓰면 그대로 */ } });
    const m = await phone.newPage(); await m.goto(planUrl, { waitUntil: 'networkidle' }); await m.waitForSelector('html[data-hydrated]', { state: 'attached' });
    await m.getByTestId('savings').waitFor();
    expect(await overflowX(m) <= 1, `the plan scrolls sideways on a phone (${await overflowX(m)}px)`);
    const small = (scope) => m.evaluate((s) => [...document.querySelectorAll(`${s} button, ${s} a`)].filter((x) => x.offsetParent).map((x) => ({ x, r: x.getBoundingClientRect() })).filter(({ r }) => r.width > 0 && (r.height < 44 || r.width < 44)).map(({ x, r }) => `${x.tagName}.${x.className} ${(x.getAttribute('aria-label') ?? x.textContent ?? '').trim().slice(0, 24)} ${Math.round(r.width)}x${Math.round(r.height)}`), scope);
    const tiny = await small('[data-testid=savings]');
    expect(!tiny.length, `targets under 44px in the suggestions on the phone: ${[...new Set(tiny)].join(' | ')}`);
    // 폰의 부품 카드도 아무 데나 누르면 가장 싼 매장이 새 탭으로 열리고, 펼치기 단추는 줄을 편다
    await phone.route(/bricklink\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'ok' }));
    const card = m.getByTestId('plan-table').locator('tr[data-testid=plan-row]').filter({ has: m.getByTestId('plan-bl') }).filter({ hasNot: m.locator('.lf-pl__each', { hasText: '—' }) }).first();
    const [mp] = await Promise.all([phone.waitForEvent('page', { timeout: 8000 }), card.locator('.lf-pl__sub').tap({ force: true })]);
    await mp.waitForURL('https://store.bricklink.com/japan_shop?itemID=700000000', { waitUntil: 'commit', timeout: 8000 });
    await mp.close();
    await card.locator('.lf-pl__tog').tap(); await m.waitForTimeout(400);
    expect(await card.locator('.lf-pl__tog').getAttribute('aria-expanded') === 'true' && phone.pages().length === 1, 'on the phone, the details button in the card did not just open the details');
    await card.locator('.lf-pl__tog').tap();
    await shot(m, 'phone');
    await m.getByTestId('sv-check').first().tap(); const mv = m.getByTestId('sv-check-view'); await mv.waitFor(); await settle(m);
    expect(await overflowX(m) <= 1, 'the 3D check scrolls the phone sideways');
    const tiny2 = await small('[data-testid=sv-check-view]');
    expect(!tiny2.length, `targets under 44px in the 3D check on the phone: ${[...new Set(tiny2)].join(' | ')}`);
    const box = await mv.boundingBox(); expect(box && box.width <= 391 && box.height >= 843, `the phone 3D check does not fill the screen: ${JSON.stringify(box)}`);
    await m.screenshot({ path: `${artifacts}/212-phone-check.png` }).catch(() => undefined);
    await phone.close();
  },
};
