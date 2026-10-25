import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppContext, parse, requireRole, requireUser } from '../app.js';
import { audit } from '../audit.js';
import { csvRow, parseCsv } from '../builds/bom.js';
import type { Tx } from '../db.js';
import { HttpError, notFound } from '../errors.js';
import { rowsFromCollectionCsv, type CollectionRow } from '../parts/csv.js';
import { refreshAvailability } from '../parts/service.js';
import { likeEscape } from './common.js';

const PartParam = z.object({ partId: z.string().trim().toLowerCase().min(1).max(64) });
const IdParam = z.object({ id: z.uuid() });
const LineParam = z.object({ id: z.uuid(), lineId: z.uuid() });
const SearchQuery = z.object({ q: z.string().trim().max(100).optional(), limit: z.coerce.number().int().min(1).max(60).default(30) });
const CollectionBody = z.object({ name: z.string().trim().min(1).max(60) });
const Condition = z.enum(['new', 'used', 'damaged']);
const Allocation = z.enum(['free', 'in_set', 'lent']);
const LineBody = z.object({
  partId: z.string().trim().toLowerCase().min(1).max(64).regex(/^\S+$/),
  colorId: z.number().int(),
  quantity: z.number().int().min(1).max(1000000),
  condition: Condition.default('used'),
  allocation: Allocation.default('free'),
  notes: z.string().max(300).default(''),
  /** add: increase an existing line · set: replace its quantity. */
  mode: z.enum(['add', 'set']).default('add'),
});
const LinePatch = z.object({ quantity: z.number().int().min(1).max(1000000).optional(), notes: z.string().max(300).optional() });
const ImportBody = z.object({ csv: z.string().max(4 * 1024 * 1024), mode: z.enum(['add', 'replace']).default('add'), apply: z.boolean().default(false) });
// No defaults on the shape: a PATCH must leave omitted fields untouched.
const SellerShape = {
  name: z.string().trim().min(1).max(100),
  country: z.string().regex(/^[A-Z]{2}$/),
  website: z.string().regex(/^https:\/\//).max(300).nullable(),
  shipsTo: z.array(z.string().regex(/^[A-Z]{2}$/)).max(50),
  currency: z.string().regex(/^[A-Z]{3}$/),
  minOrderMinor: z.number().int().min(0).nullable(),
  shippingState: z.enum(['confirmed', 'estimated', 'unknown']),
  shippingMinor: z.number().int().min(0).nullable(),
  dataSource: z.string().trim().min(1).max(300),
  isDemo: z.boolean(),
  active: z.boolean(),
};
const SellerBody = z.object({
  ...SellerShape,
  website: SellerShape.website.default(null), shipsTo: SellerShape.shipsTo.default([]), currency: SellerShape.currency.default('KRW'),
  minOrderMinor: SellerShape.minOrderMinor.default(null), shippingState: SellerShape.shippingState.default('unknown'),
  shippingMinor: SellerShape.shippingMinor.default(null), isDemo: SellerShape.isDemo.default(false), active: SellerShape.active.default(true),
});
const SellerPatch = z.object(SellerShape).partial();
const OfferImport = z.object({
  sellerId: z.uuid(), csv: z.string().max(4 * 1024 * 1024),
  capturedAt: z.iso.datetime().optional(), ttlHours: z.number().int().min(1).max(24 * 30).default(72), apply: z.boolean().default(false),
});
const IdentifierImport = z.object({ csv: z.string().max(4 * 1024 * 1024), apply: z.boolean().default(false) });

export const mapSeller = (s: Record<string, any>) => ({
  id: s.id, name: s.name, country: s.country, website: s.website, shipsTo: s.ships_to, currency: s.currency,
  minOrderMinor: s.min_order_minor === null ? null : Number(s.min_order_minor),
  shippingState: s.shipping_state, shippingMinor: s.shipping_minor === null ? null : Number(s.shipping_minor),
  dataSource: s.data_source, isDemo: s.is_demo, active: s.active,
});

/** Catalog names for a set of part / colour ids (unknown ids are simply absent). */
export async function catalogNames(tx: Tx, partIds: string[], colorIds: number[]) {
  const parts = new Map<string, string>((await tx.query('SELECT id, name FROM parts WHERE id = ANY($1)', [partIds])).rows.map((r) => [r.id, r.name]));
  const colors = new Map<number, { name: string; rgb: string }>((await tx.query('SELECT id, name, rgb FROM colors WHERE id = ANY($1)', [colorIds])).rows.map((r) => [r.id, { name: r.name, rgb: r.rgb }]));
  return { parts, colors };
}

/** Resolves ids that are not LDraw catalog ids through external mappings (e.g. a BrickLink code). */
async function resolveIds(tx: Tx, ids: string[]) {
  const known = new Set((await tx.query('SELECT id FROM parts WHERE id = ANY($1)', [ids])).rows.map((r) => r.id as string));
  const missing = ids.filter((i) => !known.has(i));
  const mapped = new Map<string, { partId: string; namespace: string; confidence: string; ambiguous: boolean }>();
  if (missing.length) {
    const { rows } = await tx.query(
      'SELECT lower(external_code) AS code, part_id, namespace, confidence FROM part_identifiers WHERE lower(external_code) = ANY($1)', [missing]);
    for (const r of rows) {
      const prev = mapped.get(r.code);
      // Two different LDraw parts behind one external code = ambiguous → left unresolved (미확인).
      mapped.set(r.code, prev && prev.partId !== r.part_id ? { ...prev, ambiguous: true } : { partId: r.part_id, namespace: r.namespace, confidence: r.confidence, ambiguous: false });
    }
  }
  return { known, mapped };
}

async function ownCollection(tx: Tx, id: string) {
  const c = (await tx.query('SELECT * FROM user_collections WHERE id = $1', [id])).rows[0];
  if (!c) throw notFound();
  return c;
}

async function collectionLines(tx: Tx, id: string) {
  const { rows } = await tx.query(
    `SELECT l.*, p.name AS part_name, co.name AS color_name, co.rgb AS color_rgb
       FROM collection_lines l LEFT JOIN parts p ON p.id = l.part_id LEFT JOIN colors co ON co.id = l.color_id
      WHERE l.collection_id = $1 ORDER BY l.part_id, l.color_id, l.condition, l.allocation`, [id]);
  return rows.map((r) => ({
    id: r.id, partId: r.part_id, colorId: r.color_id, quantity: r.quantity, condition: r.condition, allocation: r.allocation,
    notes: r.notes, partName: r.part_name, colorName: r.color_name, colorRgb: r.color_rgb,
    known: { part: r.part_name !== null, color: r.color_name !== null }, updatedAt: r.updated_at,
  }));
}

async function insertLines(tx: Tx, collectionId: string, rows: Array<Omit<CollectionRow, 'line'>>, mode: 'add' | 'set') {
  if (!rows.length) return;
  await tx.query(
    `INSERT INTO collection_lines (collection_id, part_id, color_id, quantity, condition, allocation, notes)
     SELECT $1, * FROM unnest($2::text[], $3::int[], $4::int[], $5::text[], $6::text[], $7::text[])
     ON CONFLICT (collection_id, part_id, color_id, condition, allocation) DO UPDATE
       SET quantity = ${mode === 'add' ? 'least(collection_lines.quantity + EXCLUDED.quantity, 1000000)' : 'EXCLUDED.quantity'},
           notes = CASE WHEN EXCLUDED.notes <> '' THEN EXCLUDED.notes ELSE collection_lines.notes END`,
    [collectionId, rows.map((r) => r.partId), rows.map((r) => r.colorId), rows.map((r) => r.quantity),
     rows.map((r) => r.condition), rows.map((r) => r.allocation), rows.map((r) => r.notes)]);
}

export async function partRoutes(app: FastifyInstance, { db }: AppContext) {
  // ------------------------------------------------------------- catalog
  app.get('/colors', async (_req, reply) => {
    const rows = await db.asActor({ userId: null, roles: [] }, async (tx) =>
      (await tx.query('SELECT id, name, rgb, is_trans FROM colors ORDER BY id')).rows);
    return reply.header('Cache-Control', 'public, max-age=3600').send({ items: rows.map((r) => ({ id: r.id, name: r.name, rgb: r.rgb, isTrans: r.is_trans })) });
  });

  app.get('/parts', async (req) => {
    const { q, limit } = parse(SearchQuery, req.query);
    return db.asActor(req.actor, async (tx) => {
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
  });

  app.get('/parts/:partId', async (req) => {
    const { partId } = parse(PartParam, req.params);
    return db.asActor(req.actor, async (tx) => {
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
      const owned = req.actor.userId ? (await tx.query(
        `SELECT l.color_id, co.name, co.rgb, l.condition, l.allocation, sum(l.quantity)::int AS qty
           FROM collection_lines l JOIN user_collections uc ON uc.id = l.collection_id LEFT JOIN colors co ON co.id = l.color_id
          WHERE uc.user_id = $1 AND l.part_id = $2 GROUP BY l.color_id, co.name, co.rgb, l.condition, l.allocation ORDER BY l.color_id`,
        [req.actor.userId, partId])).rows.map((o) => ({ colorId: o.color_id, colorName: o.name, colorRgb: o.rgb, condition: o.condition, allocation: o.allocation, quantity: o.qty }))
        : null;
      return { part: { id: p.id, name: p.name, category: p.category, source: p.source }, identifiers, colors, usedIn, owned };
    });
  });

  // ------------------------------------------------------------- collections (owner only; RLS)
  app.get('/collections', async (req) => {
    const actor = requireUser(req);
    return db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `SELECT c.*, (SELECT count(*)::int FROM collection_lines l WHERE l.collection_id = c.id) AS lines,
                (SELECT coalesce(sum(quantity), 0)::int FROM collection_lines l WHERE l.collection_id = c.id) AS pieces
           FROM user_collections c WHERE c.user_id = $1 ORDER BY c.created_at`, [actor.userId]);
      return { items: rows.map((c) => ({ id: c.id, name: c.name, visibility: c.visibility, lines: c.lines, pieces: c.pieces, updatedAt: c.updated_at })) };
    });
  });

  app.post('/collections', async (req, reply) => {
    const actor = requireUser(req);
    const body = parse(CollectionBody, req.body);
    const c = await db.asActor(actor, async (tx) => {
      const { rows } = await tx.query('INSERT INTO user_collections (user_id, name) VALUES ($1, $2) RETURNING *', [actor.userId, body.name]);
      await audit(tx, { actorId: actor.userId, action: 'collection.created', objectType: 'collection', objectId: rows[0].id });
      return rows[0];
    });
    return reply.status(201).send({ id: c.id, name: c.name, visibility: c.visibility, lines: 0, pieces: 0, updatedAt: c.updated_at });
  });

  app.patch('/collections/:id', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const body = parse(CollectionBody, req.body);
    return db.asActor(actor, async (tx) => {
      const { rows } = await tx.query('UPDATE user_collections SET name = $2 WHERE id = $1 RETURNING id, name', [id, body.name]);
      if (!rows[0]) throw notFound();
      return rows[0];
    });
  });

  app.delete('/collections/:id', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    return db.asActor(actor, async (tx) => {
      const { rowCount } = await tx.query('DELETE FROM user_collections WHERE id = $1', [id]);
      if (!rowCount) throw notFound();
      await audit(tx, { actorId: actor.userId, action: 'collection.deleted', objectType: 'collection', objectId: id });
      return { ok: true };
    });
  });

  app.get('/collections/:id', async (req, reply) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const format = (req.query as { format?: string }).format;
    return db.asActor(actor, async (tx) => {
      const c = await ownCollection(tx, id);
      const lines = await collectionLines(tx, id);
      if (format === 'csv') {
        const body = [csvRow(['part_id', 'color_id', 'quantity', 'condition', 'allocation', 'notes', 'part_name', 'color_name']),
          ...lines.map((l) => csvRow([l.partId, l.colorId, l.quantity, l.condition, l.allocation, l.notes, l.partName ?? '', l.colorName ?? '']))];
        return reply.header('Content-Type', 'text/csv; charset=utf-8')
          .header('Content-Disposition', `attachment; filename="collection-${id.slice(0, 8)}.csv"`)
          .send('﻿' + body.join('\r\n') + '\r\n');
      }
      return {
        collection: { id: c.id, name: c.name, visibility: c.visibility, updatedAt: c.updated_at },
        lines,
        summary: {
          lines: lines.length, pieces: lines.reduce((s, l) => s + l.quantity, 0),
          unknown: lines.filter((l) => !l.known.part || !l.known.color).length,
        },
      };
    });
  });

  app.post('/collections/:id/lines', async (req, reply) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const body = parse(LineBody, req.body);
    const lines = await db.asActor(actor, async (tx) => {
      await ownCollection(tx, id);
      await insertLines(tx, id, [{ ...body, partId: body.partId.replace(/\.dat$/, '') }], body.mode);
      return collectionLines(tx, id);
    });
    return reply.status(201).send({ lines });
  });

  app.patch('/collections/:id/lines/:lineId', async (req) => {
    const actor = requireUser(req);
    const { id, lineId } = parse(LineParam, req.params);
    const body = parse(LinePatch, req.body);
    return db.asActor(actor, async (tx) => {
      const { rowCount } = await tx.query(
        'UPDATE collection_lines SET quantity = coalesce($3, quantity), notes = coalesce($4, notes) WHERE id = $2 AND collection_id = $1',
        [id, lineId, body.quantity ?? null, body.notes ?? null]);
      if (!rowCount) throw notFound();
      return { lines: await collectionLines(tx, id) };
    });
  });

  app.delete('/collections/:id/lines/:lineId', async (req) => {
    const actor = requireUser(req);
    const { id, lineId } = parse(LineParam, req.params);
    return db.asActor(actor, async (tx) => {
      const { rowCount } = await tx.query('DELETE FROM collection_lines WHERE id = $2 AND collection_id = $1', [id, lineId]);
      if (!rowCount) throw notFound();
      return { lines: await collectionLines(tx, id) };
    });
  });

  /** Review first (mapping, duplicates, unknown ids), then apply (PRD S3 §7). */
  app.post('/collections/:id/import', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const body = parse(ImportBody, req.body);
    return db.asActor(actor, async (tx) => {
      await ownCollection(tx, id);
      const parsed = rowsFromCollectionCsv(body.csv);
      const { known, mapped } = await resolveIds(tx, [...new Set(parsed.rows.map((r) => r.partId))]);
      const colors = new Set((await tx.query('SELECT id FROM colors WHERE id = ANY($1)', [[...new Set(parsed.rows.map((r) => r.colorId))]])).rows.map((r) => r.id as number));
      const rows = parsed.rows.map((r) => {
        const m = mapped.get(r.partId);
        const resolved = known.has(r.partId) ? null : m && !m.ambiguous ? m : null;
        return {
          ...r, sourcePartId: r.partId, partId: resolved?.partId ?? r.partId,
          mapping: resolved ? { namespace: resolved.namespace, confidence: resolved.confidence } : null,
          known: { part: known.has(r.partId) || !!resolved, color: colors.has(r.colorId) },
          ambiguous: !!m?.ambiguous,
        };
      });
      const preview = {
        rows, errors: parsed.errors, merged: parsed.merged, mode: body.mode,
        mapped: rows.filter((r) => r.mapping).length,
        unknown: rows.filter((r) => !r.known.part || !r.known.color).map((r) => ({ line: r.line, partId: r.sourcePartId, colorId: r.colorId, ambiguous: r.ambiguous })),
        pieces: rows.reduce((s, r) => s + r.quantity, 0),
        applied: false,
      };
      if (!body.apply) return preview;
      if (parsed.errors.length) throw new HttpError(422, 'csv_invalid', '오류가 있는 행을 고친 뒤 가져와 주세요.', { errors: parsed.errors });
      if (body.mode === 'replace') await tx.query('DELETE FROM collection_lines WHERE collection_id = $1', [id]);
      // Mapped rows can collapse onto the same LDraw id; sum them before the upsert.
      const merged = new Map<string, Omit<CollectionRow, 'line'>>();
      for (const r of rows) {
        const k = `${r.partId}|${r.colorId}|${r.condition}|${r.allocation}`;
        const prev = merged.get(k);
        merged.set(k, prev ? { ...prev, quantity: prev.quantity + r.quantity } : { partId: r.partId, colorId: r.colorId, quantity: r.quantity, condition: r.condition, allocation: r.allocation, notes: r.notes });
      }
      await insertLines(tx, id, [...merged.values()], 'add');
      await audit(tx, { actorId: actor.userId, action: 'collection.imported', objectType: 'collection', objectId: id, metadata: { mode: body.mode, rows: rows.length, unknown: preview.unknown.length } });
      return { ...preview, applied: true };
    });
  });

  // ------------------------------------------------------------- staff: permitted market data (PRT-07)
  app.get('/admin/part-sellers', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    return db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `SELECT s.*, (SELECT count(*)::int FROM part_offers o WHERE o.seller_id = s.id) AS offers,
                (SELECT count(*)::int FROM part_offers o WHERE o.seller_id = s.id AND o.expires_at <= now()) AS stale_offers,
                (SELECT max(captured_at) FROM part_offers o WHERE o.seller_id = s.id) AS last_captured
           FROM part_sellers s ORDER BY s.created_at`);
      return { items: rows.map((s) => ({ ...mapSeller(s), offers: s.offers, staleOffers: s.stale_offers, lastCapturedAt: s.last_captured })) };
    });
  });

  app.post('/admin/part-sellers', async (req, reply) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const b = parse(SellerBody, req.body);
    const s = await db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `INSERT INTO part_sellers (name, country, website, ships_to, currency, min_order_minor, shipping_state, shipping_minor, data_source, is_demo, active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
        [b.name, b.country, b.website, b.shipsTo, b.currency, b.minOrderMinor, b.shippingState, b.shippingState === 'unknown' ? null : b.shippingMinor, b.dataSource, b.isDemo, b.active]);
      await audit(tx, { actorId: actor.userId, action: 'part_seller.created', objectType: 'part_seller', objectId: rows[0].id, metadata: { name: b.name, dataSource: b.dataSource } });
      return mapSeller(rows[0]);
    });
    return reply.status(201).send(s);
  });

  app.patch('/admin/part-sellers/:id', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const { id } = parse(IdParam, req.params);
    const b = parse(SellerPatch, req.body);
    return db.asActor(actor, async (tx) => {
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
  });

  /** Replaces one seller's snapshot. CSV: part_id,color_id,condition,unit_price,price_state,stock. */
  app.post('/admin/part-offers/import', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const b = parse(OfferImport, req.body);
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
    await db.asActor(actor, async (tx) => {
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
    await db.asService(async (tx) => {
      const { rows: rels } = await tx.query("SELECT id FROM creation_releases WHERE status = 'published'");
      for (const r of rels) await refreshAvailability(tx, r.id);
    });
    return { ...preview, applied: true };
  });

  /** CSV: part_id,namespace,external_code,confidence,source. */
  app.post('/admin/part-identifiers/import', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const b = parse(IdentifierImport, req.body);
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
    return db.asActor(actor, async (tx) => {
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
  });
}
