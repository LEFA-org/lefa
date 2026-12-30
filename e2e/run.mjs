// E2E 시나리오를 순서대로 돌린다. 앞 시나리오가 만든 상태(가입한 계정 · 페이지)를 뒤 시나리오가 이어 쓴다.
//   node e2e/run.mjs [--only <이름 일부 또는 태그>[,<또 하나>…]] [--bail [N]]   (BASE_URL · E2E_MODEL · E2E_KEEP · E2E_ARTIFACTS)
// E2E_GPU=1: 새 헤드리스(channel 'chromium', 언어는 en-US로 고정)로 띄워 WebGL을 실제 GPU(Mac은 ANGLE Metal)로 그린다 — 기본(headless-shell)은 CPU(SwiftShader)라 3D가 프레임당 수백 ms. 픽셀이 아주 조금 달라 정확한 픽셀 단언은 깨질 수 있다.
// 실패하면 그 순간의 화면을 E2E_ARTIFACTS(기본 .e2e-artifacts)에 남긴다.
// --bail [N]: N번째 실패(기본 1)에서 멈추고 나머지는 건너뛴다. 실패는 30초씩 기다리다 나므로, 앞이 깨졌을 때 뒤를 다 기다리지 않는다.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { expect, expectCount, ready } from './lib.mjs';
import { ORDER, NEEDS } from './plan.mjs';

const base = process.env.BASE_URL ?? 'http://localhost:3000';
const model = process.env.E2E_MODEL ?? join(homedir(), 'ldraw/models/car.ldr');
const artifacts = process.env.E2E_ARTIFACTS ?? '.e2e-artifacts';
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
const bailAt = process.argv.indexOf('--bail');
const bail = bailAt < 0 ? 0 : Math.max(1, Number.parseInt(process.argv[bailAt + 1], 10) || 1);
const cleanup = (...args) => execFileSync('pnpm', ['-s', '--filter', '@lefa/worker', 'e2e:cleanup', ...args], { stdio: 'inherit' });

const started = new Date().toISOString();
cleanup(); // 지난번에 중간에 멈춘 실행이 남긴 것

const gpu = process.env.E2E_GPU === '1';
const b = await chromium.launch(gpu ? { channel: 'chromium' } : {});
// 휴대폰 편집기의 "컴퓨터에서 쓰기 좋아요" 모달(StudioPhoneNotice)은 E2E에서는 이미 닫은 것으로 시작한다 — 안 그러면 휴대폰 시나리오 수십 개가 모달에 가려진다.
// 그 모달을 보는 시나리오(73)만 newContext({ showPhoneNotice: true })로 켠다
const newContext = b.newContext.bind(b);
b.newContext = async ({ showPhoneNotice, ...opts } = {}) => {
  // 새 헤드리스는 시스템 언어(ko-KR)를 Accept-Language로 보내 화면이 한국어가 된다 — 기본(headless-shell)처럼 영어로 시작한다
  const c = await newContext(gpu ? { locale: 'en-US', ...opts } : opts);
  if (!showPhoneNotice) await c.addInitScript(() => { try { localStorage.setItem('lefa.studioPhoneNotice.v1', String(Date.now())); } catch { /* 저장소를 못 쓰는 시나리오(73)는 저장 없이 */ } });
  return c;
};
const p = ready(await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage());
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
// 어느 주소가 실패했는지도 남긴다 ("Failed to load resource"만으로는 찾을 수 없다 — 149의 revoke된 blob URL)
p.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource: the server responded with a status of 40[34]/.test(m.text()) && errors.push(`${m.text().slice(0, 200)}${m.location().url ? ` @ ${m.location().url.slice(0, 160)}` : ''}`));
mkdirSync(artifacts, { recursive: true }); // 시나리오가 실패 전에도 여기에 파일을 쓴다 (25의 v2 모델)
// errors: 시나리오가 일부러 낸 오류를 그 시나리오 안에서만 걸러낼 때 쓴다 (28)
const ctx = { p, b, base, model, email: `e2e-${Date.now()}@lefa.local`, ready, expect, expectCount, artifacts, state: {}, errors };

// CBT에서는 초대받지 않은 가입이 안 돼, 늘 돌리던 가입 시나리오를 뺀다
const wanted = new Set(process.env.SERVICE_PHASE === 'CBT' ? [] : ['03-signup', '04-handle']);
if (only) {
  const add = (f) => { if (wanted.has(f) && !['03-signup', '04-handle'].includes(f)) return; wanted.add(f); for (const d of NEEDS[f] ?? []) add(d); };
  // 시나리오 파일 이름과 정확히 같은 토큰은 그것만 고른다 (병렬 실행이 이름을 그대로 넘긴다 — '50-portfolio'가 '150-…'에 걸리지 않게)
  const hit = (f, sc, o) => (ORDER.includes(o) ? f === o : f.includes(o) || sc.name.includes(o) || sc.tags.includes(o));
  for (const f of ORDER) { const sc = (await import(`./scenarios/${f}.mjs`)).default; if (only.split(',').some((o) => hit(f, sc, o))) add(f); }
}
const results = []; let failed = 0;
// 시나리오가 끝나는 대로 한 줄씩 바로 보인다 (끝까지 기다리지 않고 진행과 실패를 본다). 마지막에 요약을 다시 한 번 낸다
const total = ORDER.filter((f) => !only || wanted.has(f)).length; let done = 0;
const record = (line) => { results.push(line); console.log(`[${++done}/${total}] ${line}`); };
// E2E_TIMINGS=<파일>: 시나리오마다 걸린 시간을 { 파일이름: { ms, ok } }로 남긴다 (병렬 실행이 나눌 때 쓴다). 중간에 죽어도 남도록 끝날 때마다 쓴다
const timings = {};
const noteTime = (file, t, ok) => { timings[file] = { ms: Date.now() - t, ok }; if (process.env.E2E_TIMINGS) writeFileSync(process.env.E2E_TIMINGS, JSON.stringify(timings)); };
for (const file of ORDER) {
  const sc = (await import(`./scenarios/${file}.mjs`)).default;
  if (only && !wanted.has(file)) continue;
  // 앞 시나리오가 화면 언어를 바꿔 놓고(120은 ko → ja) 끝나도, 뒤 시나리오는 기본 언어(영어)에서 시작한다. 실패로 끝난 시나리오도 마찬가지
  await p.context().clearCookies({ name: 'lefa_lang' });
  const t = Date.now();
  try { await sc.run(ctx); record(`✓ ${sc.name} (${Date.now() - t}ms)`); noteTime(file, t, true); }
  catch (e) {
    failed++; noteTime(file, t, false);
    const at = e.stack?.split('\n').find((l) => l.includes('/scenarios/'))?.match(/scenarios\/([^:]+:\d+)/)?.[1];
    record(`✗ ${sc.name}: ${e.message.split('\n')[0]}${at ? ` (${at})` : ''} [${Date.now() - t}ms]`); // 실패도 얼마나 붙잡았는지 보인다 (30초 · 5분 대기를 찾는다)
    // 첫 줄만으로는 무엇이 깨졌는지 모를 때가 많다 (목록 · 겹친 요소 같은 상세가 뒤에 온다)
    const more = e.message.split('\n').slice(1, 60).filter((l) => l.trim()); if (more.length) console.log(more.map((l) => `      ${l.slice(0, 300)}`).join('\n'));
    try { mkdirSync(artifacts, { recursive: true }); await p.screenshot({ path: join(artifacts, `${file}.png`), fullPage: true }); } catch { /* 화면이 없을 수도 */ }
    if (bail && failed >= bail) {
      const line = `… stopped after ${failed} failed (--bail ${bail}); ${total - done} not run`;
      results.push(line); console.log(line);
      break;
    }
  }
}
if (errors.length) { failed++; results.push(`✗ no page errors: ${errors.length}: ${[...new Set(errors)].slice(0, 3).join(' | ')}`); } else results.push('✓ no page errors');
await b.close();
if (process.env.E2E_KEEP !== '1') cleanup('--since', started);
console.log(results.join('\n'));
console.log(failed ? `\n${failed} failed${failed ? ` — screenshots in ${artifacts}/` : ''}` : '\nall passed');
process.exit(failed ? 1 : 0);
