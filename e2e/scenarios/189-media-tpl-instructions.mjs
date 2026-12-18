// Media Lab 템플릿 개편 S13 · Instructions Promo — 카드 이름은 "Instructions Teaser" (MEDIA_TEMPLATES_V3): 샘플 3D 모델 프로젝트 → 갤러리에서 고르면 15초 · 장면은 Hero로 시작해 "Get the instructions"로 끝남 →
// 있는 정보만 보인다(샘플 모델은 표지 사진이 없다 → Cover 장면이 없고 클로즈업이 대신하며, Build 장면은 조립 단계가 있을 때만 있고 그 안의 조립 트랙은 실제 단계(step:N)만 가리킨다) →
// Make it yours › Text › Closing line의 "Quick lines" 칩이 끝맺는 문구(Get the instructions · Build it yourself · Available on Rebrickable · Free instructions available · Link in bio)를 바꾼다 →
// Mood 셋(Midnight · Pure · Motorsport)이 배경을 바꾼다 → 끝까지 내보내기(영상 15초 + 크레딧 카드 · 효과음 소리 트랙) → axe(다크 · 라이트) · 휴대폰 390px(가로 스크롤 없음 · 44px).
// 이 시나리오만의 새 계정(e2e-*@lefa.local — 끝나면 e2e:cleanup이 지운다)으로 돈다. 3D 샘플 모델이 필요하다(e2e:isolated가 LITOR_PACK_BIN으로 시드한다).
// 꺼진 모습(MEDIA_TEMPLATES_V3 꺼짐)은 별도 서버가 필요해 API 단위 테스트(media-tpl-instructions)가 잠근다
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { AxeBuilder } from '@axe-core/playwright';
import { readMedia } from '../../apps/api/src/lib/media-files.ts';
import { OUTRO_CONFIG } from '../../apps/api/src/lib/media-outro-config.ts';
import { exportReady, exportSettled, openExport, startExport } from '../export-panel.mjs';
import { findSmallTargets, toSource, sourceContinue, phoneTab } from '../lib.mjs';

const SLUG = 'instructions-promo';
export default {
  name: 'Media Lab Instructions Teaser: the gallery card makes a 15 s project that starts with the Hero and ends with the instructions line, only information that exists is shown (no cover photo → no Cover scene), the Quick lines chips change the closing line, the Moods change the look, the export ends with a 15 s video and a sound-effects track, phone 390px',
  tags: ['media', 'studio', 'a11y', 'mobile', 'tplv3'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0' || process.env.E2E_TPL_V3 === '0') return; // 꺼진 모습은 API 단위 테스트
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now(); const handle = `e2e_promo_${stamp.toString(36)}`;
    const cookie = randomBytes(24).toString('base64url');
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-promo-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Promo Maker', '${handle}' from u returning user_id),
      en as (insert into entitlements (user_id, kind, "limit", period, source, starts_at, ends_at, note)
        select user_id, k, 500, 'once', 'grant', now() - interval '1 minute', null, 'e2e: the promo scenario starts an export' from pr, (values ('media_video_monthly'), ('media_image_monthly')) v(k) returning user_id),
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
      if (!await sampleCard.count()) throw new Error('189: this database has no sample model — seed it with LITOR_PACK_BIN');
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
    const closingBox = (page) => page.getByTestId('mi-closing-line');
    const unfoldWords = async (page) => {
      const t = page.getByTestId('mi-words-toggle');
      if ((await t.getAttribute('aria-expanded')) !== 'true') await t.click();
      await closingBox(page).waitFor({ timeout: 15000 });
    };
    const savedState = (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const pickPromo = async (page) => {
      const c = card(page, SLUG);
      expect(await c.count() === 1, 'the Instructions Teaser card is not in the gallery (is MEDIA_TEMPLATES_V3 on?)');
      expect((await c.innerText()).includes('Instructions Teaser'), `the card text: ${await c.innerText()}`);
      await c.scrollIntoViewIfNeeded(); await c.click();
      await page.locator(`[data-testid=quick-preview][data-template="${SLUG}"]`).waitFor({ timeout: 30000 });
    };

    try {
      // 1. 카드 → 15초 · Hero로 시작 · 엔딩 카드로 끝 · 있는 정보만 (표지 사진이 없으니 Cover 장면 없음)
      const id = await makeProject(`Promo ${stamp.toString(36)}`);
      await pickPromo(p);
      const s1 = await savedSnap(p, id, (x) => x.templateSlug === SLUG, 'Instructions Teaser saved');
      expect(s1.durationFrames === s1.fps * 15, `the project is ${s1.durationFrames} frames at ${s1.fps} fps, not 15 s`);
      const names = s1.scenes.map((x) => x.name);
      expect(names[0] === 'Hero' && names[names.length - 1] === 'Get the instructions', `scenes: ${names.join(' / ')}`);
      expect(!names.includes('Cover'), `a Cover scene shows without a cover photo: ${names.join(' / ')}`);
      const assemble = s1.scenes.flatMap((x) => x.animationTracks ?? []).filter((a) => a.kind === 'assemble');
      expect(names.includes('Build') === (assemble.length > 0), `the Build scene and the assemble track disagree: ${names.join(' / ')} · ${assemble.length} tracks`);
      for (const a of assemble) expect((a.targetIds ?? []).length > 0 && a.targetIds.every((t) => /^step:\d+$/.test(t)), `the assemble track does not point at real steps: ${JSON.stringify(a.targetIds)}`);
      const lines = await stripLines(p);
      expect(lines.length === names.length && /Hero/.test(lines[0]) && /Get the instructions/.test(lines[lines.length - 1]), `the scene strip: ${lines.join(' | ')}`);
      const max = Number(await p.locator('.lf-mq-transport__scrub').first().getAttribute('max'));
      expect(max === s1.durationFrames - 1, `the scrubber ends at ${max}, the project has ${s1.durationFrames} frames`);
      // 장면마다 그림이 다르다 (같은 컷이 되풀이되지 않는다)
      const seen = new Set(); const pics = [];
      for (const sc of s1.scenes) { const r = await at(p, sc.startFrame + Math.floor(sc.durationFrames / 2)); expect(r.scene === sc.name, `scene at the middle of ${sc.name}: ${r.scene}`); pics.push(r.px); seen.add(r.px.join(',')); }
      expect(seen.size === s1.scenes.length, `only ${seen.size} different pictures among ${s1.scenes.length} scenes — the cuts look alike`);
      // 끝맺는 문구: 기본은 "Get the instructions"이고 마지막 프레임에 글자가 있다 (작품 주소 줄은 크레딧 카드가 맡는다)
      const ct = s1.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips).map((c) => `${c.text?.binding}:${c.text?.content ?? ''}`);
      expect(ct.some((x) => x === 'custom:Get the instructions'), `the closing text clips: ${ct.join(' | ')}`);
      expect(!ct.some((x) => x.startsWith('work-link')), 'the closing card still has the work address line next to the instructions line');
      await axe(p, 'dark editor');

      // 2. Quick lines: 칩이 끝맺는 문구를 바꾼다 (칸 · 저장된 글 · 미리보기 글자)
      await unfoldWords(p);
      const presets = p.getByTestId('mi-cta-presets');
      await presets.waitFor({ timeout: 10000 });
      const chips = await presets.locator('[data-cta]').evaluateAll((els) => els.map((e) => e.getAttribute('data-cta')));
      expect(JSON.stringify(chips) === JSON.stringify(['Get the instructions', 'Build it yourself', 'Available on Rebrickable', 'Free instructions available', 'Link in bio']), `the chips: ${chips.join(' | ')}`);
      for (const phrase of ['Build it yourself', 'Link in bio']) {
        await presets.locator(`[data-cta="${phrase}"]`).click(); await savedState(p);
        expect((await closingBox(p).inputValue()) === phrase, `the box after "${phrase}": ${await closingBox(p).inputValue()}`);
        const sx = await savedSnap(p, id, (x) => x.tracks.some((t) => t.clips.some((c) => c.text?.binding === 'custom' && c.text.content === phrase)), `"${phrase}" saved`);
        expect(sx.templateSlug === SLUG && sx.durationFrames === s1.durationFrames, `the chip changed the template or the length: ${sx.templateSlug} ${sx.durationFrames}`);
        expect((await presets.locator(`[data-cta="${phrase}"]`).getAttribute('aria-pressed')) === 'true', `the "${phrase}" chip is not shown as chosen`);
      }
      // 칸에 직접 쓴 글이 칩보다 우선이고, 칩 중 어느 것도 눌린 모습이 아니다
      await closingBox(p).fill('Instructions on my page'); await savedState(p);
      expect((await presets.locator('[aria-pressed="true"]').count()) === 0, 'a chip is shown as chosen while the box has other words');
      await closingBox(p).fill('Get the instructions'); await savedState(p);
      // 48자를 넘는 글은 칸의 한도(설정)에서 알려 준다 — 길이 한도는 설정 파일 (TBD)
      await axe(p, 'dark editor with Quick lines');

      // 3. Mood 셋: 배경이 Mood마다 다르고 길이 15초 · 끝맺는 문구는 그대로
      const looks = {};
      for (const [mood, label] of [['midnight', /Midnight/], ['pure', /Pure/], ['motorsport', /Motorsport/]]) {
        if (!(await p.getByTestId('mood-chips').isVisible())) await p.getByTestId('mi-look-toggle').click();
        await p.getByTestId('mood-chips').getByRole('button', { name: label }).click(); await savedState(p); await p.waitForTimeout(2500);
        const atm = sqlRun(`select coalesce(snapshot->'direction'->>'atmosphere', '-') from media_projects where id = '${id}'`);
        expect(atm === mood, `${mood}: the chip saved ${atm}`);
        const db = sqlRun(`select (snapshot->'scenes'->0->'environment'->>'background') || '|' || (snapshot->>'durationFrames') || '|' || jsonb_array_length(snapshot->'scenes') from media_projects where id = '${id}'`);
        const [bg, frames] = db.split('|');
        expect(Number(frames) === s1.durationFrames, `${mood}: the length changed to ${frames} frames`);
        looks[mood] = { bg, px: (await at(p, 0)).px.join(',') };
      }
      expect(looks.midnight.bg === 'studio_dark' && looks.pure.bg === 'studio_light' && looks.motorsport.bg === 'brick_red', `backgrounds: ${Object.values(looks).map((x) => x.bg).join(' / ')}`);
      expect(new Set(Object.values(looks).map((x) => x.px)).size === 3, 'two Moods show the same first frame');
      const kept = sqlRun(`select count(*) from media_projects, jsonb_array_elements(snapshot->'tracks') t, jsonb_array_elements(t->'clips') c where id = '${id}' and c->'text'->>'binding' = 'custom' and c->'text'->>'content' = 'Get the instructions'`);
      expect(kept === '1', `the closing line after the Moods: ${kept} clips with it`);

      // 4. 내보내기 (패널 · 확인 목록에 오류 없음) → 15초 + 크레딧 카드 · 효과음 소리 트랙
      await openExport(p, base, `/studio/media/projects/${id}`); await skipTour(p);
      await axe(p, 'dark export panel', '[data-testid=export-panel]');
      await panel(p).getByRole('radio', { name: '1:1' }).click(); await panel(p).getByRole('radio', { name: '720p' }).click(); await panel(p).getByRole('radio', { name: '24 fps' }).click();
      await exportSettled(p);
      const items = await checks(p);
      expect(!items.some((x) => x.state === 'error'), `the export checks have an error: ${JSON.stringify(items)}`);
      await startExport(p, null); await exportReady(p, 480000);
      await panel(p).getByRole('heading', { name: 'Your video is ready' }).waitFor();
      const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), panel(p).getByTestId('export-download').click()]);
      const file = `${artifacts}/189-promo.mp4`; await d.saveAs(file);
      const info = readMedia(new Uint8Array(await readFile(file)));
      expect(info?.format === 'mp4', `the export is not an MP4: ${JSON.stringify(info)}`);
      expect(Math.abs((info.durationSec ?? 0) - (15 + OUTRO_CONFIG.seconds)) < 0.3, `the video is ${info.durationSec}s, not 15 s + the ${OUTRO_CONFIG.seconds} s ending card`);
      expect(!!info.audio && info.audio.channels === 2, `the export has no stereo sound-effects track: ${JSON.stringify(info.audio)}`);
      const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,duration', '-of', 'json', file], { encoding: 'utf8' });
      if (probe.status === 0) {
        const streams = JSON.parse(probe.stdout).streams;
        const au = streams.find((s) => s.codec_type === 'audio'); const vi = streams.find((s) => s.codec_type === 'video');
        expect(!!au && !!vi && Math.abs(Number(au.duration) - Number(vi.duration)) < 0.2, `ffprobe streams: ${probe.stdout}`);
      } else console.log('ffprobe is not available — the audio length check was skipped');

      // 5. 라이트 · 휴대폰 390px (칩은 44px 이상, 가로 스크롤 없음)
      const light = await open('light', { width: 1440, height: 900 });
      const l = ready(await light.newPage());
      await l.goto(`${base}/studio/media/projects/${id}/edit`); await preview(l).waitFor({ timeout: 30000 }); await skipTour(l);
      await unfoldWords(l); await axe(l, 'light editor');
      await light.close();
      const phone = await open('dark', { width: 390, height: 844 }, { isMobile: true, hasTouch: true });
      const m = ready(await phone.newPage());
      await m.goto(`${base}/studio/media/projects/${id}/edit`); await preview(m).waitFor({ timeout: 30000 }); await skipTour(m); await settle(m);
      expect((await m.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1, 'the phone editor scrolls sideways');
      expect((await preview(m).getAttribute('data-template')) === SLUG, 'the phone editor did not open Instructions Teaser');
      const tiny = (await m.evaluate(findSmallTargets)).filter((s) => !s.inline && /tpl-card|Instructions Teaser/.test(s.sel + s.name));
      expect(!tiny.length, `phone: gallery targets under 44px: ${tiny.slice(0, 4).map((s) => `${s.sel} ${s.w}×${s.h}`).join(', ')}`);
      await axe(m, 'phone editor');
      // 폰: Text 시트 안의 Quick lines 칩 (44px · 가로 넘침 없음)
      await phoneTab(m, 'Words');
      const wsheet = m.getByRole('dialog', { name: 'Text' }); await wsheet.waitFor(); await settle(m);
      const mp = wsheet.getByTestId('mi-cta-presets'); await mp.waitFor({ timeout: 10000 }); await mp.scrollIntoViewIfNeeded(); await settle(m);
      const boxes = await mp.locator('[data-cta]').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { cta: e.getAttribute('data-cta'), w: r.width, h: r.height, right: r.right }; }));
      expect(boxes.length === 5, `phone: ${boxes.length} Quick lines chips`);
      const small = boxes.filter((x) => x.h < 44 || x.w < 44); expect(!small.length, `phone: Quick lines chips under 44px: ${small.map((x) => `${x.cta} ${x.w}×${x.h}`).join(', ')}`);
      expect(boxes.every((x) => x.right <= 390), `phone: a Quick lines chip runs past the screen edge: ${boxes.map((x) => x.right).join(', ')}`);
      expect((await m.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1, 'the phone Text sheet scrolls sideways');
      await axe(m, 'phone Quick lines');
      await phone.close();

      expect(!errors.length, `page errors: ${errors.slice(0, 3).join(' | ')}`);
      expect(!a11y.length, `a11y: ${a11y.join(' ; ')}`);
    } finally {
      await dark.close().catch(() => undefined);
    }
  },
};
