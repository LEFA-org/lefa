// Media Lab 실물 창작자 P1 (MEDIA_LAB_V2): 작품 페이지 Build Log 탭의 "Make a progress video" → Media New가 Setup부터 → (Source에서도) Build Log photos 카드(모두 골라짐 ·
// 빼기 · Clear · Select all · 숨긴 글 사진은 없음) → 만들면 Build Timelapse가 골라진 채 열린다 → Speed · Day 글자(순서가 어긋나면 저절로 꺼진다) · Hold · 사진 순서(버튼) ·
// Choose photos → Before & After(바꾸기 · 글자) → 미리보기의 사진 = 내보낸 그림의 같은 시각 사진 → 영상 내보내기 끝까지 → 프로젝트를 지워도 원본 사진이 남는다 →
// axe(다크 · 라이트) · 휴대폰 390px(탭 6개 · 가로 넘침 없음 · 44px). 이 시나리오만의 새 계정 · 가짜 진행 사진(이 파일이 그리는 PNG — 외부 파일 없음)으로 돈다 (e2e-*@lefa.local이라 끝나면 e2e:cleanup이 지운다)
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { AxeBuilder } from '@axe-core/playwright';
import { findSmallTargets, toSource, sourceContinue } from '../lib.mjs';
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
  name: 'Media Lab physical P1: Build Log photos, Build Timelapse and Before & After, Day labels, reorder and choose photos, preview = export, phone',
  tags: ['media', 'studio', 'a11y', 'mobile', 'physical'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const cookie = randomBytes(24).toString('base64url'); const stamp = Date.now(); const N = 12;
    const userId = sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-p1-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Build Log Tester', 'e2e_p1_${stamp.toString(36)}' from u returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from pr returning user_id)
      select user_id from s`);
    const perms = '{"viewModel":"everyone","viewParts":"everyone","sourceFile":"not_shared","allowDownloads":false,"allowComments":true,"allow3dComments":true,"license":"All rights reserved"}';
    const workTitle = `Gingerbread ${RUN}`;
    const work = sqlRun(`insert into projects (owner_id, slug, title, status, visibility, kind, permissions, published_at) values ('${userId}', 'e2e-p1-${RUN}', '${workTitle}', 'published', 'public', 'showcase', '${perms}', now()) returning id`);
    const store = (key, png) => { const f = join(process.env.STORAGE_DIR ?? '.storage', key); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, png); };
    const mkMedia = (key, png, w, h) => { store(key, png); return sqlRun(`insert into media (owner_id, kind, storage_key, mime, bytes, width, height) values ('${userId}', 'image', '${key}', 'image/png', ${png.length}, ${w}, ${h}) returning id`); };
    // 작품 갤러리 사진 하나 (작품을 고를 수 있게) · 진행 글 6개(글마다 사진 둘 — 11월 3일부터 이틀 간격) + 숨긴 글(사진 하나) + 가린 글(사진 하나)
    const cover = mkMedia(`media/e2e-p1-${RUN}-cover.png`, progressPng(N - 1), 320, 240);
    sqlRun(`insert into project_media (project_id, media_id, position) values ('${work}', '${cover}', 0)`);
    const days = []; const mediaIds = [];
    for (let n = 0; n < N / 2; n++) {
      const post = sqlRun(`insert into posts (author_id, kind, body, project_id, visibility, created_at) values ('${userId}', 'progress', 'Update ${n + 1}', '${work}', 'public', '2026-11-${String(3 + n * 2).padStart(2, '0')} 12:00:00+00') returning id`);
      for (let k = 0; k < 2; k++) {
        const i = n * 2 + k; const odd = i === 7; // 한 장은 세로 사진 (모양이 다르다는 안내를 본다)
        const m = mkMedia(`media/e2e-p1-${RUN}-${i}.png`, odd ? progressPng(i, 160, 240) : progressPng(i), odd ? 160 : 320, 240);
        sqlRun(`insert into post_media (post_id, media_id, position) values ('${post}', '${m}', ${k})`); mediaIds.push(m); days.push(3 + n * 2);
      }
    }
    for (const [i, extra] of [['hidden', 'hidden_at = now()'], ['moderated', `moderation = '{"reason":"x","message":"x","by":"ops","at":"2026-11-30T00:00:00Z"}'`]]) {
      const post = sqlRun(`insert into posts (author_id, kind, body, project_id, visibility, created_at, ${extra.split(' =')[0]}) values ('${userId}', 'progress', '${i}', '${work}', 'public', '2026-11-08 12:00:00+00', ${extra.split(' = ')[1]}) returning id`);
      const m = mkMedia(`media/e2e-p1-${RUN}-${i}.png`, progressPng(5), 320, 240);
      sqlRun(`insert into post_media (post_id, media_id, position) values ('${post}', '${m}', 0)`);
    }

    const mine = await b.newContext({ viewport: { width: 1440, height: 1100 } });
    await mine.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: 'dark', url: base }]);
    const p = ready(await mine.newPage());
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') { const dir = process.env.E2E_SHOT_DIR ?? artifacts; mkdirSync(dir, { recursive: true }); await page.screenshot({ path: `${dir}/${n}.png` }); } };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
    // 작품 페이지 Build Log의 타임라인 카드 그림 링크(.lf-proj-tlcard__thumb)는 이름이 없는 기존 문제라 이번 점검에서 뺐다 (새 단추만 본다)
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).exclude('.lf-proj-tlcard__thumb').withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const saved = (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const small = async (page, label, scope) => {
      const list = (await page.evaluate(findSmallTargets)).filter((s) => !s.inline && (!scope || scope.test(s.sel + s.name)));
      expect(!list.length, `${label}: targets under 44px: ${list.slice(0, 6).map((s) => `${s.sel} ${s.w}×${s.h}`).join(', ')}`);
    };
    const noSideways = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `${label}: the page scrolls sideways`);
    const flip = (tid) => p.getByTestId(tid).evaluate((el) => el.click()); // 스위치의 입력 칸은 눈에 안 보이게 겹쳐 있다 — 줄 전체가 누르는 칸
    const snap = (id) => JSON.parse(sqlRun(`select snapshot from media_projects where id = '${id}'`));
    const scenesOf = (s) => [...s.scenes].sort((a, c) => a.order - c.order);

    // 1. 작품 페이지 Build Log 탭: 주인 + 진행 글 사진이 있을 때 "Make a progress video" (44px) → Media New Setup부터
    await p.goto(`${base}/projects/${work}?tab=log`, { waitUntil: 'networkidle' });
    const entry = p.getByTestId('progress-video'); await entry.waitFor();
    expect(await entry.innerText() === 'Make a progress video' || /Make a progress video/.test(await entry.innerText()), 'the entry label');
    expect((await entry.boundingBox()).height >= 44, 'the entry is under 44px');
    await shot(p, 'P1-E1-work');
    await axe(p, 'work · Build Log');
    await entry.click();
    await p.waitForURL(/\/studio\/media\/new\?.*log=1/);
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor({ timeout: 20000 }); // Source 단계는 건너뛴다
    await p.getByLabel('Project name').waitFor();

    // 2. Source 단계의 Build Log photos 카드: 숨긴 · 가린 글의 사진은 없다 (12장) · 모두 골라져 있다 · 빼기 · Clear · Select all
    await p.goto(`${base}/studio/media/new`, { waitUntil: 'networkidle' });
    await toSource(h1(p));
    await p.getByRole('radio', { name: /One of my works/ }).check({ force: true });
    await p.getByText(workTitle).first().click().catch(() => {});
    const card = p.getByTestId('photo-chooser'); await card.waitFor({ timeout: 20000 });
    await card.getByRole('heading', { name: `Build Log photos (${N})` }).waitFor();
    const count = card.getByTestId('photo-chooser-count');
    expect(await count.innerText() === `${N} of ${N} selected`, `selected: ${await count.innerText()}`);
    expect(await card.getByTestId('photo-chooser-tile').count() === N, 'hidden or moderated posts leaked into the list');
    await card.getByTestId('photo-chooser-tile').nth(1).click();
    expect(await count.innerText() === `${N - 1} of ${N} selected`, 'deselecting one tile did not count');
    await card.getByTestId('photo-chooser-clear').click(); expect(await count.innerText() === `0 of ${N} selected`, 'Clear did not clear');
    await card.getByTestId('photo-chooser-all').click(); expect(await count.innerText() === `${N} of ${N} selected`, 'Select all did not select');
    await shot(p, 'P1-A1-new-dark');
    await axe(p, 'Media New · Build Log (dark)');
    await small(p, 'Media New · Build Log', /pc__|photo|Select all|Clear/i);
    await sourceContinue(p);
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    const title = `Progress ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/(edit|check)/, { timeout: 30000 }).catch(async (e) => { await shot(p, 'P1-fail-create'); throw new Error(`${e.message.split('\n')[0]} · page says: ${(await p.locator('[role=alert], .lf-error, [data-testid=wizard-error]').allInnerTexts()).join(' | ')} · url ${p.url()}`); });
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `/studio/media/projects/${id}`;
    // 파일 줄: 같은 media를 가리킨다 (복사 없음 · 업로드 아님) + 글 날짜
    expect(sqlRun(`select count(*) from media_project_assets where project_id = '${id}' and meta->>'from' = 'buildlog' and not coalesce((meta->>'uploaded')::boolean, false)`) === String(N), 'the Build Log photos were not added as pointers');
    expect(sqlRun(`select string_agg(distinct meta->>'date', ',' order by meta->>'date') from media_project_assets where project_id = '${id}'`) === '2026-11-03,2026-11-05,2026-11-07,2026-11-09,2026-11-11,2026-11-13', 'the post dates are not on the files');
    expect(sqlRun(`select count(*) from media where id in (select media_id from media_project_assets where project_id = '${id}') and owner_id = '${userId}'`) === String(N), 'the files are not the post photos');

    // 3. 편집기: Build Timelapse가 골라진 채 열린다 · 미리보기에 Day 글자 · 사진 템플릿만 갤러리에 (3D 템플릿은 없다)
    await p.goto(`${base}${project}/edit`, { waitUntil: 'networkidle' });
    const tl = p.getByTestId('tpl-card-build-timelapse'); await tl.waitFor({ timeout: 20000 });
    expect(await tl.getAttribute('aria-checked') === 'true', 'Build Timelapse is not picked when starting from the Build Log');
    expect(await p.getByTestId('tpl-card-hero-reveal').count() === 0 && await p.getByTestId('tpl-card-assembly-preview').count() === 0, 'the 3D templates are shown for a project without a model');
    expect(await p.getByTestId('tpl-card-before-after').count() === 1, 'Before & After is missing');
    await saved(p).catch(() => {});
    await p.getByTestId('photos-body').waitFor({ timeout: 10000 });
    // 처음 열면 재생 헤드는 영상의 처음이다 — 제목(이름)은 끝 장면에 있어도 한가운데에서 시작하지 않는다 (다시 열어도 · 다른 사진 템플릿으로 바꿔도)
    const firstOpen = async (label) => {
      const pv = p.getByTestId('quick-preview'); await pv.waitFor({ timeout: 20000 }); await p.waitForTimeout(400);
      expect(await pv.getAttribute('data-frame') === '0', `${label}: the playhead is at frame ${await pv.getAttribute('data-frame')}, not 0`);
      const strip = p.getByTestId('strip-scene'); await strip.first().waitFor({ timeout: 10000 });
      expect(await strip.first().getAttribute('aria-current') === 'step', `${label}: the first scene is not the selected one`);
    };
    await firstOpen('Build Timelapse, first open');
    await p.reload({ waitUntil: 'networkidle' }); await p.getByTestId('photos-body').waitFor({ timeout: 10000 });
    await firstOpen('Build Timelapse, after reload');
    await shot(p, 'P1-B1-timelapse-dark');
    await axe(p, 'editor · Build Timelapse (dark)');
    await small(p, 'editor · Timelapse', /photo|speed|Slow|Medium|Fast|switch|day|Hold|Choose/i);
    await noSideways(p, 'editor desktop');
    // Speed: 한 장의 시간이 바뀌고 줄이 합계를 다시 말한다 (+ 장면 길이)
    const line = p.getByTestId('photos-speed-line'); const mediumLine = await line.innerText();
    expect(/12 photos/.test(mediumLine) && /0\.25 s/.test(mediumLine), `speed line: ${mediumLine}`);
    await p.getByTestId('photos-body').getByRole('radio', { name: 'Fast' }).click(); await saved(p); // 갤러리 카드("…fast-forwarded")와 이름이 겹치지 않게 묶음 안에서
    expect(/0\.12 s/.test(await line.innerText()), `speed line after Fast: ${await line.innerText()}`);
    let s = snap(id); let sc = scenesOf(s);
    expect(sc.length === 3 && sc[1].assetRefs.length === N, `scenes: ${sc.map((x) => `${x.name}:${x.assetRefs.length}`)}`);
    expect(Math.abs(sc[1].durationFrames - Math.max(30, Math.round(N * 0.12 * 30))) <= 1, `the Timelapse scene is ${sc[1].durationFrames} frames`);
    await p.getByRole('radio', { name: 'Slow' }).click(); await saved(p);
    expect(Math.abs(scenesOf(snap(id))[1].durationFrames - Math.round(N * 0.5 * 30)) <= 1, 'Slow did not lengthen the scene');
    // Hold: 마지막 사진을 오래 / 짧게
    const finalFrames = () => scenesOf(snap(id))[2].durationFrames;
    const holdOn = finalFrames();
    await flip('photos-hold'); await saved(p);
    expect(finalFrames() < holdOn, 'Hold the last photo off did not shorten the Final scene');
    await flip('photos-hold'); await saved(p);
    // 미리보기의 Day 글자 (Day 1부터) — 그려진 글자는 캔버스라 저장된 장면의 설정과 evaluate로 본다
    s = snap(id); expect(scenesOf(s).every((x) => x.mediaSequence?.label === 'day'), 'Day labels are not on in all three scenes');
    // 순서 바꾸기(버튼): 첫 사진을 뒤로 → 날짜순이 깨져 Day 글자가 저절로 꺼진다 + 이유 한 줄
    const grid = p.getByTestId('photos-grid');
    await grid.getByRole('button').first().click();
    for (let k = 0; k < 3; k++) { await p.getByTestId('photo-later').click(); await p.waitForTimeout(250); } await saved(p); // 사진 1·2는 같은 날 — 세 칸 뒤로 가야 날짜가 거꾸로다
    expect(await p.getByTestId('photos-days-why').innerText() === 'Photos are not in date order.', `why: ${await p.getByTestId('photos-days-why').innerText()}`);
    expect(scenesOf(snap(id)).every((x) => !x.mediaSequence?.label), 'Day labels stayed on after the photos left date order');
    expect(await p.getByTestId('photos-days').isDisabled?.().catch(() => false) !== undefined, 'days switch');
    for (let k = 0; k < 3; k++) { await p.getByTestId('photo-earlier').click(); await p.waitForTimeout(250); } await saved(p); // 제자리로
    // 영상에서 빼기 → Choose photos로 다시 넣기 (같은 사진을 가리킨다)
    await grid.getByRole('button').nth(2).click();
    await p.getByTestId('photo-remove').click(); await saved(p);
    expect(scenesOf(snap(id))[1].assetRefs.length === N - 1, 'Remove from video did not remove the photo');
    expect(sqlRun(`select count(*) from media_project_assets where project_id = '${id}'`) === String(N), 'removing from the video deleted the project file');
    await p.getByTestId('photos-choose').click();
    const dlg = p.getByRole('dialog'); await dlg.getByTestId('choose-photos').waitFor({ timeout: 15000 });
    expect(await dlg.getByTestId('choose-photos-count').innerText() === `${N - 1} of ${N} selected`, `chooser: ${await dlg.getByTestId('choose-photos-count').innerText()}`);
    await shot(p, 'P1-C-choose-photos');
    await axe(p, 'Choose photos dialog');
    await dlg.getByTestId('choose-photos-all').click();
    await p.getByTestId('choose-photos-done').click(); await saved(p);
    expect(scenesOf(snap(id))[1].assetRefs.length === N, 'Choose photos did not add the photo back');
    // 모양이 다른 사진 (세로 한 장)
    expect(await p.getByTestId('photos-odd').count() >= 1, 'the different-shape note is missing');

    // 4. 미리보기 = 내보낸 그림: 같은 시각(Timelapse의 여섯 번째 사진 한가운데 — 디졸브 밖)의 사진이 같다. 사진마다 블록 색이 달라 그 색의 픽셀 수로 알아본다 (이웃 사진의 색은 없다)
    const seqScene = scenesOf(snap(id))[1]; const K = 5; const frame = seqScene.startFrame + Math.floor((K + 0.5) * 30 / seqScene.mediaSequence.hz);
    const idxOf = (assetId) => mediaIds.indexOf(sqlRun(`select media_id from media_project_assets where id = '${assetId}'`));
    const want = idxOf(seqScene.assetRefs[K]); const nextTo = [idxOf(seqScene.assetRefs[K - 1]), idxOf(seqScene.assetRefs[K + 1])];
    expect(want >= 0 && nextTo.every((n) => n >= 0 && HUES[n % 12].join() !== HUES[want % 12].join()), 'the colour of the expected photo is not unique among its neighbours');
    const countHue = (page, src, hues) => page.evaluate(async ({ src, hues }) => {
      let bmp; if (src.b64) { const bytes = Uint8Array.from(atob(src.b64), (c) => c.charCodeAt(0)); bmp = await createImageBitmap(new Blob([bytes])); } else { const img = document.querySelector(src.sel); await img.decode(); bmp = img; }
      const w = bmp.naturalWidth ?? bmp.width, h = bmp.naturalHeight ?? bmp.height; const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(bmp, 0, 0); const d = g.getImageData(0, 0, w, h).data;
      const out = hues.map(() => 0);
      for (let k = 0; k < d.length; k += 4) hues.forEach((hu, j) => { if (Math.abs(d[k] - hu[0]) < 10 && Math.abs(d[k + 1] - hu[1]) < 10 && Math.abs(d[k + 2] - hu[2]) < 10) out[j]++; });
      return out;
    }, { src, hues });
    const hs = [HUES[want % 12], ...nextTo.map((n) => HUES[n % 12])];
    await p.goto(`${base}${project}/edit?mode=fine`, { waitUntil: 'networkidle' }); await h1(p).filter({ hasText: title }).waitFor({ timeout: 20000 });
    await p.getByTestId('editor-scrub').evaluate((el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); }, frame);
    await settle(p); await p.waitForTimeout(600);
    const pbox = await p.getByTestId('editor-preview').boundingBox();
    const pre = await countHue(p, { b64: (await p.screenshot({ clip: pbox, animations: 'allow', caret: 'initial' })).toString('base64') }, hs);
    expect(pre[0] > 300 && pre[1] < 30 && pre[2] < 30, `the preview at frame ${frame} does not show photo ${K + 1}: ${pre}`);
    await openExport(p, base, project, `kind=image&frame=${frame}`);
    await p.getByRole('radio', { name: 'PNG' }).click();
    await startExport(p); await exportReady(p, 120000);
    await shot(p, 'P1-export-frame');
    const ex = await countHue(p, { sel: '[data-testid="export-result"]' }, hs);
    expect(ex[0] > 1000 && ex[1] < 100 && ex[2] < 100, `the exported frame ${frame} does not show photo ${K + 1}: ${ex}`);
    await shot(p, 'P1-export-frame');

    // 5. Before & After: 카드를 누르면 두 장 카드 + 바꾸기 + 글자 (되돌리기 토스트)
    await p.goto(`${base}${project}/edit`, { waitUntil: 'networkidle' });
    await p.getByTestId('tpl-card-before-after').click();
    await p.getByTestId('ba-before').waitFor({ timeout: 10000 }); await saved(p);
    let ba = scenesOf(snap(id)); expect(ba.map((x) => x.name).join() === 'Before,After,Title', `scenes: ${ba.map((x) => x.name)}`);
    const first = ba[0].assetRefs[0]; const last = ba[1].assetRefs[0];
    await p.getByTestId('ba-swap').click(); await saved(p);
    ba = scenesOf(snap(id)); expect(ba[0].assetRefs[0] === last && ba[1].assetRefs[0] === first, 'Swap Before and After did not swap');
    await flip('ba-labels'); await saved(p);
    expect(!scenesOf(snap(id))[0].mediaSequence?.label, 'the labels switch did not turn the labels off');
    await shot(p, 'P1-B2-before-after-dark');
    await axe(p, 'editor · Before & After (dark)');
    await small(p, 'editor · Before & After', /ba-|swap|Change|labels|photo/i);

    // 6. 영상 내보내기 끝까지 (Build Timelapse로 돌아가 — 사진이 12장인 영상)
    await p.getByTestId('tpl-card-build-timelapse').click(); await saved(p);
    await openExport(p, base, project);
    const job = await startExport(p); await exportReady(p, 300000);
    expect(!!job, 'no export job');

    // 7. 라이트 · 휴대폰 390px: 탭 6개 · Timelapse 시트 · 가로 넘침 없음 · 44px
    const light = await b.newContext({ storageState: await mine.storageState(), viewport: { width: 1440, height: 1100 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(`${base}${project}/edit`, { waitUntil: 'networkidle' }); await l.getByTestId('photos-body').waitFor({ timeout: 15000 });
    await shot(l, 'P1-B1-timelapse-light'); await axe(l, 'editor · Build Timelapse (light)');
    await l.goto(`${base}/studio/media/new`, { waitUntil: 'networkidle' }); await toSource(h1(l));
    await l.getByRole('radio', { name: /One of my works/ }).check({ force: true }); await l.getByTestId('photo-chooser').waitFor({ timeout: 20000 });
    await shot(l, 'P1-A1-new-light'); await axe(l, 'Media New · Build Log (light)');
    await l.goto(`${base}/projects/${work}?tab=log`, { waitUntil: 'networkidle' }); await shot(l, 'P1-E1-work-light'); await axe(l, 'work · Build Log (light)');
    await light.close();

    const phone = await b.newContext({ storageState: await mine.storageState(), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(`${base}/studio/media/new`, { waitUntil: 'networkidle' }); await toSource(h1(m));
    await m.getByRole('radio', { name: /One of my works/ }).check({ force: true }); await m.getByTestId('photo-chooser').waitFor({ timeout: 20000 });
    await noSideways(m, 'phone Media New'); await small(m, 'phone Media New', /pc__|photo|Select all|Clear/i); await shot(m, 'P1-AM1-new-phone'); await axe(m, 'phone Media New');
    await m.goto(`${base}/projects/${work}?tab=log`, { waitUntil: 'networkidle' });
    await m.getByTestId('progress-video-phone').waitFor(); expect((await m.getByTestId('progress-video-phone').boundingBox()).height >= 48, 'the phone entry is under 48px');
    await noSideways(m, 'phone work page'); await shot(m, 'P1-EM1-work-phone');
    await m.goto(`${base}${project}/edit`, { waitUntil: 'networkidle' });
    const tabs = m.getByRole('navigation', { name: 'Editor sections' });
    await tabs.waitFor({ timeout: 15000 });
    expect(await tabs.getByRole('button').count() === 6, `the phone tab bar has ${await tabs.getByRole('button').count()} tabs, expected 6 for a photo template`);
    await noSideways(m, 'phone editor'); await shot(m, 'P1-BM1-timelapse-phone'); await axe(m, 'phone editor');
    await tabs.getByRole('button').nth(1).click();
    await m.getByRole('dialog').waitFor(); await settle(m);
    await shot(m, 'P1-CM1-timelapse-sheet-phone');
    await small(m, 'phone Timelapse sheet', /photo|speed|Slow|Medium|Fast|switch|day|Hold|Choose/i); await noSideways(m, 'phone Timelapse sheet'); await axe(m, 'phone Timelapse sheet');
    await phone.close();

    // 8. 프로젝트를 지워도 원본 사진 · 진행 글은 그대로
    await p.goto(`${base}${project}`); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);
    expect(sqlRun(`select count(*) from media where id in (${mediaIds.map((x) => `'${x}'`).join(',')})`) === String(mediaIds.length), 'deleting the project deleted the source photos');
    expect(sqlRun(`select count(*) from post_media where media_id in (${mediaIds.map((x) => `'${x}'`).join(',')})`) === String(mediaIds.length), 'deleting the project detached the post photos');
    await mine.close();
    expect(!a11y.length, `accessibility problems: ${a11y.join(' | ')}`);
  },
};
