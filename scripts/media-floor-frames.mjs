// 조립 미리보기 바닥 컷 프레임 캡처 (floor-frame): 모델 파일(기본 Icarus .io)을 임시 환경에 올려 새 프로젝트를 만들고, Assembly Preview를 고른 뒤
// 같은 시각의 프레임을 미리보기 그대로 PNG로 저장한다 — 코드를 바꾸기 전 · 후를 같은 조건으로 견주는 데 쓴다. 이미 만든 프로젝트가 있으면(같은 제목) 다시 올리지 않는다.
//   E2E_DB_NAME=lefa_e2e_<이름> E2E_API_PORT=… E2E_WEB_PORT=… LITOR_PACK_BIN=… E2E_RUN=scripts/media-floor-frames.mjs node scripts/e2e-isolated.mjs --tag after [--aspects 16:9,9:16] [--times 1.5,3.3,4.6,5.8,7,9,11.5,14]
//   --video-step N: 시각 대신 N프레임마다 처음부터 끝까지 찍어 ffmpeg로 이어 붙인다 (<tag>-<비율>.mp4, 30/N fps — 영상 길이 그대로). 소프트웨어 GL이 실시간으로 못 그려서 프레임을 하나씩 찍는다
//   FLOOR_FILE=<모델 파일> (기본 ~/projects/product/legos/lefa/.storage/sources/32b8b068-…/1/gao-icarus.io), FLOOR_OUT=<저장 폴더>
// 결과: <FLOOR_OUT>/<tag>-<비율>-t<초>.png + frames.json (카메라 · 장면 번호). 렌더는 헤드리스 Chromium의 소프트웨어 GL — 그림은 편집기 미리보기와 같은 코드가 그린다
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const base = process.env.BASE_URL ?? 'http://localhost:3000';
const tag = arg('--tag', 'run');
const aspects = arg('--aspects', '16:9,9:16').split(',');
const times = arg('--times', '1.5,3.3,4.6,5.8,7,9,11.5,14').split(',').map(Number);
const file = process.env.FLOOR_FILE ?? join(homedir(), 'projects/product/legos/lefa/.storage/sources/32b8b068-016a-45c1-8797-64d6e42e9841/1/gao-icarus.io');
const out = process.env.FLOOR_OUT ?? join(homedir(), 'Downloads/lefa-media-samples/floor-frame'); mkdirSync(out, { recursive: true });
const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
const FPS = 30; const step = Number(arg('--video-step', '0'));

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const p = await ctx.newPage();
const errors = []; p.on('pageerror', (e) => errors.push(e.message));
const settle = () => p.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 30000 });
await p.goto(`${base}/login`); await settle();
await p.fill('input[name=email]', 'samples@lefa.local'); await p.fill('input[name=password]', 'lefa-demo-1');
await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login')), p.click('button[type=submit]')]);

const results = { tag, at: new Date().toISOString(), frames: [] };
for (const aspect of aspects) {
  const title = `Floor frame ${aspect}`;
  let id = sql(`select id from media_projects where title = '${title}' limit 1`);
  if (!id) {
    // 모델 올리기 (E2E 76과 같은 길): 파일 → 이름 · 비율 · 20 s → 변환을 기다려 편집기로
    await p.goto(`${base}/studio/media/new`); await settle();
    await p.getByRole('radio', { name: /Upload a model/ }).check({ force: true });
    await p.getByTestId('mv2-model-input').setInputFiles(file);
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('radio', { name: new RegExp(`^${aspect}`) }).check({ force: true });
    await p.getByRole('radio', { name: '20 s', exact: true }).check({ force: true });
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/check\?auto=1$/, { timeout: 30000 });
    id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    await p.waitForURL(new RegExp(`/studio/media/projects/${id}/edit$`), { timeout: 280000 });
  }
  await p.goto(`${base}/studio/media/projects/${id}/edit`); await settle();
  await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('lefa-makeit-open')) localStorage.removeItem(k); });
  await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 180000 });
  const slug = 'assembly-preview';
  const card = p.getByTestId(`tpl-card-${slug}`); await card.scrollIntoViewIfNeeded(); await card.click({ timeout: 15000 });
  await p.locator(`[data-testid="quick-preview"][data-template="${slug}"]`).waitFor({ timeout: 60000 });
  await p.waitForFunction(() => !document.querySelector('[data-testid=tpl-pending]'), null, { timeout: 60000 });
  const scrub = p.locator('.lf-mq-transport__scrub');
  const seek = async (f) => {
    await scrub.evaluate((el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); }, f);
    await p.waitForFunction((n) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === String(n), f, { timeout: 15000 });
    await p.waitForTimeout(step ? 250 : 900); // 그린 뒤 가라앉기
  };
  if (step) {
    const dir = join(out, `${tag}-${aspect.replace(':', 'x')}-seq`); mkdirSync(dir, { recursive: true });
    const total = Number(await scrub.getAttribute('max')) + 1; let n = 0;
    for (let f = 0; f < total; f += step) { await seek(f); await p.getByTestId('quick-preview').screenshot({ path: join(dir, `${String(n++).padStart(4, '0')}.png`) }); }
    const mp4 = join(out, `${tag}-${aspect.replace(':', 'x')}.mp4`);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS / step), '-i', join(dir, '%04d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2', mp4]);
    console.log(`${aspect}: ${n} frames → ${mp4}`);
    continue;
  }
  for (const s of times) {
    const f = Math.round(s * FPS); await seek(f);
    const el = p.getByTestId('quick-preview'); const name = `${tag}-${aspect.replace(':', 'x')}-t${String(s).replace('.', '_')}.png`;
    await el.screenshot({ path: join(out, name) });
    results.frames.push({ aspect, seconds: s, frame: f, file: name, camera: await el.getAttribute('data-camera'), scene: await el.getAttribute('data-scene') });
    console.log(`${aspect} ${s}s → ${name}`);
  }
}
results.pageErrors = [...new Set(errors)].slice(0, 5);
await b.close();
writeFileSync(join(out, `${tag}-frames.json`), JSON.stringify(results, null, 1));
console.log(`wrote ${join(out, `${tag}-frames.json`)}`);
