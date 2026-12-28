// 구매 계획의 수량 · 가격 배정 (PRD v1 R1~R3 · T01 · T03 · T04 · T05): 순수 함수만 (optimize)
// 부품 하나를 사는 가장 싼 방법: 수량이 충분하면(qty ≥ need) 단일 후보도 충족, 둘 다 허용이면 두 목록을 합쳐 싼 값부터 채운다
import { describe, expect, it } from 'vitest';
import type { Catalog } from '@lefa/pipeline/catalog';
import { DEFAULT_PREFS, enoughOf, marketNeeds, optimize, planFileSummary, planItems, type Market, type PlanInput, type Quote } from '../src/lib/parts/optimize';

const cat: Catalog = {
  builtAt: '', colors: { 0: ['Black', '#000000'], 4: ['Red', '#FF0000'], 1: ['Blue', '#0000FF'] },
  parts: { '3001': ['Brick 2 x 4', '3001', null], '3023': ['Plate 1 x 2', '3023', null], '3069b': ['Tile 1 x 2', '3069b', null] },
};
type Row = [unit: number, qty: number, lots?: number, ladder?: [number, number][]];
/** 시세 표: "item:blColor:cond" → [단가, 수량, lot 수, lot 목록] */
function market(table: Record<string, Row | null>): Market {
  return {
    quote: (i, c, d) => { const k = `${i}:${c}:${d}`; if (!(k in table)) return undefined; const v = table[k]; return v ? { unit: v[0], min: null, qty: v[1], lots: v[2] ?? 10, ...(v[3] ? { ladder: v[3] } : {}) } satisfies Quote : null; },
    colors: () => undefined,
  };
}
const input = (o: Partial<PlanInput>): PlanInput => ({ lines: [], owned: [], ownedSubtracted: false, demand: new Map(), usage: null, prefs: { ...DEFAULT_PREFS, visible: 'any' }, cat, ...o });
const line = (qty: number, extra: object = {}) => ({ part: '3069b', color: 4, qty, ...extra });

describe('T01 · enough supply decides, not twice the supply', () => {
  // 100개 필요, 새것 220개 × 120원, 중고 150 · 199 · 200개 × 50원, 둘 다 허용 → 세 경우 모두 5,000원. 새것 고정이면 12,000원
  for (const used of [150, 199, 200]) {
    it(`used ${used} × 50 and new 220 × 120, both allowed: 5,000`, () => {
      const p = optimize(input({ lines: [line(100)] }), market({ '3069b:5:N': [120, 220], '3069b:5:U': [50, used] }));
      expect(p.lines[0]!.cost).toBe(5000);
      expect(p.lines[0]!.buys.map((b) => [b.qty, b.condition])).toEqual([[100, 'U']]);
      expect(p.totals.cost).toBe(5000);
    });
  }
  it('new only (forced on the line): 12,000, never the used list', () => {
    for (const used of [150, 199, 200]) {
      const p = optimize(input({ lines: [line(100, { cond: 'new' })] }), market({ '3069b:5:N': [120, 220], '3069b:5:U': [50, used] }));
      expect(p.lines[0]!.cost).toBe(12000);
      expect(p.lines[0]!.buys.map((b) => b.condition)).toEqual(['N']);
    }
  });
  it('no 15% rule: a slightly cheaper used list wins when it covers the quantity', () => {
    const p = optimize(input({ lines: [line(10)] }), market({ '3069b:5:N': [20, 500], '3069b:5:U': [18, 500] }));
    expect(p.lines[0]!.buys.map((b) => [b.condition, b.unit])).toEqual([['U', 18]]);
  });
  it('same cost: new first (fewest changes from the original)', () => {
    const p = optimize(input({ lines: [line(10)] }), market({ '3069b:5:N': [20, 500], '3069b:5:U': [20, 500] }));
    expect(p.lines[0]!.buys.map((b) => b.condition)).toEqual(['N']);
  });
  it('stock and rarity: enough means qty ≥ need; the 2x / 5x steps only tell how scarce it is', () => {
    expect(enoughOf({ unit: 1, min: null, qty: 100, lots: 1 }, 100)).toBe(true);
    expect(enoughOf({ unit: 1, min: null, qty: 99, lots: 1 }, 100)).toBe(false);
    const p = optimize(input({ lines: [line(100, { cond: 'new' })] }), market({ '3069b:5:N': [10, 100, 1] }));
    expect(p.lines[0]!.buys[0]!.rarity).toBe('rare'); // 구하기는 해도 아슬아슬하다는 안내만
    expect(p.lines[0]!.short).toBe(0);
  });
  it('marketNeeds stops asking once one list covers the need (no 2x demand)', () => {
    const m = market({ '3069b:5:N': [120, 220], '3069b:5:U': [50, 150] });
    expect(marketNeeds(input({ lines: [line(100)] }), m).quotes).toEqual([]);
  });
});

describe('T04 · both lists together, never a lower subtotal for an incomplete choice', () => {
  const m = market({ '3069b:5:N': [100, 40], '3069b:5:U': [50, 60] });
  it('used 60 × 50 + new 40 × 100, both allowed: 7,000 from two buys', () => {
    const l = optimize(input({ lines: [line(100)] }), m).lines[0]!;
    expect(l.cost).toBe(7000);
    expect(l.buys.map((b) => [b.qty, b.condition, b.cost])).toEqual([[60, 'U', 3000], [40, 'N', 4000]]);
    expect(l.short).toBe(0);
  });
  it('used only: 40 short, 3,000 confirmed — the file still asks for the whole 100', () => {
    const p = optimize(input({ lines: [line(100, { cond: 'used' })] }), m);
    const l = p.lines[0]!;
    expect([l.short, l.cost]).toEqual([40, 3000]);
    expect(l.buys.map((b) => [b.qty, b.condition, b.short])).toEqual([[100, 'U', 40]]);
    expect(p.totals).toMatchObject({ cost: 3000, shortPieces: 40, complete: false });
    expect(planItems(p)[0]).toMatchObject({ qty: 100, condition: 'used' }); // 수량을 임의로 줄이지 않는다
  });
  it('a complete list is not undercut by an incomplete one (used-only 3,000 is not "cheaper" than 7,000)', () => {
    const p = optimize(input({ lines: [line(100)] }), m);
    expect(p.totals.complete).toBe(true);
    expect(p.totals.cost).toBe(7000);
  });
  it('nothing for sale in the allowed state: short for the whole quantity, no price', () => {
    const l = optimize(input({ lines: [line(5, { cond: 'used' })] }), market({ '3069b:5:N': [10, 500], '3069b:5:U': null })).lines[0]!;
    expect([l.short, l.cost]).toEqual([5, null]);
  });
});

describe('T03 · one list of offers is used once across original lines', () => {
  // 서로 다른 원본 두 줄이 같은 품목 · 색 · 상태로 매핑, 각 1개, 매물 1개 × 10원과 2개 × 145원 → 합계 155원 (20원 아님)
  const bl = { itemId: '3069b', color: 5 };
  const lots = market({ '3069b:5:N': [100, 3, 2, [[1, 10], [2, 145]]] });
  it('lowest basis: 10 + 145 = 155, shared by the two lines in proportion to their quantity (77.5 each)', () => {
    const p = optimize(input({ basis: 'lowest', prefs: { ...DEFAULT_PREFS, visible: 'new' }, lines: [{ part: '3069b', color: 4, qty: 1, bl }, { part: '3069b', color: 1, qty: 1, bl }] }), lots);
    expect(p.lines.map((l) => l.cost)).toEqual([77.5, 77.5]);
    expect(p.totals.cost).toBe(155);
  });
  it('three lines of 1, 2 and 3 pieces split one group cost 1 : 2 : 3, and the lines add up to the group', () => {
    const m = market({ '3069b:5:N': [100, 10, 3, [[1, 10], [2, 20], [3, 30], [4, 40]]] });
    const p = optimize(input({ basis: 'lowest', prefs: { ...DEFAULT_PREFS, visible: 'new' }, lines: [1, 2, 3].map((q, i) => ({ part: '3069b', color: [4, 1, 0][i]!, qty: q, bl })) }), m);
    // ladder는 [수량, 단가]: 싼 값부터 6개 = 1×10 + 2×20 + 3×30 = 140
    expect(p.totals.cost).toBe(140);
    p.lines.map((l) => l.cost).forEach((c, i) => expect(c).toBeCloseTo([140 / 6, 280 / 6, 70][i]!, 5));
    expect(p.lines.reduce((s, l) => s + l.cost!, 0)).toBeCloseTo(140, 5);
  });
  it('a third piece than the offers hold is short, not a repeat of the cheapest', () => {
    const p = optimize(input({ basis: 'lowest', prefs: { ...DEFAULT_PREFS, visible: 'new' }, lines: [{ part: '3069b', color: 4, qty: 2, bl }, { part: '3069b', color: 1, qty: 2, bl }] }), lots);
    expect(p.totals).toMatchObject({ cost: 10 + 145 * 2, shortPieces: 1 });
  });
});

describe('T05 · a list that already subtracted my parts', () => {
  const owned = [{ part: '3069b', color: 4, qty: 30 }];
  const lines = [line(70, { full: 100 })];
  const demand = new Map([['3069b:4', 100]]);
  const m = market({ '3069b:5:N': [10, 5000, 50] });
  it('keeps buying 70 of 100 (30 are mine), and does not subtract the 30 again', () => {
    const l = optimize(input({ lines, owned, demand, ownedSubtracted: true }), m).lines[0]!;
    expect([l.need, l.ownSame, l.buys.reduce((s, b) => s + b.qty, 0)]).toEqual([100, 30, 70]);
  });
  it('turning my parts off restores the original 100', () => {
    const p = optimize(input({ lines, owned, demand, ownedSubtracted: true, prefs: { ...DEFAULT_PREFS, visible: 'any', useMyParts: false } }), m);
    const l = p.lines[0]!;
    expect([l.need, l.ownSame, l.buys.reduce((s, b) => s + b.qty, 0)]).toEqual([100, 0, 100]);
    expect(p.totals.cost).toBe(1000);
  });
  it('an older list without the original quantity behaves as before', () => {
    const l = optimize(input({ lines: [line(70)], owned, demand, ownedSubtracted: true }), m).lines[0]!;
    expect([l.need, l.ownSame, l.buys.reduce((s, b) => s + b.qty, 0)]).toEqual([70, 0, 70]);
  });
});

describe('T10 · the two purchase files never share an item (rare + rest = whole, no overlap)', () => {
  // 3001 새것 재고 120개: 보이는 98 + 숨은 2를 합친 100개로 한 번만 가른다 (슬롯별로 가르면 98은 희귀, 2는 나머지로 갈라진다)
  const m = market({ '3069b:5:N': [10, 120, 20, [[120, 10]]] });
  it('a visible and a hidden slot of the same item go to one file', () => {
    const p = optimize(input({ prefs: { ...DEFAULT_PREFS, visible: 'new' }, lines: [line(100, { bl: { itemId: '3069b', color: 5 } })], usage: new Map([['3069b:4', { total: 100, hidden: 2 }]]) }), m);
    expect(p.lines[0]!.buys.length).toBeGreaterThan(1); // 보이는 자리와 숨은 자리가 따로 살 줄로 나뉜다
    const whole = planItems(p, 'all'); const rare = planItems(p, 'rare'); const rest = planItems(p, 'rest');
    expect(whole).toHaveLength(1);
    expect(rare.length + rest.length).toBe(1);
    expect([...rare, ...rest].reduce((n, i) => n + i.qty, 0)).toBe(whole[0]!.qty);
    expect(planFileSummary(p)).toMatchObject({ overlap: 0, splitMatches: true });
  });
});

describe('T05 · pieces I already received are not mine', () => {
  it('qty 7 of full 12 with 3 already received (full = 9): turning my parts off buys 9, not 12, and owned stays 5', () => {
    const l = optimize(input({ lines: [line(4, { full: 9 })], owned: [{ part: '3069b', color: 4, qty: 5 }], demand: new Map([['3069b:4', 9]]), ownedSubtracted: true }), market({ '3069b:5:N': [10, 5000, 50] })).lines[0]!;
    expect([l.need, l.ownSame, l.buys.reduce((s, b) => s + b.qty, 0)]).toEqual([9, 5, 4]);
    const off = optimize(input({ lines: [line(4, { full: 9 })], owned: [{ part: '3069b', color: 4, qty: 5 }], demand: new Map([['3069b:4', 9]]), ownedSubtracted: true, prefs: { ...DEFAULT_PREFS, useMyParts: false } }), market({ '3069b:5:N': [10, 5000, 50] })).lines[0]!;
    expect(off.buys.reduce((s, b) => s + b.qty, 0)).toBe(9);
  });
});

describe('the plan total is a complete total only when every piece is priced', () => {
  const m = market({ '3069b:5:N': [10, 5000, 50] });
  it('all priced → complete, with a cost', () => {
    const p = optimize(input({ lines: [line(3)] }), m);
    expect(p.totals).toMatchObject({ complete: true, shortPieces: 0, unconfirmedPieces: 0, cost: 30 });
  });
  it('a line nobody sells, or too few for sale → not complete, the cost counts only what is priced', () => {
    const noOne = optimize(input({ lines: [line(3), { part: '3001', color: 4, qty: 2 }] }), market({ '3069b:5:N': [10, 5000, 50], '3001:5:N': null }));
    expect(noOne.totals.complete).toBe(false);
    expect(noOne.totals.cost).toBe(30);
    const few = optimize(input({ lines: [line(10)] }), market({ '3069b:5:N': [10, 4, 2] }));
    expect(few.totals).toMatchObject({ complete: false, shortPieces: 6 });
  });
});

describe('pieces left out of the total: a line with no price counts in full, not only short and unconfirmed pieces', () => {
  it('40 short on one line and 7 never looked up on another: 47 of 107 pieces', () => {
    const p = optimize(input({ lines: [line(100, { cond: 'used' }), { part: '3023', color: 0, qty: 7 }] }), market({ '3069b:5:U': [50, 60] }));
    expect(p.totals).toMatchObject({ buyPieces: 107, cost: 3000, shortPieces: 40, unconfirmedPieces: 0, unpricedPieces: 47, complete: false });
  });
  it('everything priced: nothing is left out', () => {
    const p = optimize(input({ lines: [line(10)] }), market({ '3069b:5:N': [100, 40], '3069b:5:U': [50, 60] }));
    expect(p.totals).toMatchObject({ unpricedPieces: 0, complete: true });
  });
});
