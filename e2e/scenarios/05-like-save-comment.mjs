// E2E-01 · like, save and comment on a post
export default {
  name: 'like, save and comment on a post',
  tags: ['social'],
  async run({ p, base, expect }) {
    await p.goto(`${base}/explore`, { waitUntil: 'networkidle' });
    const post = p.locator('article.lf-post').first();
    await post.getByRole('button', { name: 'Like' }).click();
    await post.getByRole('button', { name: 'Unlike' }).waitFor();
    await post.getByRole('button', { name: /^Save$/ }).click();
    await post.getByRole('button', { name: 'Saved' }).waitFor();
    await post.locator('.lf-post__body').click();
    await p.waitForURL(/\/posts\//);
    await p.fill('textarea[aria-label="Add a comment"]', 'Great build — how long did it take?');
    await p.getByRole('button', { name: /^Post( comment)?$/ }).first().click();
    // 3D 게시물은 토론 패널이라 접힌 카드로 보인다 — 열어서 좋아요를 누른다
    await p.locator('.lf-comment:visible, button.lf-tcard', { hasText: 'Great build — how long did it take?' }).first().waitFor({ timeout: 5000 });
    const card = p.locator('button.lf-tcard', { hasText: 'Great build — how long did it take?' });
    if (await card.count()) await card.first().click();
    const mine = p.locator('.lf-comment:visible', { hasText: 'Great build — how long did it take?' }).first();
    await mine.getByRole('button', { name: /^Like comment/ }).click();
    await mine.getByRole('button', { name: 'Unlike comment, 1 like' }).waitFor({ timeout: 5000 });
    await p.goto(`${base}/library?tab=posts`, { waitUntil: 'networkidle' }); expect(await p.locator('article.lf-post').count() === 1, 'saved post not in library');
  },
};
