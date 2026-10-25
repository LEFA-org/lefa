import { Inject, Injectable } from '@nestjs/common';
import { audit } from '../../audit.js';
import { OBJECT_STORE, type User } from '../../core/context.js';
import { type Actor, Db } from '../../db.js';
import { HttpError, notFound } from '../../errors.js';
import type { ObjectStore } from '../../files/storage.js';
import { mapMedia } from '../../shared/common.js';
import type { AddInput, EditInput } from './media.schemas.js';

/** Where an image is referenced from; each check runs under the viewer's RLS. */
const REFERENCES = [
  'SELECT 1 FROM creation_media WHERE asset_id = $1',
  'SELECT 1 FROM build_log_entries WHERE asset_id = $1',
  'SELECT 1 FROM editorial_articles WHERE hero_asset_id = $1',
  'SELECT 1 FROM public_profiles WHERE avatar_asset_id = $1',
  'SELECT 1 FROM build_reviews WHERE media_asset_id = $1',
  'SELECT 1 FROM build_issues WHERE media_asset_id = $1',
];

@Injectable()
export class MediaService {
  constructor(@Inject(Db) private readonly db: Db, @Inject(OBJECT_STORE) private readonly store: ObjectStore) {}

  /**
   * Image delivery for gallery / build log / editorial / avatars. Access follows the *referencing*
   * content: when a creation is hidden, restricted or removed, its images 404 immediately, and
   * public responses carry a short TTL so CDN copies expire within a minute (S1 §7, §11).
   */
  async image(actor: Actor, id: string, size: 'thumb' | 'large' | 'original') {
    const asGuest = await this.db.asActor({ userId: null, roles: [] }, async (tx) => {
      for (const q of REFERENCES) if ((await tx.query(q, [id])).rows[0]) return true;
      return false;
    });
    const visible = asGuest || await this.db.asActor(actor, async (tx) => {
      if ((await tx.query('SELECT 1 FROM assets WHERE id = $1', [id])).rows[0]) return true; // owner / staff
      for (const q of REFERENCES) if ((await tx.query(q, [id])).rows[0]) return true;
      return false;
    });
    if (!visible) throw notFound();
    const asset = await this.db.asService(async (tx) =>
      (await tx.query("SELECT * FROM assets WHERE id = $1 AND status = 'ready' AND type = 'image'", [id])).rows[0]);
    if (!asset) throw notFound();
    const useVariant = size !== 'original' && (asset.variants as string[]).includes(size);
    const bytes = await this.store.get(useVariant ? `${asset.storage_key}.${size}.webp` : asset.storage_key);
    return {
      bytes,
      mime: (useVariant ? 'image/webp' : asset.mime) as string,
      cacheControl: asGuest ? 'public, max-age=60, must-revalidate' : 'private, no-store',
      etag: `"${asset.content_hash}-${useVariant ? size : 'o'}"`,
    };
  }

  // ------------------------------------------------------------- gallery management (COM-01)
  list(actor: Actor, creationId: string) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query('SELECT * FROM creation_media WHERE creation_id = $1 ORDER BY sort_order, created_at', [creationId]);
      return { items: rows.map(mapMedia) };
    });
  }

  add(actor: User, id: string, body: AddInput) {
    return this.db.asActor(actor, async (tx) => {
      const { rows: [writable] } = await tx.query('SELECT creation_writable($1) AS ok', [id]);
      if (!writable.ok) throw notFound();
      const count = (await tx.query('SELECT count(*)::int AS n FROM creation_media WHERE creation_id = $1', [id])).rows[0].n;
      if (count >= 30) throw new HttpError(422, 'too_many_images', '갤러리에는 이미지를 30장까지 올릴 수 있어요.');
      const { rows } = await tx.query(
        `INSERT INTO creation_media (creation_id, asset_id, sort_order, caption, alt_text)
         VALUES ($1, $2, (SELECT coalesce(max(sort_order) + 1, 0) FROM creation_media WHERE creation_id = $1), $3, $4) RETURNING *`,
        [id, body.assetId, body.caption, body.altText],
      );
      await audit(tx, { actorId: actor.userId, action: 'media.added', objectType: 'creation', objectId: id, metadata: { assetId: body.assetId } });
      return mapMedia(rows[0]);
    });
  }

  reorder(actor: User, id: string, mediaIds: string[]) {
    return this.db.asActor(actor, async (tx) => {
      const current = (await tx.query('SELECT id FROM creation_media WHERE creation_id = $1', [id])).rows.map((r) => r.id as string);
      if (current.length !== mediaIds.length || !mediaIds.every((m) => current.includes(m))) {
        throw new HttpError(422, 'order_mismatch', '모든 이미지를 한 번씩 포함해 순서를 보내 주세요.');
      }
      for (const [i, mediaId] of mediaIds.entries()) {
        const { rowCount } = await tx.query('UPDATE creation_media SET sort_order = $3 WHERE id = $1 AND creation_id = $2', [mediaId, id, i]);
        if (!rowCount) throw notFound();
      }
      await audit(tx, { actorId: actor.userId, action: 'media.reordered', objectType: 'creation', objectId: id, metadata: { mediaIds } });
      const { rows } = await tx.query('SELECT * FROM creation_media WHERE creation_id = $1 ORDER BY sort_order', [id]);
      return { items: rows.map(mapMedia) };
    });
  }

  edit(actor: User, id: string, mediaId: string, body: EditInput) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `UPDATE creation_media SET caption = coalesce($3, caption), alt_text = coalesce($4, alt_text)
          WHERE id = $1 AND creation_id = $2 RETURNING *`,
        [mediaId, id, body.caption ?? null, body.altText ?? null],
      );
      if (!rows[0]) throw notFound();
      return mapMedia(rows[0]);
    });
  }

  remove(actor: User, id: string, mediaId: string) {
    return this.db.asActor(actor, async (tx) => {
      const c = (await tx.query('SELECT lifecycle_status FROM creations WHERE id = $1', [id])).rows[0];
      const n = (await tx.query('SELECT count(*)::int AS n FROM creation_media WHERE creation_id = $1', [id])).rows[0].n;
      if (c?.lifecycle_status === 'active' && n <= 1) {
        throw new HttpError(422, 'cover_required', '공개된 작품에는 대표 이미지가 한 장 이상 있어야 해요.');
      }
      const { rows } = await tx.query('DELETE FROM creation_media WHERE id = $1 AND creation_id = $2 RETURNING asset_id', [mediaId, id]);
      if (!rows[0]) throw notFound();
      await audit(tx, { actorId: actor.userId, action: 'media.removed', objectType: 'creation', objectId: id, metadata: { assetId: rows[0].asset_id } });
      return { ok: true };
    });
  }
}
