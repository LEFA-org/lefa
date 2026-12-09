// E2E-08 · pin a comment to a part in 3D
export default {
  name: 'pin a comment to a part in 3D',
  tags: ['3d'],
  async run({ p, base, expect }) {
    await p.goto(`${base}/@samples`, { waitUntil: 'networkidle' });
    await p.locator('a[href^="/projects/"]').first().click();
    await p.waitForURL(/\/projects\//);
    await p.goto(p.url().split('?')[0] + '?tab=3d', { waitUntil: 'networkidle' });
    await p.waitForSelector('.lf-stage__meta', { timeout: 30000 });
    await p.locator('.lf-stage__canvas').scrollIntoViewIfNeeded(); // 프로젝트 머리(히어로) 아래에 있다
    const box = await p.locator('.lf-stage__canvas').boundingBox();
    // 모드 전환(Rotate · Select · Comment)은 없다 — 끌면 돌고, 브릭을 누르면 정보와 "Comment here"가 뜬다
    expect(!(await p.getByRole('radiogroup', { name: 'Tool' }).count()) && !(await p.locator('.lf-stage__modes').count()), 'the viewer still shows the Rotate / Select / Comment switch');
    expect((await p.locator('.lf-stage__hint').innerText()).includes('Click a brick to see it or comment'), 'the viewer hint does not describe the click flow');
    let found = false;
    for (const [fx, fy] of [[0.5, 0.5], [0.45, 0.55], [0.55, 0.45], [0.5, 0.6]]) {
      await p.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
      if (await p.getByRole('button', { name: 'Comment here' }).isVisible().catch(() => false)) { found = true; break; }
    }
    expect(found, 'no part under the cursor');
    await p.getByRole('button', { name: 'Comment here' }).click();
    await p.fill('textarea[aria-label="Comment on this part"]', 'This piece looks loose.');
    await p.getByRole('dialog', { name: 'Part' }).getByRole('button', { name: 'Post', exact: true }).click();
    await p.getByText('Comment pinned').waitFor({ timeout: 5000 });
    await p.locator('.lf-pin').first().waitFor();
  },
};
