// 03-03 · 13-02 · 02-06: 오타로 찾아도 가장 비슷한 낱말의 결과 → 프로젝트 신고 → 주인을 신고하며 차단하면 프로필은 머리만,
// 그 사람의 프로젝트는 열리지 않는다 → 프로필에서 바로 차단을 풀면 다시 보인다
export default {
  name: 'a typo still finds the project, a project can be reported, and blocking its owner hides their work until unblocked',
  tags: ['community', 'search', 'block'],
  async run({ p, b, base, artifacts, expect }) {
    // 화면 확인: 데스크톱 · 휴대폰 × 라이트 · 다크, 페이지 오류 0 (E2E_SHOTS=1일 때)
    const shots = async (path, name) => {
      if (process.env.E2E_SHOTS !== '1') return;
      const storageState = await p.context().storageState();
      for (const mobile of [false, true]) for (const theme of ['light', 'dark']) {
        const ctx = await b.newContext({ storageState, ...(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } }) });
        await ctx.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
        const q = await ctx.newPage(); const errors = [];
        q.on('pageerror', (e) => errors.push(e.message));
        await q.goto(base + path, { waitUntil: 'networkidle' });
        await q.screenshot({ path: `${artifacts}/27-${name}-${mobile ? 'mobile' : 'desktop'}-${theme}.png`, fullPage: true });
        expect(!errors.length, `page errors on ${path}: ${errors.join('; ')}`);
        await ctx.close();
      }
    };

    // 오타: 결과가 없으면 비슷한 낱말로 고쳐 찾고, 원래 낱말로 다시 찾을 수도 있다
    await p.goto(`${base}/search?q=Himaji`, { waitUntil: 'networkidle' });
    await p.getByText('Nothing matched “Himaji”', { exact: false }).waitFor({ timeout: 5000 });
    await p.locator('a[href^="/projects/"]', { hasText: 'Himeji Castle' }).first().waitFor({ timeout: 5000 });
    await shots('/search?q=Himaji', 'typo');
    await p.getByRole('link', { name: 'Search for “Himaji” instead' }).click();
    await p.getByText('No results for “Himaji”').waitFor({ timeout: 5000 });

    // 프로젝트 신고
    await p.goto(`${base}/search?q=Himeji`, { waitUntil: 'networkidle' });
    await p.locator('a[href^="/projects/"]', { hasText: 'Himeji Castle' }).first().click(); await p.waitForURL(/\/projects\//);
    const project = p.url().split('?')[0];
    await p.getByRole('button', { name: 'More' }).first().click();
    await p.getByRole('menuitem', { name: 'Report project' }).click();
    await p.getByRole('dialog').getByText('Spam or advertising').click();
    await p.getByRole('dialog').getByRole('button', { name: 'Report' }).click();
    await p.getByText('Thanks — we’ll review it.').waitFor({ timeout: 5000 });

    // 주인을 신고하며 차단 → 프로필은 머리만, 프로젝트는 열리지 않는다
    await p.goto(`${base}/@sana`, { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'More' }).first().click();
    await p.getByRole('menuitem', { name: 'Report profile' }).click();
    await p.getByRole('dialog').getByText('Spam or advertising').click();
    await p.getByRole('dialog').getByText('Also block Sana Ito').click();
    await p.getByRole('dialog').getByRole('button', { name: 'Report' }).click();
    await p.getByText('Reported and blocked Sana Ito').waitFor({ timeout: 5000 });
    await p.reload({ waitUntil: 'networkidle' });
    await p.getByText('You blocked Sana Ito').waitFor({ timeout: 5000 });
    expect(!(await p.getByText('Himeji Castle').count()), 'a blocked person’s projects still show on their profile');
    await shots('/@sana', 'blocked');
    const res = await p.goto(project, { waitUntil: 'networkidle' });
    expect(res?.status() === 404, `a blocked person’s project still opened (${res?.status()})`);

    // 프로필에서 바로 풀기
    await p.goto(`${base}/@sana`, { waitUntil: 'networkidle' });
    await p.getByRole('button', { name: 'Unblock' }).click();
    await p.getByText('Unblocked Sana Ito').waitFor({ timeout: 5000 });
    await p.locator('a[href^="/projects/"]', { hasText: 'Himeji Castle' }).first().waitFor({ timeout: 8000 });
    expect((await p.goto(project, { waitUntil: 'networkidle' }))?.status() === 200, 'the project did not open again after unblocking');
  },
};
