// W2D · Ops › Media (IA-22 · N-13 · S-1): 운영자(ops@lefa.local)가 Ops 탭의 Media를 연다 → @핸들 · 상태 · 오류 코드로 거른다 →
// 소식이 끊긴(stuck) 작업을 끊김으로, 만드는 중인 작업을 취소한다(확인 창 · DB 상태 · 감사 로그) → 실패한 작업 하나를 열면 오류 코드 · 문장은 보이고 장면 · 글자 · 이름은 없다 →
// 사용량 · 모델 올리기 보기 → 창작자가 파일 확인 화면에서 기다리는 변환을 Cancel(큐 줄은 failed, 버전은 cancelled, 패키지 없음) →
// 일반 회원은 404 → axe(다크 · 라이트, 심각 · 치명 0) → 휴대폰 390px에서 가로로 넘치지 않고 누르는 것은 44px.
// 렌더는 브라우저가 하므로 서버의 "만드는 중 · 멈춘" 작업과 변환 대기 줄은 SQL로 만든다 — 변환 대기 줄은 run_after를 하루 뒤로 두어 워커가 집지 않는다(취소 경로를 큐 상태로 본다)
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';

const RUN = Date.now().toString(36);
export default {
  name: 'staff filter Media Lab jobs in Ops › Media, cancel and interrupt them, read usage; a creator cancels a waiting model conversion',
  tags: ['ops', 'media', 'a11y', 'mobile'],
  async run({ p, b, base, email, expect, ready, artifacts }) {
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/93-${n}.png`, fullPage: true }); };
    const a11y = [];
    const axe = async (page, label) => {
      // 끝이 있는 움직임(창이 떠오르는 것)만 기다린다 — 변환 대기의 도는 표시는 끝나지 않는다
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity));
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const signIn = async (who, opts = {}) => {
      const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, ...opts }); const q = ready(await ctx.newPage());
      await q.goto(`${base}/login`); await q.fill('input[name=email]', who); await q.fill('input[name=password]', 'lefa-demo-1');
      await Promise.all([q.waitForURL((u) => !u.pathname.startsWith('/login')), q.click('button[type=submit]')]);
      return { ctx, q };
    };
    const v2 = process.env.E2E_MEDIA_V2 !== '0';

    // 0. 창작자(E2E 계정)의 작업 셋 — 만드는 중(소식 살아 있음) · 멈춤(10분 전 소식) · 실패(메모리) — 과 Media Lab에 올린, 변환을 기다리는 모델 하나
    const userId = sql(`select id from users where email = '${email}'`);
    const handle = sql(`select handle from profiles where user_id = '${userId}'`);
    expect(userId && handle, 'the E2E account has no handle');
    // 앞 시나리오가 남긴 만드는 중인 작업은 정리한다 (이 시나리오의 줄만 보게)
    sql(`update media_jobs set status = 'cancelled', finished_at = now() where user_id = '${userId}' and status = 'rendering'`);
    const ins = (v) => sql(`insert into media_jobs (user_id, kind, format, aspect, token_hash, ${Object.keys(v).join(', ')}) values ('${userId}', 'video', 'mp4', '9:16', 'e2e-93-${RUN}-${Math.random().toString(36).slice(2)}', ${Object.values(v).join(', ')}) returning id`);
    const live = ins({ status: "'rendering'", progress: 35, heartbeat_at: "now() + interval '1 hour'" });
    const stuck = ins({ status: "'rendering'", progress: 12, heartbeat_at: "now() - interval '10 minutes'", created_at: "now() - interval '11 minutes'" });
    const failed = ins({ status: "'failed'", error: `'RENDER_OOM: e2e-93-${RUN} Stopped at frame 41 of 600.'`, finished_at: 'now()', settings: `'{"v2":{"quality":"1080p","fps":30,"frames":600,"seconds":20,"projectRevision":2,"frame":null}}'` });
    let mp = null; let rev = null;
    if (v2) {
      const work = sql(`insert into projects (owner_id, slug, title, status, visibility, kind, permissions, origin) values ('${userId}', 'e2e-93-${RUN}', 'E2E Waiting ${RUN}', 'draft', 'private', 'showcase', '{"viewModel":"everyone","viewParts":"everyone","sourceFile":"not_shared","allowDownloads":false,"allowComments":true,"allow3dComments":true,"license":"All rights reserved"}', 'media_lab') returning id`);
      rev = sql(`insert into revisions (project_id, number, source, source_file_key, source_file_name, status, progress) values ('${work}', 1, 'web_upload', 'sources/${work}/e2e/model.ldr', 'waiting-${RUN}.ldr', 'uploaded', '{"stage":"parse","pct":0,"at":"${new Date().toISOString()}"}') returning id`);
      sql(`insert into jobs (kind, payload, run_after) values ('convert_revision', '{"revisionId":"${rev}","makeCurrent":true}', now() + interval '1 day')`);
      mp = sql(`insert into media_projects (owner_id, title, source_kind, model_revision_id, mode) values ('${userId}', 'E2E Secret Title ${RUN}', 'upload', '${rev}', 'quick') returning id`);
      sql(`insert into media_project_assets (project_id, kind, name, bytes, revision_id, status, meta) values ('${mp}', 'model', 'E2E Secret File ${RUN}', 4096, '${rev}', 'pending', '{"from":"upload","fileName":"waiting-${RUN}.ldr","version":1}')`);
    }

    // 1. 운영자: Ops 탭의 Media → @핸들로 거르기
    const staff = await signIn('ops@lefa.local');
    const s = staff.q;
    await s.goto(`${base}/ops/reports`, { waitUntil: 'networkidle' });
    await s.getByRole('navigation', { name: 'Ops' }).getByRole('link', { name: 'Media Lab' }).click();
    await s.waitForURL((u) => u.pathname === '/ops/media');
    await s.getByRole('heading', { name: 'Media Lab', level: 2 }).waitFor({ timeout: 10000 });
    expect(await s.getByRole('navigation', { name: 'Ops' }).getByRole('link', { name: 'Media Lab' }).getAttribute('aria-current') === 'page', 'the Media tab is not marked current');
    await s.getByRole('searchbox', { name: 'Search @handle' }).fill(`@${handle}`);
    await s.getByRole('searchbox', { name: 'Search @handle' }).press('Enter');
    await s.waitForURL((u) => u.searchParams.get('q') === `@${handle}`);
    const row = (id) => s.locator(`tr[data-job="${id}"]`);
    for (const id of [live, stuck, failed]) await row(id).waitFor();
    expect(await row(stuck).getAttribute('data-state') === 'stuck', 'the stuck job is not shown as stuck');
    expect(await row(live).getAttribute('data-state') === 'rendering', 'the live job is not shown as rendering');
    expect(!(await s.getByText(email).count()), 'an email address is shown');
    await axe(s, 'dark /ops/media');
    await shot(s, 'jobs');

    // 2. Stuck만 → 끊김으로 표시 (확인 창, 감사 로그)
    await s.getByLabel('Status').selectOption('stuck');
    await s.waitForURL((u) => u.searchParams.get('status') === 'stuck' && u.searchParams.get('q') === `@${handle}`);
    // 주소가 바뀐 뒤에도 새 목록이 그려지기 전까지는 앞 목록이 남아 있다 — 살아 있는 작업 줄이 빠지기를 기다린다
    await row(stuck).waitFor(); await row(live).waitFor({ state: 'detached', timeout: 10000 }).catch(() => undefined);
    expect(await row(live).count() === 0, 'the stuck filter shows a live job');
    await row(stuck).getByRole('button', { name: /^Mark interrupted/ }).click();
    const dlg = s.getByRole('dialog');
    await dlg.getByText('Its browser stopped checking in').waitFor();
    await dlg.getByText('This goes to the audit log with your name.').waitFor();
    await axe(s, 'dark /ops/media interrupt dialog');
    await dlg.getByRole('button', { name: 'Mark interrupted' }).click();
    await dlg.waitFor({ state: 'detached' });
    await s.getByText('Marked interrupted').first().waitFor();
    expect(sql(`select status from media_jobs where id = '${stuck}'`) === 'interrupted', 'the stuck job was not interrupted');

    // 3. Rendering → 취소 ("Keep it"은 아무것도 바꾸지 않는다)
    await s.getByLabel('Status').selectOption('rendering');
    await s.waitForURL((u) => u.searchParams.get('status') === 'rendering');
    await row(live).waitFor();
    await row(live).getByRole('button', { name: /^Cancel job/ }).click();
    await s.getByRole('dialog').getByRole('button', { name: 'Keep it' }).click();
    expect(sql(`select status from media_jobs where id = '${live}'`) === 'rendering', '“Keep it” cancelled the job');
    await row(live).getByRole('button', { name: /^Cancel job/ }).click();
    await s.getByRole('dialog').getByRole('button', { name: 'Cancel job' }).click();
    await s.getByText('Job cancelled').first().waitFor();
    await s.getByText('No jobs match these filters').waitFor();
    expect(sql(`select status from media_jobs where id = '${live}'`) === 'cancelled', 'the live job was not cancelled');
    expect(sql(`select count(*) from audit_log where target_id in ('${live}', '${stuck}') and action like 'media.job.%'`) === '2', 'the two actions are not in the audit log once each');

    // 4. 오류 코드로 거르기 → 실패한 작업 하나 (코드 · 문장, 장면 · 글자 · 이름은 없다)
    await s.goto(`${base}/ops/media?q=${encodeURIComponent(`@${handle}`)}`, { waitUntil: 'networkidle' });
    await s.getByLabel('Error code').selectOption('RENDER_OOM');
    await s.waitForURL((u) => u.searchParams.get('code') === 'RENDER_OOM');
    await row(failed).waitFor();
    // 필터가 끝나 목록이 다시 그려질 때까지 기다린 뒤에 센다 (그 전에는 앞 화면의 다른 상태 줄이 남아 있다)
    await s.waitForFunction(() => { const all = document.querySelectorAll('tr[data-job]').length; return all >= 1 && document.querySelectorAll('tr[data-job][data-state="failed"]').length === all; }, null, { timeout: 10000 }).catch(() => {});
    expect(await s.locator('tr[data-job]').count() >= 1 && await s.locator('tr[data-job][data-state="failed"]').count() === await s.locator('tr[data-job]').count(), 'the error filter shows other states');
    await row(failed).getByRole('link').click();
    await s.waitForURL((u) => u.pathname === `/ops/media/jobs/${failed}`);
    await s.getByTestId('mw2d-error').getByText('RENDER_OOM', { exact: true }).waitFor();
    await s.getByText(`e2e-93-${RUN} Stopped at frame 41 of 600.`, { exact: false }).waitFor();
    await s.getByText('Not recorded').waitFor();
    expect(!(await s.getByRole('button', { name: /Cancel job|Mark interrupted/ }).count()), 'a finished job offers actions');
    await axe(s, 'dark /ops/media/jobs/:id');
    await shot(s, 'job');

    // 5. 모델 올리기 · 사용량
    if (v2) {
      await s.goto(`${base}/ops/media?view=uploads&q=${encodeURIComponent(`@${handle}`)}`, { waitUntil: 'networkidle' });
      const up = s.locator(`tr[data-upload="${rev}"]`);
      await up.waitFor();
      expect(await up.getAttribute('data-state') === 'waiting', 'the waiting upload is not shown as waiting');
      await up.getByText('In the queue').waitFor();
      expect(!(await s.getByText(`E2E Secret`).count()), 'a project or file name is shown');
      await s.goto(`${base}/ops/media?view=projects&q=${encodeURIComponent(`@${handle}`)}`, { waitUntil: 'networkidle' });
      await s.locator(`tr[data-project="${mp}"]`).waitFor();
      expect(!(await s.getByText(`E2E Secret`).count()), 'a project or file name is shown in projects');
      await axe(s, 'dark /ops/media?view=projects');
    }
    await s.getByRole('navigation', { name: 'Media views' }).getByRole('link', { name: 'Usage' }).click();
    await s.waitForURL((u) => u.searchParams.get('view') === 'usage');
    await s.getByRole('heading', { name: 'Failures by error code' }).waitFor();
    await s.getByRole('list', { name: 'Failures by error code' }).getByText('RENDER_OOM').waitFor();
    await s.getByText(/^Exact numbers\./).waitFor();
    expect(!(await s.getByText(/NaN|Infinity/).count()), 'usage shows NaN');
    await s.getByRole('radio', { name: '7 days' }).click();
    await s.waitForURL((u) => u.searchParams.get('days') === '7');
    await s.getByRole('heading', { name: 'Render time' }).waitFor();
    await axe(s, 'dark /ops/media?view=usage');
    await shot(s, 'usage');
    await s.goto(`${base}/ops/audit?action=media`, { waitUntil: 'networkidle' });
    await s.getByText('media.job.cancel').first().waitFor();
    const storageState = await staff.ctx.storageState();
    await staff.ctx.close();

    // 6. 창작자: 파일 확인 화면에서 기다리는 변환을 Cancel → Keep going은 그대로 · Cancel conversion은 멈춘다 (큐 줄 failed, 버전 cancelled, 패키지 없음)
    if (v2) {
      await p.goto(`${base}/studio/media/projects/${mp}/check`, { waitUntil: 'networkidle' });
      await p.getByRole('heading', { name: 'Getting your model ready', level: 1 }).waitFor();
      await p.getByText('Waiting to start').waitFor();
      await p.getByRole('button', { name: 'Cancel', exact: true }).click();
      const c = p.getByRole('dialog');
      await c.getByText('Stop reading this file?').waitFor();
      await axe(p, 'dark check cancel dialog');
      await c.getByRole('button', { name: 'Keep going' }).click();
      expect(sql(`select status from revisions where id = '${rev}'`) === 'uploaded', '“Keep going” cancelled the conversion');
      await p.getByRole('button', { name: 'Cancel', exact: true }).click();
      await p.getByRole('dialog').getByRole('button', { name: 'Cancel conversion' }).click();
      await p.getByRole('heading', { name: 'You cancelled reading this file', level: 1 }).waitFor({ timeout: 10000 });
      await p.getByText('Reading the file was cancelled').waitFor();
      await p.getByRole('link', { name: 'Try another file' }).waitFor();
      expect(sql(`select status || ':' || (failure->>'step') || ':' || coalesce(package_key, '-') from revisions where id = '${rev}'`) === 'failed:cancelled:-', 'the version is not cancelled');
      expect(sql(`select status || ':' || coalesce(error, '') from jobs where kind = 'convert_revision' and payload->>'revisionId' = '${rev}'`) === 'failed:cancelled', 'the queue row was not taken off');
      await axe(p, 'dark check cancelled');
      await shot(p, 'check-cancelled');
    }

    // 7. 일반 회원(이 창작자): 같은 주소 · 액션은 404
    await p.goto(`${base}/ops/media`);
    await p.getByText('Page not found').first().waitFor({ timeout: 10000 });
    expect(!(await p.getByText('Staff only').count()), 'a member can open Ops › Media');
    const api = await p.request.get(`${base}/api/load/ops-media?__p=%7B%7D&__path=%2Fops%2Fmedia&view=usage`);
    expect((await api.text()).includes('notFound') && !(await api.text()).includes('freeLimit'), 'the API gives a member the usage');

    // 8. 라이트 테마 · 휴대폰 (390px, 누르는 것 44px)
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(`${base}/ops/media?q=${encodeURIComponent(`@${handle}`)}&days=all`, { waitUntil: 'networkidle' }); await l.locator(`tr[data-job="${failed}"]`).waitFor();
    await axe(l, 'light /ops/media');
    await l.goto(`${base}/ops/media?view=usage`, { waitUntil: 'networkidle' }); await l.getByRole('heading', { name: 'Render time' }).waitFor();
    await axe(l, 'light /ops/media?view=usage');
    await l.goto(`${base}/ops/media/jobs/${failed}`, { waitUntil: 'networkidle' }); await l.getByTestId('mw2d-error').waitFor();
    await axe(l, 'light /ops/media/jobs/:id');
    await light.close();
    if (v2) {
      await p.context().addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
      await p.goto(`${base}/studio/media/projects/${mp}/check`, { waitUntil: 'networkidle' }); await p.getByText('Reading the file was cancelled').waitFor();
      await axe(p, 'light check cancelled');
      await p.context().clearCookies({ name: 'lefa_theme' });
    }
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    const fits = async (label) => { const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); expect(over <= 1, `${label} is ${over}px wider than the phone`); };
    const small = async (label, loc) => {
      for (const el of await loc.all()) { const box = await el.boundingBox(); if (box && box.height < 44) a11y.push(`${label}: a ${Math.round(box.height)}px target (${(await el.innerText()).slice(0, 30)})`); }
    };
    const back = ins({ status: "'rendering'", heartbeat_at: "now() - interval '10 minutes'" }); // 휴대폰에서 단추 크기를 볼 줄
    await m.goto(`${base}/ops/media?q=${encodeURIComponent(`@${handle}`)}`, { waitUntil: 'networkidle' }); await m.locator(`tr[data-job="${back}"]`).waitFor();
    await fits('/ops/media'); await small('/ops/media', m.locator('.lf-mw2d-views a, .lf-mw2d-act, .lf-mw2d-filters select'));
    await shot(m, 'mobile');
    await m.goto(`${base}/ops/media?view=usage`, { waitUntil: 'networkidle' }); await m.getByRole('heading', { name: 'Render time' }).waitFor();
    await fits('/ops/media?view=usage');
    await m.goto(`${base}/ops/media/jobs/${back}`, { waitUntil: 'networkidle' }); await m.getByRole('heading', { name: /^Job / }).waitFor();
    await fits('/ops/media/jobs/:id'); await small('/ops/media/jobs/:id', m.locator('.lf-mw2d-act'));
    await axe(m, 'phone /ops/media/jobs/:id');
    await phone.close();
    sql(`update media_jobs set status = 'cancelled', finished_at = now() where id = '${back}'`);
    if (v2) {
      const cp = await b.newContext({ storageState: await p.context().storageState(), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const cm = ready(await cp.newPage());
      await cm.goto(`${base}/studio/media/projects/${mp}/check`, { waitUntil: 'networkidle' }); await cm.getByText('Reading the file was cancelled').waitFor();
      const over = await cm.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over <= 1, `the check page is ${over}px wider than the phone`);
      await cp.close();
    }
    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
