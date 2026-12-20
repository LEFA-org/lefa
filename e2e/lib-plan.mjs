// 구매 계획 E2E 공용 (204 · 210 · 211): 작품 하나를 올리고 → Wanted List → 계획까지 간다
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createWork } from './lib.mjs';


/** 주황 3004의 개수: 가짜 시세의 재고(약 620개)보다 조금 적게 — 계획에서도 "구하기 어려운 줄"(재고가 필요한 수의 2배 미만)이 된다 */
export const ORANGE = 500;
/** 흔한 줄(빨강 3001 · 3004 · 3022 둘) + 주황(BrickLink 4, 가짜 시세에서 드문 색) 3004 × ORANGE 한 줄 + 번호를 확인해야 하는 3829c01 한 줄 */
export const planLdr = (title) => ['0 ' + title, '0 Name: plan-d38.ldr', '0 Author: e2e', '',
  '1 4 0 0 0 1 0 0 0 1 0 0 0 1 3001.dat', '1 4 0 -24 0 1 0 0 0 1 0 0 0 1 3001.dat', '1 4 40 0 0 1 0 0 0 1 0 0 0 1 3004.dat', '1 4 0 -48 0 1 0 0 0 1 0 0 0 1 3022.dat', '1 4 0 -72 0 1 0 0 0 1 0 0 0 1 3022.dat',
  '1 4 80 0 0 1 0 0 0 1 0 0 0 1 3829c01.dat',
  ...Array.from({ length: ORANGE }, (_, i) => `1 25 ${(i % 15) * 20} ${-96 - Math.floor(i / 15) * 24} 0 1 0 0 0 1 0 0 0 1 3004.dat`), ''].join('\n');

/** 가로로 넘치는 양 (px) */
export const overflowX = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
/** 애니메이션이 끝날 때까지 기다린다 (창 · 시트는 끝난 뒤에 잰다) */
export const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
/** "₩7,148" · "−₩1,436" · "7,148원" 같은 글자에서 숫자 (부호 포함) */
export const num = (s) => { const m = /([−-])?\D*?([\d,]+(?:\.\d+)?)/.exec(String(s).replace(/\s+/g, '')); return m ? (m[1] ? -1 : 1) * Number(m[2].replace(/,/g, '')) : NaN; };
/** BrickLink 파일의 (번호:색:상태=수량) 목록 — 같은 부품이어도 새것과 중고는 다른 줄 */
export const xmlItems = (x) => [...x.matchAll(/<ITEMID>([^<]+)<\/ITEMID>\s*<COLOR>(\d+)<\/COLOR>\s*<MINQTY>(\d+)<\/MINQTY>\s*(?:<MAXPRICE>[^<]*<\/MAXPRICE>\s*)?<CONDITION>(\w)<\/CONDITION>/g)].map((m) => `${m[1]}:${m[2]}:${m[4]}=${m[3]}`).sort();
export const xmlQty = (x) => xmlItems(x).reduce((n, i) => n + Number(i.split('=')[1]), 0);

/** 작품 올리기 → 작품 페이지 부품 탭에서 Wanted List → 계획. 돌려주는 것: 목록 · 계획 주소 */
export async function planForWork(p, { base, title, ldr = planLdr(title), beforePlan }) {
  // Wanted List 만들기 단추는 내 부품이 하나라도 있어야 나온다 — 이 작품과 상관없는 부품 하나를 넣어 둔다
  await importParts(p, { base, xml: blXml([['3641', 11, 4]]) });
  const file = join(mkdtempSync(join(tmpdir(), 'lefa-e2e-plan-d38-')), 'plan-d38.ldr'); writeFileSync(file, ldr);
  const { id } = await createWork(p, { base, title });
  await p.setInputFiles('input[name=model]', file);
  await p.getByRole('button', { name: 'Upload' }).click();
  await p.getByText('Ready', { exact: true }).waitFor({ timeout: 40000 });
  await p.goto(`${base}/projects/${id}?tab=parts`, { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'Save as Wanted List' }).click();
  await p.waitForURL(/\/library\/wanted\/[0-9a-f-]{36}$/, { timeout: 10000 });
  const listUrl = p.url(); const listId = listUrl.split('/').pop();
  await p.getByRole('link', { name: 'Plan purchase' }).click(); await p.waitForURL(/\/plan$/);
  const planUrl = p.url();
  if (beforePlan) await beforePlan(); // 계획 전에 내 부품을 바꾸는 시나리오용 (계획은 만들 때의 내 부품을 쓴다)
  await p.goto(planUrl, { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'Make a plan' }).click();
  await p.getByTestId('plan-summary').waitFor({ timeout: 40000 });
  return { id, listUrl, listId, planUrl };
}

/** 내 부품 목록에 BrickLink XML을 넣는다 (Library → Parts → Import) */
export async function importParts(p, { base, xml }) {
  await p.goto(`${base}/library?tab=parts`, { waitUntil: 'networkidle' });
  await p.getByRole('button', { name: 'Import' }).click();
  await p.fill('textarea[name=text]', xml);
  await p.getByRole('dialog').getByRole('button', { name: 'Import' }).click();
  await p.getByText(/Added \d+ pieces|Nothing new|already/).first().waitFor({ timeout: 8000 });
}
export const blXml = (items) => `<INVENTORY>${items.map(([id, color, qty]) => `<ITEM><ITEMTYPE>P</ITEMTYPE><ITEMID>${id}</ITEMID><COLOR>${color}</COLOR><QTY>${qty}</QTY></ITEM>`).join('')}</INVENTORY>`;
