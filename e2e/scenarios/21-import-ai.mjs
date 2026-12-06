// 06-13 · 14 · 15: AI 제안(E2E는 가짜 provider) — 동의 창 → 레고 아닌 글은 고르기 풀림 · 확실하지 않은 글은 그대로 → AI 묶음 · 확실하지 않은 글은 묶지 않음
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const { strToU8, zipSync } = createRequire(new URL('../../apps/api/package.json', import.meta.url))('fflate');
const jpg = (n) => readFileSync(fileURLToPath(new URL(`../../apps/worker/seed/photos/0${n}.jpg`, import.meta.url)));
const at = (d) => Math.floor(new Date(`2023-09-${d}T10:00:00Z`).getTime() / 1000);

function archive() {
  const rows = [['02', 'Castle gatehouse WIP #castlemoc'], ['10', 'Castle keep is up #castlemoc'], ['18', 'Medieval Castle finished! #castlemoc'], ['20', 'Coffee with friends'], ['22', 'Sunday market haul']];
  const files = { 'ig/personal_information/personal_information/personal_information.json': strToU8(JSON.stringify({ profile_user: [{ string_map_data: { Username: { value: 'e2eai' } } }] })) };
  const posts = rows.map(([d, title], i) => { files[`ig/media/posts/202309/${i}.jpg`] = jpg(i % 4); return { title, creation_timestamp: at(d), media: [{ uri: `media/posts/202309/${i}.jpg` }] }; });
  files['ig/your_instagram_activity/media/posts_1.json'] = strToU8(JSON.stringify(posts));
  const path = join(tmpdir(), `lefa-e2e-ai-${Date.now()}.zip`); writeFileSync(path, zipSync(files)); return path;
}

export default {
  name: 'AI sorts out posts that aren’t LEGO and groups the rest, after asking',
  tags: ['import', 'ai'],
  async run({ p, base, expect, artifacts }) {
    const shot = async (name, fullPage = true) => { if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/21-${name}.png`, fullPage }); };
    await p.goto(`${base}/studio/import/new/instagram`);
    await p.setInputFiles('input[type=file][accept*="zip"]', archive());
    await p.getByText(/· Uploaded$/).first().waitFor({ timeout: 15000 });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.waitForURL(/\/select$/, { timeout: 30000 });

    // 동의 창: 무엇을 보내는지 보여 주고, 취소하면 아무 일도 없다
    await p.getByRole('button', { name: 'Find non-LEGO with AI' }).click();
    const dialog = p.getByRole('dialog');
    await dialog.getByText('Sent to Google Gemini').waitFor({ timeout: 5000 });
    expect(await dialog.getByText('Captions of the 5 posts you selected').count(), 'consent does not say what is sent');
    await p.waitForTimeout(500); // 열리는 움직임이 끝난 뒤
    await shot('consent', false); // 대화상자는 화면 크기로만 찍힌다
    await dialog.getByRole('button', { name: 'Find non-LEGO with AI' }).click();
    await p.getByText('AI marked 1 post as not LEGO and unselected it').waitFor({ timeout: 30000 });
    expect(await p.getByText('Not LEGO · 95%').count(), 'the coffee post is not marked');
    expect(await p.getByText('Unsure', { exact: true }).count(), 'the unsure post is not marked');
    await p.getByText('4 posts selected').waitFor({ timeout: 5000 }); // 확실하지 않은 글은 고른 채로
    await shot('sorted');
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.waitForURL(/\/organize$/, { timeout: 10000 });

    // 묶기: AI 묶음 — 성 세 글은 한 작품, 확실하지 않은 글은 묶지 않는다
    await p.getByRole('button', { name: 'Suggest groups with AI' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Group with AI' }).click();
    await p.getByText('AI grouped 3 posts into 1 work').waitFor({ timeout: 30000 });
    expect(await p.getByText('AI suggested', { exact: true }).count() === 1, 'expected one AI group');
    expect(await p.getByRole('region', { name: 'Not grouped' }).getByText('Sunday market haul').count(), 'the unsure post was grouped');
    await shot('grouped');
  },
};
