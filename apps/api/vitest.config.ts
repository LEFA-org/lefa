import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// 저장소 루트 .env (DATABASE_URL_TEST — 통합 테스트용)
const env = fileURLToPath(new URL('../../.env', import.meta.url));
try { process.loadEnvFile(env); } catch {}
export default defineConfig({
  resolve: { alias: { '@api': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { include: ['test/**/*.test.ts'], fileParallelism: false },
});
