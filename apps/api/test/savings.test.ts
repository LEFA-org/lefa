// 절약 제안 (D38 S3 · PRD R4 · T13 · T14): 절감액 = 같은 시세로 계획을 다시 계산한 차이. 자동 적용 없음 · 중복 합산 없음 · 되돌리면 원래 금액
import { describe, expect, it } from 'vitest';
import type { Catalog } from '@lefa/pipeline/catalog';
import { DEFAULT_PREFS, optimize, type Change, type Market, type Plan, type PlanInput, type Quote } from '../src/lib/parts/optimize';
import { recordMarket, replayMarket } from '../src/lib/parts/market-snap';
import { bestPerSlot, compare, planWith, savingsOf, type Proposal } from '../src/lib/parts/savings';
import { splitProposals } from '../src/lib/parts/savings-view.logic';
import { rowsOf, wholeRowsOf } from '../src/lib/parts/plan-view.logic';
import { blPartHref } from '../../web/src/lib/bricklink';

// LDraw 4 = Red(BL 5), 1 = Blue(BL 7), 71 = Light Bluish Gray(BL 86), 0 = Black(BL 11)
const cat: Catalog = {
  builtAt: '', colors: { 0: ['Black', '#000000'], 1: ['Blue', '#0000FF'], 4: ['Red', '#FF0000'], 71: ['Light Bluish Grey', '#A0A5A9'] },
  parts: { '3001': ['Brick 2 x 4', '3001', null], '3023': ['Plate 1 x 2', '3023', null], '3004': ['Brick 1 x 2', '3004', null] },
};
type Row = [unit: number, qty: number, lots: number, ladder?: [number, number][]];
function market(table: Record<string, Row | null>, colors: Record<string, number[]> = {}): Market {
  return {
    quote: (i, c, d) => { const k = `${i}:${c}:${d}`; if (!(k in table)) return undefined; const v = table[k]; return v ? { unit: v[0], min: null, qty: v[1], lots: v[2], ...(v[3] ? { ladder: v[3] } : {}) } satisfies Quote : null; },
    colors: (i) => (i in colors ? colors[i]!.map((color, n) => ({ color, qty: 1000 - n })) : undefined),
  };
}
const input = (o: Partial<PlanInput>): PlanInput => ({ lines: [], owned: [], ownedSubtracted: false, demand: new Map(), usage: null, prefs: DEFAULT_PREFS, cat, ...o });

// 3001 빨강 84개 전부 안 보인다 (검정이 반값) · 3023 라이트 블루이시 그레이 120개는 보인다 (중고가 훨씬 싸다) · 3004 파랑 40개 안 보인다 (검정이 조금 싸다)
const lines = [{ part: '3001', color: 4, qty: 84 }, { part: '3023', color: 71, qty: 120 }, { part: '3004', color: 1, qty: 40 }];
const usage = new Map([['3001:4', { total: 84, hidden: 84 }], ['3023:71', { total: 120, hidden: 0 }], ['3004:1', { total: 40, hidden: 40 }]]);
const demand = new Map([['3001:4', 84], ['3023:71', 120], ['3004:1', 40]]);
const m = market({
  '3001:5:N': [100, 5000, 30], '3001:5:U': [80, 5000, 30], '3001:11:N': [50, 5000, 30], '3001:11:U': [45, 5000, 30],
  '3023:86:N': [40, 9000, 80], '3023:86:U': [25, 9000, 80],
  '3004:7:N': [30, 5000, 30], '3004:7:U': [28, 5000, 30], '3004:11:N': [26, 5000, 30], '3004:11:U': [26, 5000, 30],
}, { 3001: [11, 5], 3004: [11, 7] });
const base = () => input({ lines, usage, demand });
const costOf = (p: Plan) => p.totals.cost!;
const find = (v: { proposals: Proposal[] }, kind: string, part: string) => v.proposals.find((p) => p.kind === kind && p.part === part)!;
const changeOf = (p: Proposal, view: { plan: Plan }): Change => p.kind === 'condition'
  ? { kind: 'condition', part: p.part, color: p.color, hidden: false }
  : { kind: p.kind, part: p.part, color: p.color, hidden: p.hidden, itemId: p.to.itemId, blColor: view.plan.lines.find((l) => l.part === p.part)!.buys.find((b) => b.hidden === p.hidden)!.alts.find((a) => a.kind === p.kind)!.blColor! };

describe('savings (S3)', () => {
  it('offers nothing as applied until you approve, and the saving equals the recomputed difference', () => {
    const v0 = savingsOf(base(), m, []);
    const plain = optimize(base(), m);
    expect(costOf(v0.plan)).toBe(costOf(plain));
    expect(v0.proposals.every((p) => p.status === 'offered')).toBe(true);
    const colour = find(v0, 'colour', '3001'); const used = find(v0, 'condition', '3023');
    // 숨은 빨강 84개: 중고 80원 → 검정 중고 45원 (안 보이는 자리는 중고도 된다) = 84 × 35
    expect([colour.look, colour.build, colour.qty, colour.scope]).toEqual(['hidden', 'none', 84, 'full']);
    // 승인하지 않은 계획의 금액에서, 이 제안만 승인한 계획의 금액을 뺀 값이 절감액이다
    for (const p of [colour, used]) {
      const after = savingsOf(base(), m, [changeOf(p, v0)]);
      expect(Math.round((costOf(v0.plan) - costOf(after.plan)) * 100) / 100).toBe(p.saving);
      expect(after.proposals.find((x) => x.id === p.id)).toMatchObject({ status: 'applied', saving: p.saving });
    }
    expect(used.saving).toBe(120 * (40 - 25));
    expect([used.look, used.to.condition]).toEqual(['same', 'U']);
  });

  it('orders every offered suggestion by saving (the screen shows them all in one scrolling list)', () => {
    const v = savingsOf(base(), m, []);
    const offered = v.proposals.filter((p) => p.status === 'offered');
    expect(offered.map((p) => p.saving)).toEqual([...offered.map((p) => p.saving)].sort((a, b) => b! - a!));
  });

  it('applies in steps and undoing the last one goes back to the middle amount (T13); the combined number is a real recompute', () => {
    const v0 = savingsOf(base(), m, []);
    const a = changeOf(find(v0, 'colour', '3001'), v0); const b = changeOf(find(v0, 'condition', '3023'), v0);
    const one = savingsOf(base(), m, [a]); const two = savingsOf(base(), m, [a, b]); const back = savingsOf(base(), m, [a]);
    expect(costOf(two.plan)).toBeLessThan(costOf(one.plan));
    expect(costOf(back.plan)).toBe(costOf(one.plan));
    // 단계마다의 절감액을 더하면 처음과 끝의 차이와 같다
    const s1 = find(two, 'colour', '3001').saving!; const s2 = find(two, 'condition', '3023').saving!;
    expect(Math.round((costOf(v0.plan) - costOf(two.plan)) * 100) / 100).toBe(Math.round((s1 + s2) * 100) / 100);
    expect(v0.combined).not.toBeNull();
    const all = v0.proposals.filter((p) => p.status === 'offered').map((p) => changeOf(p, v0));
    expect(v0.combined!.count).toBe(all.length);
    expect(v0.combined!.saving).toBe(Math.round((costOf(v0.plan) - costOf(savingsOf(base(), m, all).plan)) * 100) / 100);
    // 원본 조건으로 돌아가기 = 모든 변경을 거둔다
    expect(costOf(savingsOf(base(), m, []).plan)).toBe(costOf(v0.plan));
  });

  it('does not add independent savings when two proposals share the same stock (T14)', () => {
    // 빨강 · 파랑 3001 둘 다 안 보이고, 둘 다 같은 검정 새것 재고를 쓴다: 싼 50개만 10원, 그다음은 20원
    const ladder: [number, number][] = [[50, 10], [5000, 20]];
    const mm = market({
      '3001:5:N': [30, 5000, 30, [[5000, 30]]], '3001:7:N': [30, 5000, 30, [[5000, 30]]], '3001:11:N': [20, 5050, 30, ladder],
    }, { 3001: [11, 5] });
    const inp = input({ lines: [{ part: '3001', color: 4, qty: 50 }, { part: '3001', color: 1, qty: 50 }], usage: new Map([['3001:4', { total: 50, hidden: 50 }], ['3001:1', { total: 50, hidden: 50 }]]), demand: new Map([['3001:4', 50], ['3001:1', 50]]), prefs: { ...DEFAULT_PREFS, visible: 'new' }, basis: 'lowest' });
    const v0 = savingsOf(inp, mm, []);
    const red = v0.proposals.find((p) => p.part === '3001' && p.color === 4 && p.kind === 'colour')!; const blue = v0.proposals.find((p) => p.part === '3001' && p.color === 1 && p.kind === 'colour')!;
    expect([red.saving, blue.saving]).toEqual([50 * 20, 50 * 20]);            // 혼자 승인하면 둘 다 싼 50개를 10원에 산다: 50 × (30 − 10) = 1000
    const afterRed = savingsOf(inp, mm, [changeOf(red, v0)]);
    expect(afterRed.proposals.find((p) => p.id === red.id)!.status).toBe('applied');
    const blue2 = afterRed.proposals.find((p) => p.id === blue.id)!;
    expect(blue2.saving).toBe(50 * 10);                                       // 싼 재고는 이미 빨강이 썼다: 파랑은 50 × (30 − 20)
    expect(blue2.saving! + (afterRed.proposals.find((p) => p.id === red.id)!.saving!)).toBe(v0.combined!.saving);
  });

  it('shows no proposal that costs more or changes nothing, and never offers one when its slot already has a different approval', () => {
    const dear = market({ '3001:5:N': [100, 5000, 30], '3001:5:U': [100, 5000, 30], '3001:11:N': [150, 5000, 30], '3001:11:U': [150, 5000, 30] }, { 3001: [11] });
    expect(savingsOf(input({ lines: [lines[0]!], usage: new Map([['3001:4', { total: 84, hidden: 84 }]]), demand: new Map([['3001:4', 84]]) }), dear, []).proposals).toEqual([]);
    const v0 = savingsOf(base(), m, []);
    const a: Change = { kind: 'colour', part: '3001', color: 4, hidden: true, itemId: '3001', blColor: 11 };
    expect(savingsOf(base(), m, [a]).proposals.filter((p) => p.part === '3001' && p.hidden).map((p) => [p.kind, p.status])).toEqual([['colour', 'applied']]);
    expect(v0.proposals.length).toBeGreaterThan(1);
  });

  it('keeps the original when asked, and still lists it as kept (not offered, not applied)', () => {
    const v0 = savingsOf(base(), m, []); const used = find(v0, 'condition', '3023');
    const v = savingsOf(base(), m, [], { kept: [used.id] });
    expect(v.proposals.find((p) => p.id === used.id)!.status).toBe('kept');
  });

  it('says "comparable kinds" instead of a total when a quantity is not confirmed, and hides the ratio', () => {
    // 3004 파랑은 시세를 못 받았다 (모름) → 전체 계획은 완성이 아니다. 그래도 전량을 확인한 줄끼리는 견줄 수 있다
    const partial = market({ ...Object.fromEntries(Object.entries({ '3001:5:N': [100, 5000, 30], '3001:5:U': [80, 5000, 30], '3001:11:N': [50, 5000, 30], '3001:11:U': [45, 5000, 30] }) as [string, Row][]) }, { 3001: [11], 3004: [11] });
    const v = savingsOf(input({ lines: [lines[0]!, lines[2]!], usage: new Map([['3001:4', { total: 84, hidden: 84 }], ['3004:1', { total: 40, hidden: 40 }]]), demand: new Map([['3001:4', 84], ['3004:1', 40]]) }), partial, []);
    expect(v.plan.totals.complete).toBe(false);
    const p = find(v, 'colour', '3001');
    expect([p.scope, p.kinds, p.ratio]).toEqual(['partial', 1, null]);
    expect(p.saving).toBe(84 * 35);
    expect(v.combined).toBeNull();
    // kinds는 "바뀐 줄 수"가 아니라 "견준 줄 수"다: 값이 그대로인 확인된 줄도 센다 (화면의 "비교할 수 있는 N종"과 같은 뜻)
    const three = savingsOf(input({ lines: [lines[0]!, lines[1]!, lines[2]!], usage, demand }), market({ '3001:5:N': [100, 5000, 30], '3001:5:U': [80, 5000, 30], '3001:11:N': [50, 5000, 30], '3001:11:U': [45, 5000, 30], '3023:86:N': [40, 9000, 80] }, { 3001: [11], 3004: [11] }), []);
    expect(three.plan.totals.complete).toBe(false);
    expect([find(three, 'colour', '3001').scope, find(three, 'colour', '3001').kinds]).toEqual(['partial', 2]);
  });

  it('an approved change stays on screen as a card even after the market moved and the suggestion is gone; an increase is an extra cost (negative saving)', () => {
    const a = changeOf(find(savingsOf(base(), m, []), 'colour', '3001'), savingsOf(base(), m, [])); const u = changeOf(find(savingsOf(base(), m, []), 'condition', '3023'), savingsOf(base(), m, []));
    // 시세가 바뀐 뒤: 중고가 새것보다 비싸지고, 검정이 빨강보다 비싸졌다
    const moved = market({
      '3001:5:N': [100, 5000, 30], '3001:5:U': [80, 5000, 30], '3001:11:N': [120, 5000, 30], '3001:11:U': [110, 5000, 30],
      '3023:86:N': [40, 9000, 80], '3023:86:U': [60, 9000, 80],
      '3004:7:N': [30, 5000, 30], '3004:7:U': [28, 5000, 30], '3004:11:N': [26, 5000, 30], '3004:11:U': [26, 5000, 30],
    }, { 3001: [11, 5], 3004: [11, 7] });
    expect(savingsOf(base(), moved, []).proposals.some((p) => p.kind === 'condition' && p.part === '3023')).toBe(false); // 이제 제안하지 않는다
    const v = savingsOf(base(), moved, [a, u]);
    const orig = optimize(base(), moved).totals.cost!;
    expect(v.plan.totals.cost!).toBeGreaterThan(orig); // 승인한 변경이 비용을 올렸다
    expect(v.approved).toBe(2);
    const applied = v.proposals.filter((p) => p.status === 'applied');
    expect(applied.map((p) => p.kind).sort()).toEqual(['colour', 'condition']);
    expect(applied.every((p) => p.saving !== null && p.saving < 0)).toBe(true);
    // 카드의 금액을 승인 순서대로 쌓은 차이가 실제 총액 차이다 (한 쪽만 거두면 그 카드의 금액만큼 달라진다)
    const cond = applied.find((p) => p.kind === 'condition')!;
    expect(v.plan.totals.cost! - savingsOf(base(), moved, [a]).plan.totals.cost!).toBeCloseTo(-cond.saving!, 2);
    // 같은 id로 되돌릴 수 있다 (거두면 원래 금액)
    expect(savingsOf(base(), moved, []).plan.totals.cost!).toBe(orig);
  });

  it('compare(): ratio only when both totals are fully confirmed and the base is above zero; quantity changes are not comparable', () => {
    const p = optimize(base(), m);
    const cheaper = { ...p, totals: { ...p.totals, cost: p.totals.cost! - 100 }, lines: p.lines.map((l, i) => (i === 0 ? { ...l, cost: l.cost! - 100 } : l)) } as Plan;
    expect(compare(p, cheaper, 0)).toMatchObject({ scope: 'full', saving: 100, kinds: 3 });
    expect(compare(p, cheaper, 0)!.ratio).toBeCloseTo(100 / p.totals.cost!, 6);
    const free = { ...p, totals: { ...p.totals, cost: 0 } } as Plan;
    expect(compare(free, { ...free, totals: { ...free.totals, cost: 0 } } as Plan, 0)?.ratio ?? null).toBeNull();
    expect(compare(p, { ...cheaper, totals: { ...cheaper.totals, buyPieces: p.totals.buyPieces + 1 } } as Plan, 0)).toBeNull();
  });

  it('a stored market snapshot replays to the same plan (same prices, same exchange rate)', () => {
    const rec = recordMarket(m);
    const live = optimize(base(), rec.market);
    const snap = JSON.parse(JSON.stringify(rec.snap()));
    const again = optimize(base(), replayMarket(snap));
    expect(again.totals).toEqual(live.totals);
    expect(again.lines.map((l) => l.cost)).toEqual(live.lines.map((l) => l.cost));
    expect(savingsOf(base(), replayMarket(snap), []).proposals.map((p) => [p.id, p.saving])).toEqual(savingsOf(base(), m, []).proposals.map((p) => [p.id, p.saving]));
  });

  it('planWith keeps the original suggestions on an approved slot so approving can be taken back', () => {
    const v0 = savingsOf(base(), m, []);
    const a = changeOf(find(v0, 'colour', '3001'), v0);
    const p = planWith(base(), m, optimize(base(), m), [a]);
    const b = p.lines.find((l) => l.part === '3001')!.buys.find((x) => x.hidden)!;
    expect(b.sub).toMatchObject({ kind: 'colour', from: { blColor: 5 } });
    expect(b.alts.length).toBeGreaterThan(0);
  });

  it('"apply all" counts one suggestion per slot (the biggest), and N is the number actually added up', () => {
    const mk = (id: string, kind: Proposal['kind'], part: string, hidden: boolean, saving: number) => ({ id, kind, part, color: 4, hidden, saving }) as unknown as Proposal;
    const list = [mk('a', 'colour', '3001', true, 100), mk('b', 'condition', '3001', true, 300), mk('c', 'condition', '3023', false, 50)];
    expect(bestPerSlot(list).map((p) => p.id).sort()).toEqual(['b', 'c']); // 같은 자리(3001 숨은)는 큰 쪽 하나
    // 겹침이 없으면 전부 합산에 든다: 화면의 "모두 N"과 같다
    const v0 = savingsOf(base(), m, []);
    const offered = v0.proposals.filter((p) => p.status === 'offered');
    expect(v0.combined!.count).toBe(bestPerSlot(offered).length);
    const picked = bestPerSlot(offered).map((p) => changeOf(p, v0));
    expect(v0.combined!.saving).toBe(Math.round((costOf(v0.plan) - costOf(savingsOf(base(), m, picked).plan)) * 100) / 100);
  });

  it('every approval is in the "applied changes" group, including one that became an extra cost; the list holds only what can still be chosen', () => {
    const v0 = savingsOf(base(), m, []);
    const a = changeOf(find(v0, 'colour', '3001'), v0); const u = changeOf(find(v0, 'condition', '3023'), v0);
    const moved = market({
      '3001:5:N': [100, 5000, 30], '3001:5:U': [80, 5000, 30], '3001:11:N': [120, 5000, 30], '3001:11:U': [110, 5000, 30],
      '3023:86:N': [40, 9000, 80], '3023:86:U': [60, 9000, 80],
      '3004:7:N': [30, 5000, 30], '3004:7:U': [28, 5000, 30], '3004:11:N': [26, 5000, 30], '3004:11:U': [26, 5000, 30],
    }, { 3001: [11, 5], 3004: [11, 7] });
    const { listed, applied } = splitProposals(savingsOf(base(), moved, [a, u]).proposals);
    expect(applied.map((p) => p.kind).sort()).toEqual(['colour', 'condition']);
    expect(applied.every((p) => p.saving !== null && p.saving < 0)).toBe(true); // "추가 비용"인 승인도 되돌릴 카드가 있다
    expect(listed.every((p) => p.status !== 'applied')).toBe(true);
    // 3001 숨은 자리는 이미 승인했으므로 같은 자리의 다른 제안(중고)은 목록에 나오지 않는다
    expect(listed.some((p) => p.part === '3001' && p.hidden)).toBe(false);
  });

  it('links a part row to BrickLink only when its number and colour are confirmed', () => {
    expect(blPartHref('3001', 5)).toBe('https://www.bricklink.com/v2/catalog/catalogitem.page?P=3001&idColor=5#T=S&C=5');
    expect(blPartHref('3001', null)).toBe('https://www.bricklink.com/v2/catalog/catalogitem.page?P=3001');
    expect(blPartHref('3626bpb0001', 11)).toContain('P=3626bpb0001');
    expect(blPartHref('a b/c', 1)).toContain('P=a%20b%2Fc');
    const plan = optimize(base(), m);
    expect(rowsOf(plan).every((r) => r.linkable === (r.blColor !== null && !r.check))).toBe(true);
    expect(rowsOf(plan).some((r) => r.linkable)).toBe(true);
    // 번호를 확인해야 하는 줄은 링크하지 않는다
    const flagged = { ...plan, lines: plan.lines.map((l, i) => (i === 0 ? { ...l, confidence: 'check' as const, check: 'check the number' } : l)) };
    expect(rowsOf(flagged).filter((r) => r.part === plan.lines[0]!.part).every((r) => !r.linkable)).toBe(true);
    expect(wholeRowsOf(flagged).find((r) => r.part === plan.lines[0]!.part)!.linkable).toBe(false);
  });
});
