// 전체 E2E를 N개의 격리 인스턴스로 나눠 한꺼번에 돈다. 시나리오를 시간(e2e/timings.json)에 맞춰 고르게 나누고,
// 인스턴스마다 전용 DB · 포트 · 저장소 · 스크린샷 폴더를 따로 준다 (서로 아무것도 나누지 않는다).
//   pnpm e2e:parallel [--shards N] [--only a,b,c] [--bail N] [--plan] [--update-timings] [--drop] [--port-base 3400]
//   --only a,b,c       시나리오 파일 이름(정확히)으로 일부만 나눠 돈다
//   --plan             나누기만 보여 주고 돌리지 않는다
//   --bail N           인스턴스마다 N번째 실패에서 멈춘다 (인스턴스끼리는 서로 모른다)
//   --update-timings   끝나고 통과한 시나리오의 시간을 e2e/timings.json에 다시 쓴다
//   --drop             끝나고 임시 DB(lefa_e2e_<tag>1…)를 지운다 (안 지우면 다음 실행이 마이그레이션을 건너뛰어 조금 빠르다)
// 앞 시나리오가 만든 상태를 선언 없이 쓰는 시나리오는 나눈 뒤 깨질 수 있다. 직렬 결과와 다르면 그 시나리오를 NEEDS에 적는다 (e2e/plan.mjs).
import { execFileSync, spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ORDER, NEEDS } from '../e2e/plan.mjs';

const root = new URL('..', import.meta.url).pathname;
const arg = (name) => { const i = process.argv.indexOf(name); return i < 0 ? null : (process.argv[i + 1]?.startsWith('--') ? '' : process.argv[i + 1] ?? ''); };
const has = (name) => process.argv.includes(name);
const shardCount = Math.max(1, Number.parseInt(arg('--shards') ?? '', 10) || 3);
const bail = has('--bail') ? Math.max(1, Number.parseInt(arg('--bail') ?? '', 10) || 1) : 0;
// E2E_PARALLEL_TAG: 임시 DB · 저장소 · 스크린샷 이름의 접두어 (기본 p → lefa_e2e_p1…). 다른 에이전트의 병렬 실행과 이름이 겹치지 않게 (예: s8 → lefa_e2e_s81…)
const tag = process.env.E2E_PARALLEL_TAG || 'p';
const portBase = Number.parseInt(arg('--port-base') ?? '', 10) || 3400; // API 3401… · 웹 3501… (개발 3000/3100 · 프리뷰 3930/3110~ · 격리 3201/3301과 겹치지 않는다)

// 1. 나누기 -------------------------------------------------------------------------------------------------------
const BASE = ['03-signup', '04-handle']; // run.mjs가 --only와 상관없이 늘 먼저 돈다
const timingsFile = join(root, 'e2e/timings.json');
const known = existsSync(timingsFile) ? JSON.parse(readFileSync(timingsFile, 'utf8')) : {};
const DEFAULT_SECONDS = 20; // 잰 적 없는 시나리오는 무거운 쪽(Media Lab)이 많아 넉넉히 잡는다
const secs = (f) => known[f] ?? DEFAULT_SECONDS;
const closure = (f) => { const out = new Set(BASE); const walk = (x) => { for (const d of NEEDS[x] ?? []) if (!out.has(d)) { out.add(d); walk(d); } }; walk(f); out.delete(f); return out; };

// --only a,b,c: 시나리오 파일 이름(정확히)으로 일부만 나눠 돈다. 앞 시나리오는 run.mjs가 알아서 붙인다
const onlyNames = has('--only') ? (arg('--only') ?? '').split(',').filter(Boolean) : null;
const unknownNames = (onlyNames ?? []).filter((f) => !ORDER.includes(f));
if (unknownNames.length) { console.error(`--only: 없는 시나리오 ${unknownNames.join(', ')}`); process.exit(1); }
const planned = ORDER.filter((f) => !onlyNames || onlyNames.includes(f));
const shards = Array.from({ length: shardCount }, () => ({ owned: [], have: new Set(BASE), load: BASE.reduce((a, f) => a + secs(f), 0) }));
// 오래 걸리는 것부터, 그것을 넣었을 때(자기가 기대는 시나리오를 그 인스턴스가 아직 안 돌렸다면 그 시간까지) 가장 덜 찬 인스턴스에 넣는다
for (const f of planned.filter((x) => !BASE.includes(x)).sort((a, b) => secs(b) - secs(a) || ORDER.indexOf(a) - ORDER.indexOf(b))) {
  const cost = (s) => secs(f) + [...closure(f)].filter((d) => !s.have.has(d)).reduce((a, d) => a + secs(d), 0);
  const s = shards.reduce((best, x) => (x.load + cost(x) < best.load + cost(best) ? x : best));
  s.load += cost(s); s.owned.push(f); s.have.add(f); for (const d of closure(f)) s.have.add(d);
}
for (const s of shards) s.owned.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
const serialSeconds = planned.reduce((a, f) => a + secs(f), 0);
const fmt = (s) => `${Math.floor(s / 60)}분 ${String(Math.round(s % 60)).padStart(2, '0')}초`;
console.log(`시나리오 ${planned.length}개 · 잰 기록 ${planned.filter((f) => f in known).length}개 · 직렬이면 약 ${fmt(serialSeconds)}(기록 합계)`);
shards.forEach((s, i) => console.log(`  p${i + 1}: 시나리오 ${s.owned.length}개 · 앞 시나리오 포함 예상 ${fmt(s.load)}`));
console.log(`  예상 가장 긴 인스턴스 ${fmt(Math.max(...shards.map((s) => s.load)))} (기록이 없는 시나리오는 ${DEFAULT_SECONDS}초로 어림)`);
if (has('--plan')) process.exit(0);

// 2. 돌리기 -------------------------------------------------------------------------------------------------------
const env = { ...process.env };
if (existsSync(`${root}.env`)) for (const l of readFileSync(`${root}.env`, 'utf8').split('\n')) { const m = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(l); if (m && env[m[1]] === undefined) env[m[1]] = m[2].replace(/^['"]|['"]$/g, ''); }
const tmp = mkdtempSync(join(tmpdir(), 'lefa-e2e-par-'));
const started = Date.now();
const lines = shards.map(() => []); const fails = shards.map(() => []);
const children = shards.map((s, i) => {
  const n = i + 1;
  mkdirSync(join(root, `.storage-e2e/${tag}${n}`), { recursive: true });
  const childEnv = { ...env, E2E_DB_NAME: `lefa_e2e_${tag}${n}`, E2E_API_PORT: String(portBase + n), E2E_WEB_PORT: String(portBase + 100 + n),
    E2E_STORAGE_DIR: `.storage-e2e/${tag}${n}`, E2E_ARTIFACTS: `.e2e-artifacts/${tag}${n}`, E2E_TIMINGS: join(tmp, `p${n}.json`) };
  const args = ['scripts/e2e-isolated.mjs', '--only', s.owned.join(','), ...(bail ? ['--bail', String(bail)] : [])];
  return new Promise((resolve) => setTimeout(() => { // 한꺼번에 뜨면 시작이 서로를 느리게 한다 — 조금씩 어긋나게 시작한다
    const c = spawn('node', args, { cwd: root, env: childEnv, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    s.child = c; let buf = ''; let cur = null; // cur: 방금 난 실패 (뒤따르는 들여쓴 줄이 그 상세다)
    rmSync(join(root, `.e2e-artifacts/${tag}${n}`), { recursive: true, force: true }); // 지난 실행의 실패 화면이 이번 것처럼 보이지 않게 비운다
    mkdirSync(join(root, `.e2e-artifacts/${tag}${n}`), { recursive: true });
    const log = createWriteStream(join(root, `.e2e-artifacts/${tag}${n}/run.log`)); // 인스턴스 전체 출력은 여기 남는다
    const feed = (d) => { buf += d; let k; while ((k = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, k); buf = buf.slice(k + 1); lines[i].push(l); log.write(`${l}\n`);
      if (/^\[\d+\/\d+\] ✗/.test(l)) { cur = { text: l.replace(/^\[\d+\/\d+\] /, '').slice(0, 500), details: [] }; fails[i].push(cur); }
      else if (/^ {6}/.test(l) && cur) cur.details.push(l.trim().slice(0, 200));
      else if (/^\[\d+\/\d+\]/.test(l)) cur = null;
      if (/^\[\d+\/\d+\] [✓✗]|^… stopped|failed|all passed/.test(l)) console.log(`[p${n}] ${l.slice(0, 220)}`); } };
    c.stdout.on('data', feed); c.stderr.on('data', feed);
    c.on('close', (code) => resolve({ n, code }));
  }, i * 4000));
});
const stop = () => { for (const s of shards) { try { process.kill(-s.child.pid, 'SIGTERM'); } catch { /* 아직 안 떴거나 이미 끝남 */ } } };
process.on('SIGINT', () => { stop(); process.exit(130); });

const exits = await Promise.all(children);
const wall = (Date.now() - started) / 1000;

// 3. 모으기 -------------------------------------------------------------------------------------------------------
const merged = {}; let summed = 0; const failed = new Map(); // 실패 내용 → 어느 인스턴스들에서 났는지
shards.forEach((s, i) => {
  const f = join(tmp, `p${i + 1}.json`);
  if (existsSync(f)) { const t = JSON.parse(readFileSync(f, 'utf8')); for (const [k, v] of Object.entries(t)) { summed += v.ms / 1000; if (v.ok) merged[k] = Math.round(v.ms / 100) / 10; } }
  for (const f of fails[i]) { const e = failed.get(f.text) ?? { who: [], details: f.details }; e.who.push(`p${i + 1}`); failed.set(f.text, e); }
});
const pass = Object.keys(merged).length;
console.log(`\n== 병렬 결과 (${shardCount}개 인스턴스) ==`);
console.log(`걸린 시간 ${fmt(wall)} · 인스턴스들이 시나리오에 쓴 시간 합계 ${fmt(summed)} · 직렬 기록 합계 ${fmt(serialSeconds)}`);
console.log(`통과 기록 ${pass}개 · 실패 ${failed.size}개 (앞 시나리오로 여러 인스턴스에서 돈 것은 한 줄로 묶음)`);
for (const [l, e] of failed) { console.log(`${l}  [${e.who.join(',')}]`); for (const d of e.details.slice(0, 12)) console.log(`      ${d}`); }
console.log(`인스턴스별 전체 출력: .e2e-artifacts/${tag}<N>/run.log · 실패 화면: .e2e-artifacts/${tag}<N>/<시나리오>.png`);
for (const e of exits) if (e.code !== 0 && !failed.size) console.log(`[p${e.n}] 비정상 종료 (exit ${e.code})`);

if (has('--update-timings')) {
  const next = { ...known, ...merged };
  writeFileSync(timingsFile, `{\n${ORDER.filter((f) => f in next).map((f) => ` ${JSON.stringify(f)}: ${next[f]}`).join(',\n')}\n}\n`);
  console.log(`e2e/timings.json 갱신 (통과 ${pass}개)`);
}
if (has('--drop')) {
  const admin = new URL(env.DATABASE_URL); admin.pathname = '/postgres';
  for (let n = 1; n <= shardCount; n++) { try { execFileSync('psql', [admin.toString(), '-c', `drop database if exists lefa_e2e_${tag}${n}`], { stdio: 'ignore' }); } catch { console.log(`lefa_e2e_${tag}${n} 지우지 못함`); } }
}
process.exit(exits.every((e) => e.code === 0) ? 0 : 1);
