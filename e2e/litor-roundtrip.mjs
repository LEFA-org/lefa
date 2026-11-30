// 07-11 ~ 14 왕복 검증: Litor의 lefa_roundtrip 테스트(실제 클라이언트 · 동기화 기계)를 이 LEFA에 대고 돌리고, 그 테스트가 찍는 `@` 줄에 실제 브라우저로 답한다.
//   @open <url>               브라우저 로그인 — 주인으로 로그인한 브라우저가 Connect를 누른다 (E2E-04)
//   @web <id> view <path> …   웹에서 3D로 보인다 (E2E-04)
//   @web <id> text <path> <글> 그 화면에 글이 보인다 (사진 프로젝트의 댓글 — E2E-09)
//   @web <id> pick <path> <줄 · 탭> | <글>  그것을 누르면 글이 보인다 (Litor의 답글 · Needs review · Resolved — E2E-08)
// 답은 LEFA_RT_ACK_DIR/<id>.ok · .fail. Litor 저장소는 LITOR_DIR(기본 ../litor)
//   pnpm litor:roundtrip      (isolated LEFA를 띄워 이것을 돌린다)
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { chromium } from 'playwright';

const root = new URL('..', import.meta.url).pathname;
const base = process.env.BASE_URL ?? 'http://localhost:3000';
const litor = resolve(root, process.env.LITOR_DIR ?? '../litor');
const artifacts = process.env.E2E_ARTIFACTS ?? '.e2e-artifacts';
const PW = 'lefa-demo-1', OWNER = 'mira@lefa.local', COMMENTER = 'samples@lefa.local';
mkdirSync(artifacts, { recursive: true });
const ack = mkdtempSync(join(tmpdir(), 'lefa-rt-'));

const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto(`${base}/login`); await p.fill('input[name=email]', OWNER); await p.fill('input[name=password]', PW);
await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login')), p.click('button[type=submit]')]);

const done = []; const failed = [];
const answer = async (id, what, run) => {
  try { await run(); writeFileSync(join(ack, `${id}.ok`), ''); done.push(`${id} · ${what}`); }
  catch (e) {
    const msg = String(e?.message ?? e).split('\n')[0];
    await p.screenshot({ path: `${artifacts}/roundtrip-${id}.png`, fullPage: true }).catch(() => {});
    writeFileSync(join(ack, `${id}.fail`), msg); failed.push(`${id} · ${what}: ${msg}`);
  }
};

const handle = async (line) => {
  let m;
  if ((m = /@open (\S+)$/.exec(line))) {
    await answer('connect', 'browser sign-in', async () => {
      await p.goto(m[1]);
      await p.getByRole('heading', { name: /Connect Litor on Round trip\?/ }).waitFor({ timeout: 10000 });
      await Promise.all([p.waitForURL((u) => u.hostname === '127.0.0.1', { timeout: 10000 }), p.getByRole('button', { name: 'Connect', exact: true }).click()]);
    });
  } else if ((m = /@web (\S+) view (\S+) (.*)$/.exec(line))) {
    const [, id, path, what] = m;
    await answer(id, what, async () => {
      await p.goto(`${base}${path}?tab=3d`, { waitUntil: 'networkidle' });
      await p.waitForSelector('.lf-stage__meta', { timeout: 30000 });
    });
  } else if ((m = /@web (\S+) pick (\S+) (.*?) \| (.*)$/.exec(line))) {
    const [, id, path, row, text] = m;
    await answer(id, `“${text}” after picking “${row}” on ${path}`, async () => {
      await p.goto(`${base}${path}`, { waitUntil: 'networkidle' });
      await p.getByText(row, { exact: false }).first().click();
      await p.getByText(text, { exact: false }).first().waitFor({ timeout: 10000 });
    });
  } else if ((m = /@web (\S+) text (\S+) (.*)$/.exec(line))) {
    const [, id, path, text] = m;
    await answer(id, `“${text}” on ${path}`, async () => {
      await p.goto(`${base}${path}`, { waitUntil: 'networkidle' });
      await p.getByText(text, { exact: false }).first().waitFor({ timeout: 10000 });
    });
  }
};

const child = spawn('cargo', ['test', '-p', 'litor-desktop', '--test', 'lefa_roundtrip', '--', '--ignored', '--nocapture', '--test-threads=1'], {
  cwd: litor,
  env: { ...process.env, LEFA_RT_URL: base, LEFA_RT_OWNER: `${OWNER}:${PW}`, LEFA_RT_COMMENTER: `${COMMENTER}:${PW}`, LEFA_RT_ACK_DIR: ack },
  stdio: ['ignore', 'pipe', 'pipe'],
});
const queue = []; let busy = Promise.resolve();
for (const stream of [child.stdout, child.stderr]) {
  createInterface({ input: stream }).on('line', (line) => {
    if (/(@open|@web|roundtrip ·|^test |^thread |^  |panicked|^error)/.test(line)) console.log(line);
    // cargo가 테스트 이름 뒤에 같은 줄로 찍을 수 있다 — 줄 어디에 있든
    if (/@(open|web) /.test(line)) { busy = busy.then(() => handle(line.slice(line.search(/@(open|web) /)))); queue.push(busy); }
  });
}
const code = await new Promise((r) => child.on('close', r));
await Promise.all(queue); await b.close();

console.log('\nweb checks:'); for (const d of done) console.log(`  ✓ ${d}`); for (const f of failed) console.log(`  ✗ ${f}`);
if (errors.length) console.log(`page errors:\n  ${errors.slice(0, 5).join('\n  ')}`);
const ok = code === 0 && !failed.length && !errors.length;
console.log(ok ? '\nround trip passed' : `\nround trip failed (cargo exit ${code})`);
process.exit(ok ? 0 : 1);
