// Media Lab 템플릿 개편 S9 — Cinematic (MEDIA_TEMPLATES_V3 켬, MEDIA_LAB_V2): E2E Car 9:16 프로젝트(18초는 마법사에 없어 DB의 길이로 맞춘다)에서 카드 "Cinematic"을 고르면 18초(프레임 0~539),
// 장면은 First glimpse로 시작해 Hero reveal · Signature로 끝나고 조립 장면이 없다 → 첫 프레임은 어둡고(Hero reveal보다) 장면마다 그림이 다르다 →
// Mood 셋(Midnight · Pure · Motorsport): Look의 Mood 칩이 direction.atmosphere를 쓰고 장면을 다시 짠다 — 장면 · 배경 · 후처리 · 미리보기 그림이 Mood마다 다르다 →
// 내보내기를 끝까지(mp4 18초 + 크레딧 카드 3초 · 효과음 소리 트랙) → axe(다크 · 라이트) · 휴대폰 390px(가로 넘침 없음). 끝나면 프로젝트를 지운다. (E2E_TPL_V3=0이면 건너뛴다 — 꺼진 모습은 112 · 143 · 144)
import { AxeBuilder } from '@axe-core/playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { readMedia } from '../../apps/api/src/lib/media-files.ts';
import { OUTRO_CONFIG } from '../../apps/api/src/lib/media-outro-config.ts';
import { exportReady, exportSettled, openExport, startExport } from '../export-panel.mjs';
import { sourceContinue, toSource } from '../lib.mjs';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab template overhaul S9: Cinematic — 18 s, no assembly scene, dark first frame, three Moods change the scenes and pixels, export is 18 s with sound, phone 390px',
  tags: ['media', 'studio', 'a11y', 'mobile', 'tpl-cinematic'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0' || process.env.E2E_TPL_V3 === '0') return;
    mkdirSync(artifacts, { recursive: true });
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((x) => x.effect?.getComputedTiming().iterations !== Infinity).map((x) => x.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const preview = (page) => page.getByTestId('quick-preview');
    const card = (page, slug) => page.getByTestId(`tpl-card-${slug}`);
    const panel = (page) => page.getByTestId('export-panel');
    const modelReady = (page) => page.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 90000 });
    const skipTour = async (page) => { for (let i = 0; i < 3; i++) { const t = page.getByRole('button', { name: 'Skip tour' }); if (await t.count()) { await t.first().click().catch(() => undefined); await page.waitForTimeout(400); } } };
    const pickSize = async (page) => { await panel(page).getByRole('radio', { name: '1:1' }).click(); await panel(page).getByRole('radio', { name: '720p' }).click(); await panel(page).getByRole('radio', { name: '24 fps' }).click(); };
    const seek = async (page, f) => {
      await page.locator('.lf-mq-transport__scrub').first().evaluate((el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, f);
      await page.waitForFunction((n) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === String(n), f, { timeout: 15000 });
      await page.waitForTimeout(900);
      return { scene: await preview(page).getAttribute('data-scene'), png: (await preview(page).screenshot()).toString('base64') };
    };
    /** 미리보기 그림의 평균 밝기 (0~255) — PNG를 브라우저에서 풀어서 잰다 */
    const brightness = (page, b64) => page.evaluate(async (s) => {
      const img = new Image(); img.src = `data:image/png;base64,${s}`; await img.decode();
      const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 64, 64);
      const d = g.getImageData(0, 0, 64, 64).data; let t = 0; for (let i = 0; i < d.length; i += 4) t += (d[i] + d[i + 1] + d[i + 2]) / 3; return t / (d.length / 4);
    }, b64);
    const open = async (page, project) => { await page.goto(`${project}/edit`); await h1(page).waitFor({ timeout: 15000 }); await preview(page).waitFor({ timeout: 30000 }); await modelReady(page); await skipTour(page); };
    const pick = async (page, slug) => {
      const c = card(page, slug); await c.waitFor({ timeout: 20000 });
      if ((await c.getAttribute('aria-checked')) !== 'true') { await c.click(); await page.waitForTimeout(1500); }
      await page.waitForFunction((s) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-template') === s, slug, { timeout: 30000 });
      await modelReady(page); await page.waitForTimeout(2000);
    };
    const sceneNames = (page) => page.getByTestId('strip-scene').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? e.textContent ?? ''));

    const title = `E2E Car · Cinematic ${RUN}`; let project = null;
    try {
      // 1. E2E Car · 9:16 프로젝트 → 길이를 18초로 (마법사는 10 · 20 · 30초뿐)
      await p.goto(`${base}/studio/media/new`); await toSource(h1(p)); await skipTour(p);
      await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
      await sourceContinue(p);
      await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
      await p.getByRole('radio', { name: '20 s', exact: true }).check({ force: true });
      await p.getByLabel('Project name').fill(title);
      await p.getByRole('button', { name: 'Create project' }).click();
      await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/(edit|check)/, { timeout: 30000 });
      const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1]; project = `${base}/studio/media/projects/${id}`;
      sql(`update media_projects set duration_s = 18, snapshot = null where id = '${id}'`);
      await open(p, project);

      // 2. 카드 Cinematic → 18초 · 장면 구성 · 조립 장면 없음 · 첫 프레임은 어둡다
      await pick(p, 'cinematic');
      expect((await card(p, 'cinematic').textContent()).includes('Cinematic'), `the card: ${await card(p, 'cinematic').textContent()}`);
      const slugs = await p.getByRole('radiogroup', { name: 'Templates' }).locator('[data-slug]').evaluateAll((els) => els.map((e) => e.getAttribute('data-slug')));
      expect(slugs.includes('cinematic') && slugs[slugs.length - 1] === 'blank', `the template list: ${slugs.join(', ')}`);
      const max = Number(await p.locator('.lf-mq-transport__scrub').first().getAttribute('max'));
      expect(max === 539, `the video is ${max + 1} frames, not 540 (18 s)`);
      const names = await sceneNames(p);
      expect(names.length >= 6 && /First glimpse/.test(names[0]) && /Macro/.test(names[1]) && /Silhouette/.test(names[2]) && /Tracking/.test(names[3]) && /Hero reveal/.test(names[names.length - 2]) && /Signature/.test(names[names.length - 1]), `scenes: ${names.join(' | ')}`);
      const tracks = sql(`select count(*) from media_projects, jsonb_array_elements(snapshot->'scenes') s, jsonb_array_elements(s->'animationTracks') a where id = '${id}' and a->>'kind' = 'assemble'`);
      expect(tracks === '0', `the scenes have ${tracks} assemble tracks`);
      const f0 = await seek(p, 0); const fHero = await seek(p, max - 60); const fEnd = await seek(p, max);
      expect(f0.scene === 'First glimpse' && fEnd.scene === 'Signature', `scene names: ${f0.scene} · ${fEnd.scene}`);
      const [b0, bHero] = [await brightness(p, f0.png), await brightness(p, fHero.png)];
      expect(b0 < bHero, `the first frame (${b0.toFixed(1)}) is not darker than the hero (${bHero.toFixed(1)})`);
      const seen = new Set(); for (const f of [0, 60, 150, 220, 300, 420, 470, max]) { const r = await seek(p, f); seen.add(r.png); }
      expect(seen.size === 8, `only ${seen.size} different pictures among 8 frames — the cuts look alike`);
      await axe(p, 'dark editor');

      // 3. Mood 셋: Make it yours › Look의 Mood 칩이 direction.atmosphere를 쓰고 장면을 다시 짠다 (길이 18초는 그대로) — 배경 · 후처리 · 미리보기 그림이 Mood마다 다르다
      const looks = {};
      const saved = (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
      for (const [mood, label] of [['midnight', /Midnight/], ['pure', /Pure/], ['motorsport', /Motorsport/]]) {
        if (!(await p.getByTestId('mood-chips').isVisible())) await p.getByTestId('mi-look-toggle').click();
        await p.getByTestId('mood-chips').getByRole('button', { name: label }).click(); await saved(p); await p.waitForTimeout(2500);
        const atm = sql(`select coalesce(snapshot->'direction'->>'atmosphere', '-') from media_projects where id = '${id}'`);
        expect(atm === mood, `${mood}: the chip saved ${atm}`);
        const hero = await seek(p, max - 60); const mid = await seek(p, 210);
        const db = sql(`select (snapshot->'scenes'->0->'environment'->>'background') || '|' || coalesce(snapshot->'post'->>'vignette', '-') || '|' || coalesce(snapshot->'post'->>'grain', '-') || '|' || jsonb_array_length(snapshot->'scenes') from media_projects where id = '${id}'`);
        looks[mood] = { hero: hero.png, mid: mid.png, db, names: (await sceneNames(p)).join(',') };
        expect(db.split('|')[3] === String(looks[mood].names.split(',').length), `${mood}: DB scenes ${db} vs strip ${looks[mood].names}`);
        expect(Number(await p.locator('.lf-mq-transport__scrub').first().getAttribute('max')) === 539, `${mood}: not 18 s`);
      }
      const dbs = Object.values(looks).map((x) => x.db.split('|').slice(0, 3).join('|'));
      expect(new Set(dbs).size === 3, `the Moods write the same background and post: ${dbs.join(' / ')}`);
      expect(looks.midnight.db.startsWith('studio_dark|') && looks.pure.db.startsWith('studio_light|') && looks.motorsport.db.startsWith('brick_red|'), `backgrounds: ${dbs.join(' / ')}`);
      expect(new Set(Object.values(looks).map((x) => x.hero)).size === 3 && new Set(Object.values(looks).map((x) => x.mid)).size === 3, 'two Moods show the same preview picture');
      expect((await brightness(p, looks.pure.hero)) > (await brightness(p, looks.midnight.hero)), 'Pure is not brighter than Midnight');
      if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/181-motorsport.png` });
      // 템플릿을 떠나면 Mood의 후처리는 따라가지 않는다
      await pick(p, 'hero-reveal'); await p.waitForTimeout(2500);
      const left = sql(`select coalesce((snapshot->'post')::text, 'none') from media_projects where id = '${id}'`);
      expect(left === 'none' || left === 'null', `leaving Cinematic kept its post: ${left}`);
      await open(p, project); await pick(p, 'cinematic');

      // 4. 내보내기: 끝까지 → mp4 18초 · 효과음(템플릿 기본 켬)이라 소리 트랙이 있다
      await openExport(p, base, project); await skipTour(p); await pickSize(p); await exportSettled(p);
      await startExport(p, null); await exportReady(p, 480000);
      await panel(p).getByRole('heading', { name: 'Your video is ready' }).waitFor();
      const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), panel(p).getByTestId('export-download').click()]);
      const file = `${artifacts}/181-cinematic.mp4`; await d.saveAs(file);
      const info = readMedia(new Uint8Array(await readFile(file)));
      // 영상 18초 + 내보내기가 덧붙이는 브랜드 크레딧 카드 3초 (S173 — 엔딩 기본 켬)
      expect(info?.format === 'mp4' && Math.abs((info.durationSec ?? 0) - (18 + OUTRO_CONFIG.seconds)) < 0.3, `the export is ${JSON.stringify(info)}`);
      expect(!!info.audio && info.audio.channels === 2, `the export has no sound-effect track: ${JSON.stringify(info?.audio)}`);

      // 5. 라이트 · 휴대폰 390px
      const storageState = await p.context().storageState();
      const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
      await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
      const l = ready(await light.newPage());
      await open(l, project); await axe(l, 'light editor');
      await light.close();
      const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const m = ready(await phone.newPage());
      await m.goto(`${project}/edit`); await h1(m).waitFor({ timeout: 15000 }); await preview(m).waitFor(); await skipTour(m); await settle(m);
      expect((await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 1, 'the phone editor scrolls sideways');
      expect((await preview(m).getAttribute('data-template')) === 'cinematic', 'the phone editor did not open Cinematic');
      await axe(m, 'phone editor');
      await phone.close();
    } finally {
      // 6. 정리
      if (project) {
        await p.goto(project); await h1(p).filter({ hasText: title }).waitFor().catch(() => undefined);
        const del = p.getByRole('button', { name: 'Delete' });
        if (await del.count()) { await del.click(); await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click(); await p.waitForURL(/\/studio\/media$/).catch(() => undefined); }
      }
    }
    expect(a11y.length === 0, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
