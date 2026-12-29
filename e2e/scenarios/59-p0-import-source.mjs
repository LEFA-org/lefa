// P0 (IMP-06 · SHW-10): 가져오기 검토에서 원본 출처 링크를 고친다 — Instagram은 계정 주소가 먼저 들어 있고, http · 내부 주소는 그 칸에 알리고 아무것도 만들지 않으며,
// 고친 게시물 주소가 작품 페이지의 "Original sources"에 나온다 → 편집기의 원본 내려받기 설정 아래 브라우저 3D 고지 → 공개 페이지(3D를 남도 볼 수 있을 때만) 한 줄 → axe
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AxeBuilder } from '@axe-core/playwright';
import { editorTab, expect, saveWork, publishDraft } from '../lib.mjs';
const { strToU8, zipSync } = createRequire(new URL('../../apps/api/package.json', import.meta.url))('fflate');
const jpg = (n) => fileURLToPath(new URL(`../../apps/worker/seed/photos/0${n}.jpg`, import.meta.url));
const at = (iso) => Math.floor(new Date(iso).getTime() / 1000);

const EDITOR_NOTE = 'This limits who can download the original file. A 3D model that people can view in a browser can still be copied by someone determined, so only publish what you are comfortable showing.';
const PUBLIC_NOTE = 'The 3D view is sent to your browser, so copying it can’t be fully prevented. The license still applies.';

function archive(stamp) {
  const posts = [{ title: `Source tower ${stamp} #tower`, creation_timestamp: at('2023-04-02T10:00:00Z'), media: [{ uri: 'media/posts/a.jpg' }] }];
  const zip = zipSync({
    'ig/your_instagram_activity/media/posts_1.json': strToU8(JSON.stringify(posts)),
    'ig/personal_information/personal_information/personal_information.json': strToU8(JSON.stringify({ profile_user: [{ string_map_data: { Username: { value: 'e2esource' } } }] })),
    'ig/media/posts/a.jpg': readFileSync(jpg(4)),
  });
  const path = join(tmpdir(), `lefa-e2e-src-${Date.now()}.zip`); writeFileSync(path, zip); return path;
}

export default {
  name: 'the import review edits the original source (https only, nothing created when it is wrong), and the original-file setting and a viewable 3D model carry a copy notice',
  tags: ['import', 'studio', 'a11y'],
  async run({ p, b, base, state, artifacts }) {
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/59-${n}.png`, fullPage: true }); };
    const problems = [];
    const scan = async (page, where, only) => { const r = await (only ? new AxeBuilder({ page }).include(only) : new AxeBuilder({ page })).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) problems.push(`${where}: ${v.id} × ${v.nodes.length} — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`); };
    const stamp = Date.now().toString(36);

    // ── IMP-06: Instagram 하나 → 검토
    await p.goto(`${base}/studio/import/new/instagram`);
    await p.setInputFiles('input[type=file][accept*="zip"]', archive(stamp));
    await p.getByText(/· Uploaded$/).first().waitFor({ timeout: 15000 });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.waitForURL(/\/select$/, { timeout: 30000 });
    await p.getByRole('button', { name: 'Select all', exact: true }).click();
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.waitForURL(/\/organize$/, { timeout: 10000 });
    await p.waitForLoadState('networkidle');
    await p.locator('section.lf-im-group').first().waitFor({ timeout: 15000 });
    await p.getByRole('button', { name: 'Review works' }).click();
    await p.waitForURL(/\/review$/, { timeout: 15000 });
    await p.getByRole('tab').first().waitFor({ timeout: 15000 });
    const review = p.url();

    const source = p.getByLabel(/^Original source/);
    expect(await source.inputValue() === 'https://www.instagram.com/e2esource/', `the source does not start as the Instagram account: ${await source.inputValue()}`);
    // Instagram의 "만들자마자 공개" 안내와 권리 확인은 그대로
    expect(await p.getByText('Your posts will be public right away').count() === 1, 'the review no longer warns that Instagram posts go public');
    await p.getByText('I own these photos').click();

    // http는 그 칸에 알리고 만들지 않는다
    await source.fill('http://example.com/tower');
    await p.getByRole('button', { name: 'Create and publish' }).click();
    const field = p.locator('.ult-field').filter({ has: source });
    await field.getByText('Links need to start with https://.').waitFor({ timeout: 8000 });
    expect(await source.getAttribute('aria-invalid') === 'true', 'the source field is not marked invalid');
    expect(p.url() === review, `a bad source still moved on: ${p.url()}`);
    await shot(p, 'review-error');
    await scan(p, 'review with a bad source');
    // 내부망 주소도
    await source.fill('https://nas.local/tower');
    expect(await field.getByText('Links need to start with https://.').count() === 0, 'the error stays after editing the field');
    await p.getByRole('button', { name: 'Create and publish' }).click();
    await field.getByText('This address is on a private network, so it can’t be added.').waitFor({ timeout: 8000 });
    expect(p.url() === review, 'a private address still moved on');

    // 정확한 게시물 주소로 고치면 만든다 (주소는 정리된다)
    await source.fill('instagram.com/p/E2Esrc59x/?igsh=abc');
    await p.getByRole('button', { name: 'Create and publish' }).click();
    await p.waitForURL(/\/complete$/, { timeout: 60000 });
    const edit = p.getByRole('link', { name: 'Edit' }).first();
    await edit.waitFor({ timeout: 10000 });
    const editor = new URL(await edit.getAttribute('href'), base).toString();
    const workId = editor.split('/').pop();

    // 작품 페이지(초안, 주인): 원본 출처는 고친 주소. 3D가 없으니 3D 고지는 없다
    await p.goto(`${base}/projects/${workId}`, { waitUntil: 'networkidle' });
    const sources = p.getByRole('region', { name: 'Original sources' });
    await sources.waitFor({ timeout: 10000 });
    expect(await sources.locator('a[href="https://www.instagram.com/p/E2Esrc59x/"]').count() === 1, 'the edited source is not on the work page');
    expect(await sources.locator('a[href="https://www.instagram.com/e2esource/"]').count() === 0, 'the replaced account link is still on the work page');
    expect(await p.getByText(PUBLIC_NOTE).count() === 0, 'a work without a 3D model shows the 3D copy notice');
    await shot(p, 'work-sources');

    // ── SHW-10 (a): 편집기의 원본 파일 내려받기 아래
    await p.goto(editor);
    await editorTab(p, 'Publish');
    const note = p.locator('#se-panel-publish').getByText(EDITOR_NOTE);
    await note.waitFor({ timeout: 8000 });
    const order = await p.locator('#se-panel-publish').evaluate((panel, text) => {
      const sel = panel.querySelector('select[name=sourceFile]'); const n = [...panel.querySelectorAll('p')].find((x) => x.textContent === text);
      return !!sel && !!n && !!(sel.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING);
    }, EDITOR_NOTE);
    expect(order, 'the copy notice is not right after the original-file download setting');
    await shot(p, 'editor-note');
    // 고지가 있는 Rights & permissions 카드만 본다 (같은 탭의 공개 범위 고르기는 이 변경과 따로)
    await scan(p, 'editor permissions', '#se-panel-publish section[aria-label="Visibility and permissions"]');

    // ── SHW-10 (b): 3D를 남도 볼 수 있는 공개 작품(10에서 올린 차)의 License & use 카드에만
    const carId = state.projectUrl.split('/').pop();
    const guest = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const g = await guest.newPage();
    await g.goto(`${base}/projects/${carId}`, { waitUntil: 'networkidle' });
    await g.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 20000 });
    const card = g.getByRole('region', { name: 'License and use' });
    await card.waitFor({ timeout: 10000 });
    await card.getByText(PUBLIC_NOTE).waitFor({ timeout: 5000 });
    expect(!/cannot be copied|can’t be copied/i.test(await card.innerText()), 'the notice promises the model cannot be copied');
    await shot(g, 'public-note');
    await scan(g, 'public work page');
    // 3D를 "나만" 보게 하면 남에게는 고지가 없다 (3D를 볼 수 없으니)
    const who = p.locator('#se-panel-publish select[name=viewModel]');
    const setWho = async (v) => {
      await p.goto(state.projectUrl);
      await editorTab(p, 'Publish');
      await who.selectOption(v);
      await saveWork(p);
      if (v === 'everyone') await publishDraft(p, state.projectUrl.match(/projects\/([0-9a-f-]{36})/)[1]); // 작업실: 게시 중 작품에서 넓힌 권한은 게시해야 방문자에게 간다
      await p.reload(); await editorTab(p, 'Publish');
      expect(await who.inputValue() === v, `Who can view the 3D model did not save as ${v}`);
    };
    await setWho('nobody');
    await g.reload({ waitUntil: 'networkidle' });
    await g.getByRole('region', { name: 'License and use' }).waitFor({ timeout: 10000 });
    const hidden = await g.getByText(PUBLIC_NOTE).count();
    await setWho('everyone'); // 되돌린다 (뒤 시나리오가 이 차를 3D로 본다)
    await guest.close();
    expect(hidden === 0, 'the 3D copy notice shows to a visitor who cannot view the model');
    expect(!problems.length, `accessibility problems:\n${problems.join('\n')}`);
  },
};
