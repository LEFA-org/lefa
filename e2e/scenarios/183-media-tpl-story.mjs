// Media Lab 템플릿 개편 S14 · Build Story (MEDIA_TEMPLATES_V3): 샘플 3D 모델(Gingerbread House — 실제 조립 단계가 있다) 프로젝트 → 갤러리에서 Build Story를 고르면 25초 · 장면 셋(Finished model · Build steps · Finished again) ·
// 저장된 조립 트랙이 실제 단계 순서(step:n 오름차순)로 이어지고 마지막 부품이 Build 장면의 끝에 붙는다 → 첫 프레임(완성 모델)과 Build 한가운데(부품이 날아오는 중)가 다른 그림 →
// Make it yours · Motion의 Build story: 단계 번호 · 앞 부품 반투명 · 서브모델 완성에서 멈춤이 기본 꺼짐 → 켜면 direction.story에 저장되고(글자 클립 · 키프레임 트랙이 생긴다) 끄면 사라진다 →
// 끝까지 내보내기(영상 25초 + 엔딩 카드 · 소리 트랙) → axe(라이트 · 다크) · 휴대폰 390px(가로 스크롤 없음 · 44px).
// 단계 없는 파일에서 잠기는 모습(카드 잠금 · 이유 한 줄)은 112-template-gallery가 같은 업로드(단계 없는 .ldr)로 함께 본다.
// 이 시나리오만의 새 계정(e2e-*@lefa.local — 끝나면 e2e:cleanup이 지운다)으로 돈다. 3D 샘플 모델이 필요하다(e2e:isolated가 LITOR_PACK_BIN으로 시드한다).
// 꺼진 모습(MEDIA_TEMPLATES_V3 꺼짐)은 별도 서버가 필요해 API 단위 테스트(media-tpl-story)가 잠근다
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { AxeBuilder } from '@axe-core/playwright';
import { readMedia } from '../../apps/api/src/lib/media-files.ts';
import { OUTRO_CONFIG } from '../../apps/api/src/lib/media-outro-config.ts';
import { exportReady, exportSettled, openExport, startExport } from '../export-panel.mjs';
import { findSmallTargets, toSource, sourceContinue } from '../lib.mjs';

const SLUG = 'build-story';
export default {
  name: 'Media Lab Build Story: the gallery card makes a 25 s project of three scenes in the real step order, the options (step numbers · fade earlier parts · pause) are off by default and save only when on, the export has the sound track, light and dark pass axe and the phone editor has no sideways scroll and 44 px targets',
  tags: ['media', 'studio', 'a11y', 'mobile', 'tplv3'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0' || process.env.E2E_TPL_V3 === '0') return; // 꺼진 모습은 API 단위 테스트
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now(); const handle = `e2e_story_${stamp.toString(36)}`;
    const cookie = randomBytes(24).toString('base64url');
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-story-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Story Maker', '${handle}' from u returning user_id),
      en as (insert into entitlements (user_id, kind, "limit", period, source, starts_at, ends_at, note)
        select user_id, k, 500, 'once', 'grant', now() - interval '1 minute', null, 'e2e: the story scenario starts an export' from pr, (values ('media_video_monthly'), ('media_image_monthly')) v(k) returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '2 hours' from pr returning user_id)
      select user_id from s`);
    const open = async (theme, viewport, extra = {}) => {
      const ctx = await b.newContext({ viewport, ...extra });
      await ctx.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: theme, url: base }]);
      return ctx;
    };
    const dark = await open('dark', { width: 1440, height: 1000 });
    const p = ready(await dark.newPage());
    const errors = []; p.on('pageerror', (e) => errors.push(e.message));
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations({ subtree: true }).filter((x) => x.effect?.getComputedTiming().iterations !== Infinity).map((x) => x.finished.catch(() => undefined))));
    const axe = async (page, label, scope) => {
      await settle(page);
      const ab = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']); if (scope) ab.include(scope);
      const r = await ab.analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const skipTour = async (page) => { for (let i = 0; i < 3; i++) { const t = page.getByRole('button', { name: 'Skip tour' }); if (await t.count()) { await t.first().click().catch(() => undefined); await page.waitForTimeout(400); } } };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const card = (page, slug) => page.getByTestId(`tpl-card-${slug}`);
    const preview = (page) => page.getByTestId('quick-preview');
    const panel = (page) => page.getByTestId('export-panel');
    const stripLines = (page) => page.getByTestId('strip-scene').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
    const snapshotOf = (id) => JSON.parse(sqlRun(`select coalesce(snapshot::text, 'null') from media_projects where id = '${id}'`));
    const savedSnap = async (page, id, pred, label) => {
      for (let i = 0; i < 60; i++) { const s = snapshotOf(id); if (s && pred(s)) return s; await page.waitForTimeout(500); }
      throw new Error(`${label}: the saved project does not have it`);
    };
    const scrubTo = (page, f) => page.locator('.lf-mq-transport__scrub').first().evaluate((el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, f);
    const canvas = (page) => page.locator('.lf-mq-preview__canvas');
    /** 미리보기 캔버스를 48px로 줄인 그림. 같은 값이 두 번 읽힐 때까지 기다린다 */
    const grab = (page) => canvas(page).evaluate((el) => {
      const t = document.createElement('canvas'); t.width = 48; t.height = Math.max(1, Math.round((48 * el.height) / el.width));
      const g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(el, 0, 0, t.width, t.height);
      return Array.from(g.getImageData(0, 0, t.width, t.height).data);
    });
    const dist = (a, c) => { let s = 0; const n = Math.min(a.length, c.length); for (let i = 0; i < n; i++) s += Math.abs(a[i] - c[i]); return s / n; };
    const stable = async (page) => {
      let prev = await grab(page);
      for (let i = 0; i < 40; i++) { await page.waitForTimeout(250); const cur = await grab(page); if (dist(prev, cur) < 0.3 && cur.some((v, k) => k % 4 === 3 && v > 0)) return cur; prev = cur; }
      return prev;
    };
    const at = async (page, f) => { await scrubTo(page, f); await page.waitForFunction((n) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === String(n), f, { timeout: 15000 }); return { scene: await preview(page).getAttribute('data-scene'), px: await stable(page) }; };
    const MOVED = 3; const SAME = 1.5; // 평균 화소 차이 (0~255)
    const checks = (page) => panel(page).getByTestId('export-checks').locator('li').evaluateAll((els) => els.map((e) => ({ state: e.getAttribute('data-state'), text: e.innerText.replace(/\s+/g, ' ').trim() })));
    mkdirSync(artifacts, { recursive: true });

    /** 샘플 3D 모델 · 9:16 프로젝트를 만들고 편집기 안에서 모델이 뜰 때까지 기다린다 (프로젝트 id) */
    const makeProject = async (name) => {
      await p.goto(`${base}/studio/media/new`);
      await toSource(h1(p)); await p.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 30000 }); await skipTour(p);
      const sampleCard = p.locator('label.lf-mwiz__card', { hasText: 'Try a sample' });
      if (!await sampleCard.count()) throw new Error('183: this database has no sample model — seed it with LITOR_PACK_BIN');
      await sampleCard.click();
      await p.locator('.lf-mwiz__row', { hasText: 'Gingerbread House' }).click();
      await sourceContinue(p);
      await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
      await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
      await p.getByLabel('Project name').fill(name);
      await p.getByRole('button', { name: 'Create project' }).click();
      await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 60000 });
      const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
      await skipTour(p);
      await card(p, 'cinematic-reveal').waitFor({ timeout: 30000 });
      await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 }).catch(() => undefined);
      return id;
    };
    const pickStory = async (page) => {
      const c = card(page, SLUG);
      expect(await c.count() === 1, 'the Build Story card is not in the gallery (is MEDIA_TEMPLATES_V3 on?)');
      expect((await c.innerText()).includes('Build Story'), `the card text: ${await c.innerText()}`);
      await c.scrollIntoViewIfNeeded(); await c.click();
      await page.locator(`[data-testid=quick-preview][data-template="${SLUG}"]`).waitFor({ timeout: 30000 });
      await page.locator('.ult-toast').filter({ hasText: 'Template changed to Build Story' }).waitFor();
    };

    const motionBody = async (page) => {
      const body = page.getByTestId('mi-motion-body');
      if (!(await body.count())) await page.getByTestId('mi-motion-toggle').click();
      await body.waitFor({ timeout: 15000 });
      return page.getByTestId('story-body');
    };
    // 스위치 입력은 가려져 있어 라벨을 누른다 (force로 좌표를 누르면 위에 뜬 알림을 누른다)
    const tog = (page, name) => page.getByTestId('story-body').getByText(name, { exact: true }).click({ timeout: 20000 });
    const sw = (page, name) => page.getByTestId('story-body').getByRole('checkbox', { name }).or(page.getByTestId('story-body').getByRole('switch', { name })).first();

    try {
      // 1. 프로젝트 A: Build Story → 25초 · 장면 셋 · 저장된 스냅샷
      const idA = await makeProject(`Story A ${stamp.toString(36)}`);
      await pickStory(p);
      const sA = await savedSnap(p, idA, (x) => x.templateSlug === SLUG, 'Build Story saved');
      expect(sA.durationFrames === sA.fps * 25, `the project is ${sA.durationFrames} frames at ${sA.fps} fps, not 25 s`);
      expect(sA.scenes.length === 3 && sA.scenes.map((x) => x.name).join('/') === 'Finished model/Build steps/Finished again', `scenes: ${sA.scenes.map((x) => x.name).join(' / ')}`);
      const lines = await stripLines(p);
      expect(lines.length === 3 && /Finished model/.test(lines[0]) && /Build steps/.test(lines[1]) && /Finished again/.test(lines[2]), `the scene strip: ${lines.join(' | ')}`);
      expect(!sA.direction?.story, `the options are on by default: ${JSON.stringify(sA.direction)}`);
      const max = Number(await p.locator('.lf-mq-transport__scrub').first().getAttribute('max'));
      expect(max === sA.durationFrames - 1, `the scrubber ends at ${max}, the project has ${sA.durationFrames} frames`);

      // 2. 실제 단계 순서: 조립 트랙이 시작 프레임 순서대로 step:n 오름차순 · 마지막 트랙이 Build 장면 끝에서 끝난다
      const build = sA.scenes[1];
      const tracks = build.animationTracks.filter((a) => a.kind === 'assemble').sort((a, c) => a.startFrame - c.startFrame);
      expect(tracks.length >= 5 && tracks.every((a) => a.order === 'build-step'), `${tracks.length} assemble tracks, order ${tracks.map((a) => a.order).join(',')}`);
      const stepsOf = (a) => a.targetIds.map((id) => Number(/^step:(\d+)$/.exec(id)?.[1] ?? NaN));
      const flat = tracks.flatMap(stepsOf);
      expect(flat.every((n) => Number.isFinite(n)) && flat.every((n, i) => i === 0 || n > flat[i - 1]), `the steps are not in order: ${flat.slice(0, 20).join(',')}`);
      const last = tracks.at(-1);
      expect(last.startFrame + last.durationFrames === build.durationFrames, `the last track ends at ${last.startFrame + last.durationFrames}, the Build scene is ${build.durationFrames} frames`);

      // 3. 그림: 첫 프레임(완성 모델) ≠ Build 한가운데(부품이 날아오는 중) — 그리고 끝 프레임은 부품이 다 모인 모습(Build 끝과 가깝다)
      const first = await at(p, 0);
      const flying = await at(p, build.startFrame + Math.round(build.durationFrames * 0.45));
      const fin = await at(p, build.startFrame + build.durationFrames - 1);
      expect(first.scene === 'Finished model' && flying.scene === 'Build steps' && fin.scene === 'Build steps', `scene names: ${first.scene} · ${flying.scene} · ${fin.scene}`);
      expect(dist(first.px, flying.px) > MOVED, 'the Build frame looks like the first frame — no part is being added');

      // 4. 선택(Make it yours · Motion): 셋 다 기본 꺼짐 · 번호를 켜면 글자 클립이 생기고 direction.story에 저장 · 끄면 사라진다
      let body = await motionBody(p);
      for (const name of ['Show step numbers', 'Fade earlier parts']) expect(!(await sw(p, name).isChecked()), `${name} is on by default`);
      await tog(p, 'Show step numbers');
      const sLabels = await savedSnap(p, idA, (x) => x.direction?.story?.stepLabel === true, 'step numbers saved');
      const labelClips = sLabels.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips).filter((c) => c.text?.binding === 'step-number');
      expect(labelClips.length >= 5, `${labelClips.length} step-number clips`);
      expect(sLabels.durationFrames === sA.durationFrames && sLabels.scenes.length === 3, 'step numbers changed the length or the scenes');
      await tog(p, 'Fade earlier parts');
      const sFade = await savedSnap(p, idA, (x) => x.direction?.story?.fadePrevious === true, 'fade saved');
      expect(sFade.scenes[1].animationTracks.some((a) => a.kind === 'keyframes'), 'the fade has no keyframes track');
      expect(JSON.stringify(sFade.direction.story) === JSON.stringify({ stepLabel: true, fadePrevious: true }), `direction.story: ${JSON.stringify(sFade.direction.story)}`);
      const faded = await at(p, build.startFrame + Math.round(build.durationFrames * 0.8));
      expect(dist(flying.px, faded.px) > 0.5, 'fading earlier parts changed nothing on screen');
      // 서브모델이 둘 이상이면 멈춤을 켤 수 있고, 아니면 스위치가 잠기고 이유가 보인다 (이 파일이 어느 쪽인지는 모델에 달려 있다)
      const pauseSw = sw(p, 'Pause when a submodel is done'); let paused = false;
      if (await pauseSw.isEnabled()) {
        await tog(p, 'Pause when a submodel is done');
        await savedSnap(p, idA, (x) => x.direction?.story?.pause === true, 'pause saved'); paused = true;
      } else expect(await p.getByTestId('story-pause-hint').innerText() === 'Needs two or more submodels.', 'the locked pause switch has no reason line');
      for (const name of ['Show step numbers', 'Fade earlier parts']) await tog(p, name);
      if (paused) await tog(p, 'Pause when a submodel is done');
      const sOff = await savedSnap(p, idA, (x) => !x.direction?.story && !x.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips).some((c) => c.text?.binding === 'step-number'), 'options off again');
      expect(sOff.scenes[1].animationTracks.every((a) => a.kind === 'assemble'), 'the build scene still has non-assemble tracks after turning the options off');
      await axe(p, 'dark editor, Build story options', '[data-testid=story-body]');

      // 5. 내보내기 패널: 끝까지 내보내기 (영상 25초 + 엔딩 카드 · 소리 트랙 = 템플릿 기본 효과음)
      await openExport(p, base, `/studio/media/projects/${idA}`); await skipTour(p);
      await panel(p).getByRole('radio', { name: '1:1' }).click(); await panel(p).getByRole('radio', { name: '720p' }).click(); await panel(p).getByRole('radio', { name: '24 fps' }).click();
      await exportSettled(p);
      expect(!(await checks(p)).some((x) => /staged order/.test(x.text)), 'the export checks say the order is staged — Build Story uses the real steps');
      await axe(p, 'dark export panel', '[data-testid=export-panel]');
      await startExport(p, null); await exportReady(p, 480000);
      await panel(p).getByRole('heading', { name: 'Your video is ready' }).waitFor();
      const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), panel(p).getByTestId('export-download').click()]);
      const file = `${artifacts}/183-story.mp4`; await d.saveAs(file);
      const info = readMedia(new Uint8Array(await readFile(file)));
      expect(info?.format === 'mp4', `the export is not an MP4: ${JSON.stringify(info)}`);
      expect(Math.abs((info.durationSec ?? 0) - (25 + OUTRO_CONFIG.seconds)) < 0.3, `the video is ${info.durationSec}s, not 25 s + the ${OUTRO_CONFIG.seconds} s ending card`);
      expect(!!info.audio && info.audio.channels === 2, `the export has no stereo sound-effects track: ${JSON.stringify(info.audio)}`);
      const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,duration', '-of', 'json', file], { encoding: 'utf8' });
      if (probe.status === 0) {
        const streams = JSON.parse(probe.stdout).streams;
        const au = streams.find((s) => s.codec_type === 'audio'); const vi = streams.find((s) => s.codec_type === 'video');
        expect(!!au && !!vi && Math.abs(Number(au.duration) - Number(vi.duration)) < 0.2, `ffprobe streams: ${probe.stdout}`);
        console.log(`183 export: video ${vi.duration}s, audio ${au.duration}s`);
      } else console.log('ffprobe is not available — the audio length check was skipped');

      // 6. 라이트 · 휴대폰 390px
      const light = await open('light', { width: 1440, height: 900 });
      const l = ready(await light.newPage());
      await l.goto(`${base}/studio/media/projects/${idA}/edit`); await preview(l).waitFor({ timeout: 30000 }); await skipTour(l);
      await motionBody(l);
      await axe(l, 'light editor, Build story options');
      await light.close();
      const phone = await open('dark', { width: 390, height: 844 }, { isMobile: true, hasTouch: true });
      const m = ready(await phone.newPage());
      await m.goto(`${base}/studio/media/projects/${idA}/edit`); await preview(m).waitFor({ timeout: 30000 }); await skipTour(m); await settle(m);
      expect((await m.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1, 'the phone editor scrolls sideways');
      expect((await preview(m).getAttribute('data-template')) === SLUG, 'the phone editor did not open Build Story');
      const tiny = (await m.evaluate(findSmallTargets)).filter((s) => !s.inline && /tpl-card|Build Story/.test(s.sel + s.name));
      expect(!tiny.length, `phone: gallery targets under 44px: ${tiny.slice(0, 4).map((s) => `${s.sel} ${s.w}×${s.h}`).join(', ')}`);
      await axe(m, 'phone editor');
      await phone.close();

      expect(!errors.length, `page errors: ${errors.slice(0, 3).join(' | ')}`);
      expect(!a11y.length, `a11y: ${a11y.join(' ; ')}`);
    } finally {
      await dark.close().catch(() => undefined);
    }
  },
};
