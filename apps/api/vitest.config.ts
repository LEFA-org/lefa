import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// 저장소 루트 .env (DATABASE_URL_TEST — 통합 테스트용)
const env = fileURLToPath(new URL('../../.env', import.meta.url));
try { process.loadEnvFile(env); } catch {}
// 테스트는 어떤 경우에도 개발 DB를 건드리지 않는다 — 모듈이 import 때 DB를 열어도 lefa_test로 간다
if (process.env.DATABASE_URL_TEST) process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;
export default defineConfig({
  resolve: { alias: { '@api': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { include: ['test/**/*.test.ts'], fileParallelism: false, globalSetup: ['test/global-setup.ts'] },
});
