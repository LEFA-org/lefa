import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

// .env는 저장소 루트 하나만 쓴다 (워커 · DB 스크립트와 같이). 이미 있는 환경 변수는 덮지 않는다
export const repoRoot = (() => {
  let d = process.cwd();
  while (!existsSync(join(d, 'pnpm-workspace.yaml'))) { const up = dirname(d); if (up === d) return process.cwd(); d = up; }
  return d;
})();
if (existsSync(join(repoRoot, '.env'))) process.loadEnvFile(join(repoRoot, '.env'));
