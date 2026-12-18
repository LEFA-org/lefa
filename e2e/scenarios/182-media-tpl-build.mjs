// Media Lab 템플릿 개편 S10 · Satisfying Build (MEDIA_TEMPLATES_V3): 샘플 3D 모델 프로젝트 → 갤러리에서 Satisfying Build를 고르면 12초 · 장면 셋(Burst · Build · Complete) →
// 첫 프레임은 부품이 다 모인 모델(Hook)이고 · Build 끝은 마지막 부품이 붙는 자리 · 끝 프레임은 처음 그림으로 돌아옴 → Variant(Rain 기본 · Magnetic)가 미리보기 그림을 바꾸고 길이는 12초 그대로 →
// 내보내기 패널의 확인 목록에 "The parts go together in a staged order" 한 줄(정보 · ok) → 끝까지 내보내기(영상 길이 12초 · 소리 트랙 = 템플릿 기본 효과음) → axe(라이트 · 다크) · 휴대폰 390px(가로 스크롤 없음 · 44px).
// Variant를 고르는 화면(Make it yours의 칩)은 S2 몫이라 아직 없다 — 그래서 Variant는 SQL로 direction.motion.variant를 넣어 두고 템플릿을 고르는 방식으로 바꾼다(그 값을 템플릿이 이어받는다).
// 이 시나리오만의 새 계정(e2e-*@lefa.local — 끝나면 e2e:cleanup이 지운다)으로 돈다. 3D 샘플 모델이 필요하다(e2e:isolated가 LITOR_PACK_BIN으로 시드한다).
// 꺼진 모습(MEDIA_TEMPLATES_V3 꺼짐)은 별도 서버가 필요해 API 단위 테스트(media-tpl-build)가 잠근다
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { AxeBuilder } from '@axe-core/playwright';
import { readMedia } from '../../apps/api/src/lib/media-files.ts';
import { OUTRO_CONFIG } from '../../apps/api/src/lib/media-outro-config.ts';
import { exportReady, exportSettled, openExport, startExport } from '../export-panel.mjs';
import { findSmallTargets, toSource, sourceContinue } from '../lib.mjs';

const SLUG = 'satisfying-build-v2';
export default {
  name: 'Media Lab Satisfying Build: the gallery card makes a 12 s project of three scenes (Burst · Build · Complete), the first frame is the whole model and the end returns to it, Variant changes the preview, the export checks show the staged-order line, the export ends with a 12 s video and a sound-effects track, phone 390px',
  tags: ['media', 'studio', 'a11y', 'mobile', 'tplv3'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0' || process.env.E2E_TPL_V3 === '0') return; // 꺼진 모습은 API 단위 테스트
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now(); const handle = `e2e_build_${stamp.toString(36)}`;
    const cookie = randomBytes(24).toString('base64url');
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-build-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Build Maker', '${handle}' from u returning user_id),
      en as (insert into entitlements (user_id, kind, "limit", period, source, starts_at, ends_at, note)
        select user_id, k, 500, 'once', 'grant', now() - interval '1 minute', null, 'e2e: the build scenario starts an export' from pr, (values ('media_video_monthly'), ('media_image_monthly')) v(k) returning user_id),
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
      if (!await sampleCard.count()) throw new Error('182: this database has no sample model — seed it with LITOR_PACK_BIN');
      await sampleCard.click();
      await p.locator('.lf-mwiz__row').first().click();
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
    const pickBuild = async (page) => {
      const c = card(page, SLUG);
      expect(await c.count() === 1, 'the Satisfying Build card is not in the gallery (is MEDIA_TEMPLATES_V3 on?)');
      expect((await c.innerText()).includes('Satisfying Build'), `the card text: ${await c.innerText()}`);
      await c.scrollIntoViewIfNeeded(); await c.click();
      await page.locator(`[data-testid=quick-preview][data-template="${SLUG}"]`).waitFor({ timeout: 30000 });
      await page.locator('.ult-toast').filter({ hasText: 'Template changed to Satisfying Build' }).waitFor();
    };

    try {
      // 1. 프로젝트 A: Satisfying Build → 12초 · 장면 셋 · 저장된 스냅샷의 이름
      const idA = await makeProject(`Build A ${stamp.toString(36)}`);
      await pickBuild(p);
      const sA = await savedSnap(p, idA, (x) => x.templateSlug === SLUG, 'Satisfying Build saved');
      expect(sA.durationFrames === sA.fps * 12, `the project is ${sA.durationFrames} frames at ${sA.fps} fps, not 12 s`);
      expect(sA.scenes.length === 3 && sA.scenes.map((x) => x.name).join('/') === 'Burst/Build/Complete', `scenes: ${sA.scenes.map((x) => x.name).join(' / ')}`);
      const lines = await stripLines(p);
      expect(lines.length === 3 && /Burst/.test(lines[0]) && /Build/.test(lines[1]) && /Complete/.test(lines[2]), `the scene strip: ${lines.join(' | ')}`);
      expect(!(await p.locator('main, body').first().innerText()).toLowerCase().includes('visual build'), 'a "visual build" label shows on the screen');
      const max = Number(await p.locator('.lf-mq-transport__scrub').first().getAttribute('max'));
      expect(max === sA.durationFrames - 1, `the scrubber ends at ${max}, the project has ${sA.durationFrames} frames`);

      // 2. 그림: 첫 프레임(Hook) = 모여 있는 모델 · Build 한가운데는 다른 그림(부품이 날아 오는 중) · 끝은 처음 구도로 돌아옴
      const burst = sA.scenes[0]; const build = sA.scenes[1]; const done = sA.scenes[2];
      const first = await at(p, 0);
      const flying = await at(p, build.startFrame + Math.round(build.durationFrames * 0.6));
      const last = await at(p, max);
      expect(first.scene === 'Burst' && flying.scene === 'Build' && last.scene === 'Complete', `scene names: ${first.scene} · ${flying.scene} · ${last.scene}`);
      expect(dist(first.px, flying.px) > MOVED, 'the Build frame looks like the first frame — no part is in flight');
      // Complete은 엔딩 카드의 모델 크기 기준 때문에 처음보다 조금 가까이 선다 (같은 방위 · 고도) — 그래서 화소 차이의 허용이 넓다. 같은 모델이 보이는 장면이라는 것만 본다 (빈 무대와는 확실히 다르고, 처음 모습과 가깝다)
      expect(dist(first.px, last.px) < SAME * 10, `the last frame is not close to the first (diff ${dist(first.px, last.px).toFixed(2)}) — the end does not return to the starting view`);
      const hidden = await at(p, burst.startFrame + burst.durationFrames - 1);
      expect(dist(first.px, hidden.px) > MOVED, 'the end of the Burst looks like its first frame — the model did not burst apart');
      const rainMid = flying.px;
      expect(done.startFrame >= build.startFrame + build.durationFrames - 1, 'the Complete scene starts before Build ends');

      // 3. Variant: Rain(기본) 말고 Magnetic을 direction.motion.variant로 넣은 프로젝트 B — 같은 Build 프레임이 다른 그림, 길이는 그대로 12초
      //    Make it yours의 Variant 칩은 S2 몫이라 아직 없다. 템플릿을 고르면 direction.motion.variant를 이어받는 경로(applyTemplate)를 쓴다
      const idB = await makeProject(`Build B ${stamp.toString(36)}`);
      await card(p, 'exploded-view').click(); // 스냅샷이 저장되게 (처음 저장될 때까지 DB에 없다)
      await savedSnap(p, idB, (x) => x.templateSlug === 'exploded-view', 'Exploded View saved');
      await p.waitForTimeout(1200);
      const upd = sqlRun(`update media_projects set snapshot = snapshot || jsonb_build_object('direction',
        (case when jsonb_typeof(snapshot->'direction') = 'object' then snapshot->'direction' else '{"frontYawDeg":null}'::jsonb end)
        || jsonb_build_object('motion', coalesce(snapshot->'direction'->'motion', '{}'::jsonb) || '{"variant":"magnetic"}'::jsonb)), revision = revision + 1 where id = '${idB}' returning id`);
      expect(upd === idB, `the snapshot update did not hit the project (${JSON.stringify(upd)} vs ${idB})`);
      await p.goto(`${base}/studio/media/projects/${idB}/edit`); await h1(p).waitFor(); await skipTour(p);
      await card(p, 'cinematic-reveal').waitFor({ timeout: 30000 });
      await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 }).catch(() => undefined);
      await pickBuild(p);
      const sB = await savedSnap(p, idB, (x) => x.templateSlug === SLUG, 'Satisfying Build (Magnetic) saved');
      expect(sB.direction?.motion?.variant === 'magnetic', `the variant was not kept: ${JSON.stringify(sB.direction)}`);
      expect(sB.durationFrames === sA.durationFrames && sB.scenes.length === 3, `Magnetic changed the length or the scenes: ${sB.durationFrames} frames, ${sB.scenes.length} scenes`);
      const magMid = await at(p, sB.scenes[1].startFrame + Math.round(sB.scenes[1].durationFrames * 0.6));
      expect(dist(rainMid, magMid.px) > MOVED, `Rain and Magnetic show the same Build frame (diff ${dist(rainMid, magMid.px).toFixed(2)})`);
      const magFirst = await at(p, 0);
      expect(dist(first.px, magFirst.px) < SAME * 4, `the Burst first frame differs between the Variants (diff ${dist(first.px, magFirst.px).toFixed(2)}) — the Hook should be the same whole model`);

      // 4. 내보내기 패널(프로젝트 A): 확인 목록에 순서 안내 한 줄(ok) · 노란 경고가 아니다
      await openExport(p, base, `/studio/media/projects/${idA}`); await skipTour(p);
      let staged = null;
      for (let i = 0; i < 30 && !staged; i++) { staged = (await checks(p)).find((x) => x.text.includes('The parts go together in a staged order')); if (!staged) await p.waitForTimeout(200); }
      expect(!!staged, `the export checks have no staged-order line: ${JSON.stringify(await checks(p))}`);
      expect(staged.state === 'ok', `the staged-order line is ${staged.state}, not an info line`);
      expect(staged.text.includes('It isn’t your model’s real build steps.'), `the staged-order line says: ${staged.text}`);
      await axe(p, 'dark export panel', '[data-testid=export-panel]');

      // 5. 끝까지 내보내기: 영상 12초 · 소리 트랙(템플릿 기본 효과음: 최종 찰칵 포함)
      await panel(p).getByRole('radio', { name: '1:1' }).click(); await panel(p).getByRole('radio', { name: '720p' }).click(); await panel(p).getByRole('radio', { name: '24 fps' }).click();
      await exportSettled(p);
      await startExport(p, null); await exportReady(p, 480000);
      await panel(p).getByRole('heading', { name: 'Your video is ready' }).waitFor();
      const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), panel(p).getByTestId('export-download').click()]);
      const file = `${artifacts}/182-build.mp4`; await d.saveAs(file);
      const info = readMedia(new Uint8Array(await readFile(file)));
      expect(info?.format === 'mp4', `the export is not an MP4: ${JSON.stringify(info)}`);
      // 영상은 12초 + 브랜드 엔딩 카드 3초 (엔딩은 기본 켬 — Cinematic의 18 + 3초와 같다)
      expect(Math.abs((info.durationSec ?? 0) - (12 + OUTRO_CONFIG.seconds)) < 0.3, `the video is ${info.durationSec}s, not 12 s + the ${OUTRO_CONFIG.seconds} s ending card`);
      expect(!!info.audio && info.audio.channels === 2, `the export has no stereo sound-effects track: ${JSON.stringify(info.audio)}`);
      const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,duration', '-of', 'json', file], { encoding: 'utf8' });
      if (probe.status === 0) {
        const streams = JSON.parse(probe.stdout).streams;
        const au = streams.find((s) => s.codec_type === 'audio'); const vi = streams.find((s) => s.codec_type === 'video');
        expect(!!au && !!vi && Math.abs(Number(au.duration) - Number(vi.duration)) < 0.2, `ffprobe streams: ${probe.stdout}`);
        const vol = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' });
        const mv = /max_volume: (-?[\d.]+) dB/.exec(vol.stderr ?? '');
        expect(!!mv && Number(mv[1]) > -50, `the sound track is silent (max_volume ${mv?.[1]} dB)`);
        console.log(`182 export: video ${vi.duration}s, audio ${au.duration}s, max_volume ${mv?.[1]} dB`);
      } else console.log('ffprobe is not available — the audio length and level checks were skipped');

      // 6. 라이트 · 휴대폰 390px
      const light = await open('light', { width: 1440, height: 900 });
      const l = ready(await light.newPage());
      await l.goto(`${base}/studio/media/projects/${idA}/edit`); await preview(l).waitFor({ timeout: 30000 }); await skipTour(l);
      await axe(l, 'light editor');
      await light.close();
      const phone = await open('dark', { width: 390, height: 844 }, { isMobile: true, hasTouch: true });
      const m = ready(await phone.newPage());
      await m.goto(`${base}/studio/media/projects/${idA}/edit`); await preview(m).waitFor({ timeout: 30000 }); await skipTour(m); await settle(m);
      expect((await m.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1, 'the phone editor scrolls sideways');
      expect((await preview(m).getAttribute('data-template')) === SLUG, 'the phone editor did not open Satisfying Build');
      const tiny = (await m.evaluate(findSmallTargets)).filter((s) => !s.inline && /tpl-card|Satisfying Build/.test(s.sel + s.name));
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
