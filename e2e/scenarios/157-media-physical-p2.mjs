// Media Lab 실물 창작자 P2 (MEDIA_LAB_V2): Build Log 사진으로 만든 프로젝트에서 Detail Reveal(점 찍기 · 끌기 · 키보드 · Zoom level · Hold time · 순서 · 3개 한도 · 가장자리 안내 · 미리보기 = 내보낸 그림) ·
// Final Brick(영상 없이 5초 · 영상 올리기 · Speed 5단계 · 소리 흐림 · 영상이 길면 한 줄 + Speed up to fit · 마지막 벽돌 느리게 · Credit line) · Fine-tune의 Speed · Exact speed ·
// 라이트 · 다크 axe · 휴대폰 390px(가로 넘침 없음 · 44/48px) · 프로젝트를 지워도 원본 사진이 남는다. 이 시나리오만의 새 계정 · 가짜 진행 사진(PNG)으로 돈다 (e2e-*@lefa.local이라 끝나면 e2e:cleanup이 지운다)
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { AxeBuilder } from '@axe-core/playwright';
import { findSmallTargets, toSource, sourceContinue, TPL_V3 } from '../lib.mjs';
import { exportReady, openExport, startExport } from '../export-panel.mjs';

const RUN = Date.now().toString(36);
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
/** 색 블록이 한 장마다 한 칸씩 높아지는 가짜 진행 사진 (i번째 사진 = 블록 i칸 · 사진마다 다른 색). 같은 시각에 같은 사진인지 색으로 알아본다 */
const HUES = [[214, 90, 49], [76, 154, 82], [66, 133, 244], [219, 68, 55], [244, 180, 0], [171, 71, 188], [0, 172, 193], [255, 112, 67], [124, 179, 66], [92, 107, 192], [141, 110, 99], [38, 166, 154]];
function progressPng(i, w = 320, h = 240) {
  const hue = HUES[i % 12];
  const rows = []; const blocks = 1 + (i % 12); const top = h - 16 - blocks * 16;
  for (let y = 0; y < h; y++) { const row = Buffer.alloc(1 + w * 3); for (let x = 0; x < w; x++) { const on = x > 100 && x < 220 && y >= top && y < h - 16; const c = on ? hue : y > h - 16 ? [210, 200, 180] : [240, 232, 218]; row[1 + x * 3] = c[0]; row[2 + x * 3] = c[1]; row[3 + x * 3] = c[2]; } rows.push(row); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}


export default {
  name: 'Media Lab physical P2: Detail Reveal focus points, Final Brick with a speed-changed clip, credit line, Fine-tune speed, preview = export, phone',
  tags: ['media', 'studio', 'a11y', 'mobile', 'physical'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const cookie = randomBytes(24).toString('base64url'); const stamp = Date.now(); const N = 6;
    const userId = sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-p2-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Focus Tester', 'e2e_p2_${stamp.toString(36)}' from u returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from pr returning user_id)
      select user_id from s`);
    const perms = '{"viewModel":"everyone","viewParts":"everyone","sourceFile":"not_shared","allowDownloads":false,"allowComments":true,"allow3dComments":true,"license":"All rights reserved"}';
    const workTitle = `Gingerbread ${RUN}`;
    const work = sqlRun(`insert into projects (owner_id, slug, title, status, visibility, kind, permissions, published_at) values ('${userId}', 'e2e-p2-${RUN}', '${workTitle}', 'published', 'public', 'showcase', '${perms}', now()) returning id`);
    const store = (key, png) => { const f = join(process.env.STORAGE_DIR ?? '.storage', key); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, png); };
    const mkMedia = (key, png, w, h) => { store(key, png); return sqlRun(`insert into media (owner_id, kind, storage_key, mime, bytes, width, height) values ('${userId}', 'image', '${key}', 'image/png', ${png.length}, ${w}, ${h}) returning id`); };
    const cover = mkMedia(`media/e2e-p2-${RUN}-cover.png`, progressPng(N - 1), 320, 240);
    sqlRun(`insert into project_media (project_id, media_id, position) values ('${work}', '${cover}', 0)`);
    const mediaIds = [];
    for (let n = 0; n < N; n++) {
      const post = sqlRun(`insert into posts (author_id, kind, body, project_id, visibility, created_at) values ('${userId}', 'progress', 'Update ${n + 1}', '${work}', 'public', '2026-11-${String(3 + n * 2).padStart(2, '0')} 12:00:00+00') returning id`);
      const m = mkMedia(`media/e2e-p2-${RUN}-${n}.png`, progressPng(n), 320, 240);
      sqlRun(`insert into post_media (post_id, media_id, position) values ('${post}', '${m}', 0)`); mediaIds.push(m);
    }

    const mine = await b.newContext({ viewport: { width: 1440, height: 1100 } });
    await mine.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: 'dark', url: base }]);
    const p = ready(await mine.newPage());
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') { const dir = process.env.E2E_SHOT_DIR ?? artifacts; mkdirSync(dir, { recursive: true }); await page.screenshot({ path: `${dir}/${n}.png` }); } };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const saved = (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const small = async (page, label, scope, min = 44) => {
      const list = (await page.evaluate(findSmallTargets)).filter((s) => !s.inline && (!scope || scope.test(s.sel + s.name)) && (s.w < min || s.h < min));
      expect(!list.length, `${label}: targets under ${min}px: ${list.slice(0, 6).map((s) => `${s.sel} ${s.w}×${s.h}`).join(', ')}`);
    };
    const noSideways = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `${label}: the page scrolls sideways`);
    /** 묶음이 접혀 있으면 (마지막에 펼친 묶음을 기억한다) 연다 */
    const openPhotos = async (page, body) => { await page.getByTestId('mi-photos').waitFor({ timeout: 20000 }); if (!(await page.getByTestId(body).count())) await page.getByTestId('mi-photos-toggle').click(); await page.getByTestId(body).waitFor({ timeout: 15000 }); };
    const flip = (page, tid) => page.getByTestId(tid).evaluate((el) => el.click());
    let projectId = '';
    const snap = () => JSON.parse(sqlRun(`select snapshot from media_projects where id = '${projectId}'`));
    const scenesOf = (s) => [...s.scenes].sort((a, c) => a.order - c.order);
    const names = () => scenesOf(snap()).map((x) => x.name).join();

    // 1. Build Log로 프로젝트를 만든다 (P1과 같은 길) → 편집기 갤러리에서 Detail Reveal
    await p.goto(`${base}/studio/media/new`, { waitUntil: 'networkidle' });
    await toSource(h1(p));
    await p.getByRole('radio', { name: /One of my works/ }).check({ force: true });
    await p.getByText(workTitle).first().click().catch(() => {});
    await p.getByTestId('photo-chooser').waitFor({ timeout: 20000 });
    await sourceContinue(p);
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    const title = `Detail ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/(edit|check)/, { timeout: 30000 }).catch(async (e) => { throw new Error(`${e.message.split('\n')[0]} · page says: ${(await p.locator('[role=alert], .lf-error, [data-testid=wizard-error]').allInnerTexts()).join(' | ')} · url ${p.url()}`); });
    projectId = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `/studio/media/projects/${projectId}`;
    await p.goto(`${base}${project}/edit`, { waitUntil: 'networkidle' });
    await p.getByTestId('tpl-card-build-timelapse').waitFor({ timeout: 20000 });
    for (const slug of ['detail-reveal', 'final-brick']) expect(await p.getByTestId(`tpl-card-${slug}`).count() === 1, `${slug} is not in the gallery`);
    expect(/7–13 s/.test(await p.getByTestId('tpl-card-detail-reveal').innerText()) && (TPL_V3 || /3–5 scenes/.test(await p.getByTestId('tpl-card-detail-reveal').innerText())) /* 새 카드는 시간 · 태그만 */, `the Detail Reveal card: ${await p.getByTestId('tpl-card-detail-reveal').innerText()}`);
    expect(/5–15 s/.test(await p.getByTestId('tpl-card-final-brick').innerText()), `the Final Brick card: ${await p.getByTestId('tpl-card-final-brick').innerText()}`);

    // 2. Detail Reveal: 점 하나가 가운데에 이미 있다 · 7초 · Whole / Point 1 / Final
    await p.getByTestId('tpl-card-detail-reveal').click();
    await p.getByTestId('focus-body').waitFor({ timeout: 15000 }); await saved(p);
    expect(names() === 'Whole,Point 1,Final', `scenes: ${names()}`);
    let s = snap(); const photoId = scenesOf(s)[0].assetRefs[0];
    expect(scenesOf(s).every((x) => x.assetRefs[0] === photoId) && s.assets.filter((a) => a.kind === 'image').length === N, 'the scenes do not all show one photo, or the photos were dropped');
    expect(Math.round(s.durationFrames / 30) === 7, `length: ${s.durationFrames}`);
    expect(await p.getByTestId('focus-count').innerText() === 'Points · 1 of 3', 'the count line');
    await p.getByTestId('focus-pin-1').waitFor();
    await shot(p, 'P2-B1-focus-dark'); await axe(p, 'editor · Focus points (dark)');
    await small(p, 'editor · Focus points', /focus|pin|Zoom|Close|Hold|Add point|Change photo|Move|Remove/i);
    await noSideways(p, 'editor desktop · Focus points');

    // 3. 사진을 눌러 점 추가 (새 점이 선택) → Zoom level · 핀 끌기 · 키보드 · 가장자리 안내 · 순서 · 3개 한도
    const photo = p.getByTestId('focus-canvas').locator('img'); const box = async () => photo.boundingBox();
    let bb = await box();
    await p.mouse.click(bb.x + bb.width * 0.78, bb.y + bb.height * 0.3); await saved(p);
    expect(await p.getByTestId('focus-count').innerText() === 'Points · 2 of 3' && names() === 'Whole,Point 1,Point 2,Final', `after tapping the photo: ${names()}`);
    expect(Math.round(snap().durationFrames / 30) === 10, 'two points are not 10 s');
    let pts = scenesOf(snap()).filter((x) => x.mediaMotion?.focus).map((x) => x.mediaMotion.focus.to);
    expect(Math.abs(pts[1].x - 0.78) < 0.03 && Math.abs(pts[1].y - 0.3) < 0.03, `the new point: ${JSON.stringify(pts[1])}`);
    expect(await p.getByTestId('focus-pin-2').getAttribute('data-selected') !== null, 'the new point is not selected');
    await p.getByRole('radio', { name: 'Closer' }).click(); await saved(p);
    expect(scenesOf(snap()).find((x) => x.name === 'Point 2').mediaMotion.zoomTo === 3 && scenesOf(snap()).find((x) => x.name === 'Point 1').mediaMotion.zoomTo === 2, 'Closer did not apply to the selected point only');
    // 핀 끌기
    const pin2 = await p.getByTestId('focus-pin-2').boundingBox(); bb = await box();
    await p.mouse.move(pin2.x + 22, pin2.y + 22); await p.mouse.down(); await p.mouse.move(bb.x + bb.width * 0.3, bb.y + bb.height * 0.7, { steps: 6 }); await p.mouse.up(); await saved(p);
    pts = scenesOf(snap()).filter((x) => x.mediaMotion?.focus).map((x) => x.mediaMotion.focus.to);
    expect(Math.abs(pts[1].x - 0.3) < 0.04 && Math.abs(pts[1].y - 0.7) < 0.04, `dragging the pin: ${JSON.stringify(pts[1])}`);
    // 키보드: 화살표 1%
    await p.getByTestId('focus-pin-2').focus(); await p.keyboard.press('ArrowRight'); await saved(p);
    const kx = scenesOf(snap()).find((x) => x.name === 'Point 2').mediaMotion.focus.to.x; expect(Math.abs(kx - (pts[1].x + 0.01)) < 0.003, `the arrow key moved the pin by ${kx - pts[1].x}`);
    // 가장자리: 끌어서 모서리에 붙이면 안내 한 줄 (핀은 찍은 자리 그대로)
    const pin2b = await p.getByTestId('focus-pin-2').boundingBox(); bb = await box();
    await p.mouse.move(pin2b.x + 22, pin2b.y + 22); await p.mouse.down(); await p.mouse.move(bb.x + bb.width + 40, bb.y - 40, { steps: 6 }); await p.mouse.up(); await saved(p);
    const corner = scenesOf(snap()).find((x) => x.name === 'Point 2').mediaMotion.focus.to; expect(corner.x === 1 && corner.y === 0, `the pin was not held inside the photo: ${JSON.stringify(corner)}`);
    await p.getByTestId('focus-edge').waitFor({ timeout: 5000 });
    // 순서 바꾸기: Move earlier → 번호가 다시 매겨지고 선택은 그 점을 따라간다
    await p.getByTestId('focus-earlier').click(); await saved(p);
    pts = scenesOf(snap()).filter((x) => x.mediaMotion?.focus).map((x) => x.mediaMotion.focus.to);
    expect(pts[0].x === 1 && pts[0].y === 0, 'Move earlier did not swap the points');
    expect(await p.getByTestId('focus-pin-1').getAttribute('data-selected') !== null, 'the selection did not follow the moved point');
    // 3개까지: 한도에서 Add point가 꺼지고 한 줄
    await p.getByTestId('focus-add-point').click(); await saved(p);
    expect(await p.getByTestId('focus-count').innerText() === 'Points · 3 of 3' && names() === 'Whole,Point 1,Point 2,Point 3,Final', `three points: ${names()}`);
    expect(Math.round(snap().durationFrames / 30) === 13, 'three points are not 13 s');
    expect(await p.getByTestId('focus-add-point').isDisabled() && /3 points is the most/.test(await p.getByTestId('focus-max').innerText()), 'the limit is not shown');
    await p.mouse.click(bb.x + bb.width * 0.5, bb.y + bb.height * 0.5); await p.waitForTimeout(300);
    expect(names() === 'Whole,Point 1,Point 2,Point 3,Final', 'tapping the photo at the limit added a fourth point');
    // Hold time
    await p.getByTestId('focus-hold-plus').click(); await saved(p);
    expect(await p.getByTestId('focus-hold-value').innerText() === '2.5 s' && Math.round(snap().durationFrames / 30) === 15, `hold: ${await p.getByTestId('focus-hold-value').innerText()} ${snap().durationFrames}`);
    await p.getByTestId('focus-hold-minus').click(); await saved(p);
    await p.getByTestId('focus-remove').click(); await saved(p);
    expect(await p.getByTestId('focus-count').innerText() === 'Points · 2 of 3', 'Remove point did not remove');
    await shot(p, 'P2-B2-focus-edge-dark');
    // 미리보기 = 내보낸 그림: 점 1을 블록(아래쪽 가운데)으로 옮기고 Close로 — 그 점이 머무는 시각 — 그 사진의 색 블록이 차지하는 비율이 같다
    await p.getByTestId('focus-pin-1').click();
    { const pn = await p.getByTestId('focus-pin-1').boundingBox(); bb = await box();
      await p.mouse.move(pn.x + 22, pn.y + 22); await p.mouse.down(); await p.mouse.move(bb.x + bb.width * 0.5, bb.y + bb.height * 0.78, { steps: 6 }); await p.mouse.up(); await saved(p); }
    await p.getByRole('radio', { name: 'Close', exact: true }).click(); await saved(p);
    const pointScene = scenesOf(snap()).find((x) => x.name === 'Point 1'); const frame = pointScene.startFrame + pointScene.mediaMotion.moveFrames + 6;
    const shownIdx = mediaIds.indexOf(sqlRun(`select media_id from media_project_assets where id = '${scenesOf(snap())[0].assetRefs[0]}'`)); expect(shownIdx >= 0, 'the shown photo is not a Build Log photo');
    const hue = HUES[shownIdx % 12];
    const ratio = (page, src) => page.evaluate(async ({ src, hue }) => {
      let bmp; if (src.b64) { const bytes = Uint8Array.from(atob(src.b64), (c) => c.charCodeAt(0)); bmp = await createImageBitmap(new Blob([bytes])); } else { const img = document.querySelector(src.sel); await img.decode(); bmp = img; }
      const w = bmp.naturalWidth ?? bmp.width, h = bmp.naturalHeight ?? bmp.height;
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(bmp, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0;
      for (let k = 0; k < d.length; k += 4) if (Math.abs(d[k] - hue[0]) < 12 && Math.abs(d[k + 1] - hue[1]) < 12 && Math.abs(d[k + 2] - hue[2]) < 12) n++;
      return n / (d.length / 4);
    }, { src, hue });
    await p.goto(`${base}${project}/edit?mode=fine`, { waitUntil: 'networkidle' }); await h1(p).filter({ hasText: title }).waitFor({ timeout: 20000 });
    await p.getByTestId('editor-scrub').evaluate((el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); }, frame);
    await settle(p); await p.waitForTimeout(800);
    const dbg = await p.evaluate(() => { const el = document.querySelector('[data-testid="editor-preview"] .lf-mle-preview__media'); if (!el) return 'none'; const r = el.getBoundingClientRect(); const pr = el.parentElement.getBoundingClientRect(); const cs = getComputedStyle(el); return `${el.tagName} rect ${[r.x, r.y, r.width, r.height].map(Math.round)} parent ${[pr.x, pr.y, pr.width, pr.height].map(Math.round)} pos ${cs.position} fit ${cs.objectFit} tr ${cs.transform} parentOverflow ${getComputedStyle(el.parentElement).overflow} src ${el.currentSrc.slice(-30)}`; });
    await shot(p, 'P2-debug-preview');
    const pbox = await p.getByTestId('editor-preview').boundingBox();
    // 편집기가 미리보기 위에 얹는 것(고른 장면의 떠 있는 툴바 · 선택 테두리 · 안전 영역 점선)은 영상에 없는 것이라 가리고 찍는다 — 툴바만으로도 화면의 7%를 덮는다
    const pre = await ratio(p, { b64: (await p.screenshot({ clip: pbox, animations: 'allow', caret: 'initial', style: '[data-testid="selection-layer"], .lf-mle-preview__safe { visibility: hidden !important; }' })).toString('base64') });
    await openExport(p, base, project, `kind=image&frame=${frame}`);
    await p.getByRole('radio', { name: 'PNG' }).click(); await startExport(p); await exportReady(p, 120000);
    const ex = await ratio(p, { sel: '[data-testid="export-result"]' });
    expect(pre > 0.05 && ex > 0.05 && Math.abs(pre - ex) < 0.06, `[${dbg}] preview ${pre.toFixed(3)} and export ${ex.toFixed(3)} differ at frame ${frame} (the zoomed block should fill about the same share)`);

    // 4. Final Brick: 영상 없이 5초 · 사진 직전 4장 + Final
    await p.goto(`${base}${project}/edit`, { waitUntil: 'networkidle' });
    await p.getByTestId('tpl-card-final-brick').click(); await p.getByTestId('final-body').waitFor({ timeout: 15000 }); await saved(p);
    expect(names() === 'Last bricks,Final' && Math.round(snap().durationFrames / 30) === 5, `Final Brick without a clip: ${names()} ${snap().durationFrames}`);
    let fb = scenesOf(snap()); expect(fb[0].assetRefs.length === 4 && fb[0].mediaSequence?.hz === 2, 'Last bricks is not the 4 photos before the last one');
    expect(await p.getByTestId('final-no-clip').count() === 1, 'the empty clip state is missing');
    await shot(p, 'P2-C0-final-empty-dark');
    // 영상 올리기 (18초짜리: 방은 15 − 2 − 3 = 10초라 길다)
    const clipFile = join(tmpdir(), `e2e-p2-clip-${RUN}.mp4`);
    try { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=duration=18:size=72x128:rate=30', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', clipFile]); } catch { copyFileSync('apps/api/test/fixtures/media/turn-9x16.mp4', clipFile); }
    const longClip = existsSync(clipFile) && statSync(clipFile).size > 5000;
    await p.getByTestId('final-add-clip').click();
    await p.getByTestId('p2-upload-clip-input').setInputFiles(clipFile);
    await p.getByTestId('final-clip').waitFor({ timeout: 60000 }); await saved(p);
    await p.waitForFunction(() => /s$/.test(document.querySelector('[data-testid="final-clip"] .lf-caption')?.textContent ?? ''), null, { timeout: 30000 }).catch(() => {});
    expect(names().includes('Clip'), `the clip scene is missing: ${names()}`);
    await saved(p);
    if (longClip) {
      await p.getByTestId('final-toolong').waitFor({ timeout: 10000 });
      expect(/only 10 s fit/.test(await p.getByTestId('final-toolong').innerText()), `the too-long line: ${await p.getByTestId('final-toolong').innerText()}`);
      expect(snap().durationFrames <= 15 * 30, 'the video is longer than the 15 s cap');
      await shot(p, 'P2-D1-final-too-long-dark');
      await p.getByTestId('final-speed-up').click(); await saved(p);
      fb = scenesOf(snap()).filter((x) => x.name === 'Clip'); expect(fb[0].mediaClip.rate === 2, `Speed up to fit chose ${fb[0].mediaClip.rate}x, expected 2x for an 18 s clip`);
      expect(await p.getByTestId('final-toolong').count() === 0, 'the too-long line stayed after Speed up to fit');
    }
    // Speed 5단계: 4배 → 장면이 짧아지고 소리 줄이 꺼지고 흐려진다 · 1배로 돌아오면 이전 선택이 돌아온다
    const speed = (n) => p.getByRole('radio', { name: n });
    await speed('1×').click(); await saved(p);
    await flip(p, 'final-sound'); await saved(p);
    expect(scenesOf(snap()).find((x) => x.name === 'Clip').mediaClip.muted === false, 'Keep sound did not turn the sound on at 1×');
    await speed('4×').click(); await saved(p);
    const clip4 = scenesOf(snap()).filter((x) => x.name === 'Clip');
    expect(clip4[0].mediaClip.rate === 4 && clip4[0].mediaClip.muted === false, 'speed 4× or the saved sound choice is wrong');
    expect(await p.getByTestId('final-sound').isDisabled(), 'Keep sound is not disabled at 4×');
    expect(/muted when the video is sped up/.test(await p.getByTestId('final-sound-note').innerText()), 'the muted reason is missing');
    if (longClip) expect(Math.abs(clip4[0].durationFrames - Math.round(18 * 30 / 4)) <= 1, `4×: the clip scene is ${clip4[0].durationFrames} frames`);
    expect(await p.getByTestId('final-plays').innerText() !== '', 'the plays line is missing');
    await speed('0.5×').click(); await saved(p); await p.getByTestId('final-choppy').waitFor({ timeout: 5000 });
    await speed('4×').click(); await saved(p);
    // 마지막 벽돌 느리게: 장면 둘
    if (longClip) {
      await flip(p, 'final-ramp'); await saved(p);
      const two = scenesOf(snap()).filter((x) => x.name === 'Clip'); expect(two.length === 2 && two[0].mediaClip.rate === 4 && !two[1].mediaClip.rate, `the ramp: ${two.map((x) => x.mediaClip.rate)}`);
      expect(two[1].transition.type === 'cross-dissolve', 'no dissolve between the two clip scenes');
      await shot(p, 'P2-C1-final-ramp-dark');
      await axe(p, 'editor · Final Brick (dark)');
      await small(p, 'editor · Final Brick', /final|Speed|2×|4×|8×|1×|Keep|Slow|Hold|Change|Add a video/i);
      await noSideways(p, 'editor desktop · Final Brick');
    }
    // Credit line (Words 묶음): 마지막 장면의 글자 클립 하나
    await p.getByTestId('mi-words-toggle').click();
    await p.getByTestId('mi-credit-input').fill('Design: Orion Pobursky (CC BY 2.0)'); await saved(p);
    const sn = snap(); const ct = sn.tracks.find((t) => t.id === 'track-text-credit'); const lastSc = scenesOf(sn).at(-1);
    expect(ct?.clips[0].text.content === 'Design: Orion Pobursky (CC BY 2.0)' && ct.clips[0].startFrame === lastSc.startFrame, 'the credit line is not a text clip on the last scene');
    await shot(p, 'P2-A2-final-words-dark');
    // Fine-tune: 영상 장면의 Speed · Exact speed
    await p.goto(`${base}${project}/edit?mode=fine`, { waitUntil: 'networkidle' }); await h1(p).filter({ hasText: title }).waitFor({ timeout: 20000 });
    await p.getByRole('button', { name: /Clip/ }).first().click();
    await p.getByTestId('media-speed').waitFor({ timeout: 15000 });
    await p.getByTestId('media-rate').fill('3'); await p.getByTestId('media-rate').blur(); await saved(p);
    expect(scenesOf(snap()).find((x) => x.name === 'Clip').mediaClip.rate === 3, 'Exact speed 3 was not saved');
    const exactSel = await p.getByTestId('media-speed').getByRole('radio', { checked: true }).count(); expect(exactSel === 0, 'a value that is not a step still has a step selected');
    await shot(p, 'P2-C2-finetune-speed-dark'); await axe(p, 'Fine-tune · video scene speed (dark)');
    await small(p, 'Fine-tune · speed', /media-speed|media-rate|Speed/i);
    expect(/Clip · 3×/.test(await p.locator('body').innerText()), 'the timeline block does not show the speed');

    // 5. 라이트
    const light = await b.newContext({ storageState: await mine.storageState(), viewport: { width: 1440, height: 1100 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(`${base}${project}/edit`, { waitUntil: 'networkidle' }); await openPhotos(l, 'final-body');
    await shot(l, 'P2-C1-final-light'); await axe(l, 'editor · Final Brick (light)');
    await l.getByTestId('tpl-card-detail-reveal').click(); await openPhotos(l, 'focus-body'); await saved(l);
    await shot(l, 'P2-B1-focus-light'); await axe(l, 'editor · Focus points (light)');
    await light.close();

    // 6. 휴대폰 390px: 탭 6개 (Template · Focus · Words · Look · Sound · Format) · Focus points 시트 · Final Brick 시트
    const phone = await b.newContext({ storageState: await mine.storageState(), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(`${base}${project}/edit`, { waitUntil: 'networkidle' });
    const tabs = m.getByRole('navigation', { name: 'Editor sections' }); await tabs.waitFor({ timeout: 15000 });
    expect(await tabs.getByRole('button').count() === 6, `the phone tab bar has ${await tabs.getByRole('button').count()} tabs`);
    expect(/Focus/.test(await tabs.getByRole('button').nth(1).innerText()), `the second tab: ${await tabs.getByRole('button').nth(1).innerText()}`);
    await noSideways(m, 'phone editor'); await shot(m, 'P2-AM1-focus-phone'); await axe(m, 'phone editor · Detail Reveal');
    await tabs.getByRole('button').nth(1).click(); await m.getByRole('dialog').waitFor(); await m.getByTestId('focus-body').waitFor(); await settle(m);
    await shot(m, 'P2-BM1-focus-sheet-phone');
    await small(m, 'phone Focus points sheet', /focus|pin|Zoom|Close|Hold|Add point|Change photo|Move|Remove/i, 44); await noSideways(m, 'phone Focus sheet'); await axe(m, 'phone Focus sheet');
    await m.keyboard.press('Escape');
    await tabs.getByRole('button').nth(0).click(); await m.getByRole('dialog').getByTestId('tpl-card-final-brick').click(); await saved(m);
    await m.keyboard.press('Escape');
    await tabs.getByRole('button').nth(1).click(); await m.getByRole('dialog').waitFor(); await m.getByTestId('final-body').waitFor(); await settle(m);
    await shot(m, 'P2-CM1-final-sheet-phone');
    await small(m, 'phone Final Brick sheet', /final|Speed|Keep|Slow|Hold|Change|Add a video/i, 44); await noSideways(m, 'phone Final sheet'); await axe(m, 'phone Final Brick sheet');
    await phone.close();

    // 7. 프로젝트를 지워도 원본 사진 · 진행 글은 그대로 (스냅샷에 새로 저장하는 것은 JSON의 선택 필드뿐)
    await p.goto(`${base}${project}`); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);
    expect(sqlRun(`select count(*) from media where id in (${mediaIds.map((x) => `'${x}'`).join(',')})`) === String(mediaIds.length), 'deleting the project deleted the source photos');
    await mine.close();
    expect(!a11y.length, `accessibility problems: ${a11y.join(' | ')}`);
  },
};
