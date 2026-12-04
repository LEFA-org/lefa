// 09-04 · 09-05 · 09-06: 색을 모르는 부품(본색 16)은 missing이 아니라 check로, 내가 고른 색이 Build this · 내려받기 · Wanted List에 쓰이고, 지우면 처음으로, BrickLink "any"는 확인 필요
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { editorTab, publishProject } from '../lib.mjs';

// 3004(1×2) 본색(16) 둘 + 3022(2×2 플레이트) 빨강 하나 — 겹치지 않게 쌓는다
const LDR = ['0 Colour test', '0 Name: colour-test.ldr', '0 Author: e2e', '',
  '1 16 0 0 0 1 0 0 0 1 0 0 0 1 3004.dat', '1 16 0 -24 0 1 0 0 0 1 0 0 0 1 3004.dat', '1 4 0 -48 0 1 0 0 0 1 0 0 0 1 3022.dat', ''].join('\n');
const BL = (...items) => `<INVENTORY>${items.map((i) => `<ITEM><ITEMTYPE>P</ITEMTYPE>${i}</ITEM>`).join('')}</INVENTORY>`;

export default {
  name: 'choose a colour for parts whose colour the model doesn’t say',
  tags: ['parts'],
  async run({ p, base, expect, artifacts }) {
    const shot = async (name) => { if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/32-${name}.png`, fullPage: true }); };
    // 1. 본색 부품이 든 작은 모델을 올려 공개한다
    const file = join(mkdtempSync(join(tmpdir(), 'lefa-e2e-colour-')), 'colour-test.ldr'); writeFileSync(file, LDR);
    await p.goto(`${base}/studio/projects/new`);
    await p.fill('input[name=title]', 'E2E Colours');
    await p.selectOption('select[name=category]', 'Vehicles');
    await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/), p.getByRole('button', { name: 'Create work' }).click()]);
    const id = p.url().split('?')[0].split('/').pop();
    await editorTab(p, 'Showcase');
    await p.setInputFiles('input[name=model]', file);
    await p.getByRole('button', { name: 'Upload' }).click();
    await p.getByText('Ready', { exact: true }).waitFor({ timeout: 30000 });
    await publishProject(p);
    await p.getByText('Published', { exact: true }).first().waitFor({ timeout: 5000 });

    // 2. 내 부품: 파랑 1×2 둘(확실) + 상태가 "상관없음"(X)인 타이어 하나 — X는 새것으로 넣되 확인 필요
    await p.goto(`${base}/library?tab=parts`, { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'Import' }).click();
    await p.fill('textarea[name=text]', BL('<ITEMID>3004</ITEMID><COLOR>7</COLOR><QTY>2</QTY><CONDITION>N</CONDITION>', '<ITEMID>3641</ITEMID><COLOR>11</COLOR><QTY>1</QTY><CONDITION>X</CONDITION>'));
    await p.getByRole('dialog').getByRole('button', { name: 'Import' }).click();
    await p.getByText(/Added 3 pieces in 2 lines — 1 needs a check/).waitFor({ timeout: 8000 });
    await p.keyboard.press('Escape');
    await p.getByText(/condition is “any”/).first().waitFor({ timeout: 5000 });

    // 3. 부품 탭: 본색 줄은 missing이 아니라 "Choose a colour"
    await p.goto(`${base}/projects/${id}?tab=parts`, { waitUntil: 'networkidle' });
    const row = p.locator('tbody tr', { hasText: 'Brick 1 x 2' });
    await row.getByRole('button', { name: 'Choose a colour' }).waitFor({ timeout: 8000 });
    expect((await row.innerText()).includes('Choose a colour') && !/Missing/.test(await row.innerText()), 'the main-colour line says Missing instead of asking for a colour');
    await shot('unknown');

    // 4. 파랑을 고르면 가진 파랑 둘로 "다 있음" — 원래 색(Main Colour)은 줄에 그대로 보인다
    await row.getByRole('button', { name: 'Choose a colour' }).click();
    await p.getByRole('button', { name: 'Blue', exact: true }).click();
    await row.getByText('Using Blue').waitFor({ timeout: 8000 });
    await row.getByText('Have all').waitFor({ timeout: 5000 });
    expect(/Main Colou?r/i.test(await row.innerText()), 'the model’s own colour is no longer shown on the line');
    await shot('chosen');

    // 5. 부족한 부품 내려받기에는 고른 색이 아니라 안 가진 것만: 빨강 2×2 플레이트 하나
    const missingUrl = async (format) => new URL(await p.locator('a[download]').first().getAttribute('href'), base).toString().replace(/all=1&format=[\w-]+/, `format=${format}`); // 부품 탭의 첫 내려받기(Wanted List XML · PT07)에서 모자란 부품 주소로
    const csv = await (await p.request.get(await missingUrl('csv'))).text();
    expect(csv.trim() === 'Part,Color,Quantity\n3022,4,1', `the missing-parts CSV is “${csv.trim()}”`);

    // 6. 흰색으로 바꾸면 흰색 1×2가 모자란 것 — 내려받기와 Wanted List에 흰색(BrickLink 1)으로
    await row.getByRole('button', { name: 'Change' }).click();
    await p.getByRole('button', { name: 'White', exact: true }).click();
    await row.getByText('Using White').waitFor({ timeout: 8000 });
    await row.getByText(/Missing 2/).waitFor({ timeout: 5000 });
    const xml = await (await p.request.get(await missingUrl('bricklink'))).text();
    expect(/<ITEMID>3004<\/ITEMID>\s*<COLOR>1<\/COLOR>\s*<MINQTY>2<\/MINQTY>/.test(xml), `the BrickLink XML doesn’t ask for 2 white 3004:\n${xml.slice(0, 500)}`);
    await p.getByRole('button', { name: 'Save as Wanted List' }).click();
    await p.waitForURL(/\/library\/wanted\/[0-9a-f-]{36}$/, { timeout: 10000 });
    await p.getByText('White').first().waitFor({ timeout: 5000 });
    expect(!(await p.getByText('Main Colour').count()), 'the Wanted List shows the main colour');
    await shot('wanted');

    // 7. 지우면 처음 상태로: 다시 "Choose a colour", 내려받기에 원래 줄이 돌아온다
    await p.goto(`${base}/projects/${id}?tab=parts`, { waitUntil: 'networkidle' });
    await row.getByRole('button', { name: /^Clear the colour for/ }).click();
    await row.getByRole('button', { name: 'Choose a colour' }).waitFor({ timeout: 8000 });
    const back = await (await p.request.get(await missingUrl('csv'))).text();
    expect(back.trim().split('\n').slice(1).sort().join('|') === '3004,16,2|3022,4,1', `after clearing the CSV is “${back.trim()}”`);

    // 8. 좁은 화면에서도 고를 수 있다
    await p.setViewportSize({ width: 390, height: 844 });
    await p.goto(`${base}/projects/${id}?tab=parts`, { waitUntil: 'networkidle' });
    await p.locator('tbody tr', { hasText: 'Brick 1 x 2' }).getByRole('button', { name: 'Choose a colour' }).click();
    await p.getByRole('button', { name: 'Black', exact: true }).waitFor({ timeout: 5000 });
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'the colour picker makes the page scroll sideways at 390px');
    await shot('mobile-picker');
    await p.keyboard.press('Escape');
    await p.setViewportSize({ width: 1440, height: 900 });
  },
};
