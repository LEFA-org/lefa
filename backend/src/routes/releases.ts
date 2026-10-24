import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppContext, parse, requireUser } from '../app.js';
import { audit } from '../audit.js';
import type { Tx } from '../db.js';
import { notFound } from '../errors.js';
import { findCreation } from './common.js';

const ReleaseBody = z.object({
  version: z.string().regex(/^[0-9]+\.[0-9]+(\.[0-9]+)?$/, '예: 1.0 또는 1.0.1'),
  changelog: z.string().max(5000).default(''),
  manifest: z.record(z.string(), z.unknown()).default({}),
  /** Start a new version from an existing release: files are reused, BOM copied (BLD-10). */
  fromReleaseId: z.uuid().optional(),
});
const ReleaseUpdate = z.object({
  status: z.enum(['draft', 'in_review', 'published', 'paused', 'removed']).optional(),
  changelog: z.string().max(5000).optional(),
  manifest: z.record(z.string(), z.unknown()).optional(),
});
const IdParam = z.object({ id: z.uuid() });

export function mapRelease(r: Record<string, any>) {
  return {
    id: r.id, creationId: r.creation_id, version: r.version, status: r.status, changelog: r.changelog,
    manifest: r.manifest, createdAt: r.created_at, publishedAt: r.published_at,
  };
}

/**
 * "이 작품 만들어보기" availability (S1 §6: only when the S2 build package is complete), always with a
 * reason when unavailable. Readiness states are returned as-is — never collapsed into one badge.
 */
export async function buildInfo(tx: Tx, creationId: string) {
  const { rows } = await tx.query(
    `SELECT r.id, r.version,
            EXISTS (SELECT 1 FROM instruction_assets i WHERE i.release_id = r.id) AS has_instructions,
            EXISTS (SELECT 1 FROM part_requirements p WHERE p.release_id = r.id) AS has_bom,
            creation_has_scope(r.creation_id, 'instructions_distribution') AS distributable
       FROM creation_releases r WHERE r.creation_id = $1 AND r.status = 'published' ORDER BY r.published_at DESC LIMIT 1`,
    [creationId],
  );
  const r = rows[0];
  if (!r) return { available: false, reason: '아직 공개된 설명서 릴리즈가 없습니다.', releaseId: null, version: null, readiness: [], paid: false, entitled: false, listing: null };
  const readiness = (await tx.query('SELECT kind, state, source, reviewer_id FROM readiness_checks WHERE release_id = $1', [r.id])).rows
    .map((c) => ({ kind: c.kind, state: c.state, source: c.source, reviewed: !!c.reviewer_id }));
  const sale = (await tx.query(
    `SELECT release_is_paid($1) AS paid, has_entitlement($1) AS entitled,
            (SELECT json_build_object('id', l.id, 'priceMinor', l.price_minor, 'currency', l.currency, 'status', l.status)
               FROM listings l WHERE l.release_id = $1 AND l.status IN ('active', 'paused') ORDER BY l.created_at DESC LIMIT 1) AS listing`,
    [r.id])).rows[0];
  const base = {
    releaseId: r.id, version: r.version, readiness, paid: sale.paid as boolean, entitled: sale.entitled as boolean,
    listing: sale.listing ? { id: sale.listing.id, status: sale.listing.status, price: { status: 'confirmed', amount: Number(sale.listing.priceMinor), currency: sale.listing.currency } } : null,
  };
  if (!r.has_instructions || !r.has_bom) return { ...base, available: false, reason: '설명서와 부품표를 준비 중입니다.' };
  if (!r.distributable) return { ...base, available: false, reason: '설명서 배포 권리 확인이 끝나지 않았습니다.' };
  if (sale.paid && !sale.entitled && sale.listing?.status !== 'active') return { ...base, available: false, reason: '유료 설명서 판매가 잠시 중지됐어요.' };
  return { ...base, available: true, reason: null };
}

export async function releaseRoutes(app: FastifyInstance, { db }: AppContext) {
  app.get('/creations/:id/releases', async (req) => {
    const { id } = parse(IdParam, req.params);
    return db.asActor(req.actor, async (tx) => {
      if (!(await findCreation(tx, id))) throw notFound();
      const { rows } = await tx.query('SELECT * FROM creation_releases WHERE creation_id = $1 ORDER BY created_at DESC', [id]);
      return { items: rows.map(mapRelease) };
    });
  });

  app.post('/creations/:id/releases', async (req, reply) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const body = parse(ReleaseBody, req.body);
    const release = await db.asActor(actor, async (tx) => {
      if (!(await findCreation(tx, id))) throw notFound();
      const { rows } = await tx.query(
        'INSERT INTO creation_releases (creation_id, version, changelog, manifest) VALUES ($1, $2, $3, $4) RETURNING *',
        [id, body.version, body.changelog, JSON.stringify(body.manifest)],
      );
      const newId = rows[0].id as string;
      if (body.fromReleaseId) {
        const src = (await tx.query('SELECT id FROM creation_releases WHERE id = $1 AND creation_id = $2', [body.fromReleaseId, id])).rows[0];
        if (!src) throw notFound();
        // Previous release keeps its own rows and files untouched; the new draft gets copies to edit.
        await tx.query(
          `INSERT INTO instruction_assets (release_id, asset_id, format, page_count, sort_order, rights_scope)
           SELECT $1, asset_id, format, page_count, sort_order, rights_scope FROM instruction_assets WHERE release_id = $2`, [newId, src.id]);
        await tx.query(
          `INSERT INTO model_assets (release_id, asset_id, format, parse_state, parse_error, normalization_version, stats, extracted_bom, packed_key)
           SELECT $1, asset_id, format, parse_state, parse_error, normalization_version, stats, extracted_bom, packed_key FROM model_assets WHERE release_id = $2`, [newId, src.id]);
        await tx.query(
          `INSERT INTO part_requirements (release_id, part_id, color_id, quantity, optional, notes, source)
           SELECT $1, part_id, color_id, quantity, optional, notes, source FROM part_requirements WHERE release_id = $2`, [newId, src.id]);
      }
      await audit(tx, { actorId: actor.userId, action: 'release.created', objectType: 'release', objectId: newId, metadata: { creationId: id, version: body.version, from: body.fromReleaseId ?? null } });
      return mapRelease(rows[0]);
    });
    return reply.status(201).send(release);
  });

  app.patch('/releases/:id', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const body = parse(ReleaseUpdate, req.body);
    return db.asActor(actor, async (tx) => {
      const before = (await tx.query('SELECT * FROM creation_releases WHERE id = $1', [id])).rows[0];
      if (!before) throw notFound();
      const { rows } = await tx.query(
        `UPDATE creation_releases SET status = coalesce($2, status), changelog = coalesce($3, changelog),
                manifest = coalesce($4::jsonb, manifest) WHERE id = $1 RETURNING *`,
        [id, body.status ?? null, body.changelog ?? null, body.manifest ? JSON.stringify(body.manifest) : null],
      );
      if (!rows[0]) throw notFound();
      await audit(tx, {
        actorId: actor.userId, action: body.status && body.status !== before.status ? 'release.status_changed' : 'release.updated',
        objectType: 'release', objectId: id, metadata: { from: before.status, to: rows[0].status },
      });
      return mapRelease(rows[0]);
    });
  });

  app.delete('/releases/:id', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    return db.asActor(actor, async (tx) => {
      const { rows } = await tx.query('DELETE FROM creation_releases WHERE id = $1 RETURNING creation_id, version', [id]);
      if (!rows[0]) throw notFound();
      await audit(tx, { actorId: actor.userId, action: 'release.deleted', objectType: 'release', objectId: id, metadata: rows[0] });
      return { ok: true };
    });
  });
}
