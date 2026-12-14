// Media Lab 실물 창작자 P0 (사진 · 영상 입력 안정화, MEDIA_LAB_V2): 아이폰 기본 형식은 이유와 해결 방법을 알리고, 큰 사진 여러 장의 내보내기는 같은 크기 · 같은 모습으로 나온다.
// 새 계정 → 새 프로젝트에 HEIC · MOV를 고르면 토스트가 이유 + 해결 방법(HEIC: "Settings › Camera › Formats › Most Compatible", MOV: "H.264 MP4")을 알리고 목록에 안 들어간다
// (다크 1440 · 라이트 390: 가로로 안 넘치고 토스트가 화면 안, axe) → 1,200만 화소 사진 6장(각각 다른 색 + 흰 네모)으로 프로젝트 → 만든 뒤 Add files에 HEIC → 거절 ·
// HEVC로 이름 붙인 MP4를 올리면 "uses HEVC" 알림 + 파일은 들어감 → 6장 영상 내보내기(1:1 · 720p): 파일 크기 · 형식 · 장면마다 그 사진의 색과 흰 네모의 자리 (줄여 풀어도 모습이 같다)
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { AxeBuilder } from '@axe-core/playwright';
import { readMedia } from '../../apps/api/src/lib/media-files.ts';
import { openExport, startExport } from '../export-panel.mjs';

const HEIC = 'IMG_0001.HEIC'; const MOV = 'IMG_0002.MOV';
const COLORS = ['#d02020', '#20a040', '#2040d0', '#d0a020', '#a020d0', '#20b0b0'];

export default {
  name: 'Media Lab physical P0: HEIC and MOV are refused with the reason and fix, HEVC is flagged, an export of big photos keeps its size and look',
  tags: ['media', 'physical', 'a11y', 'mobile'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/156-${n}.png` }); };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const uploaded = (page) => page.getByTestId('asset-upload-progress').waitFor({ state: 'detached', timeout: 90000 });
    const account = async (label, theme, viewport) => {
      const cookie = randomBytes(24).toString('base64url'); const stamp = `${Date.now()}${Math.random().toString(36).slice(2, 5)}`;
      sqlRun(`with u as (insert into users (email, password_hash) values ('e2e-phys-${stamp}@lefa.local', 'x') returning id),
        p as (insert into profiles (user_id, display_name, handle) select id, 'Phys ${label}', 'e2e_phys_${stamp.slice(-12)}' from u returning user_id)
        insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from p`);
      const ctx = await b.newContext({ viewport, ...(viewport.width < 500 ? { hasTouch: true, isMobile: true } : {}) });
      await ctx.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: theme, url: base }]);
      const page = ready(await ctx.newPage());
      const errors = []; page.on('pageerror', (e) => errors.push(e.message));
      return { ctx, page, errors };
    };
    /** 토스트가 이유 + 해결 방법을 말하고, 화면 안에 있고, 가로로 넘치지 않는다 */
    const refusedToast = async (page, name, needle, fix, label) => {
      const toast = page.locator('[role=status], [role=alert]').filter({ hasText: needle }).first();
      await toast.waitFor({ timeout: 10000 });
      const text = await toast.innerText();
      expect(text.includes(name) && text.includes(fix), `${label}: toast text: ${text}`);
      const r = await toast.boundingBox(); const vw = page.viewportSize().width;
      expect(r && r.x >= 0 && r.x + r.width <= vw + 1, `${label}: the toast is outside the screen: ${JSON.stringify(r)} in ${vw}`);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(wide <= 1, `${label}: the page scrolls sideways by ${wide}px`);
      // 닫는 단추(있으면)의 크기를 알린다 — Ultima 토스트의 공용 단추라 여기서 고치지 않는다
      return toast;
    };
    const fixtures = async (page) => page.evaluate(async ({ colors }) => {
      const bytes = async (blob) => Array.from(new Uint8Array(await blob.arrayBuffer()));
      const photos = [];
      for (const color of colors) { // 4000 × 3000 (1,200만 화소): 한 가지 색 + 가운데 왼쪽 위로 흰 네모 (x 1100–1500, y 900–1300)
        const c = document.createElement('canvas'); c.width = 4000; c.height = 3000; const g = c.getContext('2d');
        g.fillStyle = color; g.fillRect(0, 0, 4000, 3000); g.fillStyle = '#ffffff'; g.fillRect(1100, 900, 400, 400);
        photos.push(await bytes(await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9))));
        c.width = c.height = 0;
      }
      return photos;
    }, { colors: COLORS });
    const jpg = (name, bytes) => ({ name, mimeType: 'image/jpeg', buffer: Buffer.from(bytes) });
    const fakeHeic = { name: HEIC, mimeType: 'image/heic', buffer: Buffer.from('\u0000\u0000\u0000\u0018ftypheic\u0000\u0000\u0000\u0000mif1heic', 'latin1') };
    const fakeMov = { name: MOV, mimeType: 'video/quicktime', buffer: Buffer.from('\u0000\u0000\u0000\u0014ftypqt  \u0000\u0000\u0000\u0000qt  ', 'latin1') };
    const hevc = { name: 'iphone-hevc.mp4', mimeType: 'video/mp4', buffer: Buffer.from((await readFile('apps/api/test/fixtures/media/turn-9x16.mp4')).toString('latin1').replaceAll('avc1', 'hvc1'), 'latin1') };

    // 1. 다크 1440: 새 프로젝트에서 HEIC · MOV를 고른다 → 이유 + 해결 방법, 목록에 안 들어가 Continue는 그대로 막힘
    const dark = await account('dark', 'dark', { width: 1440, height: 900 });
    const light = await account('light', 'light', { width: 390, height: 800 });
    try {
      const q = dark.page;
      await q.goto(`${base}/studio/media/new?source=photos`);
      await h1(q).filter({ hasText: 'What do you want to start from?' }).waitFor();
      const input = q.locator('.lf-mwiz__drop input[type=file]').first();
      await input.setInputFiles([fakeHeic, fakeMov]);
      await refusedToast(q, HEIC, 'is a HEIC photo', 'Settings › Camera › Formats', 'dark HEIC');
      await refusedToast(q, MOV, 'is a MOV video', 'H.264 MP4', 'dark MOV');
      expect(await q.getByRole('button', { name: 'Continue' }).isDisabled(), 'Continue is enabled with only HEIC and MOV picked');
      await axe(q, 'dark new project with refused toasts'); await shot(q, 'dark-refused');

      // 라이트 390: 같은 일
      const l = light.page;
      await l.goto(`${base}/studio/media/new?source=photos`);
      await h1(l).filter({ hasText: 'What do you want to start from?' }).waitFor();
      await l.locator('.lf-mwiz__drop input[type=file]').first().setInputFiles([fakeHeic, fakeMov]);
      const phoneToast = await refusedToast(l, HEIC, 'is a HEIC photo', 'Settings › Camera › Formats', 'light 390 HEIC');
      await refusedToast(l, MOV, 'is a MOV video', 'H.264 MP4', 'light 390 MOV');
      const close = await phoneToast.getByRole('button').first().boundingBox().catch(() => null);
      if (close) expect(close.width >= 24 && close.height >= 24, `the toast close button is ${close.width}×${close.height}`);
      await axe(l, 'light 390 new project with refused toasts'); await shot(l, 'light-refused');
      expect(await l.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 1, 'the 390px new project screen scrolls sideways');

      // 2. 1,200만 화소 사진 6장 + HEVC 영상으로 프로젝트: HEVC는 올라가고 알린다
      const photos = await fixtures(q);
      expect(photos.every((p) => p.length > 1000 && p.length < 20 * 1024 * 1024), `photo sizes: ${photos.map((p) => p.length)}`);
      await q.goto(`${base}/studio/media/new?source=photos`);
      await h1(q).filter({ hasText: 'What do you want to start from?' }).waitFor();
      await q.locator('.lf-mwiz__drop input[type=file]').first().setInputFiles([...photos.map((p, i) => jpg(`big-${i + 1}.jpg`, p)), hevc]);
      await q.getByRole('button', { name: 'Continue' }).click();
      await h1(q).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
      await q.getByRole('radio', { name: /^1:1/ }).check({ force: true });
      await q.getByRole('radio', { name: '10 s', exact: true }).check({ force: true });
      const title = `Phys P0 ${Date.now()}`;
      await q.getByLabel('Project name').fill(title);
      await q.getByRole('button', { name: 'Create project' }).click();
      await q.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 90000 });
      const id = /projects\/([0-9a-f-]{36})/.exec(q.url())[1]; const project = `/studio/media/projects/${id}`;
      await refusedHevc(q, 'iphone-hevc.mp4');
      expect(sqlRun(`select meta->>'codec' from media_project_assets where project_id = '${id}' and name = 'iphone-hevc.mp4'`) === 'hvc1', 'the HEVC video was not kept with its codec');

      // 3. 만든 뒤 Add files에 HEIC: 거절하고 파일 목록은 그대로
      await q.goto(`${base}${project}`); await q.getByTestId('project-files').waitFor();
      const before = await q.getByTestId('project-file').count();
      await q.getByTestId('project-add-files-input').setInputFiles([fakeHeic]);
      await refusedToast(q, HEIC, 'is a HEIC photo', 'Settings › Camera › Formats', 'overview HEIC');
      await q.waitForTimeout(300);
      expect(await q.getByTestId('project-file').count() === before, 'a HEIC photo was added to the project');
      await axe(q, 'dark overview after a refused HEIC');

      // 4. 사진 6장만 쓰는 프로젝트로 영상 내보내기 (1:1 · 720p · 24 fps)
      await q.goto(`${base}/studio/media/new?source=photos`);
      await h1(q).filter({ hasText: 'What do you want to start from?' }).waitFor();
      await q.locator('.lf-mwiz__drop input[type=file]').first().setInputFiles(photos.map((p, i) => jpg(`big-${i + 1}.jpg`, p)));
      await q.getByRole('button', { name: 'Continue' }).click();
      await h1(q).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
      await q.getByRole('radio', { name: /^1:1/ }).check({ force: true });
      await q.getByRole('radio', { name: '10 s', exact: true }).check({ force: true });
      await q.getByLabel('Project name').fill(`${title} export`);
      await q.getByRole('button', { name: 'Create project' }).click();
      await q.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 90000 });
      const id2 = /projects\/([0-9a-f-]{36})/.exec(q.url())[1]; const project2 = `/studio/media/projects/${id2}`;
      await openExport(q, base, project2);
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
      // 영상 전체를 0.5초마다 본다: 바탕은 어느 사진의 색이고, 흰 네모는 (원본 1100–1500 × 900–1300 → 가운데 3000 × 3000 잘라 720으로) x 144–240 · y 216–312 부근 (확대 중이라 조금 움직인다).
      // 전환 중 섞인 프레임은 건너뛰고, 맞는 프레임에서는 네모가 제자리에 있어야 한다 (줄여 풀다가 비율 · 방향이 어긋나면 여기서 잡힌다)
      const hexRGB = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
      const wants = COLORS.map(hexRGB);
      const frames = await q.getByTestId('export-result').evaluate(async (el) => {
        el.muted = true; const out = []; const dur = el.duration;
        for (let t = 0.25; t < dur - 0.1; t += 0.5) {
          el.currentTime = t; await new Promise((r) => el.addEventListener('seeked', r, { once: true }));
          const c = document.createElement('canvas'); c.width = c.height = 360; const g = c.getContext('2d'); g.drawImage(el, 0, 0, 360, 360);
          const at = (x, y) => Array.from(g.getImageData(x, y, 1, 1).data.slice(0, 3));
          out.push({ t, base: at(270, 128), mark: at(90, 128), outside: at(90, 300) });
        }
        return out;
      });
      const near = (a, c, tol) => a.every((v, i) => Math.abs(v - c[i]) <= tol);
      const seen = new Set(); let matched = 0;
      for (const f of frames) {
        const k = wants.findIndex((w) => near(f.base, w, 28) && near(f.outside, w, 28));
        if (k < 0) continue; // 전환 중 · 글자가 덮은 자리
        matched++; seen.add(k);
        expect(f.mark.every((v) => v > 215), `t=${f.t}: photo ${k + 1}'s white square is not where it should be: ${f.mark}`);
      }
      expect(matched >= frames.length * 0.6, `only ${matched} of ${frames.length} sampled frames show one of the photos: ${JSON.stringify(frames.slice(0, 4))}`);
      expect(seen.size >= 4, `the video shows ${seen.size} different photos, expected at least 4`);

      // 5. 브라우저에서 실제로 줄여 풀었는지(비트맵 크기), 그리고 EXIF 회전(orientation 6)이 있는 세로 사진이 눌리거나 눕지 않는지
      const dec = await q.evaluate(async () => {
        const { decodePhoto } = await import('/src/lib/media/photo-bitmap.ts');
        const jpeg = async (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#d02020'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(0, 0, w / 4, h / 4); return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9)); };
        // SOI 바로 뒤에 EXIF(Orientation = 6: 오른쪽으로 90도 돌려 보기) 조각을 끼운다
        const exif6 = [0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0];
        const rotate6 = async (blob) => { const b = new Uint8Array(await blob.arrayBuffer()); return new Blob([b.slice(0, 2), new Uint8Array(exif6), b.slice(2)], { type: 'image/jpeg' }); };
        const out = { width: 720, height: 720 }; const res = {};
        for (const [k, blob] of [['plain', await jpeg(4000, 3000)], ['rotated', await rotate6(await jpeg(4000, 3000))], ['small', await jpeg(800, 600)]]) {
          const t0 = performance.now(); const bmp = await decodePhoto(blob, out, 1.08); res[k] = { w: bmp.width, h: bmp.height, ms: Math.round(performance.now() - t0) }; bmp.close();
        }
        const probe = new Image(); probe.src = URL.createObjectURL(await rotate6(await jpeg(4000, 3000))); await probe.decode(); res.rotatedNatural = [probe.naturalWidth, probe.naturalHeight];
        return res;
      });
      const near2 = (v, want) => Math.abs(v - want) <= 2;
      expect(near2(dec.plain.w, 1080) && near2(dec.plain.h, 810), `a 4000×3000 photo decoded at ${dec.plain.w}×${dec.plain.h}, expected about 1080×810 (not the full size)`);
      expect(near2(dec.rotated.w, 810) && near2(dec.rotated.h, 1080), `an orientation-6 photo (shown 3000×4000; the browser says ${dec.rotatedNatural}) decoded at ${dec.rotated.w}×${dec.rotated.h}, expected about 810×1080`);
      expect(dec.small.w === 800 && dec.small.h === 600, `a small photo decoded at ${dec.small.w}×${dec.small.h}, expected as is (no enlarging)`);
      await shot(q, 'export');
      expect(a11y.length === 0, `accessibility: ${a11y.join(' ; ')}`);
      expect(dark.errors.length === 0 && light.errors.length === 0, `page errors: ${[...dark.errors, ...light.errors].join(' | ')}`);
    } catch (e) {
      for (const [n, x] of [['dark', dark.page], ['light', light.page]]) await x.screenshot({ path: `${artifacts}/156-fail-${n}.png`, fullPage: true }).catch(() => undefined);
      throw e;
    } finally { await dark.ctx.close(); await light.ctx.close(); }

    async function refusedHevc(page, name) {
      const toast = page.locator('[role=status], [role=alert]').filter({ hasText: 'uses HEVC' }).first();
      await toast.waitFor({ timeout: 15000 });
      const text = await toast.innerText();
      expect(text.includes(name) && text.includes('Most Compatible') && text.includes('H.264'), `HEVC toast text: ${text}`);
    }
  },
};
