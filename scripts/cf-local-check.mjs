#!/usr/bin/env node
// Cloudflare 로컬 점검 (4단계): wrangler dev 두 개(API Worker + 웹 Worker)를 띄워서 웹 → API → Postgres · R2 · Queue 핵심 흐름을 HTTP로 확인한다. 계정 · 로그인 필요 없음 (전부 로컬 에뮬레이션).
//   node scripts/cf-local-check.mjs [--skip-build] [--keep]
//   환경 변수: CF_DATABASE_URL (기본 임시 DB lefa_test_cfapi — lefa · lefa_test · lefa_e2e 는 거절), CF_API_PORT (3950), CF_WEB_PORT (3150), CF_BIG_MB (큰 파일 크기, 기본 22)
// 하는 일
//   1  웹 Worker가 서비스 바인딩으로 API Worker를 부르는지 (API_ORIGIN을 막힌 포트로 두고 화면 · /api 모두 되는지)
//   2  가입 → 로그아웃 → 로그인 → 작품 만들기 → 사진 올리기(작은 파일, 한 요청) → /files 보기(전체 · Range) → 사진 지우기
//   3  큰 업로드(조각, 20MB 넘는 파일): 모델 · PDF · 가져오기 압축 → 액션이 받음 → 내려받기가 같은 바이트 (R2 바인딩 multipart)
//   4  큰 업로드의 검사: 조각 길이 · 조각 목록 · 앞 바이트 · 남의 업로드 · 로그인 없음
//   5  끝나지 않은 업로드 정리 (Cron 처리기를 짧은 나이로 불러서 R2에 남은 것이 없는지)
//   6  작품 지우기, 데이터 내려받기 요청 → jobs 표에 행 + Queue에 { jobId } (큐 소비자는 점검용 probe — 워커 컨테이너는 다른 일)
//   7  접속자 IP: 클라이언트가 위조한 x-forwarded-for · x-real-ip는 버려지고 API가 보는 값은 웹 진입점이 정한 것 하나
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const req = (pkg) => createRequire(join(ROOT, pkg, 'package.json'));
const superjson = req('apps/api')('superjson');
const postgres = req('packages/db')('postgres');
const { zipSync } = req('apps/api')('fflate');

const API_PORT = Number(process.env.CF_API_PORT ?? 3950); const WEB_PORT = Number(process.env.CF_WEB_PORT ?? 3150);
const DB = process.env.CF_DATABASE_URL ?? 'postgres://lefa_owner@127.0.0.1:54329/lefa_test_cfapi';
if (/\/(lefa|lefa_test|lefa_e2e)(\?|$)/.test(DB)) { console.error(`Refusing to run against ${DB}: use a temporary database (lefa_test_cfapi).`); process.exit(2); }
const MB = 1024 * 1024; const BIG = Math.round(Number(process.env.CF_BIG_MB ?? 22) * MB) + 123; // 20MB를 넘고 조각 3개 (8 + 8 + 나머지)
const KEEP = process.argv.includes('--keep');
const WEB = `http://127.0.0.1:${WEB_PORT}`; const API = `http://127.0.0.1:${API_PORT}`;

const tmp = mkdtempSync(join(tmpdir(), 'lefa-cf-check-'));
const logs = { api: join(tmp, 'api.log'), web: join(tmp, 'web.log') };
const procs = [];
const results = []; let section = '';
const ok = (name, cond, detail = '') => { results.push({ name: `${section} ${name}`, ok: !!cond }); console.log(`${cond ? '  ✓' : '  ✗'} ${name}${detail ? `  — ${detail}` : ''}`); return !!cond; };
const sha = (b) => createHash('sha256').update(b).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hex = (n) => randomBytes(n).toString('hex');

function launch(label, cwd, args, env, logFile) {
  const fd = openSync(logFile, 'a');
  const p = spawn('pnpm', ['exec', 'wrangler', 'dev', ...args], { cwd, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', ...env }, stdio: ['ignore', fd, fd], detached: true });
  closeSync(fd); procs.push({ label, p }); return p;
}
function stopAll() { for (const { p } of procs) { try { process.kill(-p.pid, 'SIGTERM'); } catch { /* 이미 끝남 */ } } }
process.on('exit', stopAll); process.on('SIGINT', () => { stopAll(); process.exit(130); }); process.on('SIGTERM', () => { stopAll(); process.exit(143); });
async function waitFor(url, label, ms = 90_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { const r = await fetch(url); if (r.status < 500) return; } catch { /* 아직 */ } await sleep(500); }
  throw new Error(`${label} did not come up at ${url} (see ${tmp})`);
}

// ── 클라이언트: 쿠키 · 액션(rpc) · 큰 업로드
class Client {
  constructor(base, extra = {}) { this.base = base; this.jar = new Map(); this.extra = extra; }
  cookie() { return [...this.jar].map(([k, v]) => `${k}=${v}`).join('; '); }
  async fetch(path, init = {}) {
    const headers = new Headers(init.headers); if (this.jar.size) headers.set('cookie', this.cookie());
    for (const [k, v] of Object.entries(this.extra)) headers.set(k, v);
    const res = await fetch(this.base + path, { ...init, headers, redirect: 'manual' });
    for (const c of res.headers.getSetCookie?.() ?? []) { const [kv] = c.split(';'); const i = kv.indexOf('='); const name = kv.slice(0, i); const val = kv.slice(i + 1); if (val) this.jar.set(name, val); else this.jar.delete(name); }
    return res;
  }
  /** 웹의 lib/api call과 같은 봉투 */
  async rpc(mod, fn, ...args) {
    const f = new FormData();
    const marked = args.map((a, i) => { if (!(a instanceof FormData)) return a; for (const [k, v] of a) f.append(`__${i}:${k}`, v); return { __form: i }; });
    f.set('__args', superjson.stringify(marked));
    const res = await this.fetch(`/api/rpc/${mod}/${fn}`, { method: 'POST', body: f, headers: { 'x-lefa-rpc': '1', 'idempotency-key': crypto.randomUUID() } });
    const env = superjson.parse(await res.text());
    return { status: res.status, ...env };
  }
  async load(name, params, path = '/') {
    const res = await this.fetch(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path })}`);
    return superjson.parse(await res.text());
  }
  async json(method, path, body) {
    const res = await this.fetch(path, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  }
  /** lib/big-upload.ts(웹)와 같은 순서: 열기 → 조각 → 끝내기 */
  async bigUpload(name, bytes, extra = {}, type = '') {
    const s = await this.json('POST', '/api/uploads', { name, type, size: bytes.length, ...extra });
    if (s.status !== 200) return { start: s };
    const parts = [];
    for (let n = 1; n <= s.body.parts; n++) {
      const chunk = bytes.subarray((n - 1) * s.body.partBytes, Math.min(bytes.length, n * s.body.partBytes));
      const r = await this.fetch(`/api/uploads/${s.body.id}/parts/${n}`, { method: 'PUT', body: chunk, headers: { 'x-lefa-rpc': '1' } });
      const b = await r.json(); if (r.status !== 200) return { start: s, partFail: { status: r.status, body: b } };
      parts.push({ partNumber: n, etag: b.etag });
    }
    const done = await this.json('POST', `/api/uploads/${s.body.id}/complete`, { parts });
    return { start: s, id: s.body.id, parts, done };
  }
}

const sql = postgres(DB, { max: 2, onnotice: () => {} });
const r2List = async (prefix = '') => {
  const out = []; let cursor = '';
  for (;;) {
    const res = await fetch(`${API}/cdn-cgi/local/explorer/api/r2/buckets/lefa-files/objects?per_page=1000&prefix=${encodeURIComponent(prefix)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
    const j = await res.json(); out.push(...j.result); if (j.result_info?.is_truncated !== 'true' && j.result_info?.is_truncated !== true) break; cursor = j.result_info.cursor; if (!cursor) break;
  }
  return out;
};
const png = readFileSync(join(ROOT, 'apps/api/test/fixtures/media/still-4x5.png'));
const ldrOf = (n) => { const head = '0 FILE big.ldr\n0 Big model\n'; const line = '1 4 0 0 0 1 0 0 0 1 0 0 0 1 3001.dat\n'; return Buffer.from(head + line.repeat(Math.ceil((n - head.length) / line.length))).subarray(0, n); };

async function main() {
  console.log(`temp dir ${tmp}`);
  // ── 준비: 마이그레이션 · 웹 빌드 · wrangler dev 두 개
  const mig = spawnSync('pnpm', ['-s', 'db:migrate'], { cwd: ROOT, env: { ...process.env, DATABASE_URL: DB, DATABASE_URL_TEST: DB }, encoding: 'utf8' });
  if (mig.status !== 0) throw new Error(`db:migrate failed: ${mig.stderr}`);
  if (!process.argv.includes('--skip-build')) {
    const b = spawnSync('pnpm', ['--filter', '@lefa/web', 'build:cloudflare'], { cwd: ROOT, encoding: 'utf8' });
    if (b.status !== 0) throw new Error(`web build failed:\n${b.stdout}\n${b.stderr}`);
  }
  const hyperdrive = DB.replace('postgres://lefa_owner@', 'postgres://lefa_owner:local@'); // wrangler는 비밀번호 칸이 있어야 한다 (로컬 trust 인증)
  launch('api', join(ROOT, 'apps/api'), ['-c', 'wrangler.jsonc', '-c', '../../scripts/cf-local/queue-probe/wrangler.jsonc', '--local', '--port', String(API_PORT), '--inspector-port', String(API_PORT + 400), '--persist-to', join(tmp, 'state'),
    '--test-scheduled', '--var', `APP_URL:${WEB}`, '--var', 'MARKET_PROVIDER:fake',
    // 설정 파일의 vars는 운영 값이라 로컬에서는 덮는다
    '--var', 'LEFA_ENV:development', '--var', 'NODE_ENV:development', '--var', `API_ORIGIN:${WEB}`, '--var', 'MAIL_PROVIDER:log', '--var', 'UPLOADS_STALE_MS:1000'],
    { CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE: hyperdrive }, logs.api);
  await waitFor(`${API}/api/load/home`, 'API Worker');
  // API_ORIGIN을 아무도 듣지 않는 포트로: 서비스 바인딩이 아니면 웹은 API를 못 부른다
  launch('web', join(ROOT, 'apps/web'), ['--ip', '127.0.0.1', '--port', String(WEB_PORT), '--inspector-port', String(WEB_PORT + 400), '--persist-to', join(tmp, 'state-web'), '--var', 'API_ORIGIN:http://127.0.0.1:9', '--var', `APP_URL:${WEB}`], {}, logs.web);
  await waitFor(`${WEB}/explore`, 'web Worker');

  // ── 1. 서비스 바인딩
  section = '1';
  console.log('\n1. 웹 Worker → API Worker (서비스 바인딩, API_ORIGIN은 막힌 포트)');
  const page = await fetch(`${WEB}/explore`); const html = await page.text();
  ok('화면(SSR)이 뜬다 — 로더가 바인딩으로 API를 읽는다', page.status === 200 && html.includes('<html'), `${page.status}, ${html.length} bytes`);
  const viaWeb = await fetch(`${WEB}/api/load/home`);
  ok('/api 요청을 바인딩으로 넘긴다', viaWeb.status === 200, `${viaWeb.status} ${(await viaWeb.text()).slice(0, 60)}`);
  ok('웹 Worker의 응답에 보안 헤더', !!viaWeb.headers.get('x-content-type-options'));

  // ── 2. 계정 · 작품 · 작은 파일
  section = '2';
  console.log('\n2. 가입 · 로그인 · 작품 · 사진 (웹 → API → Postgres · R2)');
  const email = `cf-${hex(4)}@example.com`; const pw = 'password1';
  const me = new Client(WEB, { 'cf-connecting-ip': '203.0.113.7' });
  const su = new FormData(); su.set('name', 'CF Check'); su.set('email', email); su.set('password', pw); su.set('agree', 'on');
  const s1 = await me.rpc('auth', 'signup', undefined, su);
  ok('가입 → 세션 쿠키', s1.redirect?.startsWith('/welcome') && me.jar.has('lefa_session'), JSON.stringify(s1).slice(0, 80));
  await me.rpc('auth', 'logout'); ok('로그아웃 → 쿠키 지워짐', !me.jar.has('lefa_session'));
  const li = new FormData(); li.set('email', email); li.set('password', pw);
  const l1 = await me.rpc('auth', 'login', undefined, li);
  ok('로그인 → 세션 쿠키', !!l1.redirect && me.jar.has('lefa_session'), JSON.stringify(l1).slice(0, 80));
  const cf = new FormData(); cf.set('title', 'CF check build'); cf.set('kind', 'buildable');
  const cp = await me.rpc('studio', 'createProject', undefined, cf);
  const pid = /projects\/([0-9a-f-]{36})/.exec(cp.redirect ?? '')?.[1];
  ok('작품 만들기', !!pid, cp.redirect);
  const pf = new FormData(); pf.append('photos', new File([png], 'a.png', { type: 'image/png' })); pf.set('cover', 'on');
  const ap = await me.rpc('studio', 'addProjectPhotos', pid, pf);
  ok('사진 올리기 (작은 파일, 요청 하나)', ap.data?.ok === true, JSON.stringify(ap.data));
  const [m] = await sql`select id, storage_key, bytes from media where owner_id = (select id from users where email = ${email}) and kind = 'image'`;
  ok('R2에 객체가 생겼다', (await r2List('media/')).some((o) => o.key === m.storage_key && o.size === png.length), m.storage_key);
  const f1 = await me.fetch(`/files/${m.storage_key}`); const fb = Buffer.from(await f1.arrayBuffer());
  ok('/files 보기 (소유자) — 같은 바이트', f1.status === 200 && fb.equals(png), `${f1.status} ${fb.length} bytes ${f1.headers.get('content-type')}`);
  const f2 = await me.fetch(`/files/${m.storage_key}`, { headers: { range: 'bytes=8-15' } });
  ok('/files Range → 206 · 그 구간만', f2.status === 206 && Buffer.from(await f2.arrayBuffer()).equals(png.subarray(8, 16)), `${f2.status} ${f2.headers.get('content-range')}`);
  const anon = await fetch(`${WEB}/files/${m.storage_key}`); ok('로그인 없이는 (비공개 초안) 404', anon.status === 404, String(anon.status)); await anon.arrayBuffer();
  const rm = await me.rpc('studio', 'removeProjectPhoto', pid, m.id);
  const [{ n: still }] = await sql`select count(*)::int as n from project_media where project_id = ${pid}`;
  ok('사진 빼기 → 갤러리에서 사라진다 (파일은 다른 곳에 쓰일 수 있어 계정 삭제 · 정리가 지운다)', rm.data?.ok === true && still === 0, JSON.stringify(rm.data));

  // ── 3. 큰 업로드
  section = '3';
  console.log(`\n3. 큰 업로드 (조각, ${(BIG / MB).toFixed(1)}MB) → 액션이 받음 → 내려받기`);
  const t0 = Date.now();
  const model = ldrOf(BIG);
  const up = await me.bigUpload('big.ldr', model);
  ok(`모델 ${(BIG / MB).toFixed(1)}MB: 열기 · 조각 ${up.parts?.length}개 · 끝내기`, up.done?.status === 200 && up.parts.length === 3, `${up.done?.status} ${JSON.stringify(up.done?.body)} (${Date.now() - t0} ms)`);
  ok('끝내기 전에는 최종 객체가 없고 끝낸 뒤 R2에 한 객체 (크기 일치)', (await r2List(`uploads/`)).some((o) => o.key.endsWith(`${up.id}/file`) && o.size === BIG));
  const um = new FormData(); um.set('model', `lefa-upload:${up.id}`); um.set('label', 'v-big'); um.set('makeCurrent', 'on');
  const r = await me.rpc('studio', 'uploadModel', pid, undefined, um);
  ok('uploadModel이 참조를 파일로 받는다', r.data?.ok === true, JSON.stringify(r.data ?? r));
  const [rv] = await sql`select id, source_file_key, source_file_name from revisions where project_id = ${pid}`;
  const src = (await r2List('sources/')).find((o) => o.key === rv?.source_file_key);
  ok('원본이 sources/ 아래 R2에 같은 크기로', src?.size === BIG, `${rv?.source_file_key} ${src?.size}`);
  await sleep(300);
  ok('쓴 업로드 폴더는 지워졌다', !(await r2List(`uploads/`)).some((o) => o.key.includes(up.id)));
  const [job] = await sql`select id, status from jobs where kind = 'convert_revision' and payload->>'revisionId' = ${rv.id}`;
  ok('변환 작업이 jobs 표에', job?.status === 'queued', job?.id);
  // 변환이 끝난 것으로 표시하면 (변환 컨테이너가 하는 일을 대신) 원본 내려받기가 돈다
  await sql`update revisions set status = 'ready', package_key = ${`packages/${pid}/1`}, part_count = 1, progress = ${sql.json({ stage: 'publish', pct: 100, at: new Date().toISOString() })}, capabilities = ${sql.json({ view3d: true, partSelection: true, poses: false, steps: true })} where id = ${rv.id}`;
  await sql`update projects set current_revision_id = ${rv.id} where id = ${pid}`;
  const dl = await me.fetch(`/api/projects/${pid}/model-file`); const dlb = Buffer.from(await dl.arrayBuffer());
  ok('원본 내려받기 → 같은 바이트', dl.status === 200 && dlb.length === BIG && sha(dlb) === sha(model), `${dl.status} ${dlb.length} bytes`);

  const pdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), randomBytes(BIG - 9)]);
  const upPdf = await me.bigUpload('guide.pdf', pdf, {}, 'application/pdf');
  const fp = new FormData(); fp.set('pdf', `lefa-upload:${upPdf.id}`);
  const ip = await me.rpc('studio', 'uploadInstructions', pid, fp);
  ok(`설명서 PDF ${(BIG / MB).toFixed(1)}MB (조각 ${upPdf.parts?.length}개) 받음`, ip.data?.ok === true, JSON.stringify(ip.data));
  const pdl = await me.fetch(`/api/projects/${pid}/instructions?v=${encodeURIComponent((await sql`select number from revisions where id = ${rv.id}`)[0].number)}`); const pdb = Buffer.from(await pdl.arrayBuffer());
  ok('설명서 보기 → 같은 바이트', pdl.status === 200 && pdb.length === pdf.length && sha(pdb) === sha(pdf), `${pdl.status} ${pdb.length} bytes`);

  const imp = await me.rpc('imports', 'createImport', 'instagram', 'CF archive');
  const zip = Buffer.from(zipSync({ 'big.bin': new Uint8Array(randomBytes(BIG)) }, { level: 0 }));
  const upZip = await me.bigUpload('ig.zip', zip, { purpose: 'import-archive', importId: imp.data?.id });
  const [ij] = await sql`select stats from import_jobs where id = ${imp.data?.id}`;
  const ikey = ij?.stats?.archives?.[0];
  ok(`가져오기 압축 ${(zip.length / MB).toFixed(1)}MB가 가져오기 자리(imports/…)로 곧장`, upZip.done?.status === 200 && /^imports\/[0-9a-f-]{36}\/archive-[0-9a-f]{8}\.zip$/.test(ikey ?? '') && (await r2List('imports/')).some((o) => o.key === ikey && o.size === zip.length), `${upZip.done?.status} ${ikey}`);

  // ── 4. 검사
  section = '4';
  console.log('\n4. 큰 업로드의 검사');
  const other = new Client(WEB, { 'cf-connecting-ip': '203.0.113.8' });
  const su2 = new FormData(); su2.set('name', 'Other'); su2.set('email', `cf-${hex(4)}@example.com`); su2.set('password', pw); su2.set('agree', 'on');
  await other.rpc('auth', 'signup', undefined, su2);
  const anonClient = new Client(WEB);
  ok('로그인 없이 열 수 없다 (401)', (await anonClient.json('POST', '/api/uploads', { name: 'a.ldr', size: 5 })).status === 401);
  ok('x-lefa-rpc 없이는 (403)', (await fetch(`${WEB}/api/uploads`, { method: 'POST', body: '{}' })).status === 403);
  ok('모르는 종류 (415) · 한도 초과 (413)', (await me.json('POST', '/api/uploads', { name: 'a.exe', size: 5 })).status === 415 && (await me.json('POST', '/api/uploads', { name: 'a.ldr', size: 65 * MB })).status === 413);
  const s = await me.json('POST', '/api/uploads', { name: 'check.ldr', type: '', size: 8 * MB + 10 });
  const badLen = await me.fetch(`/api/uploads/${s.body.id}/parts/1`, { method: 'PUT', body: new Uint8Array(100), headers: { 'x-lefa-rpc': '1' } });
  ok('조각 길이가 정해진 값이 아니면 거절 (400)', badLen.status === 400, String(badLen.status)); await badLen.text();
  const good = await me.fetch(`/api/uploads/${s.body.id}/parts/2`, { method: 'PUT', body: new Uint8Array(10), headers: { 'x-lefa-rpc': '1' } });
  ok('마지막 조각은 남는 만큼 (10바이트) 받는다', good.status === 200, String(good.status)); const goodEtag = (await good.json()).etag;
  ok('남은 조각이 빠진 채로는 끝낼 수 없다 (400)', (await me.json('POST', `/api/uploads/${s.body.id}/complete`, { parts: [{ partNumber: 2, etag: goodEtag }] })).status === 400);
  const foreign = await other.fetch(`/api/uploads/${s.body.id}/parts/1`, { method: 'PUT', body: new Uint8Array(8 * MB), headers: { 'x-lefa-rpc': '1' } });
  ok('남의 업로드에는 조각을 올릴 수 없다 (404)', foreign.status === 404, String(foreign.status)); await foreign.text();
  const upFake = await me.bigUpload('fake.io', Buffer.from('not a zip at all'));
  ok('ZIP이어야 하는 이름인데 앞 바이트가 ZIP이 아니면 끝내기에서 거절하고 R2에 남기지 않는다', upFake.done?.status === 400 && upFake.done.body.code === 'bad_content' && !(await r2List('uploads/')).some((o) => o.key.includes(upFake.start.body.id)), JSON.stringify(upFake.done?.body));
  const theirs = new FormData(); theirs.set('pdf', `lefa-upload:${(await me.bigUpload('mine.pdf', Buffer.from('%PDF-1.4\n%x'))).id}`);
  const [pOther] = [await other.rpc('studio', 'createProject', undefined, (() => { const f = new FormData(); f.set('title', 'Other build'); return f; })())];
  const opid = /projects\/([0-9a-f-]{36})/.exec(pOther.redirect ?? '')?.[1];
  const steal = await other.rpc('studio', 'uploadInstructions', opid, theirs);
  ok('남의 참조를 액션에 써도 파일이 되지 않는다', steal.data?.error === 'Choose a PDF file.', JSON.stringify(steal.data));

  // ── 5. 끝나지 않은 업로드 정리
  section = '5';
  console.log('\n5. 끝나지 않은 업로드 정리 (Cron 처리기, 나이 1초)');
  const open = await me.json('POST', '/api/uploads', { name: 'open.ldr', size: 5 });
  await me.fetch(`/api/uploads/${open.body.id}/parts/1`, { method: 'PUT', body: new Uint8Array(5), headers: { 'x-lefa-rpc': '1' } }).then((x) => x.text());
  const unused = await me.bigUpload('unused.ldr', ldrOf(100));
  const before = (await r2List('uploads/')).length;
  await sleep(1500);
  const cron = await fetch(`${API}/cdn-cgi/handler/scheduled?cron=${encodeURIComponent('17 * * * *')}`);
  await cron.text(); await sleep(1500);
  const left = await r2List('uploads/');
  ok(`Cron이 uploads/를 치웠다 (전 ${before}개 → 후 ${left.length}개)`, cron.status === 200 && left.length === 0, `${cron.status}`);
  ok('치운 업로드는 이을 수 없다 (404)', (await me.fetch(`/api/uploads/${open.body.id}/parts/1`, { method: 'PUT', body: new Uint8Array(5), headers: { 'x-lefa-rpc': '1' } }).then(async (x) => { await x.text(); return x.status; })) === 404);
  void unused;

  // ── 6. 지우기 · 데이터 내려받기 · Queue
  section = '6';
  console.log('\n6. 작품 지우기 · 데이터 내려받기 요청 · Queue');
  const del = await me.rpc('studio', 'deleteProject', pid);
  const [gone] = await sql`select count(*)::int as n from projects where id = ${pid}`;
  ok('작품 지우기', del.redirect?.startsWith('/studio/projects') && gone.n === 0, JSON.stringify(del).slice(0, 80));
  const ex = await me.rpc('settings', 'requestDataExport');
  ok('데이터 내려받기 요청 접수', ex.data?.ok === true, JSON.stringify(ex.data));
  const [row] = await sql`select j.id, j.status, j.payload from jobs j where j.kind = 'data_export' and j.payload->>'exportId' in (select id::text from data_exports where user_id = (select id from users where email = ${email})) order by j.created_at desc limit 1`;
  ok('jobs 표에 data_export 작업 (queued)', row?.status === 'queued', row?.id);
  await sleep(1500);
  const apiLog = readFileSync(logs.api, 'utf8');
  ok('Queue lefa-jobs에 { jobId }가 들어갔다 (소비자 probe가 받았다)', !!row && apiLog.includes(`[queue-probe] {"jobId":"${row.id}"}`));
  const conv = await sql`select id from jobs where id = ${job.id}`;
  ok('변환 작업(모델 올릴 때)도 같은 큐로 갔다', apiLog.includes(`[queue-probe] {"jobId":"${conv[0].id}"}`));
  // 되돌릴 수 없는 큰 일은 마지막: 계정 삭제가 R2의 내 파일도 지우는지
  const [{ id: uid }] = await sql`select id from users where email = ${email}`;
  const keep = new FormData(); keep.append('photos', new File([png], 'b.png', { type: 'image/png' }));
  const proj2 = new FormData(); proj2.set('title', 'To be deleted with the account');
  const cp2 = await me.rpc('studio', 'createProject', undefined, proj2);
  await me.rpc('studio', 'addProjectPhotos', /projects\/([0-9a-f-]{36})/.exec(cp2.redirect ?? '')?.[1], keep);
  // 지운 작품(deleteProject)의 sources/<작품>/은 DB 행이 없어져 계정 삭제가 모른다 — 워커 정리(sweep 2번)가 치우는 것이라 여기서는 센 대상에서 뺀다
  const mine = async () => (await r2List('')).filter((o) => !o.key.startsWith(`sources/${pid}/`) && (o.key.startsWith(`media/${uid}/`) || o.key.startsWith('sources/') || o.key.startsWith('imports/') || o.key.startsWith(`uploads/${uid}/`))).length;
  const filesBefore = await mine();
  const dacct = await me.rpc('settings', 'deleteMyAccount', pw, true);
  const [u] = await sql`select deleted_at from users where id = ${uid}`;
  const filesAfter = await mine();
  ok(`계정 삭제 → 계정은 비워지고 R2의 내 파일(사진 · 원본 · 가져오기 압축)이 모두 지워진다 (${filesBefore}개 → ${filesAfter}개)`, !!u?.deleted_at && filesBefore > 0 && filesAfter === 0, JSON.stringify(dacct.data ?? dacct).slice(0, 100));

  // ── 7. 접속자 IP
  section = '7';
  console.log('\n7. 접속자 IP');
  const forged = new Client(WEB, { 'cf-connecting-ip': '203.0.113.99', 'x-forwarded-for': '6.6.6.6, 5.5.5.5', 'x-real-ip': '4.4.4.4', forwarded: 'for=3.3.3.3', 'true-client-ip': '2.2.2.2' });
  const su3 = new FormData(); su3.set('name', 'IP'); su3.set('email', `cf-${hex(4)}@example.com`); su3.set('password', pw); su3.set('agree', 'on');
  await forged.rpc('auth', 'signup', undefined, su3);
  const keys = (await sql`select key from rate_hits where key like 'signup:%' and at > now() - interval '5 minutes'`).map((x) => x.key);
  ok('API가 센 IP는 웹 진입점이 정한 값 하나 (cf-connecting-ip)', keys.includes('signup:203.0.113.99'), keys.join(', '));
  ok('위조한 x-forwarded-for · x-real-ip · forwarded · true-client-ip는 어디에도 없다', !keys.some((k) => /6\.6\.6\.6|5\.5\.5\.5|4\.4\.4\.4|3\.3\.3\.3|2\.2\.2\.2/.test(k)));
  const noCf = new Client(WEB, { 'x-forwarded-for': '6.6.6.6' });
  const su4 = new FormData(); su4.set('name', 'IP2'); su4.set('email', `cf-${hex(4)}@example.com`); su4.set('password', pw); su4.set('agree', 'on');
  await noCf.rpc('auth', 'signup', undefined, su4);
  const keys2 = (await sql`select key from rate_hits where key like 'signup:%' and at > now() - interval '5 minutes'`).map((x) => x.key);
  ok('엣지가 붙이는 cf-connecting-ip가 없으면 위조한 x-forwarded-for를 믿지 않는다', !keys2.includes('signup:6.6.6.6'), keys2.filter((k) => !keys.includes(k)).join(', '));

  // 익명 피드백의 하루 한도는 IP마다 (IP가 API까지 안 가면 로그인 안 한 모두가 한도 하나를 같이 쓴다)
  const anonSend = (from) => { const f = new FormData(); f.set('description', `CF anon ${hex(4)}`); f.set('page', '/explore'); return new Client(WEB, { 'cf-connecting-ip': from }).rpc('user-feedback', 'sendUserFeedback', f); };
  await sql`delete from rate_hits where key like 'feedback-anon:%'`;
  const fromA = []; for (let i = 0; i < 6; i++) fromA.push((await anonSend('203.0.113.21')).data);
  const fromB = (await anonSend('203.0.113.22')).data;
  const [{ n: buckets }] = await sql`select count(distinct key)::int as n from rate_hits where key like 'feedback-anon:%'`;
  ok('익명 피드백 한도는 방문자 IP마다 따로 (한 IP가 다 써도 다른 IP는 보낸다)', fromA.slice(0, 5).every((r) => r?.ok) && fromA[5]?.code === 'daily_limit' && fromB?.ok === true && buckets === 2, `A ${fromA.map((r) => (r?.ok ? 'ok' : r?.code ?? r?.error)).join(',')} · B ${fromB?.ok ? 'ok' : JSON.stringify(fromB)} · keys ${buckets}`);
}

let failed = false;
try { await main(); } catch (e) { failed = true; console.error(`\nFAILED to run: ${e.stack ?? e}`); }
finally {
  await sql.end({ timeout: 3 }).catch(() => {});
  stopAll(); await sleep(800);
  const bad = results.filter((r) => !r.ok);
  console.log(`\n${results.length - bad.length}/${results.length} checks passed${bad.length ? `; failed: ${bad.map((b) => b.name).join(' | ')}` : ''}`);
  if (!KEEP) rmSync(tmp, { recursive: true, force: true }); else console.log(`kept ${tmp}`);
  process.exit(failed || bad.length ? 1 : 0);
}
