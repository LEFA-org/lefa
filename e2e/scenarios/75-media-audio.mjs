// Media Lab v2 · 음원 (MEDIA_LAB_V2): 사진 한 장으로 빈 프로젝트(새 프로젝트 마법사 — 음악도 고를 수 있다고 알린다) → 편집기에서 장면을 3 s로 →
// Audio 패널: 빈 상태 "Add a music file" → 이 시나리오가 만든 2 s 사인파 WAV(외부 파일 없음)를 진짜 UI로 올린다 → 목록에 이름 · 길이 · 크기 →
// Add(재생 헤드에서) → 타임라인의 음악 줄 · About this file("repeats to fill") → "Repeat to fill the clip" 끄기("plays once") → 저장 · 다시 열어도 꺼져 있다 →
// 재생하면 미리보기 소리가 시작된다(AudioBufferSourceNode.start를 센다) → 내보내기: 음악 확인 상자 전에는 막힘, 이 브라우저는 음악을 넣을 수 있다 →
// 3 s MP4를 실제로 만들어 받아 소리 트랙(mp4a · Opus)과 길이를 바이트로 확인 → 다른 계정은 파일을 못 듣는다(404) → axe(다크 · 라이트, 심각 · 치명 0) · 휴대폰 390px.
// 이 시나리오만의 새 계정으로 돈다 (앞 시나리오가 같은 계정의 이번 달 영상 한도를 다 쓴다) — e2e-*@lefa.local이라 끝나면 e2e:cleanup이 지운다
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { AxeBuilder } from '@axe-core/playwright';
import { readMedia } from '../../apps/api/src/lib/media-files.ts';

const RUN = Date.now().toString(36);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
/** 2초 440 Hz 사인파, 16비트 스테레오 44.1 kHz WAV */
function sineWav(seconds = 2, rate = 44100) {
  const n = Math.round(seconds * rate); const b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { const v = Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 9000); b.writeInt16LE(v, 44 + i * 4); b.writeInt16LE(v, 46 + i * 4); }
  return b;
}

export default {
  name: 'Media Lab v2 music: upload a WAV in the Audio panel, add it at the playhead, repeat switch, preview sound, a real MP4 with an audio track',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const cookie = randomBytes(24).toString('base64url'); const stamp = Date.now();
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-music-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Music Tester', 'e2e_mu_${stamp.toString(36)}' from u returning user_id)
      insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from pr`);
    const mine = await b.newContext({ viewport: { width: 1440, height: 900 } });
    await mine.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: 'dark', url: base }]);
    const p = ready(await mine.newPage());
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/75-${n}.png` }); };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const saved = (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const audioTab = async (page) => { await page.locator('.lf-mle-inspector').getByRole('tab', { name: 'Audio' }).click(); const a = page.locator('.lf-mle-inspector').getByTestId('panel-audio'); await a.waitFor(); return a; };
    const songName = `theme-${RUN}.wav`;

    // 1. 새 프로젝트: 사진과 동영상(음악도 고를 수 있다고 알린다) · Blank · 9:16 · 10 s
    await p.goto(`${base}/studio/media/new`, { waitUntil: 'networkidle' });
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    await p.getByRole('radio', { name: /Photos and videos/ }).check({ force: true });
    const picker = p.locator('section[aria-labelledby="mv2-files"] input[type=file]');
    expect((await picker.getAttribute('accept')).includes('.mp3') && (await picker.getAttribute('accept')).includes('.wav'), 'the new-project picker does not take music');
    expect((await p.locator('section[aria-labelledby="mv2-files"]').innerText()).includes('You can add music too.'), 'the new-project picker does not say music is welcome');
    await picker.setInputFiles({ name: `desk-${RUN}.png`, mimeType: 'image/png', buffer: PNG });
    await p.getByRole('list', { name: 'Chosen files' }).getByText(`desk-${RUN}.png`).waitFor();
    await p.getByRole('button', { name: 'Continue' }).click();
    await h1(p).filter({ hasText: 'What is the video for?' }).waitFor();
    await p.getByRole('radio', { name: /^Blank/ }).check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    const title = `Music ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/check$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `/studio/media/projects/${id}`;
    const edit = `${base}${project}/edit?mode=fine`;
    // 미리보기 소리를 센다: 편집기를 열기 전에 심는다 (재생 → AudioBufferSourceNode.start)
    await p.addInitScript(() => {
      window.__audioStarts = 0;
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...a) { window.__audioStarts++; return start.apply(this, a); };
    });
    await p.goto(edit);
    await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
    await saved(p);

    // 2. 장면 하나를 3 s로 (짧은 영상)
    const scene = p.locator('.lf-mle-inspector').getByTestId('panel-scene');
    await scene.getByLabel('Length').selectOption('3');
    await p.waitForFunction(() => /0:03/.test(document.querySelector('.lf-mle-transport__time')?.textContent ?? ''));
    await saved(p);

    // 3. Audio 패널: 빈 상태 → 올리기 (진짜 UI) → 목록에 이름 · 길이 · 크기
    let audio = await audioTab(p);
    const empty = await audio.getByTestId('audio-empty').innerText();
    expect(empty.includes('No audio yet') && empty.includes('Add a music file') && empty.includes('MP3, M4A, WAV or OGG music files up to 25 MB. Up to 10 in a project.'), `empty music state: ${empty}`);
    expect(await audio.getByRole('link', { name: 'Read the rules' }).getAttribute('href') === '/terms', 'the music rule link is missing');
    expect(await audio.getByTestId('audio-none').getAttribute('aria-pressed') === 'true', '“No sound” is not shown as chosen');
    await audio.getByTestId('audio-file').setInputFiles({ name: songName, mimeType: 'audio/wav', buffer: sineWav() });
    const item = audio.getByTestId('audio-file-item').filter({ hasText: songName });
    await item.waitFor({ timeout: 20000 });
    const line = await item.innerText();
    expect(line.includes('0:02') && /0\.3 MB/.test(line), `the music file line: ${line}`);
    expect((await audio.innerText()).includes('Music you add starts at the playhead.'), 'no playhead hint');

    // 4. Add (재생 헤드 = 처음) → 고른 음악 · 타임라인 · About this file
    await item.getByTestId('audio-add').click();
    const insp = audio.getByTestId('audio-inspector'); await insp.waitFor();
    expect(await p.locator('.lf-mle-tl__clip[data-type="audio"]').count() === 1, 'the music is not on the timeline');
    expect(await audio.getByTestId('audio-none').getAttribute('aria-pressed') === 'false', '“No sound” still looks chosen');
    expect(await audio.getByTestId('audio-volume').inputValue() === '80', 'the default volume is not 80%');
    const about = audio.getByTestId('audio-about');
    expect((await about.innerText()).includes('It plays from 0:00 and repeats to fill 3.0 seconds.'), `about: ${await about.innerText()}`);
    // 5. 되풀이 끄기 → 한 번만 · 저장 · 다시 열어도 꺼져 있다
    const loop = audio.getByTestId('audio-loop');
    expect(await loop.isChecked(), 'repeat is not on by default');
    await loop.click({ force: true });
    await p.waitForFunction(() => document.querySelector('[data-testid="audio-about"]')?.textContent?.includes('It plays once from 0:00 for 2.0 seconds, then stays quiet.'));
    await saved(p);
    await axe(p, 'dark editor · Audio panel with a file');
    await shot(p, 'audio');
    await p.reload(); await h1(p).filter({ hasText: title }).waitFor();
    audio = await audioTab(p);
    await audio.getByTestId('audio-item').first().click();
    await audio.getByTestId('audio-inspector').waitFor();
    expect(!(await audio.getByTestId('audio-loop').isChecked()), 'repeat off was not saved');
    expect((await audio.getByTestId('audio-about').innerText()).includes(songName), 'About this file has no file name');

    // 6. 재생 → 미리보기 소리가 시작된다 (받아서 풀어 둔 소리)
    await p.waitForFunction(() => window.__audioStarts === 0);
    await p.getByTestId('editor-play').click();
    await p.waitForFunction(() => window.__audioStarts > 0, null, { timeout: 15000 });
    await p.getByTestId('editor-play').click();

    // 7. 다른 계정은 이 음원을 들을 수 없다 (주인만)
    const fileUrl = await p.evaluate(async (pid) => {
      const r = await fetch(`/api/load/studio-media-project?__p=${encodeURIComponent(JSON.stringify({ id: pid }))}&__path=${encodeURIComponent(`/studio/media/projects/${pid}`)}`, { credentials: 'same-origin' });
      return /\/files\/media\/[^"\\]+\.wav/.exec(await r.text())?.[0] ?? null;
    }, id);
    expect(!!fileUrl, 'no file URL for the music');
    expect((await p.request.get(`${base}${fileUrl}`)).status() === 200, 'the owner cannot play the music file');
    const stranger = await b.newContext();
    expect((await stranger.request.get(`${base}${fileUrl}`)).status() === 404, 'a logged-out visitor can play the music file');
    await stranger.close();

    // 8. 내보내기: 음악 확인 전에는 막힘 → 확인 → 3 s MP4 (720p · 24 fps)를 만들어 소리 트랙 확인
    await p.goto(`${base}${project}/export`); await h1(p).filter({ hasText: 'Export' }).waitFor();
    await p.waitForFunction(() => { const el = document.querySelector('[data-testid=export-checks]'); return !!el && !el.textContent.includes('Checking this browser'); }, null, { timeout: 60000 });
    const checks = await p.getByTestId('export-checks').innerText();
    expect(checks.includes('Your browser can make this video'), `this browser should be able to add the music: ${checks}`);
    expect(checks.includes('1 photo · 1 music file'), `files: ${checks}`);
    expect(checks.includes('Only use music you own or have permission to use. We can’t check this for you.'), `no music rule: ${checks}`);
    expect(await p.getByTestId('export-start').isDisabled(), 'export starts without confirming the music');
    expect((await p.locator('.lf-mx__blocker').innerText()) === 'Confirm the music first.', 'wrong blocker');
    await p.getByRole('radio', { name: '720p' }).click();
    await p.getByRole('radio', { name: '24 fps' }).click();
    await p.getByLabel('I own this music or have permission to use it.').check({ force: true });
    await p.waitForFunction(() => !document.querySelector('[data-testid=export-start]')?.disabled);
    await axe(p, 'dark export with music');
    await p.getByTestId('export-start').click();
    await p.waitForURL(new RegExp(`${project}/exports/[0-9a-f-]{36}$`));
    await p.getByTestId('export-status').getByText('Ready').waitFor({ timeout: 300000 });
    await h1(p).filter({ hasText: 'Your video is ready' }).waitFor();
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.getByTestId('export-download').click()]);
    const bytes = new Uint8Array(await readFile(await d.path()));
    const v = readMedia(bytes);
    expect(v?.format === 'mp4', `not an MP4: ${JSON.stringify(v)}`);
    expect(v.video?.width === 720 && v.video?.height === 1280, `video size: ${JSON.stringify(v.video)}`);
    expect(!!v.audio && /^(mp4a|Opus)$/.test(v.audio.codec) && v.audio.frames > 10, `no audio track in the video: ${JSON.stringify(v.audio)}`);
    expect(Math.abs(v.durationSec - 3) < 0.3, `video length ${v.durationSec}`);
    await shot(p, 'export-ready');

    // 9. 라이트 테마에서도 같은 어두운 편집기 — Audio 패널 axe
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(edit); await h1(l).filter({ hasText: title }).waitFor();
    const la = await audioTab(l);
    await la.getByTestId('audio-item').first().click(); await la.getByTestId('audio-inspector').waitFor();
    await axe(l, 'light editor · Audio inspector');
    await light.close();

    // 10. 휴대폰 390px: 시트의 Audio (파일 목록 · 고른 음악) — 가로로 넘치지 않는다
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(edit, { waitUntil: 'networkidle' }); await h1(m).first().waitFor(); // 편집기 한 화면: 휴대폰 h1도 프로젝트 이름
    await m.getByRole('button', { name: 'More settings' }).click();
    const sheet = m.getByRole('dialog', { name: 'Settings' }); await sheet.waitFor();
    await sheet.getByRole('tab', { name: 'Audio' }).click();
    await sheet.getByTestId('audio-file-item').first().waitFor();
    await sheet.getByTestId('audio-item').first().click(); await sheet.getByTestId('audio-inspector').waitFor();
    await settle(m);
    const over = await m.evaluate(() => Math.max(document.documentElement.scrollWidth - window.innerWidth, ...[...document.querySelectorAll('.lf-mle-sheet__panel')].map((e) => e.scrollWidth - e.clientWidth)));
    expect(over <= 1, `the phone Audio sheet is ${over}px wider than the phone`);
    const small = await m.evaluate(() => [...document.querySelectorAll('.lf-mle-sheet [data-testid="panel-audio"] :is([data-testid=audio-upload], [data-testid=audio-add])')].filter((e) => e.getBoundingClientRect().height < 44).length);
    expect(small === 0, `${small} music buttons are smaller than 44px on the phone`);
    await axe(m, 'phone sheet · Audio');
    await shot(m, 'phone');
    await phone.close();

    // 11. 개요: 음악 파일 줄(종류 · 길이) · Add files → 정리
    await p.goto(`${base}${project}`); await h1(p).filter({ hasText: title }).waitFor();
    const files = await p.locator('.lf-mproj__files').innerText();
    expect(files.includes(songName) && files.includes('Music · 0:02'), `overview files: ${files}`);
    expect(await p.getByTestId('project-add-files').count() === 1, 'no Add files on the overview');
    await axe(p, 'dark overview with music');
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);
    expect((await p.request.get(`${base}${fileUrl}`)).status() === 404, 'the music file is still there after deleting its only project');

    await mine.close();
    expect(!a11y.length, `accessibility problems: ${a11y.join(' | ')}`);
  },
};
