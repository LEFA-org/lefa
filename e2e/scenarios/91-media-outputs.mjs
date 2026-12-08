// Media Lab · 결과를 계정에 보관하기 (W2B · ML-027 · API-10 · D-07, MEDIA_LAB_V2): 내 작품(10-upload-publish의 E2E Car)으로 새 v2 프로젝트 → 스틸 PNG를 만든다 →
// 기본은 "이 기기에만"(아무것도 올리지 않았다) → "Save to my account" → 작업 화면 · 프로젝트 Exports · 내 Media › Exports에 "Saved to your account · expires …" →
// 다른 기기(같은 계정, 이 브라우저 저장소 없음)에서 미리보기 · 내려받기(바이트가 이 기기의 것과 같다) → 공간 한도: E2E는 한 사람 전체 크기를 env로 64 MB로 낮춰 두고
// (scripts/e2e-isolated MEDIA_OUTPUTS_MAX_TOTAL_BYTES), 첫 사본이 거의 다 찬 것처럼 그 줄의 크기를 DB에서 키운 뒤 둘째 PNG를 보관하면 "Your account storage is full" ·
// 남은 공간 → 첫 사본을 지우면(Delete from my account) Try again이 된다 → 둘째도 지운다(받기 주소는 404) → axe(다크 · 라이트) · 휴대폰 390px · 44px
// 꺼진 모습: E2E_MEDIA_V2=0이면 받기 주소가 404
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { AxeBuilder } from '@axe-core/playwright';
import { readMedia } from '../../apps/api/src/lib/media-files.ts';
import { openExport, startExport } from '../export-panel.mjs';

const RUN = Date.now().toString(36);
const CAP = Number(process.env.E2E_OUTPUTS_MAX_TOTAL_BYTES ?? 64 * 1024 * 1024);
const sha = (b) => createHash('sha256').update(b).digest('hex');
export default {
  name: 'Media Lab outputs: save a PNG to the account, see it everywhere, download it on another device, quota message, delete',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, ready }) {
    const fakeId = '00000000-0000-4000-8000-000000000000';
    if (process.env.E2E_MEDIA_V2 === '0') {
      const r = await p.request.get(`${base}/api/media/outputs/${fakeId}/download`);
      expect(r.status() === 404, `download route answered ${r.status()} with the flag off`);
      return;
    }
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const a11y = [];
    const axe = async (page, label) => {
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'), null, { timeout: 10000 }).catch(() => {});
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const settled = (page) => page.waitForFunction(() => { const el = document.querySelector('[data-testid=export-checks]'); return !!el && !el.textContent.includes('Checking this browser'); }, null, { timeout: 60000 });
    const grab = async (page, testid) => {
      const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByTestId(testid).click()]);
      const bytes = new Uint8Array(await readFile(await d.path()));
      return { name: d.suggestedFilename(), bytes, info: readMedia(bytes) };
    };
    /** 편집기 위 내보내기 패널에서 스틸 PNG 하나 → 패널 안에서 Ready (url = 같은 작업의 작업 화면 — 깊은 링크) */
    const makePng = async (project) => {
      await openExport(p, base, project); await settled(p);
      await p.getByRole('radio', { name: 'Still image' }).click();
      await p.getByRole('radio', { name: 'PNG' }).click();
      const id = await startExport(p);
      await p.getByTestId('export-status').getByText('Ready').waitFor({ timeout: 300000 });
      await p.getByTestId('export-panel').getByRole('heading', { name: 'Your image is ready' }).waitFor();
      return { url: `${base}${project}/exports/${id}`, id };
    };

    // 1. 새 v2 프로젝트 (E2E Car · Showcase · 1:1 · 10 s)
    await p.goto(`${base}/studio/media/new`);
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('radio', { name: /^Showcase/ }).check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('radio', { name: /^1:1/ }).check({ force: true });
    await p.getByRole('radio', { name: '10 s', exact: true }).check({ force: true });
    const title = `E2E Car Saved ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/check$/);
    const projectId = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `/studio/media/projects/${projectId}`;
    await h1(p).filter({ hasText: /Your model is ready/ }).waitFor({ timeout: 20000 });

    // 2. 스틸 PNG — 기본은 이 기기에만 (아무것도 올리지 않았다)
    const first = await makePng(project);
    const local = await grab(p, 'export-download');
    expect(local.info?.format === 'png' && local.info.width === 1080 && local.info.height === 1080, `local PNG: ${JSON.stringify(local.info)}`);
    const panel = p.getByTestId('output-storage');
    await panel.waitFor();
    expect((await p.getByTestId('output-where').innerText()).includes('Not saved to your account'), 'the export should start on this device only');
    expect((await p.getByTestId('export-panel').innerText()).includes('It’s saved on this device. Nothing was uploaded or shared.'), 'the ready line should say nothing was uploaded');
    expect(sqlRun(`select count(*) from media_outputs where job_id = '${first.id}'`) === '0', 'something was uploaded before the button was pressed');
    const space0 = await p.getByTestId('output-space').innerText();
    expect(space0.includes(' of 64 MB left in your account') && space0.includes('kept for 30 days'), `space line: ${space0}`);
    await axe(p, 'dark ready (not saved)');

    // 3. Save to my account → 작업 화면이 "Saved to your account · expires …"
    await p.getByTestId('output-save').click();
    await p.getByText('Saved to your account', { exact: true }).first().waitFor({ timeout: 30000 });
    await p.getByTestId('output-where').filter({ hasText: /Saved to your account · expires \w{3} \d{1,2}/ }).waitFor({ timeout: 15000 });
    expect((await p.getByTestId('export-panel').innerText()).includes('A copy is saved to your account until'), 'the ready line doesn’t mention the saved copy');
    const row = sqlRun(`select bytes || ' ' || sha256 || ' ' || (expires_at - created_at)::text from media_outputs where job_id = '${first.id}' and deleted_at is null`).split(' ');
    expect(Number(row[0]) === local.bytes.length && row[1] === sha(local.bytes) && row[2] === '30', `saved row ${row.join(' ')} vs ${local.bytes.length} bytes`);
    await p.getByTestId('output-delete').waitFor();
    await axe(p, 'dark ready (saved)');

    // 4. 프로젝트 Exports · 내 Media › Exports에 보관한 것으로
    await p.goto(`${base}${project}/exports?job=${first.id}`); await h1(p).filter({ hasText: 'Exports' }).waitFor();
    await p.getByTestId('exports-saved').first().waitFor();
    expect((await p.getByTestId('exports-where').innerText()).includes('Saved to your account · expires'), 'exports “Where it is” doesn’t show the saved copy');
    await axe(p, 'dark exports (saved)');
    await p.goto(`${base}/studio/media?tab=exports`); await p.getByRole('heading', { name: 'Media', level: 1 }).waitFor();
    await p.getByTestId('job-saved').first().waitFor();
    expect((await p.getByTestId('media-space').innerText()).includes('of 64 MB left in your account'), 'My Media › Exports doesn’t show the space');

    // 5. 다른 기기 (같은 계정, 이 기기의 브라우저 저장소 없음): 미리보기 · 내려받기는 계정 사본에서 — 바이트가 같다
    const storageState = await p.context().storageState();
    const other = await b.newContext({ storageState, viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const q = ready(await other.newPage());
    await q.goto(`${base}${first.url.replace(base, '')}`); await h1(q).filter({ hasText: 'Your image is ready' }).waitFor();
    await q.getByTestId('export-result').waitFor({ timeout: 15000 });
    expect(await q.getByTestId('export-result').evaluate((img) => img.decode().then(() => img.naturalWidth)) === 1080, 'the preview from the account didn’t load');
    expect((await q.getByTestId('output-where').innerText()).includes('Saved to your account'), 'other device: not shown as saved');
    const remote = await grab(q, 'export-download');
    expect(remote.name === local.name && sha(remote.bytes) === sha(local.bytes), `other device download ${remote.name} ${remote.bytes.length} bytes ≠ ${local.name} ${local.bytes.length}`);
    await q.goto(`${base}${project}/exports?job=${first.id}`); await h1(q).filter({ hasText: 'Exports' }).waitFor();
    await q.getByTestId('exports-preview').waitFor({ timeout: 15000 });
    const again = await grab(q, 'exports-download');
    expect(sha(again.bytes) === sha(local.bytes), 'exports download on the other device differs');

    // 6. 공간 한도: 첫 사본이 거의 다 찬 것처럼 (env로 낮춘 64 MB 한도 - 100 바이트) → 둘째 PNG는 "Your account storage is full"
    const second = await makePng(project);
    sqlRun(`update media_outputs set bytes = ${CAP - 100} where job_id = '${first.id}' and deleted_at is null`);
    await p.reload(); await p.getByTestId('export-panel').getByRole('heading', { name: 'Your image is ready' }).waitFor();
    await p.getByTestId('output-save').click();
    const full = p.getByRole('alert').filter({ hasText: 'Your account storage is full' });
    await full.waitFor({ timeout: 30000 });
    expect(/Your account storage is full\. 1 KB left, and this file is [\d.]+ (KB|MB)\. Delete a saved file first\./.test(await full.innerText()), `quota message: ${await full.innerText()}`);
    expect(sqlRun(`select count(*) from media_outputs where job_id = '${second.id}'`) === '0', 'a refused copy was stored');
    await axe(p, 'dark ready (quota message)');
    // 첫 사본을 다른 기기에서 지우면 공간이 돌아온다 → 여기서 Try again
    await q.getByTestId('output-delete').click();
    await q.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await q.getByText('Deleted from your account').first().waitFor({ timeout: 10000 });
    await q.getByTestId('exports-download').and(q.locator('[disabled]')).waitFor({ timeout: 10000 }); // 그 기기에는 파일이 없다
    expect((await q.request.get(`${base}/api/media/outputs/${sqlRun(`select id from media_outputs where job_id = '${first.id}' order by created_at desc limit 1`)}/download`)).status() === 404, 'a deleted copy can still be downloaded');
    await p.getByTestId('output-retry').click();
    await p.getByTestId('output-where').filter({ hasText: 'Saved to your account · expires' }).waitFor({ timeout: 30000 });
    await other.close();

    // 7. 라이트 · 휴대폰 390px (작업 화면 · 프로젝트 Exports)
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    for (const path of [second.url.replace(base, ''), `${project}/exports?job=${second.id}`]) {
      await l.goto(`${base}${path}`, { waitUntil: 'networkidle' }); await h1(l).first().waitFor(); await l.getByTestId('output-storage').waitFor();
      await axe(l, `light ${path}`);
    }
    await light.close();
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    for (const path of [second.url.replace(base, ''), `${project}/exports?job=${second.id}`]) {
      await m.goto(`${base}${path}`, { waitUntil: 'networkidle' }); await h1(m).first().waitFor(); await m.getByTestId('output-storage').waitFor();
      const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over <= 1, `${path} is ${over}px wider than the phone`);
      const small = await m.evaluate(() => [...document.querySelectorAll('[data-testid=output-storage] button')].filter((e) => e.getBoundingClientRect().height < 44).length);
      expect(small === 0, `${small} buttons in “Where it’s kept” are shorter than 44px on a phone`);
      await axe(m, `phone ${path}`);
    }
    await phone.close();

    // 8. 둘째도 지운다 — 받기 주소는 404, 목록에는 "On this device"만
    await p.goto(`${base}${project}/exports?job=${second.id}`); await h1(p).filter({ hasText: 'Exports' }).waitFor();
    const secondId = sqlRun(`select id from media_outputs where job_id = '${second.id}' and deleted_at is null`);
    await p.getByTestId('output-delete').click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await p.getByText('Deleted from your account').first().waitFor({ timeout: 10000 });
    await p.getByTestId('output-where').filter({ hasText: 'Not saved to your account' }).waitFor({ timeout: 10000 });
    expect((await p.request.get(`${base}/api/media/outputs/${secondId}/download`)).status() === 404, 'the deleted copy can still be downloaded');
    expect((await p.getByTestId('exports-where').innerText()).trim() === 'On this device · kept for 7 days', `where: ${await p.getByTestId('exports-where').innerText()}`);

    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
