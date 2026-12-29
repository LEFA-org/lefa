// Media Lab 브랜드 엔딩 크레딧 (D27 FT-MI-O0 · O1 · O1b · O1c · O2 · O3 · O3b · O3c · OM1 · OM1b): 영상 내보내기 패널의 "Ending" 묶음(기본 켬 · 내 로고는 브랜드 프리셋의 로고가 있을 때만 ·
// 57초를 넘으면 두 옵션이 꺼지고 이유 한 줄) → 사진만으로 만든 프로젝트(작품 없음)를 끝까지 내보내면 영상이 몸 + 3초이고 마지막 프레임이 패널의 카드 그림과 같다 →
// 엔딩을 끄면 길이가 그대로 → 라이트 배경은 밝은 카드 → 작품에 이어진 프로젝트는 완료 화면의 캡션에 3D 주소 줄이 있고 작품이 없으면 그 줄을 뺀다 → 복사 단추는 "Copied"로 바뀐다 →
// 브랜드 프리셋의 로고를 켜면 카드에 로고가 그려진다 → ko · ja → axe(라이트 · 다크) · 휴대폰 390px(가로 스크롤 없음 · 44px).
// 이 시나리오만의 새 계정(e2e-*@lefa.local — 끝나면 e2e:cleanup이 지운다)으로 돈다. 영상 한도는 이 계정에만 넉넉히 준다. 꺼진 모습(E2E_MEDIA_V2=0)은 169가 본다
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { AxeBuilder } from '@axe-core/playwright';
import { readMedia } from '../../apps/api/src/lib/media-files.ts';
import { OUTRO_CONFIG } from '../../apps/api/src/lib/media-outro-config.ts';
import { exportReady, exportSettled, openExport, startExport } from '../export-panel.mjs';
import { findSmallTargets, toSource, sourceContinue } from '../lib.mjs';

const RUN = Date.now().toString(36);
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
/** 한 색 사진 (가운데에 밝은 블록 하나 — 영상 몸의 프레임이 카드와 다르게 보이게) */
function png(w, h, [r, g, b], block = true) {
  const rows = [];
  for (let y = 0; y < h; y++) {
    const row = Buffer.alloc(1 + w * 3);
    for (let x = 0; x < w; x++) { const on = block && x > w * 0.3 && x < w * 0.7 && y > h * 0.3 && y < h * 0.7; row[1 + x * 3] = on ? 240 : r; row[2 + x * 3] = on ? 200 : g; row[3 + x * 3] = on ? 60 : b; }
    rows.push(row);
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}

export default {
  name: 'Media Lab brand ending: the Ending group in the export panel (default on, creator logo needs a brand logo, over the length limit minus 3 s disabled), a real video that is body + 3 s with the card as its last frame, off keeps the length, light card, caption with the 3D link only for a public work, Copied, ko/ja, axe, phone',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ p: shared, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return; // 꺼진 모습은 169
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now(); const handle = `e2e_outro_${stamp.toString(36)}`;
    const cookie = randomBytes(24).toString('base64url');
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-outro-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Outro Maker', '${handle}' from u returning user_id),
      en as (insert into entitlements (user_id, kind, "limit", period, source, starts_at, ends_at, note)
        select user_id, k, 500, 'once', 'grant', now() - interval '1 minute', null, 'e2e: the outro scenario exports several videos' from pr, (values ('media_video_monthly'), ('media_image_monthly')) v(k) returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '2 hours' from pr returning user_id)
      select user_id from s`);
    const open = async (theme, viewport, extra = {}) => {
      const ctx = await b.newContext({ viewport, ...extra });
      await ctx.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: theme, url: base }, ...(extra.lang ? [{ name: 'lefa_lang', value: extra.lang, url: base }] : [])]);
      return ctx;
    };
    const dark = await open('dark', { width: 1440, height: 982 });
    await dark.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base }).catch(() => undefined);
    const p = ready(await dark.newPage());
    const errors = []; p.on('pageerror', (e) => errors.push(e.message));
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') { const dir = process.env.E2E_SHOT_DIR ?? artifacts; mkdirSync(dir, { recursive: true }); await page.screenshot({ path: `${dir}/${n}.png` }); } };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((x) => x.effect?.getComputedTiming().iterations !== Infinity).map((x) => x.finished.catch(() => undefined))));
    const axe = async (page, label, scope = '[data-testid=export-panel]') => {
      await settle(page);
      const r = await new AxeBuilder({ page }).include(scope).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const small = async (page, label, scope) => {
      await settle(page);
      const list = (await page.evaluate(findSmallTargets)).filter((s) => !s.inline && scope.test(s.sel + s.name));
      expect(!list.length, `${label}: targets under 44px: ${list.slice(0, 6).map((s) => `${s.sel} ${s.name} ${s.w}×${s.h}`).join(', ')}`);
    };
    const noSideways = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `${label}: the page scrolls sideways`);
    const skipTour = async (page) => { for (let i = 0; i < 3; i++) { const t = page.getByRole('button', { name: 'Skip tour' }); if (await t.count()) { await t.first().click().catch(() => undefined); await page.waitForTimeout(400); } } };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const panel = (page) => page.getByTestId('export-panel');
    const ending = (page) => panel(page).getByTestId('export-ending');
    const flag = (page, id) => panel(page).getByTestId(id);
    /** 사람이 하듯 글자(라벨)를 눌러 바꾼다 */
    const flip = async (page, id, to) => { if ((await flag(page, id).isChecked()) !== to) await flag(page, id).locator('xpath=ancestor::label').click(); expect((await flag(page, id).isChecked()) === to, `${id} did not turn ${to ? 'on' : 'off'}`); };
    const download = async (page) => {
      const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), panel(page).getByTestId('export-download').click()]);
      const bytes = new Uint8Array(await readFile(await d.path()));
      return { size: bytes.length, info: readMedia(bytes) };
    };
    /** 패널에 보이는 엔딩 카드 그림(정지)을 96×96으로 줄인 픽셀 — 그려질 때까지 기다린다 */
    const stillPixels = async (page, n = 96) => {
      const sel = '[data-testid=export-outro-still] canvas';
      await page.waitForFunction((s) => { const c = document.querySelector(s); if (!c) return false; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let on = 0; for (let i = 3; i < d.length; i += 4 * 97) if (d[i] > 0) on++; return on > 20; }, sel, { timeout: 30000 });
      return page.evaluate(([s, n]) => { const c = document.querySelector(s); const k = document.createElement('canvas'); k.width = k.height = n; const g = k.getContext('2d'); g.drawImage(c, 0, 0, n, n); return Array.from(g.getImageData(0, 0, n, n).data); }, [sel, n]);
    };
    /** 만든 영상의 마지막 프레임(또는 t초)을 n×n으로 줄인 픽셀 */
    const framePixels = (page, t, n = 96) => page.evaluate(async ([t, n]) => {
      const el = document.querySelector('[data-testid=export-result]'); el.muted = true;
      el.currentTime = t < 0 ? Math.max(0, el.duration + t) : t;
      await new Promise((r) => el.addEventListener('seeked', r, { once: true }));
      const k = document.createElement('canvas'); k.width = k.height = n; const g = k.getContext('2d'); g.drawImage(el, 0, 0, n, n);
      return Array.from(g.getImageData(0, 0, n, n).data);
    }, [t, n]);
    // 패널의 카드 그림은 카드가 다 떠오른 때(끝에서 fadeOut + 0.1초 앞) — 영상에서도 같은 때를 본다
    const STILL_BACK = -(OUTRO_CONFIG.fadeOutSeconds + 0.1);
    const lum = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    const corner = (d, n = 96) => lum(d, (4 * n + 4) * 4);
    const diff = (a, c) => { let s = 0; for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i] - c[i]) + Math.abs(a[i + 1] - c[i + 1]) + Math.abs(a[i + 2] - c[i + 2]); return s / (a.length / 4) / 3; };
    /** 카드 배경과 크게 다른(= 글자 · 로고) 픽셀 수 */
    const ink = (d, n = 96, rows = [0, 1]) => { const bg = corner(d, n); let c = 0; for (let y = Math.floor(rows[0] * n); y < Math.floor(rows[1] * n); y++) for (let x = 0; x < n; x++) if (Math.abs(lum(d, (y * n + x) * 4) - bg) > 90) c++; return c; };
    const greens = (d) => { let c = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 1] > 90 && d[i + 1] > d[i] + 45 && d[i + 1] > d[i + 2] + 35) c++; return c; };
    /** 패널에서 1:1 · 720p · 24 fps로 고른다 (몸 20 s = 480프레임) */
    const pickSize = async (page) => { await panel(page).getByRole('radio', { name: '1:1' }).click(); await panel(page).getByRole('radio', { name: '720p' }).click(); await panel(page).getByRole('radio', { name: '24 fps' }).click(); };
    const createProject = async (page, { name, work: w, brand }) => {
      if (w) { await page.goto(`${base}/studio/media/new`); await toSource(h1(page)); await page.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 30000 }); await skipTour(page); await page.getByRole('radio', { name: new RegExp(w) }).first().check({ force: true }); }
      else { await page.goto(`${base}/studio/media/new?source=photos`); await toSource(h1(page)); await page.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 30000 }); await skipTour(page); await page.locator('.lf-mwiz__drop input[type=file]').first().setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: png(400, 500, [30, 40, 90]) }); }
      await sourceContinue(page);
      await h1(page).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
      await page.getByRole('radio', { name: /^9:16/ }).check({ force: true });
      if (brand) await page.getByTestId('wizard-brand').getByRole('radio', { name: brand }).check({ force: true });
      await page.getByLabel('Project name').fill(name);
      await page.getByRole('button', { name: 'Create project' }).click();
      await page.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/(edit|check)/, { timeout: 30000 });
      return `/studio/media/projects/${/projects\/([0-9a-f-]{36})/.exec(page.url())[1]}`;
    };

    try {
      // 1. 사진만으로 프로젝트 (작품 없음 · 브랜드 프리셋 없음): 엔딩 묶음 — 기본 켬 · 내 로고는 꺼짐 + 이유 + Brand presets 링크 (O1b)
      const NAME = `Pocket Photos ${RUN}`;
      const photos = await createProject(p, { name: NAME });
      await openExport(p, base, photos); await skipTour(p);
      expect(await ending(p).count() === 1, 'the Ending group is missing from the video export panel');
      expect((await ending(p).getByRole('heading', { name: 'Ending' }).count()) === 1, 'the Ending heading is missing');
      expect(await flag(p, 'export-outro').isChecked() && await flag(p, 'export-outro').isEnabled(), 'the “Made with LEFA” outro is not on by default');
      expect(await flag(p, 'export-outro-logo').isDisabled() && !(await flag(p, 'export-outro-logo').isChecked()), 'Add my creator logo is not disabled without a brand logo');
      expect((await flag(p, 'export-outro-note').innerText()).includes('Add a logo in Saved kits to use this.'), 'no reason for the disabled logo option');
      expect((await flag(p, 'export-outro-brands').getAttribute('href')) === '/studio/media/brands', 'the Brand presets link is missing');
      // 출력 전 작가명 · 워터마크 상태 (PRD R07): 엔딩이 켜져 있으면 "Designed by"와 Lefa 표시가 들어간다
      const marks = await panel(p).getByTestId('export-marks').innerText();
      expect(marks.includes('Your name is in the ending: Designed by') && marks.includes('The “Made with LEFA” watermark is included.'), `name and watermark with the ending: ${marks}`);
      await pickSize(p); await exportSettled(p);
      expect((await panel(p).getByTestId('export-estimate').innerText()).length > 0, 'no size estimate');
      const dim = await stillPixels(p);
      expect(corner(dim) < 90 && ink(dim, 96, [0.3, 0.65]) > 40, `the card still is not a dark card with text (corner ${corner(dim)}, ink ${ink(dim, 96, [0.3, 0.65])})`);
      await axe(p, 'dark export panel · ending group');
      await shot(p, 'impl_outro_o1b');
      if (process.env.E2E_SHOTS === '1') { await ending(p).scrollIntoViewIfNeeded(); await shot(p, 'impl_outro_o1b-group'); }

      // 2. 끝까지 내보내기 (엔딩 켬): 몸 20 s + 3 s · 프레임 수 · 마지막 프레임 = 패널의 카드 그림 · 처음 프레임은 카드가 아니다
      const job1 = await startExport(p); expect(!!job1, 'no export job');
      await exportReady(p, 300000);
      await panel(p).getByRole('heading', { name: 'Your video is ready' }).waitFor();
      const on = await download(p); const v = on.info;
      expect(v?.format === 'mp4' || v?.format === 'webm', `video: ${JSON.stringify(v)}`);
      const body = 20; const total = body + OUTRO_CONFIG.seconds;
      expect(Math.abs((v.durationSec ?? 0) - total) < 0.3, `video length ${v.durationSec} (want ${total})`);
      if (v.format === 'mp4') expect(v.video.frames === Math.round(total * 24), `MP4 frames ${v.video.frames} (want ${Math.round(total * 24)})`);
      await p.getByTestId('export-result').evaluate((el) => (el.readyState >= 1 ? null : new Promise((r) => el.addEventListener('loadedmetadata', r, { once: true }))));
      const last = await framePixels(p, STILL_BACK);
      expect(diff(dim, last) < 26, `the last frame is not the card from the panel (mean difference ${diff(dim, last).toFixed(1)})`);
      expect(corner(last) < 90 && ink(last, 96, [0.3, 0.65]) > 40, `the last frame has no card text (corner ${corner(last)}, ink ${ink(last, 96, [0.3, 0.65])})`);
      const first = await framePixels(p, 0.3);
      expect(diff(first, last) > 20, 'the first frame looks like the ending card');
      await settle(p); await shot(p, 'impl_outro_last-frame');
      if (process.env.E2E_SHOTS === '1') await panel(p).getByTestId('export-result').screenshot({ path: `${process.env.E2E_SHOT_DIR ?? artifacts}/impl_outro_last-frame-video.png` }).catch(() => undefined);

      // 3. 완료 화면의 캡션 (작품이 없는 프로젝트 — O3b): 줄 셋(새 작품 · 만든 곳 · 해시태그), 3D 주소 줄 없음 + 이유 · 고쳐 쓸 수 있다 · 복사 → Copied (O3c)
      const cap = panel(p).getByTestId('export-caption'); await cap.waitFor();
      const capText = () => cap.getByTestId('caption-text').inputValue();
      let ct = await capText();
      expect(ct.startsWith(`My latest build — ${NAME}.`), `caption line 1: ${ct}`);
      expect(ct.includes(`Rendered with ${OUTRO_CONFIG.caption.account}`) && OUTRO_CONFIG.caption.hashtags.every((h) => ct.includes(h)), `caption body: ${ct}`);
      expect(!ct.includes('Explore in 3D'), `the caption has a 3D link line without a public work: ${ct}`);
      expect(await cap.getByTestId('caption-no-link').count() === 1, 'no note that the link line was left out');
      await cap.getByTestId('caption-text').fill(`${ct}\nMy edit`);
      await cap.getByTestId('caption-copy').click();
      await cap.getByTestId('caption-copy').getByText('Copied').waitFor({ timeout: 5000 });
      const clip = await p.evaluate(() => navigator.clipboard.readText()).catch(() => null);
      if (clip !== null) expect(clip.endsWith('My edit'), `the clipboard does not have the edited caption: ${clip}`);
      await cap.getByTestId('caption-copy').getByText('Copy caption').waitFor({ timeout: 8000 }); // 잠시 뒤 되돌아온다
      expect(await p.evaluate(() => !localStorage.getItem('caption') && !sessionStorage.getItem('caption')), 'the caption was stored');
      await axe(p, 'dark panel · ready video with caption');
      await shot(p, 'impl_outro_caption-nolink');

      // 4. 휴대폰 폭(390px)의 완료 화면 (OM1b): 가로 스크롤 없음 · 캡션 칸과 복사 단추 44px
      await p.setViewportSize({ width: 390, height: 844 }); await settle(p);
      await noSideways(p, 'ready video panel at 390px');
      await small(p, 'ready video panel at 390px', /caption|export-download/i);
      await cap.scrollIntoViewIfNeeded(); await shot(p, 'impl_outro_phone-caption');
      await p.setViewportSize({ width: 1440, height: 982 });

      // 5. 엔딩을 끄고 다시 (같은 프로젝트): 길이는 몸 그대로 (20 s · 480프레임) — 옛 엔딩 카드를 그대로 쓴다
      await openExport(p, base, photos); await skipTour(p); await pickSize(p);
      await flip(p, 'export-outro', false);
      expect(await flag(p, 'export-outro-logo').isDisabled(), 'the logo option stays enabled with the ending off');
      expect(await flag(p, 'export-outro').isChecked() === false, 'the outro option did not turn off');
      expect((await panel(p).getByTestId('export-marks-watermark').innerText()) === 'No watermark is added.', 'the watermark line stays with the ending off');
      await startExport(p, job1); await exportReady(p, 300000);
      const off = await download(p); const vo = off.info;
      expect(Math.abs((vo.durationSec ?? 0) - body) < 0.3, `the video without the ending is ${vo.durationSec} s (want ${body})`);
      if (vo.format === 'mp4') expect(vo.video.frames === body * 24, `MP4 frames without the ending ${vo.video.frames} (want ${body * 24})`);
      const jobOff = sqlRun(`select settings->'v2'->'outro' from media_jobs where media_project_id = '${photos.split('/').pop()}' order by created_at desc limit 1`);
      expect(/"lefa": ?false/.test(jobOff) && /"seconds": ?0/.test(jobOff), `settings.v2.outro of the job without the ending: ${jobOff}`);

      // 6. 본편 한도(영상 한도 180초 − 3초)를 넘는 프로젝트 (O1c): 두 옵션이 꺼지고 이유 한 줄 (오류 줄이 아니다) · 끄고 내보내도 막히지 않는다
      const long = await createProject(p, { name: `Long ${RUN}` });
      sqlRun(`update media_projects set duration_s = 180, revision = revision + 1 where id = '${long.split('/').pop()}'`);
      await openExport(p, base, long); await skipTour(p);
      expect(await flag(p, 'export-outro').isDisabled() && await flag(p, 'export-outro-logo').isDisabled(), 'the ending options are enabled for a 180 s video');
      const lnote = await flag(p, 'export-outro-note').innerText();
      expect(/too long for the ending/.test(lnote) && /\d/.test(lnote), `the too-long reason: ${lnote}`);
      expect(await panel(p).getByRole('alert').filter({ hasText: /ending/i }).count() === 0, 'the too-long reason is an error line');
      expect(await panel(p).getByTestId('export-start').isEnabled(), 'a long video cannot be exported even without the ending');
      await axe(p, 'dark export panel · too long'); await shot(p, 'impl_outro_o1c');

      // 7. 브랜드 프리셋(로고 있음): 내 로고 옵션이 켜지고 (O1) 카드에 로고가 그려진다
      const LOGO = png(200, 200, [32, 192, 64], false);
      await p.goto(`${base}/studio/media/brands`); await p.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 30000 }); await skipTour(p);
      const BRAND = `Outro Brand ${RUN}`;
      await p.getByTestId('brand-new').click();
      const ed = p.getByTestId('brand-editor'); await ed.waitFor();
      await ed.getByTestId('brand-name').fill(BRAND);
      await ed.getByTestId('brand-logo-input').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: LOGO });
      await ed.locator('.lf-mw3a-logo').waitFor();
      await ed.getByTestId('brand-save').click(); await ed.waitFor({ state: 'detached' });
      const branded = await createProject(p, { name: `Branded ${RUN}`, brand: BRAND });
      await openExport(p, base, branded); await skipTour(p); await pickSize(p);
      expect(await flag(p, 'export-outro-logo').isEnabled() && !(await flag(p, 'export-outro-logo').isChecked()), 'Add my creator logo is not enabled (and off) with a brand logo');
      expect(await flag(p, 'export-outro-brands').count() === 0, 'the Brand presets link is shown although there is a logo');
      await flip(p, 'export-outro-logo', true);
      let withLogo = await stillPixels(p);
      for (let i = 0; i < 30 && greens(withLogo) <= 20; i++) { await p.waitForTimeout(300); withLogo = await stillPixels(p); } // 로고를 불러와 다시 그릴 때까지
      expect(greens(withLogo) > 20, `the card still does not show the brand logo (${greens(withLogo)} green pixels)`);
      await axe(p, 'dark export panel · creator logo on'); await shot(p, 'impl_outro_o1');
      await startExport(p, null); await exportReady(p, 300000);
      await download(p);
      await p.getByTestId('export-result').evaluate((el) => (el.readyState >= 1 ? null : new Promise((r) => el.addEventListener('loadedmetadata', r, { once: true }))));
      const lastLogo = await framePixels(p, STILL_BACK);
      expect(greens(lastLogo) > 20, `the exported last frame does not show the logo (${greens(lastLogo)} green pixels)`);
      const rec = sqlRun(`select settings->'v2'->'outro' from media_jobs where media_project_id = '${branded.split('/').pop()}' order by created_at desc limit 1`);
      expect(/"logo": ?true/.test(rec) && /"lefa": ?true/.test(rec), `settings.v2.outro of the job with the logo: ${rec}`);

      // 8. 작품(E2E Car — 공유 계정이 10에서 공개한 3D 작품)에 이어진 프로젝트 · 라이트 테마 · 라이트 배경: 밝은 카드(검은 글자) · 캡션에 3D 주소 줄 (O3)
      const light = await b.newContext({ storageState: await shared.context().storageState(), viewport: { width: 1440, height: 982 } });
      await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
      await light.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base }).catch(() => undefined);
      const l = ready(await light.newPage());
      try {
        const linked = await createProject(l, { name: `Linked ${RUN}`, work: 'E2E Car' });
        await l.goto(`${base}${linked}/quick`); await h1(l).waitFor(); await skipTour(l);
        { const t = l.locator('[data-testid="mi-look-toggle"]'); if (await t.count() && (await t.getAttribute('aria-expanded')) !== 'true') await t.click(); }
        await l.getByRole('radiogroup', { name: 'Background' }).getByRole('radio', { name: 'Warm paper' }).click();
        await l.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
        await openExport(l, base, linked); await skipTour(l); await pickSize(l);
        const lightCard = await stillPixels(l);
        expect(corner(lightCard) > 170 && ink(lightCard, 96, [0.3, 0.65]) > 40, `a light background did not give a light card (corner ${corner(lightCard)}, ink ${ink(lightCard, 96, [0.3, 0.65])})`);
        // 공개한 작품이 있으면 카드에 링크 줄(View on Lefa + 주소)이 있다 — 작품명 묶음과 Made with LEFA 줄 사이 자리에 글자 픽셀이 있다
        // (순수 함수라 tsx로 같은 outroLayout을 불러 자리를 받는다 — 시나리오는 확장자 없는 import를 못 읽는다)
        const lb = JSON.parse(execFileSync('npx', ['tsx', '-e', "import { outroLayout } from './src/lib/media-scene/outro'; console.log(JSON.stringify(outroLayout('1:1', { title: 'E2E Car', by: true, logo: false, credit: false, link: 'lefa.pics/r/abc1234' }).link));"], { encoding: 'utf8', cwd: new URL('../../apps/api/', import.meta.url).pathname }));
        expect(ink(lightCard, 96, [lb.y, lb.y + lb.h]) > 2, `the card still has no link line (ink ${ink(lightCard, 96, [lb.y, lb.y + lb.h])} in rows ${lb.y.toFixed(2)}..${(lb.y + lb.h).toFixed(2)})`);
        await axe(l, 'light export panel · ending group'); await shot(l, 'impl_outro_light');
        await startExport(l, null); await exportReady(l, 300000);
        await download(l);
        await l.getByTestId('export-result').evaluate((el) => (el.readyState >= 1 ? null : new Promise((r) => el.addEventListener('loadedmetadata', r, { once: true }))));
        const lastLight = await framePixels(l, STILL_BACK);
        expect(diff(lightCard, lastLight) < 26 && corner(lastLight) > 170, `the exported last frame is not the light card (difference ${diff(lightCard, lastLight).toFixed(1)}, corner ${corner(lastLight)})`);
        const lcap = l.getByTestId('export-panel').getByTestId('export-caption'); await lcap.waitFor();
        const lt = await lcap.getByTestId('caption-text').inputValue();
        expect(lt.startsWith('My latest build — E2E Car'), `the caption uses the work title: ${lt}`);
        expect(/Explore in 3D — \S+\/r\/\S+/.test(lt), `no 3D link line for a public work: ${lt}`);
        expect(await lcap.getByTestId('caption-no-link').count() === 0, 'the “link left out” note shows for a public work');
        await axe(l, 'light panel · ready video with caption'); await shot(l, 'impl_outro_caption');
        console.log(`caption with link: ${JSON.stringify(lt)}`);
      } finally { await light.close(); }

      // 9. ko · ja 문구
      for (const [lang, want] of [['ko', ['엔딩', '“Made with LEFA” 엔딩 넣기', '내 로고 넣기', '저장해 둔 키트에 로고를 추가하면 쓸 수 있어요.']], ['ja', ['エンディング', '「Made with LEFA」のエンディングを入れる', '自分のロゴを入れる']]]) {
        const c = await open('dark', { width: 1440, height: 982 }, { lang }); const q = ready(await c.newPage());
        try {
          await openExport(q, base, photos);
          const text = await ending(q).innerText();
          for (const w of want) expect(text.includes(w), `${lang}: “${w}” is missing from the Ending group: ${text}`);
        } finally { await c.close(); }
      }

      // 10. 휴대폰 390px (OM1): 아래 시트 · 가로 스크롤 없음 · 엔딩 줄 44px · axe 라이트
      const phone = await open('light', { width: 390, height: 844 }, { isMobile: true, hasTouch: true, userAgent: IPHONE_UA });
      const m = ready(await phone.newPage());
      try {
        await openExport(m, base, photos); await skipTour(m); await settle(m);
        await ending(m).scrollIntoViewIfNeeded();
        await noSideways(m, 'export panel at 390px');
        await small(m, 'export panel ending group at 390px', /outro|ending|brands/i);
        await axe(m, 'light phone export panel · ending group');
        await shot(m, 'impl_outro_phone');
      } finally { await phone.close(); }

      expect(!errors.length, `page errors: ${errors.slice(0, 3).join(' | ')}`);
      expect(!a11y.length, `a11y: ${a11y.join(' ; ')}`);
    } catch (e) { await shot(p, 'impl_outro_fail'); throw e; }
  },
};
