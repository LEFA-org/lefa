// Media Lab 프레임 후처리 (S6 · 비네트 · 필름 그레인 · 플래시): ProjectSnapshot.post가 미리보기 캔버스에 그려지고 내보낸 PNG에도 같다 · post가 없거나 0이면 픽셀이 그대로 ·
// 같은 프레임 = 같은 그레인(새로고침 · 스크럽으로 갔다 와도), 다른 프레임 = 다른 그레인 · 따로 얹은 층이 없어 미리보기 클릭을 막지 않는다. 화면(UI)은 S2의 Look 묶음이 만든다 — 여기서는 스냅샷에 post를 직접 넣는다.
// 플래시(장면이 바뀌는 순간)는 장면 경계가 필요해 단위 테스트(media-post.test)가 본다. 이 시나리오만의 새 계정(e2e-*@lefa.local — 끝나면 e2e:cleanup이 지운다)으로 돈다
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { exportReady, exportSettled, startExport } from '../export-panel.mjs';
import { sourceContinue, openGroup } from '../lib.mjs';

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
/** 한 색으로 채운 사진 (주황빛 — 비네팅이 가장자리를 어둡게 하고, 따뜻하게 · 흑백이 색을 바꾸는 것이 또렷하게 보인다) */
function photo(w = 400, h = 500, rgb = [200, 130, 70]) {
  const rows = [];
  for (let y = 0; y < h; y++) { const row = Buffer.alloc(1 + w * 3); for (let x = 0; x < w; x++) { row[1 + x * 3] = rgb[0]; row[2 + x * 3] = rgb[1]; row[3 + x * 3] = rgb[2]; } rows.push(row); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}


/** 캔버스 · 그림의 모서리 · 가운데 색(5×5 평균)과 모서리 쪽 평평한 조각(64×64)의 거칠기(가로로 이웃한 화소의 평균 차이)와 지문 */
const sample = (loc) => loc.evaluate(async (el) => {
  if (el.decode) await el.decode();
  const w = el.naturalWidth || el.width; const h = el.naturalHeight || el.height;
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(el, 0, 0);
  const avg = (x, y) => { const d = g.getImageData(Math.max(0, Math.min(w - 5, x)), Math.max(0, Math.min(h - 5, y)), 5, 5).data; const o = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) { o[0] += d[i]; o[1] += d[i + 1]; o[2] += d[i + 2]; } return o.map((v) => Math.round(v / 25)); };
  // 평평한 조각: 가운데 위쪽 (사진의 한 색 바탕 · 비네팅이 거의 없는 자리). 한 색이면 거칠기가 0이다
  const n = 64; const px = Math.floor(w / 2) - n / 2, py = Math.floor(h * 0.18);
  const d = g.getImageData(px, py, n, n).data; let diff = 0, cnt = 0, hash = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n - 1; x++) { const i = (y * n + x) * 4; diff += Math.abs(d[i] - d[i + 4]); cnt++; }
  for (let i = 0; i < d.length; i += 4) hash = (Math.imul(hash, 31) + d[i]) | 0;
  return { corner: avg(1, 1), centre: avg(Math.floor(w / 2) - 2, Math.floor(h / 2) - 2), w, h, rough: diff / cnt, hash };
});
const lum = (v) => (v[0] + v[1] + v[2]) / 3;

export default {
  name: 'Media Lab frame post (S6): vignette / grain from snapshot.post show on the preview canvas and the same on the exported PNG, a plain project is pixel-identical, the same frame has the same grain (scrub, reload) and another frame has different grain, the layer never blocks the preview',
  tags: ['media', 'studio'],
  async run({ b, base, expect, ready }) {
    if (process.env.E2E_MEDIA_V2 === '0') return; // 꺼진 모습은 169
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now();
    const cookie = randomBytes(24).toString('base64url');
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-post-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Mira Post', 'e2e_post_${stamp.toString(36)}' from u returning user_id),
      en as (insert into entitlements (user_id, kind, "limit", period, source, starts_at, ends_at, note)
        select user_id, k, 50, 'once', 'grant', now() - interval '1 minute', null, 'e2e: the post scenario' from pr, (values ('media_video_monthly'), ('media_image_monthly')) v(k) returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from pr returning user_id)
      select user_id from s`);
    const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
    await ctx.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: 'dark', url: base }]);
    const p = ready(await ctx.newPage());
    const errors = []; p.on('pageerror', (e) => errors.push(e.message));
    const skipTour = async (page) => { for (let i = 0; i < 3; i++) { const t = page.getByRole('button', { name: 'Skip tour' }); if (await t.count()) { await t.first().click().catch(() => undefined); await page.waitForTimeout(400); } } };
    const canvas = p.locator('.lf-mq-preview__canvas');
    const same = (a, c, tol = 1) => a.every((v, i) => Math.abs(v - c[i]) <= tol);
    /** 그림이 더 안 바뀔 때까지 (이어 두 번 같다) */
    const stable = async (label, ms = 20000) => { const t0 = Date.now(); let prev = await sample(canvas); while (Date.now() - t0 < ms) { await p.waitForTimeout(400); const cur = await sample(canvas); if (cur.w === prev.w && cur.hash === prev.hash && same(cur.corner, prev.corner) && same(cur.centre, prev.centre)) return cur; prev = cur; } throw new Error(`${label}: the preview keeps changing`); };
    const savedSnap = async (id, label, pred = () => true) => { for (let i = 0; i < 80; i++) { const s = JSON.parse(sqlRun(`select coalesce(snapshot::text, 'null') from media_projects where id = '${id}'`)); if (s && pred(s)) return s; await p.waitForTimeout(500); } throw new Error(`${label}: the saved project is not there`); };
    /** 편집기를 사람이 쓰듯 열고(투어 닫기) 미리보기 캔버스가 그려질 때까지 */
    const open = async (url, ready$) => { await p.goto(url, { waitUntil: 'networkidle' }); await skipTour(p); await ready$.waitFor(); await canvas.waitFor(); };
    /** 저장된 스냅샷에 post를 직접 넣는다 (UI는 S2가 만든다) — revision을 올려 열려 있던 화면의 저장이 덮지 않게 */
    const setPost = (id, post) => sqlRun(`update media_projects set snapshot = ${post === null ? `snapshot - 'post'` : `jsonb_set(snapshot, '{post}', '${JSON.stringify(post)}'::jsonb)`}, revision = revision + 1 where id = '${id}'`);
    const seek = (f) => p.locator('.lf-mq-transport__scrub').evaluate((el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); }, f);
    const atFrame = (f) => p.waitForFunction((n) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === String(n), f, { timeout: 15000 });

    // 1. 이미지 프로젝트 (사진 한 장 · 한 색): 저장된 스냅샷을 만든다 (Vignette를 눌렀다가 Original로 — 필드가 없는 저장본)
    const title = `Post ${stamp}`;
    await p.goto(`${base}/studio/media/new?kind=image`, { waitUntil: 'networkidle' }); await skipTour(p);
    await p.locator('label.lf-mwiz__card', { hasText: 'A photo' }).click();
    await p.getByTestId('mv2-photo-input').setInputFiles({ name: 'orange.png', mimeType: 'image/png', buffer: photo() });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 60000 });
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const editUrl = `${base}/studio/media/projects/${id}/edit`;
    await p.getByTestId('image-layers').waitFor(); await skipTour(p);
    await openGroup(p.getByTestId('mi-look-toggle'));
    await p.locator('[data-testid=mi-retouch-tile][data-preset=vignette]').click();
    await p.getByTestId('save-state').getByText('Saved').waitFor({ timeout: 20000 });
    await p.locator('[data-testid=mi-retouch-tile][data-preset=original]').click();
    await p.getByTestId('save-state').getByText('Saved').waitFor({ timeout: 20000 });
    const plain = await savedSnap(id, 'no retouch', (s) => !('retouch' in s));
    expect(!('post' in plain), 'a project nobody touched has a post field');
    const before = await stable('plain preview');
    expect(Math.abs(lum(before.corner) - lum(before.centre)) <= 3 && before.rough <= 0.5, `the plain photo is not flat: ${JSON.stringify(before)}`);

    // 2. post 없음 = 같은 픽셀: 빈 객체 · 0 값도 같은 그림 (그릴 것이 없으면 캔버스를 건드리지 않는다)
    setPost(id, { vignette: 0, grain: 0, flash: 0 });
    await open(editUrl, p.getByTestId('image-layers'));
    const zero = await stable('post all zero');
    expect(zero.hash === before.hash && same(zero.corner, before.corner, 0) && same(zero.centre, before.centre, 0), `post with all zeros changed pixels: ${JSON.stringify([before, zero])}`);

    // 3. vignette 1: 가장자리만 어두워지고 가운데는 그대로, 바탕은 거칠어지지 않는다
    setPost(id, { vignette: 1 });
    await open(editUrl, p.getByTestId('image-layers'));
    const vig = await stable('vignette');
    expect(lum(vig.corner) < lum(before.corner) * 0.6 && lum(vig.centre) > lum(before.centre) * 0.97, `the vignette does not darken only the edge: ${JSON.stringify([before, vig])}`);
    expect(vig.rough <= 0.5, `the vignette made the flat patch rough: ${vig.rough}`);
    // 층이 상호작용을 막지 않는다: 캔버스 위 같은 점을 누르면 후처리가 없을 때와 같은 요소가 잡힌다 (후처리는 캔버스 안에 그린다 — 따로 얹은 층이 없다)
    const hit = (await canvas.boundingBox()); const topEl = await p.evaluate(({ x, y }) => { const e = document.elementFromPoint(x, y); return e ? `${e.tagName}.${e.className}` : null; }, { x: hit.x + hit.width / 2, y: hit.y + hit.height / 2 });
    expect(topEl !== null && !/post|vignette|grain|flash/i.test(topEl), `an element sits over the preview: ${topEl}`);
    // 내보낸 PNG에도 같은 비네트 (가장자리 / 가운데 비)
    await p.getByRole('link', { name: 'Export image' }).click();
    await p.getByTestId('export-panel').getByRole('dialog').waitFor({ timeout: 30000 }); await exportSettled(p);
    await p.getByRole('radio', { name: 'PNG' }).click();
    await startExport(p); await exportReady(p);
    const png = await sample(p.getByTestId('export-result'));
    const rPng = lum(png.corner) / lum(png.centre), rPrev = lum(vig.corner) / lum(vig.centre);
    expect(rPng < 0.8 && Math.abs(rPng - rPrev) < 0.08, `the exported PNG does not have the preview's vignette: export ${rPng.toFixed(3)} vs preview ${rPrev.toFixed(3)} (${JSON.stringify(png)})`);

    // 4. grain 1: 평평한 바탕이 거칠어진다 (미리보기와 내보낸 PNG 모두) · 같은 프레임은 새로고침해도 같은 그레인 · 다른 비율의 크기에서도 거칠기가 비슷한 자릿수
    setPost(id, { grain: 1 });
    await open(editUrl, p.getByTestId('image-layers'));
    const gr = await stable('grain');
    expect(gr.rough > 3 && Math.abs(lum(gr.centre) - lum(before.centre)) < 25, `the grain is not visible on the flat photo: ${JSON.stringify(gr)}`);
    await open(editUrl, p.getByTestId('image-layers'));
    const gr2 = await stable('grain again');
    expect(gr2.hash === gr.hash, 'the same frame has different grain after a reload (grain must come only from the frame number)');
    await p.getByRole('link', { name: 'Export image' }).click();
    await p.getByTestId('export-panel').getByRole('dialog').waitFor({ timeout: 30000 }); await exportSettled(p);
    await p.getByRole('radio', { name: 'PNG' }).click();
    await startExport(p); await exportReady(p);
    const pngG = await sample(p.getByTestId('export-result'));
    expect(pngG.rough > 3 && pngG.rough / gr.rough > 0.4 && pngG.rough / gr.rough < 2.5, `the exported PNG grain is not like the preview: export ${pngG.rough.toFixed(2)} vs preview ${gr.rough.toFixed(2)}`);

    // 5. 후처리를 지우면 처음과 같은 픽셀로 돌아간다
    setPost(id, null);
    await open(editUrl, p.getByTestId('image-layers'));
    const back = await stable('post removed');
    expect(back.hash === before.hash && same(back.corner, before.corner, 0), `removing post did not restore the pixels: ${JSON.stringify([before, back])}`);

    // 6. 영상 프로젝트(사진 한 장): 같은 프레임 = 같은 그레인 (스크럽으로 갔다 와도), 다른 프레임 = 다른 그레인
    await p.goto(`${base}/studio/media/new?source=photos`, { waitUntil: 'networkidle' }); await skipTour(p);
    await p.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 30000 });
    await p.locator('.lf-mwiz__drop input[type=file]').first().setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: photo(400, 500, [200, 130, 70]) });
    await sourceContinue(p);
    await p.getByRole('heading', { level: 1 }).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('radio', { name: '10 s', exact: true }).check({ force: true });
    await p.getByLabel('Project name').fill(`Post video ${stamp}`);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/(edit|check)/, { timeout: 30000 });
    const vid = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const vidUrl = `${base}/studio/media/projects/${vid}/edit`;
    await p.goto(vidUrl, { waitUntil: 'networkidle' }); await skipTour(p);
    await p.getByRole('radiogroup', { name: 'Aspect ratio' }).getByRole('radio', { name: '1:1' }).click(); // 저장본을 만든다
    await p.getByTestId('save-state').getByText('Saved').waitFor({ timeout: 20000 });
    await savedSnap(vid, 'video saved');
    setPost(vid, { grain: 1 });
    await open(vidUrl, p.getByTestId('quick-preview'));
    await seek(10); await atFrame(10); const a1 = await stable('frame 10');
    await seek(12); await atFrame(12); const b1 = await stable('frame 12');
    await seek(10); await atFrame(10); const a2 = await stable('frame 10 again');
    expect(a1.rough > 3 && b1.rough > 3, `no grain on the video preview: ${a1.rough} ${b1.rough}`);
    expect(a2.hash === a1.hash, 'frame 10 has different grain after scrubbing away and back');
    expect(a1.hash !== b1.hash, 'frames 10 and 12 have the same grain');

    expect(!errors.length, `page errors: ${errors.join(' | ')}`);
  },
};
