// Media Lab v2 · W1B (ML-004 · ML-020 · N4.4d · N4.5a · N4.5d · J-02): 사진 · 동영상만으로 MP4까지.
// 새 계정 → 브라우저가 그린 2초 WebM(빨간 바탕에 움직이는 흰 칸) · 초록 로고 PNG · 파란 사진 PNG → 새 프로젝트(영상 하나, 9:16 · 10 s) → 개요 "Add a logo" →
// 개요 "Add files"(진행 막대 → 목록) → 편집기: 모든 장면이 영상(빈 장면 없음) · 스크럽하면 video 요소가 그 시각으로 · Scene 패널 Fit · 자르기 · 멈춤 ·
// Media 서랍 Upload · 안 쓰는 파일 빼기 · Elements(템플릿 로고 · 도형 더하기 · 자리 · 빼기) → Quick "+"(끝에 사진 장면) →
// 스틸 PNG(영상 위에 로고가 오른쪽 위) · 영상(MP4/WebM, 한 장면이 빨갛다) · axe(다크, 심각 · 치명 0)
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { AxeBuilder } from '@axe-core/playwright';
import { readMedia } from '../../apps/api/src/lib/media-files.ts';
import { openExport, startExport } from '../export-panel.mjs';

export default {
  name: 'Media Lab v2 assets after creation: add photos, videos and a logo; video scenes with trim and fit; elements; Quick “+”; a video-only MP4',
  tags: ['media', 'w1b', 'a11y'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/81-${n}.png` }); };
    const a11y = [];
    // 끝없이 도는 자리 표시(갤러리 카드의 pulse)는 기다리지 않는다 — 전환이 끝나기만 보면 된다
    const settle = (page) => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const saved = (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const scrub = (page, f) => page.getByTestId('editor-scrub').evaluate((el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true }));
    }, f);
    const uploaded = (page) => page.getByTestId('asset-upload-progress').waitFor({ state: 'detached', timeout: 60000 });

    // 새 계정 (e2e-*@lefa.local — 끝나면 e2e:cleanup이 지운다)
    const cookie = randomBytes(24).toString('base64url'); const stamp = Date.now();
    sqlRun(`with u as (insert into users (email, password_hash) values ('e2e-w1b-${stamp}@lefa.local', 'x') returning id),
      p as (insert into profiles (user_id, display_name, handle) select id, 'W1B Maker', 'e2e_w1b_${stamp.toString(36)}' from u returning user_id)
      insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from p`);
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: 'dark', url: base }]);
    const q = ready(await ctx.newPage());
    const errors = []; q.on('pageerror', (e) => errors.push(e.message));

    try {
      // 0. 시험 파일을 이 브라우저에서 만든다 (내려받지 않는다)
      await q.goto(`${base}/studio/media`, { waitUntil: 'networkidle' });
      const made = await q.evaluate(async () => {
        const c = document.createElement('canvas'); c.width = 360; c.height = 640; const g = c.getContext('2d');
        const rec = new MediaRecorder(c.captureStream(30), { mimeType: MediaRecorder.isTypeSupported('video/webm;codecs=vp8') ? 'video/webm;codecs=vp8' : 'video/webm' });
        const chunks = []; rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
        const t0 = performance.now(); let on = true;
        const draw = () => { if (!on) return; const t = (performance.now() - t0) / 1000; g.fillStyle = '#d02020'; g.fillRect(0, 0, 360, 640); g.fillStyle = '#ffffff'; g.fillRect((t * 120) % 320, 300, 40, 40); requestAnimationFrame(draw); };
        draw(); rec.start(100); await new Promise((r) => setTimeout(r, 2000)); rec.stop(); await new Promise((r) => { rec.onstop = r; }); on = false;
        const bytes = async (blob) => Array.from(new Uint8Array(await blob.arrayBuffer()));
        const square = async (color) => { const k = document.createElement('canvas'); k.width = k.height = 200; const kg = k.getContext('2d'); kg.fillStyle = color; kg.fillRect(0, 0, 200, 200); return bytes(await new Promise((r) => k.toBlob(r, 'image/png'))); };
        return { webm: await bytes(new Blob(chunks, { type: 'video/webm' })), logo: await square('#20c040'), photo: await square('#2040d0') };
      });
      const webm = (name) => ({ name, mimeType: 'video/webm', buffer: Buffer.from(made.webm) });
      const png = (name, which) => ({ name, mimeType: 'image/png', buffer: Buffer.from(made[which]) });
      expect(made.webm.length > 1000, `the recorded WebM is only ${made.webm.length} bytes`);

      // 1. 새 프로젝트: 동영상 하나 · 9:16 · 10 s → 바로 편집기 → 개요에서 로고
      await q.goto(`${base}/studio/media/new?source=photos`);
      await h1(q).filter({ hasText: 'What do you want to start from?' }).waitFor();
      await q.locator('.lf-mwiz__drop input[type=file]').first().setInputFiles(webm('turn.webm'));
      await q.getByRole('button', { name: 'Continue' }).click();
      await h1(q).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
      expect(await q.getByTestId('wizard-logo').count() === 0, 'the new project screen still asks for a logo'); // 로고는 만든 뒤 개요의 "Add a logo"로
      await q.getByRole('radio', { name: /^9:16/ }).check({ force: true });
      await q.getByRole('radio', { name: '10 s', exact: true }).check({ force: true });
      await q.getByLabel('Project name').fill(`W1B video only ${stamp}`);
      await q.getByRole('button', { name: 'Create project' }).click();
      await q.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/);
      const id = /projects\/([0-9a-f-]{36})/.exec(q.url())[1]; const project = `/studio/media/projects/${id}`;
      await q.goto(`${base}${project}`); await q.getByTestId('project-files').waitFor();
      await q.getByTestId('project-add-logo-input').setInputFiles(png('logo.png', 'logo'));
      await uploaded(q);
      await q.getByTestId('project-files').getByText('logo.png').waitFor();

      // 2. 편집기: 장면이 모두 영상(빈 장면 없음), 스크럽하면 video 요소가 그 시각으로
      await q.goto(`${base}${project}/edit?mode=fine`); await q.getByTestId('editor-preview').waitFor({ timeout: 20000 });
      const kinds = sqlRun(`select string_agg(a.kind, ',') from media_project_assets a where a.project_id = '${id}'`);
      expect(kinds.split(',').sort().join(',') === 'image,video', `files: ${kinds}`);
      const sceneCount = await q.getByTestId('side-scene').count();
      expect(sceneCount === 3 && (await q.getByTestId('side-scene').allInnerTexts()).every((x) => x.includes('Video')), `scenes: ${await q.getByTestId('side-scene').allInnerTexts()}`);
      await q.getByTestId('preview-video').waitFor({ timeout: 15000 });
      await scrub(q, 30);
      await q.waitForFunction(() => { const v = document.querySelector('[data-testid=preview-video]'); return v && Math.abs(v.currentTime - 1) < 0.05 && !v.seeking; }, null, { timeout: 10000 });
      for (const f of [0, 100, 200]) {
        await scrub(q, f);
        await q.waitForFunction((n) => document.querySelector('[data-testid=editor-preview]')?.getAttribute('data-frame') === String(n), f);
        expect(await q.getByTestId('preview-video').count() === 1, `frame ${f} shows no video`);
      }
      // Scene 패널: Fit · 자르기 시작 0.5 s · 멈춤 → 저장
      await scrub(q, 10);
      await q.getByTestId('media-fit').selectOption('fit');
      await q.getByTestId('media-trim-in').fill('0.5');
      await q.getByTestId('media-end').selectOption('hold');
      await saved(q);
      expect(await q.getByTestId('preview-video').evaluate((v) => v.style.objectFit) === 'contain', 'Fit does not show all of the clip');
      await q.waitForFunction(() => { const v = document.querySelector('[data-testid=preview-video]'); return v && Math.abs(v.currentTime - (0.5 + 10 / 30)) < 0.05; }, null, { timeout: 10000 });
      const clip = JSON.parse(sqlRun(`select snapshot->'scenes'->0->'mediaClip' from media_projects where id = '${id}'`));
      expect(clip.fit === 'fit' && clip.inFrame === 15 && clip.end === 'hold' && clip.muted === true, `saved clip: ${JSON.stringify(clip)}`);
      await shot(q, 'editor');

      // 3. 개요: 파일 목록(영상 · 로고) → "Add files" (사진 + 영상 하나 더) — 진행 막대가 보였다 사라지고 목록이 늘어난다
      await q.goto(`${base}${project}`); await q.getByTestId('project-files').waitFor();
      expect(await q.getByTestId('project-file').count() === 2, `the overview lists ${await q.getByTestId('project-file').count()} files`);
      expect((await q.getByTestId('project-files').innerText()).includes('Logo'), 'the logo is not marked in the files list');
      await q.getByTestId('project-add-files-input').setInputFiles([png('blue.png', 'photo'), webm('second.webm')]);
      await uploaded(q);
      await q.waitForFunction(() => document.querySelectorAll('[data-testid=project-file]').length === 4, null, { timeout: 15000 });
      await axe(q, 'dark overview with files'); await shot(q, 'overview');

      await q.goto(`${base}${project}/edit?mode=fine`); await q.getByTestId('editor-preview').waitFor({ timeout: 20000 });
      // 4. Media 서랍: 영상 · 사진이 보이고(로고는 Elements에), Upload로 더하고, 안 쓰는 것은 뺀다
      await q.getByTestId('rail-media').click();
      const assets = q.getByTestId('rail-asset');
      await assets.first().waitFor();
      const n0 = await assets.count();
      expect(n0 === 3 && await q.locator('[data-testid=rail-asset][data-kind=video]').count() === 2, `the Media drawer lists ${n0} files`);
      await q.getByTestId('rail-upload-input').setInputFiles(png('another.png', 'photo'));
      await uploaded(q);
      await q.waitForFunction((n) => document.querySelectorAll('[data-testid=rail-asset]').length === n + 1, n0, { timeout: 15000 });
      await q.getByRole('button', { name: 'Remove another.png from the project' }).click();
      await q.waitForFunction((n) => document.querySelectorAll('[data-testid=rail-asset]').length === n, n0, { timeout: 15000 });
      await axe(q, 'dark editor media drawer');

      // 5. Elements: 템플릿이 마지막 장면에 얹은 로고 + 도형 하나 → 자리 바꾸기 → 빼기
      await q.getByTestId('rail-elements').click();
      await q.getByTestId('elements-drawer').waitFor();
      const rows = q.getByTestId('element-row');
      expect(await rows.count() === 1, `the template logo is missing: ${await rows.count()} elements`);
      await q.getByTestId('elements-add-rect').click();
      await q.waitForFunction(() => document.querySelectorAll('[data-testid=element-row]').length === 2);
      await rows.nth(1).getByTestId('element-position').selectOption('center');
      await axe(q, 'dark editor elements');
      await rows.nth(1).getByTestId('element-remove').click();
      await q.waitForFunction(() => document.querySelectorAll('[data-testid=element-row]').length === 1);
      await saved(q);
      await shot(q, 'elements');

      // 6. Quick "+": 파란 사진을 올리면 끝에 사진 장면이 생긴다 (사진 줄은 Make it yours › Details 안 — D5)
      await q.goto(`${base}${project}/quick`);
      const details81 = q.locator('[data-testid="mi-details"]');
      if ((await details81.locator('[data-testid$="-toggle"]').getAttribute('aria-expanded')) !== 'true') await details81.locator('[data-testid$="-toggle"]').click();
      await q.getByTestId('quick-media').waitFor({ timeout: 20000 });
      const before = await q.locator('[data-testid=quick-media] li[data-kind]').count();
      await q.getByTestId('quick-add-media-input').setInputFiles(png('plus.png', 'photo'));
      await uploaded(q);
      await q.waitForFunction((n) => document.querySelectorAll('[data-testid=quick-media] li[data-kind]').length === n + 1, before, { timeout: 15000 });
      await q.waitForFunction(() => document.querySelector('.lf-mq-save')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
      await q.waitForFunction(() => true);
      const scenes = Number(sqlRun(`select jsonb_array_length(snapshot->'scenes') from media_projects where id = '${id}'`));
      expect(scenes === 4, `Quick “+” made ${scenes} scenes`);
      await axe(q, 'dark quick with media');

      // 7. 스틸 (세 번째 장면): 가운데는 빨간 영상, 오른쪽 위는 초록 로고.
      // 로고는 마지막 장면이 시작할 때 0.3초(9프레임) 페이드로 들어온다 (템플릿이 정한다) — 프레임을 박아 두면 장면이 옮겨질 때 페이드 한가운데를 찍어 초록이 빨강과 섞인다.
      // 그래서 로고 클립의 시작 + 페이드 길이를 프로젝트에서 읽고, 그보다 3프레임 뒤를 찍는다
      const stillFrame = Number(sqlRun(`select (c->>'startFrame')::int + (c->>'fadeInFrames')::int + 3 from media_projects, jsonb_array_elements(snapshot->'tracks') t, jsonb_array_elements(t->'clips') c where id = '${id}' and t->>'id' = 'track-overlay-logo' limit 1`));
      expect(Number.isInteger(stillFrame) && stillFrame > 0, `no logo clip in the project: ${stillFrame}`);
      await openExport(q, base, project, `kind=image&frame=${stillFrame}`);
      const checks = await q.getByTestId('export-checks').innerText();
      expect(checks.includes('All files are here'), `checks: ${checks}`);
      await q.getByRole('radio', { name: 'PNG' }).click();
      await startExport(q);
      await q.getByTestId('export-status').getByText('Ready').waitFor({ timeout: 300000 });
      const px = await q.getByTestId('export-result').evaluate(async (img) => {
        await img.decode(); const c = document.createElement('canvas'); c.width = 108; c.height = 192; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 108, 192);
        const at = (x, y) => Array.from(g.getImageData(Math.round(x * 108), Math.round(y * 192), 1, 1).data.slice(0, 3));
        return { mid: at(0.5, 0.4), logo: at(0.74, 0.175) };
      });
      expect(px.mid[0] > 150 && px.mid[1] < 90, `the middle of the still is not the red video: ${px.mid}`);
      expect(px.logo[1] > 150 && px.logo[0] < 90, `no green logo at the top right: ${px.logo}`);
      await shot(q, 'still');

      // 8. 영상 (1:1 · 720p · 24 fps): 사진 · 영상만으로 만든 파일, 첫 장면이 빨갛다
      await openExport(q, base, project);
      await q.getByTestId('export-panel').getByRole('radio', { name: '1:1' }).click();
      await q.getByRole('radio', { name: '720p' }).click();
      await q.getByRole('radio', { name: '24 fps' }).click();
      await startExport(q);
      await q.getByTestId('export-status').getByText('Ready').waitFor({ timeout: 300000 });
      const [d] = await Promise.all([q.waitForEvent('download', { timeout: 60000 }), q.getByTestId('export-download').click()]);
      const info = readMedia(new Uint8Array(await readFile(await d.path())));
      const dims = info?.format === 'mp4' ? info.video : info;
      expect((info?.format === 'mp4' && info.video?.codec === 'avc1') || (info?.format === 'webm' && /V_VP[89]/.test(info.codec ?? '')), `video: ${JSON.stringify(info)}`);
      expect(dims?.width === 720 && dims?.height === 720, `video ${dims?.width}×${dims?.height}`);
      const red = await q.getByTestId('export-result').evaluate(async (el) => {
        el.muted = true; el.currentTime = 1.2; await new Promise((r) => el.addEventListener('seeked', r, { once: true }));
        const c = document.createElement('canvas'); c.width = 48; c.height = 48; const g = c.getContext('2d'); g.drawImage(el, 0, 0, 48, 48);
        return Array.from(g.getImageData(24, 10, 1, 1).data.slice(0, 3));
      });
      expect(red[0] > 120 && red[1] < 100, `the first scene of the video is not the clip: ${red}`);
      await axe(q, 'dark job ready (video only)');
      await shot(q, 'video');

      expect(a11y.length === 0, `accessibility: ${a11y.join(' ; ')}`);
      expect(errors.length === 0, `page errors: ${errors.join(' | ')}`);
    } finally { await ctx.close(); }
  },
};
