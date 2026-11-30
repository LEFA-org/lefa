import { publishProject } from '../lib.mjs';
// E2E-01 · 사진만 있는 작품: 만들기 → 사진 → 공개 → Overview에서 댓글
import { fileURLToPath } from 'node:url';
const photo = fileURLToPath(new URL('../../apps/worker/seed/photos/00.jpg', import.meta.url));
export default {
  name: 'a photo-only project can be published and commented on',
  tags: ['studio', 'social'],
  async run({ p, base, expect }) {
    await p.goto(`${base}/studio/projects/new`);
    await p.fill('input[name=title]', 'E2E Photos');
    await p.selectOption('select[name=category]', 'Vehicles');
    await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/), p.getByRole('button', { name: 'Create project' }).click()]);
    const id = p.url().split('?')[0].split('/').pop();
    await p.setInputFiles('input[type=file][accept^="image/jpeg"][multiple]', photo);
    await p.getByRole('button', { name: 'Set as cover' }).or(p.locator('img[alt]').first()).first().waitFor({ timeout: 10000 });
    await publishProject(p);
    await p.getByText('Published', { exact: true }).first().waitFor({ timeout: 5000 });
    await p.goto(`${base}/projects/${id}`, { waitUntil: 'networkidle' });
    expect(!(await p.getByRole('link', { name: /3D Model/ }).count()), 'photo project shows a 3D tab');
    await p.fill('textarea[aria-label="Add a comment"]', 'Lovely photos — what scale is this?');
    await p.getByRole('button', { name: 'Post comment' }).click();
    await p.locator('.lf-comment', { hasText: 'Lovely photos — what scale is this?' }).first().waitFor({ timeout: 5000 });
  },
};
