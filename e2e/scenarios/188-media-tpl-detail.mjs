// Media Lab 템플릿 개편 S12 · Detail Edit (MEDIA_TEMPLATES_V3): 샘플 3D 모델 프로젝트 → 갤러리에서 Detail Edit을 고르면 9초 · 컷 여덟(Hook · Detail ×3 · Side pass · Descent · Reveal · Loop back) · 어느 컷도 0.5초보다 짧지 않다(전역 최소 장면 길이) ·
// 글자 줄(작품 이름 · 만든 이 · 부품 수)은 모두 숨김 · 미리보기 그림이 컷마다 다르고 끝 프레임은 첫 프레임으로 이어짐 → Mood 칩(Pure)이 모든 컷의 배경을 바꾸고 · Feel(Aggressive)이 저장됨 · 길이는 9초 그대로 →
// 끝까지 내보내기(영상 9초 + 브랜드 엔딩 카드 · 소리 트랙 = 템플릿 기본 효과음) → axe(라이트 · 다크) · 휴대폰 390px(가로 스크롤 없음 · 44px).
// 이 시나리오만의 새 계정(e2e-*@lefa.local — 끝나면 e2e:cleanup이 지운다)으로 돈다. 3D 샘플 모델이 필요하다(e2e:isolated가 LITOR_PACK_BIN으로 시드한다).
// 꺼진 모습(MEDIA_TEMPLATES_V3 꺼짐)은 별도 서버가 필요해 API 단위 테스트(media-tpl-detail)가 잠근다
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { AxeBuilder } from '@axe-core/playwright';
import { readMedia } from '../../apps/api/src/lib/media-files.ts';
import { OUTRO_CONFIG } from '../../apps/api/src/lib/media-outro-config.ts';
import { exportReady, exportSettled, openExport, startExport } from '../export-panel.mjs';
import { findSmallTargets, toSource, sourceContinue } from '../lib.mjs';

const SLUG = 'detail-edit';
export default {
  name: 'Media Lab Detail Edit: the gallery card makes a 9 s project of eight cuts on the beat grid (none under 0.5 s), the text lines are hidden, the last frame leads back to the first, Mood and Feel rewrite it, the export ends with a 9 s video and a sound-effects track, phone 390px',
  tags: ['media', 'studio', 'a11y', 'mobile', 'tplv3'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0' || process.env.E2E_TPL_V3 === '0') return; // 꺼진 모습은 API 단위 테스트
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now(); const handle = `e2e_detail_${stamp.toString(36)}`;
    const cookie = randomBytes(24).toString('base64url');
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-detail-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Detail Maker', '${handle}' from u returning user_id),
      en as (insert into entitlements (user_id, kind, "limit", period, source, starts_at, ends_at, note)
        select user_id, k, 500, 'once', 'grant', now() - interval '1 minute', null, 'e2e: the detail-edit scenario starts an export' from pr, (values ('media_video_monthly'), ('media_image_monthly')) v(k) returning user_id),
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
      if (!await sampleCard.count()) throw new Error('188: this database has no sample model — seed it with LITOR_PACK_BIN');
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
    const pickDetail = async (page) => {
      const c = card(page, SLUG);
      expect(await c.count() === 1, 'the Detail Edit card is not in the gallery (is MEDIA_TEMPLATES_V3 on?)');
      expect((await c.innerText()).includes('Detail Edit'), `the card text: ${await c.innerText()}`);
      await c.scrollIntoViewIfNeeded(); await c.click();
      await page.locator(`[data-testid=quick-preview][data-template="${SLUG}"]`).waitFor({ timeout: 30000 });
      await page.locator('.ult-toast').filter({ hasText: 'Template changed to Detail Edit' }).waitFor();
    };

    const sceneBg = (id) => sql2(`select string_agg(distinct s->'environment'->>'background', ',') from media_projects, jsonb_array_elements(snapshot->'scenes') s where id = '${id}'`);
    const sql2 = sqlRun;
    const saved = (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });

    try {
      // 1. 프로젝트: Detail Edit → 9초 · 컷 여덟 · 컷마다 0.5초 이상 · 글자 줄 숨김 · 저장된 스냅샷의 모양
      const id = await makeProject(`Detail ${stamp.toString(36)}`);
      await pickDetail(p);
      const s0 = await savedSnap(p, id, (x) => x.templateSlug === SLUG, 'Detail Edit saved');
      expect(s0.durationFrames === s0.fps * 9, `the project is ${s0.durationFrames} frames at ${s0.fps} fps, not 9 s`);
      const names = s0.scenes.map((x) => x.name);
      expect(s0.scenes.length === 8 && names[0] === 'Hook' && names[4] === 'Side pass' && names[5] === 'Descent' && names[6] === 'Reveal' && names[7] === 'Loop back', `scenes: ${names.join(' / ')}`);
      expect(s0.scenes.every((x) => x.durationFrames / s0.fps >= 0.5 - 1e-9), `a cut is under 0.5 s: ${s0.scenes.map((x) => (x.durationFrames / s0.fps).toFixed(2)).join(', ')}`);
      expect(s0.scenes.reduce((a, x) => a + x.durationFrames, 0) === s0.durationFrames, 'the cuts do not add up to the length');
      const textTracks = s0.tracks.filter((t) => t.type === 'text');
      expect(textTracks.length > 0 && textTracks.every((t) => t.hidden === true), `a text line is not hidden: ${JSON.stringify(textTracks.map((t) => [t.id, t.hidden]))}`);
      const kinds = s0.scenes.map((x) => x.transition.kind ?? x.transition.type);
      expect(kinds.filter((k) => k === 'push').length === 6 && kinds.every((k) => k === 'push' || k === 'cut'), `transitions: ${kinds.join(', ')} — one kind only`);
      expect(s0.scenes.slice(1, -1).every((x) => x.transition.kind === 'push'), 'the cuts are not all joined by the same Whip Pan');
      const lines = await stripLines(p);
      expect(lines.length === 8, `the scene strip has ${lines.length} cuts: ${lines.join(' | ')}`);
      const max = Number(await p.locator('.lf-mq-transport__scrub').first().getAttribute('max'));
      expect(max === s0.durationFrames - 1, `the scrubber ends at ${max}, the project has ${s0.durationFrames} frames`);

      // 2. 그림: 컷마다 다른 그림 · 끝 프레임은 처음 구도로 이어진다 (한 칸 모자란 곳)
      const picks = s0.scenes.map((x) => x.startFrame + Math.floor(x.durationFrames / 2));
      const shots = []; for (const f of [0, ...picks, max]) shots.push(await at(p, f));
      const distinct = new Set(shots.slice(1, -1).map((x) => x.px.join(','))).size;
      expect(distinct >= 7, `only ${distinct} different pictures among the 8 cut middles — the cuts look alike`);
      const first = shots[0]; const last = shots[shots.length - 1];
      expect(first.scene === 'Hook' && last.scene === 'Loop back', `scene names: ${first.scene} · ${last.scene}`);
      expect(dist(first.px, last.px) < SAME * 2, `the last frame is not next to the first (diff ${dist(first.px, last.px).toFixed(2)}) — the loop does not close`);
      expect(dist(first.px, shots[1 + 5].px) > MOVED, 'the Descent looks like the Hook');
      await axe(p, 'dark editor');

      // 3. Mood: Look의 Mood 칩이 모든 컷의 배경을 바꾼다 (길이 9초 · 컷 여덟은 그대로) — Default로 돌아가면 Midnight(어두운 스튜디오)
      const toggleLook = async () => { if (!(await p.getByTestId('mood-chips').isVisible())) await p.getByTestId('mi-look-toggle').click(); };
      await toggleLook(); await p.getByTestId('mood-chips').getByRole('button', { name: /Pure/ }).click(); await saved(p); await p.waitForTimeout(1500);
      const pure = await savedSnap(p, id, (x) => x.direction?.atmosphere === 'pure', 'the Pure mood saved');
      expect(sceneBg(id) === 'studio_light', `the Pure mood did not repaint every cut: ${sceneBg(id)}`);
      expect(pure.durationFrames === s0.durationFrames && pure.scenes.length === 8, 'Pure changed the length or the cuts');
      const pureMid = await at(p, picks[6]);
      expect(dist(shots[1 + 6].px, pureMid.px) > MOVED, 'Pure shows the same picture as Midnight');
      await toggleLook(); await p.getByTestId('mood-chips').getByRole('button', { name: 'Default' }).click(); await saved(p); await p.waitForTimeout(1500);
      expect(sceneBg(id) === 'studio_dark', `Default did not bring back the dark studio: ${sceneBg(id)}`);

      // 4. Feel: Aggressive가 direction.motion.feel로 저장되고 영상은 그대로 9초 · 컷 여덟
      if (!(await p.getByTestId('feel-seg').isVisible())) { const tg = p.getByTestId('mi-motion-toggle'); if (await tg.count()) await tg.click(); }
      await p.getByTestId('feel-seg').getByRole('radio', { name: 'Aggressive' }).click(); await saved(p);
      const bold = await savedSnap(p, id, (x) => x.direction?.motion?.feel === 'bold', 'the Aggressive feel saved');
      expect(bold.durationFrames === s0.durationFrames && bold.scenes.length === 8, 'Aggressive changed the length or the cuts');
      await p.getByTestId('feel-seg').getByRole('radio', { name: 'Dynamic' }).click(); await saved(p);

      // 5. 내보내기 패널: 확인 목록에 엔딩 · 리듬 경고가 없다 (이 템플릿은 두 점검을 끈다)
      await openExport(p, base, `/studio/media/projects/${id}`); await skipTour(p);
      await p.waitForTimeout(1500);
      const list = await checks(p);
      expect(!list.some((x) => /ending is too short|is short for its text/.test(x.text)), `the export checks flag the ending or the rhythm: ${JSON.stringify(list)}`);
      await axe(p, 'dark export panel', '[data-testid=export-panel]');

      // 6. 끝까지 내보내기: 영상 9초 + 브랜드 엔딩 카드 · 소리 트랙(템플릿 기본 효과음: Whip Pan의 휙 소리)
      await panel(p).getByRole('radio', { name: '1:1' }).click(); await panel(p).getByRole('radio', { name: '720p' }).click(); await panel(p).getByRole('radio', { name: '24 fps' }).click();
      await exportSettled(p);
      await startExport(p, null); await exportReady(p, 480000);
      await panel(p).getByRole('heading', { name: 'Your video is ready' }).waitFor();
      const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), panel(p).getByTestId('export-download').click()]);
      const file = `${artifacts}/188-detail.mp4`; await d.saveAs(file);
      const info = readMedia(new Uint8Array(await readFile(file)));
      expect(info?.format === 'mp4', `the export is not an MP4: ${JSON.stringify(info)}`);
      expect(Math.abs((info.durationSec ?? 0) - (9 + OUTRO_CONFIG.seconds)) < 0.3, `the video is ${info.durationSec}s, not 9 s + the ${OUTRO_CONFIG.seconds} s ending card`);
      expect(!!info.audio && info.audio.channels === 2, `the export has no stereo sound-effects track: ${JSON.stringify(info.audio)}`);
      const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,duration', '-of', 'json', file], { encoding: 'utf8' });
      if (probe.status === 0) {
        const streams = JSON.parse(probe.stdout).streams;
        const au = streams.find((s) => s.codec_type === 'audio'); const vi = streams.find((s) => s.codec_type === 'video');
        expect(!!au && !!vi && Math.abs(Number(au.duration) - Number(vi.duration)) < 0.2, `ffprobe streams: ${probe.stdout}`);
        console.log(`188 export: video ${vi.duration}s, audio ${au.duration}s`);
      } else console.log('ffprobe is not available — the audio length check was skipped');

      // 7. 라이트 · 휴대폰 390px
      const light = await open('light', { width: 1440, height: 900 });
      const l = ready(await light.newPage());
      await l.goto(`${base}/studio/media/projects/${id}/edit`); await preview(l).waitFor({ timeout: 30000 }); await skipTour(l);
      await axe(l, 'light editor');
      await light.close();
      const phone = await open('dark', { width: 390, height: 844 }, { isMobile: true, hasTouch: true });
      const m = ready(await phone.newPage());
      await m.goto(`${base}/studio/media/projects/${id}/edit`); await preview(m).waitFor({ timeout: 30000 }); await skipTour(m); await settle(m);
      expect((await m.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1, 'the phone editor scrolls sideways');
      expect((await preview(m).getAttribute('data-template')) === SLUG, 'the phone editor did not open Detail Edit');
      const tiny = (await m.evaluate(findSmallTargets)).filter((s) => !s.inline && /tpl-card|Detail Edit/.test(s.sel + s.name));
      expect(!tiny.length, `phone: gallery targets under 44px: ${tiny.slice(0, 4).map((s) => `${s.sel} ${s.w}×${s.h}`).join(', ')}`);
      await axe(m, 'phone editor');
      await phone.close();

      // 8. 전역 최소 장면 길이 0.5초: Fine-tune 편집기(?mode=fine)의 Scene 패널 Length에 0.5 s가 있고, 고르면 그 장면이 15프레임(0.5초)으로 저장된다 (옛 최소는 1초였다) — 프로젝트는 그만큼 짧아진다
      await p.goto(`${base}/studio/media/projects/${id}/edit?mode=fine`); await h1(p).waitFor({ timeout: 20000 }); await skipTour(p);
      const rail = p.getByRole('navigation', { name: 'Tools' });
      if (!(await p.getByTestId('side-scene').count())) { await rail.getByRole('button', { name: 'Scenes' }).click(); }
      await p.getByTestId('side-scene').first().waitFor({ timeout: 20000 });
      expect(await p.getByTestId('side-scene').count() === 8, `the Scenes list has ${await p.getByTestId('side-scene').count()} cuts, not 8`);
      await p.getByTestId('side-scene').nth(6).click();
      const lenSel = p.locator('.lf-mle-inspector').getByTestId('panel-scene').getByLabel('Length');
      const opts = await lenSel.locator('option').allInnerTexts();
      expect(opts[0].trim() === '0.5 s', `the Length choices start with ${JSON.stringify(opts.slice(0, 3))}, not 0.5 s`);
      await lenSel.selectOption('0.5'); await saved(p);
      const short = await savedSnap(p, id, (x) => x.scenes.some((y) => y.name === 'Reveal' && y.durationFrames === x.fps / 2), 'a 0.5 s scene saved');
      expect(short.durationFrames === s0.durationFrames - (s0.scenes[6].durationFrames - short.fps / 2), `the project length is ${short.durationFrames} after the Reveal shrank to 0.5 s`);
      expect(short.scenes.every((x) => x.durationFrames >= short.fps / 2), 'a scene is shorter than 0.5 s after the edit');

      expect(!errors.length, `page errors: ${errors.slice(0, 3).join(' | ')}`);
      expect(!a11y.length, `a11y: ${a11y.join(' ; ')}`);
    } finally {
      await dark.close().catch(() => undefined);
    }
  },
};
