// S1 · LND01 · SHW-03 · GLB-10: 처음 온 사람의 랜딩 — 실제 작품 · 시작하기 버튼(utm을 가입으로 넘긴다) · 메타 태그(canonical · OG · Twitter) ·
// 공유 카드 PNG가 실제로 열린다 · 폰 너비 · landing_view를 보낸다. 로그인한 사람은 /에서 Explore로. 작품 화면의 공유 메뉴(복사 · 카드 미리보기 · share_clicked)
export default {
  name: 'the landing page shows real work and share cards, and a work has a share menu',
  tags: ['landing', 'seo', 'share'],
  async run({ p, b, base, expect, artifacts, ready }) {
    const meta = (page, sel) => page.locator(sel).first().getAttribute('content').catch(() => null);
    const isPng = async (page, url) => page.evaluate(async (u) => { const r = await fetch(u); const b = new Uint8Array(await r.arrayBuffer()); return r.ok && r.headers.get('content-type') === 'image/png' && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47; }, url);
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const a = ready(await ctx.newPage());
    const shot = async (page, name) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/49-${name}.png`, fullPage: true }); };
    try {
      // 랜딩: 가치 문장, 시작하기 · 둘러보기, 랜딩 방문을 한 번 보낸다
      const sent = a.waitForRequest((r) => r.url().endsWith('/api/events') && r.method() === 'POST' && r.postData()?.includes('"landing_view"'), { timeout: 10000 });
      const res = await a.goto(`${base}/?utm_source=e2e&utm_campaign=landing49`);
      expect(res?.status() === 200, `/ answered ${res?.status()}`);
      expect(new URL(a.url()).pathname === '/', `a visitor was sent from / to ${a.url()}`);
      expect(await a.getByRole('heading', { level: 1 }).innerText() === 'Your LEGO builds, in 3D, on one page', 'no value sentence');
      const body = JSON.parse((await sent).postData());
      expect(body.utm_source === 'e2e' && body.utm_campaign === 'landing49', `landing_view carried ${JSON.stringify(body)}`);
      const start = await a.getByRole('link', { name: 'Share your first build' }).first().getAttribute('href');
      expect(/^\/signup\?/.test(start) && new URLSearchParams(start.split('?')[1]).get('next') === '/studio' && start.includes('utm_source=e2e'), `the creator button goes to ${start}`);
      expect(await a.getByRole('link', { name: 'Browse builds' }).first().getAttribute('href') === '/explore', 'no browse button to /explore');

      // 실제 작품만 (시드의 공개 작품) — 카드마다 작품 화면으로, 없으면 빈 상태
      const cards = a.locator('.lf-land-works .lf-pcard');
      const n = await cards.count();
      expect(n > 0 || await a.getByText('No public builds yet').count() === 1, 'neither works nor the empty state');
      for (const href of await cards.locator('a.lf-thumb').evaluateAll((els) => els.map((e) => e.getAttribute('href')))) expect(/^\/projects\/[0-9a-f-]{36}$/.test(href), `a sample links to ${href}`);
      // 사진 대 3D: 실제 작품 중 사진과 3D가 다 있는 것이 있을 때만. 3D는 누르면 불러온다
      if (await a.locator('.lf-land-vs').count()) {
        expect(!(await a.locator('.lf-land-vs canvas').count()), 'the 3D view loads before it is asked for');
        await a.getByRole('button', { name: 'Turn it around in 3D' }).click();
        await a.locator('.lf-land-vs .lf-stage canvas').waitFor({ timeout: 60000 }); // 개발 서버는 처음 열 때 3D 묶음을 만드느라 느리다
      }

      // 메타 태그: 제목 · 설명 · canonical · OG · Twitter, 카드 이미지가 실제 PNG
      expect(/Lefa/.test(await a.title()), `title is ${await a.title()}`);
      expect((await meta(a, 'meta[name="description"]'))?.length > 40, 'no description');
      expect(await a.locator('link[rel="canonical"]').getAttribute('href') === `${new URL(base).origin}/`, 'canonical is not the site root');
      const og = await meta(a, 'meta[property="og:image"]');
      expect(og === `${new URL(base).origin}/og/default.png`, `og:image is ${og}`);
      expect(await meta(a, 'meta[name="twitter:card"]') === 'summary_large_image', 'no large twitter card');
      expect(await meta(a, 'meta[property="og:title"]') && await meta(a, 'meta[property="og:url"]'), 'no og:title / og:url');
      expect(await isPng(a, og), `${og} is not a PNG`);
      expect(!(await a.locator('meta[name="robots"]').count()), 'the landing page is noindex');
      await shot(a, 'desktop');

      // 작품 화면: 작품 카드(서버가 그린 것), 공유 메뉴 — 링크 복사는 share_clicked, 카드 미리보기
      if (n > 0) {
        const href = await cards.first().locator('a.lf-thumb').getAttribute('href');
        await a.goto(`${base}${href}`);
        const card = await meta(a, 'meta[property="og:image"]');
        expect(card?.startsWith(`${new URL(base).origin}/og/projects/${href.split('/').pop()}.png`), `the work's og:image is ${card}`);
        expect(await isPng(a, card), `${card} is not a PNG`);
        expect(await meta(a, 'meta[name="twitter:card"]') === 'summary_large_image', 'the work has no large twitter card');
        await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(base).origin });
        const menu = () => a.locator('.lf-proj-actions').getByRole('button', { name: 'Share' }).click();
        await menu();
        const clicked = a.waitForRequest((r) => r.url().endsWith('/api/events') && r.postData()?.includes('"share_clicked"'), { timeout: 8000 });
        await a.getByRole('menuitem', { name: 'Copy link' }).click();
        const ev = JSON.parse((await clicked).postData());
        expect(ev.target?.kind === 'project' && ev.detail === 'copy-link', `share_clicked carried ${JSON.stringify(ev)}`);
        await a.getByText('Link copied').first().waitFor({ timeout: 5000 });
        expect(await a.evaluate(() => navigator.clipboard.readText()) === `${base}${href}`, 'Copy link copied something else');
        await menu();
        await a.getByRole('menuitem', { name: 'Preview card' }).click();
        const img = a.getByRole('dialog', { name: 'Share card' }).locator('img.lf-share-card');
        await img.waitFor({ timeout: 8000 });
        await a.waitForFunction(() => document.querySelector('img.lf-share-card')?.naturalWidth === 1200, null, { timeout: 10000 });
        await shot(a, 'card');
        await a.keyboard.press('Escape');
        // 프로필도 카드가 있다
        const profile = await a.locator('.lf-proj-owner a').first().getAttribute('href');
        await a.goto(`${base}${profile}`);
        const pcard = await meta(a, 'meta[property="og:image"]');
        expect(/\/og\/u\/[^/]+\.png/.test(pcard ?? '') && await isPng(a, pcard), `the profile's og:image is ${pcard}`);
      }

      // 폰 너비: 옆으로 넘치지 않고 시작하기 버튼이 보인다
      const phone = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); const m = ready(await phone.newPage());
      await m.goto(`${base}/`);
      expect(await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'the landing page scrolls sideways on a phone');
      expect(await m.getByRole('link', { name: 'Share your first build' }).first().isVisible(), 'no creator button on a phone');
      await shot(m, 'phone');
      await phone.close();

      // 로그인한 사람은 예전처럼 Explore로
      await p.goto(`${base}/`);
      await p.waitForURL(/\/explore/, { timeout: 8000 });
    } finally { await ctx.close(); }
  },
};
