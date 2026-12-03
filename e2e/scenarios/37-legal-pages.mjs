// 법적 안내 초안 (13-05 · 14-01 · 14-04): 개인정보 · 약관 · 저작권 페이지가 열리고, 정한 것과 정하지 않은 것을 나누어 말하고, 푸터에서 갈 수 있고, 폰 너비에서 옆으로 넘치지 않는다
export default {
  name: 'privacy, terms and copyright pages open, say what is still undecided, and fit a phone',
  tags: ['legal'],
  async run({ p, base, expect }) {
    await p.goto(`${base}/explore`);
    const foot = p.locator('p.lf-caption').filter({ has: p.getByRole('link', { name: 'Privacy', exact: true }) });
    expect(await foot.getByRole('link', { name: 'Copyright', exact: true }).count() === 1, 'the footer has no Copyright link');
    const pages = [
      ['/privacy', 'Privacy', ['What we don’t keep', 'Counting visits, sign-ups and shares', 'Cookies', 'Importing from other places', 'Who else handles your data', 'Moving data to another country', 'How long we keep things', 'Your rights', 'Still to decide']],
      ['/terms', 'Terms', ['Your account', 'Reports and removal', 'Prices and stock', 'LEGO and other trademarks', 'What we promise, and don’t', 'Changes to these terms', 'Still to decide']],
      ['/copyright', 'Copyright', ['Report a copyright problem', 'What happens next', 'If your own work is reported', 'Still to decide']],
    ];
    for (const [path, h1, h2s] of pages) {
      await p.goto(`${base}${path}`);
      expect(await p.getByRole('heading', { level: 1, name: h1 }).count() === 1, `${path} has no "${h1}" heading`);
      for (const h of h2s) expect(await p.getByRole('heading', { level: 2, name: h }).count() === 1, `${path} has no "${h}" section`);
      expect(/Draft/.test(await p.locator('.lf-doc__note').innerText()), `${path} doesn't say it is a draft`);
    }
    // 약관에서 저작권 안내로 가는 링크
    await p.goto(`${base}/terms`);
    await p.getByRole('link', { name: 'how to report a copyright problem' }).click();
    await p.waitForURL(/\/copyright$/, { timeout: 8000 });
    // 폰 너비: 옆으로 넘치지 않는다
    await p.setViewportSize({ width: 390, height: 844 });
    for (const [path] of pages) {
      await p.goto(`${base}${path}`);
      expect(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${path} scrolls sideways on a phone`);
    }
    await p.setViewportSize({ width: 1280, height: 800 });
  },
};
