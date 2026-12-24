// 구매 계획의 "BrickLink에서 구매 준비" 서랍 (D38 S4): 요약의 "구매 목록 내보내기" → 옆 서랍(폰은 아래 시트) → 파일 고르기(내 구매 목록 기본 · 작품 전체 · 구하기 어려운 부품 먼저) ·
// 받기 전 확인(줄 수/개수) · Wanted List 받기(XML, 가격 칸 없음) · "레파는 부품을 팔지 않아요" → X · Esc · 어두운 배경으로 닫히고 포커스가 연 단추로 돌아온다 → 받아도 서랍은 안 닫힌다 → 새로 고치면 닫혀 있다 →
// axe 라이트 · 다크 (서랍 열린 채) → 휴대폰 390px: 시트, 가로 넘침 없음, 누르는 칸 44px (애니메이션이 끝난 뒤 잰다). 파일 내용 대조는 211
import { AxeBuilder } from '@axe-core/playwright';
import { overflowX, planForWork, settle, xmlItems } from '../lib-plan.mjs';

export default {
  name: 'the purchase plan opens “Prepare to buy on BrickLink” in a side drawer (a sheet on a phone) with the Wanted List files, and it closes by X, Esc or the backdrop',
  tags: ['parts', 'plan', 'a11y', 'mobile'],
  async run({ p, b, base, expect, artifacts }) {
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/204-${n}.png` }); };
    const { planUrl, listId } = await planForWork(p, { base, title: `E2E Prep ${Date.now().toString(36)}` });

    // 1. 처음에는 서랍이 없다. 요약의 단추 하나가 연다
    const btn = p.getByTestId('plan-export');
    expect(await p.getByTestId('fewest-drawer').count() === 0, 'the drawer exists before the button is pressed');
    // 번호를 확인할 부품이 있어도 데스크톱 요약은 내보내기 단추를 바로 보인다 (폰의 고정 바만 "확인할 N종 보기"가 먼저)
    expect((await btn.innerText()).trim().length > 0 && await btn.isVisible(), 'the summary has no export button');
    await shot(p, 'closed');

    // 2. 누르면 옆 서랍: 오른쪽 패널, 모달, 초점이 안으로 간다
    await btn.click();
    const drawer = p.getByTestId('fewest-drawer');
    await drawer.waitFor({ timeout: 5000 }); await settle(p);
    expect(await drawer.getAttribute('role') === 'dialog' && await drawer.getAttribute('aria-modal') === 'true', 'the drawer is not a modal dialog');
    expect(await drawer.evaluate((el) => { const r = el.getBoundingClientRect(); return getComputedStyle(el).position === 'fixed' && innerWidth - r.right <= 20 && r.width >= 400 && r.width <= 480; }), 'on a desktop the drawer is not a right-hand panel');
    expect(await drawer.evaluate((el) => el.contains(document.activeElement)), 'the focus did not move into the drawer');
    await drawer.getByRole('heading', { name: 'Prepare to buy on BrickLink' }).waitFor();
    expect((await drawer.innerText()).includes('Lefa doesn’t sell parts. You pay on BrickLink yourself.'), 'the “Lefa doesn’t sell parts” line is missing');
    expect(!(await drawer.innerText()).includes('TBD'), 'the drawer shows a TBD mark');
    // 3단계 안내는 접힌 "BrickLink에서 파일 쓰는 방법" 안에 있다
    const how = drawer.locator('details.lf-fs__how'); expect(await how.count() === 1 && await how.locator('ol li').count() === 3, 'the how-to is not a closed section with three steps');
    expect(await how.evaluate((el) => !el.open), 'the how-to starts open');
    const xmlLink = drawer.getByTestId('fewest-xml');
    expect(new RegExp(`/api/wanted/${listId}/plan\\.xml\\?which=all`).test(await xmlLink.getAttribute('href')), `the default file is ${await xmlLink.getAttribute('href')}`);
    expect(await drawer.getByTestId('fewest-choice-need').isChecked(), 'my purchase list is not the default choice');
    expect((await drawer.getByTestId('fewest-choice-need').locator('xpath=ancestor::label').innerText()).includes('Default'), 'the default choice has no “Default” mark');
    await drawer.getByTestId('fewest-count').getByText(/Matches|Doesn’t match/).waitFor({ timeout: 8000 }); // 받기 전 확인
    await shot(p, 'open');

    // 3. 파일: 누르면 .xml 이 내려오고 서랍은 닫히지 않는다. 가격 칸이 없다
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 10000 }), xmlLink.click()]);
    expect(/\.xml$/.test(dl.suggestedFilename()), `the file is ${dl.suggestedFilename()}`);
    const all = await (await p.request.get(new URL(await xmlLink.getAttribute('href'), base).toString())).text();
    expect(all.startsWith('<INVENTORY>') && /<ITEMID>3001<\/ITEMID>/.test(all) && !/MAXPRICE/.test(all), `my purchase list XML is:\n${all.slice(0, 400)}`);
    expect(await drawer.isVisible(), 'the drawer closed after a download');
    // 작품 전체: 같은 단추가 작품 전체 파일을 가리키고, 받기 전 확인에 일치 문구는 없다 (작품 부품 목록은 계획과 다른 계산)
    await drawer.getByTestId('fewest-choice-all').check();
    expect(/what=all/.test(await xmlLink.getAttribute('href')), 'the whole-work choice does not point at the whole work');
    // 구하기 어려운 부품 먼저: 두 파일. 합은 내 구매 목록과 같고 겹치지 않는다
    await drawer.getByTestId('fewest-choice-rare').check();
    const rareBtn = drawer.getByTestId('fewest-rare'); const restBtn = drawer.getByTestId('fewest-rest');
    expect(await rareBtn.count() === 1 && await restBtn.count() === 1, 'the two files are missing although the orange 1x2 bricks are hard to find');
    {
      const get = async (h) => (await (await p.request.get(new URL(h, base).toString())).text());
      const rare = await get(await rareBtn.getAttribute('href')); const rest = await get(await restBtn.getAttribute('href'));
      expect(JSON.stringify([...xmlItems(rare), ...xmlItems(rest)].sort()) === JSON.stringify(xmlItems(all)), `the two files don't add up to my purchase list: ${xmlItems(rare)} + ${xmlItems(rest)} vs ${xmlItems(all)}`);
      expect(xmlItems(rare).length > 0 && !xmlItems(rare).some((x) => xmlItems(rest).includes(x)), 'a line is in both files, or the hard-to-find file is empty');
      expect((await drawer.innerText()).includes('doubles the quantities'), 'the double-import warning is missing');
      const [dl2] = await Promise.all([p.waitForEvent('download', { timeout: 10000 }), rareBtn.click()]);
      expect(/\.xml$/.test(dl2.suggestedFilename()), 'the hard-to-find file is not an .xml');
    }
    await drawer.getByTestId('fewest-choice-need').check();

    // 4. 닫기: X · Esc · 어두운 배경 → 연 단추로 초점이 돌아온다
    for (const how of ['x', 'esc', 'scrim']) {
      if (!(await drawer.count())) { await btn.click(); await drawer.waitFor(); }
      if (how === 'x') await drawer.getByTestId('fewest-close').click();
      else if (how === 'esc') await p.keyboard.press('Escape');
      else await p.locator('.lf-fs__scrim').click({ position: { x: 20, y: 300 } });
      await drawer.waitFor({ state: 'detached', timeout: 5000 });
      expect(await btn.evaluate((el) => el === document.activeElement), `closing with ${how} did not return the focus to the button`);
    }
    // 서랍이 열린 채 Tab을 눌러도 초점이 뒤 화면으로 새지 않는다
    await btn.click(); await drawer.waitFor();
    for (let i = 0; i < 40; i++) await p.keyboard.press('Tab');
    expect(await drawer.evaluate((el) => el.contains(document.activeElement)), 'the focus leaked out of the open drawer');
    await p.keyboard.press('Escape'); await drawer.waitFor({ state: 'detached' });

    // 5. 열림은 주소에 담지 않는다 (새로 고치면 닫힌다)
    await btn.click(); await drawer.waitFor();
    expect(!/fewest|drawer|prep/i.test(new URL(p.url()).search), `the address carries the drawer: ${p.url()}`);
    await p.reload({ waitUntil: 'networkidle' }); await p.waitForSelector('html[data-hydrated]', { state: 'attached' });
    expect(await p.getByTestId('fewest-drawer').count() === 0, 'the drawer is still open after a reload');

    // 6. axe 라이트 · 다크 (서랍 열린 채)
    const storageState = await p.context().storageState();
    const problems = [];
    for (const theme of ['light', 'dark']) {
      const c = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
      await c.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
      const q = await c.newPage(); await q.goto(planUrl, { waitUntil: 'networkidle' }); await q.waitForSelector('html[data-hydrated]', { state: 'attached' });
      await q.getByTestId('plan-export').click(); await q.getByTestId('fewest-drawer').waitFor(); await q.getByTestId('fewest-count').getByText(/Matches|Doesn’t match/).waitFor({ timeout: 8000 }); await settle(q);
      await shot(q, `open-${theme}`);
      const r = await new AxeBuilder({ page: q }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) problems.push(`${theme}: ${v.id} × ${v.nodes.length} — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
      await c.close();
    }
    expect(!problems.length, `axe: ${problems.join('; ')}`);

    // 7. 휴대폰 390px: 아래 고정 바 → (확인할 부품이 있으면 먼저 "확인할 N종 보기") → 내보내기 → 시트, 넘침 없음, 누르는 칸 44px
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await phone.addInitScript(() => { try { localStorage.setItem('lefa.studioPhoneNotice.v1', String(Date.now())); } catch { /* 저장소를 못 쓰면 그대로 */ } });
    const m = await phone.newPage(); await m.goto(planUrl, { waitUntil: 'networkidle' }); await m.waitForSelector('html[data-hydrated]', { state: 'attached' });
    expect(await overflowX(m) <= 1, 'the plan scrolls sideways on a phone');
    const review = m.getByTestId('plan-review');
    if (await review.isVisible()) { await review.tap(); await m.getByTestId('plan-export-bar').waitFor({ timeout: 5000 }); } // 한 번 살펴보면 바의 동작이 내보내기로 바뀐다
    // 판매자 비교 결과가 있으면 아래 고정 바는 3가지 비교의 "BrickLink에서 구매 준비"(같은 서랍을 연다)가 맡는다
    const bar = m.getByTestId(await m.getByTestId('sp-prepare-bar').count() ? 'sp-prepare-bar' : 'plan-export-bar');
    const bb = await bar.boundingBox(); expect(bb && bb.height >= 44, `the bar button is ${bb?.height}px tall`);
    await shot(m, 'phone-closed');
    await bar.tap();
    const sheet = m.getByTestId('fewest-drawer'); await sheet.waitFor(); await settle(m);
    expect(await sheet.getAttribute('role') === 'dialog' && await sheet.getAttribute('aria-modal') === 'true', 'the phone drawer is not a modal sheet');
    const sb = await sheet.boundingBox(); expect(sb && Math.abs(sb.y + sb.height - 844) <= 1 && sb.width >= 389, `the sheet is not at the bottom: ${JSON.stringify(sb)}`);
    expect(sb.height <= 844 * 0.92 + 1 && await sheet.evaluate((el) => getComputedStyle(el).overflowY === 'auto'), 'the sheet is taller than the screen and does not scroll');
    await sheet.getByTestId('fewest-xml').scrollIntoViewIfNeeded(); expect(await sheet.getByTestId('fewest-xml').isVisible(), 'the download button is out of reach in the sheet');
    expect(await overflowX(m) <= 1, 'the open sheet scrolls the page sideways');
    const tiny = await sheet.evaluate((el) => [...el.querySelectorAll('a[href], button, summary, input')].filter((x) => x.offsetParent).map((x) => { const r = (x.closest('label') ?? x).getBoundingClientRect(); return { s: (x.getAttribute('aria-label') ?? x.textContent ?? '').trim().slice(0, 24), w: Math.round(r.width), h: Math.round(r.height) }; }).filter((x) => x.h < 44 || x.w < 44));
    expect(!tiny.length, `targets under 44px in the sheet: ${JSON.stringify(tiny)}`);
    await shot(m, 'phone-open');
    await sheet.getByTestId('fewest-close').tap(); await sheet.waitFor({ state: 'detached', timeout: 5000 });
    expect(await bar.evaluate((el) => el === document.activeElement), 'closing the sheet did not return the focus to the bar button');
    expect(await m.evaluate(() => document.documentElement.style.overflow !== 'hidden'), 'the page is still locked after the sheet closed');
    await phone.close();
  },
};
