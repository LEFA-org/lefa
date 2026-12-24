// 구매 계획 3종 풀이기(S1) 테스트: 속성 테스트(시드 고정) · 소형 전수 · 제약 · 성능. 비용 모델은 주입한다 (단순 stub · 실제 S2 모델 둘 다)
import { describe, expect, it } from 'vitest';
import { solve, type CostModel, type PlanResult, type SolveInput } from '../src/lib/parts/seller-plans';
import { SELLER_PLANS_LIMITS } from '../src/lib/parts/seller-plans-config';
import { makeCostModel } from '../src/lib/parts/seller-plans-cost';
import { LARGE, MEDIUM, SMALL, genInstance, partsLowerBound, shuffled, stubCost, type Instance, type Size } from './seller-plans-fixtures';

const fx = { base: 'USD', rates: { USD: 1, EUR: 1.1 } };
const krCost = makeCostModel({ dest: 'KR', fx });
const usCost = makeCostModel({ dest: 'US', fx });
const costs: [string, CostModel][] = [['stub', stubCost], ['KR', krCost], ['US', usCost]];

const input = (inst: Instance, cost: CostModel, limits?: SolveInput['limits']): SolveInput => ({ groups: inst.groups, lots: inst.lots, sellers: inst.sellers, cost, limits });
const plans = (r: ReturnType<typeof solve>): [string, PlanResult][] => [['cheapest', r.cheapest], ['fewest', r.fewest], ['balanced', r.balanced]];
const sizes: [string, Size, number][] = [['small', SMALL, 200], ['medium', MEDIUM, 60], ['large', LARGE, 12]];

describe('solve — properties (seeded)', () => {
  for (const [cname, cost] of costs) {
    for (const [sname, size, n] of sizes) {
      it(`${cname} · ${sname} × ${n}: bounds, ordering, no oversupply, demand conserved`, () => {
        for (let seed = 1; seed <= n; seed++) {
          const inst = genInstance(seed * 7919 + size.groups, size);
          const r = solve(input(inst, cost));
          const lb = partsLowerBound(inst);
          const ctx = `seed ${seed}`;
          // 1. 부품 합 ≥ 판매자 무관 하한 (A는 하한에 정확히 닿는다)
          for (const [id, p] of plans(r)) expect(p.landed.parts, `${ctx} ${id} lower bound`).toBeGreaterThanOrEqual(lb);
          expect(r.cheapest.landed.parts, `${ctx} A reaches the bound`).toBe(lb);
          // 2. A의 부품 ≤ B, C
          expect(r.cheapest.landed.parts, ctx).toBeLessThanOrEqual(r.fewest.landed.parts);
          expect(r.cheapest.landed.parts, ctx).toBeLessThanOrEqual(r.balanced.landed.parts);
          // 3. B의 판매자 수 ≤ A, C
          expect(r.fewest.landed.sellers, ctx).toBeLessThanOrEqual(r.cheapest.landed.sellers);
          expect(r.fewest.landed.sellers, ctx).toBeLessThanOrEqual(r.balanced.landed.sellers);
          // 4. C의 landed ≤ A, B (같은 비용 함수)
          expect(r.balanced.landed.total, ctx).toBeLessThanOrEqual(r.cheapest.landed.total);
          expect(r.balanced.landed.total, ctx).toBeLessThanOrEqual(r.fewest.landed.total);
          // 6. 과공급 없음 · 같은 lot이 두 그룹에 안 쓰임 / 7. 수요 보존
          for (const [id, p] of plans(r)) {
            const cap = new Map<string, number>();
            for (const g of inst.groups) for (const l of inst.lots.get(g.id)?.lots ?? []) cap.set(`${g.id}|${l.key}`, l.qty);
            const got = new Map<string, number>();
            const perGroup = new Map<string, number>();
            const lotOwner = new Map<string, string>();
            for (const t of p.assignment.takes) {
              const k = `${t.group}|${t.lotKey}`;
              got.set(k, (got.get(k) ?? 0) + t.qty);
              perGroup.set(t.group, (perGroup.get(t.group) ?? 0) + t.qty);
              expect(t.qty, `${ctx} ${id}`).toBeGreaterThan(0);
              expect(inst.sellers.get(t.seller)?.shipsTo, `${ctx} ${id} shipsTo`).not.toBe(false);
              const owner = lotOwner.get(t.lotKey);
              if (owner && owner !== t.group) throw new Error(`${ctx} ${id}: lot ${t.lotKey} used by ${owner} and ${t.group}`);
              lotOwner.set(t.lotKey, t.group);
            }
            for (const [k, q] of got) expect(q, `${ctx} ${id} oversupply ${k}`).toBeLessThanOrEqual(cap.get(k)!);
            const short = new Map(p.assignment.short.map((s) => [s.group, s.qty]));
            for (const g of inst.groups) expect((perGroup.get(g.id) ?? 0) + (short.get(g.id) ?? 0), `${ctx} ${id} demand ${g.id}`).toBe(g.qty);
            expect(p.landed.sellers).toBe(p.perSeller.length);
            expect(p.landed.total).toBe(p.perSeller.reduce((a, s) => a + s.total, 0));
          }
          // 세 계획이 같은 줄을 모자라다고 한다
          expect(r.fewest.assignment.short).toEqual(r.cheapest.assignment.short);
          expect(r.balanced.assignment.short).toEqual(r.cheapest.assignment.short);
        }
      });
    }
  }

  it('5. deterministic: shuffling groups, lots and sellers changes nothing', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const inst = genInstance(seed, seed % 2 ? SMALL : MEDIUM);
      const a = JSON.stringify(solve(input(inst, krCost)));
      expect(JSON.stringify(solve(input(shuffled(inst, seed + 99), krCost))), `seed ${seed}`).toBe(a);
      expect(JSON.stringify(solve(input(inst, krCost)))).toBe(a); // 같은 입력 두 번
    }
  });

  it('reports short when the market lacks stock, with the reason', () => {
    const inst = genInstance(5, SMALL);
    const g = inst.groups[0]!;
    inst.lots.set(g.id, { group: g.id, lots: [], marketQty: null }); // 재고 없음
    const g2 = inst.groups[1]!;
    const e2 = inst.lots.get(g2.id)!;
    g2.qty = e2.lots.reduce((a, l) => a + l.qty, 0) + 5; // 보인 것보다 많이 필요
    inst.lots.set(g2.id, { ...e2, marketQty: g2.qty + 100 }); // 시장엔 더 있다
    const g3 = inst.groups[2]!;
    inst.lots.delete(g3.id); // 읽지 못한 그룹
    for (const [, p] of plans(solve(input(inst, stubCost)))) {
      const why = new Map(p.assignment.short.map((s) => [s.group, s.why]));
      expect(why.get(g.id)).toBe('no_stock');
      expect(why.get(g2.id)).toBe('beyond_lookup');
      expect(why.get(g3.id)).toBe('unreached');
    }
  });

  it('empty input gives empty plans', () => {
    const r = solve({ groups: [], lots: new Map(), sellers: new Map(), cost: stubCost });
    for (const [, p] of plans(r)) expect(p).toMatchObject({ landed: { total: 0, sellers: 0, tax: null, taxNote: null }, assignment: { takes: [], short: [] }, perSeller: [] });
  });
});

describe('solve — tiny cases against exhaustive search', () => {
  type TinyEval = { total: number; used: number };
  /** 풀이기와 독립인 구현: 판매자 부분집합 하나를 단가순으로 채워 같은 비용 모델로 평가 */
  function evalSubset(inst: Instance, cost: CostModel, subset: Set<string>): TinyEval | null {
    const parts = new Map<string, number>(), weight = new Map<string, number | null>(), known = new Map<string, number>(), unk = new Map<string, number>();
    for (const g of inst.groups) {
      const all = (inst.lots.get(g.id)?.lots ?? []).filter((l) => inst.sellers.get(l.seller)?.shipsTo !== false);
      const avail = all.reduce((a, l) => a + l.qty, 0);
      let rem = Math.min(g.qty, avail);
      for (const l of all.filter((x) => subset.has(x.seller)).sort((a, b) => a.unit - b.unit || (a.key < b.key ? -1 : 1))) {
        const t = Math.min(rem, l.qty);
        if (t <= 0) continue;
        parts.set(l.seller, (parts.get(l.seller) ?? 0) + t * l.unit);
        const w = weight.has(l.seller) ? weight.get(l.seller)! : 0;
        weight.set(l.seller, w === null || g.weightG == null ? null : w + t * g.weightG);
        if (g.weightG == null) unk.set(l.seller, (unk.get(l.seller) ?? 0) + t); else known.set(l.seller, (known.get(l.seller) ?? 0) + t * g.weightG);
        rem -= t;
      }
      if (rem > 0) return null;
    }
    const orders = [...parts.keys()].sort().map((s) => ({ seller: s, countryCode: inst.sellers.get(s)!.country, parts: parts.get(s)!, weightG: weight.get(s) ?? null, knownG: known.get(s) ?? 0, unknownPieces: unk.get(s) ?? 0, terms: inst.sellers.get(s) ?? null }));
    return { total: cost.evaluate(orders).reduce((a, p) => a + p.total, 0), used: orders.length };
  }
  /** 판매자 무관, 모든 수량 배분을 다 걸어 보는 부품 최소 */
  function bruteMinParts(inst: Instance): number {
    let sum = 0;
    for (const g of inst.groups) {
      const ls = (inst.lots.get(g.id)?.lots ?? []).filter((l) => inst.sellers.get(l.seller)?.shipsTo !== false);
      const target = Math.min(g.qty, ls.reduce((a, l) => a + l.qty, 0));
      let best = Infinity;
      const dfs = (i: number, rem: number, cost: number) => {
        if (cost >= best) return;
        if (rem === 0) { best = cost; return; }
        if (i === ls.length) return;
        for (let t = Math.min(rem, ls[i]!.qty); t >= 0; t--) dfs(i + 1, rem - t, cost + t * ls[i]!.unit);
      };
      dfs(0, target, 0);
      sum += best;
    }
    return sum;
  }
  const tiny: Size = { groups: 3, sellers: 6, lotsPerGroup: 4, maxDemand: 6, maxLotQty: 4 };

  it('A is the exact parts-only optimum (every split of every group tried)', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const inst = genInstance(seed + 31337, tiny);
      expect(solve(input(inst, stubCost)).cheapest.landed.parts, `seed ${seed}`).toBe(bruteMinParts(inst));
    }
  });

  for (const [cname, cost] of [['stub', stubCost], ['KR', krCost]] as [string, CostModel][]) {
    it(`${cname}: C is the best seller subset in ≥95% of tiny cases and within 1.05× in the rest; B reaches the minimum seller count in ≥95%`, () => {
      const max = SELLER_PLANS_LIMITS.exactMaxSellers;
      expect(tiny.sellers).toBeLessThanOrEqual(max); expect(tiny.groups).toBeLessThanOrEqual(SELLER_PLANS_LIMITS.exactMaxGroups);
      let exactC = 0, exactB = 0, n = 0;
      for (let seed = 1; seed <= 200; seed++) {
        const inst = genInstance(seed + 4242, tiny);
        const ids = [...inst.sellers.keys()];
        let bestTotal = Infinity, minUsed = Infinity;
        for (let mask = 1; mask < 1 << ids.length; mask++) {
          const e = evalSubset(inst, cost, new Set(ids.filter((_, i) => mask & (1 << i))));
          if (!e) continue;
          bestTotal = Math.min(bestTotal, e.total); minUsed = Math.min(minUsed, e.used);
        }
        if (bestTotal === Infinity) continue; // 아무 집합도 다 못 채움 (재고 부족) — 아래는 채울 수 있는 것만
        const r = solve(input(inst, cost));
        n++;
        // 설계 문서의 "나머지도 ≤ 1.05배". 시작점을 여럿 두는 탐색(시작점 다양화) 뒤로 200건이 모두 정확하다 (이전: 3건 부정확, 최악 1.164)
        expect(r.balanced.landed.total, `seed ${seed} C vs best subset`).toBeLessThanOrEqual(bestTotal * 1.05);
        if (r.balanced.landed.total <= bestTotal) exactC++;
        if (r.fewest.landed.sellers <= minUsed) exactB++;
        expect(r.fewest.landed.sellers, `seed ${seed} B ≥ optimum`).toBeGreaterThanOrEqual(minUsed);
      }
      expect(n).toBeGreaterThan(150);
      expect(exactC / n, 'C exactly optimal share').toBeGreaterThanOrEqual(0.99);
      expect(exactB / n, 'B exactly minimum share').toBeGreaterThanOrEqual(0.95);
    });
  }
});

describe('solve — constraints', () => {
  const lot = (seller: string, i: number, unit: number, qty: number) => ({ key: `${seller}:${i}`, seller, lot: i, cond: 'N' as const, unit, qty, countryCode: 'JP', feedback: null });
  const one = (qty: number, lots: ReturnType<typeof lot>[], weightG?: number) => ({
    groups: [{ id: 'g1', itemId: '3001', blColor: 4, cond: 'N' as const, qty, lineIds: ['l1'], ...(weightG != null ? { weightG } : {}) }],
    lots: new Map([['g1', { group: 'g1', lots, marketQty: null }]]),
  });

  it('never uses a seller that does not ship to the destination, even when it is the cheapest', () => {
    const { groups, lots } = one(5, [lot('far', 1, 100_000, 10), lot('near', 2, 900_000, 10)]);
    const sellers = new Map([['far', { seller: 'far', country: 'JP', shipsTo: false as const }], ['near', { seller: 'near', country: 'JP', shipsTo: true as const }]]);
    for (const [, p] of plans(solve({ groups, lots, sellers, cost: stubCost }))) expect(p.assignment.takes.map((t) => t.seller)).toEqual(['near']);
  });

  it('shipsTo unknown (null) is allowed; sellers without a terms row are allowed', () => {
    const { groups, lots } = one(5, [lot('a', 1, 100_000, 10), lot('b', 2, 900_000, 10)]);
    const sellers = new Map([['a', { seller: 'a', country: 'JP', shipsTo: null }]]);
    expect(solve({ groups, lots, sellers, cost: stubCost }).cheapest.assignment.takes.map((t) => t.seller)).toEqual(['a']);
  });

  it('if the only stock is at a non-shipping seller the line is short (no_stock)', () => {
    const { groups, lots } = one(5, [lot('far', 1, 100_000, 10)]);
    const sellers = new Map([['far', { seller: 'far', country: 'JP', shipsTo: false as const }]]);
    const r = solve({ groups, lots, sellers, cost: stubCost });
    expect(r.cheapest.assignment.short).toEqual([{ group: 'g1', qty: 5, why: 'no_stock' }]);
    expect(r.cheapest.landed.sellers).toBe(0);
  });

  it('minBuy: A (parts only) takes the cheap seller, C pays for the fill and prefers the seller without a minimum', () => {
    // X: 1.00/개지만 최소 구매 100달러 → 10개 사면 90달러를 채워 산다. Y: 1.50/개, 최소 없음
    const { groups, lots } = one(10, [lot('X', 1, 1_000_000, 50), lot('Y', 2, 1_500_000, 50)]);
    const sellers = new Map([
      ['X', { seller: 'X', country: 'JP', shipsTo: true, minBuy: { amount: 100, currency: 'USD' } }],
      ['Y', { seller: 'Y', country: 'JP', shipsTo: true }],
    ]);
    const r = solve({ groups, lots, sellers, cost: usCost });
    expect(r.cheapest.assignment.takes.map((t) => t.seller)).toEqual(['X']);
    expect(r.cheapest.landed).toMatchObject({ parts: 10_000_000, fill: 90_000_000 });
    expect(r.balanced.assignment.takes.map((t) => t.seller)).toEqual(['Y']);
    expect(r.balanced.landed.fill).toBe(0);
    expect(r.balanced.landed.total).toBeLessThan(r.cheapest.landed.total);
  });

  it('weights flow to the shipping formula; an unknown weight falls back to the estimate', () => {
    const lots = [lot('Q', 1, 1_000_000, 100)];
    const sellers = new Map([['Q', { seller: 'Q', country: 'JP', shipsTo: true, quote: { kind: 'formula' as const, base: 5, per100g: 2, maxG: 5000, currency: 'USD' } }]]);
    const withW = solve({ ...one(50, lots, 4), sellers, cost: usCost }).cheapest;
    expect(withW.perSeller[0]).toMatchObject({ ship: Math.round((5 + (2 * 200) / 100) * 1e6), shipBasis: 'actual' }); // 50개 × 4g = 200g → 5 + 4 = 9달러
    expect(withW.landed.shipEstimated).toBe(0);
    const noW = solve({ ...one(50, lots), sellers, cost: usCost }).cheapest;
    expect(noW.perSeller[0]!.shipBasis).toBe('estimated');
    expect(noW.landed.shipEstimated).toBe(1);
  });

  it('cliff repair: moving a piece off a seller just above the KR duty-free line saves the tax; without it C cannot', () => {
    // 그룹 g1 100개: X 1.505달러(150.50 > 150 면세선)/Y 1.51달러. g2는 Y만 가짐 → Y가 이미 쓰인다. 1개를 Y로 옮기면 X가 면세선 아래
    const lots = (id: string, ls: ReturnType<typeof lot>[]) => [id, { group: id, lots: ls, marketQty: null }] as const;
    const groups = [
      { id: 'g1', itemId: '3001', blColor: 4, cond: 'N' as const, qty: 100, lineIds: ['l1'] },
      { id: 'g2', itemId: '3002', blColor: 4, cond: 'N' as const, qty: 20, lineIds: ['l2'] },
    ];
    const lm = new Map([
      lots('g1', [lot('X', 1, 1_505_000, 100), lot('Y', 2, 1_510_000, 100)]),
      lots('g2', [lot('Y', 3, 1_000_000, 20)]),
    ]);
    const sellers = new Map([['X', { seller: 'X', country: 'JP', shipsTo: true as const }], ['Y', { seller: 'Y', country: 'JP', shipsTo: true as const }]]);
    const withRepair = solve({ groups, lots: lm, sellers, cost: krCost });
    const without = solve({ groups, lots: lm, sellers, cost: krCost, limits: { cliffMoves: 0 } });
    expect(withRepair.cheapest.perSeller.find((s) => s.seller === 'X')!.tax).toBeGreaterThan(0); // A는 X에서 150.50달러 → 세금
    const xs = withRepair.balanced.perSeller.find((s) => s.seller === 'X')!;
    expect(xs.parts).toBeLessThanOrEqual(150_000_000);
    expect(xs.tax).toBe(0);
    expect(withRepair.balanced.landed.total).toBeLessThan(without.balanced.landed.total);
    expect(withRepair.balanced.landed.parts).toBeGreaterThan(withRepair.cheapest.landed.parts); // 부품은 조금 더 낸다
    expect(withRepair.balanced.landed.total).toBeLessThanOrEqual(withRepair.cheapest.landed.total);
  });

  it('C is never worse than A or B even when cliff repair finds nothing', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const r = solve(input(genInstance(seed, MEDIUM), krCost, { cliffMoves: 0, maxPasses: 0 }));
      expect(r.balanced.landed.total).toBeLessThanOrEqual(Math.min(r.cheapest.landed.total, r.fewest.landed.total));
    }
  });
});

describe('solve — performance', () => {
  it('400 groups × 100 sellers solves in under 2 seconds (KR cost model)', () => {
    const size: Size = { groups: 400, sellers: 100, lotsPerGroup: 25, maxDemand: 40, maxLotQty: 30 };
    const inst = genInstance(2024, size);
    const t0 = performance.now();
    const r = solve(input(inst, krCost));
    const ms = performance.now() - t0;
    expect(ms, `took ${ms.toFixed(0)}ms`).toBeLessThan(2000);
    expect(r.balanced.landed.total).toBeLessThanOrEqual(r.cheapest.landed.total);
    expect(r.fewest.landed.sellers).toBeLessThanOrEqual(r.cheapest.landed.sellers);
  });
});
