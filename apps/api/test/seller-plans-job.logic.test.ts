// 판매자 인지 계획 작업(S3)의 순수 규칙 · 가짜 판매자: 수요 그룹 · 그룹 고르기 · 응답 변환 · 환율 · 도착국 · 가짜 소스의 모양
import { describe, expect, it } from 'vitest';
import type { SellerLot as ApiLot, SellerShipInfo } from '../src/lib/bricklink';
import { FAKE_SELLERS, fakeSellerLots, fakeShipInfo, fakeWeightG } from '../src/lib/parts/seller-plans-fake';
import { balancedSameAsFewest, destOf, groupLots, solveFromRaw, type SellersRaw, groupsOfPlan, lotsFromApi, pickGroups, rankSellers, solverFx, termsOf } from '../src/lib/parts/seller-plans-job.logic';
import { sellerPlansEnabled } from '../src/lib/parts/seller-plans-config';
import { makeCostModel } from '../src/lib/parts/seller-plans-cost';
import { solve } from '../src/lib/parts/seller-plans';

const buy = (o: { itemId: string; blColor: number | null; condition?: 'N' | 'U' | 'X'; qty: number; unit?: number | null; cost?: number; supply?: number | null }) =>
  ({ itemId: o.itemId, ldraw: o.itemId, blColor: o.blColor, color: o.blColor, colorName: '', condition: o.condition ?? 'N', unit: o.unit === undefined ? 0.1 : o.unit, maxPrice: null, supply: o.supply ?? 1000, lots: 5, rarity: 'common', checkedAt: null, qty: o.qty, hidden: false, reasons: [], alts: [], cost: o.cost ?? 1 });
const line = (part: string, color: number, buys: ReturnType<typeof buy>[]) => ({ part, color, buys });
const plan = (lines: ReturnType<typeof line>[]) => ({ lines }) as never;

describe('groupsOfPlan', () => {
  it('merges buys of the same item · colour · condition and keeps the line ids', () => {
    const g = groupsOfPlan(plan([line('3001', 4, [buy({ itemId: '3001', blColor: 5, qty: 4, cost: 2 })]), line('3001', 0, [buy({ itemId: '3001', blColor: 5, qty: 6, cost: 3 })]), line('3023', 4, [buy({ itemId: '3023', blColor: 5, qty: 1 })])]));
    expect(g.map((x) => [x.group.id, x.group.qty, x.group.lineIds, x.cost])).toEqual([['3001:5:N', 10, ['3001:4', '3001:0'], 5], ['3023:5:N', 1, ['3023:4'], 1]]);
  });
  it('skips unmapped colours and zero quantities; unpriced buys make the group unstocked', () => {
    const g = groupsOfPlan(plan([line('3001', 4, [buy({ itemId: '3001', blColor: null, qty: 4 }), buy({ itemId: '3002', blColor: 5, qty: 0 }), buy({ itemId: '3003', blColor: 5, qty: 2, unit: null })])]));
    expect(g.map((x) => [x.group.id, x.stocked])).toEqual([['3003:5:N', false]]);
  });
  it('carries the supply; the weight is not on the group (it comes from the raw data per item)', () => {
    const [g] = groupsOfPlan(plan([line('3001', 4, [buy({ itemId: '3001', blColor: 5, qty: 4, supply: 77 })])]));
    expect(g).toMatchObject({ supply: 77 });
    expect(g!.group).not.toHaveProperty('weightG');
  });
  it('is the same regardless of line order', () => {
    const a = line('3001', 4, [buy({ itemId: '3001', blColor: 5, qty: 4 })]), b = line('3023', 4, [buy({ itemId: '3023', blColor: 5, qty: 1 })]);
    expect(groupsOfPlan(plan([a, b]))).toEqual(groupsOfPlan(plan([b, a])));
  });
});

describe('pickGroups', () => {
  const gi = (id: string, cost: number, stocked = true) => ({ group: { id, itemId: id, blColor: 1, cond: 'N' as const, qty: 1, lineIds: [] }, cost, stocked, supply: null });
  it('takes the costliest stocked groups first and leaves the rest; unstocked groups never take a slot', () => {
    const r = pickGroups([gi('a', 1), gi('b', 9), gi('c', 5), gi('d', 100, false), gi('e', 5)], 2);
    expect(r.picked.map((x) => x.group.id)).toEqual(['b', 'c']);
    expect(r.rest.map((x) => x.group.id)).toEqual(['e', 'a']);
  });
  it('maxGroups 0 or larger than the plan', () => {
    expect(pickGroups([gi('a', 1)], 0)).toMatchObject({ picked: [], rest: [{ group: { id: 'a' } }] });
    expect(pickGroups([gi('a', 1)], 99).rest).toEqual([]);
  });
});

describe('lots and terms', () => {
  const api = (o: Partial<ApiLot> & { seller?: string }): ApiLot => ({ qty: 5, unit: 0.25, store: 'shop', seller: 's', lot: 11, countryCode: 'JP', country: 'Japan', feedback: 10, ...o });
  it('lotsFromApi: micro units, keys, only linkable seller names, no duplicates', () => {
    const r = lotsFromApi([api({}), api({ lot: undefined, seller: 's2' }), api({ seller: '../evil' , store: 'ok_store' }), api({ seller: '../evil', store: '../x' }), api({})], 'U');
    expect(r.map((l) => [l.key, l.seller, l.unit, l.cond])).toEqual([['s:11', 's', 250000, 'U'], ['s2:i1U', 's2', 250000, 'U'], ['ok_store:11', 'ok_store', 250000, 'U']]);
  });
  it('groupLots: seen quantity, and a cut-off list says the market has more', () => {
    const rows = [api({ qty: 5 }), api({ qty: 7, lot: 12 })];
    expect(groupLots('g', [{ cond: 'N', rows, totalListings: 2 }], 900)).toMatchObject({ seenQty: 12, marketQty: 12 }); // 다 봤다
    const cut = groupLots('g', [{ cond: 'N', rows, totalListings: 90 }], 900);
    expect(cut.marketQty).toBe(900);
    expect(groupLots('g', [{ cond: 'N', rows, totalListings: 90 }], null).marketQty).toBe(13); // 시장 재고를 몰라도 "더 있다"는 안다
  });
  it('rankSellers: most demand covered first, ties by id, limited', () => {
    const lot = (seller: string, qty: number) => ({ key: seller, seller, cond: 'N' as const, unit: 1, qty, countryCode: 'KR', feedback: null });
    const lots = new Map([['g1', { lots: [lot('b', 5), lot('a', 5), lot('c', 100)] }], ['g2', { lots: [lot('a', 2)] }]]);
    expect(rankSellers([{ id: 'g1', qty: 10 }, { id: 'g2', qty: 10 }], lots, 2)).toEqual(['c', 'a']);
  });
  it('termsOf: no info → shipping unknown; closed → does not ship; formula without a currency is dropped', () => {
    expect(termsOf('s', 'JP', null)).toEqual({ seller: 's', country: 'JP', shipsTo: null });
    const info: SellerShipInfo = { seller: 's', shipsTo: true, closed: false, minBuy: { amount: 5, currency: 'USD' }, quote: { kind: 'formula', base: 3, per100g: 0.25, maxG: 2000, freeOver: null, currency: 'USD', confidence: 1 }, fetchedAt: null };
    expect(termsOf('s', 'JP', info)).toEqual({ seller: 's', country: 'JP', shipsTo: true, minBuy: { amount: 5, currency: 'USD' }, quote: { kind: 'formula', base: 3, per100g: 0.25, maxG: 2000, currency: 'USD' } });
    expect(termsOf('s', 'JP', { ...info, closed: true }).shipsTo).toBe(false);
    expect(termsOf('s', 'JP', { ...info, quote: { ...info.quote!, currency: null } })).not.toHaveProperty('quote');
    expect(termsOf('s', 'JP', { ...info, quote: { kind: 'unknown', base: null, per100g: null, maxG: null, freeOver: null, currency: null, confidence: 0 } }).quote).toEqual({ kind: 'unknown', currency: 'USD' });
  });
});

describe('fx · destination · flag', () => {
  it('solverFx: rates are base-currency per one unit of the currency', () => {
    const fx = solverFx('KRW', { USD: 1, KRW: 1300, EUR: 0.9 });
    expect(fx.base).toBe('KRW');
    expect(fx.rates.USD).toBe(1300);
    expect(fx.rates.EUR).toBeCloseTo(1300 / 0.9, 6);
    expect(fx.rates).not.toHaveProperty('KRW');
    expect(solverFx('USD', { USD: 1, KRW: 1300 }).rates.KRW).toBeCloseTo(1 / 1300, 9);
  });
  it('destOf: profile country, else the currency, else none', () => {
    expect(destOf('us', 'KRW')).toBe('US');
    expect(destOf(null, 'KRW')).toBe('KR');
    expect(destOf('Korea', 'JPY')).toBe('JP');
    expect(destOf(undefined, 'USD')).toBeNull();
  });
  it('SELLER_PLANS is off unless 1/true', () => {
    expect(sellerPlansEnabled({})).toBe(false);
    expect(sellerPlansEnabled({ SELLER_PLANS: '0' })).toBe(false);
    expect(sellerPlansEnabled({ SELLER_PLANS: '1' })).toBe(true);
    expect(sellerPlansEnabled({ SELLER_PLANS: 'true' })).toBe(true);
  });
});

describe('fake sellers', () => {
  it('11 sellers across countries, with every quote kind, a minimum purchase, a no-ship country and a failing lookup', () => {
    expect(FAKE_SELLERS).toHaveLength(11);
    expect(new Set(FAKE_SELLERS.map((s) => s.country)).size).toBeGreaterThanOrEqual(8);
    expect(new Set(FAKE_SELLERS.map((s) => s.ship.quote!.kind))).toEqual(new Set(['formula', 'flat', 'free_over', 'rfq', 'unknown']));
    expect(FAKE_SELLERS.some((s) => s.ship.minBuy)).toBe(true);
    expect(fakeShipInfo('au_outback_bricks', 'KR').shipsTo).toBe(false);
    expect(fakeShipInfo('au_outback_bricks', 'US').shipsTo).toBe(true);
    expect(() => fakeShipInfo('hk_harbor_bricks', 'KR')).toThrow();
  });
  it('lots are deterministic, cheapest first, capped by the limit, with seller ids that pass the store-name rule', () => {
    const a = fakeSellerLots('3001', 5, 'N', 'USD', 25), b = fakeSellerLots('3001', 5, 'N', 'USD', 25);
    expect(a).toEqual(b);
    expect(a!.lots.length).toBeGreaterThanOrEqual(5);
    expect(a!.lots.map((l) => l.unit)).toEqual([...a!.lots.map((l) => l.unit)].sort((x, y) => x - y));
    expect(fakeSellerLots('3001', 5, 'N', 'USD', 3)!.lots).toHaveLength(3);
    expect(lotsFromApi(a!.lots, 'N')).toHaveLength(a!.lots.length);
  });
  it('the sellers differ enough that the three plans come out different (cheapest ≠ fewest on a many-part plan)', () => {
    const items = ['3001', '3002', '3003', '3004', '3005', '3010', '3020', '3022', '3023', '3024', '3068', '3069'];
    const groups = items.map((i) => ({ id: `${i}:5:N`, itemId: i, blColor: 5, cond: 'N' as const, qty: 40, lineIds: [] }));
    const lots = new Map(groups.map((g) => { const r = fakeSellerLots(g.itemId, 5, 'N', 'USD', 25); const gl = groupLots(g.id, [{ cond: 'N', rows: r?.lots ?? [], totalListings: r?.total ?? 0 }], null); return [g.id, gl]; }));
    const sellers = new Map(FAKE_SELLERS.map((s) => [s.id, { seller: s.id, country: s.country, shipsTo: s.noShip?.includes('KR') ? false : null } as const]));
    const r = solve({ groups, lots, sellers, cost: makeCostModel({ dest: 'KR', fx: { base: 'USD', rates: { USD: 1, KRW: 1 / 1300, EUR: 1.1 } } }) });
    expect(r.fewest.landed.sellers).toBeLessThan(r.cheapest.landed.sellers);
    expect(r.cheapest.landed.parts).toBeLessThanOrEqual(r.fewest.landed.parts);
    expect(r.balanced.landed.total).toBeLessThanOrEqual(r.cheapest.landed.total);
    expect(r.cheapest.assignment.takes.some((t) => t.seller === 'au_outback_bricks')).toBe(false); // 한국으로 안 보낸다
  });
});

describe('part weights in the raw data', () => {
  // 판매자 하나(공식 견적 공식: 기본 4 + 100g당 1) · 부품 하나(100개) — 무게가 있으면 견적이 실제, 없으면 추정
  const rawOf = (weights?: Record<string, number>): SellersRaw => ({
    v: 2, at: 'x', currency: 'USD', usdRates: { USD: 1 }, dests: ['US'], ...(weights ? { weights } : {}),
    groups: [{ group: '3001:5:N', lots: [{ key: 'a:1', seller: 'a', lot: 1, cond: 'N', unit: 100_000, qty: 500, countryCode: 'US', feedback: null }], marketQty: 500 }],
    sellers: [{ seller: 'a', country: 'US', ships: { US: { seller: 'a', shipsTo: true, closed: false, minBuy: null, quote: { kind: 'formula', base: 4, per100g: 1, maxG: 20000, currency: 'USD', confidence: 1 }, fetchedAt: '' } as unknown as SellerShipInfo } }],
  });
  const groups = [{ id: '3001:5:N', itemId: '3001', blColor: 5, cond: 'N' as const, qty: 100, lineIds: ['3001:5'] }];
  it('a known weight makes the formula quote actual: 100 pieces x 2g = 200g -> 4 + 2 = 6', () => {
    const r = solveFromRaw(rawOf({ '3001': 2 }), groups, 'US').cheapest;
    expect(r.perSeller[0]).toMatchObject({ shipBasis: 'actual', ship: 6_000_000 });
  });
  it('a part without a weight is an estimate, and so is a different item\'s weight', () => {
    expect(solveFromRaw(rawOf(), groups, 'US').cheapest.perSeller[0]!.shipBasis).toBe('estimated');
    expect(solveFromRaw(rawOf({ '3023': 2 }), groups, 'US').cheapest.perSeller[0]!.shipBasis).toBe('estimated');
  });
  it('fake weights are stable per item and some are unknown', () => {
    expect(fakeWeightG('3001')).toBe(fakeWeightG('3001'));
    const all = Array.from({ length: 200 }, (_, i) => fakeWeightG(`p${i}`));
    expect(all.some((w) => w === null)).toBe(true); expect(all.filter((w) => w !== null).every((w) => w! > 0)).toBe(true);
  });
});

describe('termsOf — quote numbers are validated', () => {
  const info = (q: Record<string, unknown>) => ({ seller: 's', shipsTo: true, closed: false, minBuy: null, fetchedAt: null, quote: { kind: 'formula', base: 5, per100g: 2, maxG: 1000, freeOver: null, currency: 'USD', confidence: 1, ...q } }) as unknown as SellerShipInfo;
  it('a sane quote is kept', () => expect(termsOf('s', 'DE', info({})).quote).toMatchObject({ kind: 'formula', base: 5, per100g: 2, maxG: 1000 }));
  it.each([['base', -1], ['per100g', -0.5], ['maxG', -10], ['freeOver', -3], ['base', Infinity], ['per100g', NaN]])('%s = %s → the whole quote is dropped (estimate)', (k, v) => {
    expect(termsOf('s', 'DE', info({ [k as string]: v })).quote).toBeUndefined();
  });
  it('zero is allowed (a free-shipping formula)', () => expect(termsOf('s', 'DE', info({ base: 0, per100g: 0 })).quote).toMatchObject({ base: 0, per100g: 0 }));
});

describe('country codes and same-plan flag', () => {
  it('lotsFromApi maps the mimic server\'s UK to GB (and leaves other codes alone)', () => {
    const rows = [{ seller: 'a1', store: 'a1', countryCode: 'UK', country: 'United Kingdom', unit: 1, qty: 1, lot: 1, feedback: null }, { seller: 'b1', store: 'b1', countryCode: 'DE', country: 'Germany', unit: 1, qty: 1, lot: 2, feedback: null }] as unknown as ApiLot[];
    expect(lotsFromApi(rows, 'N').map((l) => l.countryCode)).toEqual(['GB', 'DE']);
  });
  const res = (b: [string[], number], f: [string[], number]) => ({ balanced: { perSeller: b[0].map((seller) => ({ seller })), landed: { total: b[1] } }, fewest: { perSeller: f[0].map((seller) => ({ seller })), landed: { total: f[1] } } }) as never;
  it('balancedSameAsFewest: same sellers and total only', () => {
    expect(balancedSameAsFewest(res([['b', 'a'], 10], [['a', 'b'], 10]))).toBe(true);
    expect(balancedSameAsFewest(res([['a'], 10], [['a'], 11]))).toBe(false);
    expect(balancedSameAsFewest(res([['a', 'c'], 10], [['a', 'b'], 10]))).toBe(false);
  });
});
