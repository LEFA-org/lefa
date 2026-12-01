import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// 저장소 루트 .env (DATABASE_URL_TEST — 마이그레이션 테스트가 그 서버에 임시 DB를 만든다)
try { process.loadEnvFile(fileURLToPath(new URL('../../.env', import.meta.url))); } catch {}
export default defineConfig({ test: { include: ['test/**/*.test.ts'] } });
