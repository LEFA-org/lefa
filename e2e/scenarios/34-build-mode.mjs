// 10-02 ~ 10-05 · 조립 진행은 계정에 저장돼 다른 기기에서도 이어지고, 버전마다 따로이며, 조립 모드는 휴대폰에서도 쓸 수 있다.
// 단계 부품 목록은 모델의 단계 데이터와 같고, 단계 이미지가 있는 단계만 이미지가 보이고 나머지는 3D 단계가 그대로다
import { mkdtempSync, writeFileSync } from 'node:fs';
import { editorTab, publishDraft, publishProject, saveWork, replacePublished } from '../lib.mjs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const photo = fileURLToPath(new URL('../../apps/worker/seed/photos/01.jpg', import.meta.url));
const progressNow = (q) => q.getByRole('progressbar', { name: 'Your progress' }).getAttribute('aria-valuenow').then(Number);

export default {
  name: 'build progress follows you across devices, stays with its version, and build mode fits a phone',
  tags: ['build'],
  async run({ p, b, base, model, email, expect, artifacts, ready }) {
    const shots = process.env.E2E_SHOTS === '1';
    const shot = (q, name) => shots ? q.screenshot({ path: `${artifacts}/34-${name}.png` }) : null;
    const storageState = await p.context().storageState();
    const device = async (opts = {}) => { const c = await b.newContext({ storageState, viewport: { width: 1280, height: 800 }, ...opts }); return { c, q: ready(await c.newPage()) }; };

    // ── v1: Buildable로 공개
    await p.goto(`${base}/studio/projects/new`);
    await p.fill('input[name=title]', 'E2E Build Along');
    await p.selectOption('select[name=category]', 'Vehicles');
    await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/), p.getByRole('button', { name: 'Create work' }).click()]);
    const editor = p.url().split('?')[0]; const id = editor.split('/').pop();
    await editorTab(p, 'Showcase');
    await p.setInputFiles('input[name=model]', model);
    await p.getByRole('button', { name: 'Upload' }).click();
    await p.getByText('Ready', { exact: true }).waitFor({ timeout: 60000 });
    await editorTab(p, 'Overview'); // 작품 종류(Buildable)는 개요 탭의 기본 정보에 있다
    await p.getByRole('radio', { name: 'Buildable' }).or(p.getByRole('tab', { name: 'Buildable' })).or(p.getByRole('button', { name: 'Buildable' })).first().click();
    await saveWork(p);
    await publishProject(p);
    await p.getByText('Published', { exact: true }).first().waitFor({ timeout: 8000 });

    // ── 단계 부품 목록이 모델의 단계 데이터와 같다 (부품 · 색 · 개수)
    await p.goto(`${base}/projects/${id}?tab=instructions`);
    await p.getByRole('heading', { name: /^Step 1/ }).waitFor();
    const rev1 = await p.locator('[data-revision]').first().getAttribute('data-revision');
    const pf = await (await fetch(`${base}/api/revisions/${rev1}/parts.json`, { headers: { cookie: (await p.context().cookies()).map((c) => `${c.name}=${c.value}`).join('; ') } })).json();
    const stepNos = [...new Set(pf.instances.map((i) => i.step).filter((s) => s != null))].sort((a, b) => a - b);
    expect(stepNos.length >= 3, `the E2E model needs several steps, has ${stepNos.length}`);
    const total = stepNos.length;
    const expected = (n) => { const m = new Map(); for (const i of pf.instances) if (i.step === stepNos[n - 1]) { const k = `${pf.parts[i.part].designation}:${i.color}`; m.set(k, (m.get(k) ?? 0) + 1); } return m; };
    const listed = async (q) => { const m = new Map(); for (const row of await q.locator('.lf-stepparts__row').all()) m.set(`${await row.getAttribute('data-part')}:${await row.getAttribute('data-color')}`, Number((await row.locator('.lf-stepparts__qty').innerText()).replace('×', ''))); return m; };
    for (const n of [1, 2, total]) {
      await p.goto(`${base}/projects/${id}?tab=instructions&step=${n}`);
      await p.getByRole('heading', { name: new RegExp(`^Step ${n}`) }).waitFor();
      const got = await listed(p); const want = expected(n);
      expect(JSON.stringify([...got].sort()) === JSON.stringify([...want].sort()), `step ${n} parts list differs from the model: ${JSON.stringify([...got])} vs ${JSON.stringify([...want])}`);
    }
    // 3D 단계: 줄을 가리키면 3D에서 그 부품이 강조된다 (오류 없이 — 모양은 화면 캡처로 본다)
    await p.goto(`${base}/projects/${id}?tab=instructions&step=2`);
    await p.locator('.lf-stage__canvas canvas').waitFor({ timeout: 30000 });
    await p.locator('.lf-stepparts__row').first().hover();
    await p.waitForTimeout(500);
    await shot(p, 'instructions-step2');

    // ── 조립 모드 (데스크톱): Start building → 단계를 넘기면 저장 → 나가도 이어진다
    await p.goto(`${base}/projects/${id}?tab=instructions`);
    await p.getByRole('link', { name: 'Start building' }).click();
    await p.getByRole('main', { name: 'Build mode' }).waitFor({ timeout: 15000 });
    await p.locator('.lf-build .lf-stage__canvas canvas').waitFor({ timeout: 30000 });
    expect(p.url().includes('/build?v=1&step=1'), `build mode URL ${p.url()}`);
    await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');
    expect(await progressNow(p) === 3, 'arrow keys move to step 3');
    await p.waitForTimeout(900); // 저장은 잠깐 모았다가
    await shot(p, 'build-desktop');
    const other = await device(); // 다른 기기: 같은 계정, 새 세션
    await other.q.goto(`${base}/projects/${id}?tab=instructions`);
    await other.q.waitForURL(/step=3/, { timeout: 10000 });
    expect((await other.q.getByTestId('progress-line').innerText()).includes('saved to your account'), 'signed-in progress says saved to the account');
    expect(!(await other.q.getByText('saved on this device').count()), 'signed-in users never see "saved on this device"');
    await other.q.getByRole('link', { name: 'Continue at step 3' }).click();
    await other.q.getByRole('main', { name: 'Build mode' }).waitFor({ timeout: 15000 });
    expect(await progressNow(other.q) === 3, 'build mode resumes at the saved step on another device');
    await other.c.close();

    // ── v2: 같은 모델을 새 버전으로 — v1의 진행은 v2에 쓰이지 않는다
    await p.goto(`${editor}?tab=showcase`);
    await p.setInputFiles('input[name=model]', model);
    await p.getByRole('button', { name: 'Upload' }).click();
    for (let n = 0; n < 40; n++) { await p.goto(editor); if (await p.locator('select[aria-label=Version] option', { hasText: /^v2/ }).count()) break; await p.waitForTimeout(2000); }
    expect(await p.locator('select[aria-label=Version] option', { hasText: /^v2/ }).count(), 'v2 became ready');
    // 작업실: 게시 중 작품의 새 버전은 "Set as current" 뒤 게시해야 방문자에게 간다
    if (process.env.E2E_CREATOR_SPACE !== '0') {
      await p.goto(`${editor}/versions`, { waitUntil: 'networkidle' });
      const setCurrent = p.getByRole('button', { name: 'Set as current' });
      if (await setCurrent.count()) { await setCurrent.first().click(); await p.waitForLoadState('networkidle'); }
      await publishDraft(p, id);
      await p.reload({ waitUntil: 'networkidle' });
      await p.getByText('v2 is shown on the work page').waitFor({ timeout: 10000 });
    }

    // 로그인하지 않은 사람: 이 기기에 버전별로 저장 → 로그인하면 계정으로 옮길지 묻는다
    const anon = await b.newContext({ viewport: { width: 1280, height: 800 } }); const a = ready(await anon.newPage());
    await a.goto(`${base}/projects/${id}/build?v=2&step=1`);
    await a.getByRole('main', { name: 'Build mode' }).waitFor({ timeout: 15000 });
    await a.getByRole('button', { name: 'Next' }).click(); await a.getByRole('button', { name: 'Next' }).click();
    expect(await progressNow(a) === 3, 'signed-out build mode steps');
    const keys = await a.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('lefa:build:')));
    expect(keys.length === 1, `one local entry per revision, got ${keys}`);
    await a.goto(`${base}/projects/${id}/build?v=2`); // 단계 없이 다시 열면 이어서
    expect(await progressNow(a) === 3, 'signed-out resume keeps the step');
    await a.goto(`${base}/projects/${id}?tab=instructions&v=2`);
    await a.waitForURL(/step=3/, { timeout: 10000 });
    expect((await a.getByTestId('progress-line').innerText()).includes('saved on this device'), 'signed-out says saved on this device');
    // 로그인 → 이 기기의 진행을 계정으로
    await a.goto(`${base}/login`); await a.fill('input[name=email]', email); await a.fill('input[name=password]', 'testing-123'); await a.click('button[type=submit]');
    await a.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 });
    await a.goto(`${base}/projects/${id}?tab=instructions&v=2&step=1`);
    const note = a.getByRole('group', { name: 'Progress from this device' });
    await note.waitFor({ timeout: 8000 });
    expect((await note.innerText()).includes('step 3 of'), 'offers the device progress');
    await note.getByRole('button', { name: 'Add to my account' }).click();
    await note.waitFor({ state: 'detached', timeout: 8000 });
    expect(!(await a.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('lefa:build:')))), 'the device entry is gone once it is in the account');
    await anon.close();

    // v2는 따로: v1을 만들던 걸 알리고, 단계는 처음부터가 아니라 v2에 저장된 3단계 (방금 옮긴 것). v1은 그대로 3단계
    const third = await device();
    await third.q.goto(`${base}/projects/${id}?tab=instructions&v=2`);
    await third.q.waitForURL(/step=3/, { timeout: 10000 });
    await third.q.getByRole('group', { name: 'Progress on v1' }).waitFor();
    await third.q.getByRole('link', { name: 'Open v1' }).click();
    await third.q.waitForURL(/v=1/); await third.q.waitForURL(/step=3/);
    await third.q.waitForFunction((r) => document.querySelector('[data-revision]')?.getAttribute('data-revision') === r, rev1, { timeout: 8000 }).catch(() => {});
    const seenRev = await third.q.locator('[data-revision]').first().getAttribute('data-revision');
    expect(seenRev === rev1, `v1 opens with its own revision: ${seenRev} vs ${rev1} at ${third.q.url()}`);
    await third.c.close();

    // ── 단계 이미지: 붙인 단계만 이미지, 나머지는 3D
    await p.goto(`${editor}?tab=showcase&section=model`);
    await p.getByText('More details').click(); // 단계 그림은 "자세히" 안에 있다 (#280부터)
    await p.getByText('Step pictures').click();
    const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'Add a picture to step 2' }).click({ timeout: 10000 })]);
    await chooser.setFiles(photo);
    await p.getByRole('button', { name: 'Replace the picture of step 2' }).waitFor({ timeout: 10000 });
    await p.goto(`${base}/projects/${id}/build?v=2&step=2`);
    await p.locator('.lf-build .lf-stepstage__img').waitFor({ timeout: 10000 });
    await shot(p, 'build-step-image');
    await p.goto(`${base}/projects/${id}/build?v=2&step=3`);
    await p.locator('.lf-build .lf-stage__canvas canvas').waitFor({ timeout: 30000 });
    expect(!(await p.locator('.lf-build .lf-stepstage__img').count()), 'a step without a picture keeps its 3D step');
    await p.goto(`${base}/projects/${id}?tab=instructions&v=2&step=2`);
    await p.locator('.lf-stepstage__img').waitFor({ timeout: 10000 });
    await p.getByRole('button', { name: 'Show 3D' }).click();
    await p.locator('.lf-stage__canvas canvas').waitFor({ timeout: 30000 });

    // ── 설명서 PDF가 있으면 조립 모드에서 PDF로 바꿔 볼 수 있다 (없으면 그 버튼이 없다)
    await p.goto(`${base}/projects/${id}/build?v=2&step=2`);
    await p.getByRole('main', { name: 'Build mode' }).waitFor({ timeout: 15000 });
    expect(!(await p.getByRole('button', { name: 'PDF' }).count()), 'no PDF switch without a PDF');
    const pdf = join(mkdtempSync(join(tmpdir(), 'lefa-pdf-')), 'steps.pdf'); writeFileSync(pdf, '%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
    await p.goto(editor);
    await p.setInputFiles('input[type=file][accept^="application/pdf"]', pdf);
    await p.getByText('Instructions PDF added').first().waitFor({ timeout: 10000 });
    await replacePublished(p);
    await p.goto(`${base}/projects/${id}/build?v=2&step=2`);
    await p.getByRole('button', { name: 'PDF' }).click();
    await p.locator('.lf-build__pdf iframe').waitFor({ timeout: 5000 });
    expect(!(await p.locator('.lf-build__stage').count()), 'the PDF replaces the step view');
    await p.getByRole('button', { name: 'Steps' }).click();
    await p.locator('.lf-build__stage').waitFor({ timeout: 5000 });
    expect(await progressNow(p) === 2, 'back to the same step after the PDF');

    // ── 휴대폰 (390×844): 가로로 넘치지 않고, 누를 곳은 44px 이상, 다시 열면 그 자리
    const phone = await device({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); const m = phone.q;
    await m.goto(`${base}/projects/${id}/build?v=2&step=4`);
    await m.getByRole('main', { name: 'Build mode' }).waitFor({ timeout: 15000 });
    await m.locator('.lf-build .lf-stage__canvas canvas').waitFor({ timeout: 30000 });
    expect((await m.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1, 'build mode scrolls sideways on a phone');
    const small = [];
    for (const sel of ['.lf-build__icon', '.lf-build__btn', '.lf-build__jump select', '.lf-stepparts__row']) for (const el of await m.locator(sel).all()) { const r = await el.boundingBox(); if (r && (r.height < 44 || r.width < 44)) small.push(`${sel} ${Math.round(r.width)}×${Math.round(r.height)}`); }
    expect(!small.length, `tap targets under 44px: ${small.join(', ')}`);
    await m.getByRole('button', { name: 'Next' }).tap();
    expect(await progressNow(m) === 5, 'Next on a phone');
    await m.locator('.lf-build__jump select').selectOption('1');
    expect(await progressNow(m) === 2, 'jump to step');
    await m.getByRole('button', { name: 'Next' }).tap();
    await m.waitForTimeout(900);
    await shot(m, 'build-phone');
    await m.goto(`${base}/projects/${id}/build?v=2`); // 단계 없이 다시: 3단계에서 이어서
    expect(await progressNow(m) === 3, 'phone resumes where it stopped');
    expect((await m.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1, 'resumed build mode scrolls sideways');
    await m.goto(`${base}/projects/${id}?tab=instructions&v=2`);
    await m.waitForURL(/step=3/, { timeout: 10000 });
    expect((await m.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1, 'the Instructions tab scrolls sideways on a phone');
    await shot(m, 'instructions-phone');
    await phone.c.close();
    void total;
  },
};
