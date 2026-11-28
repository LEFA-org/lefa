import 'server-only';
import { loadEnvConfig } from '@next/env';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

// .env는 저장소 루트 하나만 쓴다. Next가 렌더링을 다른 프로세스에서 해도 여기서 다시 읽는다
export const repoRoot = (() => {
  let d = process.cwd();
  while (!existsSync(join(d, 'pnpm-workspace.yaml'))) { const up = dirname(d); if (up === d) return process.cwd(); d = up; }
  return d;
})();
loadEnvConfig(repoRoot, process.env.NODE_ENV !== 'production');
