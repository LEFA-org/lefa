// Media Lab 실물 창작자 P3 (MEDIA_LAB_V2): Build Log 사진으로 만든 프로젝트에서 Technique Tutorial(단계 6개 · 설명 · 부품 칩 · 순서 · 8개 한도 · 번호 모양 · 시간 · Ending · 크레딧 시작 칩) ·
// Photo carousel(슬라이드 이동 · Sound 없음 · Carousel 내보내기: 슬라이드 수 · 받은 zip 안의 PNG 개수와 크기 · 낱장 받기 · 이미지 1개만 센다 · 서버에 올리지 않는다 · 미리보기 = 슬라이드) · 라이트 · 다크 axe · 휴대폰 390px.
// 이 시나리오만의 새 계정 · 가짜 진행 사진(PNG)으로 돈다 (e2e-*@lefa.local이라 끝나면 e2e:cleanup이 지운다)
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { AxeBuilder } from '@axe-core/playwright';
import { findSmallTargets } from '../lib.mjs';
import { exportReady, exportSettled, openExport, startExport } from '../export-panel.mjs';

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
  name: 'Media Lab physical P3: Technique Tutorial steps, Photo carousel export (zip of PNG slides, one image counted), preview = slide, phone',
  tags: ['media', 'studio', 'a11y', 'mobile', 'physical'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const cookie = randomBytes(24).toString('base64url'); const stamp = Date.now(); const N = 6;
    const userId = sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-p3-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Steps Tester', 'e2e_p3_${stamp.toString(36)}' from u returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from pr returning user_id)
      select user_id from s`);
    const perms = '{"viewModel":"everyone","viewParts":"everyone","sourceFile":"not_shared","allowDownloads":false,"allowComments":true,"allow3dComments":true,"license":"All rights reserved"}';
    const workTitle = `Gingerbread ${RUN}`;
    const work = sqlRun(`insert into projects (owner_id, slug, title, status, visibility, kind, permissions, published_at) values ('${userId}', 'e2e-p3-${RUN}', '${workTitle}', 'published', 'public', 'showcase', '${perms}', now()) returning id`);
    const store = (key, png) => { const f = join(process.env.STORAGE_DIR ?? '.storage', key); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, png); };
    const mkMedia = (key, png, w, h) => { store(key, png); return sqlRun(`insert into media (owner_id, kind, storage_key, mime, bytes, width, height) values ('${userId}', 'image', '${key}', 'image/png', ${png.length}, ${w}, ${h}) returning id`); };
    const cover = mkMedia(`media/e2e-p3-${RUN}-cover.png`, progressPng(N - 1), 320, 240);
    sqlRun(`insert into project_media (project_id, media_id, position) values ('${work}', '${cover}', 0)`);
    const mediaIds = [];
    for (let n = 0; n < N; n++) {
      const post = sqlRun(`insert into posts (author_id, kind, body, project_id, visibility, created_at) values ('${userId}', 'progress', 'Update ${n + 1}', '${work}', 'public', '2026-11-${String(3 + n * 2).padStart(2, '0')} 12:00:00+00') returning id`);
      const m = mkMedia(`media/e2e-p3-${RUN}-${n}.png`, progressPng(n), 320, 240);
      sqlRun(`insert into post_media (post_id, media_id, position) values ('${post}', '${m}', 0)`); mediaIds.push(m);
    }

    const mine = await b.newContext({ viewport: { width: 1440, height: 1100 }, acceptDownloads: true });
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
    const openSteps = async (page) => { await page.getByTestId('mi-photos').waitFor({ timeout: 20000 }); if (!(await page.getByTestId('steps-body').count())) await page.getByTestId('mi-photos-toggle').click(); await page.getByTestId('steps-body').waitFor({ timeout: 15000 }); };
    let projectId = '';
    const snap = () => JSON.parse(sqlRun(`select snapshot from media_projects where id = '${projectId}'`));
    const scenesOf = (s) => [...s.scenes].sort((a, c) => a.order - c.order);
    const names = () => scenesOf(snap()).map((x) => x.name).join();
    const clip = (s, id) => s.tracks.flatMap((t) => t.clips).find((c) => c.id === id);
    const imageJobs = () => Number(sqlRun(`select count(*) from media_jobs where user_id = '${userId}' and kind = 'image' and status in ('rendering', 'ready')`));
    const pngSize = (buf) => ({ w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) });

    // 1. Build Log로 프로젝트를 만든다 → 갤러리에 새 카드 둘
    await p.goto(`${base}/studio/media/new`, { waitUntil: 'networkidle' });
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    await p.getByRole('radio', { name: /One of my works/ }).check({ force: true });
    await p.getByText(workTitle).first().click().catch(() => {});
    await p.getByTestId('photo-chooser').waitFor({ timeout: 20000 });
    await p.getByRole('button', { name: 'Continue' }).click();
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    const title = `Steps ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/(edit|check)/, { timeout: 30000 }).catch(async (e) => { throw new Error(`${e.message.split('\n')[0]} · page says: ${(await p.locator('[role=alert], .lf-error, [data-testid=wizard-error]').allInnerTexts()).join(' | ')} · url ${p.url()}`); });
    projectId = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `/studio/media/projects/${projectId}`;
    await p.goto(`${base}${project}/edit`, { waitUntil: 'networkidle' });
    await p.getByTestId('tpl-card-build-timelapse').waitFor({ timeout: 20000 });
    const card = async (slug) => p.getByTestId(`tpl-card-${slug}`).innerText();
    expect(/15–45 s/.test(await card('technique-tutorial')) && /3–10 scenes/.test(await card('technique-tutorial')), `Technique Tutorial card: ${await card('technique-tutorial')}`);
    expect(/Images only · up to 10/.test(await card('photo-carousel')), `Photo carousel card: ${await card('photo-carousel')}`);

    // 2. Technique Tutorial: 사진 6장 = 단계 6개 · 장면 8개 · 29초
    await p.getByTestId('tpl-card-technique-tutorial').click();
    await openSteps(p); await saved(p);
    expect(names() === 'Title,Step 1,Step 2,Step 3,Step 4,Step 5,Step 6,Result', `scenes: ${names()}`);
    expect(Math.round(snap().durationFrames / 30) === 2 + 6 * 4 + 3, `length ${snap().durationFrames}`);
    expect(await p.getByTestId('steps-count').innerText() === 'Steps · 6 of 8', 'the count line');
    expect(await p.getByTestId('step-row').count() === 6, 'step rows');
    expect(scenesOf(snap()).every((x) => x.mediaBox && x.mediaBox.y > 0.1), 'the scenes have no photo area below the text');
    await shot(p, 'P3-A1-tutorial-dark'); await axe(p, 'editor · Steps (dark)');
    await small(p, 'editor · Steps', /step|Add step|Move|Remove|Caption|Parts|Number|Time|Ending|Free|Full/i);
    await noSideways(p, 'editor desktop · Steps');

    // 3. 설명 · 부품 줄 → 칩 · 글자 수 · 넘침
    await p.getByTestId('step-pick').nth(1).click();
    await p.getByTestId('step-caption').fill('Add tiles row by row'); await saved(p);
    await p.getByTestId('step-parts').fill('2× 1×2 plate, 4× 1×1 round tile'); await saved(p);
    expect(await p.getByTestId('p3-chip').count() === 2, 'two parts make two chips');
    expect(clip(snap(), 'step-2-cap').text.content === 'Add tiles row by row' && clip(snap(), 'step-2-part-2').text.content === '4× 1×1 round tile', 'caption or chips not saved');
    // 한 글자씩 쳐도 단어 사이 빈칸이 남는다 (끝 빈칸이 다시 읽히며 지워지지 않는다)
    await p.getByTestId('step-caption').fill(''); await p.getByTestId('step-caption').pressSequentially('Add tiles row'); await saved(p);
    expect(await p.getByTestId('step-caption').inputValue() === 'Add tiles row', `typed with spaces: "${await p.getByTestId('step-caption').inputValue()}"`);
    expect(clip(snap(), 'step-2-cap').text.content === 'Add tiles row', 'the saved caption lost its spaces');
    await p.getByTestId('step-caption').fill('Add tiles row by row'); await saved(p);
    expect(await p.getByTestId('step-caption-count').innerText() === '20 / 60', 'the counter');
    await p.getByTestId('step-caption').fill('x'.repeat(63)); await p.getByTestId('step-caption-over').waitFor({ timeout: 5000 });
    expect(/3 characters too many/.test(await p.getByTestId('step-caption-over').innerText()), 'the over line');
    await p.getByTestId('step-caption').fill('Add tiles row by row'); await saved(p);
    await p.getByTestId('step-parts').fill('a, b, c, d, e, f'); await p.getByTestId('step-parts-over').waitFor({ timeout: 5000 }); await saved(p);
    expect(clip(snap(), 'step-2-part-5') === undefined && clip(snap(), 'step-2-part-4'), 'only four chips belong in the picture');
    expect(await p.getByTestId('p3-chip').count() === 6, 'the preview lists all six');
    await p.getByTestId('step-parts').fill('2× 1×2 plate, 4× 1×1 round tile'); await saved(p);
    await shot(p, 'P3-B1-steps-dark');

    // 4. 순서: Move later → 설명이 사진과 함께 · 번호는 순서에서
    await p.getByTestId('step-later').click(); await saved(p);
    const sc = scenesOf(snap()); expect(sc[3].assetRefs[0] !== sc[2].assetRefs[0], 'photos');
    expect(clip(snap(), 'step-2-cap').startFrame === scenesOf(snap()).find((x) => x.id === 'scene-step-2').startFrame && scenesOf(snap()).findIndex((x) => x.id === 'scene-step-2') === 3, 'the caption did not move with its photo');
    expect(clip(snap(), 'step-2-num').text.content === 'step:3/6', `the number follows the order: ${clip(snap(), 'step-2-num').text.content}`);
    await p.getByTestId('step-earlier').click(); await saved(p);
    expect(clip(snap(), 'step-2-num').text.content === 'step:2/6', 'moving it back');

    // 5. 번호 모양 · 시간 · Ending · 크레딧 시작 칩
    await p.getByTestId('steps-body').getByRole('radio', { name: '1 / 5', exact: true }).click(); await saved(p);
    expect(clip(snap(), 'step-1-num').text.content === 'of:1/6', 'number style');
    await p.getByTestId('steps-body').getByRole('radio', { name: 'Step 1', exact: true }).click(); await saved(p);
    await p.getByTestId('steps-body').getByRole('radio', { name: '5 s', exact: true }).click(); await saved(p);
    expect(Math.round(snap().durationFrames / 30) === 2 + 6 * 5 + 3 && await p.getByTestId('steps-time-line').innerText() === '6 steps · 5 s each · 35 s in all', 'time per step');
    await p.getByTestId('steps-body').getByRole('radio', { name: '4 s', exact: true }).click(); await saved(p);
    expect(!await p.getByTestId('steps-body').getByRole('radio', { name: 'Full instructions', exact: true }).isDisabled(), 'the work is public, so Full instructions can be picked');
    await p.getByTestId('steps-body').getByRole('radio', { name: 'Full instructions', exact: true }).click(); await saved(p);
    expect(snap().tracks.some((t) => t.id === 'track-text-cta' && t.clips.some((c) => c.text.binding === 'work-link')), 'the instructions line is not on the last scene');
    await p.getByTestId('steps-body').getByRole('radio', { name: 'Free technique', exact: true }).click(); await saved(p);
    expect(!snap().tracks.some((t) => t.id === 'track-text-cta'), 'Free technique left a link line');
    // 크레딧 시작 칩 (Words)
    await p.getByTestId('mi-words-toggle').click(); await p.getByTestId('mi-credit-starts').waitFor({ timeout: 10000 });
    await p.getByTestId('mi-credit-start').first().click(); await saved(p);
    // 칩은 틀 "Model by Name"을 넣고 이름 자리를 골라 둔다 — 바로 쓰면 그 자리가 바뀐다
    expect(await p.getByTestId('mi-credit-input').inputValue() === 'Model by Name', `the chip put “${await p.getByTestId('mi-credit-input').inputValue()}” in the credit line`);
    expect(await p.getByTestId('mi-credit-input').evaluate((i) => i.value.slice(i.selectionStart, i.selectionEnd) === 'Name' && document.activeElement === i), 'the name slot is not selected after the chip');
    await p.keyboard.type('Orion'); await saved(p);
    await p.getByTestId('mi-credit-start').nth(1).click(); await saved(p);
    const credit = clip(snap(), 'text-credit-1').text.content; expect(/^Model by Orion/.test(credit) && /· Technique by/.test(credit), `credit: ${credit}`);
    expect(clip(snap(), 'text-credit-1').startFrame === scenesOf(snap()).at(-1).startFrame, 'the credit is not on the result scene');
    await shot(p, 'P3-A3-words-credit-dark'); await axe(p, 'editor · Words credit starts (dark)');
    await p.getByTestId('mi-words-toggle').click(); await openSteps(p);

    // 6. 8개 한도: Add step 대화상자로 2개 더 → Add step이 꺼지고 한 줄
    await p.getByTestId('steps-add').click(); await p.getByTestId('choose-photos').waitFor({ timeout: 20000 });
    await shot(p, 'P3-B3-add-step-dialog-dark'); await axe(p, 'Add steps dialog (dark)');
    await p.getByTestId('choose-photos-tile').nth(0).click(); await p.getByTestId('choose-photos-tile').nth(1).click();
    expect(/Add 2 steps/.test(await p.getByTestId('choose-photos-done').innerText()), 'the Add button names the count');
    await p.getByTestId('choose-photos-done').click(); await saved(p);
    expect(await p.getByTestId('steps-count').innerText() === 'Steps · 8 of 8' && await p.getByTestId('steps-add').isDisabled() && /8 steps is the most/.test(await p.getByTestId('steps-full').innerText()), 'the 8 steps limit');
    expect(names() === 'Title,Step 1,Step 2,Step 3,Step 4,Step 5,Step 6,Step 7,Step 8,Result', `scenes: ${names()}`);
    await shot(p, 'P3-D1-limit-dark');
    // 마지막 단계에 설명 — 이후 슬라이드 비교에 쓴다
    await p.getByTestId('step-pick').nth(2).click(); await p.getByTestId('step-caption').fill('Overlap them like shingles'); await saved(p);

    // 7. Photo carousel: 같은 단계 · Sound 묶음 없음 · 4:5 · 슬라이드 이동
    await p.getByTestId('tpl-card-photo-carousel').click(); await saved(p);
    await p.getByTestId('slide-nav').waitFor({ timeout: 15000 });
    expect(snap().templateSlug === 'photo-carousel' && snap().aspect === '4:5', `carousel: ${snap().templateSlug} ${snap().aspect}`);
    expect(names() === 'Cover,Step 1,Step 2,Step 3,Step 4,Step 5,Step 6,Step 7,Step 8,Result', `carousel scenes: ${names()}`);
    expect(clip(snap(), 'step-3-cap').text.content === 'Overlap them like shingles', 'the steps came along to the carousel');
    expect(await p.getByTestId('mi-sound').count() === 0, 'Photo carousel still has a Sound group');
    expect(/Slide 1/.test(await p.getByTestId('slide-nav-label').innerText()), 'slide nav starts at slide 1');
    await p.getByTestId('slide-next').click(); await p.getByTestId('slide-next').click(); await p.getByTestId('slide-next').click();
    expect(await p.getByTestId('slide-nav-label').innerText() === 'Slide 4', 'next slide');
    await p.getByTestId('slide-prev').click(); expect(await p.getByTestId('slide-nav-label').innerText() === 'Slide 3', 'previous slide');
    await shot(p, 'P3-A2-carousel-dark'); await axe(p, 'editor · Photo carousel (dark)');
    await small(p, 'editor · slide nav', /Previous slide|Next slide/);
    const frame3 = Math.floor((scenesOf(snap())[3].startFrame) + scenesOf(snap())[3].durationFrames * 0.6);

    // 8. 미리보기 = 슬라이드: 슬라이드 4(단계 3)의 사진 색 블록이 차지하는 비율이 같다
    const shownIdx = mediaIds.indexOf(sqlRun(`select media_id from media_project_assets where id = '${scenesOf(snap())[3].assetRefs[0]}'`)); expect(shownIdx >= 0, 'the shown photo is not a Build Log photo');
    const hue = HUES[shownIdx % 12];
    const ratio = (page, src) => page.evaluate(async ({ src, hue }) => {
      let bmp; if (src.b64) { const bytes = Uint8Array.from(atob(src.b64), (c) => c.charCodeAt(0)); bmp = await createImageBitmap(new Blob([bytes])); } else { const img = document.querySelector(src.sel); await img.decode(); bmp = img; }
      const w = bmp.naturalWidth ?? bmp.width, h = bmp.naturalHeight ?? bmp.height;
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(bmp, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0;
      for (let k = 0; k < d.length; k += 4) if (Math.abs(d[k] - hue[0]) < 12 && Math.abs(d[k + 1] - hue[1]) < 12 && Math.abs(d[k + 2] - hue[2]) < 12) n++;
      return n / (d.length / 4);
    }, { src, hue });
    await p.goto(`${base}${project}/edit`, { waitUntil: 'networkidle' }); await p.getByTestId('slide-nav').waitFor({ timeout: 20000 });
    for (let i = 0; i < 3; i++) await p.getByTestId('slide-next').click();
    await settle(p); await p.waitForTimeout(1200);
    const before = imageJobs();
    const pbox = await p.getByTestId('quick-preview').boundingBox().catch(() => null) ?? await p.locator('.lf-ed5-preview canvas').first().boundingBox();
    const pre = await ratio(p, { b64: (await p.screenshot({ clip: pbox, animations: 'allow', caret: 'initial' })).toString('base64') });

    // 9. Carousel 내보내기: 슬라이드 10장 · 4:5 · 이미지 1개 · 받은 zip 안의 PNG 10개 · 크기 1080 × 1350
    await openExport(p, base, project);
    expect(await p.getByTestId('export-panel').getByRole('radio', { name: 'Carousel' }).getAttribute('aria-checked') === 'true', 'the carousel kind is not selected for a Photo carousel project');
    expect(await p.getByTestId('carousel-cell').count() === 10 && /10 slides/.test(await p.getByTestId('carousel-count').innerText()), 'ten slides');
    expect(/1080 × 1350/.test(await p.getByTestId('carousel-size').innerText()), `size line: ${await p.getByTestId('carousel-size').innerText()}`);
    expect(/Nothing is uploaded/.test(await p.getByTestId('carousel-device').innerText()) && /counts as 1 image/.test(await p.getByTestId('carousel-device').innerText()), 'device note');
    expect(await p.getByTestId('export-panel').getByRole('radio', { name: '16:9' }).count() === 0 && await p.getByTestId('export-panel').getByRole('radio', { name: '1:1' }).count() === 1, 'only 4:5 and 1:1 for a carousel');
    await shot(p, 'P3-C1-export-carousel-dark'); await axe(p, 'export panel · Carousel (dark)');
    await small(p, 'export panel · Carousel', /Start export/, 40);
    await p.getByTestId('export-panel').getByRole('radio', { name: 'PNG' }).click();
    await startExport(p); await exportReady(p, 180000);
    expect(imageJobs() === before + 1, `a carousel took ${imageJobs() - before} images`);
    await p.getByTestId('carousel-result').waitFor({ timeout: 20000 });
    expect(await p.getByTestId('carousel-slide').count() === 10, 'ten slide rows');
    expect(await p.getByText('Save to my account').count() === 0 && await p.getByRole('button', { name: /Share link/ }).count() === 0, 'a carousel offers saving to the account or a share link');
    expect(/Your slides are ready/.test(await p.getByTestId('export-panel').innerText()) && /10 slides · 1080 × 1350 · PNG/.test(await p.getByTestId('export-panel').innerText()), 'the summary line');
    await shot(p, 'P3-C3-ready-dark'); await axe(p, 'export panel · ready (dark)');
    await small(p, 'export panel · slides', /Download|slide|zip/i);
    const [dl] = await Promise.all([p.waitForEvent('download'), p.getByTestId('carousel-zip').click()]);
    expect(/\.zip$/.test(dl.suggestedFilename()), `zip name ${dl.suggestedFilename()}`);
    const zipPath = join(tmpdir(), `p3-${RUN}.zip`); await dl.saveAs(zipPath);
    const listed = execFileSync('unzip', ['-Z1', zipPath]).toString().trim().split('\n');
    expect(listed.length === 10 && listed.every((f) => /\.png$/.test(f)) && /slide-01\.png$/.test(listed[0]) && /slide-10\.png$/.test(listed[9]), `zip files: ${listed.join(',')}`);
    execFileSync('unzip', ['-t', zipPath]);
    for (const f of listed) { const buf = execFileSync('unzip', ['-p', zipPath, f], { maxBuffer: 64 * 1024 * 1024 }); const z = pngSize(buf); expect(z.w === 1080 && z.h === 1350, `${f} is ${z.w}×${z.h}`); }
    const slide4 = execFileSync('unzip', ['-p', zipPath, listed[3]], { maxBuffer: 64 * 1024 * 1024 });
    const ex = await ratio(p, { b64: slide4.toString('base64') });
    expect(pre > 0.03 && ex > 0.03 && Math.abs(pre - ex) < 0.06, `preview ${pre.toFixed(3)} and slide 4 ${ex.toFixed(3)} differ (the colour block should fill about the same share)`);
    // 낱장 받기
    const [one] = await Promise.all([p.waitForEvent('download'), p.getByTestId('carousel-slide-download').nth(1).click()]);
    expect(/slide-02\.png$/.test(one.suggestedFilename()), `one slide name ${one.suggestedFilename()}`);
    expect(imageJobs() === before + 1, 'downloading changed the count');
    // 서버에는 작업 줄만 (파일을 올리지 않는다)
    expect(Number(sqlRun(`select count(*) from media_outputs where owner_id = '${userId}'`)) === 0, 'the server kept a copy of the slides');

    // 10. 다른 크기: 1:1 · JPG (한 번 더 = 이미지 1개 더)
    await p.getByRole('button', { name: 'Make another size' }).click(); await exportSettled(p);
    await p.getByTestId('export-panel').getByRole('radio', { name: '1:1' }).click();
    expect(/1080 × 1080/.test(await p.getByTestId('carousel-size').innerText()), 'the 1:1 size line');
    await p.getByTestId('export-panel').getByRole('radio', { name: 'JPG' }).click();
    await startExport(p); await exportReady(p, 180000);
    expect(imageJobs() === before + 2, 'the second carousel counted wrongly');
    const [dl2] = await Promise.all([p.waitForEvent('download'), p.getByTestId('carousel-zip').click()]);
    const z2 = join(tmpdir(), `p3-${RUN}-b.zip`); await dl2.saveAs(z2);
    const l2 = execFileSync('unzip', ['-Z1', z2]).toString().trim().split('\n'); expect(l2.length === 10 && l2.every((f) => /\.jpg$/.test(f)), `1:1 zip files: ${l2.join(',')}`);
    const jpg = execFileSync('unzip', ['-p', z2, l2[0]], { maxBuffer: 64 * 1024 * 1024 });
    let off = 2; let jw = 0, jh = 0; while (off < jpg.length) { const m = jpg[off + 1]; const len = jpg.readUInt16BE(off + 2); if (m >= 0xc0 && m <= 0xc3) { jh = jpg.readUInt16BE(off + 5); jw = jpg.readUInt16BE(off + 7); break; } off += 2 + len; }
    expect(jw === 1080 && jh === 1080, `1:1 JPG is ${jw}×${jh}`);
    await p.keyboard.press('Escape');

    // 11. 라이트
    const light = await b.newContext({ storageState: await mine.storageState(), viewport: { width: 1440, height: 1100 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(`${base}${project}/edit`, { waitUntil: 'networkidle' }); await l.getByTestId('slide-nav').waitFor({ timeout: 20000 }); await openSteps(l);
    await shot(l, 'P3-A2-carousel-light'); await axe(l, 'editor · Steps (light)');
    await light.close();

    // 12. 휴대폰 390px: 탭 5개(Template · Steps · Words · Look · Format — carousel은 Sound 없음) · Steps 시트
    const phone = await b.newContext({ storageState: await mine.storageState(), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(`${base}${project}/edit`, { waitUntil: 'networkidle' });
    const tabs = m.getByRole('navigation', { name: 'Editor sections' }); await tabs.waitFor({ timeout: 15000 });
    expect(await tabs.getByRole('button').count() === 5 && /Steps/.test(await tabs.getByRole('button').nth(1).innerText()), `phone tabs: ${await tabs.getByRole('button').allInnerTexts()}`);
    await noSideways(m, 'phone editor'); await shot(m, 'P3-AM1-carousel-phone'); await axe(m, 'phone editor · Photo carousel');
    await tabs.getByRole('button').nth(1).click(); await m.getByRole('dialog').waitFor(); await m.getByTestId('steps-body').waitFor(); await settle(m);
    await shot(m, 'P3-BM1-steps-sheet-phone');
    await small(m, 'phone Steps sheet', /step|Add step|Move|Remove|Caption|Parts|Number|Ending|Free|Full|Close|Done/i, 44);
    await noSideways(m, 'phone Steps sheet'); await axe(m, 'phone Steps sheet');
    await m.keyboard.press('Escape');
    await phone.close();

    // 12b. 사진이 8장보다 많은 작품(10장): Technique Tutorial을 고르면 단계로 쓸 사진을 먼저 고른다 (n of 10 · 8장에서 나머지 잠김 · 다시 눌러 빼기)
    const work2Title = `Roof ${RUN}`;
    const work2 = sqlRun(`insert into projects (owner_id, slug, title, status, visibility, kind, permissions, published_at) values ('${userId}', 'e2e-p3b-${RUN}', '${work2Title}', 'published', 'public', 'showcase', '${perms}', now()) returning id`);
    const cover2 = mkMedia(`media/e2e-p3b-${RUN}-cover.png`, progressPng(9), 320, 240);
    sqlRun(`insert into project_media (project_id, media_id, position) values ('${work2}', '${cover2}', 0)`);
    const media2 = [];
    for (let n = 0; n < 10; n++) {
      const post = sqlRun(`insert into posts (author_id, kind, body, project_id, visibility, created_at) values ('${userId}', 'progress', 'Roof ${n + 1}', '${work2}', 'public', '2026-10-${String(1 + n * 2).padStart(2, '0')} 12:00:00+00') returning id`);
      const m = mkMedia(`media/e2e-p3b-${RUN}-${n}.png`, progressPng(n), 320, 240);
      sqlRun(`insert into post_media (post_id, media_id, position) values ('${post}', '${m}', 0)`); media2.push(m);
    }
    await p.goto(`${base}/studio/media/new`, { waitUntil: 'networkidle' });
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    await p.getByRole('radio', { name: /One of my works/ }).check({ force: true });
    await p.getByText(work2Title).first().click().catch(() => {});
    await p.getByTestId('photo-chooser').waitFor({ timeout: 20000 });
    await p.getByRole('button', { name: 'Continue' }).click();
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    await p.getByLabel('Project name').fill(`Roof steps ${RUN}`);
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/(edit|check)/, { timeout: 30000 });
    const firstProject = projectId; projectId = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    await p.goto(`${base}/studio/media/projects/${projectId}/edit`, { waitUntil: 'networkidle' });
    await p.getByTestId('tpl-card-technique-tutorial').click();
    await p.getByTestId('choose-photos').waitFor({ timeout: 20000 });
    expect(await p.getByTestId('choose-photos-tile').count() === 10, 'the chooser shows the ten photos');
    const tiles = p.getByTestId('choose-photos-tile');
    for (let i = 0; i < 8; i++) await tiles.nth(i).click();
    expect(/8 of 10 selected/.test(await p.getByTestId('choose-photos-count').innerText()), `the count: ${await p.getByTestId('choose-photos-count').innerText()}`);
    expect(await tiles.nth(8).getAttribute('aria-disabled') === 'true' && await p.getByTestId('choose-photos-limit').isVisible(), 'the rest are not locked at eight');
    await tiles.nth(8).click({ force: true }); expect(/8 of 10 selected/.test(await p.getByTestId('choose-photos-count').innerText()), 'a locked photo was picked');
    await tiles.nth(0).click(); await tiles.nth(8).click(); // 하나 빼고 다른 하나
    expect(/8 of 10 selected/.test(await p.getByTestId('choose-photos-count').innerText()) && await tiles.nth(0).getAttribute('aria-pressed') === 'false', 'deselect then pick');
    await shot(p, 'P3-D2-choose-steps-dark'); await axe(p, 'Choose photos for the steps (dark)');
    await p.getByTestId('choose-photos-done').click(); await saved(p);
    await openSteps(p);
    expect(names() === 'Title,Step 1,Step 2,Step 3,Step 4,Step 5,Step 6,Step 7,Step 8,Result', `scenes after choosing: ${names()}`);
    const mediaOf = (assetId) => sqlRun(`select media_id from media_project_assets where id = '${assetId}'`);
    const sc2 = scenesOf(snap());
    expect(mediaOf(sc2[1].assetRefs[0]) === media2[1] && mediaOf(sc2[8].assetRefs[0]) === media2[8] && mediaOf(sc2[0].assetRefs[0]) === media2[8], 'the chosen photos are not the steps, in date order');
    expect(await p.getByTestId('steps-choose').count() === 1, 'the Steps group has a Choose photos button');
    projectId = firstProject;

    // 13. 프로젝트를 지워도 원본 사진은 그대로 (새 저장은 스냅샷 JSON뿐)
    await p.goto(`${base}${project}`); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);
    expect(sqlRun(`select count(*) from media where id in (${mediaIds.map((x) => `'${x}'`).join(',')})`) === String(mediaIds.length), 'deleting the project deleted the source photos');
    await mine.close();
    expect(!a11y.length, `accessibility problems: ${a11y.join(' | ')}`);
  },
};
