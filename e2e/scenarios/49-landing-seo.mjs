// S1 · Figma D1 LND01 · LNDM01 · SC01 · P02 · GLB-10: 처음 온 사람의 랜딩 — 실제 작품 · 시작하기 버튼(utm을 가입으로 넘긴다) · Founding Creators · 바닥의 상표 안내 ·
// 메타 태그(canonical · OG · Twitter) · 공유 카드 PNG · 폰 너비 · landing_view. 로그인한 사람은 /에서 Explore로. 작품 화면의 공유 메뉴(복사 · 카드 내려받기 · 미리보기 · share_clicked)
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
      expect(await a.getByRole('heading', { level: 1 }).innerText() === 'Show your build the way you built it.', 'no value sentence');
      expect(await a.getByText('For LEGO builders').count() === 1, 'no hero badge');
      const body = JSON.parse((await sent).postData());
      expect(body.utm_source === 'e2e' && body.utm_campaign === 'landing49', `landing_view carried ${JSON.stringify(body)}`);
      const start = await a.getByRole('link', { name: 'Create your showcase' }).first().getAttribute('href');
      expect(/^\/signup\?/.test(start) && new URLSearchParams(start.split('?')[1]).get('next') === '/studio' && start.includes('utm_source=e2e'), `the creator button goes to ${start}`);
      expect(await a.getByRole('link', { name: 'Explore builds' }).first().getAttribute('href') === '/explore', 'no browse button to /explore');
      expect(await a.getByRole('heading', { name: 'From files and photos to a page you can share.' }).count() === 1, 'no How it works section');
      expect(await a.getByRole('heading', { name: 'Founding Creators' }).count() === 1 && await a.getByRole('link', { name: 'Apply as a Founding Creator' }).count() === 1, 'no Founding Creators band');
      expect(await a.getByText('LEGO® is a trademark of the LEGO Group', { exact: false }).count() === 1 && await a.getByRole('navigation', { name: 'Footer' }).getByRole('link', { name: 'Contact' }).count() === 1, 'no trademark notice or Contact link');

      // 실제 작품만 (시드의 공개 작품, 6개까지) — 작품 화면으로. 없으면 섹션이 없다
      const cards = a.locator('.lf-land-gallery li');
      const n = await cards.count();
      expect(n <= 6 && (n > 0) === (await a.getByRole('heading', { name: 'Real builds from the Lefa gallery.' }).count() === 1), `the gallery has ${n} works`);
      for (const href of await cards.locator('a.lf-land-gallery__img').evaluateAll((els) => els.map((e) => e.getAttribute('href')))) expect(/^\/projects\/[0-9a-f-]{36}$/.test(href), `a sample links to ${href}`);
      // 머리의 실제 작품 카드: 3D가 있으면 "Drag to rotate", 누르면 그때 3D를 불러온다
      const turn = a.locator('.lf-land-hero').getByRole('button', { name: /^Turn .* around in 3D$/ });
      if (await turn.count()) {
        expect(!(await a.locator('.lf-land-hero canvas').count()), 'the 3D view loads before it is asked for');
        await turn.click();
        await a.locator('.lf-land-hero .lf-stage canvas').waitFor({ timeout: 60000 }); // 개발 서버는 처음 열 때 3D 묶음을 만드느라 느리다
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
        const href = await cards.first().locator('a.lf-land-gallery__img').getAttribute('href');
        await a.goto(`${base}${href}`);
        const card = await meta(a, 'meta[property="og:image"]');
        expect(card?.startsWith(`${new URL(base).origin}/og/projects/${href.split('/').pop()}.png`), `the work's og:image is ${card}`);
        expect(await isPng(a, card), `${card} is not a PNG`);
        expect(await meta(a, 'meta[name="twitter:card"]') === 'summary_large_image', 'the work has no large twitter card');
        await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(base).origin });
        const menu = () => a.locator('.lf-proj-actions').getByRole('button', { name: 'Share' }).click();
        await menu();
        const clicked = a.waitForRequest((r) => r.url().endsWith('/api/events') && r.postData()?.includes('"share_clicked"'), { timeout: 8000 });
        const pop = a.getByRole('dialog', { name: 'Share this work' });
        const download = await pop.getByRole('link', { name: /Download share card/ }).getAttribute('href');
        expect(download === card.replace(new URL(base).origin, ''), `the card download is ${download}`);
        await pop.getByRole('button', { name: /^Copy link/ }).click();
        const ev = JSON.parse((await clicked).postData());
        expect(ev.target?.kind === 'project' && ev.detail === 'copy-link', `share_clicked carried ${JSON.stringify(ev)}`);
        await a.getByText('Link copied').first().waitFor({ timeout: 5000 });
        expect(await a.evaluate(() => navigator.clipboard.readText()) === `${base}${href}`, 'Copy link copied something else');
        await menu();
        await pop.getByText('How it looks when shared').waitFor({ timeout: 5000 });
        await pop.locator('img.lf-share-card').waitFor({ timeout: 8000 });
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
      expect(await m.getByRole('link', { name: 'Create your showcase' }).first().isVisible(), 'no creator button on a phone');
      await shot(m, 'phone');
      await phone.close();

      // 로그인한 사람은 예전처럼 Explore로
      await p.goto(`${base}/`);
      await p.waitForURL(/\/explore/, { timeout: 8000 });
    } finally { await ctx.close(); }
  },
};
