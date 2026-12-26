// Workers 번들이 아직 Node 전용 모듈(fs · stream)을 가져오는 파일 목록 — storage 이음새가 끝나면 비어야 한다.
// 사용: node apps/api/scripts/workers-report.mjs  (wrangler 없이 esbuild로 빠르게; 크기는 `pnpm --filter @lefa/api size:cloudflare`)
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const r = await build({
  entryPoints: [resolve(root, 'src/worker.ts')], bundle: true, write: false, metafile: true, format: 'esm', platform: 'neutral', target: 'es2022', logLevel: 'silent',
  conditions: ['workerd', 'worker', 'browser'], mainFields: ['browser', 'module', 'main'], external: ['node:*', 'cloudflare:*'],
});
const byModule = new Map();
for (const [file, info] of Object.entries(r.metafile.inputs)) {
  for (const i of info.imports) if (i.external && /^node:(fs|stream)/.test(i.path)) (byModule.get(i.path) ?? byModule.set(i.path, []).get(i.path)).push(relative(resolve(root, '../..'), resolve(root, file)));
}
for (const [m, files] of [...byModule].sort()) console.log(`${m}\n${files.sort().map((f) => `  ${f}`).join('\n')}`);
console.log(`\n${[...byModule.values()].flat().length} imports of fs/stream remain`);
