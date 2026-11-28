import { describe, expect, it } from 'vitest';
import { compare, family } from '../src/lib/parts/compare';
import { parseBrickLinkXml, parseRebrickableCsv, toBrickLinkXml, toCsv } from '../src/lib/parts/io';
import { BRICKLINK_TO_LDRAW, LDRAW_TO_BRICKLINK } from '../src/lib/parts/colors';
import { REBRICKABLE_TO_LDRAW, REBRICKABLE_UNMATCHED } from '../src/lib/parts/rebrickable-colors';

describe('compare', () => {
  it('counts what you have, what’s missing, and doesn’t count lines that need a check', () => {
    const { rows, summary } = compare(
      [{ part: '3004', color: 4, qty: 10 }, { part: '3023B', color: 72, qty: 6 }, { part: '3001', color: 1, qty: 2 }, { part: '3004', color: 4, qty: 2 }],
      [{ part: '3004', color: 4, qty: 20 }, { part: '3023', color: 72, qty: 6, needsCheck: 'BrickLink 3023 matches more than one part' }],
    );
    const by = Object.fromEntries(rows.map((r) => [`${r.part}:${r.color}`, r]));
    expect(by['3004:4']).toMatchObject({ need: 12, have: 12, missing: 0, status: 'have' });
    expect(by['3023b:72']).toMatchObject({ need: 6, have: 0, missing: 6, similar: 6, status: 'check' });
    expect(by['3001:1']).toMatchObject({ have: 0, missing: 2, status: 'missing' });
    expect(summary).toMatchObject({ needPieces: 20, havePieces: 12, missingPieces: 8, haveKinds: 1, missingKinds: 1, checkKinds: 1 });
  });
  it('groups only single-letter variants into a family', () => {
    expect(family('3023b')).toBe('3023'); expect(family('3829c01')).toBe('3829c01'); expect(family('3001pr0001')).toBe('3001pr0001');
  });
});

describe('BrickLink XML', () => {
  it('reads parts and skips other item types', () => {
    const xml = `<INVENTORY><ITEM><ITEMTYPE>P</ITEMTYPE><ITEMID>3004</ITEMID><COLOR>5</COLOR><MINQTY>12</MINQTY><CONDITION>N</CONDITION></ITEM>
      <ITEM><ITEMTYPE>M</ITEMTYPE><ITEMID>sw0001</ITEMID></ITEM><ITEM><ITEMTYPE>P</ITEMTYPE><ITEMID>3023</ITEMID><QTY>4</QTY><CONDITION>U</CONDITION></ITEM></INVENTORY>`;
    expect(parseBrickLinkXml(xml)).toEqual({ items: [{ itemId: '3004', color: 5, qty: 12, condition: 'new' }, { itemId: '3023', color: null, qty: 4, condition: 'used' }], skipped: 1 });
  });
  it('writes a Wanted List with remarks and escapes text', () => {
    const xml = toBrickLinkXml([{ itemId: '3004', color: 5, qty: 2, condition: 'any' }, { itemId: '3794b', color: null, qty: 1, condition: 'any', remarks: 'Check: <colour> & part' }]);
    expect(xml).toContain('<ITEMID>3004</ITEMID>\n    <COLOR>5</COLOR>\n    <MINQTY>2</MINQTY>\n    <CONDITION>X</CONDITION>');
    expect(xml).toContain('<REMARKS>Check: &lt;colour&gt; &amp; part</REMARKS>');
    expect(xml).not.toMatch(/3794b<\/ITEMID>\s*<COLOR>/);
    expect(parseBrickLinkXml(xml).items).toHaveLength(2);
  });
});

describe('Rebrickable CSV', () => {
  it('reads Part, Color, Quantity and skips spares and bad lines', () => {
    const r = parseRebrickableCsv('Part,Color,Quantity,Is Spare\n3004,4,10,False\n3023,72,2,True\nfoo,x,1,False\n"3001",1,3,False\n');
    expect(r).toEqual({ items: [{ part: '3004', color: 4, qty: 10 }, { part: '3001', color: 1, qty: 3 }], skipped: 2 });
  });
  it('rejects a CSV without the right columns', () => { expect(() => parseRebrickableCsv('a,b\n1,2')).toThrow(/Part, Color and Quantity/); });
  it('round-trips through toCsv', () => { expect(parseRebrickableCsv(toCsv([{ part: '3004', color: 4, qty: 1 }])).items).toEqual([{ part: '3004', color: 4, qty: 1 }]); });
});

describe('colour map', () => {
  it('is one-to-one', () => {
    expect(Object.keys(BRICKLINK_TO_LDRAW).length).toBe(Object.keys(LDRAW_TO_BRICKLINK).length);
    expect(LDRAW_TO_BRICKLINK[71]).toBe(86); expect(BRICKLINK_TO_LDRAW[85]).toBe(72);
  });
  it('maps BrickLink Flat Silver to LDraw 315 (LEGO 315 Silver Metallic), not 179 (Silver Flip-flop)', () => {
    expect(LDRAW_TO_BRICKLINK[315]).toBe(95); expect(LDRAW_TO_BRICKLINK[179]).toBeUndefined();
  });
  it('remaps Rebrickable colour numbers that differ from LDraw codes', () => {
    expect(REBRICKABLE_TO_LDRAW[326]).toBe(330); expect(REBRICKABLE_TO_LDRAW[158]).toBe(326); expect(REBRICKABLE_TO_LDRAW[182]).toBe(57);
    expect(REBRICKABLE_TO_LDRAW[71]).toBeUndefined(); expect(REBRICKABLE_UNMATCHED).toContain(43);
  });
});

// 실제 LDraw 카탈로그가 있으면(pnpm parts:catalog) 검색 · 번호 바꾸기를 확인한다
import { existsSync, readFileSync } from 'node:fs';
import { fromBrickLink, toBrickLink } from '../src/lib/parts/lookup';
import { searchParts } from '../src/lib/parts/search';
const CAT = '../../.storage/catalog/ldraw.json';
describe.skipIf(!existsSync(CAT))('LDraw catalog lookups', () => {
  const cat = existsSync(CAT) ? JSON.parse(readFileSync(CAT, 'utf8')) : null;
  it('finds the part a builder means first', () => {
    expect(searchParts(cat, '3023')[0]!.id).toBe('3023b');
    expect(searchParts(cat, 'plate 1 x 2')[0]!.name.toLowerCase()).toContain('plate 1 x 2');
    expect(searchParts(cat, '3001')[0]).toMatchObject({ id: '3001', bricklink: '3001' });
  });
  it('maps between LDraw and BrickLink numbers', () => {
    expect(toBrickLink(cat, '3023b', 4)).toEqual({ itemId: '3023', color: 5, check: null });
    expect(toBrickLink(cat, '3001', 179).check).toMatch(/no BrickLink match/);
    expect(fromBrickLink(cat, '3023', 11)).toEqual({ part: '3023b', color: 0, needsCheck: null });
  });
});
