// Build this (09-04 · 09-06): 일부만 가진 부품 · 색을 모르는 줄 · 내가 고른 색. 파일 · DB 없이 순수 함수만
import { describe, expect, it } from 'vitest';
import type { Catalog } from '@lefa/pipeline/catalog';
import { compareLines } from '../src/lib/parts/build-compare';
import { colourIssue, lineKey, palette } from '../src/lib/parts/colour-choice';
import { compare } from '../src/lib/parts/compare';

describe('compare — partly owned parts', () => {
  it('counts what you own up to what the model needs, and the rest is missing', () => {
    const { rows, summary } = compare([{ part: '3001', color: 4, qty: 10 }], [{ part: '3001', color: 4, qty: 4 }]);
    expect(rows[0]).toMatchObject({ need: 10, have: 4, missing: 6, status: 'missing' });
    expect(summary).toMatchObject({ needPieces: 10, havePieces: 4, missingPieces: 6, missingKinds: 1, haveKinds: 0, checkKinds: 0 });
  });
  it('owning more than needed is “have all”, and the extra isn’t carried to another colour', () => {
    const { rows } = compare([{ part: '3001', color: 4, qty: 2 }, { part: '3001', color: 1, qty: 2 }], [{ part: '3001', color: 4, qty: 9 }]);
    expect(rows.find((r) => r.color === 4)).toMatchObject({ have: 2, missing: 0, status: 'have' });
    expect(rows.find((r) => r.color === 1)).toMatchObject({ have: 0, missing: 2, status: 'missing' });
  });
  it('adds up the same part in two inventory lines (new + used) and ignores empty lines', () => {
    const { rows } = compare([{ part: '3004', color: 0, qty: 5 }], [{ part: '3004', color: 0, qty: 2 }, { part: '3004', color: 0, qty: 1 }, { part: '3004', color: 0, qty: 0 }, { part: '3004', color: 0, qty: -3 }]);
    expect(rows[0]).toMatchObject({ have: 3, missing: 2 });
  });
  it('a partly owned part you also hold as a line to check is check, but only the sure part counts as owned', () => {
    const { rows } = compare([{ part: '3023b', color: 72, qty: 6 }], [{ part: '3023b', color: 72, qty: 2 }, { part: '3023', color: 72, qty: 3, needsCheck: 'two matches' }]);
    expect(rows[0]).toMatchObject({ have: 2, missing: 4, similar: 3, status: 'check' });
  });
});

describe('compare — a colour we don’t know is check, not missing (09-04)', () => {
  it('main colour (16) can’t be matched to anything you own: have 0, check, and what you own in other colours is only a hint', () => {
    const { rows, summary } = compare([{ part: '3001', color: 16, qty: 5, colour: 'unknown' }], [{ part: '3001', color: 4, qty: 3 }, { part: '3001', color: 16, qty: 5 }]);
    expect(rows[0]).toMatchObject({ have: 0, missing: 5, similar: 5, status: 'check', colour: 'unknown' });
    expect(summary).toMatchObject({ checkKinds: 1, missingKinds: 0, haveKinds: 0, havePieces: 0 });
  });
  it('is check even when you own nothing at all (it used to say missing)', () => {
    expect(compare([{ part: '3001', color: 16, qty: 5, colour: 'unknown' }], []).rows[0]).toMatchObject({ status: 'check', similar: 0, missing: 5 });
  });
  it('a real colour with no BrickLink match is check only while something is still missing', () => {
    const need = [{ part: '3001', color: 179, qty: 4, colour: 'nomatch' as const }];
    expect(compare(need, [{ part: '3001', color: 179, qty: 1 }]).rows[0]).toMatchObject({ have: 1, missing: 3, status: 'check' });
    expect(compare(need, [{ part: '3001', color: 179, qty: 4 }]).rows[0]).toMatchObject({ have: 4, missing: 0, status: 'have' });
  });
  it('parts you imported with a colour that didn’t match (kept as 16) show up as similar, never as owned', () => {
    const { rows } = compare([{ part: '3001', color: 4, qty: 5 }], [{ part: '3001', color: 16, qty: 5, needsCheck: 'Rebrickable colour 9999 has no LDraw match' }]);
    expect(rows[0]).toMatchObject({ have: 0, missing: 5, similar: 5, status: 'check' });
  });
});

describe('colourIssue', () => {
  const cat = { builtAt: '', parts: {}, colors: { 4: ['Red', '#B40000'], 179: ['Flat Silver', '#898788'] } } as Catalog;
  it('flags main colour, edge colour and codes nobody knows', () => {
    expect(colourIssue(16, 'Main Colour', cat)).toBe('unknown'); expect(colourIssue(24, 'Edge Colour', cat)).toBe('unknown');
    expect(colourIssue(9999, 'Colour 9999', cat)).toBe('unknown');
  });
  it('trusts a name the model file gave even if the catalog is empty', () => {
    expect(colourIssue(4, 'Red', { builtAt: '', parts: {}, colors: {} })).toBeNull();
    expect(colourIssue(4, 'Red', null)).toBeNull();
  });
  it('a colour that exists but has no BrickLink colour is “nomatch”', () => {
    expect(colourIssue(179, 'Flat Silver', cat)).toBe('nomatch'); expect(colourIssue(4, 'Red', cat)).toBeNull();
  });
});

describe('palette', () => {
  it('lists common colours first, hides main/edge colour, and keeps the rest by name', () => {
    const cat = { builtAt: '', parts: {}, colors: { 16: ['Main Colour', '#ff0'], 24: ['Edge Colour', '#777'], 179: ['Flat Silver', '#888'], 15: ['White', '#fff'], 0: ['Black', '#000'], 85: ['Dark Purple', '#3f3691'], 4: ['Red', '#b40000'] } } as Catalog;
    const p = palette(cat).map((c) => c.code);
    expect(p).not.toContain(16); expect(p).not.toContain(24);
    expect(p.slice(0, 3)).toEqual([0, 15, 4]); // 검정 · 흰색 · 빨강이 앞에
    expect(p.indexOf(85)).toBeLessThan(p.indexOf(179)); // BrickLink와 짝이 있는 색이 짝 없는 색보다 앞
  });
});

describe('compareLines — the colour you chose (09-06)', () => {
  const lines = [
    { part: '3001', color: 16, qty: 4, issue: 'unknown' as const },
    { part: '3001', color: 4, qty: 6, issue: null },
    { part: '3023', color: 179, qty: 2, issue: 'nomatch' as const },
  ];
  const have = [{ part: '3001', color: 1, qty: 4 }, { part: '3001', color: 4, qty: 3 }];
  it('without a choice the unknown line is check and the BOM lines keep their own colour', () => {
    const { rows, summary } = compareLines(lines, have);
    expect(rows.get(lineKey('3001', 16))).toMatchObject({ color: 16, lineColor: 16, chosen: false, status: 'check', colour: 'unknown', have: 0, missing: 4 });
    expect(rows.get(lineKey('3001', 4))).toMatchObject({ have: 3, missing: 3, status: 'missing' });
    expect(rows.get(lineKey('3023', 179))).toMatchObject({ status: 'check', colour: 'nomatch', missing: 2 });
    expect(summary).toMatchObject({ needPieces: 12, havePieces: 3, missingPieces: 9, kinds: 3, checkKinds: 2, missingKinds: 1 });
  });
  it('a chosen colour is compared like any real colour: blue, which you own 4 of, makes the line “have all”', () => {
    const { rows, summary } = compareLines(lines, have, new Map([[lineKey('3001', 16), 1]]));
    expect(rows.get(lineKey('3001', 16))).toMatchObject({ color: 1, lineColor: 16, chosen: true, status: 'have', colour: null, have: 4, missing: 0 });
    expect(summary).toMatchObject({ havePieces: 7, missingPieces: 5, haveKinds: 1 });
  });
  it('a chosen colour with no stock is plain missing (and not check any more)', () => {
    const r = compareLines(lines, have, new Map([[lineKey('3001', 16), 15]])).rows.get(lineKey('3001', 16))!;
    expect(r).toMatchObject({ color: 15, status: 'missing', have: 0, missing: 4, chosen: true });
  });
  it('when the chosen colour is one the model already uses, the lines share the stock and each line gets its own share', () => {
    const { rows } = compareLines(lines, have, new Map([[lineKey('3001', 16), 4]])); // 빨강 4 + 6 = 10, 가진 것 3
    expect(rows.get(lineKey('3001', 4))).toMatchObject({ have: 3, missing: 3 }); // 원래 빨강이던 줄이 먼저 가져가고
    expect(rows.get(lineKey('3001', 16))).toMatchObject({ have: 0, missing: 4, chosen: true }); // 고른 줄은 남는 것을 받는다
    // 합계는 묶음 기준과 같다: 필요 10, 가진 3
    const total = [...rows.values()].filter((r) => r.part === '3001'); expect(total.reduce((s, r) => s + r.have, 0)).toBe(3); expect(total.reduce((s, r) => s + r.missing, 0)).toBe(7);
  });
  it('choosing never changes the line it came from: the row stays keyed by the original colour', () => {
    const { rows } = compareLines(lines, have, new Map([[lineKey('3001', 16), 1]]));
    expect([...rows.keys()].sort()).toEqual([lineKey('3001', 16), lineKey('3001', 4), lineKey('3023', 179)].sort());
    expect(lines[0]).toEqual({ part: '3001', color: 16, qty: 4, issue: 'unknown' });
  });
});
