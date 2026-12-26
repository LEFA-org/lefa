// Media Lab 카메라 시작 · 끝 지점 (Template 장면 줄 아래, E2E_ASM=1 — 조립 템플릿의 후크 · 조립 · 등장): 후크를 고르면 장면 줄 아래에 "Camera start" · "Camera end"(조립 장면에는 없다) →
// 미리보기를 돌려 "Set from preview"로 시작을, 끝으로 가서 돌린 뒤 끝을 정한다 → 저장은 카메라 키프레임 둘 + 정한 쪽 표시 → 카메라가 시작에서 끝까지 간다(가운데는 둘 사이 · 미리보기 = 저장된 장면) →
// 새로 고쳐도 그대로 · "Go there"는 그 자리로 · "Back to auto"는 한쪽씩(둘 다면 예전 카메라 그대로) · 되돌리기 한 단계 · axe(다크 · 라이트) · 휴대폰 390px(가로 스크롤 없음 · 44px).
// 이 시나리오만의 새 계정(e2e-*@lefa.local — 끝나면 e2e:cleanup이 지운다)으로 돈다. 3D 샘플 모델이 필요하다(e2e:isolated가 LITOR_PACK_BIN으로 시드한다).
// 스크린샷: E2E_SHOTS=1 E2E_SHOT_DIR=<폴더>
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { AxeBuilder } from '@axe-core/playwright';
import { findSmallTargets, sourceContinue, toSource } from '../lib.mjs';

const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
export default {
  name: 'Media Lab camera start and end: the hook and reveal scenes show them (the assembly scene does not), setting both stores two keyframes and the camera goes start to end, they survive a reload, Go there and Back to auto work, one Undo takes a step back, light and dark pass axe and the phone has no sideways scroll and 44 px targets',
  tags: ['media', 'studio', 'a11y', 'mobile', 'tplv3'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0' || process.env.E2E_TPL_V3 === '0') return;
    if (process.env.E2E_ASM !== '1') return; // 조립 템플릿(후크 · 조립 · 등장)이 필요하다
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now(); const handle = `e2e_cam_${stamp.toString(36)}`;
    const cookie = randomBytes(24).toString('base64url');
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-cam-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Camera Maker', '${handle}' from u returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '2 hours' from pr returning user_id)
      select user_id from s`);
    const open = async (theme, viewport, extra = {}) => {
      const ctx = await b.newContext({ viewport, ...extra });
      await ctx.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: theme, url: base }]);
      return ctx;
    };
    const dark = await open('dark', { width: 1440, height: 1000 });
    const p = ready(await dark.newPage());
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations({ subtree: true }).filter((x) => x.effect?.getComputedTiming().iterations !== Infinity).map((x) => x.finished.catch(() => undefined))));
    const axe = async (page, label, scope) => {
      await settle(page);
      const ab = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']); if (scope) ab.include(scope);
      const r = await ab.analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') { const dir = process.env.E2E_SHOT_DIR ?? artifacts; mkdirSync(dir, { recursive: true }); await page.screenshot({ path: `${dir}/${n}.png` }); } };
    const small = async (page, label, scope) => {
      await settle(page);
      const list = (await page.evaluate(findSmallTargets)).filter((s) => !s.inline && scope.test(s.sel + s.name));
      expect(!list.length, `${label}: targets under 44px: ${list.slice(0, 6).map((s) => `${s.sel} ${s.name} ${s.w}×${s.h}`).join(', ')}`);
    };
    const noSideways = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `${label}: the page scrolls sideways`);
    const skipTour = async (page) => { for (let i = 0; i < 3; i++) { const t = page.getByRole('button', { name: 'Skip tour' }); if (await t.count()) { await t.first().click().catch(() => undefined); await page.waitForTimeout(400); } } };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const preview = (page) => page.getByTestId('quick-preview');
    const snapshotOf = (id) => JSON.parse(sqlRun(`select coalesce(snapshot::text, 'null') from media_projects where id = '${id}'`));
    const sceneOf = (s, i) => [...s.scenes].sort((x, y) => x.order - y.order)[i];
    const savedSnap = async (page, id, pred, label) => {
      for (let i = 0; i < 60; i++) { const s = snapshotOf(id); if (s && pred(s)) return s; await page.waitForTimeout(500); }
      throw new Error(`${label}: the saved project does not have it`);
    };
    const row = (page, side) => page.getByTestId(`camera-end-${side}`);
    const state = (page, side) => page.getByTestId(`camera-end-${side}-state`).innerText();
    // 카메라 읽기: data-camera = 위치 3 + 바라보는 점 3 (mm)
    const camera = async (page) => (await preview(page).getAttribute('data-camera'))?.split(',').map(Number) ?? null;
    const still = async (page, ms = 600) => {
      let prev = null; let since = Date.now(); const end = Date.now() + 15000;
      while (Date.now() < end) { const c = (await camera(page))?.join(','); if (c !== prev) { prev = c; since = Date.now(); } else if (Date.now() - since >= ms) return c.split(',').map(Number); await page.waitForTimeout(50); }
      throw new Error('the camera never settled');
    };
    const dist2 = (a, c) => Math.hypot(...a.map((v, i) => v - c[i]));
    const frameOf = (page) => page.getByTestId('editor-scrub').count().then(() => preview(page).getAttribute('data-frame'));
    mkdirSync(artifacts, { recursive: true });

    try {
      // 프로젝트: 조립 템플릿 (덩어리 화면은 추천대로 넘긴다)
      await p.goto(`${base}/studio/media/new?template=assembly`);
      await toSource(h1(p)); await p.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 30000 }); await skipTour(p);
      const sampleCard = p.locator('label.lf-mwiz__card', { hasText: 'Try a sample' });
      if (!await sampleCard.count()) throw new Error('260: this database has no sample model — seed it with LITOR_PACK_BIN');
      await sampleCard.click();
      await p.locator('.lf-mwiz__row', { hasText: 'Gingerbread House' }).click();
      await sourceContinue(p);
      await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
      await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
      await p.getByLabel('Project name').fill(`Camera ends ${stamp.toString(36)}`);
      await p.getByRole('button', { name: 'Create project' }).click();
      await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 60000 });
      const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
      const chunks = p.getByTestId('chunks-screen');
      if (await chunks.waitFor({ timeout: 20000 }).then(() => true, () => false)) { await p.getByTestId('chunks-build').click(); await chunks.waitFor({ state: 'detached' }); }
      await skipTour(p);
      await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 90000 }).catch(() => undefined);
      const strip = p.getByTestId('strip-scene'); await strip.nth(2).waitFor({ timeout: 60000 });
      expect(await strip.count() === 3, `the scene strip has ${await strip.count()} scenes`);

      // 1. 후크: 장면 줄 바로 아래에 시작 · 끝 (둘 다 Auto) · 조립 장면에는 없다 · 등장에는 있다
      await strip.nth(0).click();
      await p.getByTestId('camera-ends').waitFor({ timeout: 15000 });
      const below = await p.evaluate(() => { const a = document.querySelector('[data-testid="scene-strip"]').getBoundingClientRect(); const c = document.querySelector('[data-testid="camera-ends"]').getBoundingClientRect(); return c.top >= a.bottom - 1; });
      expect(below, 'the camera start and end are not under the scene strip');
      expect(await state(p, 'start') === 'Auto' && await state(p, 'end') === 'Auto', 'the camera points do not start on Auto');
      expect(await p.getByTestId('camera-end-start-auto').count() === 0, 'Back to auto shows while nothing is set');
      await strip.nth(1).click(); await p.getByTestId('camera-ends').waitFor({ state: 'detached', timeout: 10000 });
      await strip.nth(2).click(); await p.getByTestId('camera-ends').waitFor({ timeout: 10000 });
      await strip.nth(0).click(); await p.getByTestId('camera-ends').waitFor();
      await shot(p, '카메라지점-01-후크-자동'); await axe(p, 'dark camera ends, auto', '[data-testid=camera-ends]');
      const autoStart = await still(p);

      // 2. 시작: 미리보기를 끌어 돌린 뒤 "Set from preview" → 키프레임 둘 + 표시
      const dragView = async (dx) => {
        const box = await p.getByTestId('camera-drag').boundingBox(); const x0 = box.x + box.width / 2, y0 = box.y + box.height / 2;
        await p.mouse.move(x0, y0); await p.mouse.down();
        for (let i = 1; i <= 8; i++) { await p.mouse.move(x0 + (dx * i) / 8, y0 + 6 * i); await p.waitForTimeout(25); }
        await p.mouse.up();
      };
      await dragView(160); const turnedStart = await still(p);
      expect(dist2(autoStart, turnedStart) > 50, 'dragging the preview did not turn the camera');
      // 끌기는 둘러보기만: 저장되지 않고 예전 카메라 도크도 뜨지 않는다
      await p.waitForTimeout(1500);
      const unsaved = snapshotOf(id); // 아직 한 번도 저장하지 않았으면 null
      expect(!unsaved || (sceneOf(unsaved, 0).cameraTrack.keyframes.length === 0 && !sceneOf(unsaved, 0).cameraTrack.options.path), 'dragging alone saved the camera');
      expect(await p.getByTestId('camera-editor').count() === 0, 'the old camera dock opened');
      expect((await p.getByTestId('camera-ends-hint').innerText()).startsWith('Not saved yet'), 'the hint does not say the view is not saved');
      await shot(p, '카메라지점-00-둘러보는-중');
      await p.getByTestId('camera-end-start-set').click();
      const s1 = await savedSnap(p, id, (s) => sceneOf(s, 0).cameraTrack.keyframes.length === 2, 'start saved');
      const k1 = sceneOf(s1, 0).cameraTrack; const dur = sceneOf(s1, 0).durationFrames; const t0 = sceneOf(s1, 0).startFrame;
      expect(k1.keyframes[0].frame === 0 && k1.keyframes[1].frame === dur - 1 && k1.keyframes.every((k) => k.easing === 'ease-in-out'), `the saved keyframes: ${JSON.stringify(k1.keyframes.map((k) => [k.frame, k.easing]))}`);
      expect(k1.options.ends?.start === true && !k1.options.ends?.end, `the saved marks: ${JSON.stringify(k1.options.ends)}`);
      expect(await state(p, 'start') === 'Set by you' && await state(p, 'end') === 'Auto', 'the states after setting the start');
      expect(Math.abs(k1.keyframes[0].value.position[0] - turnedStart[0]) < 1, 'the stored start is not what the preview showed');
      // 시작에서 끝까지 한쪽만 정하면 끝은 지금의 자동 값
      await p.getByTestId('camera-end-end-go').click();
      await p.waitForFunction((f) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === String(f), t0 + dur - 1);
      const autoEnd = await still(p);
      expect(dist2(autoEnd, k1.keyframes[1].value.position.concat(k1.keyframes[1].value.target)) < 2, 'the untouched end is not the automatic end');

      // 3. 끝: 끝으로 가서 돌린 뒤 정한다
      await dragView(-220); const turnedEnd = await still(p);
      expect(dist2(autoEnd, turnedEnd) > 50, `dragging at the end did not turn the camera: ${await p.evaluate(() => { const d = document.querySelector('[data-testid="camera-drag"]'); const q = document.querySelector('[data-testid="quick-preview"]'); return JSON.stringify({ hit: d ? [d.dataset.editing, d.dataset.side, d.dataset.locked] : null, frame: q?.dataset.frame, note: document.querySelector('[data-testid="camera-note"]')?.textContent }); })}`);
      await p.getByTestId('camera-end-end-set').click();
      const s2 = await savedSnap(p, id, (s) => sceneOf(s, 0).cameraTrack.options.ends?.end === true, 'end saved');
      const k2 = sceneOf(s2, 0).cameraTrack; expect(k2.options.ends.start === true && k2.keyframes.length === 2, 'setting the end lost the start');
      expect(await state(p, 'start') === 'Set by you' && await state(p, 'end') === 'Set by you', 'the states after setting both');
      // 같은 장면의 다른 장면은 그대로
      expect(sceneOf(s2, 1).cameraTrack.keyframes.length === 0 && !sceneOf(s2, 1).cameraTrack.options.ends, 'the assembly scene camera changed');

      // 4. 시작 → 끝으로 한 번에: 처음 = 정한 시작 · 끝 = 정한 끝 · 가운데는 둘 사이 (이징으로 한쪽으로만 간다)
      await p.getByTestId('camera-end-start-go').click();
      await p.waitForFunction((f) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === String(f), t0);
      const atStart = await still(p); expect(dist2(atStart, turnedStart) < 3, 'Go there did not show the start');
      await p.getByTestId('editor-scrub').count();
      const dists = []; const sample = [0, 0.25, 0.5, 0.75, 1];
      for (const q of sample) {
        const f = t0 + Math.round((dur - 1) * q);
        await p.evaluate((v) => { const el = document.querySelector('[data-testid="editor-scrub"]') ?? document.querySelector('.lf-mq-transport__scrub'); if (!el) return; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); }, f);
        await p.waitForFunction((v) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === String(v), f);
        dists.push(dist2(await still(p, 300), turnedStart));
      }
      expect(dists[0] < 3 && dists.every((d, i) => i === 0 || d >= dists[i - 1] - 2), `the camera does not move one way from the start to the end: ${dists.map((x) => Math.round(x)).join(', ')}`);
      expect(dists[4] > dists[2] && dists[2] > dists[0], 'the middle is not between start and end');
      await shot(p, '카메라지점-02-시작-끝-정함'); await axe(p, 'dark camera ends, set', '[data-testid=camera-ends]');

      // 5. 새로 고쳐도 그대로 (저장 = 화면)
      await p.goto(`${base}/studio/media/projects/${id}/edit`); await preview(p).waitFor({ timeout: 30000 }); await skipTour(p);
      await p.getByTestId('strip-scene').nth(2).waitFor({ timeout: 60000 }); await p.getByTestId('strip-scene').nth(0).click(); await p.getByTestId('camera-ends').waitFor();
      expect(await state(p, 'start') === 'Set by you' && await state(p, 'end') === 'Set by you', 'the camera points did not survive a reload');

      // 움직임 보기: 장면 처음에서 끝까지 재생하고 끝에서 멈춘다
      await p.getByTestId('camera-ends-play').click();
      await p.waitForFunction((f) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === String(f), t0 + dur - 1, { timeout: 30000 });
      await p.waitForTimeout(600);
      expect(await preview(p).getAttribute('data-frame') === String(t0 + dur - 1), 'playing the move did not stop at the end of the scene');

      // 6. 되돌리기 한 단계 → 끝이 Auto로, 다시 정하지 않고 "Back to auto"로 시작도 Auto로 → 둘 다면 예전 카메라 그대로
      await p.getByRole('button', { name: 'Undo' }).first().click().catch(() => undefined);
      await p.getByTestId('camera-end-end-auto').click();
      await p.getByTestId('camera-end-start-auto').click();
      const s3 = await savedSnap(p, id, (s) => sceneOf(s, 0).cameraTrack.keyframes.length === 0, 'both back to auto');
      const { ends: _e, ...autoOptions } = k1.options;
      expect(JSON.stringify(sceneOf(s3, 0).cameraTrack.options) === JSON.stringify(autoOptions) && sceneOf(s3, 0).cameraTrack.preset === k1.preset, 'Back to auto on both did not give back the old camera exactly');
      expect(await state(p, 'start') === 'Auto' && await state(p, 'end') === 'Auto', 'the states after Back to auto');

      // 7. 등장 장면에도 (끝만 정하기)
      await p.getByTestId('strip-scene').nth(2).click(); await p.getByTestId('camera-ends').waitFor();
      await dragView(120); await p.getByTestId('camera-end-start-set').click();
      await savedSnap(p, id, (s) => sceneOf(s, 2).cameraTrack.options.ends?.start === true, 'reveal start saved');
      await p.getByRole('button', { name: 'Undo' }).first().click();
      await savedSnap(p, id, (s) => sceneOf(s, 2).cameraTrack.keyframes.length === 0, 'one Undo took the reveal start back');

      // 8. 휴대폰 390px
      const phone = await open('light', { width: 390, height: 844 }, { isMobile: true, hasTouch: true, userAgent: IPHONE_UA });
      const m = ready(await phone.newPage());
      try {
        await m.goto(`${base}/studio/media/projects/${id}/edit`); await preview(m).waitFor({ timeout: 30000 }); await skipTour(m); await settle(m);
        await m.getByTestId('camera-ends').waitFor({ timeout: 30000 });
        await noSideways(m, 'camera start and end at 390px'); await small(m, 'camera start and end on the phone', /camera-end/);
        await m.getByTestId('camera-end-start-set').click();
        await savedSnap(m, id, (s) => sceneOf(s, 0).cameraTrack.options.ends?.start === true, 'phone start saved');
        await settle(m); await noSideways(m, 'camera start and end at 390px, one set'); await small(m, 'camera start and end on the phone, one set', /camera-end/);
        await shot(m, '카메라지점-03-폰'); await axe(m, 'light phone camera ends', '[data-testid=camera-ends]');
      } finally { await phone.close(); }

      // 9. 라이트
      const light = await open('light', { width: 1440, height: 1000 }); const l = ready(await light.newPage());
      try {
        await l.goto(`${base}/studio/media/projects/${id}/edit`); await preview(l).waitFor({ timeout: 30000 }); await skipTour(l);
        await l.getByTestId('strip-scene').nth(0).click(); await l.getByTestId('camera-ends').waitFor({ timeout: 30000 });
        await shot(l, '카메라지점-04-라이트'); await axe(l, 'light camera ends', '[data-testid=camera-ends]');
      } finally { await light.close(); }
      expect(!a11y.length, `a11y: ${a11y.join(' ; ')}`);
    } finally { await dark.close(); }
  },
};
