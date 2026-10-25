import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AppContext, parse, requireUser } from '../app.js';
import { audit } from '../audit.js';
import { HttpError, notFound } from '../errors.js';
import { mapMedia } from '../shared/common.js';


const IdParam = z.object({ id: z.uuid() });
const MediaParam = z.object({ id: z.uuid(), mediaId: z.uuid() });
const SizeQuery = z.object({ size: z.enum(['thumb', 'large', 'original']).default('large') });
const AddBody = z.object({
  assetId: z.uuid(),
  caption: z.string().trim().max(300).default(''),
  altText: z.string().trim().max(300).default(''),
});
const EditBody = z.object({ caption: z.string().trim().max(300).optional(), altText: z.string().trim().max(300).optional() });
const OrderBody = z.object({ mediaIds: z.array(z.uuid()).min(1).max(50) });

/** Where an image is referenced from; each check runs under the viewer's RLS. */
const REFERENCES = [
  'SELECT 1 FROM creation_media WHERE asset_id = $1',
  'SELECT 1 FROM build_log_entries WHERE asset_id = $1',
  'SELECT 1 FROM editorial_articles WHERE hero_asset_id = $1',
  'SELECT 1 FROM public_profiles WHERE avatar_asset_id = $1',
  'SELECT 1 FROM build_reviews WHERE media_asset_id = $1',
  'SELECT 1 FROM build_issues WHERE media_asset_id = $1',
];

export async function mediaRoutes(app: FastifyInstance, { db, store }: AppContext) {
  /**
   * Image delivery for gallery / build log / editorial / avatars. Access follows the *referencing*
   * content: when a creation is hidden, restricted or removed, its images 404 immediately, and
   * public responses carry a short TTL so CDN copies expire within a minute (S1 §7, §11).
   */
  app.get('/media/:id', async (req, reply) => {
    const { id } = parse(IdParam, req.params);
    const { size } = parse(SizeQuery, req.query);
    const asGuest = await db.asActor({ userId: null, roles: [] }, async (tx) => {
      for (const q of REFERENCES) if ((await tx.query(q, [id])).rows[0]) return true;
      return false;
    });
    const visible = asGuest || await db.asActor(req.actor, async (tx) => {
      if ((await tx.query('SELECT 1 FROM assets WHERE id = $1', [id])).rows[0]) return true; // owner / staff
      for (const q of REFERENCES) if ((await tx.query(q, [id])).rows[0]) return true;
      return false;
    });
    if (!visible) throw notFound();
    const asset = await db.asService(async (tx) =>
      (await tx.query("SELECT * FROM assets WHERE id = $1 AND status = 'ready' AND type = 'image'", [id])).rows[0]);
    if (!asset) throw notFound();
    const useVariant = size !== 'original' && (asset.variants as string[]).includes(size);
    const bytes = await store.get(useVariant ? `${asset.storage_key}.${size}.webp` : asset.storage_key);
    return reply
      .header('Content-Type', useVariant ? 'image/webp' : asset.mime)
      .header('Content-Length', bytes.length)
      .header('Content-Disposition', 'inline')
      .header('Content-Security-Policy', "default-src 'none'; sandbox")
      .header('Cache-Control', asGuest ? 'public, max-age=60, must-revalidate' : 'private, no-store')
      .header('ETag', `"${asset.content_hash}-${useVariant ? size : 'o'}"`)
      .send(bytes);
  });

  // ------------------------------------------------------------- gallery management (COM-01)
  app.get('/creations/:id/media', async (req) => {
    const { id } = parse(IdParam, req.params);
    return db.asActor(req.actor, async (tx) => {
      const { rows } = await tx.query('SELECT * FROM creation_media WHERE creation_id = $1 ORDER BY sort_order, created_at', [id]);
      return { items: rows.map(mapMedia) };
    });
  });

  app.post('/creations/:id/media', async (req, reply) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const body = parse(AddBody, req.body);
    const item = await db.asActor(actor, async (tx) => {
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
    return reply.status(201).send(item);
  });

  app.put('/creations/:id/media/order', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const { mediaIds } = parse(OrderBody, req.body);
    return db.asActor(actor, async (tx) => {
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
  });

  app.patch('/creations/:id/media/:mediaId', async (req) => {
    const actor = requireUser(req);
    const { id, mediaId } = parse(MediaParam, req.params);
    const body = parse(EditBody, req.body);
    return db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `UPDATE creation_media SET caption = coalesce($3, caption), alt_text = coalesce($4, alt_text)
          WHERE id = $1 AND creation_id = $2 RETURNING *`,
        [mediaId, id, body.caption ?? null, body.altText ?? null],
      );
      if (!rows[0]) throw notFound();
      return mapMedia(rows[0]);
    });
  });

  app.delete('/creations/:id/media/:mediaId', async (req) => {
    const actor = requireUser(req);
    const { id, mediaId } = parse(MediaParam, req.params);
    return db.asActor(actor, async (tx) => {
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
  });
}
