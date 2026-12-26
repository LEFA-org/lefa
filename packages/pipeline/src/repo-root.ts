import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** 저장소 루트: 위로 올라가며 pnpm-workspace.yaml을 찾는다 (번들 위치와 무관하게) */
export const repoRoot = (() => {
  let d = process.cwd();
  while (!existsSync(join(d, 'pnpm-workspace.yaml'))) { const up = dirname(d); if (up === d) return process.cwd(); d = up; }
  return d;
})();
