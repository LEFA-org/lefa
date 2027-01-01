import { AxeBuilder } from '@axe-core/playwright';

// 법적 안내 초안 (13-05 · 14-01 · 14-04): 개인정보 · 약관 · 저작권 페이지가 열리고, 정한 것과 정하지 않은 것을 나누어 말하고, 푸터에서 갈 수 있고, 폰 너비에서 옆으로 넘치지 않는다.
// 오픈소스 고지(/licenses)도 같이: 글꼴 일곱 개의 저작권 표시 · OFL 1.1 전문이 한 번 실리고, 푸터에서 가고, axe(라이트 · 다크) · 폰 390px에서 옆으로 넘치지 않는다
export default {
  name: 'privacy, terms, copyright and open-source notice pages open, say what is still undecided, fit a phone and are reachable there',
  tags: ['legal'],
  async run({ p, b, base, expect }) {
    await p.goto(`${base}/explore`);
    const foot = p.locator('p.lf-caption').filter({ has: p.getByRole('link', { name: 'Privacy', exact: true }) });
    expect(await foot.getByRole('link', { name: 'Copyright', exact: true }).count() === 1, 'the footer has no Copyright link');
    const pages = [
      ['/privacy', 'Privacy Policy', ['1. What we handle, and why', '2. What is public, and how files are kept', '5. Cookies and how to manage them', '7. Outside services and transfer abroad', '8. How long information is kept, and deletion', '10. Your rights and those of legal guardians', '11. Who is responsible, and where to write', '13. Changes to this policy']],
      ['/terms', 'Terms', ['Your account', 'Reports and removal', 'Prices and stock', 'LEGO and other trademarks', 'What we promise, and don’t', 'Changes to these terms', 'Still to decide']],
      ['/copyright', 'Copyright', ['Report a copyright problem', 'What happens next', 'If your own work is reported', 'Still to decide']],
    ];
    expect(await foot.getByRole('link', { name: 'Open-source notices', exact: true }).count() === 1, 'the footer has no Open-source notices link');
    for (const [path, h1, h2s] of pages) {
      await p.goto(`${base}${path}`);
      expect(await p.getByRole('heading', { level: 1, name: h1 }).count() === 1, `${path} has no "${h1}" heading`);
      for (const h of h2s) expect(await p.getByRole('heading', { level: 2, name: h }).count() === 1, `${path} has no "${h}" section`);
      // 개인정보 처리방침은 시행본, 약관 · 저작권은 아직 초안
      if (path === '/privacy') expect(await p.getByText('Effective 1 January 2027').count() === 1 && await p.getByRole('link', { name: 'support@lefa.pics' }).count() === 1, '/privacy has no effective date or contact');
      else expect(/Draft/.test(await p.locator('.lf-doc__note').innerText()), `${path} doesn't say it is a draft`);
    }
    // 약관에서 저작권 안내로 가는 링크
    await p.goto(`${base}/terms`);
    await p.getByRole('link', { name: 'how to report a copyright problem' }).click();
    await p.waitForURL(/\/copyright$/, { timeout: 8000 });
    // 오픈소스 고지: 푸터 링크로 열리고, 글꼴 일곱 개와 라이선스 전문이 있다 (초안 표시는 없다 — 법무 문안이 아니라 라이선스가 요구하는 표시)
    await p.goto(`${base}/explore`);
    await foot.getByRole('link', { name: 'Open-source notices', exact: true }).click();
    await p.waitForURL(/\/licenses$/, { timeout: 8000 });
    await p.getByRole('heading', { level: 1, name: 'Open-source notices' }).waitFor({ timeout: 8000 }); // 주소가 바뀐 뒤 화면이 그려지기까지
    expect(await p.getByRole('heading', { level: 1, name: 'Open-source notices' }).count() === 1, '/licenses has no "Open-source notices" heading');
    const fonts = ['Wanted Sans', 'Noto Serif KR', 'Noto Serif JP', 'Black Han Sans', 'Zen Maru Gothic', 'Jua', 'Nanum Pen Script'];
    for (const f of fonts) expect(await p.getByRole('heading', { level: 3, name: f, exact: true }).count() === 1, `/licenses has no "${f}" entry`);
    expect(await p.locator('.lf-doc__facts dt', { hasText: 'Copyright notice' }).count() === fonts.length, '/licenses: a font has no copyright notice');
    expect(await p.getByText('OFL-1.1').count() === fonts.length, '/licenses: a font has no SPDX id');
    expect(await p.getByRole('link', { name: 'https://fontsource.org/fonts/jua' }).getAttribute('href') === 'https://fontsource.org/fonts/jua', '/licenses: the Jua source link is wrong');
    const ofl = await p.locator('pre.lf-doc__license').innerText();
    expect(await p.locator('pre.lf-doc__license').count() === 1 && ofl.startsWith('SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007') && ofl.includes('PERMISSION & CONDITIONS') && ofl.trimEnd().endsWith('OTHER DEALINGS IN THE FONT SOFTWARE.'), '/licenses has no complete OFL text');
    expect(await p.getByText('Copyright 2015 The Black Han Sans Project Authors').count() === 1 && await p.getByText('Copyright 2018 The BM JUA Project Authors').count() === 1, '/licenses lost a copyright line');
    // axe: 라이트 · 다크
    const a11y = [];
    const settle = () => p.evaluate(() => Promise.all(document.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined))));
    for (const theme of ['light', 'dark']) {
      await p.context().addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
      await p.goto(`${base}/licenses`, { waitUntil: 'networkidle' });
      expect(await p.locator(`html[data-theme="${theme}"]`).count() === 1, `/licenses is not in the ${theme} theme`);
      await settle();
      const r = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${theme}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    }
    expect(a11y.length === 0, `axe on /licenses: ${a11y.join('; ')}`);
    await p.context().clearCookies({ name: 'lefa_theme' });
    // 폰 너비: 옆으로 넘치지 않는다
    pages.push(['/licenses']);
    await p.setViewportSize({ width: 390, height: 844 });
    for (const [path] of pages) {
      await p.goto(`${base}${path}`);
      expect(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${path} scrolls sideways on a phone`);
    }
    // 폰에서 가는 길: 옆 칸이 숨어도 둘러보기(피드 · 갤러리) 아래에 세 링크가 있고 44px. 로그인하지 않은 사람에게도
    const guest = await b.newContext({ viewport: { width: 390, height: 844 } });
    const g = await guest.newPage();
    const reach = async (page, path) => {
      await page.goto(`${base}${path}`);
      const legal = page.getByRole('navigation', { name: 'Legal' });
      for (const [label, to] of [['Terms', '/terms'], ['Privacy', '/privacy'], ['Copyright', '/copyright']]) {
        const a = legal.getByRole('link', { name: label, exact: true });
        expect(await a.isVisible(), `${path} on a phone has no ${label} link`);
        const box = await a.boundingBox();
        expect(box.height >= 43.5 && box.width >= 43.5, `${path}: the ${label} link is ${Math.round(box.width)}×${Math.round(box.height)}`);
        expect(await a.getAttribute('href') === to, `${path}: ${label} goes to ${await a.getAttribute('href')}`);
      }
    };
    await reach(g, '/explore');
    await reach(g, '/explore?view=gallery');
    await g.getByRole('navigation', { name: 'Legal' }).getByRole('link', { name: 'Privacy' }).click();
    await g.waitForURL(/\/privacy$/, { timeout: 8000 });
    // 로그인 화면의 Google 버튼 아래에도 가입 화면과 같은 동의 안내
    for (const path of ['/login', '/signup']) {
      await g.goto(`${base}${path}`);
      const note = g.locator('p.lf-caption', { hasText: 'By continuing with Google' });
      expect(await note.count() === 1, `${path} has no consent note under the Google button`);
      expect(await note.getByRole('link', { name: 'Terms' }).getAttribute('href') === '/terms' && await note.getByRole('link', { name: 'Privacy Policy' }).getAttribute('href') === '/privacy', `${path}: the consent note links are wrong`);
    }
    await guest.close();
    // 로그인한 사람: 설정 아래에도
    await reach(p, '/explore');
    await reach(p, '/settings/account');
    await p.setViewportSize({ width: 1280, height: 800 });
  },
};
