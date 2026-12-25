// src/loaders/*.ts → src/loaders-map.ts (화면 데이터 읽기 목록). 번들러(Workers)가 동적 import를 알 수 있도록 파일 이름을 정적으로 적어 둔다.
// 새 loader를 추가하면 `node apps/api/scripts/gen-loaders-map.mjs`를 돌린다. 안 돌리면 test/loaders-map.test.ts가 실패한다.
import { readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const loadersMapFile = join(here, '../src/loaders-map.ts');

export function loaderNames() {
  return readdirSync(join(here, '../src/loaders')).filter((f) => f.endsWith('.ts')).map((f) => f.slice(0, -3)).sort();
}

export function buildLoadersMap() {
  const rows = loaderNames().map((n) => `  '${n}': () => import('./loaders/${n}') as Promise<M>,`).join('\n');
  return `// 생성된 파일 — \`node apps/api/scripts/gen-loaders-map.mjs\`로 다시 만든다 (src/loaders/*.ts 목록). 손으로 고치지 않는다.
// /api/load/:name이 부르는 화면 데이터 읽기. 이름은 파일 이름이고, 목록에 없으면 404다.
import type { LoadFn } from './wire';

type M = { load: LoadFn };
export const LOADERS: Record<string, () => Promise<M>> = {
${rows}
};
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) { writeFileSync(loadersMapFile, buildLoadersMap()); console.log('loaders:', loaderNames().length); }
