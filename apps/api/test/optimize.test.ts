// 부품 구매 최적화 (lib/parts/optimize) — 식별 · 내 부품 나누기 · 안 보이는 자리의 색 · 조건 · 몰드 · 희소도 · 먼저 볼 줄 · BrickLink 줄
import { describe, expect, it } from 'vitest';
import type { Catalog } from '@lefa/pipeline/catalog';
import { DEFAULT_PREFS, marketNeeds, NO_MARKET, optimize, planItems, rarityOf, type Market, type PlanInput, type Quote } from '../src/lib/parts/optimize';
import { applyApprovals, approvalsForKind, substituteSummary } from '../src/lib/parts/substitutes';

// LDraw 4 = Red(BL 5), 1 = Blue(BL 7), 71 = Light Bluish Gray(BL 86), 0 = Black(BL 11)
const cat: Catalog = {
  builtAt: '', colors: { 0: ['Black', '#000000'], 1: ['Blue', '#0000FF'], 4: ['Red', '#FF0000'], 71: ['Light Bluish Grey', '#A0A5A9'] },
  parts: {
    '3001': ['Brick 2 x 4', '3001', null], '3023': ['Plate 1 x 2', '3023', null], '3023b': ['Plate 1 x 2 with Groove', '3023b', null],
    '3069b': ['Tile 1 x 2', '3069b', null], '99999': ['Mystery part', null, null], '3023c': ['~Moved to 3023', null, '3023'],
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
    // 보이는 4 - 내 빨강 3 = 빨강 1개를 새것으로, 안 보이는 6 - 내 검정 4 = 2개를 원래 색(빨강)의 중고로 — 다른 색은 제안일 뿐이다 (09-09)
    expect(l.buys.map((b) => [b.qty, b.blColor, b.condition, b.hidden])).toEqual([[1, 5, 'N', false], [2, 5, 'U', true]]);
    expect(l.buys[1]!.reasons.map((r) => r.kind)).toEqual(['condition']);
    expect([l.naive, l.cost]).toEqual([1000, 220]);
    expect(p.savings).toEqual({ owned: 300, ownAnyColor: 400, hiddenColor: 0, condition: 80, mould: 0 });
    // 제안: 안 보이는 자리는 LBG 중고로 바꾸면 60 줄어든다. 승인해야 계획에 들어간다
    const alt = l.buys[1]!.alts[0]!;
    expect([alt.kind, alt.id, alt.blColor, alt.condition, alt.unit, alt.saving]).toEqual(['colour', '3001:86', 86, 'U', 30, 60]);
    expect(l.buys[0]!.alts).toEqual([]);
    const ok = applyApprovals(p, [{ part: '3001', color: 4, hidden: true, altId: '3001:86' }]);
    expect(ok.lines[0]!.buys[1]).toMatchObject({ blColor: 86, unit: 30, sub: { altId: '3001:86', kind: 'colour', from: { blColor: 5, unit: 60 } } });
    expect(ok.lines[0]!.buys[1]!.reasons.map((r) => r.kind)).toEqual(['substitute', 'condition']);
    expect([ok.lines[0]!.cost, ok.totals.cost]).toEqual([160, 160]);
    expect(ok.savings).toEqual({ owned: 300, ownAnyColor: 400, hiddenColor: 60, condition: 80, mould: 0 });
    expect(ok.totals).toMatchObject({ naive: 1000, cost: 160, pieces: 10, buyPieces: 3, hiddenPieces: 6, ownedPieces: 7 });
    // 승인하지 않은 줄 · 없는 제안은 그대로 (같은 계획 객체)
    expect(applyApprovals(p, [])).toBe(p);
    expect(applyApprovals(p, [{ part: '3001', color: 4, hidden: true, altId: 'nope:1' }])).toBe(p);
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

  it('keeps visible parts in their colour and new, unless used is allowed and cheaper', () => {
    const m = market({ '3069b:5:N': [20, 3000, 50], '3069b:5:U': [18, 3000, 50] });
    const line = [{ part: '3069b', color: 4, qty: 10 }];
    expect(optimize(input({ lines: line }), m).lines[0]!.buys[0]).toMatchObject({ blColor: 5, condition: 'N', unit: 20, maxPrice: 30 });
    // 중고 허용: 수량이 충분하면 조금이라도 싼 쪽 (15% 규칙은 없다, PRD R2)
    expect(optimize(input({ lines: line, prefs: { ...DEFAULT_PREFS, visible: 'any' } }), m).lines[0]!.buys[0]!.condition).toBe('U');
    const cheap = market({ '3069b:5:N': [20, 3000, 50], '3069b:5:U': [12, 3000, 50] });
    const b = optimize(input({ lines: line, prefs: { ...DEFAULT_PREFS, visible: 'any', strictness: 'tight' } }), cheap).lines[0]!.buys[0]!;
    expect([b.condition, b.unit, b.maxPrice]).toEqual(['U', 12, 14.4]);
  });

  it('suggests another mould of the same part when the original can’t fill the line (enough supply beats the lowest price)', () => {
    const m = market({ '3023:5:N': [10, 25, 2], '3023b:5:N': [12, 5000, 60] });
    const l = optimize(input({ lines: [{ part: '3023', color: 4, qty: 30 }] }), m).lines[0]!;
    // 3023은 더 싸지만 25개뿐(30개가 모자란다) → 원래 번호로 계획하고(5개 부족), 충분히 있는 3023b는 제안으로. 모자란 줄은 절감액을 견주지 않는다
    expect(l.buys[0]).toMatchObject({ itemId: '3023', unit: 10, rarity: 'rare', qty: 30, short: 5 });
    expect(l.buys[0]!.alts).toHaveLength(1);
    const alt = l.buys[0]!.alts[0]!;
    expect(alt).toMatchObject({ itemId: '3023b', unit: 12, rarity: 'common', kind: 'mould', saving: null });
    // 무엇이 다른가: 모양(몰드 · LDraw 이름), 색은 같다
    expect(alt.diff).toEqual({ shape: 'mould', fromId: '3023', toId: '3023b', fromName: 'Plate 1 x 2', toName: 'Plate 1 x 2 with Groove', sameName: false, colourChanged: false, fromColour: 'Red', toColour: 'Red', hidden: false });
    // 승인하면 그것을 사고, BrickLink 줄에도 이유와 함께 들어간다. 승인 전에는 원래 번호 그대로
    expect(planItems(optimize(input({ lines: [{ part: '3023', color: 4, qty: 30 }] }), m)).map((i) => i.itemId)).toEqual(['3023']);
    const ok = applyApprovals(optimize(input({ lines: [{ part: '3023', color: 4, qty: 30 }] }), m), [{ part: '3023', color: 4, hidden: false, altId: '3023b:5' }]);
    expect(planItems(ok)).toMatchObject([{ itemId: '3023b', qty: 30, remarks: expect.stringContaining('You approved a substitute: other mould 3023b instead of 3023') }]);
    expect(ok.review.some((r) => r.why === 'rare')).toBe(false); // 이제 충분히 있다
    // 제안하지 않기로 하면 제안이 없다
    expect(optimize(input({ lines: [{ part: '3023', color: 4, qty: 30 }], prefs: { ...DEFAULT_PREFS, moulds: false } }), m).lines[0]!.buys[0]!.alts).toEqual([]);
  });

  it('flags lines to look at first: unmatched, unavailable, rare and the few lines that make up most of the cost', () => {
    const m = market({ '3001:5:N': [500, 10000, 100], '3069b:5:N': [5, 10000, 100], '3023:5:N': [5, 3, 1], '3023b:5:N': null });
    const p = optimize(input({ lines: [{ part: '3001', color: 4, qty: 10 }, { part: '3069b', color: 4, qty: 10 }, { part: '3023', color: 4, qty: 10 }, { part: '973pr9999', color: 4, qty: 1 }] }), m);
    expect(p.review).toEqual([
      { part: '973pr9999', color: 4, why: 'check' },
      { part: '3023', color: 4, why: 'rare' },
      { part: '3001', color: 4, why: 'costly', share: 0.987 },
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
    // 2×4: 새것 5000 → 중고 300 (줄 9,400 절약), 타일: 5%만 싸도 수량이 충분하면 중고(5 절약, 15% 규칙 없음), 3023: 중고로만 판다
    expect(p.used).toEqual({ saving: 9405, lines: 2, onlyUsed: 1, checked: 3 });
    expect(p.lines.every((l) => l.buys.every((b) => b.condition === 'N' || b.unit === null))).toBe(true); // 이 계획 자체는 새것만
    expect(optimize({ ...inp, prefs: { ...DEFAULT_PREFS, visible: 'any' } }, market(n)).used).toBeUndefined();
  });

  it('writes BrickLink lines with condition and the reasons (MAXPRICE only on request), and splits hard-to-find lines', () => {
    const m = market({ '3001:5:N': [100, 5000, 50], '3023:5:N': [5, 10, 2] });
    const p = optimize(input({ lines: [{ part: '3001', color: 4, qty: 2 }, { part: '3023', color: 4, qty: 8 }] }), m);
    expect(planItems(p, 'rare').map((i) => i.itemId)).toEqual(['3023']);
    // 상한가는 기본 꺼짐 (PRD S4), 켜면 MAXPRICE
    expect(planItems(p, 'rest')).toEqual([{ itemId: '3001', color: 5, qty: 2, condition: 'new', maxPrice: null, remarks: 'LEFA: LDraw 3001/4' }]);
    expect(planItems(p, 'rest', { maxPrice: true })[0]!.maxPrice).toBe(150);
    expect(planItems(p).length).toBe(2);
  });

  it('rarity', () => {
    expect([rarityOf(undefined, 1), rarityOf(null, 1), rarityOf({ unit: 1, min: null, qty: 5, lots: 9 }, 3), rarityOf({ unit: 1, min: null, qty: 10, lots: 9 }, 3), rarityOf({ unit: 1, min: null, qty: 100, lots: 2 }, 3), rarityOf({ unit: 1, min: null, qty: 100, lots: 9 }, 3)])
      .toEqual(['unknown', 'unavailable', 'rare', 'scarce', 'scarce', 'common']);
  });

  it('suggests a renamed LDraw part as the same part, and says what is not known', () => {
    // 3023c는 LDraw에서 3023으로 옮겨 갔다 — BrickLink 번호가 없어 원래 줄은 값을 모른다
    const m = market({ '3023:5:N': [10, 5000, 60] });
    const l = optimize(input({ lines: [{ part: '3023c', color: 4, qty: 4 }] }), m).lines[0]!;
    expect(l.buys[0]).toMatchObject({ itemId: '3023c', unit: null, rarity: 'unknown' });
    expect(l.buys[0]!.alts).toMatchObject([{ kind: 'alias', itemId: '3023', saving: null, diff: { shape: 'alias', fromId: '3023c', toId: '3023', sameName: false } }]);
  });

  it('colour suggestions are for hidden spots only; visible parts keep their colour', () => {
    const m = market({ '3001:5:N': [100, 5000, 50], '3001:86:N': [10, 5000, 50], '3001:86:U': [8, 5000, 50], '3001:5:U': [70, 5000, 50] }, { 3001: [86, 11] });
    const vis = optimize(input({ lines: [{ part: '3001', color: 4, qty: 3 }] }), m).lines[0]!;
    expect(vis.buys[0]!.alts).toEqual([]);
    const hid = optimize(input({ lines: [{ part: '3001', color: 4, qty: 3 }], usage: new Map([['3001:4', { total: 3, hidden: 3 }]]) }), m).lines[0]!;
    expect(hid.buys[0]).toMatchObject({ blColor: 5, condition: 'U', unit: 70, hidden: true });
    expect(hid.buys[0]!.alts[0]).toMatchObject({ kind: 'colour', blColor: 86, condition: 'U', saving: 186, diff: { colourChanged: true, fromColour: 'Red', hidden: true } });
    // 안 보이는 자리의 다른 색을 제안하지 않기로 하면 없다
    expect(optimize(input({ lines: [{ part: '3001', color: 4, qty: 3 }], usage: new Map([['3001:4', { total: 3, hidden: 3 }]]), prefs: { ...DEFAULT_PREFS, hiddenAnyColor: false } }), m).lines[0]!.buys[0]!.alts).toEqual([]);
  });

  it('approve-all of one kind and the summary of what is offered', () => {
    const m = market({ '3023:5:N': [10, 25, 2], '3023b:5:N': [12, 5000, 60], '3001:5:N': [100, 5000, 50], '3001:86:N': [10, 5000, 50], '3001:86:U': [8, 5000, 50], '3001:5:U': [70, 5000, 50] }, { 3001: [86] });
    const p = optimize(input({ lines: [{ part: '3023', color: 4, qty: 30 }, { part: '3001', color: 4, qty: 3 }], usage: new Map([['3001:4', { total: 3, hidden: 3 }]]) }), m);
    expect(approvalsForKind(p, 'colour')).toEqual([{ part: '3001', color: 4, hidden: true, altId: '3001:86' }]);
    expect(substituteSummary(p)).toEqual({ mould: { offered: 1, approved: 0, saving: 0 }, alias: { offered: 0, approved: 0, saving: 0 }, colour: { offered: 1, approved: 0, saving: 186 } });
    const ok = applyApprovals(p, approvalsForKind(p, 'colour'));
    expect(substituteSummary(ok).colour).toEqual({ offered: 1, approved: 1, saving: 0 });
    expect(ok.lines[1]!.buys[0]!.sub?.kind).toBe('colour');
    expect(ok.lines[0]!.buys[0]!.sub).toBeUndefined();
  });

  it('a line’s own condition wins over the plan default, and says so', () => {
    const m = market({ '3069b:5:N': [20, 3000, 50], '3069b:5:U': [5, 3000, 50] });
    const used = optimize(input({ lines: [{ part: '3069b', color: 4, qty: 10, cond: 'used' }] }), m).lines[0]!.buys[0]!;
    expect([used.condition, used.unit, used.reasons.map((r) => r.text)]).toEqual(['U', 5, ['You chose used for this line']]);
    // 계획이 새것만이어도 새것을 고른 줄은 새것, 중고가 더 싸도
    const neu = optimize(input({ lines: [{ part: '3069b', color: 4, qty: 10, cond: 'new' }], prefs: { ...DEFAULT_PREFS, visible: 'any' } }), m).lines[0]!.buys[0]!;
    expect([neu.condition, neu.unit]).toEqual(['N', 20]);
    // 조건을 고른 줄은 중고 시세를 따로 묻지 않는다 · 고른 조건의 시세를 묻는다
    const ask = (cond: 'new' | 'used') => marketNeeds(input({ lines: [{ part: '3069b', color: 4, qty: 10, cond }], prefs: { ...DEFAULT_PREFS, moulds: false } }), NO_MARKET).quotes.map((q) => `${q.blColor}:${q.cond}`);
    expect(ask('used')).toEqual(['5:U', '5:N']);
    expect(ask('new')).toEqual(['5:N']);
  });

  it('shows when stock was seen, only from real stock data, and never calls anything discontinued', () => {
    const base = market({ '3001:5:N': [100, 5000, 50], '3023:5:N': null, '3069b:5:N': [3, 0, 0] });
    const m: Market = { ...base, at: (i, c, d) => (`${i}:${c}:${d}` === '3001:5:N' ? '2026-12-01T00:00:00.000Z' : undefined) };
    const p = optimize(input({ lines: [{ part: '3001', color: 4, qty: 2 }, { part: '3023', color: 4, qty: 2 }, { part: '3069b', color: 4, qty: 2 }, { part: '99999', color: 4, qty: 1 }] }), m);
    const by = (part: string) => p.lines.find((l) => l.part === part)!.buys[0]!;
    // 파는 곳이 있다: lot · 수량 · 본 때. 없다고 물어봤다: 판매 없음. 수량 0: 판매 없음. 물어본 적 없다: 모른다
    expect([by('3001').rarity, by('3001').supply, by('3001').lots, by('3001').checkedAt]).toEqual(['common', 5000, 50, '2026-12-01T00:00:00.000Z']);
    expect([by('3023').rarity, by('3023').supply, by('3023').checkedAt]).toEqual(['unavailable', null, null]);
    expect(by('3069b').rarity).toBe('unavailable');
    expect([by('99999').rarity, by('99999').checkedAt]).toEqual(['unknown', null]);
    expect(JSON.stringify(p)).not.toMatch(/discontinu|retired|end of life|out of production/i);
  });
});
