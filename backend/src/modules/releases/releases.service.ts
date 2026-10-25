import { Inject, Injectable } from '@nestjs/common';
import { audit } from '../../audit.js';
import { mapRelease } from '../../builds/access.js';
import type { User } from '../../core/context.js';
import { type Actor, Db } from '../../db.js';
import { notFound } from '../../errors.js';
import { findCreation } from '../../shared/common.js';
import type { ReleaseInput, ReleaseUpdateInput } from './releases.schemas.js';

@Injectable()
export class ReleasesService {
  constructor(@Inject(Db) private readonly db: Db) {}

  list(actor: Actor, creationId: string) {
    return this.db.asActor(actor, async (tx) => {
      if (!(await findCreation(tx, creationId))) throw notFound();
      const { rows } = await tx.query('SELECT * FROM creation_releases WHERE creation_id = $1 ORDER BY created_at DESC', [creationId]);
      return { items: rows.map(mapRelease) };
    });
  }

  create(actor: User, creationId: string, body: ReleaseInput) {
    return this.db.asActor(actor, async (tx) => {
      if (!(await findCreation(tx, creationId))) throw notFound();
      const { rows } = await tx.query(
        'INSERT INTO creation_releases (creation_id, version, changelog, manifest) VALUES ($1, $2, $3, $4) RETURNING *',
        [creationId, body.version, body.changelog, JSON.stringify(body.manifest)],
      );
      const newId = rows[0].id as string;
      if (body.fromReleaseId) {
        const src = (await tx.query('SELECT id FROM creation_releases WHERE id = $1 AND creation_id = $2', [body.fromReleaseId, creationId])).rows[0];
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
      await audit(tx, { actorId: actor.userId, action: 'release.created', objectType: 'release', objectId: newId, metadata: { creationId, version: body.version, from: body.fromReleaseId ?? null } });
      return mapRelease(rows[0]);
    });
  }

  update(actor: User, id: string, body: ReleaseUpdateInput) {
    return this.db.asActor(actor, async (tx) => {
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
  }

  remove(actor: User, id: string) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query('DELETE FROM creation_releases WHERE id = $1 RETURNING creation_id, version', [id]);
      if (!rows[0]) throw notFound();
      await audit(tx, { actorId: actor.userId, action: 'release.deleted', objectType: 'release', objectId: id, metadata: rows[0] });
      return { ok: true };
    });
  }
}
