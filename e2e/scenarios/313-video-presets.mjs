// Media Lab · 영상 프리셋 3종 (시안 7-10 ~ 7-13, MEDIA_LAB_V2): 프리셋 고르기 → 제작 다큐(영상 속 날짜만 고치기 · 순서 안내 · 되돌리기 · 비공개 메모 없음) →
// 이야기(자막을 다 확인해야 내보내기, 고치면 다시) → 전시 상영(작품명 · 반복 · 16:9, 실제 영상 내보내기 1건: 1280×720 · 30초) → 남의 것은 404 → axe 라이트 · 다크 · 390px · 44px.
// 이 시나리오만의 계정(e2e-*@lefa.local). 사진은 시드의 공개 작품 사진을 가리키는 내 media 줄을 만들어 쓴다
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { AxeBuilder } from '@axe-core/playwright';
import { readMedia } from '../../apps/api/src/lib/media-files.ts';
import { startExport } from '../export-panel.mjs';
import { findSmallTargets } from '../lib.mjs';

export default {
  name: 'Video presets: pick, build documentary dates, story captions gate, exhibition film real export, others get 404, axe, phone 390px',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now();
    const account = (name) => {
      const cookie = randomBytes(24).toString('base64url');
      const id = sql(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-film-${name}-${stamp}@lefa.local', 'x', now()) returning id),
        pr as (insert into profiles (user_id, display_name, handle) select id, 'Mira Brick', 'e2ef_${name}_${stamp.toString(36)}' from u returning user_id),
        s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from pr returning user_id)
        select user_id from s`);
      return { id, cookie };
    };
    const me = account('a'); const other = account('b');
    const photos = sql(`insert into media (owner_id, kind, storage_key, mime, width, height, bytes)
      select '${me.id}', m.kind, m.storage_key, m.mime, m.width, m.height, m.bytes from media m where m.id in (select media_id from project_media_published) and m.kind = 'image' order by m.storage_key limit 3 returning id`).split('\n');
    expect(photos.length === 3, `seed photos: ${photos}`);
    const work = sql(`insert into projects (owner_id, slug, title, permissions, cover_media_id) values ('${me.id}', 'film-${stamp}', 'Steam Elephant', '{}', '${photos[0]}') returning id`);
    sql(`insert into project_media (project_id, media_id, position) values ${photos.map((m, i) => `('${work}', '${m}', ${i})`).join(', ')}`);
    const story = { blocks: [
      { id: 's1', type: 'statement', hidden: false, data: { title: '', text: 'I wondered how far bricks can carry the feel of a machine.' } },
      { id: 'd1', type: 'detail', hidden: false, data: { title: '', text: '', points: [
        { id: 'p1', title: 'Trunk chain', description: 'The joint moves one link at a time.', alt: '', mediaId: photos[1], focus: { cx: 0.3, cy: 0.5, zoom: 2 } },
        { id: 'p2', title: 'Leg gears', description: 'The gear shows on purpose.', alt: '', mediaId: photos[2], focus: null },
      ] } },
    ] };
    sql(`insert into work_stories (work_id, draft, version) values ('${work}', $j$${JSON.stringify(story)}$j$::jsonb, 1)`);
    const records = [['Leg joints', '2026-08-02', 'The gear caught, so I rebuilt it three times'], ['Trunk chain', '2026-08-16', 'Changed it to a chain'], ['Howdah', '2026-09-01', 'Lowered the height'], ['Done', '2026-09-12', 'All four legs stand']];
    sql(`insert into journal_entries (project_id, title, made_on, body, private_memo, excerpt_text, media_ids, excerpt_media_ids, position, selected) values ${records.map(([title, day, excerpt], i) => `('${work}', '${title}', '${day}', 'BODY-ONLY', 'SECRET-MEMO', '${excerpt}', array['${photos[i % 3]}']::uuid[], array['${photos[i % 3]}']::uuid[], ${i}, true)`).join(', ')}`);

    const open = async (who, viewport, theme, extra = {}, lang = null) => {
      const ctx = await b.newContext({ viewport, ...extra });
      await ctx.addCookies([{ name: 'lefa_session', value: who.cookie, url: base }, { name: 'lefa_theme', value: theme, url: base }, ...(lang ? [{ name: 'lefa_lang', value: lang, url: base }] : [])]);
      return ready(await ctx.newPage());
    };
    const desk = { width: 1440, height: 1000 }; const small = [{ width: 390, height: 844 }, 'light', { isMobile: true, hasTouch: true }];
    const p = await open(me, desk, 'dark', { acceptDownloads: true });
    const settle = async (page) => { await page.waitForTimeout(400); await page.evaluate(() => Promise.all(document.getAnimations().filter((x) => x.effect?.getComputedTiming().iterations !== Infinity).map((x) => x.finished.catch(() => undefined)))); };
    const a11y = [];
    const axe = async (page, label) => {
      await settle(page);
      // 미리보기의 글자 겹(.lf-mle-txt-lines)은 캔버스(사진) 위의 흰 글자라 axe가 뒤 배경을 못 읽는다 (화면 배경과 잰다) — 뺀다
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).exclude('.lf-mle-txt-lines').analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const snapshot = (id) => JSON.parse(sql(`select snapshot::text from media_projects where id = '${id}'`));
    const saved = async (id, pred, label) => {
      for (let i = 0; i < 60; i++) { if (pred(snapshot(id))) return snapshot(id); await p.waitForTimeout(250); }
      throw new Error(`${label}: the saved project does not have it — ${JSON.stringify(snapshot(id).film)}`);
    };
    const start = async (slug, button) => {
      await p.goto(`${base}/studio/media/new/film?work=${work}`);
      await p.getByTestId(`film-preset-${slug}`).click();
      await p.getByRole('button', { name: button }).click();
      await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/film$/);
      await p.getByTestId('film-scenes').waitFor();
      return /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    };
    const actions = () => p.locator('.lf-film-actions');

    // 1. 고르는 화면: 세 프리셋과 가져오는 수
    await p.goto(`${base}/studio/media`);
    await p.getByRole('link', { name: 'Video presets' }).click();
    await p.waitForURL((u) => u.pathname === '/studio/media/new/film');
    await p.getByRole('heading', { name: 'What video will you make?' }).waitFor();
    for (const [slug, text] of [['exhibition-film', 'Ready to make'], ['story-cinematic', 'Scenes from your story: 1'], ['build-documentary', 'Journal records: 4']]) await p.getByTestId(`film-preset-${slug}`).getByText(text).waitFor();
    await axe(p, 'dark · presets');

    // 2. 제작 다큐: 영상 속 날짜만 고친다
    const doc = await start('build-documentary', 'Start with Build documentary');
    const made = snapshot(doc);
    expect(made.aspect === '9:16' && made.durationFrames / made.fps === 28, `documentary: ${made.aspect} ${made.durationFrames / made.fps}s`);
    expect(!/SECRET-MEMO|BODY-ONLY/.test(JSON.stringify(made)), 'the private memo or body is in the video');
    await p.getByTestId('film-date-entry-1').fill('2026-09-30');
    await p.getByTestId('film-date-order').waitFor();
    const moved = await saved(doc, (s) => s.film.dates['entry-1'].value === '2026-09-30', 'date');
    expect(moved.film.dates['entry-1'].source === '2026-08-02' && moved.scenes.map((s) => s.name).join() === records.map((r) => r[0]).join(), 'the scenes moved');
    expect(sql(`select made_on::text from journal_entries where project_id = '${work}' and position = 0`) === '2026-08-02', 'the journal changed');
    await axe(p, 'dark · documentary');
    await p.getByTestId('film-date-reset').click();
    await p.getByTestId('film-date-order').waitFor({ state: 'detached' });
    await saved(doc, (s) => s.film.dates['entry-1'].value === '2026-08-02', 'date reset');

    // 3. 이야기: 자막을 다 확인해야 내보낸다
    const tale = await start('story-cinematic', 'Start with Story');
    const make = actions().getByTestId('film-export');
    expect(await make.isDisabled(), 'export is open before the captions are checked');
    await p.getByTestId('film-unchecked').getByText('Captions not checked yet: 4').waitFor();
    for (const key of ['intro', 'scene', 'intent', 'outro']) await p.getByTestId(`film-check-${key}`).check({ force: true });
    await p.getByTestId('film-unchecked').waitFor({ state: 'detached' });
    expect(await make.isEnabled(), 'export stays closed after every caption was checked');
    await p.getByRole('button', { name: 'Edit caption 3' }).click();
    await p.getByTestId('film-input-intent-quote').fill('I wanted it to look like it walks.');
    await p.getByTestId('film-unchecked').getByText('Captions not checked yet: 1').waitFor();
    expect(await make.isDisabled(), 'an edited caption still counts as checked');
    await saved(tale, (s) => JSON.stringify(s).includes('I wanted it to look like it walks.'), 'caption');
    await axe(p, 'dark · story');

    // 내 Media의 Continue는 프리셋 결과 화면으로 (자막 확인을 거기서 한다)
    await p.goto(`${base}/studio/media`);
    await p.getByRole('link', { name: /^Continue editing/ }).first().click();
    await p.waitForURL((u) => u.pathname === `/studio/media/projects/${tale}/film`);

    // 4. 전시 상영: 이름 · 반복 → 실제 영상 내보내기
    const hall = await start('exhibition-film', 'Start with Exhibition film');
    expect(snapshot(hall).aspect === '16:9' && snapshot(hall).durationFrames / snapshot(hall).fps === 30, 'exhibition film is not 16:9 · 30 s');
    await p.getByTestId('film-work-name').fill('Walking Elephant');
    await saved(hall, (s) => s.work.title === 'Walking Elephant', 'work name');
    await p.getByTestId('film-toggle-loop').click({ force: true });
    await saved(hall, (s) => !s.scenes.find((x) => x.id === 'film-back').assetRefs.length, 'loop off');
    await p.getByTestId('film-toggle-loop').click({ force: true });
    await saved(hall, (s) => s.scenes.find((x) => x.id === 'film-back').assetRefs.length === 1, 'loop on');
    await axe(p, 'dark · exhibition film');
    await actions().getByTestId('film-export').click();
    await p.waitForURL((u) => u.pathname === `/studio/media/projects/${hall}/edit`);
    const panel = p.getByTestId('export-panel');
    await panel.getByRole('dialog').waitFor({ timeout: 30000 });
    await p.waitForFunction(() => { const el = document.querySelector('[data-testid=export-checks]'); return !!el && !el.textContent.includes('Checking this browser'); }, null, { timeout: 90000 });
    await panel.getByRole('radio', { name: '720p' }).click();
    await panel.getByRole('radio', { name: '24 fps' }).click();
    await startExport(p);
    await panel.getByTestId('export-status').getByText('Ready').waitFor({ timeout: 420000 });
    const [download] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.getByTestId('export-download').click()]);
    const bytes = new Uint8Array(await readFile(await download.path()));
    const info = readMedia(bytes); const dims = info?.format === 'mp4' ? info.video : info;
    expect(dims?.width === 1280 && dims?.height === 720 && bytes.length > 100000, `video: ${bytes.length} bytes ${JSON.stringify(info)}`);
    expect(Math.abs((info.durationSec ?? 0) - 30) < 0.3, `video length ${info.durationSec}`);

    // 5. 남의 것은 404
    const stranger = await open(other, desk, 'light');
    for (const path of [`/studio/media/projects/${hall}/film`, `/studio/media/new/film?work=${work}`]) {
      await stranger.goto(`${base}${path}`); await stranger.getByTestId('media-error').and(stranger.locator('[data-kind=no-access]')).waitFor({ timeout: 10000 });
    }

    // 6. 라이트 · 390px
    const light = await open(me, desk, 'light');
    for (const [path, label] of [[`/studio/media/new/film?work=${work}`, 'presets'], [`/studio/media/projects/${hall}/film`, 'exhibition'], [`/studio/media/projects/${tale}/film`, 'story'], [`/studio/media/projects/${doc}/film`, 'documentary']]) {
      await light.goto(`${base}${path}`, { waitUntil: 'networkidle' }); await axe(light, `light · ${label}`);
      const phone = await open(me, ...small);
      await phone.goto(`${base}${path}`, { waitUntil: 'networkidle' }); await settle(phone);
      expect(await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `phone ${label}: the page scrolls sideways`);
      const low = (await phone.evaluate(findSmallTargets)).filter((s) => !s.inline && /lf-film|film-/.test(s.sel + s.name));
      const mine = await phone.evaluate(() => [...document.querySelectorAll('.lf-film-new, .lf-film')].flatMap((root) => [...root.querySelectorAll('button, select, input[type=date], a.lf-film-other, .lf-film-toggle label')])
        .map((el) => ({ box: el.getBoundingClientRect(), name: (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 30) })).filter((x) => x.box.width > 2 && x.box.height > 2 && x.box.height < 43.5).map((x) => `${x.name} ${Math.round(x.box.width)}×${Math.round(x.box.height)}`));
      expect(!low.length, `phone ${label}: small targets ${JSON.stringify(low)} ${mine.join(', ')}`);
      await axe(phone, `light · phone ${label}`);
      await phone.context().close();
    }
    expect(!a11y.length, `a11y: ${a11y.join(' ; ')}`);

    // 시안과 견주는 캡처 (E2E_SHOTS=1): 한국어, 1440 · 390
    if (process.env.E2E_SHOTS === '1') {
      for (const [path, n] of [[`/studio/media/new/film?work=${work}`, '7-10'], [`/studio/media/projects/${hall}/film`, '7-11'], [`/studio/media/projects/${tale}/film`, '7-12'], [`/studio/media/projects/${doc}/film`, '7-13']]) {
        for (const [kind, viewport, extra] of [['desktop', desk, {}], ['phone', small[0], small[2]]]) {
          const page = await open(me, viewport, 'dark', extra, 'ko');
          await page.goto(`${base}${path}`, { waitUntil: 'networkidle' }); await page.waitForTimeout(2500);
          await page.screenshot({ path: `${artifacts}/313-${n}-${kind}.png`, fullPage: true });
          await page.context().close();
        }
      }
    }
  },
};
