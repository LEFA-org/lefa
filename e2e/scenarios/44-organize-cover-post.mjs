// 가져오기 묶기: 표지는 썸네일을 눌러 테두리로 고르고(역할이 아니다), 역할은 Post · Gallery · Build log — 역할이 Post인 게시물만 프로젝트의 게시물 초안이 된다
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
    { title: 'Kraken one build #krakenship', creation_timestamp: at('2023-05-01T10:00:00Z'), media: [{ uri: 'media/posts/a.jpg' }] },
    { title: 'Kraken two build #krakenship', creation_timestamp: at('2023-05-02T10:00:00Z'), media: [{ uri: 'media/posts/b.jpg' }] },
    { title: 'Kraken three build #krakenship', creation_timestamp: at('2023-05-03T10:00:00Z'), media: [{ uri: 'media/posts/c.jpg' }] },
  ];
  const zip = zipSync({
    'ig/your_instagram_activity/media/posts_1.json': strToU8(JSON.stringify(posts)),
    'ig/personal_information/personal_information/personal_information.json': strToU8(JSON.stringify({ profile_user: [{ string_map_data: { Username: { value: 'e2ecover' } } }] })),
    'ig/media/posts/a.jpg': readFileSync(jpg(1)), 'ig/media/posts/b.jpg': readFileSync(jpg(2)), 'ig/media/posts/c.jpg': readFileSync(jpg(3)),
  });
  const path = join(tmpdir(), `lefa-e2e-cover-${Date.now()}.zip`); writeFileSync(path, zip); return path;
}

export default {
  name: 'organize cover and post role: click a photo to make it the cover, roles are Post, Gallery and Build log, and only Post items become posts of the project',
  tags: ['import', 'studio'],
  async run({ p, base, expect, artifacts }) {
    const tag = [process.env.E2E_VIEW === 'phone' ? 'phone' : '', process.env.E2E_DARK === '1' ? 'dark' : ''].filter(Boolean).join('-');
    if (process.env.E2E_VIEW === 'phone') await p.setViewportSize({ width: 390, height: 844 });
    if (process.env.E2E_DARK === '1') await p.emulateMedia({ colorScheme: 'dark' });
    const shot = async (name) => { if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/44-${name}${tag ? `-${tag}` : ''}.png`, fullPage: true }); };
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
    const group = p.locator('section.lf-im-group').first();
    await group.waitFor({ timeout: 15000 });
    expect(await p.locator('section.lf-im-group').count() === 1, `the three Kraken posts are not one group (${await p.locator('section.lf-im-group').count()} groups)`);
    await group.locator('input.lf-im-title').fill('Kraken ship');
    const items = group.locator('.lf-im-item');
    expect(await items.count() === 3, 'the group does not hold three posts');
    const covers = async () => (await items.evaluateAll((els) => els.map((e) => !!e.querySelector('.lf-im-item__thumb--pick[data-cover]'))));
    const labels = async () => (await items.evaluateAll((els) => els.map((e) => (e.querySelector('.lf-im-item__badge')?.textContent ?? ''))));
    const roles = () => items.evaluateAll((els) => els.map((e) => e.querySelector('select[aria-label="Role"]').value));

    // 처음: 모두 Post, 표지는 가장 늦은 게시물 (테두리 + Cover 이름표)
    expect((await roles()).join() === 'post,post,post', `the roles do not start as Post: ${await roles()}`);
    expect((await covers()).join() === 'false,false,true' && (await labels()).join('|') === '||Cover', `the latest post is not the bordered cover: ${await covers()} ${await labels()}`);
    expect(await group.getByLabel('Also make each post a draft post on the project').count() === 0, 'the "also make each post a draft post" checkbox is still there');
    await shot('start');

    // 다른 썸네일을 누르면 표지가 옮겨 간다 — 이전 표지는 테두리를 잃는다. 되돌리기도 된다
    await items.nth(0).locator('.lf-im-item__thumb--pick').click(); await p.waitForTimeout(200);
    expect((await covers()).join() === 'true,false,false' && (await labels()).join('|') === 'Cover||', `clicking a photo did not move the cover: ${await covers()}`);
    expect(await items.nth(0).locator('.lf-im-item__thumb--pick').getAttribute('aria-pressed') === 'true', 'the cover photo is not marked pressed');
    await shot('cover-moved');
    await p.keyboard.press('Control+z'); await p.waitForTimeout(200);
    expect((await covers()).join() === 'false,false,true', 'Ctrl+Z did not give the cover back');
    await items.nth(0).locator('.lf-im-item__thumb--pick').click(); await p.waitForTimeout(200);

    // 역할: 둘째는 Gallery, 셋째는 Build log (제작 기록은 표지가 될 수 없어 눌러도 되는 썸네일이 아니다)
    await items.nth(1).locator('select[aria-label="Role"]').selectOption('gallery'); await p.waitForTimeout(150);
    await items.nth(2).locator('select[aria-label="Role"]').selectOption('build_log'); await p.waitForTimeout(150);
    expect((await roles()).join() === 'post,gallery,build_log', `the roles did not change: ${await roles()}`);
    expect(await items.nth(2).locator('.lf-im-item__thumb--pick').count() === 0, 'a build log post can still be picked as the cover');
    expect((await covers()).join() === 'true,false,false', 'the cover changed when other roles did');
    await shot('roles');
    await p.getByRole('button', { name: 'Review projects' }).click();
    await p.waitForURL(/\/review$/, { timeout: 15000 });
    await p.getByRole('tab').first().waitFor({ timeout: 15000 });
    expect(await p.getByText(/^1 post · public right away · shown in the project’s Build log tab$/).count() === 1, 'the review does not show exactly one public post');
    await p.getByText('I own these photos').click();
    await p.getByRole('button', { name: 'Create and publish' }).click();
    await p.waitForURL(/\/complete$/, { timeout: 60000 });

    // 프로젝트의 게시물: Post 하나(첫째)와 제작 기록 글 하나(셋째) — Gallery인 둘째는 글이 없다
    await p.goto(`${base}/studio/posts`);
    await p.waitForLoadState('networkidle');
    expect(await p.getByText('Kraken one build').count() >= 1, 'the Post item did not become a post');
    expect(await p.getByText('Kraken three build').count() >= 1, 'the build log entry is missing');
    expect(await p.getByText('Kraken two build').count() === 0, 'a Gallery item became a post');
  },
};
