import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import nextEnv from '@next/env';

// 저장소 루트 .env (DATABASE_URL_TEST — 통합 테스트용)
nextEnv.loadEnvConfig(fileURLToPath(new URL('../..', import.meta.url)));
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)), 'server-only': fileURLToPath(new URL('./test/server-only.ts', import.meta.url)) } },
  test: { include: ['test/**/*.test.ts'], fileParallelism: false },
});
