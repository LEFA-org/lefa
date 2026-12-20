// 부품 구매 계획: 프로젝트의 빠진 부품 → Wanted List → Plan purchase(가짜 시세) → 계획 · BrickLink XML (조건 · 이유 · 상한가는 요청할 때만)
export default {
  name: 'plan buying the missing parts on BrickLink',
  tags: ['parts'],
  async run({ p, base, expect, artifacts }) {
    const shot = async (name) => { if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/22-${name}.png`, fullPage: true }); };
    // My parts가 비어 있어도(새 계정) 살 수 있다 — 사는 버튼이 보이고, "이미 갖고 있음"은 메뉴 안에만
    await p.goto(`${base}/@samples`, { waitUntil: 'networkidle' });
    await p.locator('a[href^="/projects/"]', { hasText: 'Sample Car' }).first().click(); await p.waitForURL(/\/projects\//);
    await p.goto(p.url().split('?')[0] + '?tab=parts', { waitUntil: 'networkidle' });
    const panel = p.getByRole('region', { name: 'Build this' });
    await panel.waitFor({ timeout: 8000 });
    // 직접 판매가 꺼져 있으면 Plan purchase, 켜져 있으면(E2E) Get parts from Lefa
    await panel.getByRole('button', { name: /^(Plan purchase|Get parts from Lefa)$/ }).waitFor({ timeout: 5000 });
    expect(!(await panel.getByRole('button', { name: /I built this|already own/ }).count()), 'the add-everything button is out in the open');
    // 내 부품을 조금 넣어 둔다 (타이어 넷 — 안 보이는 자리에도 쓸 수 있다)
    await p.goto(`${base}/library?tab=parts`, { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'Import' }).click();
    await p.fill('textarea[name=text]', '<INVENTORY><ITEM><ITEMTYPE>P</ITEMTYPE><ITEMID>3641</ITEMID><COLOR>11</COLOR><QTY>4</QTY></ITEM></INVENTORY>');
    await p.getByRole('dialog').getByRole('button', { name: 'Import' }).click();
    await p.getByText(/Added 4 pieces/).waitFor({ timeout: 8000 });
    await p.goto(`${base}/@samples`, { waitUntil: 'networkidle' });
    await p.locator('a[href^="/projects/"]', { hasText: 'Sample Car' }).first().click(); await p.waitForURL(/\/projects\//);
    await p.goto(p.url().split('?')[0] + '?tab=parts', { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'Save as Wanted List' }).click();
    await p.waitForURL(/\/library\/wanted\/[0-9a-f-]{36}$/, { timeout: 10000 });
    await p.getByRole('link', { name: 'Plan purchase' }).click();
    await p.waitForURL(/\/plan$/);
    await p.getByRole('heading', { name: 'How should Lefa plan?' }).waitFor({ timeout: 8000 });
    // 3D 모델에 이어져 있다 — litor-pack이 가시성(analysis.json)을 썼으면 안 보이는 부품을 안다 (예전 변환기면 그렇다고 말한다)
    await p.getByText(/Linked to the 3D model|This model version can’t show hidden parts yet/).first().waitFor({ timeout: 5000 });
    await shot('settings');
    await p.getByRole('button', { name: 'Make a plan' }).click();
    // 워커가 가짜 시세로 계획한다
    // 번호가 안 맞는 두 줄은 가격이 없다 — 그래서 합계는 "지금까지 확인된 금액"으로 정직하게 나온다 (완성 합계가 아니다)
    await p.getByTestId('plan-summary').waitFor({ timeout: 30000 });
    await p.getByTestId('plan-partial').waitFor({ timeout: 2000 });
    await shot('plan');
    const lots = await p.getByTestId('plan-table').locator('tbody tr[data-testid=plan-row]').count();
    expect(lots > 0, 'the plan has nothing to buy');
    // 내보내기: 요약의 "Export purchase list" → 서랍 (D38 S4) → 내 구매 목록 파일
    await p.getByTestId('plan-export').click();
    const link = p.getByTestId('fewest-drawer').getByTestId('fewest-xml');
    await link.waitFor({ timeout: 5000 });
    const xml = await (await p.request.get(new URL(await link.getAttribute('href'), base).toString())).text();
    expect(!/MAXPRICE/.test(xml) && /<REMARKS>LEFA: LDraw /.test(xml), `the Wanted List has max prices (off by default) or no reasons:\n${xml.slice(0, 400)}`);
    const withMax = await (await p.request.get(new URL(await link.getAttribute('href'), base).toString() + (String(await link.getAttribute('href')).includes('?') ? '&' : '?') + 'max=1')).text();
    expect(/<MAXPRICE>\d+\.\d\d<\/MAXPRICE>/.test(withMax), 'max prices are not available on request');
    await p.getByTestId('fewest-close').click();
    // 새것만으로 계획했다 — 중고를 허용하면 얼마나 줄어드는지 알려 주고, 누르면 그렇게 다시 계획한다
    const hint = p.getByRole('status').filter({ hasText: /Allowing used parts would save about|only sold used/ });
    await hint.waitFor({ timeout: 5000 });
    await hint.getByRole('button', { name: 'Plan with new or used' }).click();
    await p.locator('[data-testid=plan-table] [data-cond=U]').first().waitFor({ timeout: 30000 }); // 새 계획에는 중고 줄이 있다
    expect(!(await p.getByText(/Allowing used parts would save about/).count()), 'the used hint is still shown after planning with used');
    await shot('plan-used');
  },
};
