// E2E-11 · import parts and see them in Build this
export default {
  name: 'import parts and see them in Build this',
  tags: ['parts'],
  async run({ p, b, base, expect }) {
    // 앞 시나리오의 이동이 막 끝난 자리라 가끔 이 이동이 끊긴다(ERR_ABORTED) — 가라앉기를 기다리고, 끊기면 한 번 더
    await p.waitForLoadState('networkidle').catch(() => {});
    await p.goto(`${base}/library?tab=parts`, { waitUntil: 'networkidle' }).catch(async (e) => { if (!/ERR_ABORTED/.test(String(e))) throw e; await p.goto(`${base}/library?tab=parts`, { waitUntil: 'networkidle' }); });
    await p.getByRole('button', { name: 'Import' }).click();
    await p.fill('textarea[name=text]', '<INVENTORY><ITEM><ITEMTYPE>P</ITEMTYPE><ITEMID>3641</ITEMID><COLOR>11</COLOR><QTY>4</QTY></ITEM><ITEM><ITEMTYPE>P</ITEMTYPE><ITEMID>3004</ITEMID><COLOR>5</COLOR><QTY>2</QTY></ITEM></INVENTORY>');
    await p.getByRole('dialog').getByRole('button', { name: 'Import' }).click();
    await p.getByText(/Added 6 pieces in 2 lines/).waitFor({ timeout: 8000 });
    await p.goto(`${base}/@samples`, { waitUntil: 'networkidle' });
    await p.locator('a[href^="/projects/"]', { hasText: 'Sample Car' }).first().click(); await p.waitForURL(/\/projects\//);
    await p.goto(p.url().split('?')[0] + '?tab=parts', { waitUntil: 'networkidle' });
    const have = await p.locator('[data-cell="owned"]').innerText();
    expect(/\b6 of [\d,]+ pieces/.test(have), `Build this shows “${have.replace(/\n/g, ' ')}”, expected 6 pieces`);
    const xml = await (await p.request.get(p.url().split('?')[0].replace('/projects/', '/api/projects/') + '/missing?format=bricklink')).text();
    expect(xml.includes('<INVENTORY>') && !xml.includes('<ITEMID>3641</ITEMID>'), 'missing-parts XML still lists the tyres you own');
  },
};
