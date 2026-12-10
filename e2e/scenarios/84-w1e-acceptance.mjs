// Media Lab v2 수용 기준 — 아직 main에 합치지 않은 기능의 최종 동작 (PRD 3.1 · 5 · 7, W1-E). run.mjs가 E2E_ACCEPTANCE_FULL=1일 때만 돌린다:
//   E2E_ACCEPTANCE_FULL=1 pnpm e2e:isolated --only 84-w1e-acceptance
// 기대는 기능 브랜치를 합친 뒤의 모습이다 (각 단계 앞의 [ ]가 그 단계가 기다리는 기능):
// 1. [음원 브랜치 — 새 프로젝트가 고른 파일을 지킨다] 새 프로젝트 화면에서 사진 · 동영상을 고르면 "Chosen files"에 남고, 그 파일로 프로젝트가 만들어진다
// 2. [W1-B 동영상 장면] 동영상 하나로 시작한 프로젝트는 그 동영상을 장면에 쓴다(스냅샷 · 미리보기) → 720p MP4를 만들면 빈 화면이 아니다 (J-02 영상 단독)
// 3. [W1-B 만든 뒤 파일 더하기] 개요에서 사진을 더하면 프로젝트 파일 목록에 들어온다 (ML-004 · N4.4d)
// 4. [모델 올리기 브랜치 + 음원 브랜치] 핵심 E2E (J-01): 모델 파일(.ldr) 올리기 → 누락 없음 → 템플릿 → 장면 수정 → 새로 고침(남는다) → 음원 올려 넣기 →
//    MP4 → 바이트로 디코딩(형식 · 크기 · 길이 · 프레임 · 소리 트랙) → 내려받기
// 5. [W1-D 움직임 줄이기] prefers-reduced-motion: reduce에서 Media 화면의 CSS 애니메이션 · 0.1초보다 긴 전환이 없다 (N-10 · ML-030)
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { copyFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readMedia } from '../../apps/api/src/lib/media-files.ts';
import { decode } from '../../apps/api/src/wire.ts';
import { openExport, startExport } from '../export-panel.mjs';

const RUN = Date.now().toString(36);
const root = new URL('../..', import.meta.url).pathname;
/** 2초 440 Hz 사인파 WAV (75와 같은 꼴 — 밖의 파일 없이) */
function sineWav(seconds = 2, rate = 44100) {
  const n = Math.round(seconds * rate); const b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { const v = Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 9000); b.writeInt16LE(v, 44 + i * 4); b.writeInt16LE(v, 46 + i * 4); }
  return b;
}

export default {
  name: 'Media Lab acceptance after the feature merges: wizard keeps files, video-only MP4, add files later, model upload → MP4 with music, reduced motion',
  tags: ['media', 'studio', 'w1e', 'acceptance-full'],
  async run({ b, base, model, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const session = randomBytes(24).toString('base64url'); const stamp = Date.now();
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-w1e-full-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'W1E Full', 'e2e_w1f_${stamp.toString(36)}' from u returning user_id)
      insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(session).digest('hex')}', user_id, now() + interval '1 hour' from pr`);
    const mine = await b.newContext({ viewport: { width: 1440, height: 900 } });
    await mine.addCookies([{ name: 'lefa_session', value: session, url: base }, { name: 'lefa_theme', value: 'dark', url: base }]);
    const p = ready(await mine.newPage());
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const photo = await readFile(join(root, 'apps/worker/seed/photos/01.jpg'));
    const clip = await readFile(join(root, 'apps/api/test/fixtures/media/turn-9x16.mp4'));
    const saved = (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 20000 });
    const settled = (page) => page.waitForFunction(() => { const el = document.querySelector('[data-testid=export-checks]'); return !!el && !el.textContent.includes('Checking this browser'); }, null, { timeout: 60000 });
    const load = async (name, path, params) => decode(await (await fetch(`${base}/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path })}`, { headers: { cookie: `lefa_session=${session}` } })).text()).data;
    const wizard = async (source) => {
      await p.goto(`${base}/studio/media/new`);
      await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
      await p.getByRole('radio', { name: source }).check({ force: true });
    };
    // 사진 · 동영상은 바로 편집기(/edit), 올린 모델 파일은 변환을 보는 파일 확인(/check?auto=1)으로 간다
    const finish = async (title, aspect = /^9:16/) => {
      await p.getByRole('button', { name: 'Continue' }).click();
      await p.getByRole('radio', { name: aspect }).check({ force: true });
      await p.getByRole('radio', { name: '10 s', exact: true }).check({ force: true });
      await p.getByLabel('Project name').fill(title);
      await p.getByRole('button', { name: 'Create project' }).click();
      await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/(edit|check\?auto=1)$/, { timeout: 60000 });
      return /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    };
    const exportVideo = async (project) => {
      await openExport(p, base, project); await settled(p);
      await p.getByRole('radio', { name: '720p' }).click();
      await p.getByRole('radio', { name: '24 fps' }).click();
      const music = p.getByLabel('I own this music or have permission to use it.');
      if (await music.count()) await music.check({ force: true });
      await p.waitForFunction(() => !document.querySelector('[data-testid=export-start]')?.disabled, null, { timeout: 15000 });
      await startExport(p);
      await p.getByTestId('export-status').getByText('Ready').waitFor({ timeout: 300000 });
      const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.getByTestId('export-download').click()]);
      const bytes = new Uint8Array(await readFile(await d.path()));
      const colours = await p.getByTestId('export-result').evaluate(async (el) => {
        el.muted = true; el.currentTime = 1; await new Promise((r) => el.addEventListener('seeked', r, { once: true }));
        const c = document.createElement('canvas'); c.width = 48; c.height = 48; const g = c.getContext('2d'); g.drawImage(el, 0, 0, 48, 48);
        const px = g.getImageData(0, 0, 48, 48).data; const set = new Set(); for (let i = 0; i < px.length; i += 4) set.add(`${px[i] >> 3},${px[i + 1] >> 3},${px[i + 2] >> 3}`); return set.size;
      });
      return { bytes, info: readMedia(bytes), colours };
    };

    // ── 1. [음원 브랜치] 새 프로젝트 화면에서 고른 사진 · 동영상이 남고, 그것으로 만든다
    await wizard(/Photos and videos/);
    await p.locator('section[aria-labelledby="mv2-files"] input[type=file]').setInputFiles([{ name: `desk-${RUN}.jpg`, mimeType: 'image/jpeg', buffer: photo }, { name: `spin-${RUN}.mp4`, mimeType: 'video/mp4', buffer: clip }]);
    const chosen = p.getByRole('list', { name: 'Chosen files' });
    await chosen.getByText(`desk-${RUN}.jpg`).waitFor({ timeout: 10000 });
    await chosen.getByText(`spin-${RUN}.mp4`).waitFor();
    const bothId = await finish(`Both ${RUN}`);
    await p.waitForURL(/\/edit$/); await p.goto(`${base}/studio/media/projects/${bothId}/check`); await h1(p).first().waitFor();
    const bothCheck = await p.locator('main').innerText();
    expect(bothCheck.includes(`desk-${RUN}.jpg`) && bothCheck.includes(`spin-${RUN}.mp4`), `the picked files are not in the project: ${bothCheck.slice(0, 300)}`);

    // ── 2. [W1-B] 동영상 하나로 → 장면이 동영상을 쓴다 → MP4가 빈 화면이 아니다
    await wizard(/Photos and videos/);
    await p.locator('section[aria-labelledby="mv2-files"] input[type=file]').setInputFiles({ name: `only-${RUN}.mp4`, mimeType: 'video/mp4', buffer: clip });
    await p.getByRole('list', { name: 'Chosen files' }).getByText(`only-${RUN}.mp4`).waitFor({ timeout: 10000 });
    const videoId = await finish(`Video only ${RUN}`, /^1:1/);
    const videoProject = `/studio/media/projects/${videoId}`;
    const vs = await load('studio-media-project-edit', `${videoProject}/edit`, { id: videoId });
    const videoAsset = vs.snapshot.assets.find((a) => a.kind === 'video');
    expect(!!videoAsset, `the video is not in the scene graph: ${JSON.stringify(vs.snapshot.assets)}`);
    expect(vs.snapshot.scenes.some((sc) => sc.assetRefs.includes(videoAsset.id)), 'no scene uses the video clip');
    await p.goto(`${base}${videoProject}/edit?mode=fine`); await h1(p).first().waitFor();
    expect(await p.getByText('No photo in this scene').count() === 0, 'the preview shows an empty scene for the video');
    expect(await p.getByTestId('editor-preview').locator('video').count() > 0, 'the preview does not play the video clip');
    const vOut = await exportVideo(videoProject);
    const vi = vOut.info; const vd = vi?.format === 'mp4' ? vi.video : vi;
    expect(vd?.width === 720 && vd?.height === 720 && Math.abs((vi.durationSec ?? 0) - 10) < 0.3, `video-only export: ${JSON.stringify(vi)}`);
    expect(vOut.colours > 20, `the video-only export looks empty (${vOut.colours} colours)`);

    // ── 3. [W1-B] 만든 뒤 개요에서 사진 더하기
    await p.goto(`${base}${videoProject}`); await h1(p).first().waitFor();
    await p.locator('main input[type=file]').first().setInputFiles({ name: `later-${RUN}.jpg`, mimeType: 'image/jpeg', buffer: photo });
    await p.getByText(`later-${RUN}.jpg`).first().waitFor({ timeout: 20000 });
    const after = await load('studio-media-project', videoProject, { id: videoId });
    expect(after.project.assets.some((a) => a.name === `later-${RUN}.jpg` && a.status === 'ready'), 'the added photo is not in the project');

    // ── 4. [모델 올리기 + 음원] 핵심 E2E: 모델 파일 → 누락 없음 → 템플릿 → 수정 → 새로 고침 → 음원 → MP4 → 디코딩 → 내려받기
    const file = join(artifacts, `W1E Model ${RUN}.ldr`); await copyFile(model, file);
    await wizard(/Upload a model/);
    expect(await p.getByText('Coming soon').count() === 0, 'model upload is still “Coming soon”');
    await p.getByTestId('mv2-model-input').setInputFiles(file);
    await p.locator('.lf-mwiz__files').getByText(`W1E Model ${RUN}.ldr`).waitFor();
    const modelId = await finish(`W1E Model ${RUN} · Reel`, /^9:16/);
    const project = `/studio/media/projects/${modelId}`;
    // 변환이 끝나면 알릴 것이 없을 때 저절로 편집기로, 있으면 Continue — 어느 쪽이든 편집기에 닿는다
    const where = await Promise.race([p.waitForURL(new RegExp(`${project}/edit$`), { timeout: 180000 }).then(() => 'edit'), h1(p).filter({ hasText: /Your model is ready, with/ }).waitFor({ timeout: 180000 }).then(() => 'notes')]);
    if (where === 'notes') await p.getByRole('link', { name: 'Continue' }).click();
    await p.waitForURL(new RegExp(`${project}/edit$`));
    await p.goto(`${base}${project}/check`); await h1(p).filter({ hasText: /Your model is ready/ }).waitFor({ timeout: 20000 });
    const found = await p.locator('#mc-found').locator('..').innerText();
    expect(/Model read: [\d,]+ parts/.test(found), `no parts count: ${found}`);
    const ck = await load('studio-media-project-check', `${project}/check`, { id: modelId });
    expect(!ck.project.model?.unmatched?.undrawn, `the uploaded model has missing parts: ${JSON.stringify(ck.project.model?.unmatched)}`);
    // 템플릿(Cinematic Reveal) → 편집기: 장면 하나 더하기 → 저장 → 새로 고쳐도 남는다
    await p.goto(`${base}${project}/edit?mode=fine`); await h1(p).first().waitFor({ timeout: 20000 });
    expect(await p.getByText('Couldn’t load the 3D model').count() === 0, 'the editor could not load the uploaded model');
    await saved(p);
    const n0 = await p.getByTestId('side-scene').count();
    await p.getByRole('button', { name: 'Add scene' }).first().click();
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="side-scene"]').length === n + 1, n0);
    await saved(p);
    await p.reload(); await h1(p).first().waitFor();
    expect(await p.getByTestId('side-scene').count() === n0 + 1, 'the added scene was not kept after a reload');
    // 음원: Audio 패널에서 올리고 재생 헤드에 넣는다 (75와 같은 UI)
    await p.locator('.lf-mle-inspector').getByRole('tab', { name: 'Audio' }).click();
    const audio = p.locator('.lf-mle-inspector').getByTestId('panel-audio'); await audio.waitFor();
    await audio.getByTestId('audio-file').setInputFiles({ name: `w1e-${RUN}.wav`, mimeType: 'audio/wav', buffer: sineWav() });
    const item = audio.getByTestId('audio-file-item').filter({ hasText: `w1e-${RUN}.wav` });
    await item.waitFor({ timeout: 20000 });
    await item.getByTestId('audio-add').click();
    await saved(p);
    const out = await exportVideo(project);
    const mi = out.info;
    expect(mi?.format === 'mp4' && mi.video?.codec === 'avc1', `core export is not an H.264 MP4: ${JSON.stringify(mi)}`);
    expect(mi.video.width === 720 && mi.video.height === 1280 && mi.video.frames === Math.round(mi.durationSec * 24), `core export size/frames: ${JSON.stringify(mi.video)} · ${mi.durationSec} s`);
    expect(!!mi.audio && /^(mp4a|Opus)$/.test(mi.audio.codec), `core export has no audio track: ${JSON.stringify(mi.audio)}`);
    expect(out.colours > 20, `core export frame looks empty (${out.colours} colours)`);

    // ── 5. [W1-D] 움직임 줄이기: Media 화면에 CSS 애니메이션이 없고, 전환은 0.1초 안
    const calm = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await calm.addCookies([{ name: 'lefa_session', value: session, url: base }]);
    const c = ready(await calm.newPage());
    const moving = [];
    for (const path of ['/tools/media', '/studio/media', '/studio/media/new', project, `${project}/check`, `${project}/edit`, `${project}/quick`, `${project}/export`, `${project}/exports`]) {
      await c.goto(`${base}${path}`, { waitUntil: 'networkidle' }); await h1(c).first().waitFor();
      const found = await c.evaluate(() => {
        const sec = (v) => Math.max(...v.split(',').map((x) => (x.trim().endsWith('ms') ? parseFloat(x) / 1000 : parseFloat(x) || 0)));
        const out = [];
        for (const el of document.querySelectorAll('main *, .lf-mle *, [class*="lf-m"]')) {
          const s = getComputedStyle(el);
          if (s.animationName !== 'none' && sec(s.animationDuration) > 0.01) out.push(`animation ${s.animationName} on .${String(el.className).split(' ')[0]}`);
          if (sec(s.transitionDuration) > 0.1) out.push(`transition ${s.transitionDuration} on .${String(el.className).split(' ')[0]}`);
        }
        return [...new Set(out)].slice(0, 4);
      });
      if (found.length) moving.push(`${path.replace(modelId, ':id')}: ${found.join(', ')}`);
    }
    await calm.close();
    expect(!moving.length, `reduced motion still moves:\n${moving.join('\n')}`);
    await mine.close();
  },
};
