import { Inject, Injectable } from '@nestjs/common';
import { audit } from '../../audit.js';
import { parseCsv } from '../../builds/bom.js';
import type { User } from '../../core/context.js';
import { type Actor, Db, GUEST } from '../../db.js';
import { HttpError, notFound } from '../../errors.js';
import { refreshAvailability } from '../../parts/service.js';
import { likeEscape } from '../../shared/common.js';
import type { IdentifierImportInput, OfferImportInput, SearchInput, SellerInput, SellerPatchInput } from './parts.schemas.js';

const mapSeller = (s: Record<string, any>) => ({
  id: s.id, name: s.name, country: s.country, website: s.website, shipsTo: s.ships_to, currency: s.currency,
  minOrderMinor: s.min_order_minor === null ? null : Number(s.min_order_minor),
  shippingState: s.shipping_state, shippingMinor: s.shipping_minor === null ? null : Number(s.shipping_minor),
  dataSource: s.data_source, isDemo: s.is_demo, active: s.active,
});

/** Part catalog (public) and the permitted market data staff maintain (PRT-07). */
@Injectable()
export class PartsService {
  constructor(@Inject(Db) private readonly db: Db) {}

  // ------------------------------------------------------------- catalog
  async colors() {
    const rows = await this.db.asActor(GUEST, async (tx) =>
      (await tx.query('SELECT id, name, rgb, is_trans FROM colors ORDER BY id')).rows);
    return { items: rows.map((r) => ({ id: r.id, name: r.name, rgb: r.rgb, isTrans: r.is_trans })) };
  }

  search(actor: Actor, { q, limit }: SearchInput) {
    return this.db.asActor(actor, async (tx) => {
      // No query: parts used by published works first (what people actually need).
      const { rows } = q
        ? await tx.query(
            `SELECT p.id, p.name, p.category,
                    (SELECT count(DISTINCT r.creation_id)::int FROM part_requirements pr JOIN creation_releases r ON r.id = pr.release_id
                      WHERE pr.part_id = p.id AND r.status = 'published') AS used_in
               FROM parts p
              WHERE p.id = lower($1) OR p.id LIKE lower($2) OR p.name ILIKE $3
                 OR EXISTS (SELECT 1 FROM part_identifiers i WHERE i.part_id = p.id AND lower(i.external_code) = lower($1))
              ORDER BY (p.id = lower($1)) DESC, (p.id LIKE lower($2)) DESC, used_in DESC, length(p.name), p.id LIMIT $4`,
            [q, `${q.replace(/[\\%_]/g, '')}%`, likeEscape(q), limit])
        : await tx.query(
            `SELECT p.id, p.name, p.category, count(DISTINCT r.creation_id)::int AS used_in
               FROM part_requirements pr JOIN creation_releases r ON r.id = pr.release_id AND r.status = 'published'
               JOIN parts p ON p.id = pr.part_id
              GROUP BY p.id ORDER BY used_in DESC, p.id LIMIT $1`, [limit]);
      const ids = (await tx.query(
        'SELECT part_id, namespace, external_code, confidence FROM part_identifiers WHERE part_id = ANY($1) ORDER BY namespace',
        [rows.map((r) => r.id)])).rows;
      return {
        q: q ?? null,
        items: rows.map((r) => ({
          id: r.id, name: r.name, category: r.category, usedIn: r.used_in,
          identifiers: ids.filter((i) => i.part_id === r.id).map((i) => ({ namespace: i.namespace, code: i.external_code, confidence: i.confidence })),
        })),
      };
    });
  }

  detail(actor: Actor, partId: string) {
    return this.db.asActor(actor, async (tx) => {
      const p = (await tx.query('SELECT * FROM parts WHERE id = $1', [partId])).rows[0];
      if (!p) throw notFound('카탈로그에 없는 부품 번호입니다.');
      const identifiers = (await tx.query('SELECT * FROM part_identifiers WHERE part_id = $1 ORDER BY namespace, external_code', [partId])).rows
        .map((i) => ({ namespace: i.namespace, code: i.external_code, confidence: i.confidence, source: i.source, updatedAt: i.updated_at }));
      // Colours this part appears in across published works the viewer can see (RLS).
      const colors = (await tx.query(
        `SELECT pr.color_id, co.name, co.rgb, sum(pr.quantity)::int AS qty, count(DISTINCT r.creation_id)::int AS works
           FROM part_requirements pr JOIN creation_releases r ON r.id = pr.release_id AND r.status = 'published'
           LEFT JOIN colors co ON co.id = pr.color_id
          WHERE pr.part_id = $1 GROUP BY pr.color_id, co.name, co.rgb ORDER BY works DESC, pr.color_id`, [partId])).rows
        .map((c) => ({ colorId: c.color_id, name: c.name, rgb: c.rgb, quantity: c.qty, works: c.works }));
      const usedIn = (await tx.query(
        `SELECT DISTINCT ON (c.id) c.id, c.slug, c.title, c.cover_asset_id, r.version
           FROM part_requirements pr JOIN creation_releases r ON r.id = pr.release_id AND r.status = 'published'
           JOIN creations c ON c.id = r.creation_id AND c.lifecycle_status = 'active' AND c.visibility = 'public'
          WHERE pr.part_id = $1 ORDER BY c.id, r.published_at DESC LIMIT 12`, [partId])).rows
        .map((c) => ({ id: c.id, slug: c.slug, title: c.title, version: c.version, coverThumbUrl: c.cover_asset_id ? `/api/v1/media/${c.cover_asset_id}?size=thumb` : null }));
      const owned = actor.userId ? (await tx.query(
        `SELECT l.color_id, co.name, co.rgb, l.condition, l.allocation, sum(l.quantity)::int AS qty
           FROM collection_lines l JOIN user_collections uc ON uc.id = l.collection_id LEFT JOIN colors co ON co.id = l.color_id
          WHERE uc.user_id = $1 AND l.part_id = $2 GROUP BY l.color_id, co.name, co.rgb, l.condition, l.allocation ORDER BY l.color_id`,
        [actor.userId, partId])).rows.map((o) => ({ colorId: o.color_id, colorName: o.name, colorRgb: o.rgb, condition: o.condition, allocation: o.allocation, quantity: o.qty }))
        : null;
      return { part: { id: p.id, name: p.name, category: p.category, source: p.source }, identifiers, colors, usedIn, owned };
    });
  }

  // ------------------------------------------------------------- staff: permitted market data (PRT-07)
  sellers(actor: User) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `SELECT s.*, (SELECT count(*)::int FROM part_offers o WHERE o.seller_id = s.id) AS offers,
                (SELECT count(*)::int FROM part_offers o WHERE o.seller_id = s.id AND o.expires_at <= now()) AS stale_offers,
                (SELECT max(captured_at) FROM part_offers o WHERE o.seller_id = s.id) AS last_captured
           FROM part_sellers s ORDER BY s.created_at`);
      return { items: rows.map((s) => ({ ...mapSeller(s), offers: s.offers, staleOffers: s.stale_offers, lastCapturedAt: s.last_captured })) };
    });
  }

  createSeller(actor: User, b: SellerInput) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `INSERT INTO part_sellers (name, country, website, ships_to, currency, min_order_minor, shipping_state, shipping_minor, data_source, is_demo, active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
        [b.name, b.country, b.website, b.shipsTo, b.currency, b.minOrderMinor, b.shippingState, b.shippingState === 'unknown' ? null : b.shippingMinor, b.dataSource, b.isDemo, b.active]);
      await audit(tx, { actorId: actor.userId, action: 'part_seller.created', objectType: 'part_seller', objectId: rows[0].id, metadata: { name: b.name, dataSource: b.dataSource } });
      return mapSeller(rows[0]);
    });
  }

  updateSeller(actor: User, id: string, b: SellerPatchInput) {
    return this.db.asActor(actor, async (tx) => {
      const cols: Record<string, unknown> = {
        name: b.name, country: b.country, website: b.website, ships_to: b.shipsTo, currency: b.currency, min_order_minor: b.minOrderMinor,
        shipping_state: b.shippingState, shipping_minor: b.shippingState === 'unknown' ? null : b.shippingMinor,
        data_source: b.dataSource, is_demo: b.isDemo, active: b.active,
      };
      const sets: string[] = [];
      const params: unknown[] = [id];
      for (const [col, v] of Object.entries(cols)) {
        if (v === undefined) continue;
        params.push(v);
        sets.push(`${col} = $${params.length}`);
      }
      if (!sets.length) throw new HttpError(400, 'bad_request', '바꿀 항목이 없습니다.');
      const { rows } = await tx.query(`UPDATE part_sellers SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, params);
      if (!rows[0]) throw notFound();
      await audit(tx, { actorId: actor.userId, action: 'part_seller.updated', objectType: 'part_seller', objectId: id, metadata: { fields: Object.keys(b) } });
      return mapSeller(rows[0]);
    });
  }

  /** Replaces one seller's snapshot. CSV: part_id,color_id,condition,unit_price,price_state,stock. */
  async importOffers(actor: User, b: OfferImportInput) {
    const table = parseCsv(b.csv);
    const header = (table[0] ?? []).map((h) => h.trim().toLowerCase());
    const col = (n: string) => header.indexOf(n);
    if (col('part_id') < 0 || col('color_id') < 0 || col('unit_price') < 0 || col('stock') < 0) {
      throw new HttpError(422, 'csv_invalid', '머리행에 part_id, color_id, unit_price, stock이 필요합니다.');
    }
    const errors: Array<{ line: number; message: string }> = [];
    const rows: Array<{ partId: string; colorId: number; condition: string; price: number; state: string; stock: number }> = [];
    const seen = new Set<string>();
    table.slice(1).forEach((c, i) => {
      const line = i + 2;
      const partId = (c[col('part_id')] ?? '').trim().toLowerCase();
      const colorId = Number(c[col('color_id')]);
      const condition = col('condition') >= 0 && c[col('condition')]?.trim() ? c[col('condition')]!.trim().toLowerCase() : 'new';
      const price = Number(c[col('unit_price')]);
      const state = col('price_state') >= 0 && c[col('price_state')]?.trim() ? c[col('price_state')]!.trim().toLowerCase() : 'estimated';
      const stock = Number(c[col('stock')]);
      if (!partId || !Number.isInteger(colorId)) return void errors.push({ line, message: '부품/색상 번호가 잘못되었습니다.' });
      if (!['new', 'used'].includes(condition)) return void errors.push({ line, message: 'condition은 new 또는 used입니다.' });
      if (!Number.isInteger(price) || price < 0) return void errors.push({ line, message: '가격은 0 이상의 정수(최소 화폐 단위)여야 합니다.' });
      if (!['confirmed', 'estimated'].includes(state)) return void errors.push({ line, message: 'price_state는 confirmed 또는 estimated입니다.' });
      if (!Number.isInteger(stock) || stock < 0) return void errors.push({ line, message: '재고는 0 이상의 정수여야 합니다.' });
      const k = `${partId}|${colorId}|${condition}`;
      if (seen.has(k)) return void errors.push({ line, message: `중복 행: ${partId} / 색 ${colorId} / ${condition}` });
      seen.add(k);
      rows.push({ partId, colorId, condition, price, state, stock });
    });
    const capturedAt = b.capturedAt ? new Date(b.capturedAt) : new Date();
    const expiresAt = new Date(capturedAt.getTime() + b.ttlHours * 3600_000);
    const preview = { rows: rows.length, errors, capturedAt, expiresAt, applied: false };
    if (!b.apply) return preview;
    if (errors.length) throw new HttpError(422, 'csv_invalid', '오류가 있는 행을 고친 뒤 적용해 주세요.', { errors });
    await this.db.asActor(actor, async (tx) => {
      const s = (await tx.query('SELECT id FROM part_sellers WHERE id = $1', [b.sellerId])).rows[0];
      if (!s) throw notFound();
      await tx.query('DELETE FROM part_offers WHERE seller_id = $1', [b.sellerId]);
      await tx.query(
        `INSERT INTO part_offers (seller_id, part_id, color_id, condition, unit_price_minor, price_state, stock_qty, captured_at, expires_at)
         SELECT $1, * , $8::timestamptz, $9::timestamptz FROM unnest($2::text[], $3::int[], $4::text[], $5::bigint[], $6::text[], $7::int[])`,
        [b.sellerId, rows.map((r) => r.partId), rows.map((r) => r.colorId), rows.map((r) => r.condition), rows.map((r) => r.price),
         rows.map((r) => r.state), rows.map((r) => r.stock), capturedAt, expiresAt]);
      await audit(tx, { actorId: actor.userId, action: 'part_offers.imported', objectType: 'part_seller', objectId: b.sellerId, metadata: { rows: rows.length, capturedAt, expiresAt } });
    });
    // Published releases get a fresh purchase-availability snapshot (system check).
    await this.db.asService(async (tx) => {
      const { rows: rels } = await tx.query("SELECT id FROM creation_releases WHERE status = 'published'");
      for (const r of rels) await refreshAvailability(tx, r.id);
    });
    return { ...preview, applied: true };
  }

  /** CSV: part_id,namespace,external_code,confidence,source. */
  importIdentifiers(actor: User, b: IdentifierImportInput) {
    const table = parseCsv(b.csv);
    const header = (table[0] ?? []).map((h) => h.trim().toLowerCase());
    const col = (n: string) => header.indexOf(n);
    if (['part_id', 'namespace', 'external_code', 'source'].some((n) => col(n) < 0)) {
      throw new HttpError(422, 'csv_invalid', '머리행에 part_id, namespace, external_code, source가 필요합니다.');
    }
    const errors: Array<{ line: number; message: string }> = [];
    const rows: Array<{ partId: string; namespace: string; code: string; confidence: string; source: string }> = [];
    table.slice(1).forEach((c, i) => {
      const line = i + 2;
      const r = {
        partId: (c[col('part_id')] ?? '').trim().toLowerCase(), namespace: (c[col('namespace')] ?? '').trim().toLowerCase(),
        code: (c[col('external_code')] ?? '').trim(), source: (c[col('source')] ?? '').trim(),
        confidence: col('confidence') >= 0 && c[col('confidence')]?.trim() ? c[col('confidence')]!.trim().toLowerCase() : 'unverified',
      };
      if (!r.partId || !r.code) return void errors.push({ line, message: '부품 번호와 외부 코드가 필요합니다.' });
      if (!['bricklink', 'lego_element', 'rebrickable', 'brickowl'].includes(r.namespace)) return void errors.push({ line, message: `알 수 없는 namespace: ${r.namespace}` });
      if (!['exact', 'probable', 'unverified'].includes(r.confidence)) return void errors.push({ line, message: `confidence는 exact/probable/unverified입니다.` });
      if (!r.source) return void errors.push({ line, message: '출처(source)가 필요합니다.' });
      rows.push(r);
    });
    return this.db.asActor(actor, async (tx) => {
      const known = new Set((await tx.query('SELECT id FROM parts WHERE id = ANY($1)', [rows.map((r) => r.partId)])).rows.map((r) => r.id));
      for (const r of rows) if (!known.has(r.partId)) errors.push({ line: 0, message: `카탈로그에 없는 부품: ${r.partId}` });
      const preview = { rows: rows.length, errors, applied: false };
      if (!b.apply) return preview;
      if (errors.length) throw new HttpError(422, 'csv_invalid', '오류가 있는 행을 고친 뒤 적용해 주세요.', { errors });
      await tx.query(
        `INSERT INTO part_identifiers (part_id, namespace, external_code, confidence, source)
         SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[])
         ON CONFLICT (part_id, namespace, external_code) DO UPDATE SET confidence = EXCLUDED.confidence, source = EXCLUDED.source, updated_at = now()`,
        [rows.map((r) => r.partId), rows.map((r) => r.namespace), rows.map((r) => r.code), rows.map((r) => r.confidence), rows.map((r) => r.source)]);
      await audit(tx, { actorId: actor.userId, action: 'part_identifiers.imported', objectType: 'part_identifier', metadata: { rows: rows.length } });
      return { ...preview, applied: true };
    });
  }
}
