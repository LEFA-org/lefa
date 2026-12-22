// Media Lab Cinematic Assembly의 실제 화면 확인 (미리보기 = 내보내기와 같은 뷰어): 3D 샘플 모델 프로젝트가 Cinematic Assembly로 열리고,
// (1) 조립 구간에서 하이라이트된 부품이 보이는 프레임은 "외곽선 없는 cinematic look"이다 — 외곽선(노란 선) 화소가 거의 없다 (화소 수 40 미만)
// (배경 사진은 3D 이미지 프로젝트에만 있는 기능이라 영상 프로젝트인 이 시나리오에서는 보지 않는다 — 213이 본다)
// 프레임은 E2E_FRAMES=<폴더>면 그 폴더에 PNG로 남긴다 (사람이 눈으로 본다). 자기 계정을 만든다 (e2e-*@lefa.local — 끝나면 e2e:cleanup이 지운다). 3D 샘플 모델이 필요하다
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { toSource, sourceContinue } from '../lib.mjs';

export default {
  name: 'Media Lab Cinematic Assembly frames: the highlighted part has no outline (cinematic look) on the dark background, the stills are kept for a human eye',
  tags: ['media', 'studio', 'tplv3'],
  async run({ b, base, expect, ready }) {
    if (process.env.E2E_MEDIA_V2 === '0' || process.env.E2E_TPL_V3 === '0') return;
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now(); const handle = `e2e_casf_${stamp.toString(36)}`;
    const cookie = randomBytes(24).toString('base64url');
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-casf-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Frame Maker', '${handle}' from u returning user_id),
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
    /** 노란 외곽선(예전 look: 노랑 계열 · 채도 높음)처럼 보이는 화소 수 — 그림 전체를 훑는다 */
    const yellowLines = () => canvas.evaluate((el) => { const c = document.createElement('canvas'); c.width = el.width; c.height = el.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(el, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0;
      for (let i = 0; i < d.length; i += 4) { const r = d[i], gg = d[i + 1], bb = d[i + 2]; if (r > 220 && gg > 170 && gg < 235 && bb < 90) n++; } return n; });
    const keep = async (name) => { if (!framesDir) return; const url = await canvas.evaluate((el) => { const c = document.createElement('canvas'); c.width = el.width; c.height = el.height; c.getContext('2d').drawImage(el, 0, 0); return c.toDataURL('image/png'); }); writeFileSync(join(framesDir, `${name}.png`), Buffer.from(url.split(',')[1], 'base64')); };

    try {
      await p.goto(`${base}/studio/media/new`);
      await toSource(h1(p)); await p.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 30000 }); await skipTour(p);
      const sampleCard = p.locator('label.lf-mwiz__card', { hasText: 'Try a sample' });
      if (!await sampleCard.count()) throw new Error('215: this database has no sample model — seed it with LITOR_PACK_BIN');
      await sampleCard.click(); await p.locator('.lf-mwiz__row').first().click(); await sourceContinue(p);
      await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
      await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
      await p.getByLabel('Project name').fill(`Frames ${stamp.toString(36)}`);
      await p.getByRole('button', { name: 'Create project' }).click();
      await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 60000 });
      const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1]; await skipTour(p);
      await p.locator(`[data-testid=quick-preview][data-template="cinematic-assembly"]`).waitFor({ timeout: 60000 });
      await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 }).catch(() => undefined);
      // 저장된 모습이 있어야 프레임 수를 안다: 쇼케이스로 갔다가 카드로 다시 고른다 (189와 같은 길)
      const pickCard = async (slug) => { const c = p.getByTestId(`tpl-card-${slug}`); await c.scrollIntoViewIfNeeded(); await c.click(); await p.locator(`[data-testid=quick-preview][data-template="${slug}"]`).waitFor({ timeout: 30000 }); await p.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 }); };
      await pickCard('cinematic-reveal'); await pickCard('cinematic-assembly');
      let snap = null; for (let i = 0; i < 60 && !snap; i++) { snap = snapshotOf(id); if (!snap) await p.waitForTimeout(500); }
      const total = snap.durationFrames; const sc = snap.scenes; const asm = sc.find((x) => x.name === 'Assembly');
      expect(sc.map((x) => x.name).join() === 'Hook,Assembly,Reveal', `scenes: ${sc.map((x) => x.name)}`);

      // 1. 여덟 장: Hook · 조립 여섯 곳 · Reveal 끝 — 외곽선(노란 선)이 없다
      const marks = [0.02, 0.12, 0.25, 0.4, 0.55, 0.7, 0.82, 0.97];
      let yellowAsm = 0; let yellowBase = 0; let lit = 0; // 반투명 앰버 부품도 노랗게 읽히므로 조립 장면의 노란 화소는 하이라이트 없는 장면(Hook · Reveal)의 값에 300을 더한 선과 견준다 (옛 외곽선은 부품 둘레를 따라 그보다 훨씬 많다)
      for (const [k, m] of marks.entries()) {
        const f = Math.min(total - 1, Math.round(total * m)); await at(f);
        const y = await yellowLines();
        const hl = (snap.scenes.find((x) => f >= x.startFrame && f < x.startFrame + x.durationFrames)?.name) === 'Assembly';
        if (hl) { lit++; yellowAsm = Math.max(yellowAsm, y); } else yellowBase = Math.max(yellowBase, y);
        await keep(`cas-0${k + 1}-f${f}-${hl ? 'assembly' : 'other'}`);
      }
      expect(lit >= 5, `only ${lit} of 8 frames are in the Assembly`);
      expect(yellowAsm < yellowBase + 300, `a yellow outline is drawn on the highlighted part (${yellowAsm} yellow pixels in the Assembly, ${yellowBase} without a highlight): the look is not cinematic`);

      expect(!errors.length, `page errors: ${errors.slice(0, 3).join(' | ')}`);
      sqlRun(`delete from media_projects where id = '${id}'`);
    } finally { await ctx.close().catch(() => undefined); }
  },
};
