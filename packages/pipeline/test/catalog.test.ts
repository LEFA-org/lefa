import { describe, expect, it } from 'vitest';
import { parseColours, parsePartHeader } from '../src/catalog';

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
