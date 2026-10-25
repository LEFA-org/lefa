/**
 * Smart Parts calculations (PRD S3 §5, §6). Pure functions — no I/O — so the rules are unit-testable:
 *
 *   needed_qty     = max(required_qty - eligible_owned_qty, 0)
 *   coverage_ratio = sum(min(required, owned + approved alternatives)) / sum(required)
 *   unfilled_qty   = sum(max(needed - planned_supply, 0))
 *
 * Money is integer minor units. Anything not known is `unknown` with no amount — never 0.
 */

export type Condition = 'new' | 'used' | 'damaged';
export type Allocation = 'free' | 'in_set' | 'lent';
export type PriceState = 'confirmed' | 'estimated' | 'unknown';
export type Strategy = 'total_cost' | 'fewest_sellers';

export interface Requirement { partId: string; colorId: number; quantity: number; optional: boolean; known: boolean }
export interface OwnedLine { partId: string; colorId: number; quantity: number; condition: Condition; allocation: Allocation }
export interface Alternative {
  fromPartId: string; fromColorId: number; toPartId: string; toColorId: number;
  kind: 'same_mold' | 'color_variant' | 'different_part'; structural: boolean; creatorApproved: boolean; notes: string;
}

export interface Preferences {
  /** Which owned parts count as available (손상/세트 보관/대여 부품은 사용자가 정함). */
  conditions: Condition[];
  allocations: Allocation[];
  includeOptional: boolean;
  /** false = 원형 유지 (exact parts only). */
  allowAlternatives: boolean;
}

export const DEFAULT_PREFERENCES: Preferences = { conditions: ['new', 'used'], allocations: ['free'], includeOptional: false, allowAlternatives: false };

export interface ShortLine {
  partId: string; colorId: number; optional: boolean; known: boolean;
  required: number; owned: number; viaAlternatives: Array<{ partId: string; colorId: number; qty: number; kind: Alternative['kind'] }>;
  needed: number;
}

export interface Shortfall {
  lines: ShortLine[];
  totals: { required: number; covered: number; needed: number; coverageRatio: number; unknownLines: number; optionalSkipped: number };
  /** ready: nothing to buy and every id verified · short: parts to buy · uncertain: unverified ids, never "100% 준비". */
  status: 'ready' | 'short' | 'uncertain';
  /** Alternatives that exist but were not applied, with the reason. */
  suggestions: Array<Alternative & { reason: 'not_allowed' | 'needs_creator_approval' }>;
}

const key = (partId: string, colorId: number) => `${partId}|${colorId}`;

const ALT_ORDER: Record<Alternative['kind'], number> = { same_mold: 0, color_variant: 1, different_part: 2 };

/** Structural or different-part substitutes need the creator's approval; same-mold variants only the user's opt-in. */
export const alternativeApplicable = (a: Alternative) =>
  a.creatorApproved || (!a.structural && a.kind === 'same_mold');

export function shortfall(reqs: Requirement[], owned: OwnedLine[], alternatives: Alternative[], prefs: Preferences): Shortfall {
  const pool = new Map<string, number>();
  for (const o of owned) {
    if (!prefs.conditions.includes(o.condition) || !prefs.allocations.includes(o.allocation)) continue;
    pool.set(key(o.partId, o.colorId), (pool.get(key(o.partId, o.colorId)) ?? 0) + o.quantity);
  }
  const counted = reqs.filter((r) => prefs.includeOptional || !r.optional)
    // Required rows claim owned parts before optional/spare rows of the same part.
    .sort((a, b) => Number(a.optional) - Number(b.optional));
  const lines: ShortLine[] = counted.map((r) => {
    const k = key(r.partId, r.colorId);
    const use = Math.min(r.quantity, pool.get(k) ?? 0);
    pool.set(k, (pool.get(k) ?? 0) - use);
    return { partId: r.partId, colorId: r.colorId, optional: r.optional, known: r.known, required: r.quantity, owned: use, viaAlternatives: [], needed: r.quantity - use };
  });

  // Alternatives only draw on what is left after every exact requirement has been served.
  const suggestions: Shortfall['suggestions'] = [];
  const sorted = [...alternatives].sort((a, b) => ALT_ORDER[a.kind] - ALT_ORDER[b.kind]);
  for (const a of sorted) {
    const line = lines.find((l) => l.partId === a.fromPartId && l.colorId === a.fromColorId && l.needed > 0);
    if (!line) continue;
    const available = pool.get(key(a.toPartId, a.toColorId)) ?? 0;
    if (available <= 0) continue;
    if (!prefs.allowAlternatives) { suggestions.push({ ...a, reason: 'not_allowed' }); continue; }
    if (!alternativeApplicable(a)) { suggestions.push({ ...a, reason: 'needs_creator_approval' }); continue; }
    const use = Math.min(line.needed, available);
    pool.set(key(a.toPartId, a.toColorId), available - use);
    line.viaAlternatives.push({ partId: a.toPartId, colorId: a.toColorId, qty: use, kind: a.kind });
    line.needed -= use;
  }

  const required = lines.reduce((s, l) => s + l.required, 0);
  const needed = lines.reduce((s, l) => s + l.needed, 0);
  const unknownLines = lines.filter((l) => !l.known).length;
  return {
    lines,
    totals: {
      required, covered: required - needed, needed, unknownLines,
      coverageRatio: required ? (required - needed) / required : 1,
      optionalSkipped: reqs.length - counted.length,
    },
    status: unknownLines ? 'uncertain' : needed === 0 ? 'ready' : 'short',
    suggestions,
  };
}

// ---------------------------------------------------------------- seller allocation (§6)

export interface Seller {
  id: string; name: string; website: string | null; currency: string; shipsTo: string[];
  minOrderMinor: number | null; shippingState: PriceState; shippingMinor: number | null; isDemo: boolean;
}
export interface Offer {
  sellerId: string; partId: string; colorId: number; condition: 'new' | 'used';
  unitPriceMinor: number; priceState: 'confirmed' | 'estimated'; stockQty: number; capturedAt: Date; expiresAt: Date;
}
export interface Need { partId: string; colorId: number; qty: number }
export interface Allocated { sellerId: string; qty: number; unitPriceMinor: number; priceState: 'confirmed' | 'estimated'; stale: boolean }
export interface Money { state: PriceState; amount?: number }

export type QuoteWarning =
  | 'unfilled' | 'stale_prices' | 'estimated_prices' | 'min_order_unmet' | 'shipping_unknown'
  | 'split_across_sellers' | 'no_sellers_for_region' | 'currency_excluded';

export interface Quote {
  strategy: Strategy; region: string; currency: string;
  allocations: Record<string, Allocated[]>;   // keyed by `${partId}|${colorId}`
  sellers: Array<{
    id: string; name: string; website: string | null; isDemo: boolean; lines: number; qty: number;
    subtotal: Money; shipping: Money; minOrderMinor: number | null; minOrderMet: boolean | null; stale: boolean;
  }>;
  unfilledQty: number; unfilledLines: number; splitLines: number;
  parts: Money & { knownAmount: number }; shipping: Money; total: Money;
  snapshotAt: string | null; warnings: QuoteWarning[];
  /** Plans whose total is unknown are listed but never ranked against priced ones. */
  comparable: boolean;
}

const combine = (states: PriceState[]): PriceState =>
  states.includes('unknown') ? 'unknown' : states.includes('estimated') ? 'estimated' : 'confirmed';

export function quote(needs: Need[], sellers: Seller[], offers: Offer[], opts: { strategy: Strategy; region: string; currency: string; conditions: Condition[]; now: Date }): Quote {
  const warnings = new Set<QuoteWarning>();
  const sellerById = new Map(sellers.map((s) => [s.id, s]));
  const reachable = new Set(sellers.filter((s) => s.shipsTo.includes(opts.region) && s.currency === opts.currency).map((s) => s.id));
  if (sellers.some((s) => s.shipsTo.includes(opts.region) && s.currency !== opts.currency)) warnings.add('currency_excluded');
  if (needs.length && !reachable.size) warnings.add('no_sellers_for_region');

  const open = new Map(needs.filter((n) => n.qty > 0).map((n) => [key(n.partId, n.colorId), n.qty]));
  const stock = new Map<Offer, number>();
  const candidates = new Map<string, Offer[]>();
  for (const o of offers) {
    if (!reachable.has(o.sellerId) || o.stockQty <= 0 || !opts.conditions.includes(o.condition)) continue;
    const k = key(o.partId, o.colorId);
    if (!open.has(k)) continue;
    stock.set(o, o.stockQty);
    candidates.set(k, [...(candidates.get(k) ?? []), o]);
  }
  const fresh = (o: Offer) => o.expiresAt.getTime() > opts.now.getTime();
  for (const list of candidates.values()) list.sort((a, b) => a.unitPriceMinor - b.unitPriceMinor || Number(fresh(b)) - Number(fresh(a)));

  const allocations: Record<string, Allocated[]> = {};
  const taken = new Set<Offer>();
  const take = (k: string, o: Offer, qty: number) => {
    taken.add(o);
    stock.set(o, stock.get(o)! - qty);
    open.set(k, open.get(k)! - qty);
    const stale = !fresh(o);
    // A stale snapshot is at best an estimate.
    (allocations[k] ??= []).push({ sellerId: o.sellerId, qty, unitPriceMinor: o.unitPriceMinor, priceState: stale ? 'estimated' : o.priceState, stale });
  };

  if (opts.strategy === 'total_cost') {
    for (const [k, list] of candidates) {
      for (const o of list) {
        const q = Math.min(open.get(k)!, stock.get(o)!);
        if (q > 0) take(k, o, q);
      }
    }
  } else {
    // Greedy set cover: repeatedly pick the seller that supplies the most remaining pieces.
    for (;;) {
      const score = new Map<string, { qty: number; cost: number }>();
      for (const [k, list] of candidates) {
        const remaining = open.get(k)!;
        if (remaining <= 0) continue;
        const bySeller = new Map<string, { qty: number; cost: number }>();
        for (const o of list) {
          const s = bySeller.get(o.sellerId) ?? { qty: 0, cost: 0 };
          const q = Math.min(remaining - s.qty, stock.get(o)!);
          if (q > 0) bySeller.set(o.sellerId, { qty: s.qty + q, cost: s.cost + q * o.unitPriceMinor });
        }
        for (const [sid, v] of bySeller) {
          const t = score.get(sid) ?? { qty: 0, cost: 0 };
          score.set(sid, { qty: t.qty + v.qty, cost: t.cost + v.cost });
        }
      }
      const best = [...score].sort(([, a], [, b]) => b.qty - a.qty || a.cost - b.cost)[0];
      if (!best || best[1].qty <= 0) break;
      for (const [k, list] of candidates) {
        for (const o of list.filter((x) => x.sellerId === best[0])) {
          const q = Math.min(open.get(k)!, stock.get(o)!);
          if (q > 0) take(k, o, q);
        }
      }
    }
  }

  // ---- per-seller totals
  const perSeller = new Map<string, Quote['sellers'][number]>();
  const used: Allocated[] = [];
  for (const list of Object.values(allocations)) {
    for (const a of list) {
      used.push(a);
      const s = sellerById.get(a.sellerId)!;
      const row = perSeller.get(a.sellerId) ?? {
        id: s.id, name: s.name, website: s.website, isDemo: s.isDemo, lines: 0, qty: 0,
        subtotal: { state: 'confirmed' as PriceState, amount: 0 },
        shipping: s.shippingState === 'unknown' ? { state: 'unknown' as PriceState } : { state: s.shippingState, amount: s.shippingMinor! },
        minOrderMinor: s.minOrderMinor, minOrderMet: null, stale: false,
      };
      row.lines += 1;
      row.qty += a.qty;
      row.subtotal = { state: combine([row.subtotal.state, a.priceState]), amount: row.subtotal.amount! + a.qty * a.unitPriceMinor };
      row.stale ||= a.stale;
      perSeller.set(a.sellerId, row);
    }
  }
  for (const row of perSeller.values()) {
    row.minOrderMet = row.minOrderMinor == null ? null : row.subtotal.amount! >= row.minOrderMinor;
    if (row.minOrderMet === false) warnings.add('min_order_unmet');
    if (row.shipping.state === 'unknown') warnings.add('shipping_unknown');
  }

  const unfilledQty = [...open.values()].reduce((s, q) => s + Math.max(q, 0), 0);
  const unfilledLines = [...open.values()].filter((q) => q > 0).length;
  const splitLines = Object.values(allocations).filter((l) => new Set(l.map((a) => a.sellerId)).size > 1).length;
  if (unfilledQty) warnings.add('unfilled');
  if (splitLines) warnings.add('split_across_sellers');
  if (used.some((a) => a.stale)) warnings.add('stale_prices');
  if (used.some((a) => a.priceState === 'estimated')) warnings.add('estimated_prices');

  const knownAmount = used.reduce((s, a) => s + a.qty * a.unitPriceMinor, 0);
  const partsState: PriceState = unfilledQty ? 'unknown' : combine(used.map((a) => a.priceState));
  const sellersUsed = [...perSeller.values()];
  const shippingState: PriceState = combine(sellersUsed.map((r) => r.shipping.state));
  const shippingAmount = sellersUsed.reduce((s, r) => s + (r.shipping.amount ?? 0), 0);
  const parts = partsState === 'unknown' ? { state: partsState, knownAmount } : { state: partsState, amount: knownAmount, knownAmount };
  const shipping: Money = shippingState === 'unknown' ? { state: 'unknown' } : { state: shippingState, amount: shippingAmount };
  const totalState = combine([parts.state, shipping.state]);
  const captured = [...taken].map((o) => o.capturedAt.getTime());

  return {
    strategy: opts.strategy, region: opts.region, currency: opts.currency,
    allocations, sellers: sellersUsed, unfilledQty, unfilledLines, splitLines,
    parts, shipping,
    total: totalState === 'unknown' ? { state: 'unknown' } : { state: totalState, amount: knownAmount + shippingAmount },
    snapshotAt: captured.length ? new Date(Math.min(...captured)).toISOString() : null,
    warnings: [...warnings],
    comparable: totalState !== 'unknown',
  };
}
