// package.json "imports"의 #platform/*: Workers(workerd) 구현과 Node(default) 구현이 같은 이름을 내보내는지 — 한쪽만 고쳐서 Workers 번들이 깨지지 않게
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as { imports: Record<string, { workerd: string; default: string }> };

describe('#platform seams', () => {
  const entries = Object.entries(pkg.imports);
  it('has the seams the Workers build depends on', () => {
    expect(entries.map(([k]) => k).sort()).toEqual(['#platform/links-fetch', '#platform/mail-log', '#platform/mail-smtp', '#platform/og-image', '#platform/yauzl']);
  });
  for (const [name, { workerd, default: node }] of entries) {
    it(`${name}: both implementations exist and export the same names`, async () => {
      const file = node.startsWith('./');
      expect(existsSync(resolve(root, workerd)), workerd).toBe(true); if (file) expect(existsSync(resolve(root, node)), node).toBe(true);
      const a = await import(/* @vite-ignore */ file ? resolve(root, node) : node) as Record<string, unknown>; const b = await import(/* @vite-ignore */ resolve(root, workerd)) as Record<string, unknown>;
      if (file) expect(Object.keys(b).sort()).toEqual(Object.keys(a).sort());
      else { // 패키지(yauzl)를 대신하는 자리: default 객체가 쓰는 함수 이름을 갖고, 없는 이름을 지어내지 않는다
        const real = Object.keys(a.default as object); const stub = Object.keys(b.default as object);
        expect(stub).toContain('open'); expect(stub.filter((k) => !real.includes(k))).toEqual([]);
      }
    });
  }
});
