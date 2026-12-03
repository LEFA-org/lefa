// 가져오기: 묶지 않은 게시물도 각각 프로젝트 초안이 되고, 게시물마다 프로젝트의 게시물(초안)이 생기고, 초안 만들기를 누르면 오른쪽 아래 토스트가 뜬다
import { createRequire } from 'node:module';
import { writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const { strToU8, zipSync } = createRequire(new URL('../../apps/api/package.json', import.meta.url))('fflate');
const jpg = (n) => fileURLToPath(new URL(`../../apps/worker/seed/photos/0${n}.jpg`, import.meta.url));
const at = (iso) => Math.floor(new Date(iso).getTime() / 1000);

function archive() {
  const posts = [
    { title: 'Alpha castle #alphacastle', creation_timestamp: at('2023-01-05T10:00:00Z'), media: [{ uri: 'media/posts/a.jpg' }] },
    { title: 'Beta tower #betatower', creation_timestamp: at('2023-03-12T10:00:00Z'), media: [{ uri: 'media/posts/b.jpg' }] },
    { title: 'Gamma ship #gammaship', creation_timestamp: at('2023-06-20T10:00:00Z'), media: [{ uri: 'media/posts/c.jpg' }] },
  ];
  const zip = zipSync({
    'ig/your_instagram_activity/media/posts_1.json': strToU8(JSON.stringify(posts)),
    'ig/personal_information/personal_information/personal_information.json': strToU8(JSON.stringify({ profile_user: [{ string_map_data: { Username: { value: 'e2eungrouped' } } }] })),
    'ig/media/posts/a.jpg': readFileSync(jpg(1)), 'ig/media/posts/b.jpg': readFileSync(jpg(2)), 'ig/media/posts/c.jpg': readFileSync(jpg(3)),
  });
  const path = join(tmpdir(), `lefa-e2e-ung-${Date.now()}.zip`); writeFileSync(path, zip); return path;
}

export default {
  name: 'ungrouped posts become project drafts too, each post is a draft post on its project, and creating drafts shows a toast',
  tags: ['import', 'studio'],
  async run({ p, base, expect, artifacts }) {
    const shot = async (name) => { if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/40-${name}.png`, fullPage: true }); };
    await p.goto(`${base}/studio/import/new/instagram`);
    await p.setInputFiles('input[type=file][accept*="zip"]', archive());
    await p.getByText(/· Uploaded$/).first().waitFor({ timeout: 15000 });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.waitForURL(/\/select$/, { timeout: 30000 });
    await p.getByRole('button', { name: 'Select all', exact: true }).click();
    await p.getByText('3 posts selected').waitFor({ timeout: 5000 });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.waitForURL(/\/organize$/, { timeout: 10000 });
    await p.waitForLoadState('networkidle');
    const groups = p.locator('section.lf-im-group');
    await groups.first().waitFor({ timeout: 15000 });
    expect(await groups.count() === 3, `expected 3 groups, got ${await groups.count()}`);

    // 한 묶음을 지워 "묶지 않음"으로 — 눌러서 프로젝트로 만들지 않아도 가져오지 않는 것이 아니다
    await groups.nth(2).getByRole('button', { name: 'Group actions' }).click();
    await p.getByRole('menuitem', { name: /Remove group/ }).click();
    await p.waitForTimeout(250);
    const loose = p.getByRole('region', { name: 'Not grouped' });
    expect(/Not grouped · 1/.test(await loose.innerText()), 'the removed group\'s post is not in Not grouped');
    expect(/each become a project draft/i.test(await loose.innerText()), 'the Not grouped panel does not say what happens to them');
    expect(await p.getByText(/1 post not grouped — each becomes its own project draft/).count() === 1, 'the bottom bar does not say the ungrouped post becomes a project draft');
    // 게시물마다 프로젝트의 게시물 초안은 이제 역할 Post — 체크박스는 없다. 묶음마다 표지 테두리가 하나
    expect(await p.getByLabel('Also make each post a draft post on the project').count() === 0, 'the "also make each post a draft post" checkbox is still there');
    expect(await p.locator('.lf-im-item select[aria-label="Role"]').first().inputValue() === 'post', 'a post’s role does not start as Post');
    expect(await groups.nth(0).locator('.lf-im-item__thumb--pick[data-cover]').count() === 1, 'a group has no bordered cover');
    await shot('organize');
    await p.getByRole('button', { name: 'Review projects' }).click();
    await p.waitForURL(/\/review$/, { timeout: 15000 });

    // 검토: 세 프로젝트 초안 (묶음 둘 + 묶지 않은 하나), 게시물 줄이 보인다
    await p.getByRole('tab').first().waitFor({ timeout: 15000 });
    expect(await p.getByRole('tab').count() === 3, `the review shows ${await p.getByRole('tab').count()} projects instead of 3`);
    expect(await p.getByText(/shown in the project’s Build log tab/).count() >= 1, 'the review does not list the posts that will be created');
    expect(await p.getByText('Your posts will be public right away').count() === 1, 'the review does not warn that Instagram posts are published right away');
    await p.getByText('I own these photos').click();
    await p.getByRole('button', { name: 'Create and publish' }).click();
    // 오른쪽 아래 토스트 (화면 오른쪽 · 아래쪽에 떠 있다)
    const toast = p.locator('.ult-toast').filter({ hasText: 'Creating and publishing your posts' });
    await toast.waitFor({ timeout: 8000 });
    const box = await toast.boundingBox(); const vp = p.viewportSize();
    expect(box && box.x + box.width > vp.width * 0.6 && box.y > vp.height * 0.4, `the toast is not at the bottom right: ${JSON.stringify(box)}`);
    await shot('toast');
    await p.waitForURL(/\/complete$/, { timeout: 60000 });
    await p.getByText('Your Instagram posts are public now').waitFor({ timeout: 8000 });

    // 프로젝트 셋이 초안으로 생겼고, 각 프로젝트에 게시물 초안이 하나 이상
    await p.goto(`${base}/studio/projects`);
    await p.waitForLoadState('networkidle');
    for (const name of ['Alpha castle', 'Beta tower', 'Gamma ship']) expect(await p.getByText(name).count() >= 1, `no project draft named ${name}`);
    await p.goto(`${base}/studio/posts`);
    await p.waitForLoadState('networkidle');
    for (const body of ['Alpha castle', 'Beta tower', 'Gamma ship']) expect(await p.getByText(body).count() >= 1, `no post for ${body}`);
    // 인스타그램의 게시물은 초안이 아니라 공개로 올라간다
    await p.goto(`${base}/studio/posts?status=draft`, { waitUntil: 'networkidle' });
    expect(await p.locator('tbody tr').count() === 0, 'an Instagram post was left as a draft');
  },
};
