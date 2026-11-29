// E2E-11 · 같은 부품 목록을 다시 가져오면 수량이 두 배가 되기 전에 묻는다
const XML = '<INVENTORY><ITEM><ITEMTYPE>P</ITEMTYPE><ITEMID>3641</ITEMID><COLOR>11</COLOR><QTY>4</QTY></ITEM><ITEM><ITEMTYPE>P</ITEMTYPE><ITEMID>3004</ITEMID><COLOR>5</COLOR><QTY>2</QTY></ITEM></INVENTORY>';
export default {
  name: 'importing the same parts list twice asks first',
  tags: ['parts'],
  async run({ p, base }) {
    await p.goto(`${base}/library?tab=parts`, { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'Import' }).click();
    const dialog = p.getByRole('dialog');
    await dialog.locator('textarea[name=text]').fill(XML);
    await dialog.getByRole('button', { name: 'Import' }).click();
    await dialog.getByText('You imported this list before').waitFor({ timeout: 8000 });
    // 붙여 넣은 목록은 그대로 남아 있고, 골라서 다시 가져올 수 있다
    await dialog.getByText('Import it again anyway').click();
    await dialog.getByRole('button', { name: 'Import' }).click();
    await p.getByText(/Added 6 pieces in 2 lines/).waitFor({ timeout: 8000 });
  },
};
