// Media Lab 시네마틱 쇼케이스(cinematic-reveal)의 조립(Build) 장면 카메라가 지금 조립되는 부품을 따라가는지 실제 화면으로 확인 (미리보기 = 내보내기와 같은 뷰어):
// (1) Build 장면 안에서 카메라가 튀지 않는다 (6프레임마다 방위 30° · 고도 8° 이내 — 미리보기가 그리는 data-camera 값), (2) 조립 끝에서 Reveal로 같은 방향으로 이어진다 (방위 2° · 고도 1° 이내),
// (3) 구역마다 하이라이트가 켜지고 마지막 프레임엔 꺼진다 (구역 프레임을 PNG로), (4) Build 장면에서 서로 다른 시점 열 장을 PNG로 남긴다 (조립되는 부품이 보이는지는 사람이 눈으로 본다)
// 프레임은 E2E_FRAMES=<폴더>면 그 폴더에 PNG로 남긴다 (사람이 눈으로 본다). 자기 계정을 만든다 (e2e-*@lefa.local — 끝나면 e2e:cleanup이 지운다). 3D 샘플 모델이 필요하다
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { toSource, sourceContinue } from '../lib.mjs';

export default {
  name: 'Media Lab Cinematic Showcase follow: the Build camera follows the parts being placed without jumping, hands over to the Reveal in the same direction, the stills are kept for a human eye',
  tags: ['media', 'studio', 'tplv3'],
  async run({ b, base, expect, ready }) {
    if (process.env.E2E_MEDIA_V2 === '0' || process.env.E2E_TPL_V3 === '0') return;
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now(); const handle = `e2e_shwf_${stamp.toString(36)}`;
    const cookie = randomBytes(24).toString('base64url');
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-shwf-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Showcase Frames', '${handle}' from u returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '2 hours' from pr returning user_id)
      select user_id from s`);
    const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
    await ctx.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: 'dark', url: base }]);
    const p = ready(await ctx.newPage());
    const errors = []; p.on('pageerror', (e) => errors.push(e.message));
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const skipTour = async (page) => { for (let i = 0; i < 3; i++) { const t = page.getByRole('button', { name: 'Skip tour' }); if (await t.count()) { await t.first().click().catch(() => undefined); await page.waitForTimeout(400); } } };
    const preview = p.getByTestId('quick-preview'); const canvas = p.locator('.lf-mq-preview__canvas');
    const framesDir = process.env.E2E_FRAMES; if (framesDir) mkdirSync(framesDir, { recursive: true });
    const snapshotOf = (id) => JSON.parse(sqlRun(`select coalesce(snapshot::text, 'null') from media_projects where id = '${id}'`));
    const scrubTo = (f) => p.locator('.lf-mq-transport__scrub').first().evaluate((el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, f);
    const at = async (f) => { await scrubTo(f); await p.waitForFunction((n) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === String(n), f, { timeout: 15000 }); await p.waitForTimeout(700); };
    const keep = async (name) => { if (!framesDir) return; const url = await canvas.evaluate((el) => { const c = document.createElement('canvas'); c.width = el.width; c.height = el.height; c.getContext('2d').drawImage(el, 0, 0); return c.toDataURL('image/png'); }); writeFileSync(join(framesDir, `${name}.png`), Buffer.from(url.split(',')[1], 'base64')); };

    try {
      await p.goto(`${base}/studio/media/new`);
      await toSource(h1(p)); await p.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 30000 }); await skipTour(p);
      const sampleCard = p.locator('label.lf-mwiz__card', { hasText: 'Try a sample' });
      if (!await sampleCard.count()) throw new Error('218: this database has no sample model — seed it with LITOR_PACK_BIN');
      await sampleCard.click();
      // 큐브(Rubik's Cube)가 있으면 그것으로, 없으면 첫 샘플로
      const cube = p.locator('.lf-mwiz__row', { hasText: /Rubik|Cube/i }); await (await cube.count() ? cube.first() : p.locator('.lf-mwiz__row').first()).click();
      await sourceContinue(p);
      await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
      await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
      await p.getByLabel('Project name').fill(`Follow ${stamp.toString(36)}`);
      await p.getByRole('button', { name: 'Create project' }).click();
      await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 60000 });
      const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1]; await skipTour(p);
      await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 }).catch(() => undefined);
      // 쇼케이스를 카드로 고른다 (저장된 모습이 있어야 프레임 수를 안다 — 189와 같은 길)
      await preview.waitFor({ timeout: 60000 }); await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 }).catch(() => undefined);
      // 새 프로젝트의 기본이 쇼케이스라 가만두면 저장이 없다 — 다른 카드로 갔다가 쇼케이스 카드로 돌아와 저장된 모습을 만든다
      const pickCard = async (slug) => { const c = p.getByTestId(`tpl-card-${slug}`); await c.scrollIntoViewIfNeeded(); await c.click(); await p.locator(`[data-testid=quick-preview][data-template="${slug}"]`).waitFor({ timeout: 30000 }); };
      if (await preview.getAttribute('data-template') === 'cinematic-reveal') await pickCard('cinematic');
      await pickCard('cinematic-reveal');
      await p.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
      let snap = null; for (let i = 0; i < 60 && !snap; i++) { snap = snapshotOf(id); if (!snap) await p.waitForTimeout(500); }
      const sc = [...snap.scenes].sort((a, b) => a.order - b.order); const build = sc[1]; const reveal = sc[2];
      expect(sc.map((x) => x.name).join() === 'Opening,Build,Reveal', `scenes: ${sc.map((x) => x.name)}`);
      expect(build.animationTracks.some((a) => a.kind === 'assemble'), 'the Build scene has no assembly (this sample has no build?)');
      const camera = async () => { const [px, py, pz, tx, ty, tz] = (await preview.getAttribute('data-camera')).split(',').map(Number); const o = [px - tx, py - ty, pz - tz]; const d = Math.hypot(...o); return { yaw: (Math.atan2(o[0], o[2]) * 180) / Math.PI, pitch: (Math.asin(o[1] / d) * 180) / Math.PI }; };
      const wrap = (a) => { let x = a % 360; if (x > 180) x -= 360; if (x <= -180) x += 360; return x; };

      // 1. Build 장면: 6프레임마다 방위 · 고도가 크게 바뀌지 않는다 (카메라가 구도 사이를 부드럽게 옮겨 간다)
      let prev = null; let worst = { yaw: 0, pitch: 0, at: 0 };
      for (let lf = 0; lf < build.durationFrames; lf += 6) {
        await at(build.startFrame + lf); const x = await camera();
        if (prev) { const dy = Math.abs(wrap(x.yaw - prev.yaw)), dp = Math.abs(x.pitch - prev.pitch); if (dy > worst.yaw) worst = { ...worst, yaw: dy, at: lf }; if (dp > worst.pitch) worst = { ...worst, pitch: dp }; }
        prev = x;
      }
      expect(worst.yaw < 30 && worst.pitch < 8, `the Build camera jumps (up to ${worst.yaw.toFixed(1)}° around, ${worst.pitch.toFixed(1)}° in height per 6 frames, near frame ${worst.at})`);
      // 2. 조립 끝 → Reveal 첫 프레임: 같은 방향으로 이어진다
      await at(reveal.startFrame - 1); const before = await camera(); await at(reveal.startFrame); const after = await camera();
      expect(Math.abs(wrap(after.yaw - before.yaw)) < 2 && Math.abs(after.pitch - before.pitch) < 1, `the camera jumps into the Reveal (yaw ${wrap(after.yaw - before.yaw).toFixed(1)}°, height ${(after.pitch - before.pitch).toFixed(1)}°)`);
      // 3. Build 장면 열 장 (사람이 눈으로 본다): 조립되는 부품이 보이는가
      for (let k = 0; k < 10; k++) { const f = build.startFrame + Math.round(((k + 0.5) / 10) * (build.durationFrames - 1)); await at(f); await keep(`follow-${String(k + 1).padStart(2, '0')}-f${f}`); }
      await at(reveal.startFrame + 1); await keep('follow-reveal-first');
      // 4. 구역 하이라이트: Build 장면을 3프레임마다 훑어 data-highlight(부품 수,세기)가 켜진 구간을 구역으로 센다 — 둘 이상이어야 하고, 구역마다 가장 센 프레임 한 장을 남긴다 (사람이 눈으로 본다), 마지막 프레임에는 하이라이트가 없다
      const zones = []; let cur = null;
      for (let lf = 0; lf < build.durationFrames; lf += 3) {
        await at(build.startFrame + lf); const h = await preview.getAttribute('data-highlight'); const [n, a] = h ? h.split(',').map(Number) : [0, 0];
        if (a > 0) { if (!cur) { cur = { from: lf, peak: lf, amount: a, n }; zones.push(cur); } else if (a > cur.amount || (a === cur.amount && cur.n !== n)) { cur.peak = lf; cur.amount = a; } if (cur.n !== n && a > 0.2) { cur = { from: lf, peak: lf, amount: a, n }; zones.push(cur); } } else cur = null;
      }
      console.log(`218 zone highlight: ${zones.length} zones — ${zones.map((z) => `${z.n} parts @${z.from}-${z.peak}`).join(', ')}`);
      expect(zones.length >= 2, `the Build scene lights ${zones.length} zone(s) (expected two or more)`);
      for (const [k, z] of zones.entries()) { await at(build.startFrame + z.peak); await keep(`zone-${String(k + 1).padStart(2, '0')}-f${build.startFrame + z.peak}-${z.n}parts`); }
      await at(build.startFrame + build.durationFrames - 1); expect(!(await preview.getAttribute('data-highlight')), 'the last Build frame still has a highlight');

      expect(!errors.length, `page errors: ${errors.slice(0, 3).join(' | ')}`);
      sqlRun(`delete from media_projects where id = '${id}'`);
    } finally { await ctx.close().catch(() => undefined); }
  },
};
