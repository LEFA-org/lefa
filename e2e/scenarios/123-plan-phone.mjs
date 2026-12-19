// 구매 계획 화면들이 휴대폰(390 · 360)에서 읽힌다: Wanted List → 계획(살 것 표) → Lefa에서 사기(견적 · 결제 · 주문)를
// 영어 · 한국어 · 일본어로 열어 ① 가로 스크롤이 없고 ② 눌린 표 칸(한 글자씩 쌓이는 "수량" · "새 것")이 없고 ③ 살 것 표의 줄이 카드로 쌓이며 정보가 그대로 있고 ④ 누르는 것은 44px 이상인지 본다
import { autoConfirm, findSqueezed } from '../lib.mjs';

export default {
  name: 'the buy plan, Get parts, checkout and order screens fit a phone in English, Korean and Japanese',
  tags: ['plan', 'mobile'],
  async run({ p, b, base, email, ready, expect, artifacts }) {
    const host = new URL(base).hostname;
    // 내 부품을 조금 넣어 두고(22와 같다) Sample Car의 빠진 부품을 Wanted List로 → 계획
    await p.goto(`${base}/library?tab=parts`, { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'Import' }).click();
    await p.fill('textarea[name=text]', '<INVENTORY><ITEM><ITEMTYPE>P</ITEMTYPE><ITEMID>3641</ITEMID><COLOR>11</COLOR><QTY>4</QTY></ITEM></INVENTORY>');
    await p.getByRole('dialog').getByRole('button', { name: 'Import' }).click();
    await p.getByText(/Added 4 pieces|Nothing new|already/).first().waitFor({ timeout: 8000 });
    await p.goto(`${base}/@samples`, { waitUntil: 'networkidle' });
    await p.locator('a[href^="/projects/"]', { hasText: 'Sample Car' }).first().click(); await p.waitForURL(/\/projects\//);
    const projectUrl = p.url().split('?')[0];
    await p.goto(`${projectUrl}?tab=parts`, { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'Save as Wanted List' }).click();
    await p.waitForURL(/\/library\/wanted\/[0-9a-f-]{36}$/, { timeout: 10000 });
    const listUrl = p.url();
    await p.getByRole('link', { name: 'Plan purchase' }).click(); await p.waitForURL(/\/plan$/);
    const planUrl = p.url();
    await p.getByRole('button', { name: 'Make a plan' }).click();
    await p.getByText(/^(About .+ on BrickLink|.+ confirmed so far)$/).waitFor({ timeout: 30000 });
    // 살 것 표 · 대체 부품이 있는 줄(있으면)이 휴대폰에서도 보이도록 중고를 허용한 계획도 하나
    const lots = await p.getByRole('region', { name: 'What to buy' }).locator('tbody tr').count();
    expect(lots > 3, `the plan has too few lines to check a phone layout (${lots})`);

    // Lefa에서 사기: 견적 요청 → 운영자 승인 → 결제 → 주문 (08과 같은 흐름)
    await p.goto(`${projectUrl}?tab=parts`, { waitUntil: 'networkidle' });
    await Promise.all([p.waitForURL(/\/get-parts\//), p.getByRole('button', { name: 'Get parts from Lefa' }).click()]);
    const getParts = p.url().split('?')[0];
    await p.getByRole('button', { name: 'Request a quote' }).click();
    await p.getByText('We’re checking stock with our suppliers').waitFor({ timeout: 8000 });
    const storageState = await p.context().storageState();
    const phoneAt = async (width, lang, theme = 'light') => {
      const c = await b.newContext({ storageState, viewport: { width, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
      await c.addCookies([{ name: 'lefa_lang', value: lang, domain: host, path: '/' }, { name: 'lefa_theme', value: theme, domain: host, path: '/' }]);
      return { c, q: ready(await c.newPage()) };
    };
    const bad = [];
    const check = async (q, label, { buys = false } = {}) => {
      await q.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'), null, { timeout: 5000 }).catch(() => {});
      const over = await q.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (over > 1) bad.push(`${label}: ${over}px wider than the phone`);
      const sq = await q.evaluate(findSqueezed);
      if (sq.length) bad.push(`${label}: ${sq.slice(0, 4).join(' | ')}`);
      if (buys) {
        // 살 것 표: 줄마다 카드로 쌓인다 — 가로로 밀어야 보이는 칸이 없고, 정보(부품 · 색 · 수량 · 조건 · 재고 · 값 · 이유)가 그대로 있다
        const r = await q.evaluate(() => {
          const t = document.querySelector('.lf-bp__buys'); const row = t?.querySelector('tbody tr:not(.lf-subrow)'); if (!t || !row) return null;
          const cells = [...row.children].map((td) => { const r = td.getBoundingClientRect(); return { right: Math.round(r.right), w: Math.round(r.width), text: td.textContent.trim().length }; });
          const box = t.closest('.lf-bp__scroll');
          return { cells, scrolls: box ? box.scrollWidth - box.clientWidth : 0, headVisible: getComputedStyle(t.querySelector('thead')).display !== 'none' };
        });
        if (!r) bad.push(`${label}: the buy table is missing`);
        else {
          if (r.scrolls > 1) bad.push(`${label}: the buy table scrolls sideways by ${r.scrolls}px`);
          if (r.headVisible) bad.push(`${label}: the buy table keeps its column header on a phone`);
          const vw = await q.evaluate(() => innerWidth); const off = r.cells.filter((c) => c.text > 0 && (c.right > vw || (c.w < 48 && c.text > 3)));
          if (off.length) bad.push(`${label}: cells off screen or narrower than 48px: ${JSON.stringify(off)}`);
          if (r.cells.filter((c) => c.text > 0).length < 6) bad.push(`${label}: the lot card dropped information (${r.cells.length} cells)`);
        }
        // 계획 화면에서 누르는 것(분할 버튼 · 대체 부품 · 내려받기 · 더 보기)은 44px 이상
        const small = await q.evaluate(() => [...document.querySelectorAll('.lf-plan button, .lf-plan a.ult-button')].map((el) => ({ el, r: el.getBoundingClientRect() })).filter(({ r }) => r.width > 0 && (r.height < 44 || r.width < 44)).map(({ el, r }) => `${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 16)} ${Math.round(r.width)}×${Math.round(r.height)}`));
        if (small.length) bad.push(`${label}: controls under 44px: ${[...new Set(small)].join(' | ')}`);
      }
    };
    const ops = ready(await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage()); await autoConfirm(ops);
    await ops.goto(`${base}/login`); await ops.fill('input[name=email]', 'ops@lefa.local'); await ops.fill('input[name=password]', 'lefa-demo-1');
    await Promise.all([ops.waitForURL((u) => !u.pathname.startsWith('/login')), ops.click('button[type=submit]')]);
    // 계획 전후 화면 · 견적을 기다리는 화면
    let orderUrl = null; let checkoutUrl = null;
    for (const [width, lang] of [[390, 'en'], [390, 'ko'], [390, 'ja'], [360, 'ko']]) {
      const { c, q } = await phoneAt(width, lang);
      const at = (s) => `[${width}px ${lang}] ${s}`;
      for (const [name, url, o] of [['wanted list', listUrl], ['plan', planUrl, { buys: true }], ['project parts', `${projectUrl}?tab=parts`], ['get parts (quote waiting)', getParts]]) {
        await q.goto(url, { waitUntil: 'networkidle' });
        if (name === 'plan') await q.getByRole('region', { name: /What to buy|살 것|買う/ }).first().waitFor({ timeout: 15000 });
        await check(q, at(name), o);
        // 대체 부품 제안이 있으면 펼친 모양(비교 카드)도 본다
        if (name === 'plan') {
          const open = q.getByRole('region', { name: /What to buy|살 것|買う/ }).first().locator('.lf-subs__bar button').first();
          if (await open.count()) { await open.scrollIntoViewIfNeeded(); await open.click(); await q.locator('.lf-sub__diff').first().waitFor({ timeout: 5000 }); await check(q, at('plan with a substitute open'), o); }
        }
        if (process.env.E2E_SHOTS === '1') await q.screenshot({ path: `${artifacts}/123-${name.replace(/\W+/g, '-')}-${width}-${lang}.png`, fullPage: true });
      }
      await c.close();
      if (lang === 'en' && width === 390 && !orderUrl) {
        // 운영자가 견적을 보내고, 결제해 주문을 만든다 (뒤 언어들이 이 화면들을 이어 쓴다)
        await ops.goto(`${base}/ops/quotes`, { waitUntil: 'networkidle' });
        await Promise.all([ops.waitForURL(/\/ops\/quotes\/.+/), ops.locator('tr', { hasText: email }).locator('a').first().click()]);
        await ops.getByRole('button', { name: 'Approve and send' }).click(); await ops.getByText('Ready to buy').waitFor({ timeout: 8000 });
        await p.goto(getParts, { waitUntil: 'networkidle' });
        await p.getByRole('link', { name: 'Continue to checkout' }).waitFor({ timeout: 8000 });
        const firm = await phoneAt(390, 'en'); await firm.q.goto(getParts, { waitUntil: 'networkidle' }); await check(firm.q, '[390px en] get parts (firm quote)'); await firm.c.close();
        await Promise.all([p.waitForURL(/\/checkout\//), p.getByRole('link', { name: 'Continue to checkout' }).click()]);
        checkoutUrl = p.url();
        await p.locator('input[name=shipTo], input[name=name]').first().waitFor({ timeout: 8000 });
        if (!(await p.getByRole('radio', { name: /address from my last order/ }).count())) { await p.fill('input[name=name]', 'E2E Tester'); await p.fill('input[name=phone]', '010-0000-0000'); await p.fill('textarea[name=address]', '1 Test-ro, Seoul'); }
        if (await p.getByLabel(/Buy only the/).count()) await p.getByLabel(/Buy only the/).check();
        await p.getByText(/I agree to the sale terms/).click();
        await Promise.all([p.waitForURL(/\/orders\/[^?]+$/), p.getByRole('button', { name: /^Pay ₩/ }).click()]);
        orderUrl = p.url().split('?')[0];
      }
    }
    // 견적 · 결제 · 주문 화면은 한국어 · 일본어 · 360에서도
    for (const [width, lang] of [[390, 'en'], [390, 'ko'], [390, 'ja'], [360, 'ko']]) {
      const { c, q } = await phoneAt(width, lang);
      for (const [name, url] of [['get parts (firm quote)', getParts], ['checkout', checkoutUrl], ['order', orderUrl], ['orders', `${base}/orders`]]) {
        if (name === 'checkout') { await q.goto(url, { waitUntil: 'networkidle' }).catch(() => {}); } else await q.goto(url, { waitUntil: 'networkidle' });
        await check(q, `[${width}px ${lang}] ${name}`);
        if (process.env.E2E_SHOTS === '1') await q.screenshot({ path: `${artifacts}/123-${name.replace(/\W+/g, '-')}-${width}-${lang}.png`, fullPage: true });
      }
      await c.close();
    }
    if (bad.length) console.log(bad.join('\n'));
    expect(!bad.length, `these screens break on a phone:\n${bad.join('\n')}`);
  },
};
