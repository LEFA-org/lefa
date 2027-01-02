import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { catalogStale, parseColours, parsePartHeader, writeCatalog } from '../src/catalog';
import { configureStorage } from '../src/storage';
import { createLocalStorage } from '../src/stores/local';

describe('LDraw catalog', () => {
  it('reads the name and the BrickLink keyword', () => {
    expect(parsePartHeader('0 Tile  1 x  1 with Groove\n0 Name: 3070b.dat\n0 !KEYWORDS BrickLink 3070, Rebrickable 3070b\n1 16 0 0 0 1 0 0 0 1 0 0 0 1 stud.dat'))
      .toEqual({ name: 'Tile 1 x 1 with Groove', bricklink: '3070', moved: null });
  });
  it('reads a move', () => { expect(parsePartHeader('0 ~Moved to 3023b\n0 Name: 3023.dat')).toEqual({ name: '~Moved to 3023b', bricklink: null, moved: '3023b' }); });
  it('reads LDConfig colours', () => {
    expect(parseColours('0 !COLOUR Light_Bluish_Grey  CODE  71  VALUE #A0A5A9  EDGE #333333\n0 !COLOUR Black CODE 0 VALUE #1b2a34 EDGE #808080')).toEqual({ 71: ['Light Bluish Grey', '#A0A5A9'], 0: ['Black', '#1B2A34'] });
  });
});

describe('catalog refresh', () => {
  const made: string[] = [];
  afterAll(async () => { configureStorage(null); await Promise.all(made.map((d) => rm(d, { recursive: true, force: true }))); });
  it('is rebuilt when it is missing or the library has changed, and not otherwise', async () => {
    const [dir, store] = await Promise.all([mkdtemp(join(tmpdir(), 'ldraw-')), mkdtemp(join(tmpdir(), 'store-'))]);
    made.push(dir, store);
    configureStorage(createLocalStorage(store));
    await mkdir(join(dir, 'parts'));
    await writeFile(join(dir, 'LDConfig.ldr'), '0 !COLOUR Black CODE 0 VALUE #1b2a34 EDGE #808080');
    await writeFile(join(dir, 'parts', '3001.dat'), '0 Brick  2 x  4');
    expect(await catalogStale(dir)).toBe(true);
    await writeCatalog(dir);
    expect(await catalogStale(dir)).toBe(false);
    await writeFile(join(dir, 'parts', '7674.dat'), '0 Bracket  1 x  2');
    expect(await catalogStale(dir)).toBe(true);
  });
});
