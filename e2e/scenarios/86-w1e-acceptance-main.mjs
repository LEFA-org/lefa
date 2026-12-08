// Media Lab v2 수용 기준 중 지금 main에서 끝까지 되는데 E2E가 없던 것 (PRD 3.1 · 5 · 7, W1-E):
// 1. 입력 손상 (J-05 · ML-004): 사진인 척하는 글 파일 · 머리만 남은 JPEG은 새 프로젝트에서 사유와 함께 실패로 남고, 전부 그렇다면 프로젝트를 만들지 않는다
// 2. XSS (PRD 5 업로드 · 안전한 표시): 프로젝트 이름 · 파일 이름 · 장면 글자에 넣은 HTML은 어느 Media 화면에서도 글자 그대로 — 스크립트가 돌지 않는다
// 3. 사진만으로 MP4까지 (J-02 · ML-004 "사진 · 영상만으로 제작" 중 사진): 받은 파일을 바이트로 — 형식 · 크기 · 길이 · 프레임 수 · 빈 화면 아님
// 4. 링크 만료 (J-05 · IA 7 "링크 만료"): 내보내는 중에 파일 주소가 404면 실패 화면이 원인(“no longer available”)과 Try again을 보이고, 다시 하면 된다
// 4b. 인코딩 미지원 (J-05): 영상 인코더가 없는 브라우저는 시작 전에 막고 스틸 이미지로 돌린다
// 5. 네트워크 끊김 · 탭 닫힘 (J-05 · N-06 · ML-024): 오프라인에서 한 편집은 "Couldn’t save"로 이 기기에 남고, 탭을 닫았다 다시 열면 되살리기를 묻는다 → 되살리면 저장된다
// 동영상 클립 장면 · 모델 올리기 · 음원은 84-w1e-acceptance(E2E_ACCEPTANCE_FULL=1)
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readMedia } from '../../apps/api/src/lib/media-files.ts';
import { decode, encode } from '../../apps/api/src/wire.ts';

const RUN = Date.now().toString(36);
const root = new URL('../..', import.meta.url).pathname;
const XSS = '<img src=x onerror="window.__xss=(window.__xss||0)+1">';

export default {
  name: 'Media Lab acceptance on main: corrupt uploads, HTML stays text, photos-only MP4, expired file link, offline edits restored',
  tags: ['media', 'studio', 'w1e'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return; // 꺼진 모습은 65가 본다
    // 이 시나리오만의 새 계정 (앞 시나리오가 E2E 계정의 이번 달 영상 한도를 쓴다) — e2e-*@lefa.local이라 끝나면 e2e:cleanup이 지운다
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const session = randomBytes(24).toString('base64url'); const stamp = Date.now();
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-w1e-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'W1E Tester', 'e2e_w1e_${stamp.toString(36)}' from u returning user_id)
      insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(session).digest('hex')}', user_id, now() + interval '1 hour' from pr`);
    const mine = await b.newContext({ viewport: { width: 1440, height: 900 } });
    await mine.addCookies([{ name: 'lefa_session', value: session, url: base }, { name: 'lefa_theme', value: 'dark', url: base }]);
    const p = ready(await mine.newPage());
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const photo = await readFile(join(root, 'apps/worker/seed/photos/00.jpg'));
    const noScript = async (page, where) => {
      const r = await page.evaluate(() => ({ ran: window.__xss ?? 0, injected: document.querySelectorAll('img[src="x"]').length }));
      expect(r.ran === 0 && r.injected === 0, `${where}: HTML from a name or text ran (${JSON.stringify(r)})`);
    };
    const settled = (page) => page.waitForFunction(() => { const el = document.querySelector('[data-testid=export-checks]'); return !!el && !el.textContent.includes('Checking this browser'); }, null, { timeout: 60000 });
    const rpc = async (mod, fn, args) => {
      const cookie = (await p.context().cookies(base)).map((c) => `${c.name}=${c.value}`).join('; ');
      const r = await fetch(`${base}/api/rpc/${mod}/${fn}`, { method: 'POST', body: encode(args), headers: { cookie, 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
      return decode(await r.text()).data;
    };
    const load = async (name, path, params) => {
      const cookie = (await p.context().cookies(base)).map((c) => `${c.name}=${c.value}`).join('; ');
      const r = await fetch(`${base}/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path })}`, { headers: { cookie } });
      return decode(await r.text()).data;
    };
    // 사진 · 동영상으로 새 프로젝트: 화면의 파일 고르기와 같은 요청(createMediaProject + 'files')을 보낸다.
    // 지금 main의 새 프로젝트 화면은 고른 파일을 잃는다(NewProject.tsx addFiles — 음원 브랜치가 고친다) → 화면으로 고르는 길은 84가 본다
    const toPhotos = async (files, title) => {
      const cookie = (await p.context().cookies(base)).map((c) => `${c.name}=${c.value}`).join('; ');
      const body = new FormData();
      body.set('__args', encode([{ source: 'photos', purpose: 'showcase', aspect: '1:1', duration: 10, title }, { __form: 0 }]));
      for (const f of files) body.append('__0:files', new File([f.buffer], f.name, { type: f.mimeType }));
      const r = await fetch(`${base}/api/rpc/media-projects/createMediaProject`, { method: 'POST', body, headers: { cookie, 'x-lefa-rpc': '1' } });
      return decode(await r.text()).data;
    };

    // ── 1. 입력 손상: 전부 망가진 파일이면 만들지 않고 이유를 말한다
    const before = Number(sqlRun(`select count(*) from media_projects where owner_id = (select user_id from sessions where id = '${createHash('sha256').update(session).digest('hex')}')`));
    const none = await toPhotos([{ name: 'notes.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('this is a text file, not a photo') }], `Broken ${RUN}`);
    expect(none?.code === 'INVALID_FORMAT' && /isn’t a JPEG, PNG, WebP or GIF image/.test(none.error), `all-broken upload: ${JSON.stringify(none)}`);
    expect(Number(sqlRun(`select count(*) from media_projects where owner_id = (select user_id from sessions where id = '${createHash('sha256').update(session).digest('hex')}')`)) === before, 'a broken upload left a project behind');

    // 좋은 사진 + 망가진 파일 둘 (글 · HTML 이름) → 프로젝트는 만들고 확인 화면에 실패한 파일과 이유
    const title = `${XSS} Photos ${RUN}`;
    const badName = `${XSS}.png`;
    const made = await toPhotos([
      { name: 'desk.jpg', mimeType: 'image/jpeg', buffer: photo },
      { name: badName, mimeType: 'image/png', buffer: Buffer.from('<html>not a png</html>') },
      { name: 'cut.jpg', mimeType: 'image/jpeg', buffer: photo.subarray(0, 12) },
    ], title);
    expect(made?.ok && made.warnings.length === 2, `photos with two broken files: ${JSON.stringify(made)}`);
    const id = made.id;
    const project = `/studio/media/projects/${id}`;
    await p.goto(`${base}${project}/check`); await h1(p).first().waitFor();
    const check = await p.locator('main').innerText();
    expect(check.includes('desk.jpg'), 'the good photo is not on the check screen');
    expect(check.includes(badName) && check.includes('cut.jpg'), `the broken files are not listed with the project: ${check.slice(0, 400)}`);
    expect((check.match(/isn’t a JPEG, PNG, WebP or GIF image/g) ?? []).length >= 2, `no reason for the broken files: ${check.slice(0, 400)}`);
    await noScript(p, 'check');

    // ── 2. HTML은 글자 그대로: 목록 · 개요 · 확인 · 편집기 · Quick · Export (+ 장면 글자)
    const snap = await load('studio-media-project-edit', `${project}/edit`, { id });
    const clip = snap.snapshot.tracks.flatMap((t) => t.clips).find((c) => c.text);
    expect(!!clip, 'the template has no text clip to edit');
    clip.text.content = `${XSS} caption`;
    expect((await rpc('media-project-save', 'saveMediaProjectSnapshot', [id, snap.snapshot, snap.revision]))?.ok, 'saving the text did not work');
    for (const path of ['/studio/media', project, `${project}/check`, `${project}/edit`, `${project}/quick`, `${project}/export`]) {
      await p.goto(`${base}${path}`, { waitUntil: 'networkidle' }); await h1(p).first().waitFor();
      if (path.endsWith('/export')) await settled(p);
      await noScript(p, path);
      expect((await p.locator('body').innerText()).includes(XSS), `${path}: the name is not shown as plain text`);
    }
    // 편집기 미리보기의 글자 상자: 첫 장면의 글자가 보이는 프레임으로
    await p.goto(`${base}${project}/edit?mode=fine`); await h1(p).first().waitFor();
    await p.getByTestId('editor-scrub').evaluate((el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); }, clip.startFrame + Math.min(clip.durationFrames - 1, clip.fadeInFrames + 2));
    // 글자 상자는 줄을 나누고 넘치면 줄여 그린다 — 공백을 빼고 앞부분이 글자로 보이는지
    await p.waitForFunction(() => document.querySelector('[data-testid=editor-preview]')?.textContent?.replace(/\s+/g, '').includes('<imgsrc=x'), null, { timeout: 10000 });
    await noScript(p, 'editor preview');

    // ── 3. 사진만으로 MP4 (1:1 · 720p · 24 fps · 10 s)
    await p.goto(`${base}${project}/export`); await h1(p).filter({ hasText: 'Export' }).waitFor(); await settled(p);
    const checks = await p.getByTestId('export-checks').innerText();
    // 망가진 두 파일은 장면이 쓰지 않으므로 막지 않는다
    expect(!(await p.getByTestId('export-start').isDisabled()), `broken unused files block the export: ${checks}`);
    await p.getByRole('radio', { name: '720p' }).click();
    await p.getByRole('radio', { name: '24 fps' }).click();
    await p.getByTestId('export-start').click();
    await p.waitForURL(new RegExp(`${project}/exports/[0-9a-f-]{36}$`));
    await p.getByTestId('export-status').getByText('Ready').waitFor({ timeout: 300000 });
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.getByTestId('export-download').click()]);
    const bytes = new Uint8Array(await readFile(await d.path()));
    const v = readMedia(bytes); const dims = v?.format === 'mp4' ? v.video : v;
    expect((v?.format === 'mp4' && v.video?.codec === 'avc1') || (v?.format === 'webm' && /V_VP[89]/.test(v.codec ?? '')), `photos-only video: ${JSON.stringify(v)}`);
    expect(dims?.width === 720 && dims?.height === 720 && bytes.length > 10000, `photos-only video is ${dims?.width}×${dims?.height}, ${bytes.length} bytes`);
    expect(Math.abs((v.durationSec ?? 0) - 10) < 0.3, `photos-only video length ${v.durationSec}`);
    if (v.format === 'mp4') expect(v.video.frames === 240, `photos-only MP4 frames: ${v.video.frames}`);
    const colours = await p.getByTestId('export-result').evaluate(async (el) => {
      el.muted = true; el.currentTime = 2; await new Promise((r) => el.addEventListener('seeked', r, { once: true }));
      const c = document.createElement('canvas'); c.width = 48; c.height = 48; const g = c.getContext('2d'); g.drawImage(el, 0, 0, 48, 48);
      const px = g.getImageData(0, 0, 48, 48).data; const set = new Set(); for (let i = 0; i < px.length; i += 4) set.add(`${px[i] >> 3},${px[i + 1] >> 3},${px[i + 2] >> 3}`); return set.size;
    });
    expect(colours > 40, `the photos-only video looks empty (${colours} colours)`);
    await noScript(p, 'job');

    // ── 4. 링크 만료: 그리는 동안 사진 주소가 404 → 원인과 Try again → 주소가 돌아오면 된다
    await p.goto(`${base}${project}/export`); await h1(p).filter({ hasText: 'Export' }).waitFor(); await settled(p);
    await p.getByRole('radio', { name: 'Still image' }).click();
    await p.route('**/files/media/**', (r) => r.fulfill({ status: 404, body: 'Not found' }));
    await p.getByTestId('export-start').click();
    await p.waitForURL(new RegExp(`${project}/exports/[0-9a-f-]{36}$`));
    const failedJob = p.url();
    await p.getByRole('alert').filter({ hasText: /no longer available/ }).waitFor({ timeout: 60000 });
    expect((await p.locator('main').innerText()).includes('Error code: EXPIRED_ASSET'), 'the failure does not name the expired file');
    await p.unroute('**/files/media/**');
    await p.getByTestId('export-retry').click();
    await p.waitForURL((u) => /\/exports\/[0-9a-f-]{36}$/.test(u.pathname) && !failedJob.endsWith(u.pathname));
    await p.getByTestId('export-status').getByText('Ready').waitFor({ timeout: 120000 });

    // ── 4b. 인코딩 미지원 (J-05 · ML-026 "미지원 환경은 명확한 차단"): 영상 인코더가 없는 브라우저는 시작 전에 막고 스틸을 권한다 — 스틸은 된다
    const old = await b.newContext({ viewport: { width: 1440, height: 900 } });
    await old.addCookies([{ name: 'lefa_session', value: session, url: base }]);
    await old.addInitScript(() => { delete window.VideoEncoder; delete window.MediaRecorder; });
    const o = ready(await old.newPage());
    await o.goto(`${base}${project}/export`); await h1(o).filter({ hasText: 'Export' }).waitFor(); await settled(o);
    const noVideo = await o.getByTestId('export-checks').innerText();
    expect(noVideo.includes('This browser can’t make videos'), `no encoder, but the checks say: ${noVideo}`);
    expect(await o.getByTestId('export-start').isDisabled(), 'a video can be started without an encoder');
    expect(await o.getByRole('button', { name: 'Save a still image' }).count() > 0, 'no still-image way out without an encoder');
    await o.getByRole('button', { name: 'Save a still image' }).first().click();
    await o.waitForFunction(() => document.querySelector('[data-testid=export-checks]')?.textContent?.includes('Your browser can make this image'), null, { timeout: 10000 });
    expect(!(await o.getByTestId('export-start').isDisabled()), 'the still image can’t be started without a video encoder');
    await old.close();

    // ── 5. 오프라인 편집 → 탭 닫기 → 다시 열면 되살리기
    const ed = ready(await mine.newPage());
    await ed.goto(`${base}${project}/edit?mode=fine`); await h1(ed).first().waitFor();
    await ed.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const scenes = await ed.getByTestId('side-scene').count();
    // 저장 요청이 서버에 닿지 않게 (오프라인 흉내만으로는 이미 떠난 요청이 닿을 수 있다) + 브라우저도 오프라인
    await ed.route('**/api/rpc/media-project-save/**', (r) => r.abort('internetdisconnected'));
    await mine.setOffline(true);
    await ed.getByRole('button', { name: 'Add scene' }).first().click();
    await ed.getByTestId('save-banner').waitFor({ timeout: 30000 });
    expect(['offline', 'failed'].includes(await ed.getByTestId('save-state').getAttribute('data-state')), 'an offline edit does not say it is not saved');
    expect(await ed.evaluate((k) => !!localStorage.getItem(k), `lefa-media-draft:${id}`), 'the offline edit is not kept on this device');
    await ed.close({ runBeforeUnload: false });
    await mine.setOffline(false);
    const again = ready(await mine.newPage());
    await again.goto(`${base}${project}/edit?mode=fine`); await h1(again).first().waitFor();
    expect(await again.getByTestId('side-scene').count() === scenes, 'the server has the offline edit already');
    await again.getByRole('button', { name: 'Restore them' }).click();
    await again.waitForFunction((n) => document.querySelectorAll('[data-testid="side-scene"]').length === n, scenes + 1);
    await again.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    await again.reload(); await h1(again).first().waitFor();
    expect(await again.getByTestId('side-scene').count() === scenes + 1, 'the restored edit was not saved');
    await again.close();
    if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/86-done.png`, fullPage: true });
    await mine.close();
  },
};
