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
    await post('A post that stays in Studio');
    await p.getByRole('button', { name: /^(Publish|Post)( post)?$/ }).first().click();
    await p.waitForURL(/\/studio\/posts(\?|$)/, { timeout: 15000 });
    const toast = p.locator('.ult-toast').filter({ hasText: 'Your post is published' });
    await toast.waitFor({ timeout: 8000 });
    expect(!/\/posts\/[0-9a-f-]{36}$/.test(p.url()), 'saving a post opened the post page');
    expect(!/saved=/.test(p.url()), 'the address still carries the saved notice');
    // 토스트에서 글 보기
    await toast.getByRole('button', { name: 'View post' }).click();
    await p.waitForURL(/\/posts\/[0-9a-f-]{36}/, { timeout: 8000 });
    await p.getByText('A post that stays in Studio').first().waitFor({ timeout: 8000 });
  },
};
