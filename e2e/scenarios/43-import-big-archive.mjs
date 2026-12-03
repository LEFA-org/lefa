// 큰 인스타 압축(같은 태그를 단 게시물이 길게 이어진 경우): 자동으로 묶어도 한 묶음이 프로젝트 한도(사진 100장)를 넘지 않아서
// 검토에서 막히지 않고, 초안이 만들어진다 — 실제로 겪은 "Fix … first"에서 멈추는 일의 재발 방지
import { createRequire } from 'node:module';
import { writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const { strToU8, zipSync } = createRequire(new URL('../../apps/api/package.json', import.meta.url))('fflate');
const jpg = (n) => readFileSync(fileURLToPath(new URL(`../../apps/worker/seed/photos/0${n}.jpg`, import.meta.url)));
const POSTS = 30, PHOTOS = 6;

function archive() {
  const files = {}; const posts = [];
  for (let i = 0; i < POSTS; i++) {
    const media = [];
    for (let k = 0; k < PHOTOS; k++) {
      const uri = `media/posts/p${i}_${k}.jpg`;
      files[`ig/${uri}`] = Buffer.concat([jpg((i + k) % 3 + 1), Buffer.from([i, k])]); // 사진마다 내용이 달라야 같은 사진으로 보지 않는다
      media.push({ uri });
    }
    posts.push({ title: `Veloster build part ${i} #velosterbuild #velostern`, creation_timestamp: Math.floor(Date.UTC(2022, 0, 1 + i * 20) / 1000), media });
  }
  const zip = zipSync({
    ...files,
    'ig/your_instagram_activity/media/posts_1.json': strToU8(JSON.stringify(posts)),
    'ig/personal_information/personal_information/personal_information.json': strToU8(JSON.stringify({ profile_user: [{ string_map_data: { Username: { value: 'e2ebigarchive' } } }] })),
  });
  const path = join(tmpdir(), `lefa-e2e-big-${Date.now()}.zip`); writeFileSync(path, zip); return path;
}

export default {
  name: 'a long run of similar Instagram posts is grouped into projects small enough to import',
  tags: ['import'],
  async run({ p, base, expect }) {
    await p.goto(`${base}/studio/import/new/instagram`);
    await p.setInputFiles('input[type=file][accept*="zip"]', archive());
    await p.getByText(/· Uploaded$/).first().waitFor({ timeout: 30000 });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.waitForURL(/\/select$/, { timeout: 30000 });
    await p.getByRole('button', { name: 'Select all', exact: true }).click({ timeout: 60000 });
    await p.getByText(`${POSTS} posts selected`).waitFor({ timeout: 10000 });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.waitForURL(/\/organize$/, { timeout: 30000 });
    const groups = p.locator('section.lf-im-group');
    await groups.first().waitFor({ timeout: 30000 });
    // 180장을 한 묶음으로 잇지 않는다 — 여러 묶음, 어느 것도 사진 80장을 넘지 않는다
    expect(await groups.count() > 1, 'every post was chained into one group');
    for (const g of await groups.all()) {
      const m = /(\d+) photos/.exec(await g.locator('header').innerText());
      expect(m && Number(m[1]) <= 80, `a group has ${m?.[1]} photos, more than a project should get`);
    }
    await p.getByRole('button', { name: 'Review projects' }).click();
    await p.waitForURL(/\/review$/, { timeout: 30000 });
    await p.getByRole('tab').first().waitFor({ timeout: 30000 });
    await p.getByText('I own these photos').click();
    // 검토에서 "Fix … first"로 막히지 않고 만들 수 있다
    expect(await p.getByRole('button', { name: /^Create (and publish|.*drafts?)$/ }).count() === 1, 'the review is blocked (a group is too big)');
    await p.getByRole('button', { name: /^Create (and publish|.*drafts?)$/ }).click();
    await p.waitForURL(/\/complete$/, { timeout: 120000 });
  },
};
