// Media Lab 퍼널 이벤트 (W2-1 · E-01 ~ 08 · E-15 · E-18 · N-13): 새 창작자가 프로젝트 하나를 퍼널 끝까지 → 운영자가 Ops › Funnel의 Media Lab 숫자를 본다.
// 운영자(ops@lefa.local, 61-ops-funnel과 같은 계정)가 먼저 7일 숫자를 읽는다 → 새 계정이 내 Media를 연다(media_opened) · New project(들어온 곳 hub) ·
// 사진으로 프로젝트(만들기 · 템플릿 · 파일) · Quick에서 재생(preview_played) · PNG 내보내기(요청 · 성공, 기기 묶음 desktop-chrome) →
// DB에 이벤트가 그대로 · 사유 원문 · 브라우저 정보 원문은 없다 → 운영자 화면에서 여섯 단계가 모두 하나씩 늘었다 · 날/주 표 · 작은 묶음은 이름이 없다 →
// 창작자는 /ops/funnel을 열 수 없다 → axe(다크 · 라이트, 심각 · 치명 0) → 390px 가로 넘침 없음 · 날/주 고르기 44px
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { AxeBuilder } from '@axe-core/playwright';

// 헤드리스 브라우저(HeadlessChrome)는 봇으로 보고 세지 않는다 — 창작자는 보통 Chrome 문자열로
const RUN = Date.now().toString(36);
const UA = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 e2e-media-funnel-${RUN}`;
const STEPS = ['opened', 'created', 'imported', 'previewed', 'requested', 'succeeded'];

export default {
  name: 'a creator drives a Media Lab project through the funnel, and staff see it in Ops › Funnel',
  tags: ['media', 'ops', 'analytics', 'a11y', 'mobile'],
  async run({ b, base, expect, artifacts, ready }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/90-${n}.png`, fullPage: true }); };
    const settle = (page) => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
    const a11y = [];
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const event = (page, kind) => page.waitForResponse((r) => r.url().endsWith('/api/events') && r.request().method() === 'POST' && (r.request().postData() ?? '').includes(`"${kind}"`), { timeout: 15000 });
    const numbers = async (page) => {
      await page.locator('[data-media-step="succeeded"]').waitFor({ timeout: 15000 });
      const out = {};
      for (const k of STEPS) out[k] = Number((await page.locator(`[data-media-step="${k}"] .lf-fw2a-num`).innerText()).replace(/[^\d]/g, ''));
      for (const k of ['requested', 'succeeded', 'failed']) out[`kpi_${k}`] = Number((await page.locator(`[data-kpi="${k}"] .lf-an-kpi__num`).innerText()).replace(/[^\d]/g, ''));
      return out;
    };
    const signIn = async (email, opts = {}) => {
      const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, ...opts }); const q = ready(await ctx.newPage());
      await q.goto(`${base}/login`); await q.fill('input[name=email]', email); await q.fill('input[name=password]', 'lefa-demo-1');
      await Promise.all([q.waitForURL((u) => !u.pathname.startsWith('/login')), q.click('button[type=submit]')]);
      return { ctx, q };
    };

    // 1. 운영자: 지금 7일 숫자 (Media Lab 부분이 사이트 퍼널 아래에 있다)
    const staff = await signIn('ops@lefa.local');
    const s = staff.q;
    await s.goto(`${base}/ops/funnel?days=7`, { waitUntil: 'networkidle' });
    await s.getByRole('heading', { name: 'Media Lab', level: 3, exact: true }).waitFor({ timeout: 15000 });
    expect(await s.getByRole('list', { name: 'Media Lab steps' }).getByRole('listitem').count() === 6, 'the Media Lab funnel does not have six steps');
    expect(await s.getByRole('list', { name: 'Funnel steps' }).getByRole('listitem').count() === 4, 'the site funnel changed');
    const before = await numbers(s);

    // 2. 새 창작자 (e2e-*@lefa.local — 끝나면 e2e:cleanup이 지운다)
    const cookie = randomBytes(24).toString('base64url'); const email = `e2e-mfun-${RUN}@lefa.local`;
    sqlRun(`with u as (insert into users (email, password_hash) values ('${email}', 'x') returning id),
      p as (insert into profiles (user_id, display_name, handle) select id, 'Funnel Maker', 'e2e_mfun_${RUN}' from u returning user_id)
      insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from p`);
    const uid = sqlRun(`select id from users where email = '${email}'`);
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, userAgent: UA });
    await ctx.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: 'dark', url: base }]);
    const q = ready(await ctx.newPage());
    const errors = []; q.on('pageerror', (e) => errors.push(e.message));

    // 3. 내 Media를 연다 → media_opened, New project → media_entry_clicked (hub)
    const opened = event(q, 'media_opened');
    await q.goto(`${base}/studio/media`, { waitUntil: 'networkidle' });
    expect((await opened).status() === 204, 'opening Media Lab was not accepted');
    const entry = event(q, 'media_entry_clicked');
    await q.getByRole('link', { name: 'New project' }).first().click();
    await q.waitForURL((u) => u.pathname === '/studio/media/new');
    expect((await entry).status() === 204, 'the New project click was not accepted');

    // 4. 사진 하나로 새 프로젝트 (Showcase · 9:16 · 10 s) — 만들기 · 템플릿 · 파일은 서버가 남긴다
    const photo = await q.evaluate(async () => {
      const k = document.createElement('canvas'); k.width = 400; k.height = 500; const g = k.getContext('2d'); g.fillStyle = '#2040d0'; g.fillRect(0, 0, 400, 500);
      return Array.from(new Uint8Array(await (await new Promise((r) => k.toBlob(r, 'image/png'))).arrayBuffer()));
    });
    await q.goto(`${base}/studio/media/new?source=photos`);
    await h1(q).filter({ hasText: 'What do you want to start from?' }).waitFor();
    await q.locator('.lf-mwiz__drop input[type=file]').first().setInputFiles({ name: 'blue.png', mimeType: 'image/png', buffer: Buffer.from(photo) });
    await q.getByRole('button', { name: 'Continue' }).click();
    await q.getByRole('radio', { name: /^Showcase/ }).check({ force: true });
    await q.getByRole('button', { name: 'Continue' }).click();
    await h1(q).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    await q.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await q.getByRole('radio', { name: '10 s', exact: true }).check({ force: true });
    await q.getByLabel('Project name').fill(`Funnel ${RUN}`);
    await q.getByRole('button', { name: 'Create project' }).click();
    await q.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/check$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(q.url())[1]; const project = `/studio/media/projects/${id}`;

    // 5. Quick에서 재생 → preview_played (이 프로젝트가 대상)
    await q.goto(`${base}${project}/quick`); await q.getByTestId('quick-preview').waitFor({ timeout: 20000 });
    const played = event(q, 'preview_played');
    await q.getByRole('button', { name: 'Play', exact: true }).click();
    const playReq = await played;
    expect(playReq.status() === 204 && playReq.request().postData().includes(id), 'the preview play was not sent for this project');
    await q.getByRole('button', { name: 'Pause' }).click().catch(() => undefined);

    // 6. PNG 내보내기 → 요청 · 성공 (서버가 작업 상태가 바뀔 때 남긴다)
    await q.goto(`${base}${project}/export?kind=image`); await h1(q).filter({ hasText: 'Export' }).waitFor();
    await q.waitForFunction(() => { const el = document.querySelector('[data-testid=export-checks]'); return !!el && !el.textContent.includes('Checking this browser'); }, null, { timeout: 60000 });
    await q.getByRole('radio', { name: 'PNG' }).click();
    await q.getByTestId('export-start').click();
    await q.waitForURL(new RegExp(`${project}/exports/[0-9a-f-]{36}$`));
    await q.getByTestId('export-status').getByText('Ready').waitFor({ timeout: 300000 });
    const jobId = /exports\/([0-9a-f-]{36})/.exec(q.url())[1];

    // 7. DB: 이 계정의 Media Lab 이벤트 — 순서 · 보충 · 기기 묶음, 원문 없음
    const rows = sqlRun(`select kind || ':' || coalesce(detail, '') || ':' || coalesce(target_kind, '') || ':' || coalesce(client, '') || ':' || coalesce(link_id::text, '') from analytics_events where owner_id = '${uid}' order by id`).split('\n');
    const has = (line) => rows.includes(line);
    for (const line of ['media_opened::::', 'media_entry_clicked:hub:::', 'media_project_created:photos:media_project::', 'template_applied:cinematic_reveal:media_project::', 'asset_imported:image:media_project::',
      'preview_played::media_project:desktop-chrome:', `render_requested:png:media_project:desktop-chrome:${jobId}`, `render_succeeded:png:media_project:desktop-chrome:${jobId}`]) expect(has(line), `missing event ${line} in\n${rows.join('\n')}`);
    expect(!sqlRun(`select count(*) from analytics_events where owner_id = '${uid}' and (coalesce(detail, '') ~* 'mozilla|chrome/|e2e-media-funnel' or coalesce(source, '') ~* 'e2e-media-funnel')`).match(/^[1-9]/), 'an event keeps the raw browser details');
    expect(!errors.length, `page errors: ${errors.join(' | ')}`);
    await shot(q, 'creator-export');

    // 8. 창작자는 Ops › Funnel을 열 수 없다
    await q.goto(`${base}/ops/funnel`);
    await q.getByText('Page not found').first().waitFor({ timeout: 10000 });
    expect(!(await q.getByText('Media Lab steps').count()), 'a creator can open Ops › Funnel');
    await ctx.close();

    // 9. 운영자: 여섯 단계가 모두 하나씩, 내보내기 시작 · 완료도 하나씩 늘었다
    let after = before;
    for (let i = 0; i < 10 && after.succeeded !== before.succeeded + 1; i++) { await s.reload({ waitUntil: 'networkidle' }); after = await numbers(s); }
    for (const k of STEPS) expect(after[k] === before[k] + 1, `${k} went from ${before[k]} to ${after[k]}`);
    expect(after.kpi_requested === before.kpi_requested + 1 && after.kpi_succeeded === before.kpi_succeeded + 1 && after.kpi_failed === before.kpi_failed, `exports went from ${JSON.stringify(before)} to ${JSON.stringify(after)}`);
    await s.getByText(/went on from the step before/).first().waitFor();
    // 기기 · 브라우저 표: 5 미만 묶음은 이름 없이 (desktop-chrome 같은 원래 값은 화면에 없다)
    const media = s.locator('.lf-fw2a');
    expect(!(await media.getByText(/desktop-chrome|phone-|tablet-/).count()), 'a raw device class is shown');
    expect(!(await s.getByText(/NaN|Infinity/).count()), 'the funnel shows NaN');
    // 날 · 주 표: 7일은 날별, Weeks를 고르면 주소에 남고 표 머리가 바뀐다
    await s.getByRole('heading', { name: 'Accounts per day' }).waitFor();
    await s.getByRole('radio', { name: 'Weeks' }).click();
    await s.waitForURL((u) => u.searchParams.get('by') === 'week' && u.searchParams.get('days') === '7');
    await s.getByRole('heading', { name: 'Accounts per week' }).waitFor();
    await s.getByRole('columnheader', { name: 'Week starting' }).waitFor();
    await shot(s, 'staff-media');
    await axe(s, 'dark /ops/funnel media');
    const storageState = await staff.ctx.storageState();
    await staff.ctx.close();

    // 10. 라이트 테마 · 휴대폰 (390px, 날/주 고르기 44px)
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(`${base}/ops/funnel?days=30`, { waitUntil: 'networkidle' }); await l.locator('[data-media-step="succeeded"]').waitFor();
    await axe(l, 'light /ops/funnel media');
    await light.close();
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(`${base}/ops/funnel?days=7`, { waitUntil: 'networkidle' }); await m.locator('[data-media-step="succeeded"]').waitFor();
    await settle(m);
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const small = await m.locator('.lf-fw2a').getByRole('radio').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)).filter((h) => h < 44));
    await shot(m, 'mobile');
    await phone.close();
    expect(over <= 1, `/ops/funnel is ${over}px wider than the phone`);
    expect(!small.length, `Days/Weeks buttons are ${small.join(', ')}px tall on a phone`);
    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
