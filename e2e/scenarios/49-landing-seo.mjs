// S1 · GLB-10 · SC01 · P02: /는 누구든 Explore로. 창작자 랜딩은 /for-creators (어디에 걸지 아직 정하지 않았다 — noindex · sitemap에 없음):
// 머리의 샘플 3D(Media Lab 체험과 같은 샘플, 데모 계정 이름 없음) · 시작하기(utm을 가입으로 넘긴다) · Founding Creators · 받는 것 · 지금 vs Lefa · 질문 · 바닥의 상표 안내 ·
// 메타 태그(canonical · OG · Twitter) · 폰 너비 · landing_view. 작품 화면의 공유 카드 · 공유 메뉴(복사 · 카드 내려받기 · 미리보기 · share_clicked)
export default {
  name: 'the creators page pitches with a live sample, / goes to Explore, and a work has share cards and a share menu',
  tags: ['landing', 'seo', 'share'],
  async run({ p, b, base, expect, artifacts, ready }) {
    const meta = (page, sel) => page.locator(sel).first().getAttribute('content').catch(() => null);
    const isPng = async (page, url) => page.evaluate(async (u) => { const r = await fetch(u); const b = new Uint8Array(await r.arrayBuffer()); return r.ok && r.headers.get('content-type') === 'image/png' && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47; }, url);
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const a = ready(await ctx.newPage());
    const shot = async (page, name) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/49-${name}.png`, fullPage: true }); };
    const origin = new URL(base).origin;
    try {
      // /는 로그인하지 않은 사람도 Explore로
      await a.goto(`${base}/`);
      expect(new URL(a.url()).pathname === '/explore', `a visitor on / ended up on ${a.url()}`);

      // 창작자 랜딩: 가치 문장, 버튼 둘(Founding · 시작하기), 방문을 한 번 보낸다
      const sent = a.waitForRequest((r) => r.url().endsWith('/api/events') && r.method() === 'POST' && r.postData()?.includes('"landing_view"'), { timeout: 10000 });
      const res = await a.goto(`${base}/for-creators?utm_source=e2e&utm_campaign=landing49`);
      expect(res?.status() === 200, `/for-creators answered ${res?.status()}`);
      const h1 = (await a.getByRole('heading', { level: 1 }).textContent()).replace(/\s+/g, ' ').trim();
      expect(h1 === 'Show your build in 3D. Share it everywhere.', `the headline is "${h1}"`);
      expect(await a.getByText('For LEGO builders').count() === 1, 'no hero badge');
      const body = JSON.parse((await sent).postData());
      expect(body.utm_source === 'e2e' && body.utm_campaign === 'landing49', `landing_view carried ${JSON.stringify(body)}`);
      const start = await a.getByRole('link', { name: 'Create your showcase' }).first().getAttribute('href');
      expect(/^\/signup\?/.test(start) && new URLSearchParams(start.split('?')[1]).get('next') === '/studio' && start.includes('utm_source=e2e'), `the creator button goes to ${start}`);
      const founding = await a.getByRole('link', { name: 'Become a Founding Creator' }).first().getAttribute('href');
      expect(founding.startsWith('/founding-creators?') && founding.includes('utm_campaign=landing49'), `the Founding button goes to ${founding}`);
      for (const h of ['One build, four ways to use it.', 'One work instead of a pile of tools.', 'From files and photos to a page you can share.', 'Keep your accounts. Lefa connects your work.', 'Founding Creators', 'Questions']) {
        expect(await a.getByRole('heading', { name: h, exact: true }).count() === 1, `no "${h}" section`);
      }
      expect(await a.getByRole('link', { name: 'Try it free with a sample' }).getAttribute('href') === '/tools/media/try', 'the Media Lab benefit does not link the free sample');
      expect(await a.getByText('LEGO® is a trademark of the LEGO Group', { exact: false }).count() === 1 && await a.getByRole('navigation', { name: 'Footer' }).getByRole('link', { name: 'Contact' }).count() === 1, 'no trademark notice or Contact link');
      // 꾸민 작품 · 데모 창작자 · 지난 "곧 나와요" 문구가 없다 (갤러리는 알파 뒤에 실제 창작자로 다시)
      const text = await a.locator('main').innerText();
      for (const bad of ['coming soon', 'Real builds', 'Mira Kang', 'Jun Lee', 'Lefa Samples', 'E2E']) expect(!text.includes(bad), `the page shows "${bad}"`);
      // 질문은 펼쳐 볼 수 있다
      await a.getByRole('button', { name: 'Can people download my original file?' }).click();
      await a.getByText('can’t be fully protected from copying', { exact: false }).waitFor({ timeout: 5000 });

      // 머리의 샘플 3D: 화면에 들어오면 불러와 돈다, "Sample" 표시와 출처 링크
      if (await a.locator('.lf-fc-stage').count()) {
        expect(await a.locator('.lf-fc-stage__tag').innerText() === 'Sample', 'the hero model is not labelled as a sample');
        expect(/^\/projects\/[0-9a-f-]{36}$/.test(await a.getByRole('link', { name: 'Source and license' }).getAttribute('href')), 'no link to where the sample comes from');
        await a.locator('.lf-fc-stage[data-state="ready"] canvas').waitFor({ timeout: 60000 }); // 개발 서버는 처음 열 때 3D 묶음을 만드느라 느리다
        expect(await a.getByRole('button', { name: 'Auto-rotate' }).count() === 1, 'no way to stop the turning model');
      }

      // 메타 태그: 제목 · 설명 · canonical · OG · Twitter, 카드 이미지가 실제 PNG, 아직 색인하지 않는다
      expect(/Lefa/.test(await a.title()), `title is ${await a.title()}`);
      expect((await meta(a, 'meta[name="description"]'))?.length > 40, 'no description');
      expect(await a.locator('link[rel="canonical"]').getAttribute('href') === `${origin}/for-creators`, 'canonical is not /for-creators');
      const og = await meta(a, 'meta[property="og:image"]');
      expect(og === `${origin}/og/default.png`, `og:image is ${og}`);
      expect(await meta(a, 'meta[name="twitter:card"]') === 'summary_large_image', 'no large twitter card');
      expect(await meta(a, 'meta[property="og:title"]') && await meta(a, 'meta[property="og:url"]'), 'no og:title / og:url');
      expect(await isPng(a, og), `${og} is not a PNG`);
      expect(await meta(a, 'meta[name="robots"]') === 'noindex', 'the creators page can be indexed before its place is decided');
      const sitemap = await a.evaluate(async () => (await fetch('/sitemap.xml')).text());
      expect(!sitemap.includes('/for-creators') && !sitemap.includes(`<loc>${origin}/</loc>`), 'the sitemap lists /for-creators or the / redirect');
      await shot(a, 'desktop');

      // 작품 화면: 작품 카드(서버가 그린 것), 공유 메뉴 — 링크 복사는 share_clicked, 카드 미리보기
      await a.goto(`${base}/explore?view=gallery`);
      const href = await a.locator('main a[href^="/projects/"]').first().getAttribute('href').catch(() => null);
      if (href) {
        await a.goto(`${base}${href}`);
        const card = await meta(a, 'meta[property="og:image"]');
        expect(card?.startsWith(`${origin}/og/projects/${href.split('/').pop()}.png`), `the work's og:image is ${card}`);
        expect(await isPng(a, card), `${card} is not a PNG`);
        expect(await meta(a, 'meta[name="twitter:card"]') === 'summary_large_image', 'the work has no large twitter card');
        await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
        const menu = () => a.locator('.lf-proj-actions').getByRole('button', { name: 'Share' }).click();
        await menu();
        const clicked = a.waitForRequest((r) => r.url().endsWith('/api/events') && r.postData()?.includes('"share_clicked"'), { timeout: 8000 });
        const pop = a.getByRole('dialog', { name: 'Share this work' });
        const download = await pop.getByRole('link', { name: /Download share card/ }).getAttribute('href');
        expect(download === card.replace(origin, ''), `the card download is ${download}`);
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

      // 폰 너비: 옆으로 넘치지 않고 두 버튼이 보이고 누르기 쉽다 (44px 이상)
      const phone = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); const m = ready(await phone.newPage());
      await m.goto(`${base}/for-creators`);
      expect(await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'the creators page scrolls sideways on a phone');
      for (const name of ['Become a Founding Creator', 'Create your showcase']) {
        const box = await m.getByRole('link', { name }).first().boundingBox();
        expect(box && box.height >= 44, `the "${name}" button is ${box?.height}px tall on a phone`);
      }
      await shot(m, 'phone');
      await phone.close();

      // 로그인한 사람도 /에서 Explore로
      await p.goto(`${base}/`);
      await p.waitForURL(/\/explore/, { timeout: 8000 });
    } finally { await ctx.close(); }
  },
};
