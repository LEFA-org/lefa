// Media Lab 템플릿 개편 S13 → Cinematic Assembly — 이 파일은 예전에 Instructions Promo(카드 이름 Instructions Teaser, 15초 · Hero로 시작 · "Get the instructions"로 끝 · Quick lines 칩 · Mood 셋)를 봤다.
// 그 템플릿은 지웠고(설명서 홍보 둘 모두 Cinematic Assembly로 대체 — 옛 slug는 별칭), 설명서 링크 끝 글은 145가 Cinematic Assembly의 끝 글로 본다. 그래서 이 시나리오는 같은 틀(샘플 3D 모델 프로젝트 → 갤러리 카드 → 장면 · 저장 모습 ·
// 끝까지 내보내기 · axe · 휴대폰 390px)로 새 템플릿을 본다: 샘플 3D 모델 프로젝트는 템플릿을 고르지 않아도 Cinematic Assembly로 열리고(갤러리 맨 앞 · 고른 카드) →
// 갤러리에서 쇼케이스로 갔다가 카드로 다시 고르면 장면은 Hook · Assembly · Reveal 셋이고 길이는 모델이 정하며(장면 길이의 합 = 프로젝트 길이) →
// Assembly 장면은 부품마다 개별 하이라이트(조립 트랙의 spotlight)와 조립을 따라가는 카메라 구도(cameraTrack.options.shots)를 가진다 → 장면마다 그림이 다르다 →
// Make it yours › Motion의 Part highlight(Subtle · Strong)가 하이라이트 세기를, Camera distance(Near)가 구도의 채움을 바꾸고 고른 값만 direction.motion에 남는다 →
// 옛 주소 ?template=instructions-promo(지운 Instructions Teaser)는 Cinematic Assembly로 열린다 → 끝까지 내보내기(영상 길이 = 프로젝트 길이 + 크레딧 카드 · 소리 트랙 없음 — 효과음 기본 꺼짐) →
// axe(다크 · 라이트) · 휴대폰 390px(가로 스크롤 없음 · 44px · Motion 시트의 Part highlight · Camera distance).
// 이 시나리오만의 새 계정(e2e-*@lefa.local — 끝나면 e2e:cleanup이 지운다)으로 돈다. 3D 샘플 모델이 필요하다(e2e:isolated가 LITOR_PACK_BIN으로 시드한다).
// Cinematic Assembly는 MEDIA_TEMPLATES_V3와 상관없이 열리지만, 이 시나리오가 보는 Make it yours › Motion 묶음은 새 화면(V3) 것이라 꺼진 실행(E2E_TPL_V3=0)에서는 건너뛴다 — 꺼진 모습은 API 단위 테스트가 잠근다
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { AxeBuilder } from '@axe-core/playwright';
import { readMedia } from '../../apps/api/src/lib/media-files.ts';
import { CAS_CONFIG } from '../../apps/api/src/lib/media-cinematic-assembly-config.ts';
import { OUTRO_CONFIG } from '../../apps/api/src/lib/media-outro-config.ts';
import { exportReady, exportSettled, openExport, startExport } from '../export-panel.mjs';
import { findSmallTargets, toSource, sourceContinue, phoneTab } from '../lib.mjs';

const SLUG = 'cinematic-assembly';
const RETIRED = 'instructions-promo'; // 지운 Instructions Teaser — 옛 주소 · 옛 프로젝트는 Cinematic Assembly로 잇는다
export default {
  name: 'Media Lab Cinematic Assembly (replaces Instructions Teaser): a 3D model project opens on it, three scenes Hook / Assembly / Reveal with the length set by the model, per-part highlights and a camera that follows the assembly, Part highlight and Camera distance change them, the old Instructions Teaser address opens it, the export ends with the model-set length (no sound track — effects are off by default), phone 390px',
  tags: ['media', 'studio', 'a11y', 'mobile', 'tplv3'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0' || process.env.E2E_TPL_V3 === '0') return; // 꺼진 모습은 API 단위 테스트
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now(); const handle = `e2e_cas_${stamp.toString(36)}`;
    const cookie = randomBytes(24).toString('base64url');
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-cas-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Assembly Maker', '${handle}' from u returning user_id),
      en as (insert into entitlements (user_id, kind, "limit", period, source, starts_at, ends_at, note)
        select user_id, k, 500, 'once', 'grant', now() - interval '1 minute', null, 'e2e: the Cinematic Assembly scenario starts an export' from pr, (values ('media_video_monthly'), ('media_image_monthly')) v(k) returning user_id),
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
    const makeProject = async (name, query = '') => {
      await p.goto(`${base}/studio/media/new${query}`);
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
    const savedState = (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const pick = async (page, slug, name) => {
      const c = card(page, slug);
      expect(await c.count() === 1, `the ${name} card is not in the gallery`);
      expect((await c.innerText()).includes(name), `the card text: ${await c.innerText()}`);
      await c.scrollIntoViewIfNeeded(); await c.click();
      await page.locator(`[data-testid=quick-preview][data-template="${slug}"]`).waitFor({ timeout: 30000 });
    };
    /** 조립 트랙들 (모든 장면) */
    const assembleOf = (snap) => snap.scenes.flatMap((x) => x.animationTracks ?? []).filter((a) => a.kind === 'assemble');
    const strengthOf = (snap) => Math.max(0, ...assembleOf(snap).map((a) => a.spotlight?.strength ?? 0));
    const shotsOf = (snap) => snap.scenes.flatMap((x) => x.cameraTrack?.options?.shots ?? []);
    const meanFill = (snap) => { const f = shotsOf(snap).map((x) => x.fill); return f.reduce((a, c) => a + c, 0) / Math.max(1, f.length); };
    const motionOf = (id) => JSON.parse(sqlRun(`select coalesce(snapshot->'direction'->'motion', 'null'::jsonb) from media_projects where id = '${id}'`));
    const seg = (page, id, label) => page.getByTestId(id).getByRole('radio', { name: label });

    try {
      // 1. 템플릿을 고르지 않은 샘플 3D 모델 프로젝트는 Cinematic Assembly로 열린다 (갤러리 맨 앞 · 고른 카드) — 지운 설명서 홍보 카드는 없다
      const id = await makeProject(`Assembly ${stamp.toString(36)}`);
      expect(await card(p, SLUG).getAttribute('aria-checked') === 'true', 'a sample 3D model project did not open on Cinematic Assembly');
      expect(await p.getByRole('radiogroup', { name: 'Templates' }).locator('[data-slug]').first().getAttribute('data-slug') === SLUG, 'Cinematic Assembly is not the first card');
      expect(await card(p, RETIRED).count() === 0 && await card(p, 'instructions-promo-light').count() === 0, 'a retired Instructions card is still in the gallery');
      // 쇼케이스로 갔다가 카드로 다시 고른다 → 저장된 모습 (되돌아온 길도 같은 장면)
      await pick(p, 'cinematic-reveal', 'Cinematic Showcase'); await savedState(p);
      await pick(p, SLUG, 'Cinematic Assembly'); await savedState(p);
      const s1 = await savedSnap(p, id, (x) => x.templateSlug === SLUG, 'Cinematic Assembly saved');
      const names = s1.scenes.map((x) => x.name);
      expect(JSON.stringify(names) === JSON.stringify(['Hook', 'Assembly', 'Reveal']), `scenes: ${names.join(' / ')}`);
      // 길이는 모델이 정한다: 장면 길이의 합 = 프로젝트 길이 (마법사에서 고른 초가 아니다)
      const sum = s1.scenes.reduce((a, x) => a + x.durationFrames, 0);
      expect(sum === s1.durationFrames && s1.scenes.at(-1).startFrame + s1.scenes.at(-1).durationFrames === s1.durationFrames, `the scene lengths (${sum}) do not add up to the project (${s1.durationFrames} frames)`);
      const lines = await stripLines(p);
      expect(lines.length === names.length && /Hook/.test(lines[0]) && /Reveal/.test(lines[lines.length - 1]), `the scene strip: ${lines.join(' | ')}`);
      const max = Number(await p.locator('.lf-mq-transport__scrub').first().getAttribute('max'));
      expect(max === s1.durationFrames - 1, `the scrubber ends at ${max}, the project has ${s1.durationFrames} frames`);
      // Assembly 장면: 부품마다 개별 하이라이트(spotlight)가 있는 조립 트랙과, 조립을 따라가는 카메라 구도 (shots)
      const assemble = assembleOf(s1);
      expect(assemble.length > 0 && assemble.some((a) => a.spotlight && a.spotlight.strength > 0 && a.spotlight.dim > 0), `the assemble tracks have no part highlight: ${JSON.stringify(assemble.slice(0, 2).map((a) => a.spotlight))}`);
      const assembly = s1.scenes[1];
      expect((assembly.animationTracks ?? []).some((a) => a.kind === 'assemble') && (assembly.cameraTrack?.options?.shots ?? []).length > 0, 'the Assembly scene has no assemble track or no camera shots that follow it');
      expect(s1.scenes.every((x) => x.environment.background === CAS_CONFIG.background), `the background is not the template's (${CAS_CONFIG.background}): ${s1.scenes.map((x) => x.environment.background).join(' / ')}`);
      // 장면마다 그림이 다르다 (같은 컷이 되풀이되지 않는다)
      const seen = new Set();
      for (const sc of s1.scenes) { const r = await at(p, sc.startFrame + Math.floor(sc.durationFrames / 2)); expect(r.scene === sc.name, `scene at the middle of ${sc.name}: ${r.scene}`); seen.add(r.px.join(',')); }
      expect(seen.size === s1.scenes.length, `only ${seen.size} different pictures among ${s1.scenes.length} scenes — the cuts look alike`);
      await axe(p, 'dark editor');

      // 2. Make it yours › Motion: Part highlight · Camera distance. 고른 값만 direction.motion에 남고 템플릿 · 길이는 그대로
      expect(motionOf(id) === null || (motionOf(id).spotlight === undefined && motionOf(id).camera === undefined), `a highlight or camera choice was saved before the person chose: ${JSON.stringify(motionOf(id))}`);
      if (!(await p.getByTestId('cas-body').isVisible().catch(() => false))) await p.getByTestId('mi-motion-toggle').click();
      await p.getByTestId('cas-body').waitFor({ timeout: 15000 });
      await seg(p, 'cas-spotlight-seg', 'Subtle').click(); await savedState(p);
      const soft = await savedSnap(p, id, (x) => x.direction?.motion?.spotlight === 'soft', 'Subtle highlight saved');
      expect(soft.templateSlug === SLUG && soft.durationFrames === s1.durationFrames && soft.scenes.length === 3, `the highlight choice changed the template, the length or the scenes: ${soft.templateSlug} ${soft.durationFrames} ${soft.scenes.length}`);
      await seg(p, 'cas-spotlight-seg', 'Strong').click(); await savedState(p);
      const strong = await savedSnap(p, id, (x) => x.direction?.motion?.spotlight === 'strong', 'Strong highlight saved');
      expect(strengthOf(soft) > 0 && strengthOf(strong) > strengthOf(soft), `the highlight strength did not follow the choice: Subtle ${strengthOf(soft)} · Strong ${strengthOf(strong)}`);
      await seg(p, 'cas-camera-seg', 'Near').click(); await savedState(p);
      const near = await savedSnap(p, id, (x) => x.direction?.motion?.camera === 'close', 'Near camera saved');
      expect(shotsOf(near).length > 0 && meanFill(near) > meanFill(strong), `the camera shots did not move nearer: fill ${meanFill(strong).toFixed(3)} → ${meanFill(near).toFixed(3)}`);
      expect(near.direction.motion.spotlight === 'strong' && near.templateSlug === SLUG, `the camera choice lost the highlight choice or the template: ${JSON.stringify(near.direction.motion)}`);
      await axe(p, 'dark editor with Part highlight and Camera distance');

      // 3. 지운 Instructions Teaser의 옛 주소(?template=instructions-promo)는 Cinematic Assembly로 열린다 — 별칭이 없으면 "That template isn't available"이다
      const oldId = await makeProject(`Assembly old link ${stamp.toString(36)}`, `?template=${RETIRED}`);
      expect(await card(p, SLUG).getAttribute('aria-checked') === 'true', `the old ${RETIRED} address did not open Cinematic Assembly`);
      expect(sqlRun(`select template from media_projects where id = '${oldId}'`) === 'cinematic_assembly', `the old address saved the template ${sqlRun(`select template from media_projects where id = '${oldId}'`)}`);

      // 4. 내보내기 (패널 · 확인 목록에 오류 없음) → 프로젝트 길이 + 크레딧 카드 · 소리 트랙 없음
      await openExport(p, base, `/studio/media/projects/${id}`); await skipTour(p);
      await axe(p, 'dark export panel', '[data-testid=export-panel]');
      await panel(p).getByRole('radio', { name: '1:1' }).click(); await panel(p).getByRole('radio', { name: '720p' }).click(); await panel(p).getByRole('radio', { name: '24 fps' }).click();
      await exportSettled(p);
      const items = await checks(p);
      expect(!items.some((x) => x.state === 'error'), `the export checks have an error: ${JSON.stringify(items)}`);
      await startExport(p, null); await exportReady(p, 480000);
      await panel(p).getByRole('heading', { name: 'Your video is ready' }).waitFor();
      const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), panel(p).getByTestId('export-download').click()]);
      const file = `${artifacts}/189-cinematic-assembly.mp4`; await d.saveAs(file);
      const info = readMedia(new Uint8Array(await readFile(file)));
      expect(info?.format === 'mp4', `the export is not an MP4: ${JSON.stringify(info)}`);
      const want = s1.durationFrames / s1.fps + OUTRO_CONFIG.seconds;
      expect(Math.abs((info.durationSec ?? 0) - want) < 0.3, `the video is ${info.durationSec}s, not the project's ${(s1.durationFrames / s1.fps).toFixed(2)} s + the ${OUTRO_CONFIG.seconds} s ending card`);
      expect(!info.audio, `the export has a sound track although sound effects are off by default: ${JSON.stringify(info.audio)}`); // 효과음 기본 꺼짐 (주인 결정 2026-12-18)
      const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,duration', '-of', 'json', file], { encoding: 'utf8' });
      if (probe.status === 0) {
        const streams = JSON.parse(probe.stdout).streams;
        expect(!streams.some((s) => s.codec_type === 'audio') && streams.some((s) => s.codec_type === 'video'), `ffprobe streams: ${probe.stdout}`);
      } else console.log('ffprobe is not available — the stream check was skipped');

      // 5. 라이트 · 휴대폰 390px (카드 · 컨트롤은 44px 이상, 가로 스크롤 없음)
      const light = await open('light', { width: 1440, height: 900 });
      const l = ready(await light.newPage());
      await l.goto(`${base}/studio/media/projects/${id}/edit`); await preview(l).waitFor({ timeout: 30000 }); await skipTour(l);
      await l.getByTestId('cas-body').waitFor({ timeout: 15000 }).catch(() => undefined);
      await axe(l, 'light editor');
      await light.close();
      const phone = await open('dark', { width: 390, height: 844 }, { isMobile: true, hasTouch: true });
      const m = ready(await phone.newPage());
      await m.goto(`${base}/studio/media/projects/${id}/edit`); await preview(m).waitFor({ timeout: 30000 }); await skipTour(m); await settle(m);
      expect((await m.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1, 'the phone editor scrolls sideways');
      expect((await preview(m).getAttribute('data-template')) === SLUG, 'the phone editor did not open Cinematic Assembly');
      const tiny = (await m.evaluate(findSmallTargets)).filter((s) => !s.inline && /tpl-card|Cinematic Assembly/.test(s.sel + s.name));
      expect(!tiny.length, `phone: gallery targets under 44px: ${tiny.slice(0, 4).map((s) => `${s.sel} ${s.w}×${s.h}`).join(', ')}`);
      await axe(m, 'phone editor');
      // 폰: Motion 시트 안의 Part highlight · Camera distance (44px · 가로 넘침 없음)
      await phoneTab(m, 'Motion');
      const msheet = m.getByRole('dialog', { name: 'Motion' }); await msheet.waitFor(); await settle(m);
      const cas = msheet.getByTestId('cas-body'); await cas.waitFor({ timeout: 10000 }); await cas.scrollIntoViewIfNeeded(); await settle(m);
      const boxes = await cas.getByRole('radio').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { name: e.getAttribute('aria-label') ?? e.textContent?.trim(), w: r.width, h: r.height, right: r.right }; }));
      expect(boxes.length === 5, `phone: ${boxes.length} Part highlight · Camera distance options (want 3 + 2)`);
      const small = boxes.filter((x) => x.h < 44 || x.w < 44); expect(!small.length, `phone: options under 44px: ${small.map((x) => `${x.name} ${x.w}×${x.h}`).join(', ')}`);
      expect(boxes.every((x) => x.right <= 390), `phone: an option runs past the screen edge: ${boxes.map((x) => x.right).join(', ')}`);
      expect((await m.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1, 'the phone Motion sheet scrolls sideways');
      await axe(m, 'phone Motion sheet');
      await phone.close();

      expect(!errors.length, `page errors: ${errors.slice(0, 3).join(' | ')}`);
      expect(!a11y.length, `a11y: ${a11y.join(' ; ')}`);
    } finally {
      await dark.close().catch(() => undefined);
    }
  },
};
