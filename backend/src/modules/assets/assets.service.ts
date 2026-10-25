import { createHash, randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { audit, auditDetached } from '../../audit.js';
import type { Config } from '../../config.js';
import { CONFIG, OBJECT_STORE, type User } from '../../core/context.js';
import { type Actor, Db, GUEST } from '../../db.js';
import { HttpError, notFound } from '../../errors.js';
import { checkDeclared, FileRejected, inspectUpload } from '../../files/inspect.js';
import { processUpload, type ProcessedUpload } from '../../files/process.js';
import { DOWNLOAD_TTL_S, type ObjectStore, UPLOAD_TTL_S, UrlSigner } from '../../files/storage.js';
import type { PresignInput, SigInput } from './assets.schemas.js';

function mapAsset(r: Record<string, any>) {
  return {
    id: r.id, type: r.type, purpose: r.purpose, filename: r.original_filename, mime: r.mime,
    byteSize: Number(r.byte_size), contentHash: r.content_hash, visibility: r.visibility,
    status: r.status, rejectReason: r.reject_reason, createdAt: r.created_at, uploadedAt: r.uploaded_at,
    width: r.width, height: r.height, variants: r.variants, pageCount: r.page_count,
  };
}

@Injectable()
export class AssetsService {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(OBJECT_STORE) private readonly store: ObjectStore,
    @Inject(UrlSigner) private readonly signer: UrlSigner,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  private async rejected(actorId: string | null, assetId: string | null, err: FileRejected, meta: object) {
    await auditDetached(this.db, {
      actorId, action: 'asset.rejected', objectType: 'asset', objectId: assetId,
      metadata: { reason: err.reason, ...meta },
    });
    return new HttpError(422, `file_${err.reason}`, err.message);
  }

  async presign(actor: User, body: PresignInput) {
    let type;
    try {
      type = checkDeclared(body, this.config.maxBytes);
    } catch (err) {
      if (err instanceof FileRejected) throw await this.rejected(actor.userId, null, err, { stage: 'presign', mime: body.mime, filename: body.filename, byteSize: body.byteSize });
      throw err;
    }
    // Evidence is always private regardless of what the client asks for.
    const visibility = body.purpose === 'rights_evidence' ? 'private' : body.visibility;
    const id = randomUUID();
    await this.db.asActor(actor, async (tx) => {
      await tx.query(
        `INSERT INTO assets (id, owner_id, type, purpose, original_filename, mime, byte_size, storage_key, visibility)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [id, actor.userId, type, body.purpose, body.filename, body.mime, body.byteSize, `${actor.userId}/${id}`, visibility],
      );
      await audit(tx, { actorId: actor.userId, action: 'asset.presigned', objectType: 'asset', objectId: id, metadata: { purpose: body.purpose, mime: body.mime } });
    });
    const { exp, sig } = this.signer.sign('upload', id, UPLOAD_TTL_S);
    return {
      assetId: id,
      upload: { method: 'PUT', url: `/api/v1/assets/${id}/upload?exp=${exp}&sig=${sig}`, headers: { 'content-type': body.mime } },
      expiresAt: new Date(exp * 1000).toISOString(),
    };
  }

  // Signed upload. The signature is the capability; the session must still belong to the asset owner.
  async upload(actor: User, id: string, q: SigInput, raw: unknown, contentType: string | undefined) {
    if (!this.signer.verify('upload', id, q.exp, q.sig)) throw new HttpError(403, 'bad_signature', '업로드 URL이 유효하지 않거나 만료되었습니다.');
    const asset = await this.db.asActor(actor, async (tx) =>
      (await tx.query('SELECT * FROM assets WHERE id = $1 AND owner_id = $2', [id, actor.userId])).rows[0],
    );
    if (!asset) throw notFound();
    if (asset.status !== 'pending_upload') throw new HttpError(409, 'already_uploaded', '이미 처리된 업로드입니다.');
    if (!Buffer.isBuffer(raw)) throw new HttpError(415, 'unsupported_media_type', '파일 본문이 필요합니다.');

    let result;
    let processed: ProcessedUpload;
    try {
      if (contentType !== asset.mime) throw new FileRejected('content_type_mismatch', '업로드 형식이 신청한 형식과 다릅니다.');
      result = inspectUpload(raw, { mime: asset.mime, byteSize: Number(asset.byte_size), filename: asset.original_filename }, this.config.maxBytes);
      // Images are re-encoded from the raw bytes so EXIF orientation is applied before metadata is dropped.
      processed = await processUpload(asset.type === 'image' ? raw : result.bytes, asset);
    } catch (err) {
      if (err instanceof FileRejected) {
        await this.db.asService((tx) =>
          tx.query("UPDATE assets SET status = 'rejected', reject_reason = $2 WHERE id = $1", [id, err.reason]),
        );
        throw await this.rejected(actor.userId, id, err, { stage: 'upload', receivedBytes: raw.length });
      }
      throw err;
    }

    const sha256 = createHash('sha256').update(processed.bytes).digest('hex');
    await this.store.put(asset.storage_key, processed.bytes);
    for (const [name, bytes] of Object.entries(processed.variants)) {
      await this.store.put(`${asset.storage_key}.${name}.webp`, bytes);
    }
    return this.db.asActor(actor, async (tx) => {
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
  }

  list(actor: User) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query('SELECT * FROM assets WHERE owner_id = $1 ORDER BY created_at DESC LIMIT 100', [actor.userId]);
      return { items: rows.map(mapAsset) };
    });
  }

  // Metadata + short-lived download URL, only if RLS lets the viewer see the asset.
  detail(actor: Actor, id: string) {
    return this.db.asActor(actor, async (tx) => {
      const asset = (await tx.query('SELECT * FROM assets WHERE id = $1', [id])).rows[0];
      if (!asset) throw notFound();
      let downloadUrl: string | null = null;
      if (asset.status === 'ready') {
        const { exp, sig } = this.signer.sign('download', id, DOWNLOAD_TTL_S);
        downloadUrl = `/api/v1/assets/${id}/content?exp=${exp}&sig=${sig}`;
        if (asset.purpose === 'rights_evidence') {
          await audit(tx, { actorId: actor.userId, action: 'asset.evidence_access_granted', objectType: 'asset', objectId: id });
        }
      }
      return { ...mapAsset(asset), downloadUrl };
    });
  }

  async signedContent(id: string, q: SigInput) {
    if (!this.signer.verify('download', id, q.exp, q.sig)) throw new HttpError(403, 'bad_signature', '다운로드 URL이 유효하지 않거나 만료되었습니다.');
    const asset = await this.db.asService(async (tx) => (await tx.query("SELECT * FROM assets WHERE id = $1 AND status = 'ready'", [id])).rows[0]);
    if (!asset) throw notFound();
    return asset;
  }

  // Stable, unsigned URL for assets the owner explicitly made public (covers, avatars).
  async publicContent(id: string) {
    const asset = await this.db.asActor(GUEST, async (tx) =>
      (await tx.query("SELECT * FROM assets WHERE id = $1 AND visibility = 'public' AND status = 'ready'", [id])).rows[0],
    );
    if (!asset) throw notFound();
    return asset;
  }

  async send(reply: FastifyReply, asset: Record<string, any>, cache: string) {
    const bytes = await this.store.get(asset.storage_key);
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
  }
}
