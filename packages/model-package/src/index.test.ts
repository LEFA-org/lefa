import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { PackageFileError, isSupportedVersion, jointKey, parsePackageFile } from './index';

describe('model package', () => {
  it('joint keys put the smaller id first, even past 2^53', () => {
    expect(jointKey('12', '3')).toBe('3:12');
    expect(jointKey('18446744073709551615', '9007199254740993')).toBe('9007199254740993:18446744073709551615');
  });

  it('reads a parts file that follows the schema', () => {
    const parts = parsePackageFile('parts', {
      parts: [{ designation: '3001', name: 'Brick 2 x 4' }],
      colors: [{ code: 4, name: 'Red', rgb: '#c91a09' }],
      instances: [{ id: '7', part: 0, color: 4, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }],
    });
    expect(parts.instances[0]?.id).toBe('7');
  });

  it('rejects numeric ids — they must be strings', () => {
    expect(() => parsePackageFile('connections', { edges: [{ a: 7, b: '8', kind: 'stud' }] })).toThrow(PackageFileError);
  });

  it('rejects an unknown joint kind', () => {
    expect(() => parsePackageFile('rig', { segments: [], root: 0, joints: [{ key: '1:2', a: '1', b: '2', kind: 'spring', parent: 0, child: 1, pivot: [0, 0, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], limits: [[0, 1], [0, 0], [0, 0]] }] })).toThrow(/kind/);
  });

  it('accepts the same major version only', () => {
    expect(isSupportedVersion('1.3')).toBe(true);
    expect(isSupportedVersion('2.0')).toBe(false);
  });
});

describe('precompiled validators (Workers cannot compile schemas at runtime)', () => {
  const scripts = '../scripts/validators-lib.mjs'; // 변수로 불러 tsc가 .mjs 선언을 찾지 않게 한다
  const lib = () => import(/* @vite-ignore */ scripts) as Promise<{ buildValidatorsSource(): string; validatorsFile: string; NUMERIC_FORMATS: string[] }>;

  it('validators.generated.ts is up to date with schema/*.json (run `pnpm model-schema:sync` or `node packages/model-package/scripts/validators.mjs`)', async () => {
    const { buildValidatorsSource, validatorsFile } = await lib();
    expect(readFileSync(validatorsFile, 'utf8') === buildValidatorsSource()).toBe(true);
  });

  it('does not generate code at runtime', async () => {
    const { validatorsFile } = await lib();
    const src = readFileSync(validatorsFile, 'utf8');
    expect(src).not.toMatch(/new Function|\beval\(/);
  });

  it('answers exactly like the runtime-compiled Ajv for every schema (valid and invalid samples)', async () => {
    const { NUMERIC_FORMATS } = await lib();
    const names = ['manifest', 'parts', 'connections', 'rig', 'poses', 'shots', 'revision', 'analysis'] as const;
    const ajv = new Ajv2020({ allErrors: true, strict: false, formats: Object.fromEntries(NUMERIC_FORMATS.map((f) => [f, true])) });
    const dir = join(dirname(fileURLToPath(import.meta.url)), '../schema');
    const samples: unknown[] = [
      {}, [], null, 'x', 1,
      { parts: [{ designation: '3001', name: 'Brick 2 x 4' }], colors: [{ code: 4, name: 'Red', rgb: '#c91a09' }], instances: [{ id: '7', part: 0, color: 4, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }] },
      { parts: [], colors: [], instances: [{ id: 7, part: -1, color: 4, transform: [1] }] },
      { edges: [{ a: '7', b: '8', kind: 'stud' }] }, { edges: [{ a: 7, b: '8', kind: 'stud' }] },
      { segments: [], root: 0, joints: [{ key: '1:2', a: '1', b: '2', kind: 'spring', parent: 0, child: 1, pivot: [0, 0, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], limits: [[0, 1], [0, 0], [0, 0]] }] },
    ];
    let compared = 0;
    for (const n of names) {
      const slow = ajv.compile(JSON.parse(readFileSync(join(dir, `${n}.schema.json`), 'utf8')));
      for (const s of samples) {
        let fast: unknown = 'ok'; try { parsePackageFile(n, s); } catch (e) { fast = e instanceof PackageFileError ? e.errors.map((x) => `${x.instancePath}|${x.keyword}`).sort() : String(e); }
        const slowOk = slow(s as never);
        const expected = slowOk ? 'ok' : (slow.errors ?? []).map((x) => `${x.instancePath}|${x.keyword}`).sort();
        expect(fast, `${n} ${JSON.stringify(s).slice(0, 60)}`).toEqual(expected);
        compared++;
      }
    }
    expect(compared).toBe(names.length * samples.length);
  });
});
