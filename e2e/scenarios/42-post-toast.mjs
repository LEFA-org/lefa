// 글을 쓰고 나면 그 글 화면으로 가지 않고 게시물 목록에 남아 토스트로 알린다 (초안 · 게시 · 고침)
export default {
  name: 'saving a post shows a toast and stays in Studio instead of opening the post',
  tags: ['studio'],
  async run({ p, base, expect }) {
    const post = async (text, visibility) => {
      await p.goto(`${base}/studio/posts/new`, { waitUntil: 'networkidle' });
      await p.locator('textarea[name=body]').fill(text);
      if (visibility) await p.getByRole('button', { name: visibility }).click().catch(() => {});
    };
    // 목록을 먼저 열어 둔다 (예전 목록이 남아 있어도 새 글이 보여야 한다)
    await p.goto(`${base}/studio/posts`, { waitUntil: 'networkidle' });
    await post('A post that stays in Studio');
    const t0 = Date.now();
    await p.getByRole('button', { name: /^(Publish|Post)( post)?$/ }).first().click();
    await p.waitForURL(/\/studio\/posts(\?|$)/, { timeout: 15000 });
    const toast = p.locator('.ult-toast').filter({ hasText: 'Your post is published' });
    await toast.waitFor({ timeout: 8000 });
    console.log(`  publish → toast: ${Date.now() - t0} ms`);
    expect(!/\/posts\/[0-9a-f-]{36}$/.test(p.url()), 'saving a post opened the post page');
    // 방금 쓴 글이 목록에 바로 있어야 한다 (못 찾으면 안 된다)
    const t1 = Date.now();
    await p.getByText('A post that stays in Studio').first().waitFor({ timeout: 8000 }).catch(() => {});
    console.log(`  new post visible in the list after: ${Date.now() - t1} ms`);
    expect(await p.getByText('A post that stays in Studio').count() >= 1, 'the post that was just published is not in the Posts list');
    expect(!/saved=/.test(p.url()), 'the address still carries the saved notice');
    // 토스트에서 글 보기
    await toast.getByRole('button', { name: 'View post' }).click();
    await p.waitForURL(/\/posts\/[0-9a-f-]{36}/, { timeout: 8000 });
    await p.getByText('A post that stays in Studio').first().waitFor({ timeout: 8000 });
  },
};
