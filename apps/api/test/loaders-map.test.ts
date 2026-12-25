// /api/load/:name의 정적 목록(src/loaders-map.ts)이 src/loaders/*.ts와 같은지 — 번들러(Workers)가 동적 import를 알아야 해서 목록을 파일로 적어 둔다
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LOADERS } from '../src/loaders-map';

const scripts = '../scripts/gen-loaders-map.mjs';
const gen = () => import(/* @vite-ignore */ scripts) as Promise<{ buildLoadersMap(): string; loaderNames(): string[]; loadersMapFile: string }>;

describe('loaders map', () => {
  it('is up to date with src/loaders (run `node apps/api/scripts/gen-loaders-map.mjs`)', async () => {
    const { buildLoadersMap, loadersMapFile } = await gen();
    expect(readFileSync(loadersMapFile, 'utf8') === buildLoadersMap()).toBe(true);
  });
  it('lists every loader file and nothing else, and each one exports load()', async () => {
    const { loaderNames } = await gen();
    expect(Object.keys(LOADERS).sort()).toEqual(loaderNames());
    for (const name of ['home', 'explore', 'root']) expect(typeof (await LOADERS[name]!()).load).toBe('function');
  });
});
