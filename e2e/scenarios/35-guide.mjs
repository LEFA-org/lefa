// 10-06 · 07 · 08: 설명서는 버전마다 — 맞지 않는 버전의 PDF는 말없이 주지 않는다 → 문제 신고(어느 버전의 어디) → 만든 사람이 처리 → 신고한 사람이 본다 → "I built this" 완성 기록(원작과 따로, 공개 여부는 쓴 사람이)
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { confirmDialog, editorTab, publishDraft, publishProject } from '../lib.mjs';

// 시드 사진 (JPEG)
const PHOTO = fileURLToPath(new URL('../../apps/worker/seed/photos/03.jpg', import.meta.url));
export default {
  name: 'instructions follow the model version, problems are reported to the creator, and builds are kept apart from the original',
  tags: ['guide'],
  async run({ p, b, base, model, state, expect, artifacts }) {
    const dir = join(tmpdir(), `e2e-guide-${Date.now()}`); mkdirSync(dir, { recursive: true });
    const pdfFile = (name, text) => { const f = join(dir, name); writeFileSync(f, `%PDF-1.4\n${text}\n%%EOF`); return f; };
    const photo = PHOTO;
    const projectId = state.projectUrl.split('/').pop();
    const signIn = async (email, viewport = { width: 1440, height: 900 }) => {
      const ctx = await b.newContext({ viewport }); const q = await ctx.newPage();
      await q.goto(`${base}/login`); await q.fill('input[name=email]', email); await q.fill('input[name=password]', 'lefa-demo-1');
      await Promise.all([q.waitForURL((u) => !u.pathname.startsWith('/login')), q.click('button[type=submit]')]);
      return { ctx, q };
    };
    const shot = async (page, name) => { if (process.env.E2E_SHOTS === '1') { await page.waitForTimeout(500); await page.screenshot({ path: `${artifacts}/35-${name}.png`, fullPage: true }); } };
    // 같은 화면을 390px 폭으로도 (로그인한 채로)
    const shotBoth = async (ctx, path, name, prep) => {
      if (process.env.E2E_SHOTS !== '1') return;
      const storageState = await ctx.storageState();
      for (const [label, opts] of [['desktop', { viewport: { width: 1440, height: 900 } }], ['mobile', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
        const c = await b.newContext({ storageState, ...opts }); const q = await c.newPage(); const errors = [];
        q.on('pageerror', (e) => errors.push(e.message));
        await q.goto(`${base}${path}`, { waitUntil: 'networkidle' }); await q.waitForSelector('html[data-hydrated]', { state: 'attached' });
        if (prep) await prep(q);
        await q.screenshot({ path: `${artifacts}/35-${name}-${label}.png`, fullPage: true });
        const wide = await q.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
        expect(!wide, `${name} scrolls sideways at ${label} width`); expect(!errors.length, `page errors on ${path}: ${errors.join('; ')}`);
        await c.close();
      }
    };
    const project = (tab, extra = '') => `/projects/${projectId}?tab=${tab}${extra}`;

    // ── 만든 사람(E2E 사용자): Buildable로 · v1에 PDF를 붙이고 공개 → 두 번째 버전을 올려 현재로
    await p.goto(`${base}/studio/projects/${projectId}`, { waitUntil: 'networkidle' });
    await editorTab(p, 'Overview'); // 작품 종류(Buildable)는 개요 탭의 기본 정보에 있다
    await p.getByRole('radio', { name: 'Buildable' }).or(p.getByRole('tab', { name: 'Buildable' })).or(p.getByRole('button', { name: 'Buildable' })).first().click();
    await p.getByRole('button', { name: 'Save changes' }).click();
    await p.getByText('Changes saved').waitFor({ timeout: 5000 });
    await editorTab(p, 'Overview');
    const rows = p.locator('.lf-guide-studio .lf-se__pdf');
    await rows.first().waitFor({ timeout: 5000 });
    expect(await rows.count() === 1, 'one model version → one PDF row');
    await rows.first().locator('input[type=file]').setInputFiles(pdfFile('v1.pdf', 'FIRST MODEL'));
    await p.getByText('Instructions PDF added').waitFor({ timeout: 8000 });
    await p.getByRole('region', { name: 'Unpublished changes' }).getByRole('button', { name: 'Publish changes' }).click();
    await p.getByRole('region', { name: 'Unpublished changes' }).waitFor({ state: 'detached', timeout: 10000 });
    // 두 번째 버전
    await editorTab(p, 'Showcase');
    await p.setInputFiles('input[name=model]', model);
    await p.getByRole('button', { name: 'Upload' }).click();
    await p.waitForFunction(() => document.querySelectorAll('.lf-guide-studio .lf-se__pdf').length === 2, null, { timeout: 60000 });
    // 변환이 끝나면 현재 버전으로 (자동으로 안 되면 Set as current)
    for (let i = 0; i < 40; i++) {
      await p.goto(`${base}/studio/projects/${projectId}/versions`, { waitUntil: 'networkidle' });
      if (await p.getByText('v2 is shown on the work page').count()) break;
      const setCurrent = p.getByRole('button', { name: 'Set as current' });
      // 작업실: 게시 중 작품은 "Set as current" 뒤에 게시해야 현재 버전이 바뀐다
      if (await setCurrent.count()) { await setCurrent.first().click(); await publishDraft(p, projectId); await p.reload({ waitUntil: 'networkidle' }); await p.getByText('v2 is shown on the work page').waitFor({ timeout: 10000 }); break; }
      await p.waitForTimeout(1500);
    }
    await p.goto(`${base}/studio/projects/${projectId}`, { waitUntil: 'networkidle' });
    const v2row = p.locator('.lf-guide-studio .lf-se__pdf', { hasText: 'v2' });
    await v2row.getByText('current model').waitFor({ timeout: 8000 });
    expect(await p.locator('.lf-guide-studio .lf-se__pdf', { hasText: 'v1' }).getByText('Open PDF').count() === 1, 'v1 keeps its PDF');
    expect(await v2row.getByText('No PDF for this version').count() === 1, 'v2 has no PDF yet');
    await shot(p, 'studio-pdfs');

    // ── 방문자(mira): 현재 모델(v2)에는 PDF가 없고 v1 것만 있다 → v1 PDF를 맞는 것처럼 내놓지 않는다
    const mira = await signIn('mira@lefa.local');
    const v = mira.q;
    await v.goto(`${base}${project('instructions')}`, { waitUntil: 'networkidle' });
    const note = v.locator('.lf-guide-mismatch');
    await note.getByText('PDF made for v1 · the current model is v2').waitFor({ timeout: 10000 });
    expect(!(await v.getByRole('link', { name: /Download PDF|Open PDF/ }).count()), 'an older version’s PDF is offered as the matching one');
    const direct = await v.request.get(`${base}/api/projects/${projectId}/instructions`);
    expect(direct.status() === 404, `the default PDF for v2 came back ${direct.status()}`);
    expect((await direct.text()).includes('v1'), 'the 404 should say which version has a PDF');
    const old = await v.request.get(`${base}/api/projects/${projectId}/instructions?v=1`);
    expect(old.status() === 200 && old.headers()['content-type'] === 'application/pdf' && (await old.text()).includes('FIRST MODEL'), 'opening v1 explicitly should work');
    await shotBoth(mira.ctx, project('instructions'), 'guide-mismatch');

    // v1을 직접 보면 그 버전의 PDF가 맞는 것으로 나온다 → 거기서 문제를 신고한다 (어느 버전의 어디)
    await v.goto(`${base}${project('instructions', '&v=1')}`, { waitUntil: 'networkidle' });
    await v.getByRole('link', { name: /Open PDF|Download PDF/ }).first().waitFor({ timeout: 8000 });
    await v.getByRole('button', { name: 'Report a problem' }).click();
    const dlg = v.getByRole('dialog', { name: 'Report a problem with the instructions' });
    await dlg.getByText('About v1 of this model.').waitFor({ timeout: 5000 });
    expect(await dlg.getByRole('button', { name: 'Send report' }).isDisabled(), 'sending needs a kind first');
    await dlg.getByText('A wrong colour').click();
    await dlg.getByRole('spinbutton').first().fill('2');
    await dlg.getByRole('spinbutton').nth(1).fill('3');
    await dlg.locator('textarea').fill('E2E: the roof is red on page 3 but grey in the parts list');
    await shot(v, 'report-dialog');
    await dlg.getByRole('button', { name: 'Send report' }).click();
    await v.getByText('Thanks — the creator will see it.').waitFor({ timeout: 8000 });
    const mine = v.locator('.lf-guide-reports');
    await mine.getByText('A wrong colour').waitFor({ timeout: 8000 });
    await mine.getByText('Open', { exact: true }).waitFor();
    await mine.getByText(/v1 · Step 2 · PDF page 3/).waitFor();
    // 같은 것을 또 보내면 막는다
    await v.getByRole('button', { name: 'Report a problem' }).click();
    await dlg.getByText('A wrong colour').click(); await dlg.getByRole('spinbutton').first().fill('2'); await dlg.getByRole('spinbutton').nth(1).fill('3');
    await dlg.getByRole('button', { name: 'Send report' }).click();
    await dlg.getByText(/already reported/).waitFor({ timeout: 8000 });
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    await shotBoth(mira.ctx, project('instructions', '&v=1'), 'guide-v1-report');

    // ── 만든 사람: 알림 → Studio의 신고 목록 → 확인함 → 고쳤음
    await p.goto(`${base}/notifications`, { waitUntil: 'networkidle' });
    await p.getByText(/reported a problem in the instructions of/).first().waitFor({ timeout: 8000 });
    await p.getByText(/A wrong colour · v1 · step 2 · PDF page 3/).first().waitFor();
    await p.goto(`${base}/studio`, { waitUntil: 'networkidle' });
    await p.getByRole('link', { name: /Instruction reports/ }).click();
    await p.getByRole('heading', { name: 'Instruction reports' }).waitFor({ timeout: 8000 });
    await p.getByText('v1 · Step 2 · PDF page 3').first().waitFor();
    const aside = p.getByRole('complementary', { name: 'Report' });
    await aside.getByText('the roof is red on page 3').waitFor();
    await shot(p, 'studio-reports');
    await aside.getByRole('button', { name: 'Decline' }).click();
    await aside.getByText(/Say why/).waitFor({ timeout: 5000 });
    await aside.getByRole('textbox').fill('Looking into it');
    await aside.getByRole('button', { name: 'Acknowledge' }).click();
    await p.getByRole('tab', { name: /Acknowledged/ }).getByText('1').waitFor({ timeout: 8000 });
    await p.getByRole('tab', { name: /Acknowledged/ }).click();
    await p.getByText('v1 · Step 2 · PDF page 3').first().waitFor();
    await p.getByRole('complementary', { name: 'Report' }).getByRole('textbox').fill('Fixed in the new PDF');
    await p.getByRole('complementary', { name: 'Report' }).getByRole('button', { name: 'Mark fixed' }).click();
    await p.getByRole('tab', { name: /Fixed/ }).getByText('1').waitFor({ timeout: 8000 });

    // ── 신고한 사람은 상태와 말을 본다 · 알림도 간다
    await v.goto(`${base}${project('instructions', '&v=1')}`, { waitUntil: 'networkidle' });
    const reports = v.locator('.lf-guide-reports');
    await reports.getByText('Fixed', { exact: true }).waitFor({ timeout: 8000 });
    await reports.getByText('Fixed in the new PDF').waitFor();
    await shot(v, 'reporter-status');
    await v.goto(`${base}/notifications`, { waitUntil: 'networkidle' });
    await v.getByText(/fixed the problem you reported in/).first().waitFor({ timeout: 8000 });
    // 운영: 설명서 문제 목록에서 보기만 한다
    const ops = await signIn('ops@lefa.local');
    await ops.q.goto(`${base}/ops/reports`, { waitUntil: 'networkidle' });
    const sec = ops.q.getByRole('region', { name: 'Instruction problems' });
    await sec.getByText('E2E Car').first().waitFor({ timeout: 8000 });
    await sec.getByText('v1 · step 2 · PDF page 3').first().waitFor();
    await ops.q.goto(`${base}/ops/reports?ir=open`, { waitUntil: 'networkidle' });
    expect(!(await ops.q.getByRole('region', { name: 'Instruction problems' }).getByText('E2E Car').count()), 'the fixed report still shows under Open');
    await ops.ctx.close();

    // ── 현재 버전(v2)에도 PDF를 올리면 그게 기본이 된다 · v1의 PDF는 내릴 수 있고 내리면 바로 안 나간다
    await p.goto(`${base}/studio/projects/${projectId}`, { waitUntil: 'networkidle' });
    await p.locator('.lf-guide-studio .lf-se__pdf', { hasText: 'v2' }).locator('input[type=file]').setInputFiles(pdfFile('v2.pdf', 'SECOND MODEL'));
    await p.getByText('Instructions PDF added').waitFor({ timeout: 8000 });
    await p.getByRole('region', { name: 'Unpublished changes' }).getByRole('button', { name: 'Publish changes' }).click();
    await p.getByRole('region', { name: 'Unpublished changes' }).waitFor({ state: 'detached', timeout: 10000 });
    const cur = await v.request.get(`${base}/api/projects/${projectId}/instructions`);
    expect(cur.status() === 200 && (await cur.text()).includes('SECOND MODEL'), 'the current model’s PDF should be the default now');
    await v.goto(`${base}${project('instructions')}`, { waitUntil: 'networkidle' });
    await v.getByRole('link', { name: /Open PDF|Download PDF/ }).first().waitFor({ timeout: 8000 });
    expect(!(await v.locator('.lf-guide-mismatch').count()), 'a matching PDF still shows the mismatch note');
    await v.getByRole('region', { name: 'Instructions by version' }).getByText('v1').waitFor(); // 예전 버전은 목록에 남는다
    await shotBoth(mira.ctx, project('instructions'), 'guide-versions');
    await p.locator('.lf-guide-studio .lf-se__pdf', { hasText: 'v1' }).getByRole('button', { name: 'Retire' }).click();
    await p.getByText('Instructions PDF retired').waitFor({ timeout: 8000 });
    expect((await v.request.get(`${base}/api/projects/${projectId}/instructions?v=1`)).status() === 404, 'a retired PDF is still served');
    await v.goto(`${base}${project('instructions')}`, { waitUntil: 'networkidle' });
    expect(!(await v.getByRole('region', { name: 'Instructions by version' }).count()), 'a retired PDF is still listed');
    await p.locator('.lf-guide-studio .lf-se__pdf', { hasText: 'v1' }).getByRole('button', { name: 'Bring back' }).click();
    await p.getByText('Instructions PDF is back').waitFor({ timeout: 8000 });
    expect((await v.request.get(`${base}/api/projects/${projectId}/instructions?v=1`)).status() === 200, 'a restored PDF should open again');
    await shot(p, 'studio-pdfs-retire');

    // ── 완성 기록: Buildable이 됐으니 "Built by others" 탭이 있다. 기록은 원작의 사진 · 갤러리와 섞이지 않는다
    await v.goto(`${base}${project('builds')}`, { waitUntil: 'networkidle' });
    await v.getByRole('heading', { name: 'Built by others' }).waitFor({ timeout: 8000 });
    await v.getByText('No one has shared a build yet').waitFor();
    await v.getByRole('button', { name: 'I built this' }).click();
    const bd = v.getByRole('dialog', { name: 'I built this' });
    await bd.getByRole('combobox').selectOption({ label: 'v2 · current model' });
    await bd.locator('textarea').fill('E2E: built it over a weekend, swapped the roof for grey.');
    await bd.locator('input[type=file]').setInputFiles(photo);
    await bd.locator('.lf-guide-edit-photos img').first().waitFor({ timeout: 5000 });
    await shot(v, 'build-dialog');
    await bd.getByRole('button', { name: 'Add my build' }).click();
    await v.getByText('Saved — the creator was told.').waitFor({ timeout: 10000 });
    const mineBuild = v.locator('.lf-guide-build[data-mine]');
    await mineBuild.getByText('E2E: built it over a weekend').waitFor({ timeout: 8000 });
    await mineBuild.getByText('Public', { exact: true }).waitFor();
    expect(await mineBuild.locator('.lf-guide-build__photos img').count() === 1, 'the build photo is missing');
    await shotBoth(mira.ctx, project('builds'), 'builds-tab');
    // 원작의 사진 · 갤러리 · 표지에는 섞이지 않는다
    await v.goto(`${base}/projects/${projectId}`, { waitUntil: 'networkidle' });
    expect(!(await v.getByRole('link', { name: /^Gallery/ }).count()), 'a build photo turned up in the creator’s gallery');
    expect(!(await v.locator('.lf-proj-hero__media img').count()), 'a build photo turned up in the project’s cover');
    // 다른 사람(sana)은 공개 기록을 본다 · 만든 사람은 알림을 받는다
    const sana = await signIn('sana@lefa.local');
    await sana.q.goto(`${base}${project('builds')}`, { waitUntil: 'networkidle' });
    await sana.q.getByText('E2E: built it over a weekend').waitFor({ timeout: 8000 });
    await p.goto(`${base}/notifications`, { waitUntil: 'networkidle' });
    await p.getByText(/shared a build of/).first().waitFor({ timeout: 8000 });
    // 비공개로 바꾸면 sana에게는 사라지고 mira는 계속 본다
    await v.goto(`${base}${project('builds')}`, { waitUntil: 'networkidle' });
    await v.getByRole('button', { name: 'Edit my record' }).click();
    await v.getByRole('dialog', { name: 'Edit your build record' }).getByText(/Only me/).click();
    await v.getByRole('dialog', { name: 'Edit your build record' }).getByRole('button', { name: 'Save' }).click();
    await mineBuild.getByText('Only you').waitFor({ timeout: 8000 });
    await sana.q.goto(`${base}${project('builds')}`, { waitUntil: 'networkidle' });
    expect(!(await sana.q.getByText('E2E: built it over a weekend').count()), 'a private record is visible to someone else');
    expect(await sana.q.getByText('No one has shared a build yet').count() === 1, 'the section should look empty to others');
    await shot(v, 'build-private');
    // 지우면 사라진다
    await mineBuild.getByRole('button', { name: 'More' }).click();
    await v.getByRole('menuitem', { name: 'Delete' }).click();
    await confirmDialog(v);
    await v.getByText('No one has shared a build yet').waitFor({ timeout: 8000 });
    await sana.ctx.close(); await mira.ctx.close();
  },
};
