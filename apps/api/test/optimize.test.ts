// 부품 구매 최적화 (lib/parts/optimize) — 식별 · 내 부품 나누기 · 안 보이는 자리의 색 · 조건 · 몰드 · 희소도 · 먼저 볼 줄 · BrickLink 줄
import { describe, expect, it } from 'vitest';
import type { Catalog } from '@lefa/pipeline/catalog';
import { DEFAULT_PREFS, marketNeeds, NO_MARKET, optimize, planItems, rarityOf, type Market, type PlanInput, type Quote } from '../src/lib/parts/optimize';

// LDraw 4 = Red(BL 5), 1 = Blue(BL 7), 71 = Light Bluish Gray(BL 86), 0 = Black(BL 11)
const cat: Catalog = {
  builtAt: '', colors: { 0: ['Black', '#000000'], 1: ['Blue', '#0000FF'], 4: ['Red', '#FF0000'], 71: ['Light Bluish Grey', '#A0A5A9'] },
  parts: {
    '3001': ['Brick 2 x 4', '3001', null], '3023': ['Plate 1 x 2', '3023', null], '3023b': ['Plate 1 x 2 with Groove', '3023b', null],
    '3069b': ['Tile 1 x 2', '3069b', null], '99999': ['Mystery part', null, null],
  },
};
/** 시세 표: "item:blColor:cond" → [단가, 수량, lot 수] */
function market(table: Record<string, [number, number, number] | null>, colors: Record<string, number[]> = {}): Market {
  return {
    quote: (i, c, d) => { const k = `${i}:${c}:${d}`; if (!(k in table)) return undefined; const v = table[k]; return v ? { unit: v[0], min: null, qty: v[1], lots: v[2] } satisfies Quote : null; },
    colors: (i) => (i in colors ? colors[i]!.map((color, n) => ({ color, qty: 1000 - n })) : undefined),
  };
}
const input = (o: Partial<PlanInput>): PlanInput => ({ lines: [], owned: [], ownedSubtracted: false, demand: new Map(), usage: null, prefs: DEFAULT_PREFS, cat, ...o });

describe('optimize', () => {
  it('uses my parts of the same colour for visible spots first, then my other colours for hidden spots, and buys the rest', () => {
    const p = optimize(input({
      lines: [{ part: '3001', color: 4, qty: 10 }],
      // 10개 중 6개가 안 보인다. 빨강 3개 · 검정 4개를 갖고 있다
      usage: new Map([['3001:4', { total: 10, hidden: 6 }]]),
      demand: new Map([['3001:4', 10]]),
      owned: [{ part: '3001', color: 4, qty: 3 }, { part: '3001', color: 0, qty: 4 }],
    }), market({ '3001:5:N': [100, 500, 20], '3001:5:U': [60, 500, 20], '3001:86:N': [40, 9000, 80], '3001:86:U': [30, 9000, 80], '3001:11:N': [50, 900, 40], '3001:11:U': [45, 900, 40] }, { 3001: [86, 11, 5] }));
    const l = p.lines[0]!;
    expect([l.ownSame, l.ownOther, l.hidden]).toEqual([3, [{ part: '3001', color: 0, qty: 4 }], 6]);
    // 보이는 4 - 내 빨강 3 = 빨강 1개를 새것으로, 안 보이는 6 - 내 검정 4 = 2개를 가장 싼 색(LBG 중고)으로
    expect(l.buys.map((b) => [b.qty, b.blColor, b.condition, b.hidden])).toEqual([[1, 5, 'N', false], [2, 86, 'U', true]]);
    expect(l.buys[1]!.reasons.map((r) => r.kind)).toEqual(['hidden_color', 'condition']);
    expect([l.naive, l.cost]).toEqual([1000, 160]);
    expect(p.savings).toEqual({ owned: 300, ownAnyColor: 400, hiddenColor: 140, condition: 0, mould: 0 });
    expect(p.totals).toMatchObject({ naive: 1000, cost: 160, pieces: 10, buyPieces: 3, hiddenPieces: 6, ownedPieces: 7 });
  });

  it('a "missing parts" list does not subtract my parts twice, and parts the rest of the model uses are not reused', () => {
    const lines = [{ part: '3001', color: 4, qty: 5 }];
    const owned = [{ part: '3001', color: 4, qty: 3 }, { part: '3001', color: 0, qty: 6 }];
    // 모델 전체: 빨강 8개(내 3개는 이미 뺐다), 검정 4개(내 6개 중 4개는 모델의 검정 자리에 쓴다)
    const demand = new Map([['3001:4', 8], ['3001:0', 4]]);
    const usage = new Map([['3001:4', { total: 5, hidden: 5 }]]);
    const p = optimize(input({ lines, owned, demand, usage, ownedSubtracted: true }), NO_MARKET);
    expect([p.lines[0]!.ownSame, p.lines[0]!.ownOther]).toEqual([0, [{ part: '3001', color: 0, qty: 2 }]]);
    expect(p.lines[0]!.buys.map((b) => [b.qty, b.hidden, b.condition])).toEqual([[3, true, 'X']]);
    // 내 부품을 쓰지 않기로 하면 아무것도 빼지 않는다
    expect(optimize(input({ lines, owned, demand, usage, prefs: { ...DEFAULT_PREFS, useMyParts: false } }), NO_MARKET).lines[0]!.buys[0]!.qty).toBe(5);
  });

  it('keeps visible parts in their colour and new, unless used is clearly cheaper and allowed', () => {
    const m = market({ '3069b:5:N': [20, 3000, 50], '3069b:5:U': [18, 3000, 50] });
    const line = [{ part: '3069b', color: 4, qty: 10 }];
    expect(optimize(input({ lines: line }), m).lines[0]!.buys[0]).toMatchObject({ blColor: 5, condition: 'N', unit: 20, maxPrice: 30 });
    // 중고 허용: 10%만 싸면 새것 그대로, 15% 넘게 싸면 중고
    expect(optimize(input({ lines: line, prefs: { ...DEFAULT_PREFS, visible: 'any' } }), m).lines[0]!.buys[0]!.condition).toBe('N');
    const cheap = market({ '3069b:5:N': [20, 3000, 50], '3069b:5:U': [12, 3000, 50] });
    const b = optimize(input({ lines: line, prefs: { ...DEFAULT_PREFS, visible: 'any', strictness: 'tight' } }), cheap).lines[0]!.buys[0]!;
    expect([b.condition, b.unit, b.maxPrice]).toEqual(['U', 12, 14.4]);
  });

  it('picks another mould of the same part when it is cheaper, and prefers enough supply over the lowest price', () => {
    const m = market({ '3023:5:N': [10, 40, 2], '3023b:5:N': [12, 5000, 60] });
    const l = optimize(input({ lines: [{ part: '3023', color: 4, qty: 30 }] }), m).lines[0]!;
    // 3023은 더 싸지만 40개뿐(30개의 2배가 안 된다) → 충분히 있는 3023b
    expect(l.buys[0]).toMatchObject({ itemId: '3023b', unit: 12, rarity: 'common' });
    expect(l.buys[0]!.reasons[0]!.kind).toBe('mould');
    expect(optimize(input({ lines: [{ part: '3023', color: 4, qty: 30 }], prefs: { ...DEFAULT_PREFS, moulds: false } }), m).lines[0]!.buys[0]).toMatchObject({ itemId: '3023', rarity: 'rare' });
  });

  it('flags lines to look at first: unmatched, unavailable, rare and the few lines that make up most of the cost', () => {
    const m = market({ '3001:5:N': [500, 10000, 100], '3069b:5:N': [5, 10000, 100], '3023:5:N': [5, 3, 1], '3023b:5:N': null });
    const p = optimize(input({ lines: [{ part: '3001', color: 4, qty: 10 }, { part: '3069b', color: 4, qty: 10 }, { part: '3023', color: 4, qty: 10 }, { part: '973pr9999', color: 4, qty: 1 }] }), m);
    expect(p.review).toEqual([
      { part: '973pr9999', color: 4, why: 'check' },
      { part: '3023', color: 4, why: 'rare' },
      { part: '3001', color: 4, why: 'costly', share: 0.98 },
    ]);
    expect(p.lines.find((l) => l.part === '973pr9999')).toMatchObject({ confidence: 'check', cost: null });
    expect(p.totals).toMatchObject({ priced: 3, unpriced: 1, naive: null });
  });

  it('asks the market a little at a time: the colour list, then the most common colour used, and stops once there is enough', () => {
    const inp = input({ lines: [{ part: '3001', color: 4, qty: 4 }], usage: new Map([['3001:4', { total: 4, hidden: 4 }]]) });
    const ask = (m: Market) => marketNeeds(inp, m).quotes.map((q) => `${q.itemId}:${q.blColor}:${q.cond}`);
    // 1: 색 목록과 견줄 값(원래 색 새것)
    const first = marketNeeds(inp, NO_MARKET);
    expect([first.colors, ask(NO_MARKET)]).toEqual([['3001'], ['3001:5:N']]);
    // 2: 가장 많이 나온 색의 중고 하나
    const colours = { 3001: [86, 11, 5, 1, 2, 3] };
    expect(ask(market({ '3001:5:N': [9, 99, 9] }, colours))).toEqual(['3001:86:U']);
    // 충분히 있으면 끝 — 안 보이는 줄 하나에 BrickLink 3번
    expect(marketNeeds(inp, market({ '3001:5:N': [9, 99, 9], '3001:86:U': [1, 500, 30] }, colours))).toEqual({ colors: [], quotes: [] });
    // 모자라면 같은 색 새것, 그다음 색 …
    expect(ask(market({ '3001:5:N': [9, 99, 9], '3001:86:U': [1, 3, 1] }, colours))).toEqual(['3001:86:N']);
    expect(ask(market({ '3001:5:N': [9, 99, 9], '3001:86:U': null, '3001:86:N': [1, 2, 1] }, colours))).toEqual(['3001:11:U']);
  });

  it('asks about other moulds only when the original one can’t fill the line', () => {
    const inp = input({ lines: [{ part: '3023', color: 4, qty: 30 }] });
    // 새것만 본다 (중고는 "중고를 허용하면" 안내용으로 따로 묻는다 — 아래 테스트)
    const ask = (m: Market) => marketNeeds(inp, m).quotes.filter((q) => q.cond === 'N').map((q) => `${q.itemId}:${q.blColor}:${q.cond}`);
    expect(ask(NO_MARKET)).toEqual(['3023:5:N']);
    expect(ask(market({ '3023:5:N': [5, 5000, 80] }))).toEqual([]); // 충분하다 — 3023b는 묻지 않는다
    expect(ask(market({ '3023:5:N': [5, 20, 2] }))).toEqual(['3023b:5:N']); // 모자라다
  });

  it('with new only, compares used prices for the costliest lines and says what allowing used would save', () => {
    const inp = input({ lines: [{ part: '3001', color: 4, qty: 2 }, { part: '3069b', color: 4, qty: 10 }, { part: '3023', color: 4, qty: 1 }] });
    const ask = (m: Market) => marketNeeds({ ...inp, prefs: { ...DEFAULT_PREFS, moulds: false } }, m).quotes.map((q) => `${q.itemId}:${q.blColor}:${q.cond}`);
    // 새것 시세를 다 알기 전에는 중고를 묻지 않는다
    expect(ask(market({ '3001:5:N': [5000, 100, 9] }))).toEqual(['3069b:5:N', '3023:5:N']);
    // 다 알면 비용이 큰 줄부터 (새것이 없는 줄이 맨 앞) 중고
    const n: Record<string, [number, number, number] | null> = { '3001:5:N': [5000, 100, 9], '3069b:5:N': [10, 9000, 50], '3023:5:N': null };
    expect(ask(market(n))).toEqual(['3023:5:U', '3001:5:U', '3069b:5:U']);
    const p = optimize({ ...inp, prefs: { ...DEFAULT_PREFS, moulds: false } }, market({ ...n, '3001:5:U': [300, 500, 40], '3069b:5:U': [9.5, 9000, 50], '3023:5:U': [20, 300, 10] }));
    // 2×4: 새것 5000 → 중고 300 (줄 9,400 절약), 타일: 5%밖에 안 싸서 그대로, 3023: 중고로만 판다
    expect(p.used).toEqual({ saving: 9400, lines: 1, onlyUsed: 1, checked: 3 });
    expect(p.lines.every((l) => l.buys.every((b) => b.condition === 'N' || b.unit === null))).toBe(true); // 이 계획 자체는 새것만
    expect(optimize({ ...inp, prefs: { ...DEFAULT_PREFS, visible: 'any' } }, market(n)).used).toBeUndefined();
  });

  it('writes BrickLink lines with MAXPRICE, condition and the reasons, and splits hard-to-find lines', () => {
    const m = market({ '3001:5:N': [100, 5000, 50], '3023:5:N': [5, 10, 2] });
    const p = optimize(input({ lines: [{ part: '3001', color: 4, qty: 2 }, { part: '3023', color: 4, qty: 8 }] }), m);
    expect(planItems(p, 'rare').map((i) => i.itemId)).toEqual(['3023']);
    expect(planItems(p, 'rest')).toEqual([{ itemId: '3001', color: 5, qty: 2, condition: 'new', maxPrice: 150, remarks: 'LEFA: LDraw 3001/4' }]);
    expect(planItems(p).length).toBe(2);
  });

  it('rarity', () => {
    expect([rarityOf(undefined, 1), rarityOf(null, 1), rarityOf({ unit: 1, min: null, qty: 5, lots: 9 }, 3), rarityOf({ unit: 1, min: null, qty: 10, lots: 9 }, 3), rarityOf({ unit: 1, min: null, qty: 100, lots: 2 }, 3), rarityOf({ unit: 1, min: null, qty: 100, lots: 9 }, 3)])
      .toEqual(['unknown', 'unavailable', 'rare', 'scarce', 'scarce', 'common']);
  });
});
