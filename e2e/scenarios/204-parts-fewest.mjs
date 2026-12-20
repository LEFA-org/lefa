// Parts 탭 "BrickLink에서 구매 준비" (D34 · PRD S4): 가격 띠 아래 한 줄 카드 → 누르면 옆 서랍(1100px 이하는 아래 시트) → 3단계 안내 · 파일 고르기(내 구매 목록 기본 · 작품 전체 · 구하기 어려운 부품 먼저) · 받기 전 줄 수/개수 · Wanted List 받기(XML, 가격 칸 없음) · "레파는 부품을 팔지 않아요" →
// X · Esc · 카드 다시 누르기로 닫히고 포커스가 카드로 돌아온다 → 받아도 서랍은 닫히지 않는다 → 평균 · 최저가 어느 쪽에서도 열린다 → 새로 고치면 닫혀 있다(주소에 안 담는다) →
// axe 라이트 · 다크 (서랍 열린 채) → 휴대폰 390px: 시트, 가로 넘침 없음, 누르는 칸 44px (애니메이션이 끝난 뒤 잰다)
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { createWork } from '../lib.mjs';

// 흔한 줄 셋(빨강) + 주황(BrickLink 4, 가짜 시세에서 드문 색) 3004 × 150 한 줄 — 150개를 사려면 재고가 모자라 "구하기 어려운 줄"이 된다
const LDR = ['0 Fewest sellers', '0 Name: fewest.ldr', '0 Author: e2e', '',
  '1 4 0 0 0 1 0 0 0 1 0 0 0 1 3001.dat', '1 4 0 -24 0 1 0 0 0 1 0 0 0 1 3001.dat', '1 4 40 0 0 1 0 0 0 1 0 0 0 1 3004.dat', '1 4 0 -48 0 1 0 0 0 1 0 0 0 1 3022.dat',
  ...Array.from({ length: 150 }, (_, i) => `1 25 ${(i % 15) * 20} ${-72 - Math.floor(i / 15) * 24} 0 1 0 0 0 1 0 0 0 1 3004.dat`), ''].join('\n');

export default {
  name: 'the Parts tab offers “Prepare to buy on BrickLink”: a card opens a side drawer (a sheet on a phone) with the Wanted List files, and it closes by X, Esc or the card',
  tags: ['parts', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, artifacts }) {
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/204-${n}.png` }); };
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
    const file = join(mkdtempSync(join(tmpdir(), 'lefa-e2e-fewest-')), 'fewest.ldr'); writeFileSync(file, LDR);
    const { url: editor } = await createWork(p, { base, title: `E2E Fewest ${Date.now().toString(36)}` });
    await p.setInputFiles('input[name=model]', file);
    await p.getByRole('button', { name: 'Upload' }).click();
    await p.getByText('Ready', { exact: true }).waitFor({ timeout: 30000 });

    const open = async (page, q = '') => { await page.goto(`${editor}?tab=parts${q}`, { waitUntil: 'networkidle' }); return page.locator('#se-panel-parts'); };
    const panel = await open(p);
    // 시세를 한 번 받아 둔다 (구하기 어려운 줄이 있으면 두 번째 단추가 나온다)
    const calc = panel.getByRole('region', { name: 'Estimated cost' }).getByRole('button', { name: /^Calculate (prices|again)$/ });
    await calc.waitFor({ timeout: 8000 });
    // 앞 시나리오가 같은 부품의 시세를 캐시에 넣어 뒀으면 "Calculate again"이다 — 어느 쪽이든 눌러서 이 작품의 모든 줄 시세를 채운다
    await calc.click(); await panel.getByRole('region', { name: 'Estimated cost' }).and(p.locator('[aria-busy=false]')).waitFor({ timeout: 30000 });
    await panel.getByText(/(About|Confirmed so far:) \$/).first().waitFor({ timeout: 20000 });
    await open(p);

    // 1. 한 줄 카드: 가격 띠 바로 아래, 닫혀 있다, 서랍은 아직 없다
    const card = panel.getByTestId('fewest-card');
    await card.waitFor({ timeout: 5000 });
    expect((await card.innerText()).includes('Prepare to buy on BrickLink') && (await card.innerText()).includes('Choosing shops and checking shipping happen on BrickLink.'), 'the card has no title');
    expect(await card.getAttribute('aria-expanded') === 'false', 'the card starts open');
    expect(await p.getByTestId('fewest-drawer').count() === 0, 'the drawer exists before the card is pressed');
    const order = await panel.evaluate((el) => { const a = el.querySelector('.lf-pp__strip'), c = el.querySelector('[data-testid=fewest-card]'); return a && c && !!(a.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING); });
    expect(order, 'the card is not below the price strip');
    await shot(p, 'closed');

    // 2. 누르면 옆 서랍: 오른쪽 열(표 옆)에 서고, 카드는 열린 상태, 초점이 서랍 안으로 간다
    await card.click();
    const drawer = p.getByTestId('fewest-drawer');
    await drawer.waitFor({ timeout: 5000 });
    await settle(p);
    expect(await card.getAttribute('aria-expanded') === 'true', 'the card does not show it is open');
    expect(await drawer.evaluate((el) => !!el.closest('.lf-pc__rail')) && await drawer.evaluate((el) => getComputedStyle(el).position !== 'fixed'), 'on a desktop the drawer is not a column beside the table');
    expect(await drawer.evaluate((el) => el.contains(document.activeElement)), 'the focus did not move into the drawer');
    await drawer.getByRole('heading', { name: 'Prepare to buy on BrickLink' }).waitFor();
    expect(await drawer.locator('ol li').count() === 3, 'the drawer does not have the three steps');
    expect((await drawer.innerText()).includes('Lefa doesn’t sell parts. You pay on BrickLink yourself.'), 'the “Lefa doesn’t sell parts” line is missing');
    expect(!(await drawer.innerText()).includes('TBD'), 'the drawer shows a TBD mark');
    const xmlLink = drawer.getByTestId('fewest-xml');
    expect(/what=need/.test(await xmlLink.getAttribute('href')) && /format=bricklink/.test(await xmlLink.getAttribute('href')), 'the default file is not my purchase list');
    expect(await drawer.getByTestId('fewest-choice-need').isChecked(), 'my purchase list is not the default choice');
    await p.waitForFunction(() => /lines/.test(document.querySelector('[data-testid=fewest-count]')?.textContent ?? ''), null, { timeout: 8000 }); // 받기 전 줄 수 · 개수
    expect((await drawer.innerText()).includes('part numbers, colours and quantities only'), 'the file note is missing');
    await shot(p, 'open');

    // 3. 파일: 누르면 .xml 이 내려오고 서랍은 닫히지 않는다. 가격 칸이 없다
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 10000 }), xmlLink.click()]);
    expect(/\.xml$/.test(dl.suggestedFilename()), `the file is ${dl.suggestedFilename()}`);
    const all = await (await p.request.get(new URL(await xmlLink.getAttribute('href'), base).toString())).text();
    expect(all.startsWith('<INVENTORY>') && /<ITEMID>3001<\/ITEMID>/.test(all) && !/MAXPRICE/.test(all), `my purchase list XML is:\n${all.slice(0, 400)}`);
    expect(await drawer.isVisible(), 'the drawer closed after a download');
    // 작품 전체를 고르면 같은 단추가 작품 전체 파일을 가리킨다
    await drawer.getByTestId('fewest-choice-all').check();
    expect(/what=all/.test(await xmlLink.getAttribute('href')), 'the whole-work choice does not point at the whole work');
    // 구하기 어려운 부품 먼저: 두 파일. 합은 내 구매 목록과 같고 겹치지 않는다
    await drawer.getByTestId('fewest-choice-rare').check();
    const rareBtn = drawer.getByTestId('fewest-rare'); const restBtn = drawer.getByTestId('fewest-rest');
    expect(await rareBtn.count() === 1 && await restBtn.count() === 1, 'the two files are missing although 150 orange 1x2 bricks are hard to find');
    {
      const hrefR = await rareBtn.getAttribute('href'); const hrefC = await restBtn.getAttribute('href'); expect(/what=needrare/.test(hrefR) && /what=needcommon/.test(hrefC), `the links are ${hrefR} ${hrefC}`);
      const get = async (h) => (await (await p.request.get(new URL(h, base).toString())).text());
      const rare = await get(hrefR); const rest = await get(hrefC);
      const items = (x) => [...x.matchAll(/<ITEMID>([^<]+)<\/ITEMID>\s*<COLOR>(\d+)<\/COLOR>\s*<MINQTY>(\d+)<\/MINQTY>/g)].map((m) => `${m[1]}:${m[2]}=${m[3]}`).sort();
      expect(JSON.stringify([...items(rare), ...items(rest)].sort()) === JSON.stringify(items(all)), `the two files don't add up to my purchase list: ${items(rare)} + ${items(rest)} vs ${items(all)}`);
      expect(items(rare).length > 0 && !items(rare).some((x) => items(rest).includes(x)), 'a line is in both files, or the hard-to-find file is empty');
      expect((await drawer.innerText()).includes('doubles the quantities'), 'the double-import warning is missing');
      const [dl2] = await Promise.all([p.waitForEvent('download', { timeout: 10000 }), rareBtn.click()]);
      expect(/\.xml$/.test(dl2.suggestedFilename()), 'the hard-to-find file is not an .xml');
    }
    await drawer.getByTestId('fewest-choice-need').check();

    // 4. 닫기: X → 카드로 초점, 카드 다시 누르기, Esc
    await drawer.getByTestId('fewest-close').click();
    await drawer.waitFor({ state: 'detached', timeout: 5000 });
    expect(await card.evaluate((el) => el === document.activeElement), 'closing with X did not return the focus to the card');
    expect(await card.getAttribute('aria-expanded') === 'false', 'the card still shows open after X');
    await card.click(); await drawer.waitFor(); await card.click(); await drawer.waitFor({ state: 'detached', timeout: 5000 });
    await card.click(); await drawer.waitFor(); await p.keyboard.press('Escape'); await drawer.waitFor({ state: 'detached', timeout: 5000 });
    expect(await card.evaluate((el) => el === document.activeElement), 'Esc did not return the focus to the card');

    // 5. 평균 · 최저가 어느 쪽에서도 같은 서랍. 열림은 주소에 담지 않는다 (새로 고치면 닫힌다)
    for (const basis of ['', '&basis=lowest']) {
      const pn = await open(p, basis);
      await pn.getByTestId('fewest-card').click(); await pn.page().getByTestId('fewest-drawer').waitFor({ timeout: 5000 });
      expect(!/fewest|drawer/i.test(new URL(p.url()).search), `the address carries the drawer: ${p.url()}`);
      expect((await p.getByTestId('fewest-drawer').innerText()).includes('part numbers, colours and quantities only'), `no file note on basis "${basis}"`);
    }
    await p.reload({ waitUntil: 'networkidle' }); await p.waitForSelector('html[data-hydrated]', { state: 'attached' });
    expect(await p.getByTestId('fewest-drawer').count() === 0, 'the drawer is still open after a reload');

    // 6. axe 라이트 · 다크 (서랍 열린 채)
    const storageState = await p.context().storageState();
    const problems = [];
    for (const theme of ['light', 'dark']) {
      const c = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
      await c.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
      const q = await c.newPage(); await q.goto(`${editor}?tab=parts`, { waitUntil: 'networkidle' }); await q.waitForSelector('html[data-hydrated]', { state: 'attached' });
      await q.getByTestId('fewest-card').click(); await q.getByTestId('fewest-drawer').waitFor(); await settle(q);
      await shot(q, `open-${theme}`);
      const r = await new AxeBuilder({ page: q }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) problems.push(`${theme}: ${v.id} × ${v.nodes.length} — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
      await c.close();
    }
    expect(!problems.length, `axe: ${problems.join('; ')}`);

    // 7. 휴대폰 390px: 카드 전체가 누르는 칸, 열면 아래에서 올라오는 시트, 넘침 없음, 누르는 칸 44px
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await phone.addInitScript(() => { try { localStorage.setItem('lefa.studioPhoneNotice.v1', String(Date.now())); } catch { /* 저장소를 못 쓰면 그대로 */ } });
    const m = await phone.newPage(); await m.goto(`${editor}?tab=parts`, { waitUntil: 'networkidle' }); await m.waitForSelector('html[data-hydrated]', { state: 'attached' });
    const mc = m.getByTestId('fewest-card');
    expect(await m.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, 'the closed Parts tab scrolls sideways on a phone');
    const cb = await mc.boundingBox(); expect(cb && cb.height >= 44 && cb.width >= 300, `the phone card is ${cb?.width}×${cb?.height}`);
    await shot(m, 'phone-closed');
    await mc.tap();
    const sheet = m.getByTestId('fewest-drawer'); await sheet.waitFor(); await settle(m);
    expect(await sheet.getAttribute('role') === 'dialog' && await sheet.getAttribute('aria-modal') === 'true', 'the phone drawer is not a modal sheet');
    const sb = await sheet.boundingBox(); expect(sb && Math.abs(sb.y + sb.height - 844) <= 1 && sb.width >= 389, `the sheet is not at the bottom: ${JSON.stringify(sb)}`);
    // 파일 고르기가 들어와 시트가 길어졌다: 화면 92% 안에서 스스로 스크롤하고, 받기 단추는 스크롤하면 닿는다
    expect(sb.height <= 844 * 0.92 + 1 && await sheet.evaluate((el) => getComputedStyle(el).overflowY === 'auto'), 'the sheet is taller than the screen and does not scroll');
    await sheet.getByTestId('fewest-xml').scrollIntoViewIfNeeded(); expect(await sheet.getByTestId('fewest-xml').isVisible(), 'the download button is out of reach in the sheet');
    expect(await m.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, 'the open sheet scrolls the page sideways');
    const tiny = await sheet.evaluate((el) => [...el.querySelectorAll('a[href], button')].filter((x) => x.offsetParent).map((x) => { const r = x.getBoundingClientRect(); return { s: (x.getAttribute('aria-label') ?? x.textContent ?? '').trim().slice(0, 24), w: Math.round(r.width), h: Math.round(r.height) }; }).filter((x) => x.w < 44 || x.h < 44));
    expect(!tiny.length, `targets under 44px in the sheet: ${JSON.stringify(tiny)}`);
    await shot(m, 'phone-open');
    await sheet.getByTestId('fewest-close').tap(); await sheet.waitFor({ state: 'detached', timeout: 5000 });
    expect(await m.evaluate(() => document.documentElement.style.overflow !== 'hidden'), 'the page is still locked after the sheet closed');
    await phone.close();
  },
};
