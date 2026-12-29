import { createWork, editorTab, publishProject, openPublishCheck, backToEditor, replacePublished } from '../lib.mjs';
// 08-07 · 공개된 작품에 사진을 더하면 "Changes not published yet" → 방문자에게는 안 보임 → Publish changes로 공개
import { fileURLToPath } from 'node:url';
const photo = (n) => fileURLToPath(new URL(`../../apps/worker/seed/photos/0${n}.jpg`, import.meta.url));
export default {
  name: 'photos added to a published project wait until the owner publishes the changes',
  tags: ['studio', 'publish'],
  async run({ p, base, expect, artifacts }) {
    // 새 작품은 사진·3D 탭에 내린다 (Studio IA v2) — 사진도 거기서 올린다
    await createWork(p, { base, title: 'E2E Later Photos' });
    await p.setInputFiles('input[type=file][accept^="image/jpeg"][multiple]', photo(1));
    await p.locator('.lf-sc__row[data-cover]').waitFor({ state: 'attached', timeout: 10000 }); // 사진·3D 탭의 표지 줄 (어느 탭에 있든)
    await publishProject(p);
    await p.getByText('Published', { exact: true }).first().waitFor({ timeout: 5000 });
    const off = process.env.E2E_CREATOR_SPACE === '0';
    expect(!(await p.getByRole('region', { name: 'Unpublished changes' }).count()), 'a fresh publish has nothing waiting');
    if (!off) { // 작업실: 밀린 것은 게시 확인 화면이 보여 준다
      const work = await openPublishCheck(p);
      await p.getByRole('heading', { name: 'What changed: 0' }).waitFor();
      expect(await p.getByRole('button', { name: 'Replace with the changes' }).isDisabled(), 'a fresh publish can be replaced');
      await backToEditor(p, work);
    }

    // 공개된 뒤에 사진을 더한다 (사진·3D 탭)
    await editorTab(p, 'Showcase');
    await p.setInputFiles('input[type=file][accept^="image/jpeg"][multiple]', photo(2));
    if (off) {
      const banner = p.getByRole('region', { name: 'Unpublished changes' });
      await banner.waitFor({ timeout: 10000 });
      await banner.getByText('+1 photo').waitFor();
    } else {
      await p.locator('.lf-sc__row[data-new]').waitFor({ state: 'attached', timeout: 10000 });
      const work = await openPublishCheck(p);
      await p.getByRole('heading', { name: 'What changed: 1' }).waitFor();
      await p.getByText('1 added, 0 removed').waitFor();
      await backToEditor(p, work);
      await editorTab(p, 'Showcase');
    }
    if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/16-unpublished.png`, fullPage: true });
    const src = await p.locator('.lf-sc__row[data-new] .lf-sc__thumb img').getAttribute('src');
    expect((await fetch(new URL(src, base))).status === 404, 'visitors can open the unpublished photo');

    await replacePublished(p);
    expect((await fetch(new URL(src, base))).status === 200, 'the published photo is still private');
  },
};
