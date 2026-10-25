import { Inject, Injectable } from '@nestjs/common';
import { audit } from '../../audit.js';
import type { User } from '../../core/context.js';
import { Db, type Tx } from '../../db.js';
import { HttpError, notFound } from '../../errors.js';
import { mapRights } from '../../shared/cases.js';
import type { RightsInput, RightsUpdateInput } from './rights.schemas.js';

async function assertEvidence(tx: Tx, assetId: string | null | undefined, userId: string) {
  if (!assetId) return;
  const { rows } = await tx.query(
    "SELECT 1 FROM assets WHERE id = $1 AND owner_id = $2 AND purpose = 'rights_evidence' AND status = 'ready'",
    [assetId, userId],
  );
  if (!rows[0]) throw new HttpError(422, 'invalid_asset', '증빙 파일은 본인이 올린 권리 증빙 파일이어야 합니다.');
}

@Injectable()
export class RightsService {
  constructor(@Inject(Db) private readonly db: Db) {}

  list(actor: User, creationId: string) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query('SELECT * FROM rights_records WHERE creation_id = $1 ORDER BY created_at DESC', [creationId]);
      return { items: rows.map(mapRights) };
    });
  }

  create(actor: User, creationId: string, body: RightsInput) {
    return this.db.asActor(actor, async (tx) => {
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
  }

  update(actor: User, id: string, body: RightsUpdateInput) {
    return this.db.asActor(actor, async (tx) => {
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
  }
}
