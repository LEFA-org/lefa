// Media Lab 이벤트 효과음 (S8): 효과음을 켜면(스냅샷 direction.sfx — 화면은 S2의 Audio 묶음이 만든다) 내보낸 영상에 소리 트랙이 생기고, 끄면(기본) 소리 트랙이 없다.
// 내 작품(E2E Car — 공유 계정이 10에서 공개한 3D 작품)으로 프로젝트 → 효과음 없이 내보내기(소리 트랙 없음) → 장면 전환을 휙 소리가 나는 push로 바꾸고 direction.sfx를 켜서(조립 단계가 없는 작품이라 조립음은 단위 테스트가 본다)
// 다시 내보내기 → 영상에 소리 트랙(AAC · 스테레오)이 있고 길이가 영상과 같고 소리가 비어 있지 않다(ffmpeg가 있으면 volumedetect).
// 합성은 브라우저의 OfflineAudioContext라서 서버는 소리를 만들지 않는다. 공유 계정(이전 시나리오가 한도를 쓴 상태)으로 돈다 — 프로젝트는 9:16 · 10초, 내보내기는 1:1 · 720p · 24 fps로 두 번
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { readMedia } from '../../apps/api/src/lib/media-files.ts';
import { exportReady, exportSettled, openExport, startExport } from '../export-panel.mjs';
import { sourceContinue, toSource } from '../lib.mjs';

const RUN = Date.now().toString(36);
/** 12초 WAV: 0.5초마다 커졌다 줄어드는 220 Hz (음악 대신 — 외부 파일 없음) */
function pulseWav(seconds = 12, rate = 44100) {
  const n = Math.round(seconds * rate); const b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { const t = i / rate; const v = Math.round(Math.sin(2 * Math.PI * 220 * t) * Math.exp(-((t * 2) % 1) * 4) * 9000); b.writeInt16LE(v, 44 + i * 4); b.writeInt16LE(v, 46 + i * 4); }
  return b;
}

export default {
  name: 'Media Lab event sound effects: no audio track by default, with direction.sfx on the exported video has a non-silent stereo audio track as long as the video',
  tags: ['media'],
  async run({ p: shared, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return; // 꺼진 모습은 169
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const ctx = await b.newContext({ storageState: await shared.context().storageState(), viewport: { width: 1440, height: 982 } });
    await ctx.addCookies([{ name: 'lefa_theme', value: 'dark', url: base }]);
    const p = ready(await ctx.newPage());
    const errors = []; p.on('pageerror', (e) => errors.push(e.message));
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const panel = (page) => page.getByTestId('export-panel');
    const skipTour = async (page) => { for (let i = 0; i < 3; i++) { const t = page.getByRole('button', { name: 'Skip tour' }); if (await t.count()) { await t.first().click().catch(() => undefined); await page.waitForTimeout(400); } } };
    const pickSize = async (page) => { await panel(page).getByRole('radio', { name: '1:1' }).click(); await panel(page).getByRole('radio', { name: '720p' }).click(); await panel(page).getByRole('radio', { name: '24 fps' }).click(); };
    mkdirSync(artifacts, { recursive: true });
    /** 내보내고 내려받아 (파일 경로, 읽은 정보)를 돌려준다 */
    const exportOnce = async (page, project, tag) => {
      await openExport(page, base, project); await skipTour(page); await pickSize(page); await exportSettled(page);
      // 음악이 있으면 내보내기 전에 권리 확인이 필요하다
      { const own = page.getByLabel('I own this music or have permission to use it.'); if (await own.count()) await own.check({ force: true }); }
      await startExport(page, null); await exportReady(page, 480000);
      await panel(page).getByRole('heading', { name: 'Your video is ready' }).waitFor();
      const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), panel(page).getByTestId('export-download').click()]);
      const file = `${artifacts}/180-sfx-${tag}.mp4`; await d.saveAs(file);
      const info = readMedia(new Uint8Array(await readFile(file)));
      return { file, info };
    };

    try {
      // 1. 프로젝트: E2E Car · Showcase · 9:16 · 10 s
      await p.goto(`${base}/studio/media/new`); await toSource(h1(p)); await skipTour(p);
      await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
      await sourceContinue(p);
      await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
      await p.getByRole('radio', { name: '10 s', exact: true }).check({ force: true });
      await p.getByLabel('Project name').fill(`E2E Car · SFX ${RUN}`);
      await p.getByRole('button', { name: 'Create project' }).click();
      await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/(edit|check)/, { timeout: 30000 });
      const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1]; const project = `/studio/media/projects/${id}`;

      // 2. 기본(효과음 꺼짐): 내보낸 영상에 소리 트랙이 없다
      const off = await exportOnce(p, project, 'off');
      expect(off.info?.format === 'mp4', `the default export is not an MP4: ${JSON.stringify(off.info)}`);
      expect(off.info.audio === null, `the default export (sfx not turned on) has an audio track: ${JSON.stringify(off.info.audio)}`);

      // 3. 효과음 켬 + 장면 전환을 push로 (휙): 소리 트랙이 생긴다. 열려 있는 편집기가 자기 스냅샷으로 덮어쓰지 않게 먼저 편집기를 떠난다
      //    프로젝트의 스냅샷은 처음 저장할 때까지 DB에 없다 — Quick Create에서 Style을 하나 골라 저장시킨 뒤 SQL로 바꾼다
      await p.goto(`${base}${project}/quick`); await h1(p).waitFor(); await skipTour(p);
      { const g = p.locator('.lf-mi [data-testid="mi-look"]'); if ((await g.locator('[data-testid$="-toggle"]').getAttribute('aria-expanded')) !== 'true') await g.locator('[data-testid$="-toggle"]').click();
        await g.getByRole('group', { name: 'Style', exact: true }).first().getByRole('button', { name: /^Cinematic Diorama/ }).click(); }
      await p.waitForTimeout(1500);
      await p.locator('.lf-mq-save[data-state="saved"]').waitFor({ timeout: 15000 });
      expect(sql(`select (snapshot is not null)::text from media_projects where id = '${id}'`) === 'true', 'the project snapshot was not saved');
      await p.goto(`${base}/studio/media`); await p.waitForTimeout(1000);
      const upd = sql(`update media_projects set snapshot = snapshot || jsonb_build_object(
        'direction', (case when jsonb_typeof(snapshot->'direction') = 'object' then snapshot->'direction' else '{"frontYawDeg":null}'::jsonb end) || '{"sfx":{"on":true,"volume":0.8}}'::jsonb,
        'scenes', (select jsonb_agg(case when ord > 1 then sc || '{"transition":{"type":"slide","kind":"push","durationFrames":15}}'::jsonb else sc end order by ord) from jsonb_array_elements(snapshot->'scenes') with ordinality as t(sc, ord))),
        revision = revision + 1 where id = '${id}' returning id`);
      expect(upd === id, `the snapshot update did not hit the project (${JSON.stringify(upd)} vs ${id})`);
      const storedRaw = sql(`select coalesce(snapshot->'direction'->'sfx', 'null'::jsonb) from media_projects where id = '${id}'`); const stored = JSON.parse(storedRaw);
      expect(stored?.on === true, `the sfx flag was not stored: ${storedRaw} (row: ${sql(`select jsonb_typeof(snapshot) || ' rev ' || revision || ' ' || left(snapshot::text, 160) from media_projects where id = '${id}'`)})`);
      const on = await exportOnce(p, project, 'on');
      const a = on.info?.audio;
      expect(on.info?.format === 'mp4' && !!a, `the export with sound effects has no audio track: ${JSON.stringify(on.info)}`);
      expect(a.channels === 2 && a.sampleRate === 48000, `audio track format: ${JSON.stringify(a)}`);
      expect(Math.abs((on.info.durationSec ?? 0) - (off.info.durationSec ?? 0)) < 0.15, `video length changed with sound effects: ${on.info.durationSec} vs ${off.info.durationSec}`);
      expect(on.info.video.frames === off.info.video.frames, `video frames changed with sound effects: ${on.info.video.frames} vs ${off.info.video.frames}`);

      // 4. 소리 트랙 길이 = 영상 길이, 소리가 비어 있지 않다 (ffprobe · ffmpeg가 있을 때)
      const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,duration', '-of', 'json', on.file], { encoding: 'utf8' });
      if (probe.status === 0) {
        const streams = JSON.parse(probe.stdout).streams;
        const au = streams.find((s) => s.codec_type === 'audio'); const vi = streams.find((s) => s.codec_type === 'video');
        expect(!!au && !!vi, `ffprobe streams: ${probe.stdout}`);
        expect(Math.abs(Number(au.duration) - Number(vi.duration)) < 0.15, `audio ${au.duration}s vs video ${vi.duration}s`);
        const vol = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', on.file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' });
        const max = /max_volume: (-?[\d.]+) dB/.exec(vol.stderr ?? '');
        expect(!!max && Number(max[1]) > -50 && Number(max[1]) <= -0.9, `the sound effects track is silent or clips (max_volume ${max?.[1]} dB)`);
        console.log(`sfx export: audio ${au.duration}s, video ${vi.duration}s, max_volume ${max?.[1]} dB`);
      } else console.log('ffprobe is not available — the audio length and level checks were skipped');

      // 5. 음악이 있는 프로젝트 + 효과음 켬: 같은 소리 트랙 하나에 음악과 효과음이 섞인다 (트랙이 둘이 되지 않는다)
      await p.goto(`${base}${project}/edit?mode=fine`); await h1(p).waitFor({ timeout: 20000 }); await skipTour(p);
      await p.locator('.lf-mle-inspector').getByRole('tab', { name: 'Audio' }).click();
      const audio = p.locator('.lf-mle-inspector').getByTestId('panel-audio'); await audio.waitFor();
      const songName = `sfx-song-${RUN}.wav`;
      await audio.getByTestId('audio-file').setInputFiles({ name: songName, mimeType: 'audio/wav', buffer: pulseWav() });
      const item = audio.getByTestId('audio-file-item').filter({ hasText: songName }); await item.waitFor({ timeout: 20000 });
      await item.getByTestId('audio-add').click(); await audio.getByTestId('audio-inspector').waitFor();
      await p.waitForTimeout(1500);
      await p.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
      expect(sql(`select (snapshot->'direction'->'sfx'->>'on') from media_projects where id = '${id}'`) === 'true', 'the sfx flag was lost when music was added');
      await p.goto(`${base}/studio/media`); await p.waitForTimeout(1000);
      const both = await exportOnce(p, project, 'on-music');
      expect(both.info?.format === 'mp4' && both.info.audio?.channels === 2, `the export with music and sound effects: ${JSON.stringify(both.info)}`);
      expect(Math.abs((both.info.durationSec ?? 0) - (off.info.durationSec ?? 0)) < 0.15, `video length changed with music: ${both.info.durationSec}`);
      const p2 = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', both.file], { encoding: 'utf8' });
      if (p2.status === 0) {
        expect(p2.stdout.split('\n').filter((x) => x.trim() === 'audio').length === 1, `the mixed export should have one audio track: ${p2.stdout}`);
        const vol = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', both.file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' });
        const mean = /mean_volume: (-?[\d.]+) dB/.exec(vol.stderr ?? ''); const sfxOnly = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', on.file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' });
        const mean0 = /mean_volume: (-?[\d.]+) dB/.exec(sfxOnly.stderr ?? '');
        expect(!!mean && !!mean0 && Number(mean[1]) > Number(mean0[1]) + 3, `the music is not in the mix (mean ${mean?.[1]} dB vs sound effects only ${mean0?.[1]} dB)`);
        console.log(`music + sfx export: tracks audio×1, mean_volume ${mean?.[1]} dB (sfx only ${mean0?.[1]} dB)`);
      }
      expect(!errors.length, `page errors: ${errors.slice(0, 3).join(' | ')}`);
    } finally { await ctx.close(); }
  },
};
