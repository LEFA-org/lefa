// Workers 번들(src/worker.ts)에 들어가면 안 되는 것: 네이티브 · Node 전용 모듈. wrangler와 같은 조건(workerd · worker · browser)으로 esbuild를 돌려 보고,
// 번들이 가져오는 node: 모듈이 허용 목록 안인지 본다. (실제 workerd에서 도는지는 `pnpm --filter @lefa/api size:cloudflare` · wrangler dev로 따로 확인한다)
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// workerd(nodejs_compat)가 지원하는 것 — 이 목록 안의 모듈만 번들이 불러온다
// (cloudflare:sockets는 postgres.js의 workerd 빌드가 쓴다)
const SUPPORTED = ['cloudflare:sockets', 'node:crypto', 'node:buffer', 'node:events', 'node:async_hooks', 'node:util', 'node:timers/promises', 'node:path'];
// 아직 남은 것: 파일 접근(storage 이음새 작업이 없앤다). 그쪽이 끝나면 이 목록은 줄어든다 — 줄어도 이 테스트는 그대로 통과한다
const WAITING_FOR_STORAGE_SEAM = ['node:fs', 'node:fs/promises', 'node:stream', 'node:stream/promises'];
// 어떤 경우에도 들어오면 안 된다
const FORBIDDEN = ['node:child_process', 'node:os', 'node:net', 'node:dns', 'node:dns/promises', 'node:http', 'node:https', 'node:tls', 'node:zlib', 'node:worker_threads', 'node:module'];

describe('Workers bundle of the API', () => {
  it('has no sharp, nodemailer, runtime Ajv compiler, child_process or os — and only imports node modules workerd supports', async () => {
    const r = await build({
      entryPoints: [resolve(root, 'src/worker.ts')], bundle: true, write: false, metafile: true, format: 'esm', platform: 'neutral', target: 'es2022', logLevel: 'silent',
      conditions: ['workerd', 'worker', 'browser'], mainFields: ['browser', 'module', 'main'], external: ['node:*', 'cloudflare:*'], loader: { '.node': 'empty' },
    });
    const inputs = Object.keys(r.metafile.inputs);
    const out = Object.values(r.metafile.outputs)[0]!;
    const externals = [...new Set(out.imports.filter((i) => i.external).map((i) => i.path))].sort();
    for (const bad of ['/sharp/', '/nodemailer/', 'ajv/dist/compile', 'ajv/dist/2020', '/yauzl/', '/@img/']) expect(inputs.filter((f) => f.includes(bad)), bad).toEqual([]);
    expect(inputs.some((f) => f.endsWith('platform/og-image.workers.ts'))).toBe(true);
    expect(inputs.some((f) => f.endsWith('platform/links-fetch.workers.ts'))).toBe(true);
    expect(inputs.some((f) => f.endsWith('src/lib/og-image.ts'))).toBe(false);
    expect(inputs.some((f) => f.endsWith('platform/links-fetch.ts'))).toBe(false);
    expect(externals.filter((e) => FORBIDDEN.includes(e)), 'forbidden node modules').toEqual([]);
    expect(externals.filter((e) => !SUPPORTED.includes(e) && !WAITING_FOR_STORAGE_SEAM.includes(e)), 'unknown node modules').toEqual([]);
  });
});
