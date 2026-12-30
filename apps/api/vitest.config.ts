import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// 저장소 루트 .env (DATABASE_URL_TEST — 통합 테스트용)
const env = fileURLToPath(new URL('../../.env', import.meta.url));
try { process.loadEnvFile(env); } catch {}
// 테스트는 어떤 경우에도 개발 DB를 건드리지 않는다 — 모듈이 import 때 DB를 열어도 lefa_test로 간다
if (process.env.DATABASE_URL_TEST) process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;
// 서비스 단계는 .env를 따르지 않는다 — 단계를 바꾸는 테스트만 스스로 바꾸고 되돌린다
process.env.SERVICE_PHASE = 'RELEASE'; delete process.env.BETA_URL;
// 테스트는 실제로 메일을 보내지 않는다 — .env에 MAIL_PROVIDER=smtp가 있어도 로그로 (가입 · 재설정 테스트가 없는 주소로 보내지 않게)
process.env.MAIL_PROVIDER = 'log'; delete process.env.MAIL_PASSWORD;
// BrickLink 프록시·속도 설정은 .env를 그대로 따르지 않는다 — 시세 출처는 각 테스트가 정해 쓴다 (lib/bricklink의 기본값 = 공식 API)
delete process.env.BRICKLINK_BASE_URL; delete process.env.BRICKLINK_OFFICIAL_BASE; delete process.env.BRICKLINK_PACE_MS;
export default defineConfig({
  resolve: { alias: { '@api': fileURLToPath(new URL('./src', import.meta.url)) } },
  // testTimeout: 그림을 화소 단위로 견주는 테스트가 CI 러너에서 기본 5초를 아슬아슬하게 넘긴다 (media-retouch · media-seq-core)
  test: { include: ['test/**/*.test.ts'], fileParallelism: false, globalSetup: ['test/global-setup.ts'], testTimeout: 15_000 },
});
