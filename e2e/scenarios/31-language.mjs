// 화면 언어: 계정 메뉴에서 한국어 · 일본어로 바꾸면 메뉴와 화면이 그 언어로, 설정에서도 바꿀 수 있고, 로그인 전에는 브라우저 언어를 따른다
export default {
  name: 'switch the screen language from the account menu, in Settings, and follow the browser before logging in',
  tags: ['i18n', 'account'],
  async run({ p, b, base, expect }) {
    const settle = (page) => page.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 20000 });
    const pick = async (name) => {
      await p.getByRole('button', { name: /^(Account|계정|アカウント)$/ }).click();
      await Promise.all([p.waitForEvent('load'), p.getByRole('menuitemcheckbox', { name }).click()]);
      await settle(p);
    };
    await p.goto(`${base}/explore`); await settle(p);
    // 한국어
    await pick('한국어');
    expect(await p.getAttribute('html', 'lang') === 'ko', 'html lang is not ko');
    await p.getByRole('navigation', { name: '주 메뉴' }).getByRole('link', { name: '둘러보기' }).waitFor({ timeout: 5000 });
    await p.getByRole('button', { name: '계정' }).click();
    await p.getByRole('menuitem', { name: '로그아웃' }).waitFor({ timeout: 5000 });
    await p.keyboard.press('Escape');
    if (process.env.E2E_SHOTS === '1') {
      const shoot = async (path, name) => { await p.goto(base + path, { waitUntil: 'networkidle' }); await p.screenshot({ path: `.e2e-artifacts/31-${name}.png` }); };
      await shoot('/explore', 'ko-explore'); await shoot('/studio', 'ko-studio'); await shoot('/library?tab=wanted', 'ko-library');
      await p.goto(`${base}/@samples`, { waitUntil: 'networkidle' });
      await p.locator('a[href^="/projects/"]', { hasText: 'Sample Car' }).first().click(); await p.waitForURL(/\/projects\//);
      await p.goto(p.url().split('?')[0] + '?tab=parts', { waitUntil: 'networkidle' }); await p.screenshot({ path: '.e2e-artifacts/31-ko-project-parts.png', fullPage: true });
    }
    // 일본어 — 다른 화면으로 가도 그대로
    await pick('日本語');
    await p.goto(`${base}/settings/account`); await settle(p);
    expect(await p.getAttribute('html', 'lang') === 'ja', 'html lang is not ja');
    await p.getByRole('link', { name: '見つける' }).first().waitFor({ timeout: 5000 });
    if (process.env.E2E_SHOTS === '1') {
      await p.screenshot({ path: '.e2e-artifacts/31-ja-settings.png', fullPage: true });
      for (const [path, name] of [['/explore', 'ja-explore'], ['/studio/import', 'ja-import']]) { await p.goto(base + path, { waitUntil: 'networkidle' }); await p.screenshot({ path: `.e2e-artifacts/31-${name}.png` }); }
      await p.goto(`${base}/settings/account`, { waitUntil: 'networkidle' }); await settle(p);
    }
    // 설정에서 영어로
    await Promise.all([p.waitForEvent('load'), p.getByRole('radio', { name: 'English' }).click()]);
    await settle(p);
    await p.getByRole('link', { name: 'Explore' }).first().waitFor({ timeout: 5000 });
    expect(await p.getAttribute('html', 'lang') === 'en', 'html lang is not en');

    // 로그인 전: 브라우저가 일본어면 일본어, 지구 아이콘으로 바꾼다
    const guest = await b.newContext({ locale: 'ja-JP' }); const g = await guest.newPage();
    await g.goto(`${base}/explore`); await settle(g);
    await g.getByRole('link', { name: 'ログイン' }).first().waitFor({ timeout: 5000 });
    await g.getByRole('button', { name: '言語' }).click();
    await Promise.all([g.waitForEvent('load'), g.getByRole('menuitemcheckbox', { name: '한국어' }).click()]);
    await settle(g);
    await g.getByRole('link', { name: '로그인' }).first().waitFor({ timeout: 5000 });
    await guest.close();
  },
};
