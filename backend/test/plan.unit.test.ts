import { describe, expect, it } from 'vitest';
import { type Alternative, DEFAULT_PREFERENCES, type Offer, quote, type Seller, shortfall } from '../src/parts/plan.js';

// PRD S3 §5 calculation rules and §6 seller allocation, without a database.
const req = (partId: string, colorId: number, quantity: number, extra: Partial<{ optional: boolean; known: boolean }> = {}) =>
  ({ partId, colorId, quantity, optional: false, known: true, ...extra });
const own = (partId: string, colorId: number, quantity: number, condition: 'new' | 'used' | 'damaged' = 'used', allocation: 'free' | 'in_set' | 'lent' = 'free') =>
  ({ partId, colorId, quantity, condition, allocation });

describe('shortfall (PRT-01)', () => {
  it('50 owned / 30 required → 0 short; 30 owned / 50 required → 20 short; never negative', () => {
    expect(shortfall([req('3001', 4, 30)], [own('3001', 4, 50)], [], DEFAULT_PREFERENCES).lines[0]).toMatchObject({ owned: 30, needed: 0 });
    const s = shortfall([req('3001', 4, 50)], [own('3001', 4, 30)], [], DEFAULT_PREFERENCES);
    expect(s.lines[0]).toMatchObject({ owned: 30, needed: 20 });
    expect(s.totals).toMatchObject({ required: 50, needed: 20, covered: 30 });
    expect(s.totals.coverageRatio).toBeCloseTo(0.6);
    expect(s.status).toBe('short');
  });

  it('matches on part AND colour; owned parts are not counted twice across rows', () => {
    const s = shortfall([req('3001', 4, 2), req('3001', 1, 2)], [own('3001', 4, 3)], [], DEFAULT_PREFERENCES);
    expect(s.lines.map((l) => l.needed)).toEqual([0, 2]);
    const twice = shortfall([req('3001', 4, 2), req('3001', 4, 2, { optional: true })], [own('3001', 4, 3)], [], { ...DEFAULT_PREFERENCES, includeOptional: true });
    expect(twice.lines.map((l) => [l.optional, l.owned])).toEqual([[false, 2], [true, 1]]);
  });

  it('damaged / in-set / lent parts only count when the user says so', () => {
    const owned = [own('3001', 4, 5, 'damaged'), own('3001', 4, 5, 'used', 'in_set'), own('3001', 4, 5, 'used', 'lent')];
    expect(shortfall([req('3001', 4, 10)], owned, [], DEFAULT_PREFERENCES).totals.needed).toBe(10);
    expect(shortfall([req('3001', 4, 10)], owned, [], { ...DEFAULT_PREFERENCES, conditions: ['used', 'damaged'], allocations: ['free', 'in_set'] }).totals.needed).toBe(0);
  });

  it('an unverified id is never "100% ready" even with nothing to buy', () => {
    const s = shortfall([req('zz999', 4, 1, { known: false })], [own('zz999', 4, 1)], [], DEFAULT_PREFERENCES);
    expect(s.totals.needed).toBe(0);
    expect(s.status).toBe('uncertain');
  });

  it('optional rows are skipped unless included', () => {
    const s = shortfall([req('3001', 4, 1), req('3004', 0, 4, { optional: true })], [], [], DEFAULT_PREFERENCES);
    expect(s.lines).toHaveLength(1);
    expect(s.totals.optionalSkipped).toBe(1);
  });
});

describe('alternatives (PRT-09)', () => {
  const alt = (a: Partial<Alternative>): Alternative => ({
    fromPartId: '3001', fromColorId: 4, toPartId: '3001', toColorId: 1, kind: 'color_variant', structural: false, creatorApproved: false, notes: '', ...a,
  });
  it('are off by default (원형 유지) and only use leftovers after exact matches', () => {
    const reqs = [req('3001', 4, 4), req('3001', 1, 1)];
    const owned = [own('3001', 1, 3)];
    const alts = [alt({ creatorApproved: true })];
    const off = shortfall(reqs, owned, alts, DEFAULT_PREFERENCES);
    expect(off.lines[0]!.needed).toBe(4);
    expect(off.suggestions[0]!.reason).toBe('not_allowed');
    const on = shortfall(reqs, owned, alts, { ...DEFAULT_PREFERENCES, allowAlternatives: true });
    expect(on.lines[0]).toMatchObject({ needed: 2, viaAlternatives: [{ partId: '3001', colorId: 1, qty: 2 }] });
    expect(on.lines[1]!.needed).toBe(0); // blue requirement served first
  });

  it('structural or different-part substitutes need creator approval; same-mold ones only the opt-in', () => {
    const prefs = { ...DEFAULT_PREFERENCES, allowAlternatives: true };
    const structural = shortfall([req('3001', 4, 1)], [own('3010', 4, 1)], [alt({ toPartId: '3010', toColorId: 4, kind: 'different_part', structural: true })], prefs);
    expect(structural.totals.needed).toBe(1);
    expect(structural.suggestions[0]!.reason).toBe('needs_creator_approval');
    const sameMold = shortfall([req('3001', 4, 1)], [own('3001b', 4, 1)], [alt({ toPartId: '3001b', toColorId: 4, kind: 'same_mold' })], prefs);
    expect(sameMold.totals.needed).toBe(0);
  });
});

describe('quote (§6)', () => {
  const now = new Date('2026-10-20T00:00:00Z');
  const seller = (id: string, s: Partial<Seller> = {}): Seller => ({
    id, name: id, website: null, currency: 'KRW', shipsTo: ['KR'], minOrderMinor: null, shippingState: 'confirmed', shippingMinor: 3000, isDemo: true, ...s,
  });
  const offer = (sellerId: string, partId: string, colorId: number, unitPriceMinor: number, stockQty: number, o: Partial<Offer> = {}): Offer => ({
    sellerId, partId, colorId, condition: 'new', unitPriceMinor, priceState: 'confirmed', stockQty,
    capturedAt: new Date('2026-10-19T00:00:00Z'), expiresAt: new Date('2026-10-22T00:00:00Z'), ...o,
  });
  const opts = { strategy: 'total_cost' as const, region: 'KR', currency: 'KRW', conditions: ['new' as const, 'used' as const], now };

  it('unknown shipping or unpriced parts make the total unknown — never 0', () => {
    const q = quote([{ partId: '3001', colorId: 4, qty: 2 }], [seller('a', { shippingState: 'unknown', shippingMinor: null })], [offer('a', '3001', 4, 100, 10)], opts);
    expect(q.parts).toMatchObject({ state: 'confirmed', amount: 200 });
    expect(q.shipping).toEqual({ state: 'unknown' });
    expect(q.total).toEqual({ state: 'unknown' });
    expect(q.warnings).toContain('shipping_unknown');
    expect(q.comparable).toBe(false);
    const missing = quote([{ partId: 'x', colorId: 0, qty: 1 }], [seller('a')], [], opts);
    expect(missing.parts.state).toBe('unknown');
    expect(missing.parts).not.toHaveProperty('amount');
    expect(missing.warnings).toContain('unfilled');
  });

  it('nothing to buy is a confirmed zero', () => {
    const q = quote([], [seller('a')], [], opts);
    expect(q.total).toEqual({ state: 'confirmed', amount: 0 });
  });

  it('splits a line across sellers when stock runs out, and flags the split and min order', () => {
    const q = quote([{ partId: '3001', colorId: 4, qty: 5 }], [seller('a', { minOrderMinor: 1000 }), seller('b')],
      [offer('a', '3001', 4, 100, 3), offer('b', '3001', 4, 150, 10)], opts);
    expect(q.allocations['3001|4']!.map((a) => [a.sellerId, a.qty])).toEqual([['a', 3], ['b', 2]]);
    expect(q.splitLines).toBe(1);
    expect(q.warnings).toEqual(expect.arrayContaining(['split_across_sellers', 'min_order_unmet']));
    expect(q.total).toEqual({ state: 'confirmed', amount: 300 + 300 + 6000 });
  });

  it('stale snapshots are estimates; sellers not shipping to the region are ignored', () => {
    const q = quote([{ partId: '3001', colorId: 4, qty: 1 }], [seller('a'), seller('far', { shipsTo: ['US'] })],
      [offer('a', '3001', 4, 100, 1, { expiresAt: new Date('2026-10-19T12:00:00Z') }), offer('far', '3001', 4, 1, 99)], opts);
    expect(q.allocations['3001|4']).toEqual([expect.objectContaining({ sellerId: 'a', stale: true, priceState: 'estimated' })]);
    expect(q.total.state).toBe('estimated');
    expect(q.warnings).toContain('stale_prices');
    expect(quote([{ partId: '3001', colorId: 4, qty: 1 }], [seller('far', { shipsTo: ['US'] })], [], opts).warnings).toContain('no_sellers_for_region');
  });

  it('fewest_sellers prefers one seller that covers everything over a cheaper split', () => {
    const needs = [{ partId: '3001', colorId: 4, qty: 2 }, { partId: '3003', colorId: 14, qty: 2 }];
    const offers = [offer('cheap1', '3001', 4, 10, 5), offer('cheap2', '3003', 14, 10, 5), offer('one', '3001', 4, 50, 5), offer('one', '3003', 14, 50, 5)];
    const sellers = [seller('cheap1'), seller('cheap2'), seller('one')];
    expect(quote(needs, sellers, offers, opts).sellers.map((s) => s.id).sort()).toEqual(['cheap1', 'cheap2']);
    expect(quote(needs, sellers, offers, { ...opts, strategy: 'fewest_sellers' }).sellers.map((s) => s.id)).toEqual(['one']);
  });
});
