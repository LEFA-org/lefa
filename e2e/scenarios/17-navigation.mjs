// 01-06 · 메뉴마다: 링크가 열리고(4xx · 5xx 아님) 그 화면에서 그 메뉴가 현재로 표시된다. 휴대폰: Profile 탭 · 내 프로필 ⋯ 메뉴로 계정 화면에 간다
export default {
  name: 'every menu link opens and marks itself current',
  tags: ['nav'],
  async run({ p, base, expect }) {
    const open = async (path) => {
      const r = await p.goto(`${base}${path}`, { waitUntil: 'networkidle' });
      expect(r && r.status() < 400, `${path} answered ${r?.status()}`);
    };
    const current = async (nav, path) => (await p.locator(`${nav} [aria-current="page"]`).allInnerTexts()).map((t) => t.trim()).join(' | ') || `nothing current on ${path}`;

    // 사이트 머리 · 아이콘
    for (const [path, label] of [['/explore', 'Explore'], ['/tools', 'Tools'], ['/tools/media', 'Tools'], ['/creators', 'Creators']]) {
      await open(path);
      expect(await current('nav[aria-label="Main"]', path) === label, `${path}: ${await current('nav[aria-label="Main"]', path)}`);
    }
    for (const [path, label] of [['/library', 'Library'], ['/notifications', 'Notifications']]) {
      await open(path);
      expect(await p.locator(`.lf-header [aria-current="page"][aria-label^="${label}"]`).count() === 1, `${path} does not mark ${label}`);
    }
    // Studio 옆 메뉴
    for (const [path, label] of [['/studio', 'Dashboard'], ['/studio/projects', 'Works'], ['/studio/projects/new', 'Works'], ['/studio/media', 'Media'], ['/studio/media/new', 'Media'], ['/studio/posts', 'Posts'], ['/studio/feedback', 'Feedback'], ['/studio/stats', 'Analytics']]) {
      await open(path);
      const on = await current('nav', path);
      expect(on.startsWith(label), `${path}: ${on}`);
    }
    // 설정
    for (const [section, label] of [['profile', 'Profile'], ['account', 'Account & privacy'], ['notifications', 'Notifications'], ['blocked', 'Blocked & reports'], ['connections', 'Connections']]) {
      await open(`/settings/${section}`);
      expect(await current('.lf-setnav', section) === label, `/settings/${section}: ${await current('.lf-setnav', section)}`);
    }
    // 메뉴 없이 링크로 가는 화면
    for (const path of ['/settings', '/orders', '/search', '/parts', '/about', '/help', '/terms', '/privacy']) await open(path);

    // 휴대폰: 내 프로필에서 Profile 탭이 현재, ⋯ 메뉴로 계정 화면에
    const size = p.viewportSize();
    await p.setViewportSize({ width: 390, height: 844 });
    try {
      await open('/explore');
      const profile = p.locator('.lf-tabbar a', { hasText: 'Profile' });
      await profile.click();
      await p.waitForURL(/\/@/);
      const on = await p.locator('.lf-tabbar a[aria-current="page"]', { hasText: 'Profile' }).waitFor({ timeout: 5000 }).then(() => true, () => false);
      expect(on, `the Profile tab is not current on my profile (${p.url()})`);
      await p.getByRole('button', { name: 'More' }).click();
      for (const item of ['Studio', 'Orders', 'Settings', 'Log out']) await p.getByRole('menuitem', { name: item }).waitFor({ timeout: 3000 });
      await p.getByRole('menuitem', { name: 'Orders' }).click();
      await p.waitForURL(/\/orders$/);
    } finally {
      if (size) await p.setViewportSize(size);
    }
  },
};
