import { loadEnvFile } from 'node:process';
import { defineConfig } from 'vitest/config';

try { loadEnvFile(new URL('../../.env', import.meta.url)); } catch { /* CI는 환경 변수로 */ }
// 테스트는 별도 저장소 디렉터리를 쓴다
process.env.STORAGE_DIR = new URL('../../.storage-test', import.meta.url).pathname;
export default defineConfig({ test: { testTimeout: 60_000, fileParallelism: false } });
