import { z } from 'zod';
import type { Tx } from '../db.js';
import { HttpError, notFound } from '../errors.js';
import {
  type Alternative, DEFAULT_PREFERENCES, type Offer, type OwnedLine, type Preferences, quote, type Quote,
  type Requirement, type Seller, shortfall, type Shortfall, type Strategy,
} from './plan.js';

export const PreferencesInput = z.object({
  /** Step 1 — "없어요" is the default; `collections` deducts owned parts. */
  owned: z.enum(['none', 'collections']).default('none'),
  collectionIds: z.array(z.uuid()).max(20).optional(),
  conditions: z.array(z.enum(['new', 'used', 'damaged'])).min(1).default(DEFAULT_PREFERENCES.conditions),
  allocations: z.array(z.enum(['free', 'in_set', 'lent'])).min(1).default(DEFAULT_PREFERENCES.allocations),
  includeOptional: z.boolean().default(false),
  allowAlternatives: z.boolean().default(false),
  region: z.string().regex(/^[A-Z]{2}$/).default('KR'),
  strategy: z.enum(['total_cost', 'fewest_sellers']).default('total_cost'),
});
export type PreferencesInput = z.infer<typeof PreferencesInput>;

/** Initial scope: KR / KRW (open decision §11). */
export const REGION_CURRENCY: Record<string, string> = { KR: 'KRW' };

export async function loadRequirements(tx: Tx, releaseId: string): Promise<Requirement[]> {
  const { rows } = await tx.query(
    `SELECT pr.part_id, pr.color_id, pr.quantity, pr.optional, p.id IS NOT NULL AS part_known, co.id IS NOT NULL AS color_known
       FROM part_requirements pr LEFT JOIN parts p ON p.id = pr.part_id LEFT JOIN colors co ON co.id = pr.color_id
      WHERE pr.release_id = $1 ORDER BY pr.optional, pr.part_id, pr.color_id`, [releaseId]);
  return rows.map((r) => ({ partId: r.part_id, colorId: r.color_id, quantity: r.quantity, optional: r.optional, known: r.part_known && r.color_known }));
}

/** Owned lines from the caller's collections (RLS: never anyone else's). Unknown ids → 404. */
export async function loadOwned(tx: Tx, userId: string | null, prefs: PreferencesInput): Promise<{ lines: OwnedLine[]; collections: Array<{ id: string; name: string }> }> {
  if (prefs.owned === 'none') return { lines: [], collections: [] };
  if (!userId) throw new HttpError(401, 'unauthorized', '보유 부품을 빼려면 로그인해 주세요.');
  const cols = (await tx.query(
    `SELECT id, name FROM user_collections WHERE user_id = $1 ${prefs.collectionIds ? 'AND id = ANY($2)' : ''} ORDER BY created_at`,
    prefs.collectionIds ? [userId, prefs.collectionIds] : [userId])).rows;
  if (prefs.collectionIds && cols.length !== new Set(prefs.collectionIds).size) throw notFound('컬렉션을 찾을 수 없습니다.');
  const { rows } = await tx.query(
    'SELECT part_id, color_id, quantity, condition, allocation FROM collection_lines WHERE collection_id = ANY($1)', [cols.map((c) => c.id)]);
  return {
    lines: rows.map((r) => ({ partId: r.part_id, colorId: r.color_id, quantity: r.quantity, condition: r.condition, allocation: r.allocation })),
    collections: cols,
  };
}

export async function loadAlternatives(tx: Tx, releaseId: string): Promise<Alternative[]> {
  const { rows } = await tx.query('SELECT * FROM part_alternatives WHERE release_id = $1', [releaseId]);
  return rows.map(mapAlternative);
}

export const mapAlternative = (r: Record<string, any>): Alternative & { id: string } => ({
  id: r.id, fromPartId: r.from_part_id, fromColorId: r.from_color_id, toPartId: r.to_part_id, toColorId: r.to_color_id,
  kind: r.kind, structural: r.structural, creatorApproved: r.creator_approved, notes: r.notes,
});

export async function loadMarket(tx: Tx, parts: string[]): Promise<{ sellers: Seller[]; offers: Offer[] }> {
  const sellers = (await tx.query('SELECT * FROM part_sellers WHERE active ORDER BY name')).rows.map((s) => ({
    id: s.id, name: s.name, website: s.website, currency: s.currency, shipsTo: s.ships_to,
    minOrderMinor: s.min_order_minor === null ? null : Number(s.min_order_minor),
    shippingState: s.shipping_state, shippingMinor: s.shipping_minor === null ? null : Number(s.shipping_minor), isDemo: s.is_demo,
  }));
  const offers = (await tx.query('SELECT * FROM part_offers WHERE part_id = ANY($1)', [parts])).rows.map((o) => ({
    sellerId: o.seller_id, partId: o.part_id, colorId: o.color_id, condition: o.condition,
    unitPriceMinor: Number(o.unit_price_minor), priceState: o.price_state, stockQty: o.stock_qty,
    capturedAt: new Date(o.captured_at), expiresAt: new Date(o.expires_at),
  }));
  return { sellers, offers };
}

export interface Preparation {
  preferences: PreferencesInput & { currency: string };
  shortfall: Shortfall;
  quotes: Record<Strategy, Quote>;
  collections: Array<{ id: string; name: string }>;
}

/** Shortfall + both seller strategies for one release, as seen by the actor's transaction. */
export async function prepare(tx: Tx, releaseId: string, userId: string | null, prefs: PreferencesInput, now = new Date()): Promise<Preparation> {
  const currency = REGION_CURRENCY[prefs.region];
  if (!currency) throw new HttpError(422, 'region_unsupported', '아직 이 지역의 구매 계획은 지원하지 않아요. (현재: KR)');
  const reqs = await loadRequirements(tx, releaseId);
  if (!reqs.length) throw new HttpError(422, 'no_bom', '이 릴리즈에는 부품표가 없습니다.');
  const owned = await loadOwned(tx, userId, prefs);
  const p: Preferences = { conditions: prefs.conditions, allocations: prefs.allocations, includeOptional: prefs.includeOptional, allowAlternatives: prefs.allowAlternatives };
  const sf = shortfall(reqs, owned.lines, await loadAlternatives(tx, releaseId), p);
  const needs = sf.lines.filter((l) => l.needed > 0).map((l) => ({ partId: l.partId, colorId: l.colorId, qty: l.needed }));
  const market = await loadMarket(tx, [...new Set(needs.map((n) => n.partId))]);
  // Offers are new/used only; a "damaged" preference never buys damaged parts.
  const conditions = prefs.conditions.filter((c) => c !== 'damaged');
  const q = (strategy: Strategy) => quote(needs, market.sellers, market.offers, { strategy, region: prefs.region, currency, conditions, now });
  return {
    preferences: { ...prefs, currency },
    shortfall: sf,
    quotes: { total_cost: q('total_cost'), fewest_sellers: q('fewest_sellers') },
    collections: owned.collections,
  };
}

/**
 * Readiness `purchase_availability` (S2 §6) from permitted seller snapshots for a region:
 * checked = every required line has fresh stock · stale = only with expired snapshots · unknown otherwise.
 * Never a guarantee of current stock. Service path.
 */
export async function refreshAvailability(tx: Tx, releaseId: string, region = 'KR', now = new Date()) {
  const reqs = (await loadRequirements(tx, releaseId)).filter((r) => !r.optional);
  const market = await loadMarket(tx, [...new Set(reqs.map((r) => r.partId))]);
  const reachable = new Set(market.sellers.filter((s) => s.shipsTo.includes(region)).map((s) => s.id));
  let fresh = 0, any = 0;
  for (const r of reqs) {
    const offers = market.offers.filter((o) => reachable.has(o.sellerId) && o.partId === r.partId && o.colorId === r.colorId);
    if (offers.filter((o) => o.expiresAt > now).reduce((s, o) => s + o.stockQty, 0) >= r.quantity) fresh++;
    if (offers.reduce((s, o) => s + o.stockQty, 0) >= r.quantity) any++;
  }
  const oldest = market.offers.filter((o) => reachable.has(o.sellerId)).map((o) => o.capturedAt.getTime());
  const at = oldest.length ? new Date(Math.min(...oldest)).toISOString().slice(0, 16).replace('T', ' ') : null;
  const [state, notes] = !reqs.length ? ['unknown', '부품표가 비어 있습니다.']
    : fresh === reqs.length ? ['checked', `${region} 기준 판매 정보 스냅샷(${at} UTC)에서 모든 필수 부품의 재고를 확인했습니다. 현재 재고를 보장하지 않습니다.`]
    : any === reqs.length ? ['stale', `${region} 기준 판매 정보가 오래되었습니다. 다시 확인이 필요합니다.`]
    : ['unknown', `${region} 기준 판매 정보가 있는 필수 부품: ${any}/${reqs.length}행. 나머지는 미확인입니다.`];
  await tx.query(
    `INSERT INTO readiness_checks (release_id, kind, state, notes, details, source, checked_at)
     VALUES ($1, 'purchase_availability', $2, $3, $4, 'system', now())
     ON CONFLICT (release_id, kind) DO UPDATE SET state = EXCLUDED.state, notes = EXCLUDED.notes, details = EXCLUDED.details,
       source = 'system', checked_at = now(), reviewer_id = NULL`,
    [releaseId, state, notes, JSON.stringify({ region, lines: reqs.length, fresh, any })]);
}
