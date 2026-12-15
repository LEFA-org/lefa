import { publishProject } from '../lib.mjs';
// 06-10 · 06-17 · 06-18: Instagram 압축을 공개된 작품에 더하기 — 기간으로 고르기 → 합치기 전 요약 → 원래 날짜는 따로
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const { strToU8, zipSync } = createRequire(new URL('../../apps/api/package.json', import.meta.url))('fflate');
const photo = fileURLToPath(new URL('../../apps/worker/seed/photos/00.jpg', import.meta.url));
const jpg = (n) => fileURLToPath(new URL(`../../apps/worker/seed/photos/0${n}.jpg`, import.meta.url));
const at = (iso) => Math.floor(new Date(iso).getTime() / 1000);

function archive() {
  const { readFileSync } = createRequire(import.meta.url)('node:fs');
  const posts = [
    { title: 'Gatehouse walls #alpineline', creation_timestamp: at('2023-09-02T10:00:00Z'), media: [{ uri: 'media/posts/202309/a.jpg' }] },
    { title: 'WIP: the keep is up #alpineline', creation_timestamp: at('2023-09-18T10:00:00Z'), media: [{ uri: 'media/posts/202309/b.jpg' }] },
    { title: 'Coffee with friends', creation_timestamp: at('2024-03-22T10:00:00Z'), media: [{ uri: 'media/posts/202403/c.jpg' }] },
  ];
  const zip = zipSync({
    'ig/your_instagram_activity/media/posts_1.json': strToU8(JSON.stringify(posts)),
    'ig/personal_information/personal_information/personal_information.json': strToU8(JSON.stringify({ profile_user: [{ string_map_data: { Username: { value: 'e2efox' } } }] })),
    'ig/media/posts/202309/a.jpg': readFileSync(jpg(1)), 'ig/media/posts/202309/b.jpg': readFileSync(jpg(2)), 'ig/media/posts/202403/c.jpg': readFileSync(jpg(3)),
  });
  const path = join(tmpdir(), `lefa-e2e-ig-${Date.now()}.zip`); writeFileSync(path, zip); return path;
}

export default {
  name: 'an Instagram archive is added to a published project after a summary',
  tags: ['import', 'studio'],
  async run({ p, base, expect, artifacts }) {
    const shot = async (name) => { if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/19-${name}.png`, fullPage: true }); };
    // 공개된 작품 하나 (사진 1장)
    await p.goto(`${base}/studio/projects/new`);
    await p.fill('input[name=title]', 'E2E Alpine');
    await p.selectOption('select[name=category]', 'Vehicles');
    await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/), p.getByRole('button', { name: 'Create work' }).click()]);
    const id = p.url().split('?')[0].split('/').pop();
    await p.setInputFiles('input[type=file][accept^="image/jpeg"][multiple]', photo);
    await p.locator('.lf-sc__row[data-cover]').waitFor({ state: 'attached', timeout: 10000 }); // 사진·3D 탭의 표지 줄 (어느 탭에 있든)
    await publishProject(p);
    await p.getByText('Published', { exact: true }).first().waitFor({ timeout: 5000 });

    // 압축 올리기 → 모으기 → 고르기
    await p.goto(`${base}/studio/import/new/instagram?project=${id}`);
    await p.setInputFiles('input[type=file][accept*="zip"]', archive());
    await p.getByText(/· Uploaded$/).first().waitFor({ timeout: 15000 });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.waitForURL(/\/select$/, { timeout: 30000 });

    // 기간: 2023년만 → 2개, 2024년 글은 고르지 않는다
    await p.selectOption('select[aria-label="Dates"]', 'custom');
    await p.getByRole('group', { name: 'Date range' }).getByRole('button', { name: '2023' }).click();
    await p.getByText('2 of 3 posts in these dates').waitFor({ timeout: 5000 });
    await p.getByRole('button', { name: 'Clear', exact: true }).click();
    await p.getByRole('button', { name: 'Select all 2' }).click();
    await p.getByText('2 posts selected').waitFor({ timeout: 5000 });
    await shot('dates');
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.waitForURL(/\/organize$/, { timeout: 10000 });

    // 묶기: 작품에 더하는 묶음 하나, WIP 글은 제작 기록으로
    const role = p.locator('.lf-im-item').filter({ hasText: 'the keep is up' }).first().locator('select[aria-label="Role"]');
    await p.waitForLoadState('networkidle');
    for (let i = 0; i < 20 && (await role.inputValue()) !== 'build_log'; i++) { await role.selectOption('build_log'); await p.waitForTimeout(150); }
    expect((await role.inputValue()) === 'build_log', 'role did not change to build log');
    await p.getByRole('button', { name: 'Review works' }).click();
    await p.waitForURL(/\/review$/, { timeout: 10000 });

    // 요약: 무엇이 더해지고 무엇이 그대로인지
    const added = p.getByRole('region', { name: 'What gets added' });
    await added.waitFor({ timeout: 5000 });
    expect(await added.getByText('+2 photos · 1 → 3 of 100').count(), 'gallery change missing from the summary');
    expect(await added.getByText(/\+1 post · public right away · Sep 18, 2023/).count(), 'build log change missing from the summary');
    expect(await p.getByRole('region', { name: 'Stays as it is' }).getByText('Cover photo').count(), 'what stays is not listed');
    expect(await p.getByText(/E2E Alpine is published\. The new photos stay hidden/).count(), 'published note missing');
    await shot('summary');
    await p.getByText('I own these photos, or have permission to post them on Lefa.').click();
    await p.getByRole('button', { name: 'Create and publish' }).click();
    await p.waitForURL(/\/complete$/, { timeout: 30000 });

    // 작품: 제목은 그대로, 출처가 붙고, 제작 기록 초안은 원래 날짜를 따로 보인다
    await p.goto(`${base}/projects/${id}`, { waitUntil: 'networkidle' });
    expect(await p.getByRole('heading', { name: 'E2E Alpine' }).count(), 'project title changed');
    expect(await p.getByText('Originally shared on Instagram').count(), 'original source missing');
    await p.goto(`${base}/studio/posts`, { waitUntil: 'networkidle' });
    const href = await p.locator('a[href^="/studio/posts/"]', { hasText: 'the keep is up' }).first().getAttribute('href');
    await p.goto(`${base}/posts/${href.split('/').pop()}`, { waitUntil: 'networkidle' });
    await p.getByText('Originally posted on Instagram · Sep 18, 2023 · @e2efox').first().waitFor({ timeout: 5000 });
    await shot('post');
  },
};
