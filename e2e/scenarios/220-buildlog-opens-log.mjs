// 제작 기록(progress 글)을 누르면 3D 댓글 화면이 아니라 글 화면이 열린다: 사진 없이 3D 모델만 붙은 제작 기록도 마찬가지 ·
// 작품 개요의 제작 기록 줄 단추는 "Read post"(3D comments 아님) · 제작 기록 탭의 글 링크도 글 화면 · "See 3D comments"를 누를 때만 3D 화면(?mode=3d).
// 공식 샘플 작품(3D 모델 있음)에 사진 없는 제작 기록을 하나 달고 끝나면 지운다
import { execFileSync } from 'node:child_process';

export default {
  name: 'Build Log: opening a build log entry shows the post, not the 3D comments; 3D comments open only from their own button',
  tags: ['3d', 'posts'],
  async run({ b, base, expect, ready }) {
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const row = sqlRun(`select p.id || '|' || p.current_revision_id || '|' || p.owner_id from projects p where p.title = 'Gingerbread House' and p.current_revision_id is not null limit 1`);
    expect(!!row, 'the sample work with a 3D model is missing (seed without LITOR_PACK_BIN?)');
    const [work, rev, owner] = row.split('|');
    const body = `E2E build log without photos ${Date.now().toString(36)}`;
    const postId = sqlRun(`insert into posts (author_id, project_id, revision_id, kind, body, visibility) values ('${owner}', '${work}', '${rev}', 'progress', '${body}', 'public') returning id`).split('\n')[0];
    const c = await b.newContext({ viewport: { width: 1280, height: 900 } });
    try {
      const p = ready(await c.newPage());
      const isPostPage = async () => {
        await p.waitForURL((u) => u.pathname === `/posts/${postId}`, { timeout: 15000 });
        const mode = new URL(p.url()).searchParams.get('mode');
        expect(mode === null, `the build log opened with ?mode=${mode}`);
        await p.getByRole('region', { name: 'Comments on this post' }).waitFor({ timeout: 15000 });
        expect(await p.locator('.lf-stage__meta').count() === 0, 'the 3D viewer showed on the build log post');
        await p.getByRole('link', { name: 'Open the 3D model' }).waitFor({ timeout: 5000 }); // 3D는 글 안의 단추로
        expect(await p.getByText(body).first().isVisible(), 'the post text is not shown');
      };

      // 제작 기록 탭: 글 제목을 누르면 글 화면
      await p.goto(`${base}/projects/${work}?tab=log`, { waitUntil: 'networkidle' });
      const card = p.locator('article.lf-proj-tlcard', { hasText: body });
      await card.waitFor({ timeout: 15000 });
      await card.getByRole('link', { name: body }).click();
      await isPostPage();

      // 개요: 제작 기록 줄 — 단추는 "Read post"이고 3D 댓글 링크가 없다
      await p.goto(`${base}/projects/${work}`, { waitUntil: 'networkidle' });
      const logRow = p.locator('article.lf-proj-logrow', { hasText: body });
      await logRow.waitFor({ timeout: 15000 });
      expect(await logRow.getByRole('link', { name: 'See 3D comments' }).count() === 0, 'the overview row still offers “See 3D comments” as its action');
      const href = await logRow.getByRole('link', { name: /^Read post/ }).getAttribute('href');
      expect(href === `/posts/${postId}`, `“Read post” goes to ${href}`);
      await logRow.getByRole('link', { name: /^Read post/ }).click();
      await isPostPage();

      // 3D 댓글은 3D 댓글 단추에서만
      await p.goto(`${base}/projects/${work}?tab=log`, { waitUntil: 'networkidle' });
      await card.waitFor({ timeout: 15000 });
      await card.getByRole('link', { name: /^See 3D comments/ }).click();
      await p.waitForURL((u) => u.pathname === `/posts/${postId}` && u.searchParams.get('mode') === '3d', { timeout: 15000 });
      await p.waitForSelector('.lf-stage__meta', { timeout: 30000 });

      // 주소로 바로(알림 · 공유 링크) 3D 화면에 들어와 뒤로 가면 글이 열린다 — 사진이 없는 글도 탐색으로 가지 않는다
      const direct = ready(await c.newPage());
      await direct.goto(`${base}/posts/${postId}?mode=3d`, { waitUntil: 'networkidle' });
      await direct.waitForSelector('.lf-stage__meta', { timeout: 30000 });
      await direct.getByRole('link', { name: 'Back to post' }).or(direct.getByRole('button', { name: 'Back to post' })).first().click();
      await direct.waitForURL((u) => u.pathname === `/posts/${postId}` && !u.searchParams.has('mode'), { timeout: 15000 });
    } finally {
      await c.close();
      sqlRun(`delete from posts where id = '${postId}'`);
    }
  },
};
