// Media Lab 템플릿 개편 S11 — 렌즈 효과 (피사계 심도 · 속도 블러): 장면의 Scene.lens가 미리보기 캔버스와 내보내기 그림(renderProject — 영상과 같은 paintFrame)에 같은 모습으로 나온다.
// 렌즈가 없거나 비었거나 조리개 0이면 내보낸 그림이 한 픽셀도 다르지 않다(해시 같음) · 느린 장면은 속도 블러를 켜도 같다 · 켜면 흐려진다(또렷함이 줄고 초점 쪽은 남는다) · 투명 PNG의 알파가 지켜진다.
// 소프트웨어 GL(SwiftShader)에서는 렌즈 효과를 건너뛰는 것이 약속이라, 그때는 "켜도 그림이 같다"를 확인한다. 화면(UI)은 없다 — 템플릿이 값을 채우는 일은 다음 슬라이스라 여기서는 스냅샷에 lens를 직접 넣는다.
// E2E Car 프로젝트를 만들고 끝나면 지운다
import { execFileSync } from 'node:child_process';
import { sourceContinue, toSource } from '../lib.mjs';

const RUN = Date.now().toString(36);
const D = (aperture, at = 'target') => ({ dof: { aperture, focus: [{ frame: 0, at }] } });
export default {
  name: 'Media Lab template overhaul S11: lens effects — DOF and speed blur show on the preview and the exported picture, off = pixel-identical, slow shots stay sharp, alpha kept, software GL skips safely',
  tags: ['media', 'studio', 'tpl-lens'],
  async run({ p, base, expect, ready }) {
    if (process.env.E2E_MEDIA_V2 === '0' || process.env.E2E_TPL_V3 === '0') return;
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const preview = (page) => page.getByTestId('quick-preview');
    const modelReady = (page) => page.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 90000 });
    const skipTour = async (page) => { for (let i = 0; i < 3; i++) { const t = page.getByRole('button', { name: 'Skip tour' }); if (await t.count()) { await t.first().click().catch(() => undefined); await page.waitForTimeout(400); } } };
    const open = async (project) => { await p.goto(`${project}/edit`); await h1(p).waitFor({ timeout: 15000 }); await preview(p).waitFor({ timeout: 30000 }); await modelReady(p); await skipTour(p); };
    const seek = async (f) => {
      await p.locator('.lf-mq-transport__scrub').first().evaluate((el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, f);
      await p.waitForFunction((n) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === String(n), f, { timeout: 15000 });
    };
    /** 미리보기 캔버스: 그림이 더 안 바뀔 때까지 기다린 뒤 지문과 또렷함(가로로 이웃한 화소 차이의 평균) */
    const canvasStats = async () => {
      const read = () => p.locator('.lf-mq-preview__canvas').evaluate((el) => {
        const c = document.createElement('canvas'); c.width = el.width; c.height = el.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(el, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data; let h = 0, e = 0;
        for (let i = 0; i < d.length - 4; i += 4) { h = (Math.imul(h, 31) + d[i] + d[i + 1] * 3 + d[i + 2] * 7) | 0; e += Math.abs(d[i] - d[i + 4]) + Math.abs(d[i + 1] - d[i + 5]); }
        return { hash: h, sharp: e / (d.length / 4), w: c.width };
      });
      let prev = await read();
      for (let i = 0; i < 40; i++) { await p.waitForTimeout(400); const cur = await read(); if (cur.hash === prev.hash && cur.w === prev.w) return cur; prev = cur; }
      throw new Error('the preview never settled');
    };

    const title = `E2E Car · Lens ${RUN}`; let project = null;
    try {
      // 1. E2E Car 프로젝트 (16:9 · 10초) → Cinematic (Macro · Silhouette · Hero reveal 장면이 있다)
      await p.goto(`${base}/studio/media/new`); await toSource(h1(p)); await skipTour(p);
      await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
      await sourceContinue(p);
      await p.getByRole('radio', { name: /^16:9/ }).check({ force: true });
      await p.getByRole('radio', { name: '10 s', exact: true }).check({ force: true });
      await p.getByLabel('Project name').fill(title);
      await p.getByRole('button', { name: 'Create project' }).click();
      await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/(edit|check)/, { timeout: 30000 });
      const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1]; project = `${base}/studio/media/projects/${id}`;
      await open(project);
      const card = p.getByTestId('tpl-card-cinematic'); await card.waitFor({ timeout: 20000 }); await card.click();
      await p.waitForFunction(() => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-template') === 'cinematic', null, { timeout: 30000 });
      await modelReady(p); await p.getByTestId('save-state').getByText('Saved').waitFor({ timeout: 20000 });
      for (let i = 0; i < 60 && !sql(`select 1 from media_projects where id = '${id}' and snapshot is not null and template = 'cinematic'`); i++) await p.waitForTimeout(500);
      const snap = () => JSON.parse(sql(`select snapshot::text from media_projects where id = '${id}'`));
      const base0 = snap(); const rev = sql(`select model_revision_id from media_projects where id = '${id}'`);
      const scene = (s, name) => s.scenes.find((x) => x.name === name);
      expect(!!scene(base0, 'Macro') && !!scene(base0, 'Hero reveal') && !scene(base0, 'Macro').lens, 'Cinematic does not have the Macro scene, or it already has a lens');
      const MACRO = scene(base0, 'Macro').startFrame + 15, HERO = scene(base0, 'Hero reveal').startFrame + Math.floor(scene(base0, 'Hero reveal').durationFrames * 0.6); // 장면 가운데쯤 — 처음 · 끝은 ease-in-out이라 카메라가 거의 안 움직인다
      const setSnap = (s) => sql(`update media_projects set snapshot = convert_from(decode('${Buffer.from(JSON.stringify(s)).toString('hex')}','hex'),'UTF8')::jsonb, revision = revision + 1 where id = '${id}'`);

      // 2. 이 브라우저가 렌즈 효과를 그릴 수 있는가 (소프트웨어 GL이면 건너뛰는 것이 약속)
      const software = await p.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'); const d = gl?.getExtension('WEBGL_debug_renderer_info'); return !gl || /swiftshader|llvmpipe|software|softpipe/i.test(String(d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER))); });

      // 3. 내보내기 그림 (영상과 같은 renderProject · paintFrame — 이미지 PNG 한 장): 해시 · 또렷함 · 알파
      /** snapshot 하나 → 한 프레임: sha256 앞 16자 · 또렷함(이웃한 화소 차이) · 알파가 0인 화소 비율 · 네 모서리의 알파 */
      const exportFrame = (s, frame, transparent = false) => p.evaluate(async ({ s, rev, frame, transparent }) => {
        const mod = await import('/src/lib/media/scene-render.ts');
        const snapshot = JSON.parse(JSON.stringify(s));
        if (transparent) snapshot.scenes.forEach((x) => { x.environment.background = 'transparent'; });
        const canvas = document.createElement('canvas');
        const run = { snapshot, assets: [{ id: snapshot.assets[0].id, kind: 'model', url: null, revisionId: rev }], fps: snapshot.fps, frames: snapshot.durationFrames, seconds: snapshot.durationFrames / snapshot.fps, still: frame };
        const out = await mod.renderProject(run, { kind: 'image', format: 'png', size: { width: 960, height: 540 }, canvas, onProgress() {} });
        const buf = new Uint8Array(await out.blob.arrayBuffer());
        const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf))).map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 16);
        const bmp = await createImageBitmap(out.blob); const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data; let e = 0, clear = 0;
        for (let i = 0; i < d.length - 4; i += 4) { e += Math.abs(d[i] - d[i + 4]) + Math.abs(d[i + 1] - d[i + 5]); if (d[i + 3] === 0) clear++; }
        const corner = (x, y) => d[(y * c.width + x) * 4 + 3];
        return { hash, sharp: e / (d.length / 4), clear: clear / (d.length / 4), corners: [corner(0, 0), corner(c.width - 1, 0), corner(0, c.height - 1), corner(c.width - 1, c.height - 1)] };
      }, { s, rev, frame, transparent });
      const withLens = (s, sceneName, lens, edit = () => undefined) => { const x = JSON.parse(JSON.stringify(s)); const sc = scene(x, sceneName); if (lens !== null) sc.lens = lens; edit(sc); return x; };

      // 3a. 꺼진 것은 한 픽셀도 다르지 않다: 필드 없음 = 빈 lens = 조리개 0 · 블러 0 (같은 프레임 두 번도 같다)
      const off = await exportFrame(base0, MACRO);
      const empty = await exportFrame(withLens(base0, 'Macro', {}), MACRO);
      const zero = await exportFrame(withLens(base0, 'Macro', { dof: { aperture: 0, focus: [] }, motionBlur: 0 }), MACRO);
      const again = await exportFrame(base0, MACRO);
      expect(off.hash === empty.hash && off.hash === zero.hash && off.hash === again.hash, `a project with no lens, {} or aperture 0 does not export the same pixels: ${JSON.stringify([off, empty, zero, again])}`);

      // 3b. 피사계 심도: 켜면 흐려진다 (또렷함이 줄어든다). 소프트웨어 GL이면 건너뛰어 그림이 같다
      const dof = await exportFrame(withLens(base0, 'Macro', D(1)), MACRO);
      const dofAgain = await exportFrame(withLens(base0, 'Macro', D(1)), MACRO);
      expect(dof.hash === dofAgain.hash, 'the same lens and frame export different pixels (the result must come only from the frame)');
      if (software) expect(dof.hash === off.hash, 'on software WebGL the lens must be skipped and the picture must stay the same');
      else expect(dof.hash !== off.hash && dof.sharp < off.sharp * 0.97, `depth of field did not soften the picture: off ${off.sharp.toFixed(3)} vs on ${dof.sharp.toFixed(3)}`);
      // 조리개가 클수록 더 흐리다
      const dofHalf = await exportFrame(withLens(base0, 'Macro', D(0.3)), MACRO);
      if (!software) expect(dofHalf.sharp > dof.sharp && dofHalf.sharp < off.sharp, `aperture is not monotonic: 0 → ${off.sharp.toFixed(3)}, 0.3 → ${dofHalf.sharp.toFixed(3)}, 1 → ${dof.sharp.toFixed(3)}`);

      // 3c. Rack Focus: 초점 점이 앞 → 뒤로 옮겨 가면 프레임마다 다른 그림 (같은 조리개)
      const s0 = scene(base0, 'Silhouette'); const mid = (a, b) => (a + b) / 2;
      const bounds = await p.evaluate(async (r) => (await (await fetch(`/api/revisions/${r}/manifest.json`)).json()).model.bounds, rev);
      const c = [mid(bounds.min[0], bounds.max[0]), mid(bounds.min[1], bounds.max[1])];
      const rack = { dof: { aperture: 0.8, focus: [{ frame: 0, at: [c[0], c[1], bounds.max[2]] }, { frame: s0.durationFrames - 1, at: [c[0], c[1], bounds.min[2]] }] } };
      const rackSnap = withLens(base0, 'Silhouette', rack);
      const r0 = await exportFrame(rackSnap, s0.startFrame + 1), r1 = await exportFrame(rackSnap, s0.startFrame + s0.durationFrames - 2);
      const p0 = await exportFrame(base0, s0.startFrame + 1);
      expect(r0.hash !== r1.hash, 'rack focus: the first and last frame of the pull look the same');
      if (!software) expect(r0.hash !== p0.hash, 'rack focus did not change the picture');

      // 3d. 속도 블러: 느린 장면은 켜도 그대로(해시 같음), 빠르게 도는 장면은 흐려진다
      const mbSlow = await exportFrame(withLens(base0, 'Hero reveal', { motionBlur: 1 }, (sc) => { sc.cameraTrack = { ...sc.cameraTrack, preset: 'orbit', keyframes: [], options: { ...sc.cameraTrack.options, turnDeg: 12 } }; }), HERO);
      const slowOff = await exportFrame(withLens(base0, 'Hero reveal', null, (sc) => { sc.cameraTrack = { ...sc.cameraTrack, preset: 'orbit', keyframes: [], options: { ...sc.cameraTrack.options, turnDeg: 12 } }; }), HERO);
      expect(mbSlow.hash === slowOff.hash, 'a slow shot exports different pixels when motion blur is on (it must be exactly off below the speed threshold)');
      const fast = (sc) => { sc.cameraTrack = { ...sc.cameraTrack, preset: 'orbit', keyframes: [], options: { ...sc.cameraTrack.options, turnDeg: 720 } }; };
      const fastOff = await exportFrame(withLens(base0, 'Hero reveal', null, fast), HERO);
      const fastOn = await exportFrame(withLens(base0, 'Hero reveal', { motionBlur: 1 }, fast), HERO);
      if (software) expect(fastOn.hash === fastOff.hash, 'on software WebGL the speed blur must be skipped');
      else expect(fastOn.hash !== fastOff.hash && fastOn.sharp < fastOff.sharp * 0.97, `speed blur did not soften the fast shot: off ${fastOff.sharp.toFixed(3)} vs on ${fastOn.sharp.toFixed(3)}`);

      // 3e. 투명 PNG: 알파를 지킨다 — 흐려져도 배경이 칠해지지 않는다 (알파 0 화소가 대부분 남는다).
      //     Macro는 모델을 바싹 당긴 컷이라 몸통이 모서리까지 덮을 수 있다(어느 부분을 고르느냐에 따라 다르다) — 모서리가 비어 있는지는 모델이 통째로 보이는 Hero reveal 컷에서 본다
      const tOff = await exportFrame(base0, MACRO, true), tOn = await exportFrame(withLens(base0, 'Macro', D(1)), MACRO, true);
      expect(tOff.clear > 0.05, `the transparent Macro picture has no clear background to check (clear ${tOff.clear.toFixed(3)})`);
      expect(tOn.clear > tOff.clear * 0.6 && tOn.clear <= 1, `the lens filled the transparent background: clear ${tOff.clear.toFixed(3)} → ${tOn.clear.toFixed(3)}`);
      expect(tOn.corners.every((a, i) => a <= tOff.corners[i]), `the lens filled a corner of the transparent Macro picture: ${JSON.stringify([tOff.corners, tOn.corners])}`);
      const hOff = await exportFrame(base0, HERO, true), hOn = await exportFrame(withLens(base0, 'Hero reveal', D(1)), HERO, true);
      expect(hOn.corners.every((a) => a === 0) && hOff.corners.every((a) => a === 0), `a transparent PNG has filled corners: ${JSON.stringify([hOff.corners, hOn.corners])}`);
      expect(hOn.clear > hOff.clear * 0.6 && hOn.clear <= 1, `the lens filled the transparent background of the whole-model shot: clear ${hOff.clear.toFixed(3)} → ${hOn.clear.toFixed(3)}`);

      // 4. 미리보기 캔버스: 같은 스냅샷이 같은 그림 · 빈 lens는 그대로 · 켜면 달라진다 (내보내기와 같은 방향)
      setSnap(base0); await open(project); await seek(MACRO);
      const pOff = await canvasStats();
      setSnap(withLens(base0, 'Macro', {})); await open(project); await seek(MACRO);
      const pEmpty = await canvasStats();
      expect(pOff.hash === pEmpty.hash, 'an empty lens changed the preview pixels');
      setSnap(withLens(base0, 'Macro', D(1))); await open(project); await seek(MACRO);
      const pOn = await canvasStats();
      if (software) expect(pOn.hash === pOff.hash, 'on software WebGL the preview must stay the same');
      else expect(pOn.hash !== pOff.hash && pOn.sharp < pOff.sharp * 0.99, `the preview does not show the depth of field: off ${pOff.sharp.toFixed(3)} vs on ${pOn.sharp.toFixed(3)}`);
      // 렌즈가 없는 다른 장면(Silhouette)은 렌즈가 켜진 프로젝트에서도 그대로
      setSnap(base0); await open(project); await seek(s0.startFrame + 5);
      const o1 = await canvasStats();
      setSnap(withLens(base0, 'Macro', D(1))); await open(project); await seek(s0.startFrame + 5);
      const o2 = await canvasStats();
      expect(o1.hash === o2.hash, 'a scene without a lens changed when another scene got one');
    } finally {
      if (project) {
        await p.goto(project); await h1(p).filter({ hasText: title }).waitFor().catch(() => undefined);
        const del = p.getByRole('button', { name: 'Delete' });
        if (await del.count()) { await del.click(); await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click(); await p.waitForURL(/\/studio\/media$/).catch(() => undefined); }
      }
    }
  },
};
