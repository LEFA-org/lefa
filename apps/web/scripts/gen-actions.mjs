// API 액션 파일(apps/api/src/actions/*.ts)마다 웹에서 부르는 짝 파일(src/actions/*.ts)을 만든다.  node scripts/gen-actions.mjs
// 액션을 더하거나 이름을 바꾸면 다시 돌린다
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const from = new URL('../../api/src/actions/', import.meta.url);
const to = new URL('../src/actions/', import.meta.url);
for (const f of readdirSync(from).filter((f) => f.endsWith('.ts'))) {
  const mod = f.slice(0, -3), src = readFileSync(new URL(f, from), 'utf8');
  const fns = [...src.matchAll(/^export async function (\w+)/gm)].map((m) => m[1]);
  const types = [...src.matchAll(/^export (?:type|interface) (\w+)/gm)].map((m) => m[1]);
  writeFileSync(new URL(f, to), [
    `// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/${f}를 부른다)`,
    `import type * as M from '@api/actions/${mod}';`,
    `import { rpc } from '@/lib/api';`,
    ...(types.length ? [`export type { ${types.join(', ')} } from '@api/actions/${mod}';`] : []),
    `export const { ${fns.join(', ')} } = rpc<typeof M>('${mod}');`,
    '',
  ].join('\n'));
  console.log(`${mod}: ${fns.length} actions`);
}
