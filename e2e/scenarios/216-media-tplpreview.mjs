// Media Lab 템플릿 반복 미리보기 (고르기 전에 보는 짧은 반복 재생) — 로그아웃 공개 화면에서, 공식 샘플 모델로 실제 엔진이 그린 프레임이 움직인다:
// (1) 목록: 보이는 카드만 · 동시에 둘까지 · 차례로 돌아간다 · 프레임이 실제로 바뀐다(두 시점 캔버스 화소) · WebGL 컨텍스트 상한 · 호버한 카드가 먼저
// (2) 멈춤 · 재생 단추(44px) · 탭이 숨겨지면 멈춤 → 돌아오면 다시 · 상세(9:16)도 움직인다
// (3) 움직임 줄이기: 저절로 안 움직이고 재생을 누르면 한 바퀴 · 모델을 못 불러오면 정지 그림 그대로(페이지가 깨지지 않는다)
// (4) 휴대폰 390px: 가로 스크롤 없음 · 한 장만 · 단추 44px · axe(라이트 · 다크, 심각 · 치명 0)
// (5) 편집기 갤러리(자기 계정 · 샘플 모델): 고른 카드 한 장이 움직이고 · 호버한 카드로 옮겨 가고 · 카드 자세히에서도 움직이며 · 고른 뒤에도 모든 설정(Make it yours)을 바꿀 수 있다
// 프레임은 E2E_FRAMES=<폴더>면 그 폴더에 PNG로 남긴다 (사람이 눈으로 본다). 샘플 모델이 필요하다 (시드 · LITOR_PACK_BIN)
import { AxeBuilder } from '@axe-core/playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { toSource, sourceContinue } from '../lib.mjs';

export default {
  name: 'Media Lab template loop previews: real frames move on the public list and detail with the sample model, visible cards only, at most two at once, one WebGL viewer, pause/play, hidden tab, reduced motion, failed model keeps the still, 390px, axe',
  tags: ['media', 'a11y', 'mobile', 'tplpreview'],
  async run({ b, base, expect, ready }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const framesDir = process.env.E2E_FRAMES; if (framesDir) mkdirSync(framesDir, { recursive: true });
    const a11y = []; const errors = [];
    const MAX = 2; // media-tplpreview-config maxConcurrent.public.desktop
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const keep = async (page, name) => { if (framesDir) await page.screenshot({ path: join(framesDir, `${name}.png`) }); };
    const keepCanvas = async (page, slug, name) => {
      if (!framesDir) return;
      const url = await page.evaluate((s) => { const c = document.querySelector(`canvas[data-tpl-loop="${s}"]`); const t = document.createElement('canvas'); t.width = c.width; t.height = c.height; t.getContext('2d').drawImage(c, 0, 0); return t.toDataURL('image/png'); }, slug);
      (await import('node:fs')).writeFileSync(join(framesDir, `${name}.png`), Buffer.from(url.split(',')[1], 'base64'));
    };
    /** 캔버스마다 { slug, state, 화면 안인지 } */
    const canvases = (page) => page.evaluate(() => [...document.querySelectorAll('canvas[data-tpl-loop]')].map((c) => { const r = c.getBoundingClientRect(); return { slug: c.dataset.tplLoop, state: c.dataset.state, inView: r.bottom > 0 && r.top < innerHeight, w: c.width, h: c.height }; }));
    const playing = async (page) => (await canvases(page)).filter((c) => c.state === 'playing');
    /** 캔버스 화소를 듬성듬성 떠서 (알파 포함) 돌려준다 */
    const grab = (page, slug) => page.evaluate((s) => { const c = document.querySelector(`canvas[data-tpl-loop="${s}"]`); const t = document.createElement('canvas'); t.width = c.width; t.height = c.height; const g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0); const d = g.getImageData(0, 0, t.width, t.height).data; const out = []; for (let i = 0; i < d.length; i += 4 * 11) out.push(d[i], d[i + 1], d[i + 2], d[i + 3]); return out; }, slug);
    const diff = (x, y) => { let n = 0; for (let i = 0; i < Math.min(x.length, y.length); i++) if (Math.abs(x[i] - y[i]) > 12) n++; return n; };
    /** 움직이는 캔버스의 프레임이 실제로 바뀐다: 0.4초 간격으로 여러 번 떠서 서로 다른 모습이 셋 이상 */
    const moves = async (page, slug, tries = 14) => {
      const shots = []; let best = 0;
      for (let i = 0; i < tries; i++) { shots.push(await grab(page, slug)); await page.waitForTimeout(400); }
      for (let i = 1; i < shots.length; i++) best = Math.max(best, diff(shots[0], shots[i]));
      let distinct = 1; for (let i = 1; i < shots.length; i++) if (shots.slice(0, i).every((s) => diff(s, shots[i]) > 30)) distinct++;
      return { best, distinct };
    };
    const waitPlaying = (page, n = 1, timeout = 120000) => page.waitForFunction((k) => document.querySelectorAll('canvas[data-tpl-loop][data-state="playing"]').length >= k, n, { timeout });
    const noScrollX = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    const newCtx = async (opts = {}, theme = 'dark') => {
      const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
      await ctx.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
      await ctx.addInitScript(() => {
        // 비용 재기: 카드 캔버스에 그린 횟수 · 긴 작업(longtask) 합 · 프레임 간격
        const P = (window.__perf = { draws: {}, long: 0, raf: [] }); const dI = CanvasRenderingContext2D.prototype.drawImage;
        CanvasRenderingContext2D.prototype.drawImage = function (...a) { const s = this.canvas?.dataset?.tplLoop; if (s) P.draws[s] = (P.draws[s] ?? 0) + 1; return dI.apply(this, a); };
        try { new PerformanceObserver((l) => { for (const e of l.getEntries()) P.long += e.duration; }).observe({ entryTypes: ['longtask'] }); } catch { /* 지원하지 않는 브라우저 */ }
        let last = 0; const tickRaf = (t) => { if (last) P.raf.push(t - last); last = t; requestAnimationFrame(tickRaf); }; requestAnimationFrame(tickRaf);
        const W = (window.__gl = { created: 0, lost: 0 }); const seen = new WeakSet(); const get = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...rest) { const c = get.call(this, type, ...rest); if (c && /webgl/.test(String(type)) && !seen.has(c)) { seen.add(c); W.created++; this.addEventListener('webglcontextlost', () => { W.lost++; }); } return c; };
      });
      const page = ready(await ctx.newPage()); page.on('pageerror', (e) => errors.push(e.message));
      return { ctx, page };
    };
    const list = `${base}/tools/media/templates`;

    // ── 1. 데스크톱 · 로그아웃 · 다크: 목록
    {
      const { ctx, page: p } = await newCtx();
      try {
        await p.goto(list);
        await p.getByTestId('media-templates').waitFor();
        const n = await p.locator('canvas[data-tpl-loop]').count();
        expect(n >= 2, `only ${n} preview canvases on the list`);
        expect(await p.getByTestId('preview-credit').innerText().then((x) => /Preview model|Voltron/.test(x)), 'the preview credit line is missing');
        await waitPlaying(p, 1);
        await p.waitForTimeout(1500);
        await keep(p, '01-list-desktop-dark');
        const first = (await playing(p))[0];
        const m = await moves(p, first.slug);
        expect(m.best > 60 && m.distinct >= 3, `the preview frames do not change (max diff ${m.best}, ${m.distinct} different frames)`);
        await keepCanvas(p, first.slug, `02-canvas-${first.slug}`);
        // 프레임당 비용: 6초 동안 (동시에 움직이는 카드가 다 찰 때까지 기다린 뒤) 카드마다 그린 횟수 · 긴 작업 · 프레임 간격
        await waitPlaying(p, 2, 60000).catch(() => undefined);
        await p.evaluate(() => { const P = window.__perf; P.draws = {}; P.long = 0; P.raf = []; });
        await p.waitForTimeout(6000);
        const perf = await p.evaluate(() => { const P = window.__perf; const r = [...P.raf].sort((a, b) => a - b); return { draws: P.draws, long: Math.round(P.long), n: r.length, mean: r.reduce((a, c) => a + c, 0) / Math.max(1, r.length), p95: r[Math.floor(r.length * 0.95)] ?? 0, max: r[r.length - 1] ?? 0, ms: [...document.querySelectorAll('canvas[data-tpl-loop][data-state="playing"]')].map((c) => `${c.dataset.tplLoop}:${c.dataset.paintMs}ms ${c.width}x${c.height}`) }; });
        console.log(`[216 perf] 6 s with ${(await playing(p)).length} cards moving — draws ${JSON.stringify(perf.draws)} (per s: ${Object.values(perf.draws).map((n) => (n / 6).toFixed(1)).join(', ')}) · long tasks ${perf.long} ms (${(perf.long / 60).toFixed(1)} %) · frame gap mean ${perf.mean.toFixed(1)} ms p95 ${perf.p95.toFixed(1)} ms max ${perf.max.toFixed(1)} ms · paint ${perf.ms.join(' · ')}`);
        for (const [slug, n] of Object.entries(perf.draws)) expect(n / 6 <= 17, `${slug} drew ${(n / 6).toFixed(1)} times a second (cap 15)`);
        // 보이는 카드만 · 동시에 둘까지: 몇 번 떠서 센다
        let maxAt = 0; const everPlayed = new Set();
        for (let i = 0; i < 24; i++) {
          const cs = await canvases(p); const pl = cs.filter((c) => c.state === 'playing');
          maxAt = Math.max(maxAt, pl.length); pl.forEach((c) => everPlayed.add(c.slug));
          expect(pl.every((c) => c.inView), `a card out of view is playing: ${pl.filter((c) => !c.inView).map((c) => c.slug)}`);
          await p.waitForTimeout(1000);
        }
        expect(maxAt >= 1 && maxAt <= MAX, `${maxAt} previews moved at once (limit ${MAX})`);
        // 화면 밖 카드는 그린 적이 없다
        const below = (await canvases(p)).filter((c) => !c.inView);
        expect(below.length === 0 || below.every((c) => c.state !== 'playing'), 'a card below the fold plays');
        // WebGL: 뷰어는 모델마다 하나 — 카드마다 컨텍스트를 만들지 않는다
        const gl = await p.evaluate(() => window.__gl.created);
        expect(gl >= 1 && gl <= MAX, `${gl} WebGL contexts were created (limit ${MAX})`);
        // 차례 돌리기: 20초 안에 처음 움직이던 카드 말고 다른 카드도 움직였다 (보이는 카드가 셋 이상일 때)
        const inViewN = (await canvases(p)).filter((c) => c.inView).length;
        if (inViewN > MAX) { for (let i = 0; i < 30 && everPlayed.size < MAX + 1; i++) { (await playing(p)).forEach((c) => everPlayed.add(c.slug)); await p.waitForTimeout(1000); } expect(everPlayed.size > MAX, `the slots never moved on to another card (${[...everPlayed]})`); }
        // 멈춤 · 재생 단추
        const cur = (await playing(p))[0].slug;
        const btn = p.getByTestId(`tpl-loop-btn-${cur}`);
        expect(/^Pause the preview of /.test(await btn.getAttribute('aria-label')), `the pause button is named ${await btn.getAttribute('aria-label')}`);
        const box = await btn.boundingBox(); expect(box.width >= 44 && box.height >= 44, `the button is ${box.width}x${box.height}`);
        await btn.click();
        await p.waitForFunction((s) => document.querySelector(`canvas[data-tpl-loop="${s}"]`).dataset.state !== 'playing', cur, { timeout: 5000 });
        expect(/^Play the preview of /.test(await btn.getAttribute('aria-label')), 'the button did not turn into Play');
        await p.waitForTimeout(2500);
        expect(await p.locator(`canvas[data-tpl-loop="${cur}"]`).getAttribute('data-state') !== 'playing', 'a paused preview restarted by itself');
        await btn.click();
        await p.waitForFunction((s) => document.querySelector(`canvas[data-tpl-loop="${s}"]`).dataset.state === 'playing', cur, { timeout: 60000 });
        // 호버한 카드가 먼저 움직인다 (보이는 카드 중 안 움직이는 것)
        const idle = (await canvases(p)).find((c) => c.inView && c.state !== 'playing');
        if (idle) {
          await p.locator('.lf-mlp__card', { has: p.locator(`canvas[data-tpl-loop="${idle.slug}"]`) }).hover();
          await p.waitForFunction((s) => document.querySelector(`canvas[data-tpl-loop="${s}"]`).dataset.state === 'playing', idle.slug, { timeout: 60000 });
          expect((await playing(p)).length <= MAX, 'hover made a third card move');
        }
        // 탭이 숨겨지면 멈추고 돌아오면 다시
        await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
        await p.waitForFunction(() => document.querySelectorAll('canvas[data-tpl-loop][data-state="playing"]').length === 0, null, { timeout: 5000 });
        await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
        await waitPlaying(p, 1, 60000);
        await axe(p, 'list dark');
        expect(await noScrollX(p), 'the list scrolls sideways at 1440');
      } finally { await ctx.close().catch(() => undefined); }
    }

    // ── 2. 라이트 + 상세 (9:16)
    {
      const { ctx, page: p } = await newCtx({}, 'light');
      try {
        await p.goto(list); await p.getByTestId('media-templates').waitFor(); await waitPlaying(p, 1); await p.waitForTimeout(1200);
        await keep(p, '03-list-desktop-light'); await axe(p, 'list light');
        await p.goto(`${base}/tools/media/templates/cinematic-assembly`);
        await p.getByRole('heading', { level: 1, name: 'Cinematic Assembly' }).waitFor();
        await waitPlaying(p, 1);
        const m = await moves(p, 'cinematic-assembly', 12);
        expect(m.best > 60 && m.distinct >= 3, `the detail preview does not move (max diff ${m.best}, ${m.distinct})`);
        const sz = await p.evaluate(() => { const c = document.querySelector('canvas[data-tpl-loop]'); return { w: c.width, h: c.height }; });
        expect(Math.abs(sz.w / sz.h - 9 / 16) < 0.02, `the detail canvas is ${sz.w}x${sz.h}, not 9:16`);
        await keep(p, '04-detail-desktop-light'); await keepCanvas(p, 'cinematic-assembly', '05-detail-canvas');
        await axe(p, 'detail light');
        const gl = await p.evaluate(() => window.__gl.created); expect(gl <= MAX, `${gl} contexts on the detail page`);
        // 화면을 떠나면(앱 안 이동) 잠시 뒤 모델 뷰어(WebGL)를 닫는다
        await p.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Tools' }).click();
        await p.waitForURL(/\/tools$/);
        await p.waitForFunction(() => window.__gl.lost >= 1, null, { timeout: 15000 }).catch(() => undefined);
        expect(await p.evaluate(() => window.__gl.lost) >= 1, 'the preview model viewer stayed open after leaving the templates');
      } finally { await ctx.close().catch(() => undefined); }
    }

    // ── 3. 움직임 줄이기: 저절로 안 움직이고, 재생을 누르면 한 바퀴
    {
      const { ctx, page: p } = await newCtx({ reducedMotion: 'reduce' });
      try {
        await p.goto(list); await p.getByTestId('media-templates').waitFor();
        await p.waitForTimeout(8000);
        expect((await playing(p)).length === 0, 'a preview moved by itself with reduced motion on');
        const slug = (await canvases(p)).find((c) => c.inView).slug;
        const btn = p.getByTestId(`tpl-loop-btn-${slug}`);
        expect(/^Play the preview of /.test(await btn.getAttribute('aria-label')), 'no Play button with reduced motion');
        await btn.click();
        await p.waitForFunction((s) => document.querySelector(`canvas[data-tpl-loop="${s}"]`).dataset.state === 'playing', slug, { timeout: 90000 });
        expect(await btn.getAttribute('aria-disabled') === 'true' && await btn.getAttribute('disabled') === null, 'the play button is not aria-disabled (it must keep keyboard focus) while its loop plays');
        await p.waitForFunction((s) => document.querySelector(`canvas[data-tpl-loop="${s}"]`).dataset.state !== 'playing', slug, { timeout: 30000 }); // 한 바퀴 뒤 멈춘다
        await keep(p, '06-list-reduced-motion');
      } finally { await ctx.close().catch(() => undefined); }
    }

    // ── 4. 모델을 못 불러오면 정지 그림 그대로 (페이지는 멀쩡하다)
    {
      const { ctx, page: p } = await newCtx();
      try {
        await p.route(/\/api\/revisions\//, (r) => r.fulfill({ status: 500, body: 'no' }));
        const before = errors.length;
        await p.goto(list); await p.getByTestId('media-templates').waitFor();
        await p.waitForFunction(() => document.querySelectorAll('canvas[data-tpl-loop][data-state="failed"]').length >= 1, null, { timeout: 60000 });
        expect((await playing(p)).length === 0, 'a preview plays although the model failed to load');
        expect(await p.locator('.lf-mlp__shot img').first().isVisible(), 'the still picture is gone after the failure');
        expect(await p.getByRole('heading', { level: 1 }).isVisible(), 'the page broke');
        expect(errors.length === before, `page errors after the model failure: ${errors.slice(before).join(' | ')}`);
        await keep(p, '07-list-model-failed');
      } finally { await ctx.close().catch(() => undefined); }
    }

    // ── 5. 휴대폰 390px: 한 장만 · 가로 스크롤 없음 · 단추 44px · axe
    {
      const { ctx, page: p } = await newCtx({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      try {
        await p.goto(list); await p.getByTestId('media-templates').waitFor(); await waitPlaying(p, 1);
        for (let i = 0; i < 8; i++) { expect((await playing(p)).length <= 1, 'more than one preview moves on the phone'); await p.waitForTimeout(600); }
        expect(await noScrollX(p), 'the list scrolls sideways at 390px');
        const small = await p.evaluate(() => [...document.querySelectorAll('.lf-tpl-loop__btn')].filter((b) => { const r = b.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && (r.width < 44 || r.height < 44); }).length);
        expect(small === 0, `${small} preview buttons are smaller than 44px`);
        const cv = (await playing(p))[0]; expect(Math.min(cv.w, cv.h) <= 168, `the phone canvas is ${cv.w}x${cv.h} (short side limit 168)`);
        await keep(p, '08-list-phone');
        await axe(p, 'list phone');
        await p.goto(`${base}/tools/media/templates/cinematic-reveal`); await p.getByRole('heading', { level: 1, name: 'Cinematic Showcase' }).waitFor(); await waitPlaying(p, 1);
        expect(await noScrollX(p), 'the detail scrolls sideways at 390px');
        await keep(p, '09-detail-phone');
      } finally { await ctx.close().catch(() => undefined); }
    }

    // ── 6. 편집기 갤러리 (자기 계정 · 샘플 모델): 한 자리, 호버 · 고른 카드, 카드 자세히, 고른 뒤에도 연출을 바꿀 수 있다
    {
      const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
      const stamp = Date.now(); const handle = `e2e_tpl_${stamp.toString(36)}`; const cookie = randomBytes(24).toString('base64url');
      sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-tplprev-${stamp}@lefa.local', 'x', now()) returning id),
        pr as (insert into profiles (user_id, display_name, handle) select id, 'Preview Maker', '${handle}' from u returning user_id),
        s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '2 hours' from pr returning user_id)
        select user_id from s`);
      const { ctx, page: p } = await newCtx();
      await ctx.addCookies([{ name: 'lefa_session', value: cookie, url: base }]);
      const skipTour = async (page) => { for (let i = 0; i < 3; i++) { const t = page.getByRole('button', { name: 'Skip tour' }); if (await t.count()) { await t.first().click().catch(() => undefined); await page.waitForTimeout(400); } } };
      let pid = null;
      try {
        await p.goto(`${base}/studio/media/new`);
        await toSource(p.getByRole('heading', { level: 1 })); await p.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 30000 }); await skipTour(p);
        const sampleCard = p.locator('label.lf-mwiz__card', { hasText: 'Try a sample' });
        if (!await sampleCard.count()) throw new Error('216: this database has no sample model — seed it with LITOR_PACK_BIN');
        await sampleCard.click(); await p.locator('.lf-mwiz__row').first().click(); await sourceContinue(p);
        await p.getByRole('heading', { level: 1 }).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
        await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
        await p.getByLabel('Project name').fill(`TplPreview ${stamp.toString(36)}`);
        await p.getByRole('button', { name: 'Create project' }).click();
        await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 60000 }); await skipTour(p);
        pid = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
        const card = (slug) => p.getByTestId(`tpl-card-${slug}`);
        const bar = (slug) => p.getByTestId(`tpl-card-bar-${slug}`);
        await p.getByTestId('tpl-gallery-v3').waitFor({ timeout: 60000 });
        await bar('cinematic-assembly').waitFor({ timeout: 90000 }); // 고른 카드(기본 Cinematic Assembly)가 먼저 움직인다
        expect(await p.locator('canvas[data-tpl-loop][data-state="playing"]').count() === 1, 'the editor gallery moves more than one card');
        const grabIn = (slug) => card(slug).locator('canvas[data-tpl-loop]').evaluate((c) => { const t = document.createElement('canvas'); t.width = c.width; t.height = c.height; const g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0); const d = g.getImageData(0, 0, t.width, t.height).data; const o = []; for (let k = 0; k < d.length; k += 44) o.push(d[k], d[k + 1], d[k + 2], d[k + 3]); return o; });
        const looks = async (slug) => { const shots = []; for (let i = 0; i < 20 && shots.length < 3; i++) { const px = await grabIn(slug); if (shots.every((x) => diff(x, px) > 20)) shots.push(px); await p.waitForTimeout(400); } return shots.length; };
        expect(await looks('cinematic-assembly') >= 3, 'the selected editor card does not move');
        await keep(p, '10-editor-gallery-desktop');
        await card('cinematic-reveal').hover();
        await bar('cinematic-reveal').waitFor({ timeout: 60000 });
        expect(await p.locator('canvas[data-tpl-loop][data-state="playing"]').count() === 1 && await bar('cinematic-assembly').count() === 0, 'two editor cards move at once');
        expect(await looks('cinematic-reveal') >= 3, 'the hovered editor card does not move');
        await p.mouse.move(900, 600);
        await bar('cinematic-assembly').waitFor({ timeout: 20000 });
        // 카드 자세히 (정보 단추): 큰 미리보기가 움직이고 멈춤 단추가 있다. 열려 있는 동안 카드는 멈춘다
        await p.getByTestId('tpl-info-cinematic-reveal').click();
        const det = p.getByTestId('tpl-details'); await det.waitFor();
        await p.waitForFunction(() => document.querySelector('canvas[data-tpl-loop="details-cinematic-reveal"]')?.dataset.state === 'playing', null, { timeout: 90000 });
        expect(await p.locator('canvas[data-tpl-loop][data-state="playing"]').count() === 1, 'a card kept moving behind the open details');
        const dbtn = p.getByTestId('tpl-details-play'); expect(/^Pause the preview of /.test(await dbtn.getAttribute('aria-label')), 'the details have no pause button');
        await keep(p, '11-editor-details-desktop');
        await dbtn.click(); await p.waitForFunction(() => document.querySelector('canvas[data-tpl-loop="details-cinematic-reveal"]').dataset.state !== 'playing', null, { timeout: 5000 });
        await p.keyboard.press('Escape'); await det.waitFor({ state: 'detached' });
        // 고른 뒤에도 연출은 모두 바꿀 수 있다: 템플릿을 고르면 Make it yours의 묶음이 그대로 열린다
        await card('cinematic-reveal').click();
        await p.locator('[data-testid=quick-preview][data-template="cinematic-reveal"]').waitFor({ timeout: 60000 });
        for (const g of ['look', 'motion', 'highlights', 'sound', 'branding']) expect(await p.getByTestId(`mi-${g}-toggle`).isVisible(), `after picking a template the ${g} group is not there to change`);
        await axe(p, 'editor gallery dark');
        await p.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 20000 });
        // 폰 390px: Template 시트에서 한 장만
        const ph = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        await ph.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: 'dark', url: base }]);
        const m = ready(await ph.newPage()); m.on('pageerror', (e) => errors.push(e.message));
        try {
          await m.goto(`${base}/studio/media/projects/${pid}/edit`); await skipTour(m);
          await m.getByRole('navigation', { name: 'Editor sections' }).getByRole('button', { name: 'Template' }).click();
          await m.getByTestId('tpl-gallery-v3').waitFor({ timeout: 60000 });
          await m.mouse.move(2, 2); // 카드가 늘어 (150, 120)도 카드 위일 수 있다 — 탭을 누른 자리의 마우스가 카드 위에 남아 호버로 읽히지 않게 (진짜 터치에는 호버가 없다)
          await m.locator('.lf-c6-item [role="radio"][aria-checked="true"]').first().scrollIntoViewIfNeeded(); // 앞에 카드가 늘어(Exploded · Dynamic Assembly) 고른 카드가 시트 아래로 밀려도 화면에 들어오게
          await m.locator('.lf-c6-item[data-moving] [role="radio"][aria-checked="true"]').waitFor({ timeout: 90000 }); // 고른 카드(Showcase)가 움직인다
          expect(await m.locator('.lf-c6-item[data-moving] [role="radio"]').getAttribute('aria-checked') === 'true', 'the card that moves on the phone is not the selected one');
          for (let i = 0; i < 6; i++) { expect(await m.locator('canvas[data-tpl-loop][data-state="playing"]').count() <= 1, 'more than one editor card moves on the phone'); await m.waitForTimeout(500); }
          // 터치에는 호버가 없다: 고르지 않은 카드의 재생을 누르면 그 카드가 움직이고 고른 카드는 멈춘다 (자리는 하나)
          const other = 'dynamic-assembly'; const sel = await m.locator('.lf-c6-item[data-moving] [role="radio"]').getAttribute('data-slug');
          expect(sel !== other, 'the selected card is the one the test wants to tap');
          await m.getByTestId(`tpl-play-${other}`).tap();
          await m.waitForFunction((s) => document.querySelector(`canvas[data-tpl-loop="${s}"]`)?.dataset.state === 'playing', other, { timeout: 90000 });
          expect(await m.locator(`canvas[data-tpl-loop="${sel}"]`).getAttribute('data-state') !== 'playing' && await m.locator('canvas[data-tpl-loop][data-state="playing"]').count() === 1, 'the tapped card did not take the only slot from the selected card');
          expect(/^Pause the preview of /.test(await m.getByTestId(`tpl-play-${other}`).getAttribute('aria-label')), 'the tapped card has no Pause button');
          await m.getByTestId(`tpl-play-${other}`).tap(); // 멈추면 자리가 고른 카드로 돌아온다
          await m.waitForFunction((s) => document.querySelector(`canvas[data-tpl-loop="${s}"]`)?.dataset.state === 'playing', sel, { timeout: 90000 });
          expect(await noScrollX(m), 'the phone Template sheet scrolls sideways');
          await keep(m, '12-editor-gallery-phone');
        } finally { await ph.close().catch(() => undefined); }
      } finally {
        if (pid) sqlRun(`delete from media_projects where id = '${pid}'`);
        await ctx.close().catch(() => undefined);
      }
    }

    expect(!a11y.length, `a11y: ${a11y.join(' || ')}`);
    expect(!errors.length, `page errors: ${errors.slice(0, 3).join(' | ')}`);
  },
};
