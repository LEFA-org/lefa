import { createHash, randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { type AppContext, parse, requireUser } from '../app.js';
import { audit, auditDetached } from '../audit.js';
import { HttpError, notFound } from '../errors.js';
import { checkDeclared, FileRejected, inspectUpload, PURPOSES } from '../files/inspect.js';
import { processUpload, type ProcessedUpload } from '../files/process.js';
import { DOWNLOAD_TTL_S, UPLOAD_TTL_S } from '../files/storage.js';

const PresignBody = z.object({
  filename: z.string().trim().min(1).max(200),
  mime: z.string().max(100),
  byteSize: z.number().int().positive(),
  purpose: z.enum(PURPOSES),
  visibility: z.enum(['private', 'public']).default('private'),
});
const IdParam = z.object({ id: z.uuid() });
const SigQuery = z.object({ exp: z.string(), sig: z.string() });

function mapAsset(r: Record<string, any>) {
  return {
    id: r.id, type: r.type, purpose: r.purpose, filename: r.original_filename, mime: r.mime,
    byteSize: Number(r.byte_size), contentHash: r.content_hash, visibility: r.visibility,
    status: r.status, rejectReason: r.reject_reason, createdAt: r.created_at, uploadedAt: r.uploaded_at,
    width: r.width, height: r.height, variants: r.variants, pageCount: r.page_count,
  };
}

export async function assetRoutes(app: FastifyInstance, { db, store, signer, config }: AppContext) {
  const rejected = async (actorId: string | null, assetId: string | null, err: FileRejected, meta: object) => {
    await auditDetached(db, {
      actorId, action: 'asset.rejected', objectType: 'asset', objectId: assetId,
      metadata: { reason: err.reason, ...meta },
    });
    return new HttpError(422, `file_${err.reason}`, err.message);
  };

  app.post('/assets/presign', async (req, reply) => {
    const actor = requireUser(req);
    const body = parse(PresignBody, req.body);
    let type;
    try {
      type = checkDeclared(body, config.maxBytes);
    } catch (err) {
      if (err instanceof FileRejected) throw await rejected(actor.userId, null, err, { stage: 'presign', mime: body.mime, filename: body.filename, byteSize: body.byteSize });
      throw err;
    }
    // Evidence is always private regardless of what the client asks for.
    const visibility = body.purpose === 'rights_evidence' ? 'private' : body.visibility;
    const id = randomUUID();
    await db.asActor(actor, async (tx) => {
      await tx.query(
        `INSERT INTO assets (id, owner_id, type, purpose, original_filename, mime, byte_size, storage_key, visibility)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [id, actor.userId, type, body.purpose, body.filename, body.mime, body.byteSize, `${actor.userId}/${id}`, visibility],
      );
      await audit(tx, { actorId: actor.userId, action: 'asset.presigned', objectType: 'asset', objectId: id, metadata: { purpose: body.purpose, mime: body.mime } });
    });
    const { exp, sig } = signer.sign('upload', id, UPLOAD_TTL_S);
    return reply.status(201).send({
      assetId: id,
      upload: { method: 'PUT', url: `/api/v1/assets/${id}/upload?exp=${exp}&sig=${sig}`, headers: { 'content-type': body.mime } },
      expiresAt: new Date(exp * 1000).toISOString(),
    });
  });

  // Signed upload. The signature is the capability; the session must still belong to the asset owner.
  app.put('/assets/:id/upload', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const q = parse(SigQuery, req.query);
    if (!signer.verify('upload', id, q.exp, q.sig)) throw new HttpError(403, 'bad_signature', '업로드 URL이 유효하지 않거나 만료되었습니다.');
    const asset = await db.asActor(actor, async (tx) =>
      (await tx.query('SELECT * FROM assets WHERE id = $1 AND owner_id = $2', [id, actor.userId])).rows[0],
    );
    if (!asset) throw notFound();
    if (asset.status !== 'pending_upload') throw new HttpError(409, 'already_uploaded', '이미 처리된 업로드입니다.');
    const raw = req.body;
    if (!Buffer.isBuffer(raw)) throw new HttpError(415, 'unsupported_media_type', '파일 본문이 필요합니다.');

    let result;
    let processed: ProcessedUpload;
    try {
      if (req.headers['content-type'] !== asset.mime) throw new FileRejected('content_type_mismatch', '업로드 형식이 신청한 형식과 다릅니다.');
      result = inspectUpload(raw, { mime: asset.mime, byteSize: Number(asset.byte_size), filename: asset.original_filename }, config.maxBytes);
      // Images are re-encoded from the raw bytes so EXIF orientation is applied before metadata is dropped.
      processed = await processUpload(asset.type === 'image' ? raw : result.bytes, asset);
    } catch (err) {
      if (err instanceof FileRejected) {
        await db.asService((tx) =>
          tx.query("UPDATE assets SET status = 'rejected', reject_reason = $2 WHERE id = $1", [id, err.reason]),
        );
        throw await rejected(actor.userId, id, err, { stage: 'upload', receivedBytes: raw.length });
      }
      throw err;
    }

    const sha256 = createHash('sha256').update(processed.bytes).digest('hex');
    await store.put(asset.storage_key, processed.bytes);
    for (const [name, bytes] of Object.entries(processed.variants)) {
      await store.put(`${asset.storage_key}.${name}.webp`, bytes);
    }
    return db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `UPDATE assets SET status = 'ready', content_hash = $2, byte_size = $3, uploaded_at = now(),
                width = $4, height = $5, variants = $6, page_count = $7
          WHERE id = $1 AND status = 'pending_upload' RETURNING *`,
        [id, sha256, processed.bytes.length, processed.width ?? null, processed.height ?? null, Object.keys(processed.variants), processed.pageCount ?? null],
      );
      if (!rows[0]) throw new HttpError(409, 'already_uploaded', '이미 처리된 업로드입니다.');
      await audit(tx, {
        actorId: actor.userId, action: 'asset.uploaded', objectType: 'asset', objectId: id,
        metadata: { sha256, bytes: processed.bytes.length, receivedBytes: raw.length, ...processed.meta },
      });
      return mapAsset(rows[0]);
    });
  });

  app.get('/assets', async (req) => {
    const actor = requireUser(req);
    return db.asActor(actor, async (tx) => {
      const { rows } = await tx.query('SELECT * FROM assets WHERE owner_id = $1 ORDER BY created_at DESC LIMIT 100', [actor.userId]);
      return { items: rows.map(mapAsset) };
    });
  });

  // Metadata + short-lived download URL, only if RLS lets the viewer see the asset.
  app.get('/assets/:id', async (req) => {
    const { id } = parse(IdParam, req.params);
    return db.asActor(req.actor, async (tx) => {
      const asset = (await tx.query('SELECT * FROM assets WHERE id = $1', [id])).rows[0];
      if (!asset) throw notFound();
      let downloadUrl: string | null = null;
      if (asset.status === 'ready') {
        const { exp, sig } = signer.sign('download', id, DOWNLOAD_TTL_S);
        downloadUrl = `/api/v1/assets/${id}/content?exp=${exp}&sig=${sig}`;
        if (asset.purpose === 'rights_evidence') {
          await audit(tx, { actorId: req.actor.userId, action: 'asset.evidence_access_granted', objectType: 'asset', objectId: id });
        }
      }
      return { ...mapAsset(asset), downloadUrl };
    });
  });

  const send = async (reply: FastifyReply, asset: Record<string, any>, cache: string) => {
    const bytes = await store.get(asset.storage_key);
    const inline = asset.type === 'image';
    const name = encodeURIComponent(asset.original_filename);
    return reply
      .header('Content-Type', asset.mime)
      .header('Content-Length', bytes.length)
      .header('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${name}`)
      // Never let stored files execute or render active content on our origin.
      .header('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox")
      .header('Cross-Origin-Resource-Policy', 'same-origin')
      .header('Cache-Control', cache)
      .header('ETag', `"${asset.content_hash}"`)
      .send(bytes);
  };

  app.get('/assets/:id/content', async (req, reply) => {
    const { id } = parse(IdParam, req.params);
    const q = parse(SigQuery, req.query);
    if (!signer.verify('download', id, q.exp, q.sig)) throw new HttpError(403, 'bad_signature', '다운로드 URL이 유효하지 않거나 만료되었습니다.');
    const asset = await db.asService(async (tx) => (await tx.query("SELECT * FROM assets WHERE id = $1 AND status = 'ready'", [id])).rows[0]);
    if (!asset) throw notFound();
    return send(reply, asset, 'private, max-age=60');
  });

  // Stable, unsigned URL for assets the owner explicitly made public (covers, avatars).
  app.get('/assets/:id/public', async (req, reply) => {
    const { id } = parse(IdParam, req.params);
    const asset = await db.asActor({ userId: null, roles: [] }, async (tx) =>
      (await tx.query("SELECT * FROM assets WHERE id = $1 AND visibility = 'public' AND status = 'ready'", [id])).rows[0],
    );
    if (!asset) throw notFound();
    return send(reply, asset, 'public, max-age=300');
  });
}
