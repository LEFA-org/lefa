import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppContext, parse, requireUser } from '../app.js';
import { audit } from '../audit.js';
import type { Tx } from '../db.js';
import { HttpError, notFound } from '../errors.js';

// Separate permission scopes (공통 권리 원칙): each use is granted independently.
export const RightsScope = z
  .object({
    photo_display: z.boolean().default(false),
    model_publish: z.boolean().default(false),
    instructions_distribution: z.boolean().default(false),
    paid_sale: z.boolean().default(false),
    physical_kit: z.boolean().default(false),
  })
  .strict();

// No defaults here: on PATCH an omitted field must stay untouched, never reset to a default.
const RightsShape = {
  rightsType: z.enum(['original', 'co_creation', 'third_party_ip', 'licensed']),
  scope: RightsScope,
  ipHolder: z.string().max(200),
  territory: z.string().regex(/^(GLOBAL|[A-Z]{2})(,[A-Z]{2})*$/),
  validUntil: z.iso.date().nullable(),
  evidenceAssetId: z.uuid().nullable(),
  declaration: z.string().max(4000),
};
const RightsFields = z.object({
  ...RightsShape,
  ipHolder: RightsShape.ipHolder.default(''),
  territory: RightsShape.territory.default('GLOBAL'),
  validUntil: RightsShape.validUntil.default(null),
  evidenceAssetId: RightsShape.evidenceAssetId.default(null),
  declaration: RightsShape.declaration.default(''),
});
const RightsUpdate = z.object(RightsShape).partial().extend({
  // Owner-side transitions only; review outcomes go through /admin/reviews.
  reviewState: z.enum(['draft', 'submitted']).optional(),
});

const CreationParam = z.object({ creationId: z.uuid() });
const IdParam = z.object({ id: z.uuid() });

export function mapRights(r: Record<string, any>) {
  return {
    id: r.id, creationId: r.creation_id, rightsType: r.rights_type, scope: r.scope_json, ipHolder: r.ip_holder,
    territory: r.territory, validUntil: r.valid_until, evidenceAssetId: r.evidence_asset_id,
    declaration: r.declaration, reviewState: r.review_state, reviewNote: r.review_note,
    reviewedAt: r.reviewed_at, createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

async function assertEvidence(tx: Tx, assetId: string | null | undefined, userId: string) {
  if (!assetId) return;
  const { rows } = await tx.query(
    "SELECT 1 FROM assets WHERE id = $1 AND owner_id = $2 AND purpose = 'rights_evidence' AND status = 'ready'",
    [assetId, userId],
  );
  if (!rows[0]) throw new HttpError(422, 'invalid_asset', '증빙 파일은 본인이 올린 권리 증빙 파일이어야 합니다.');
}

export async function rightsRoutes(app: FastifyInstance, { db }: AppContext) {
  app.get('/rights/:creationId', async (req) => {
    const actor = requireUser(req);
    const { creationId } = parse(CreationParam, req.params);
    return db.asActor(actor, async (tx) => {
      const { rows } = await tx.query('SELECT * FROM rights_records WHERE creation_id = $1 ORDER BY created_at DESC', [creationId]);
      return { items: rows.map(mapRights) };
    });
  });

  app.post('/rights/:creationId', async (req, reply) => {
    const actor = requireUser(req);
    const { creationId } = parse(CreationParam, req.params);
    const body = parse(RightsFields, req.body);
    const record = await db.asActor(actor, async (tx) => {
      const own = await tx.query('SELECT 1 FROM creations WHERE id = $1 AND owner_id = $2', [creationId, actor.userId]);
      if (!own.rows[0]) throw notFound();
      await assertEvidence(tx, body.evidenceAssetId, actor.userId);
      const { rows } = await tx.query(
        `INSERT INTO rights_records (creation_id, created_by, rights_type, scope_json, ip_holder, territory, valid_until, evidence_asset_id, declaration)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
        [creationId, actor.userId, body.rightsType, JSON.stringify(body.scope), body.ipHolder, body.territory,
         body.validUntil, body.evidenceAssetId, body.declaration],
      );
      await audit(tx, { actorId: actor.userId, action: 'rights.created', objectType: 'rights_record', objectId: rows[0].id, metadata: { creationId, rightsType: body.rightsType } });
      return mapRights(rows[0]);
    });
    return reply.status(201).send(record);
  });

  app.patch('/rights/record/:id', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const body = parse(RightsUpdate, req.body);
    return db.asActor(actor, async (tx) => {
      const before = (await tx.query('SELECT * FROM rights_records WHERE id = $1', [id])).rows[0];
      if (!before) throw notFound();
      await assertEvidence(tx, body.evidenceAssetId, actor.userId);
      const { rows } = await tx.query(
        `UPDATE rights_records SET
            rights_type = coalesce($2, rights_type), scope_json = coalesce($3::jsonb, scope_json),
            ip_holder = coalesce($4, ip_holder), territory = coalesce($5, territory),
            valid_until = CASE WHEN $6::boolean THEN $7::date ELSE valid_until END,
            evidence_asset_id = CASE WHEN $8::boolean THEN $9::uuid ELSE evidence_asset_id END,
            declaration = coalesce($10, declaration), review_state = coalesce($11, review_state)
          WHERE id = $1 RETURNING *`,
        [id, body.rightsType ?? null, body.scope ? JSON.stringify(body.scope) : null, body.ipHolder ?? null,
         body.territory ?? null, body.validUntil !== undefined, body.validUntil ?? null,
         body.evidenceAssetId !== undefined, body.evidenceAssetId ?? null, body.declaration ?? null, body.reviewState ?? null],
      );
      if (!rows[0]) throw notFound();
      await audit(tx, {
        actorId: actor.userId,
        action: body.reviewState === 'submitted' && before.review_state !== 'submitted' ? 'rights.submitted' : 'rights.updated',
        objectType: 'rights_record', objectId: id, metadata: { from: before.review_state, to: rows[0].review_state },
      });
      return mapRights(rows[0]);
    });
  });
}
