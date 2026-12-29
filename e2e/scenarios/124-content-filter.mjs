// 부적절한 말 검사 (서버): 나쁜 댓글 · 글 · 닉네임은 친절한 문장으로 거절되고 아무것도 저장되지 않으며, 멀쩡한 글은 저장된다
// 심한 낱말을 파일에 적지 않으려고 조각으로 나눠 쓴다 (목록에 있는 가벼운 욕설)
const BAD = ['sh', 'it'].join('');
const SORRY = 'Please don’t use inappropriate words here.';
import { openAuthor } from '../lib.mjs';
export default {
  name: 'inappropriate words are refused on comments, posts and the display name, and clean text saves',
  tags: ['content-filter', 'social', 'studio'],
  async run({ p, base, expect }) {
    // 1) 댓글
    await p.goto(`${base}/explore`, { waitUntil: 'networkidle' });
    await p.locator('article.lf-post').first().locator('.lf-post__body').click();
    await p.waitForURL(/\/posts\//);
    const bad = `This is ${BAD}`; const clean = 'Thanks for sharing this, lovely colours';
    await p.fill('textarea[aria-label="Add a comment"]', bad);
    await p.getByRole('button', { name: /^Post( comment)?$/ }).first().click();
    await p.locator('.ult-toast').filter({ hasText: SORRY }).waitFor({ timeout: 8000 });
    expect(await p.getByText(bad).count() === 1, 'the refused comment text should stay only in the box');
    await p.reload({ waitUntil: 'networkidle' });
    expect(await p.getByText(bad).count() === 0, 'a comment with an inappropriate word was saved');
    await p.fill('textarea[aria-label="Add a comment"]', clean);
    await p.getByRole('button', { name: /^Post( comment)?$/ }).first().click();
    await p.locator('.lf-comment:visible, button.lf-tcard', { hasText: clean }).first().waitFor({ timeout: 8000 });

    // 2) 글
    await p.goto(`${base}/studio/posts/new`, { waitUntil: 'networkidle' });
    await p.locator('textarea[name=body]').fill(`Today the build is ${BAD}`);
    await p.getByRole('button', { name: /^(Publish|Post)( post)?$/ }).first().click();
    await p.getByRole('alert').filter({ hasText: SORRY }).first().waitFor({ timeout: 8000 });
    expect(/\/studio\/posts\/new/.test(p.url()), 'the editor should stay open after a refused post');
    await p.goto(`${base}/studio/posts`, { waitUntil: 'networkidle' });
    expect(await p.getByText(BAD).count() === 0, 'a post with an inappropriate word was saved');
    await p.goto(`${base}/studio/posts/new`, { waitUntil: 'networkidle' });
    await p.locator('textarea[name=body]').fill('Today the build is going really well');
    await p.getByRole('button', { name: /^(Publish|Post)( post)?$/ }).first().click();
    await p.waitForURL(/\/studio\/posts(\?|$)/, { timeout: 15000 });
    await p.locator('.ult-toast').filter({ hasText: 'Post published' }).waitFor({ timeout: 8000 });

    // 3) 닉네임 (Studio › Portfolio). 작품이 있는 계정은 이름을 Portfolio에서 고친다
    await p.goto(`${base}/studio/portfolio`, { waitUntil: 'networkidle' });
    await openAuthor(p);
    const name = p.getByLabel(/^Name\b/);
    const original = await name.inputValue();
    await name.fill(`Mr ${BAD}`);
    await p.getByRole('button', { name: 'Save changes' }).click();
    await p.getByRole('alert').filter({ hasText: SORRY }).first().waitFor({ timeout: 8000 });
    await p.goto(`${base}/studio/portfolio`, { waitUntil: 'networkidle' });
    await openAuthor(p);
    expect(await p.getByLabel(/^Name\b/).inputValue() === original, 'the display name changed even though it was refused');
    await p.getByLabel(/^Name\b/).fill('Mia Brickwell');
    await p.getByRole('button', { name: 'Save changes' }).click();
    await p.getByText('Portfolio saved').waitFor({ timeout: 8000 });
    // 다른 시나리오가 이름을 기대할 수 있으니 원래대로 (알림 글이 저장 줄의 버튼을 가리고 있으니 사라진 뒤에)
    for (const toast of await p.locator('.ult-toast').all()) await toast.getByRole('button').first().click().catch(() => undefined);
    await p.locator('.ult-toast').first().waitFor({ state: 'detached', timeout: 10000 }).catch(() => undefined);
    await p.getByLabel(/^Name\b/).fill(original);
    await p.getByRole('button', { name: 'Save changes' }).click();
    await p.locator('.ult-toast').filter({ hasText: 'Portfolio saved' }).last().waitFor({ timeout: 8000 });
  },
};
