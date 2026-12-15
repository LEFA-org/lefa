import { createWork, editorTab, publishProject } from '../lib.mjs';
// 08-07 · 공개된 작품에 사진을 더하면 "Changes not published yet" → 방문자에게는 안 보임 → Publish changes로 공개
import { fileURLToPath } from 'node:url';
const photo = (n) => fileURLToPath(new URL(`../../apps/worker/seed/photos/0${n}.jpg`, import.meta.url));
export default {
  name: 'photos added to a published project wait for Publish changes',
  tags: ['studio', 'publish'],
  async run({ p, base, expect, artifacts }) {
    // 새 작품은 사진·3D 탭에 내린다 (Studio IA v2) — 사진도 거기서 올린다
    await createWork(p, { base, title: 'E2E Later Photos' });
    await p.setInputFiles('input[type=file][accept^="image/jpeg"][multiple]', photo(1));
    await p.locator('.lf-sc__row[data-cover]').waitFor({ state: 'attached', timeout: 10000 }); // 사진·3D 탭의 표지 줄 (어느 탭에 있든)
    await publishProject(p);
    await p.getByText('Published', { exact: true }).first().waitFor({ timeout: 5000 });
    expect(!(await p.getByRole('region', { name: 'Unpublished changes' }).count()), 'a fresh publish has nothing waiting');

    // 공개된 뒤에 사진을 더한다 (사진·3D 탭)
    await editorTab(p, 'Showcase');
    await p.setInputFiles('input[type=file][accept^="image/jpeg"][multiple]', photo(2));
    const banner = p.getByRole('region', { name: 'Unpublished changes' });
    await banner.waitFor({ timeout: 10000 });
    await banner.getByText('+1 photo').waitFor();
    if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/16-unpublished.png`, fullPage: true });
    const src = await p.locator('.lf-sc__row[data-new] .lf-sc__thumb img').getAttribute('src');
    expect((await fetch(new URL(src, base))).status === 404, 'visitors can open the unpublished photo');

    await banner.getByRole('button', { name: 'Publish changes' }).click();
    await banner.waitFor({ state: 'detached', timeout: 10000 });
    expect((await fetch(new URL(src, base))).status === 200, 'the published photo is still private');
  },
};
