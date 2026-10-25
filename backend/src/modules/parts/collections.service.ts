import { Inject, Injectable } from '@nestjs/common';
import { audit } from '../../audit.js';
import { csvRow } from '../../builds/bom.js';
import type { User } from '../../core/context.js';
import { Db, type Tx } from '../../db.js';
import { HttpError, notFound } from '../../errors.js';
import { rowsFromCollectionCsv, type CollectionRow } from '../../parts/csv.js';
import type { CollectionInput, ImportInput, LineInput, LinePatchInput } from './parts.schemas.js';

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

/** A user's own part collections (owner only; RLS). */
@Injectable()
export class CollectionsService {
  constructor(@Inject(Db) private readonly db: Db) {}

  list(actor: User) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `SELECT c.*, (SELECT count(*)::int FROM collection_lines l WHERE l.collection_id = c.id) AS lines,
                (SELECT coalesce(sum(quantity), 0)::int FROM collection_lines l WHERE l.collection_id = c.id) AS pieces
           FROM user_collections c WHERE c.user_id = $1 ORDER BY c.created_at`, [actor.userId]);
      return { items: rows.map((c) => ({ id: c.id, name: c.name, visibility: c.visibility, lines: c.lines, pieces: c.pieces, updatedAt: c.updated_at })) };
    });
  }

  async create(actor: User, body: CollectionInput) {
    const c = await this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query('INSERT INTO user_collections (user_id, name) VALUES ($1, $2) RETURNING *', [actor.userId, body.name]);
      await audit(tx, { actorId: actor.userId, action: 'collection.created', objectType: 'collection', objectId: rows[0].id });
      return rows[0];
    });
    return { id: c.id, name: c.name, visibility: c.visibility, lines: 0, pieces: 0, updatedAt: c.updated_at };
  }

  rename(actor: User, id: string, body: CollectionInput) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query('UPDATE user_collections SET name = $2 WHERE id = $1 RETURNING id, name', [id, body.name]);
      if (!rows[0]) throw notFound();
      return rows[0];
    });
  }

  remove(actor: User, id: string) {
    return this.db.asActor(actor, async (tx) => {
      const { rowCount } = await tx.query('DELETE FROM user_collections WHERE id = $1', [id]);
      if (!rowCount) throw notFound();
      await audit(tx, { actorId: actor.userId, action: 'collection.deleted', objectType: 'collection', objectId: id });
      return { ok: true };
    });
  }

  detail(actor: User, id: string) {
    return this.db.asActor(actor, async (tx) => {
      const c = await ownCollection(tx, id);
      const lines = await collectionLines(tx, id);
      return {
        collection: { id: c.id, name: c.name, visibility: c.visibility, updatedAt: c.updated_at },
        lines,
        summary: {
          lines: lines.length, pieces: lines.reduce((s, l) => s + l.quantity, 0),
          unknown: lines.filter((l) => !l.known.part || !l.known.color).length,
        },
      };
    });
  }

  /** CSV export (BOM, CRLF) of one collection. */
  csv(actor: User, id: string) {
    return this.db.asActor(actor, async (tx) => {
      await ownCollection(tx, id);
      const lines = await collectionLines(tx, id);
      const body = [csvRow(['part_id', 'color_id', 'quantity', 'condition', 'allocation', 'notes', 'part_name', 'color_name']),
        ...lines.map((l) => csvRow([l.partId, l.colorId, l.quantity, l.condition, l.allocation, l.notes, l.partName ?? '', l.colorName ?? '']))];
      return '﻿' + body.join('\r\n') + '\r\n';
    });
  }

  addLine(actor: User, id: string, body: LineInput) {
    return this.db.asActor(actor, async (tx) => {
      await ownCollection(tx, id);
      await insertLines(tx, id, [{ ...body, partId: body.partId.replace(/\.dat$/, '') }], body.mode);
      return { lines: await collectionLines(tx, id) };
    });
  }

  updateLine(actor: User, id: string, lineId: string, body: LinePatchInput) {
    return this.db.asActor(actor, async (tx) => {
      const { rowCount } = await tx.query(
        'UPDATE collection_lines SET quantity = coalesce($3, quantity), notes = coalesce($4, notes) WHERE id = $2 AND collection_id = $1',
        [id, lineId, body.quantity ?? null, body.notes ?? null]);
      if (!rowCount) throw notFound();
      return { lines: await collectionLines(tx, id) };
    });
  }

  removeLine(actor: User, id: string, lineId: string) {
    return this.db.asActor(actor, async (tx) => {
      const { rowCount } = await tx.query('DELETE FROM collection_lines WHERE id = $2 AND collection_id = $1', [id, lineId]);
      if (!rowCount) throw notFound();
      return { lines: await collectionLines(tx, id) };
    });
  }

  /** Review first (mapping, duplicates, unknown ids), then apply (PRD S3 §7). */
  import(actor: User, id: string, body: ImportInput) {
    return this.db.asActor(actor, async (tx) => {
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
  }
}
