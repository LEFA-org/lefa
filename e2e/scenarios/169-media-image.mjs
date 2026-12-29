// Media Lab 이미지 모드 (FT-MI-A1 · A1b · AM1 · B1 · C1): 새 프로젝트 마법사는 Source → Type(이미지 · 영상) → Setup 순서 (작품 페이지에서 작품을 골라 오면 Type부터) → 이미지는 길이 칸 없이 사진 한 장 · 기본 4:5 · 크기 표시 →
// 편집기는 타임라인 · 재생 · 모드 전환 · 장면 줄 · Fine-tune 없이 Layers · Words · Look · Format · Details (?mode=fine도 같다) → 글자를 켜면 미리보기에 바로 보이고(프레임 0)
// 비율을 바꾸면 크기 칩이 바뀐다 → 저장하면 장면 하나 · 3초 · 글자는 프레임 0부터 → Export image: Still image만, PNG가 IMAGE_SIZE 그대로 → 영상 흐름(Type에서 Video)은 그대로.
// axe(라이트 · 다크, 애니메이션이 끝난 뒤) · 휴대폰 390px(가로 스크롤 없음 · 44px). 이 시나리오만의 새 계정(e2e-*@lefa.local — 끝나면 e2e:cleanup이 지운다)과 이 파일이 그리는 PNG로 돈다.
// 꺼진 모습: E2E_MEDIA_V2=0 pnpm e2e:isolated --only 169-media-image — 새 프로젝트 · 편집기 경로는 404
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { AxeBuilder } from '@axe-core/playwright';
import { readMedia } from '../../apps/api/src/lib/media-files.ts';
import { exportReady, exportSettled, startExport } from '../export-panel.mjs';
import { findSmallTargets, toSource, sourceContinue, openGroup } from '../lib.mjs';

/** MEDIA_CONFIG.image.size (apps/api/src/lib/media-config.ts) — 시나리오는 설정 파일을 직접 읽지 못해(확장자 없는 import) 같은 값을 적어 둔다. 바뀌면 이 표도 */
const IMAGE_SIZE = { '4:5': [1080, 1350], '1:1': [1080, 1080], '9:16': [1080, 1920], '16:9': [1920, 1080] };
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
/** 색이 번지는 사진 (w × h) — 빈 그림이 아닌지 볼 수 있게 */
function photo(w = 400, h = 500) {
  const rows = [];
  for (let y = 0; y < h; y++) { const row = Buffer.alloc(1 + w * 3); for (let x = 0; x < w; x++) { row[1 + x * 3] = 210 - Math.floor((y * 120) / h); row[2 + x * 3] = 80 + Math.floor((x * 120) / w); row[3 + x * 3] = 60 + Math.floor((y * 160) / h); } rows.push(row); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}

export default {
  name: 'Media Lab image mode: Type step, one photo and no length, an editor with no timeline or Fine-tune, text at frame 0, a PNG at the configured size, the video flow unchanged, axe, phone',
  tags: ['media', 'studio', 'a11y', 'mobile', 'image'],
  async run({ b, base, expect, ready, artifacts }) {
    const on = process.env.E2E_MEDIA_V2 !== '0';
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now();
    const cookie = randomBytes(24).toString('base64url');
    const uid = sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-img-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Image ${stamp}', 'e2e_img_${stamp.toString(36)}' from u returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from pr returning user_id)
      select user_id from s`);
    // 작품 하나 (사진 한 장): 작품 페이지에서 들어오는 길(?source=work&work=)이 Type부터 열리는지 보려고
    const workTitle = `Image Tower ${stamp}`;
    const workPhoto = photo(320, 400); const workKey = `media/e2e-img-${stamp}.png`;
    { const file = join(process.env.STORAGE_DIR ?? '.storage', workKey); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, workPhoto); }
    const perms = '{"viewModel":"everyone","viewParts":"everyone","sourceFile":"not_shared","allowDownloads":false,"allowComments":true,"allow3dComments":true,"license":"All rights reserved"}';
    const work = sqlRun(`insert into projects (owner_id, slug, title, status, visibility, kind, permissions, published_at) values ('${uid}', 'e2e-img-${stamp}', '${workTitle}', 'published', 'public', 'showcase', '${perms}', now()) returning id`);
    const workMedia = sqlRun(`insert into media (owner_id, kind, storage_key, mime, bytes, width, height) values ('${uid}', 'image', '${workKey}', 'image/png', ${workPhoto.length}, 320, 400) returning id`);
    sqlRun(`insert into project_media (project_id, media_id, position) values ('${work}', '${workMedia}', 0); update projects set cover_media_id = '${workMedia}' where id = '${work}'`);
    const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
    await ctx.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: 'dark', url: base }]);
    const p = ready(await ctx.newPage());
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((x) => x.effect?.getComputedTiming().iterations !== Infinity).map((x) => x.finished.catch(() => undefined))));
    const skipTour = async (page) => { for (let i = 0; i < 3; i++) { const t = page.getByRole('button', { name: 'Skip tour' }); if (await t.count()) { await t.first().click().catch(() => undefined); await page.waitForTimeout(400); } } };
    const a11y = [];
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const small = async (page, label, scope) => {
      await settle(page);
      const list = (await page.evaluate(findSmallTargets)).filter((s) => !s.inline && scope.test(s.sel + s.name));
      expect(!list.length, `${label}: targets under 44px: ${list.slice(0, 6).map((s) => `${s.sel} ${s.name} ${s.w}×${s.h}`).join(', ')}`);
    };
    const noSideways = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `${label}: the page scrolls sideways`);

    if (!on) {
      await p.goto(`${base}/studio/media/new?kind=image`);
      await p.getByText('Page not found').first().waitFor({ timeout: 15000 });
      return;
    }

    // 1. 마법사 순서 Source → Type → Setup. Source에서 사진 한 장을 고르고, Type에서 이미지를 고르면 Setup. 영상이 기본
    await p.goto(`${base}/studio/media/new`, { waitUntil: 'networkidle' }); await skipTour(p);
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    const stepNames = async (page) => (await page.locator('.lf-mwiz__steps li').allInnerTexts()).map((x) => x.replace(/^\d\s*/, '').trim());
    expect((await stepNames(p)).join(',') === 'Source,Type,Setup', `the wizard steps are ${await stepNames(p)}, not Source, Type, Setup`);
    expect(await p.locator('.lf-mwiz__steps li[aria-current=step]').innerText().then((x) => /Source/.test(x)), 'Create media does not start on Source');
    expect(await p.locator('.lf-mkind__card').count() === 0, 'the Type cards show before Source is done');
    await p.locator('label.lf-mwiz__card', { hasText: 'Photos and videos' }).click();
    await p.locator('input[type=file][multiple]').first().setInputFiles({ name: 'tower.png', mimeType: 'image/png', buffer: photo() });
    await axe(p, 'dark · Source (before Type)');
    await p.getByRole('button', { name: 'Continue' }).click();
    await h1(p).filter({ hasText: 'What do you want to make?' }).waitFor();
    expect(await p.locator('.lf-mwiz__steps li[aria-current=step]').innerText().then((x) => /Type/.test(x)), 'Continue on Source does not go to Type');
    const kinds = p.getByTestId('mv2-kind');
    expect(await kinds.getByRole('radio').count() === 2, 'the Type step does not have two cards');
    expect(await kinds.getByRole('radio', { name: /^Video/ }).isChecked(), 'Video is not the default');
    await axe(p, 'dark · Type step');
    await p.locator('.lf-mkind__card[data-kind=image]').click();
    await p.getByTestId('mv2-kind-continue').click();
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    // Setup: 길이 칸이 없다, 비율 카드마다 크기 · 기본 4:5
    expect(await p.getByRole('radiogroup', { name: 'Length' }).count() === 0, 'an image shows a length field');
    expect(await p.getByRole('radio', { name: /^4:5/ }).isChecked(), '4:5 is not the default image aspect');
    const sizes = await p.getByTestId('image-size').allInnerTexts();
    expect(sizes.length === 4 && sizes.every((s) => /\d.* × .*\d.* px/.test(s)), `aspect cards do not show sizes: ${sizes}`);
    const [w45, h45] = IMAGE_SIZE['4:5'];
    expect((await p.getByTestId('image-size-note').innerText()).replace(/,/g, '').includes(`${w45} × ${h45} px`), 'the preview note does not show the 4:5 size');
    await axe(p, 'dark · Setup (image)');
    const title = `Tower ${stamp}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 60000 });
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    expect(sqlRun(`select kind || ' ' || duration_s || ' ' || aspect || ' ' || template || ' ' || mode from media_projects where id = '${id}'`) === 'image 3 4:5 blank quick', 'the project row is not an image project');

    // 2. 편집기: 타임라인 · 재생 · 모드 전환 · 장면 줄 · Fine-tune이 없다 (?mode=fine도 같다)
    const noTime = async (page, label) => {
      for (const [what, n] of [['scene strip', await page.getByTestId('scene-strip').count()], ['play button', await page.getByRole('button', { name: 'Play' }).count()], ['editor mode', await page.getByRole('radiogroup', { name: 'Editor mode' }).count()],
        ['Fine-tune button', await page.getByTestId('to-fine-tune').count()], ['scrub', await page.getByRole('slider', { name: 'Position in the video' }).count()], ['templates', await page.getByRole('complementary', { name: 'Templates' }).count()]]) expect(n === 0, `${label}: the image editor shows ${what}`);
    };
    await p.getByTestId('image-layers').waitFor(); await skipTour(p);
    await noTime(p, 'editor');
    const [w, h] = IMAGE_SIZE['4:5'];
    expect((await p.getByTestId('image-size-chip').innerText()).replace(/,/g, '') === `4:5 · ${w} × ${h} px`, `size chip: ${await p.getByTestId('image-size-chip').innerText()}`);
    await p.goto(`${p.url().split('?')[0]}?mode=fine`, { waitUntil: 'networkidle' }); await skipTour(p);
    await p.getByTestId('image-layers').waitFor(); await noTime(p, '?mode=fine');
    expect(await p.getByRole('button', { name: 'Fine-tune' }).count() === 0, 'Fine-tune is offered');
    expect(await p.getByRole('button', { name: 'Sound' }).count() === 0 && await p.getByTestId('mi-sound').count() === 0 && await p.getByTestId('mi-build').count() === 0 && await p.getByTestId('mi-tour').count() === 0, 'a video-only group is shown');
    // 글자를 켜면 미리보기에 바로 보인다 (프레임 0 — 들어오는 움직임이 없다)
    await p.locator('label', { hasText: 'Work name' }).first().click();
    await p.locator('.lf-mq-preview__texts li').first().waitFor({ timeout: 15000 });
    const opacity = await p.locator('.lf-mq-preview__texts li').first().evaluate((el) => Number(getComputedStyle(el).opacity));
    expect(opacity === 1, `the text is not fully visible at frame 0: ${opacity}`);
    expect(await p.getByTestId('image-layer').filter({ hasText: title }).count() === 1, 'the Layers list does not show the text');
    // 비율을 바꾸면 크기 칩이 바뀐다
    await p.getByRole('radio', { name: '1:1' }).click();
    await p.waitForFunction((t) => document.querySelector('[data-testid=image-size-chip]')?.textContent?.replace(/,/g, '') === t, `1:1 · ${IMAGE_SIZE['1:1'][0]} × ${IMAGE_SIZE['1:1'][1]} px`, { timeout: 10000 });
    await p.getByRole('radio', { name: '4:5' }).click();
    // 자동 저장이 DB에 닿을 때까지 (꼬리표는 편집 직후에도 Saved일 수 있다)
    for (let i = 0; i < 60 && sqlRun(`select (snapshot is not null)::text from media_projects where id = '${id}'`) !== 'true'; i++) await p.waitForTimeout(500);
    await p.getByTestId('save-state').getByText('Saved').waitFor({ timeout: 20000 });
    // 저장된 것: 장면 하나 · 3초 · 글자는 프레임 0부터 장면 전체
    const snap = JSON.parse(sqlRun(`select snapshot::text from media_projects where id = '${id}'`));
    expect(snap.scenes.length === 1 && snap.durationFrames === 3 * snap.fps, `the stored snapshot: ${snap.scenes.length} scenes, ${snap.durationFrames} frames`);
    const clips = snap.tracks.flatMap((t) => t.clips);
    expect(clips.length >= 1 && clips.every((c) => c.startFrame === 0 && c.durationFrames === snap.durationFrames && c.fadeInFrames === 0 && !c.textAnim), `text clips are not at frame 0: ${JSON.stringify(clips.map((c) => [c.startFrame, c.durationFrames, c.fadeInFrames]))}`);
    expect(sqlRun(`select duration_s from media_projects where id = '${id}'`) === '3', 'duration_s is not 3');
    await axe(p, 'dark · image editor');
    await small(p, 'image editor', /image-layer|mi-.*-toggle|image-replace/);
    // Details: 사진은 더하지 않고 바꾼다
    await openGroup(p.getByTestId('mi-details-toggle'));
    await p.getByTestId('image-photo').waitFor();
    expect(await p.getByTestId('quick-media').count() === 0, 'the image editor lets you add more photos or videos');

    // 개요 · 목록: 길이 · 템플릿 줄이 없고, 카드는 "Image project · 4:5"
    await p.goto(`${base}/studio/media/projects/${id}`, { waitUntil: 'networkidle' }); await skipTour(p);
    await h1(p).filter({ hasText: title }).waitFor();
    const facts = await p.locator('dl.lf-mfacts').innerText();
    expect(facts.includes('4:5') && !facts.includes('Length') && !facts.includes('Template'), `overview details: ${facts}`);
    expect(await p.getByRole('link', { name: 'Export image' }).count() === 1 && await p.getByRole('link', { name: 'Template', exact: true }).count() === 0, 'the overview offers video actions');
    await p.goto(`${base}/studio/media`, { waitUntil: 'networkidle' }); await skipTour(p);
    expect((await p.locator('.lf-mcard', { hasText: title }).innerText()).includes('Image project · 4:5'), 'the list card does not say it is an image project');
    await p.goto(`${base}/studio/media/projects/${id}/edit`, { waitUntil: 'networkidle' }); await skipTour(p); await p.getByTestId('image-layers').waitFor();

    // 3. 내보내기: Still image만 · PNG가 설정한 크기 그대로
    await p.getByRole('link', { name: 'Export image' }).click();
    await p.getByTestId('export-panel').getByRole('dialog').waitFor({ timeout: 30000 }); await exportSettled(p);
    expect(await p.getByTestId('export-image-only').count() === 1 && await p.getByRole('radio', { name: 'MP4 video' }).count() === 0 && await p.getByRole('radio', { name: 'Carousel' }).count() === 0, 'the export offers more than a still image');
    expect(await p.getByRole('radio', { name: '720p' }).count() === 0, 'the export shows video quality');
    await axe(p, 'dark · image export');
    await p.getByRole('radio', { name: 'PNG' }).click();
    await startExport(p);
    await exportReady(p);
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.getByTestId('export-download').click()]);
    const png = readMedia(new Uint8Array(await readFile(await dl.path())));
    expect(png?.format === 'png' && png.width === w && png.height === h, `exported image: ${JSON.stringify(png)} (want ${w} × ${h})`);
    const colors = await p.getByTestId('export-result').evaluate(async (img) => {
      await img.decode(); const c = document.createElement('canvas'); c.width = 40; c.height = 50; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 40, 50);
      const d = g.getImageData(0, 0, 40, 50).data; const set = new Set(); for (let i = 0; i < d.length; i += 4) set.add(`${d[i] >> 3},${d[i + 1] >> 3},${d[i + 2] >> 3}`); return set.size;
    });
    expect(colors > 20, `the exported image looks empty (${colors} colours)`);
    expect(sqlRun(`select format || ' ' || kind from media_jobs where media_project_id = '${id}' order by created_at desc limit 1`) === 'png image', 'the job is not a PNG image');

    // 4. 라이트 · 휴대폰
    const light = await b.newContext({ storageState: await ctx.storageState(), viewport: { width: 1440, height: 1000 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const q = ready(await light.newPage());
    await q.goto(`${base}/studio/media/new?kind=image`, { waitUntil: 'networkidle' }); await skipTour(q);
    await h1(q).filter({ hasText: 'What do you want to start from?' }).waitFor();
    await axe(q, 'light · Source (image, ?kind=image skips Type)');
    await q.goto(`${base}/studio/media/projects/${id}/edit`, { waitUntil: 'networkidle' }); await skipTour(q);
    await q.getByTestId('image-layers').waitFor();
    await axe(q, 'light · image editor');
    await light.close();
    const phone = await b.newContext({ storageState: await ctx.storageState(), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(`${base}/studio/media/projects/${id}/edit`, { waitUntil: 'networkidle' }); await skipTour(m);
    await m.getByRole('navigation', { name: 'Editor sections' }).waitFor();
    expect(await m.getByRole('button', { name: 'Template', exact: true }).count() === 0 && await m.getByRole('button', { name: 'Sound' }).count() === 0, 'the phone tab bar shows Template or Sound');
    expect(await m.getByText('Timeline and keyframes need a bigger screen').count() === 0, 'the phone shows the timeline note');
    await noSideways(m, 'phone image editor');
    await small(m, 'phone image editor', /tabbar|ed5-top|lf-mle-back|ult-button|ult-icon/);
    await axe(m, 'dark · phone image editor');
    await m.getByRole('button', { name: 'Format' }).click();
    await m.getByTestId('mi-image-size').waitFor();
    await axe(m, 'dark · phone Format sheet');
    await phone.close();

    // 4b. 이미지 Source 모양: ?kind=image는 종류를 이미 알아 Type을 건너뛴다 — 사진 한 장만 받는 칸 → Continue는 바로 Setup
    await p.goto(`${base}/studio/media/new?kind=image`, { waitUntil: 'networkidle' }); await skipTour(p);
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    await p.locator('label.lf-mwiz__card', { hasText: 'A photo' }).click();
    const input = p.getByTestId('mv2-photo-input');
    expect(!(await input.getAttribute('multiple')) && (await input.getAttribute('accept') ?? '').includes('image/'), 'the photo picker takes more than one photo or non-images');
    await input.setInputFiles({ name: 'tower.png', mimeType: 'image/png', buffer: photo() });
    await axe(p, 'dark · Source (image)');
    await p.getByRole('button', { name: 'Continue' }).click();
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    expect(await p.getByRole('radiogroup', { name: 'Length' }).count() === 0, '?kind=image shows a length field');

    // 4c. 작품 페이지에서 작품을 골라 오면(?source=work&work=) 작품은 이미 고른 것 — 첫 화면이 Type. Back은 Source(그 작품이 골라진 채), Continue는 Setup
    await p.goto(`${base}/studio/media/new?source=work&work=${work}`, { waitUntil: 'networkidle' }); await skipTour(p);
    await h1(p).filter({ hasText: 'What do you want to make?' }).waitFor();
    expect(await p.locator('.lf-mwiz__steps li[aria-current=step]').innerText().then((x) => /Type/.test(x)), 'a work entry does not open on Type');
    await p.locator('.lf-mkind__card[data-kind=image]').click();
    await p.getByTestId('mv2-kind-continue').click();
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    expect(await p.getByLabel('Project name').inputValue() === `${workTitle} · Image`, `the image name does not start from the work: ${await p.getByLabel('Project name').inputValue()}`);
    await p.getByRole('button', { name: 'Back', exact: true }).first().click();
    await h1(p).filter({ hasText: 'What do you want to make?' }).waitFor();
    await p.getByRole('button', { name: 'Back', exact: true }).first().click();
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    expect(await p.getByRole('radio', { name: new RegExp(workTitle) }).first().isChecked(), 'the work from the entry is not picked on Source');

    // 5. 영상 흐름은 그대로: Source에 영상용 카드 → Type에서 Video → Setup에 길이 안내
    await p.goto(`${base}/studio/media/new`, { waitUntil: 'networkidle' }); await skipTour(p);
    await toSource(h1(p));
    await p.locator('label.lf-mwiz__card', { hasText: 'Photos and videos' }).click();
    await p.getByTestId('mv2-first-step').count();
    expect(await p.getByTestId('mv2-photo-input').count() === 0, 'the video flow shows the image photo picker');
    await p.locator('input[type=file][multiple]').first().setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: photo() });
    await sourceContinue(p);
    await p.getByTestId('wizard-length-note').waitFor(); // 영상 흐름: 길이 선택 대신 한 줄 안내 (이미지에는 없다)
    expect(await p.getByRole('radio', { name: /^9:16/ }).isChecked(), 'the video default aspect changed');
    await p.getByLabel('Project name').fill(`Reel ${stamp}`);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit/, { timeout: 60000 }); await skipTour(p);
    await p.getByTestId('scene-strip').waitFor();
    expect(await p.getByRole('radiogroup', { name: 'Editor mode' }).count() === 1, 'the video editor lost its mode switch');
    expect(sqlRun(`select kind from media_projects where owner_id = '${uid}' and title = 'Reel ${stamp}'`) === 'video', 'the video project is not kind video');

    await ctx.close();
    expect(!a11y.length, `axe: ${a11y.join('; ')}`);
    void artifacts;
  },
};
