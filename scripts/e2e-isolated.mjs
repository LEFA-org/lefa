// E2E를 개발 환경과 떨어뜨려 돌린다: 전용 DB(lefa_e2e) · 저장소(.storage-e2e) · 포트(API 3201 · 웹 3301).
// 여럿이 함께 돌릴 때는 E2E_DB_NAME(lefa_e2e_<이름>) · E2E_API_PORT · E2E_WEB_PORT · E2E_STORAGE_DIR(기본 .storage-e2e — 메일함 outbox.log도 여기 있다)을 따로 준다.
// 전체를 나눠 한꺼번에 돌리려면 pnpm e2e:parallel (scripts/e2e-parallel.mjs).
// 매번 마이그레이션 + 시드로 같은 데이터에서 시작한다 (E2E_REUSE=1이면 시드를 건너뛴다).
//   pnpm e2e:isolated [--only <이름 일부 또는 태그>]
//   E2E_ACCEPTANCE_FULL=1 — 아직 합치지 않은 기능(모델 올리기 · 음원 · 동영상 장면 · 움직임 줄이기)의 최종 수용 시나리오(84-w1e-acceptance)도 돈다. 값은 그대로 run.mjs로 넘어간다
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const root = new URL('..', import.meta.url).pathname;
const env = { ...process.env };
if (existsSync(`${root}.env`)) for (const l of readFileSync(`${root}.env`, 'utf8').split('\n')) { const m = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(l); if (m && env[m[1]] === undefined) env[m[1]] = m[2].replace(/^['"]|['"]$/g, ''); }
if (!env.DATABASE_URL) { console.error('DATABASE_URL is not set'); process.exit(1); }
const DB_NAME = env.E2E_DB_NAME ?? 'lefa_e2e';
const dbUrl = new URL(env.DATABASE_URL); dbUrl.pathname = `/${DB_NAME}`;
const E2E_DB = dbUrl.toString();
// 시드는 사용자를 비운다 — 전용 DB가 아니면 절대 돌리지 않는다
if (!/^\/lefa_e2e(_[a-z0-9]+)?$/.test(dbUrl.pathname)) throw new Error(`refusing to seed ${dbUrl.pathname}`);
const API_PORT = env.E2E_API_PORT ?? '3201', WEB_PORT = env.E2E_WEB_PORT ?? '3301';
const run = { ...env, DATABASE_URL: E2E_DB, STORAGE_DIR: env.E2E_STORAGE_DIR ?? '.storage-e2e', API_PORT, API_ORIGIN: `http://127.0.0.1:${API_PORT}`, BASE_URL: `http://localhost:${WEB_PORT}`, APP_URL: '',
  // AI 제안은 가짜 provider로 — E2E는 밖(Gemini)으로 아무것도 보내지 않는다
  AI_PROVIDER: 'fake', GEMINI_API_KEY: '',
  // 메일은 로그 파일로만 — 가입 · 재설정 시나리오가 .storage-e2e/outbox.log를 읽고, 실제 주소로는 한 통도 보내지 않는다 (개발 .env에 MAIL_PROVIDER=smtp가 있어도)
  MAIL_PROVIDER: 'log', MAIL_PASSWORD: '',
  // 가입 화면 옆 사진은 시드 작품이 있어도 자유 이용 사진으로 (결과가 늘 같다 — 38-stock-showcase)
  SHOWCASE_MIN_REAL: '999',
  // 직접 판매는 기본으로 꺼져 있지만, 남겨 둔 코드가 깨지지 않게 E2E(07 · 08)는 켜고 돈다
  COMMERCE_ENABLED: '1',
  // Litor 화면(설정의 토큰 · Open in Litor · 거절된 Sync 안내)은 기본으로 숨기지만, 그걸 다루는 시나리오(26 · 58)가 있어 E2E는 켜고 돈다.
  // 숨은 모습은 E2E_LITOR_UI=0으로 63 시나리오만 돌려 본다
  LITOR_UI_ENABLED: env.E2E_LITOR_UI === '0' ? '' : '1',
  // Media Lab v2(프로젝트 · MEDIA_LAB_V2)는 기본으로 숨기지만 E2E는 켜고 돈다 (65). 꺼진 모습은 E2E_MEDIA_V2=0으로 65 시나리오만 돌려 본다
  MEDIA_LAB_V2: env.E2E_MEDIA_V2 === '0' ? '' : '1',
  // CBT 참여 신청(CBT_APPLY_ENABLED)은 운영 기본이 꺼짐(처리방침을 고친 뒤에 켠다)이지만 E2E는 켜고 돈다 (363). 꺼진 모습(새 신청 화면 · 액션만 404)은 E2E_CBT_APPLY=0으로 363 시나리오만 돌려 본다
  CBT_APPLY_ENABLED: env.E2E_CBT_APPLY === '0' ? '' : '1',
  // 창작자 공간(CREATOR_SPACE_ENABLED)은 기본으로 꺼 두지만 E2E는 켜고 돈다. 꺼진 모습은 E2E_CREATOR_SPACE=0
  CREATOR_SPACE_ENABLED: env.E2E_CREATOR_SPACE === '0' ? '' : '1',
  // 선택형 3D 스토리(STORY_3D_ENABLED)도 E2E는 켜고 돈다. 꺼진 모습은 E2E_STORY_3D=0
  STORY_3D_ENABLED: env.E2E_STORY_3D === '0' ? '' : '1',
  // Photo Mode(PHOTO_MODE)도 기본으로 꺼 두지만 E2E는 켜고 돈다 (200). 꺼진 모습은 E2E_PHOTO_MODE=0으로 200 시나리오만 돌려 본다
  PHOTO_MODE: env.E2E_PHOTO_MODE === '0' ? '' : '1',
  // 구매 계획 3종(SELLER_PLANS)은 기본으로 꺼 두지만 E2E는 켜고 돈다 (판매자는 가짜 출처 MARKET_PROVIDER=fake의 판매자 11곳). 꺼진 모습은 E2E_SELLER_PLANS=0으로 231 시나리오만 돌려 본다
  SELLER_PLANS: env.E2E_SELLER_PLANS === '0' ? '' : '1',
  // 공개 템플릿 화면의 샘플 모델 메모리 캐시는 E2E에서 끈다 (샘플을 숨기는 시나리오가 바로 보이게)
  TPLPREVIEW_CACHE_MS: '0',
  // 템플릿 개편(MEDIA_TEMPLATES_V3)은 운영 기본이 꺼짐이지만 E2E는 켜고 돈다. 꺼진 모습(지금 화면)은 E2E_TPL_V3=0
  MEDIA_TEMPLATES_V3: env.E2E_TPL_V3 === '0' ? '' : '1',
  // 조립 재설계(MEDIA_ASSEMBLY_V1)는 기본 꺼짐 — 켜면 3D 프로젝트의 갤러리가 조립 · 모델 투어 둘뿐이라 옛 시나리오가 깨진다. 켠 모습은 E2E_ASM=1로 250 시나리오만 돌려 본다 (꺼진 모습은 같은 시나리오를 E2E_ASM 없이)
  MEDIA_ASSEMBLY_V1: env.E2E_ASM === '1' ? '1' : '',
  // Media Lab 통째(MEDIA_LAB)는 개발 .env에 =0이 있어도 E2E는 켜고 돈다 (Media 시나리오들). 꺼진 모습은 E2E_MEDIA_LAB=0으로 131 시나리오만 돌려 본다
  MEDIA_LAB: env.E2E_MEDIA_LAB === '0' ? '0' : '',
  // 계정에 보관하는 Media Lab 결과의 한 사람 전체 크기 (기본 1 GB → E2E는 낮춰서 "공간이 모자라요"를 보인다 — 91 시나리오)
  MEDIA_OUTPUTS_MAX_TOTAL_BYTES: env.E2E_OUTPUTS_MAX_TOTAL_BYTES ?? String(64 * 1024 * 1024),
  // 작품 편집기 둘러보기는 처음 한 번 저절로 열려 뒤의 화면을 가리므로 E2E는 끄고 돈다. 저절로 열리는 모습은 E2E_TOUR_AUTO=1로 64 시나리오만 돌려 본다
  WORK_TOUR_AUTO: env.E2E_TOUR_AUTO === '1' ? '' : '0',
  // 부품 그림 제공처: E2E는 BrickLink 그림 주소로 도는 모습을 본다(그림 서버는 시나리오가 가로챈다). 그림 없는 모습은 E2E_PART_IMAGES=none으로 119 시나리오만 돌려 본다
  PART_IMAGE_PROVIDER: env.E2E_PART_IMAGES === 'none' ? 'none' : 'bricklink',
  // 구매 계획의 시세도 가짜로 (BrickLink에 묻지 않는다). 실제 시세로 확인할 때만 E2E_MARKET_PROVIDER=bricklink —
  // 이 DB의 호출 수는 개발 DB와 따로 세므로 한 번 실행에 300회까지만 (E2E_MARKET_BUDGET)
  MARKET_PROVIDER: env.E2E_MARKET_PROVIDER ?? 'fake', MARKET_DAILY_BUDGET: env.E2E_MARKET_BUDGET ?? '300' };
delete run.APP_URL;
// 서비스 단계: 기본은 RELEASE(지금 동작). E2E_SERVICE_PHASE=CBT · OBT로 돌리면 main은 localhost, 테스터 주소는 beta.localhost
run.SERVICE_PHASE = env.E2E_SERVICE_PHASE ?? 'RELEASE';
if (run.SERVICE_PHASE === 'RELEASE') delete run.BETA_URL;
else { run.APP_URL = run.BASE_URL; run.BETA_URL = `http://beta.localhost:${WEB_PORT}`; run.WAITLIST_RETENTION_DAYS ??= '30'; run.WAITLIST_CONTACT ??= 'help@e2e.local'; } // 대기 신청은 보관 기간 · 문의처가 있어야 열린다 (값은 TBD)
// Litor 저장소를 따로 두면(LITOR_DIR) 그쪽 변환기를 쓴다
if (env.LITOR_DIR && !env.LITOR_PACK_BIN) run.LITOR_PACK_BIN = `${env.LITOR_DIR.replace(/\/$/, '')}/target/release/litor-pack`;
const sh = (cmd, args, extra = {}) => execFileSync(cmd, args, { cwd: root, stdio: 'inherit', env: { ...run, ...extra } });

// 1. DB 준비
const admin = new URL(E2E_DB); admin.pathname = '/postgres';
const exists = execFileSync('psql', [admin.toString(), '-Atc', `select 1 from pg_database where datname = '${DB_NAME}'`]).toString().trim() === '1';
if (!exists) sh('psql', [admin.toString(), '-c', `create database ${DB_NAME}`]);
sh('pnpm', ['-s', 'db:migrate']);
if (env.E2E_REUSE !== '1') sh('pnpm', ['-s', '--filter', '@lefa/worker', 'seed', E2E_DB]);

// 2. 서버 · 워커 · 웹
const procs = [];
const start = (name, cmd, args) => { const c = spawn(cmd, args, { cwd: root, env: run, detached: true, stdio: ['ignore', 'pipe', 'pipe'] }); let log = ''; c.stdout.on('data', (d) => { log += d; }); c.stderr.on('data', (d) => { log += d; }); procs.push({ name, c, log: () => log }); return c; };
const stopAll = (sig = 'SIGTERM') => { for (const { c } of procs) { try { process.kill(-c.pid, sig); } catch { /* 이미 끝남 */ } } };
process.on('SIGINT', () => { stopAll(); process.exit(130); });
start('api', 'pnpm', ['-s', '--filter', '@lefa/api', 'exec', 'tsx', 'src/server.ts']);
start('worker', 'pnpm', ['-s', '--filter', '@lefa/worker', 'start']);
start('web', 'pnpm', ['-s', '--filter', '@lefa/web', 'exec', 'react-router', 'dev', '--port', WEB_PORT, '--strictPort']);
const up = async (url) => { for (let i = 0; i < 120; i++) { try { const r = await fetch(url); if (r.status < 500) return; } catch { /* 아직 */ } await new Promise((r) => setTimeout(r, 1000)); } throw new Error(`${url} didn't come up`); };
let code = 1;
try {
  await up(`http://127.0.0.1:${API_PORT}/api/search?q=a`); await up(`${run.BASE_URL}/login`);
  // 3. E2E
  // E2E_RUN: 띄운 LEFA에 대고 돌릴 것 (기본 e2e/run.mjs — Litor 왕복은 e2e/litor-roundtrip.mjs)
  try { sh('node', [env.E2E_RUN ?? 'e2e/run.mjs', ...process.argv.slice(2)]); code = 0; } catch { code = 1; }
} catch (e) {
  console.error(String(e)); for (const p of procs) console.error(`--- ${p.name}\n${p.log().slice(-2000)}`);
} finally {
  // 워커는 SIGTERM을 받고도 남는다(끝난 뒤 프로세스가 쌓였다). 잠깐 기다린 뒤 아직 있으면 강제로 끝낸다
  stopAll(); await new Promise((r) => setTimeout(r, 1500)); stopAll('SIGKILL');
}
process.exit(code);
