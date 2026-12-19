// 05-06 · 05-08 · 05-09: Studio에서 기본 시점을 정하고 · 샘플 게시물 3D에서 핀 #1 스레드에 답하며 부품에 핀을 달고("Replying to #1") ·
// 그 핀을 3D 안에서 고친다("edited"). 웹에는 포즈 편집 버튼이 없다
import { editorTab } from '../lib.mjs';
export default {
  name: 'set a default view, pin a reply to a thread in 3D and edit it there',
  tags: ['3d', 'studio'],
  async run({ p, base, model, artifacts, expect }) {
    const shot = async (name) => { if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/26-${name}.png` }); };
    // 기본 시점
    await p.goto(`${base}/studio/projects/new`);
    await p.fill('input[name=title]', 'E2E Default View');
    await p.selectOption('select[name=category]', 'Vehicles');
    await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/), p.getByRole('button', { name: 'Create work' }).click()]);
    await editorTab(p, 'Showcase');
    await p.setInputFiles('input[name=model]', model);
    await p.getByRole('button', { name: 'Upload' }).click();
    await p.getByRole('button', { name: 'Use this angle' }).waitFor({ timeout: 30000 });
    await p.locator('.lf-mp__bar').waitFor({ timeout: 30000 }); // 모델을 다 불러왔다
    await p.getByRole('button', { name: 'Use this angle' }).click();
    await p.getByText('Default view saved').waitFor({ timeout: 5000 });
    // 맞추지 못한 부품 (05-07): 새 litor-pack이면 센 그대로, 예전 것이면 "셀 수 없음" — 둘 다 임의 숫자를 만들지 않는다
    await p.locator('#se-panel-showcase').getByText(/of \d+ parts can be selected|converted before Lefa counted bricks/).first().waitFor({ timeout: 5000 });
    await p.getByTestId('dr-view').click(); // D31: 방문자용 3D 표시의 기본 시점 줄을 펼치면 되돌리기가 있다
    await p.getByRole('button', { name: 'Reset', exact: true }).waitFor({ timeout: 5000 });
    await shot('default-view');

    // 샘플 게시물의 3D
    await p.goto(`${base}/@samples?tab=posts`, { waitUntil: 'networkidle' });
    await p.locator('a[href^="/posts/"]').first().click();
    await p.waitForURL(/\/posts\//);
    await p.goto(p.url().split('?')[0] + '?mode=3d&pin=1', { waitUntil: 'networkidle' });
    await p.waitForSelector('.lf-stage__meta', { timeout: 30000 });
    expect(!(await p.getByRole('button', { name: 'Pose', exact: true }).count()), 'the web still offers pose editing');
    // 게시물의 3D 화면: 토론 패널은 그 프로젝트의 3D 댓글 (3D 댓글은 프로젝트에 모인다)
    const thread = p.getByRole('region', { name: /^3D comments on / });
    await thread.getByRole('button', { name: 'Attach to 3D' }).first().waitFor({ timeout: 10000 });
    // 스레드 #1의 답글 칸에서 Attach to 3D (맨 아래 새 댓글 칸이 아니라)
    await thread.locator('.lf-tcard[data-open]').getByRole('button', { name: 'Attach to 3D' }).click();
    const box = await p.locator('.lf-stage__canvas').boundingBox();
    let found = false;
    for (const [fx, fy] of [[0.5, 0.5], [0.45, 0.55], [0.55, 0.45], [0.5, 0.6], [0.4, 0.5]]) {
      await p.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
      if (await p.getByRole('dialog', { name: 'Attach here' }).isVisible().catch(() => false)) { found = true; break; }
    }
    expect(found, 'no part under the cursor');
    const dlg = p.getByRole('dialog', { name: 'Attach here' });
    await dlg.getByText(/Replying to #1 · /).waitFor();
    await dlg.getByRole('button', { name: 'Comment here' }).click();
    await p.fill('textarea[aria-label="Comment on this part"]', 'E2E: the second beam takes the load here.');
    await shot('reply-compose');
    await p.getByRole('dialog', { name: 'Write a 3D comment' }).getByRole('button', { name: 'Post', exact: true }).click();
    await p.getByText('Comment pinned').first().waitFor({ timeout: 5000 });

    // 새 핀을 열어 3D 안에서 고친다
    await thread.getByText('E2E: the second beam takes the load here.').waitFor({ timeout: 10000 });
    await thread.getByRole('button', { name: /^Show pin \d+ in 3D$/ }).last().click();
    const pin = p.getByRole('dialog', { name: /^Pin \d+$/ });
    await pin.getByText(/Replying to #1 · /).waitFor({ timeout: 5000 });
    await pin.getByRole('button', { name: 'Edit' }).click();
    await pin.getByLabel('Edit comment').fill('E2E: two beams inside take the load here.');
    await pin.getByRole('button', { name: 'Save' }).click();
    await pin.getByText('E2E: two beams inside take the load here.').waitFor({ timeout: 10000 });
    await pin.getByText('· edited').waitFor({ timeout: 5000 });
    await shot('reply-pin');
  },
};
