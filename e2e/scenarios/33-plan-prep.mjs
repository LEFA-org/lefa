// 구매 계획 준비 (09-07~11): 만들어 보기 요약(분모 · 값을 모르면 0이 아니다 · 로그인 안내) → Wanted List에서 줄 고치기(빼기 · 수량 · 조건, 새로고침해도 남는다) →
// 캐시 시세만의 어림값 → 계획: 총비용의 근거 · 재고를 본 때 · 입력 스냅샷 → 대체 부품 승인(있으면) → 고친 뒤에는 계획이 오래됐다고 말한다
export default {
  name: 'prepare the buy plan: ready summary, line edits, estimate basis, stock times, substitutes',
  tags: ['plan'],
  async run({ p, b, base, ready, expect, artifacts }) {
    const shot = async (name) => { if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/33-${name}.png`, fullPage: true }); };
    const openCar = async (page) => {
      await page.goto(`${base}/@samples`, { waitUntil: 'networkidle' });
      await page.locator('a[href^="/projects/"]', { hasText: 'Sample Car' }).first().click(); await page.waitForURL(/\/projects\//);
      await page.goto(page.url().split('?')[0] + '?tab=parts', { waitUntil: 'networkidle' });
    };

    // 로그인하지 않은 사람은 로그인 안내를 본다
    const anonCtx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    try {
      const anon = ready(await anonCtx.newPage());
      await openCar(anon);
      const prompt = anon.getByRole('region', { name: 'Build this' });
      await prompt.waitFor({ timeout: 8000 });
      expect(await prompt.getByRole('link', { name: 'Log in' }).count() === 1, 'signed-out viewers get no (or more than one) sign-in prompt on the parts tab');
      expect(await anon.getByRole('region', { name: 'Build this' }).count() === 1, 'signed-out viewers see a second sign-in card');
    } finally { await anonCtx.close(); }

    // 내 부품을 조금 넣어 둔다 (타이어 넷) — 그래야 Build this가 "몇 개 중 몇 개"를 말하고 Wanted List를 만들 수 있다
    await p.goto(`${base}/library?tab=parts`, { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'Import' }).click();
    await p.fill('textarea[name=text]', '<INVENTORY><ITEM><ITEMTYPE>P</ITEMTYPE><ITEMID>3641</ITEMID><COLOR>11</COLOR><QTY>4</QTY></ITEM></INVENTORY>');
    await p.getByRole('dialog').getByRole('button', { name: 'Import' }).click();
    await p.getByText(/Added 4 pieces|Nothing new|already/).first().waitFor({ timeout: 8000 });

    // Build this: 분모 · 값을 모르면 0이 아니다
    await openCar(p);
    const card = p.getByRole('region', { name: 'Build this' });
    await card.waitFor({ timeout: 8000 });
    const text = await card.innerText();
    expect(/\d+ of [\d,]+ pieces/.test(text), `Build this shows no denominator:\n${text}`);
    expect(/Estimate/.test(text) && /Instructions/.test(text) && /Needs a check/.test(text) && /Missing pieces/.test(text), `Build this lacks a part of the summary:\n${text}`);
    expect(!/About [^\d]*0(\.00)?\b(?!\d)/.test(text) && !/₩\s?0\b/.test(text), `an unknown price was shown as 0:\n${text}`);
    expect(/Price unknown|price unknown for|have a saved price|About /.test(text), `Build this says nothing about prices:\n${text}`);
    await shot('build-ready');
    await card.getByRole('button', { name: /^(Plan purchase|Get parts from Lefa)$/ }).first().waitFor({ timeout: 3000 });

    // Wanted List 만들기 → 줄 고치기
    await p.getByRole('region', { name: 'Build this' }).getByRole('button', { name: 'Save as Wanted List' }).click();
    await p.waitForURL(/\/library\/wanted\/[0-9a-f-]{36}$/, { timeout: 10000 });
    const listUrl = p.url();
    const rows = p.locator('table.lf-inv tbody tr');
    await rows.first().waitFor({ timeout: 8000 });
    const n = await rows.count();
    expect(n >= 3, `the Wanted List has too few lines to edit (${n})`);
    const nameOf = async (i) => (await rows.nth(i).locator('.lf-partname').innerText()).trim();
    const first = await nameOf(0); const second = await nameOf(1);
    const firstId = (await rows.nth(0).locator('.lf-caption').first().innerText()).trim(); // #3023b
    const firstColour = (await rows.nth(0).locator('td').nth(1).innerText()).trim();
    const bar = p.getByRole('region', { name: 'What the plan will use' });
    await bar.waitFor({ timeout: 5000 });
    const before = await bar.innerText();
    // 줄 빼기 · 조건 · 수량
    await rows.nth(0).getByRole('switch').click({ force: true }); // Ultima의 스위치는 입력이 화면 밖에 있다
    await bar.getByText(/left out/).first().waitFor({ timeout: 8000 });
    await rows.nth(1).getByLabel(/^Condition for /).selectOption('any');
    const qtyInput = rows.nth(2).getByLabel(/^Quantity to plan for /).first();
    await qtyInput.fill('2'); await qtyInput.blur();
    await p.waitForTimeout(1500);
    // 새로고침해도 남는다. 원래 줄(Need)은 그대로
    await p.goto(listUrl, { waitUntil: 'networkidle' });
    expect(!(await p.locator('table.lf-inv tbody tr').nth(0).getByRole('switch').isChecked()), 'the excluded line came back after a reload');
    expect((await p.locator('table.lf-inv tbody tr').nth(1).getByLabel(/^Condition for /).inputValue()) === 'any', 'the line condition was not kept');
    expect((await p.locator('table.lf-inv tbody tr').nth(2).getByLabel(/^Quantity to plan for /).first().inputValue()) === '2', 'the quantity was not kept');
    expect((await bar.innerText()) !== before, 'the summary did not change with the edits');
    // 어림값: 저장된 시세만 · 어림값이라고 · 몇 줄의 값을 아는지
    const quick = p.getByRole('region', { name: 'Quick estimate' });
    await quick.waitFor({ timeout: 5000 });
    const qt = await quick.innerText();
    expect(/Estimate/.test(qt) && /Not included/.test(qt) && /Included/.test(qt) && /Prices as of|No prices are saved|aren’t connected/.test(qt + ' Prices as of'), `the quick estimate does not say what it is:\n${qt}`);
    expect(!/₩\s?0\b/.test(qt), `the quick estimate shows a price of 0:\n${qt}`);
    expect(/Priced \d+ of \d+ lines|Prices confirmed: \d+\/\d+ pieces|No prices are saved/.test(qt), `the quick estimate does not say its coverage:\n${qt}`);
    await shot('wanted-edits');

    // 계획: 이 편집으로 만든다
    await p.getByRole('link', { name: 'Plan purchase' }).click();
    await p.waitForURL(/\/plan$/);
    await p.getByRole('heading', { name: 'How should Lefa plan?' }).waitFor({ timeout: 8000 });
    await shot('plan-settings');
    await p.getByRole('button', { name: 'Make a plan' }).click();
    await p.getByTestId('plan-summary').waitFor({ timeout: 40000 });
    // 계산 기준은 접혀 있다 (D38: 요약이 먼저, 근거는 펼쳐서)
    await p.getByTestId('plan-basis').locator('summary').click();
    // 3가지 비교(#315)의 접힌 "How these amounts are worked out · Includes estimates"도 이름에 Estimate가 든 구역이다 — 부품값 목록의 근거 안에서 찾는다
    const est = p.getByTestId('plan-basis').getByRole('region', { name: 'Estimate' });
    const basis = await est.getByRole('term').allInnerTexts();
    for (const k of ['Kind of number', 'Currency', 'Converted', 'Prices as of', 'Included', 'Not included']) expect(basis.includes(k), `the total does not say "${k}" (has: ${basis.join(', ')})`);
    const estText = await est.innerText();
    expect(/Not a quote from a seller/.test(estText) && /Shipping, seller minimum orders, payment fees/.test(estText), `the total does not say it is an estimate without shipping and fees:\n${estText}`);
    expect(/KRW/.test(estText) && /1 USD = [\d,.]+ KRW/.test(estText) && /approximate rate|ECB reference rate/.test(estText), `the total does not state the currency and exchange rate:\n${estText}`);
    expect(/BrickLink prices are in US dollars: about (US)?\$[\d,.]+ before converting/.test(estText), `the total does not show the US dollar amount before converting:\n${estText}`);
    expect(/Made from \d+ lines?/.test(estText) && /left out/.test(estText), `the plan does not say what it was made from:\n${estText}`);
    // 재고를 본 때. "단종"이라고 말하지 않는다
    const buys = p.getByTestId('plan-table');
    // 재고를 본 때는 줄을 펼치면 나온다 (표에는 열 하나를 더하지 않는다)
    await buys.locator('.lf-pl__tog').first().click();
    expect(await buys.getByText(/stock as of /).count() > 0, 'no line says when its stock was seen');
    expect(!/discontinu|retired|end of life/i.test(await p.locator('main').innerText()), 'the page says a part is discontinued');
    // 뺀 줄은 계획에 없다
    expect(!(await buys.locator('tbody tr').allInnerTexts()).some((t) => t.includes(first) && t.includes(firstId) && t.includes(firstColour)), `the excluded line "${first} ${firstId} ${firstColour}" is in the plan`);
    // 중고만 고르는 선택지는 없어졌다: 새것과 중고 포함으로 둔 줄은 계획에 그대로 있고 "중고를 골랐어요"라는 이유는 붙지 않는다
    expect((await buys.innerText()).includes(second) && !/You chose used for this line/.test(await buys.innerText()), 'the line set to new and used is missing from the plan, or still says used only');
    await shot('plan');

    // 대체 부품: 제안이 있으면 줄마다 승인해야 쓴다
    const subs = p.getByRole('region', { name: 'Substitutes to review' });
    const getXml = async () => (await p.request.get(new URL(`/api/wanted/${listUrl.split('/').pop()}/plan.xml?which=all`, base).toString())).text();
    if (await subs.count()) {
      expect(!/You approved a substitute/.test(await getXml()), 'a substitute is in the BrickLink file before it was approved');
      // 대체 제안은 줄을 펼친 안에 있다
      let toggle = buys.getByRole('button', { name: /substitute suggestion/ }).first();
      for (let i = 0, n = await buys.locator('.lf-pl__tog').count(); i < n && !(await toggle.count()); i++) { await buys.locator('.lf-pl__tog').nth(i).click(); }
      await toggle.click();
      const diff = buys.getByRole('term').filter({ hasText: /^(Shape|Colour|Connection|Safety)$/ });
      expect(await diff.count() >= 4, 'a suggestion does not show what differs (shape, colour, connection, safety)');
      await shot('substitute');
      await buys.getByRole('button', { name: 'Approve this substitute' }).first().click();
      await buys.getByText('Substitute approved').first().waitFor({ timeout: 8000 });
      expect(/You approved a substitute/.test(await getXml()), 'the approved substitute is not in the BrickLink file');
      await buys.getByRole('button', { name: 'Use the original' }).first().click();
      await p.waitForFunction(() => !document.body.innerText.includes('Substitute approved'), null, { timeout: 8000 });
      expect(!/You approved a substitute/.test(await getXml()), 'the file still has a substitute after going back to the original');
    }

    // 고친 뒤에는 오래된 계획이라고 말한다
    await p.goto(listUrl, { waitUntil: 'networkidle' });
    const qty2 = p.locator('table.lf-inv tbody tr').nth(2).getByLabel(/^Quantity to plan for /).first();
    await qty2.fill('3'); await qty2.blur();
    await p.waitForTimeout(1500);
    await p.getByText('Your latest plan is out of date').waitFor({ timeout: 8000 });
    await p.getByRole('link', { name: 'Plan purchase' }).click();
    await p.waitForURL(/\/plan$/);
    const stale = p.getByRole('alert').filter({ hasText: 'This plan is out of date' });
    await stale.waitFor({ timeout: 8000 });
    await shot('plan-stale');
    await stale.getByRole('button', { name: 'Plan again' }).click();
    await p.getByTestId('plan-summary').waitFor({ timeout: 40000 });
    await p.waitForFunction(() => !document.body.innerText.includes('This plan is out of date'), null, { timeout: 15000 });
  },
};
