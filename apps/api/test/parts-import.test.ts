// 가져오기 · 번호/색 맞추기 (09-02 · 09-05): 나쁜 부품 · 색 · 수량은 건너뛰거나 확인 필요로, 애매한 것은 고르지 않는다. 파일 · DB 없이
import { describe, expect, it } from 'vitest';
import type { Catalog } from '@lefa/pipeline/catalog';
import { ANY_CONDITION_CHECK, mergeRows, rowsFromBrickLink, rowsFromRebrickable, UNKNOWN_COLOR } from '../src/lib/parts/import-rows';
import { MAX_QTY, parseBrickLinkXml, parseQty, parseRebrickableCsv } from '../src/lib/parts/io';
import { fromBrickLink, toBrickLink } from '../src/lib/parts/lookup';

// 작은 카탈로그: 3001 (BrickLink 3001) · 3023b (BrickLink 3023) · 3023 (3023b로 옮겨 감) · 970c00과 970c01이 둘 다 BrickLink 970x · 3003old 없음
const cat: Catalog = {
  builtAt: '', colors: { 0: ['Black', '#000'], 1: ['Blue', '#00f'], 4: ['Red', '#f00'], 15: ['White', '#fff'], 179: ['Flat Silver', '#888'] },
  parts: { '3001': ['Brick 2 x 4', null, null], '3023b': ['Plate 1 x 2', '3023', null], '3023': ['~Moved to 3023b', null, '3023b'], '970c00': ['Hips', '970x', null], '970c01': ['Hips and legs', '970x', null], '3004': ['Brick 1 x 2', null, null] },
};
const xml = (...items: string[]) => `<INVENTORY>${items.map((i) => `<ITEM><ITEMTYPE>P</ITEMTYPE>${i}</ITEM>`).join('')}</INVENTORY>`;

describe('quantities (BrickLink XML and Rebrickable CSV)', () => {
  it('parseQty keeps whole numbers from 1 to the limit and rejects the rest', () => {
    expect(parseQty('12')).toBe(12); expect(parseQty('3.9')).toBe(3); expect(parseQty(String(MAX_QTY))).toBe(MAX_QTY);
    for (const bad of ['0', '-4', '0.5', '', '  ', 'abc', 'NaN', 'Infinity', String(MAX_QTY + 1), '99999999999999999999', undefined]) expect(parseQty(bad as string | undefined), String(bad)).toBeNull();
  });
  it('BrickLink: zero, negative, huge, fractional-to-zero and non-numeric quantities are skipped, not stored as 0 or clipped', () => {
    const r = parseBrickLinkXml(xml(...['0', '-3', '0.5', 'abc', '', '1e12', '100001'].map((q) => `<ITEMID>3001</ITEMID><COLOR>5</COLOR><QTY>${q}</QTY>`), '<ITEMID>3004</ITEMID><COLOR>5</COLOR><QTY>7</QTY>'));
    expect(r.items).toEqual([{ itemId: '3004', color: 5, qty: 7, condition: 'new' }]); expect(r.skipped).toBe(7);
  });
  it('BrickLink: a line without a quantity is one piece (that is what the format means), MINQTY is read when QTY isn’t there', () => {
    expect(parseBrickLinkXml(xml('<ITEMID>3001</ITEMID><COLOR>5</COLOR>')).items[0]!.qty).toBe(1);
    expect(parseBrickLinkXml(xml('<ITEMID>3001</ITEMID><COLOR>5</COLOR><MINQTY>4</MINQTY>')).items[0]!.qty).toBe(4);
  });
  it('Rebrickable: bad quantities are skipped too, and a quantity of 0.5 isn’t floored to a 0-piece line', () => {
    const r = parseRebrickableCsv('Part,Color,Quantity\n3001,4,0\n3001,4,-2\n3001,4,0.5\n3001,4,abc\n3001,4,\n3001,4,100001\n3001,4,2\n');
    expect(r.items).toEqual([{ part: '3001', color: 4, qty: 2 }]); expect(r.skipped).toBe(6);
  });
});

describe('colours and part numbers in a file', () => {
  it('BrickLink: a colour that isn’t a whole colour number is kept as “bad colour” instead of becoming NaN', () => {
    const items = parseBrickLinkXml(xml('<ITEMID>3001</ITEMID><COLOR>red</COLOR><QTY>1</QTY>', '<ITEMID>3001</ITEMID><COLOR>-2</COLOR><QTY>1</QTY>', '<ITEMID>3001</ITEMID><COLOR>4.5</COLOR><QTY>1</QTY>', '<ITEMID>3001</ITEMID><COLOR></COLOR><QTY>1</QTY>')).items;
    expect(items.map((i) => [i.color, i.badColor])).toEqual([[null, 'red'], [null, '-2'], [null, '4.5'], [null, undefined]]);
    for (const row of rowsFromBrickLink(cat, items.slice(0, 3))) { expect(row.color).toBe(UNKNOWN_COLOR); expect(row.needsCheck).toMatch(/isn’t a colour number/); expect(row.needsCheck).not.toMatch(/NaN/); }
  });
  it('part numbers with spaces, tags or 41+ characters are skipped', () => {
    const r = parseBrickLinkXml(xml('<ITEMID>30 01</ITEMID><QTY>1</QTY>', `<ITEMID>${'9'.repeat(41)}</ITEMID><QTY>1</QTY>`, '<ITEMID></ITEMID><QTY>1</QTY>', '<ITEMID>3001</ITEMID><COLOR>5</COLOR><QTY>1</QTY>'));
    expect(r.items.map((i) => i.itemId)).toEqual(['3001']); expect(r.skipped).toBe(3);
    expect(parseRebrickableCsv('Part,Color,Quantity\nbad part,4,1\n3001,4,1').items.map((i) => i.part)).toEqual(['3001']);
  });
  it('Rebrickable: a colour that isn’t a whole number is skipped; a UTF-8 BOM and quoted headers still read', () => {
    expect(parseRebrickableCsv('Part,Color,Quantity\n3001,red,1\n3001,4.5,1\n3001,,1\n3001,4,1').items).toEqual([{ part: '3001', color: 4, qty: 1 }]);
    expect(parseRebrickableCsv('﻿"Part","Color","Quantity"\n3001,4,2\n').items).toEqual([{ part: '3001', color: 4, qty: 2 }]);
  });
});

describe('BrickLink condition “any” is never silently “new” (09-05)', () => {
  const rows = (cond: string) => rowsFromBrickLink(cat, parseBrickLinkXml(xml(`<ITEMID>3001</ITEMID><COLOR>5</COLOR><QTY>2</QTY>${cond}`)).items);
  it('N and U are kept as they are with nothing to check', () => {
    expect(rows('<CONDITION>N</CONDITION>')[0]).toMatchObject({ condition: 'new', needsCheck: null });
    expect(rows('<CONDITION>U</CONDITION>')[0]).toMatchObject({ condition: 'used', needsCheck: null });
  });
  it('X (any) and an unknown letter are saved as new but flagged to check, with the reason', () => {
    for (const c of ['<CONDITION>X</CONDITION>', '<CONDITION>x</CONDITION>', '<CONDITION>Z</CONDITION>']) expect(rows(c)[0], c).toMatchObject({ condition: 'new', needsCheck: ANY_CONDITION_CHECK });
  });
  it('a list with no condition column at all (a set’s or parts list’s export) says nothing about condition, so it is new like a Rebrickable CSV, and not flagged', () => {
    for (const c of ['', '<CONDITION></CONDITION>']) expect(rows(c)[0], c).toMatchObject({ condition: 'new', needsCheck: null });
  });
  it('the check adds to other reasons instead of replacing them', () => {
    const r = rowsFromBrickLink(cat, parseBrickLinkXml(xml('<ITEMID>970x</ITEMID><COLOR>9999</COLOR><QTY>1</QTY><CONDITION>X</CONDITION>')).items)[0]!;
    expect(r.needsCheck).toMatch(/more than one LDraw part/); expect(r.needsCheck).toMatch(/colour 9999 has no LDraw match/); expect(r.needsCheck).toContain(ANY_CONDITION_CHECK);
  });
});

describe('every ambiguous mapping yields a check reason (09-05)', () => {
  it('BrickLink → LDraw: two LDraw parts for one BrickLink number is check, and the part isn’t called sure', () => {
    const m = fromBrickLink(cat, '970x', 11);
    expect(m.needsCheck).toMatch(/matches more than one LDraw part \(970c00, 970c01\)/); expect(m.color).toBe(0);
  });
  it('BrickLink → LDraw: unknown part, missing colour, and a colour with no LDraw match are each check', () => {
    expect(fromBrickLink(cat, 'zzz1', 11).needsCheck).toMatch(/isn’t in the LDraw library/);
    expect(fromBrickLink(cat, '3001', null)).toMatchObject({ color: null, needsCheck: 'no colour given' });
    expect(fromBrickLink(cat, '3001', 9999)).toMatchObject({ color: null, needsCheck: 'BrickLink colour 9999 has no LDraw match' });
  });
  it('BrickLink → LDraw: one clear candidate and a mapped colour is sure', () => {
    expect(fromBrickLink(cat, '3023', 11)).toEqual({ part: '3023b', color: 0, needsCheck: null });
  });
  it('LDraw → BrickLink: colours with no match, the main colour (16), renamed parts and parts missing from the library are check', () => {
    expect(toBrickLink(cat, '3001', 179).check).toMatch(/Flat Silver has no BrickLink match/);
    expect(toBrickLink(cat, '3001', 16)).toMatchObject({ color: null, check: 'colour isn’t decided — choose a colour' });
    expect(toBrickLink(cat, '3001', 24).check).toMatch(/choose a colour/);
    expect(toBrickLink(cat, '3023', 4).check).toMatch(/renamed in LDraw \(now 3023b\)/);
    expect(toBrickLink(cat, '9999', 4).check).toMatch(/isn’t in the LDraw library/);
    expect(toBrickLink(cat, '3001', 4)).toEqual({ itemId: '3001', color: 5, check: null });
  });
  it('Rebrickable colours: no LDraw match (listed or not in the catalog) is check and keeps the part, never picks a colour', () => {
    const r = rowsFromRebrickable(cat, [{ part: '3001', color: 43, qty: 1 }, { part: '3001', color: 9999, qty: 1 }, { part: '3001', color: -1, qty: 1 }, { part: '3001', color: 4, qty: 1 }]);
    expect(r.map((x) => [x.color, !!x.needsCheck])).toEqual([[16, true], [16, true], [16, true], [4, false]]);
    expect(r[0]!.needsCheck).toBe('Rebrickable colour 43 has no LDraw match');
  });
  it('Rebrickable parts: unknown part number with two BrickLink matches is check; with one match it’s used and not flagged for the colour we do have', () => {
    expect(rowsFromRebrickable(cat, [{ part: '970x', color: 4, qty: 1 }])[0]!.needsCheck).toMatch(/more than one LDraw part/);
    expect(rowsFromRebrickable(cat, [{ part: 'nope', color: 4, qty: 1 }])[0]).toMatchObject({ part: 'nope', needsCheck: 'BrickLink nope isn’t in the LDraw library' });
    expect(rowsFromRebrickable(cat, [{ part: '3023', color: 4, qty: 1 }])[0]!.needsCheck).toBeNull();
  });
});

describe('mergeRows', () => {
  it('adds quantities of the same part, colour and condition and keeps every reason once — one INSERT can’t hold the same key twice', () => {
    const base = { color: 4, condition: 'new' as const, source: 'bricklink' };
    const out = mergeRows([{ ...base, part: '3001', qty: 2, needsCheck: null }, { ...base, part: '3001', qty: 3, needsCheck: 'a' }, { ...base, part: '3001', qty: 1, needsCheck: 'a' }, { ...base, part: '3001', condition: 'used' as const, qty: 1, needsCheck: null }, { ...base, part: '3004', qty: 1, needsCheck: null }]);
    expect(out.map((r) => [r.part, r.condition, r.qty, r.needsCheck])).toEqual([['3001', 'new', 6, 'a'], ['3001', 'used', 1, null], ['3004', 'new', 1, null]]);
  });
});
