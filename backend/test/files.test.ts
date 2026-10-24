import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { guest, jpegWithExif, makeApp, PDF_CLEAN, PDF_JS, png, PNG_1PX, signup, sql, upload, type Client } from './helpers.js';

// FND-04: MIME / real size / extension / signature validation, failure events logged.
let app: FastifyInstance;
let u: Client;
beforeAll(async () => { app = await makeApp(); u = await signup(app, ['creator']); });
afterAll(async () => { await app.close(); });

const lastRejection = async (actorId: string) =>
  (await sql.query("SELECT metadata FROM audit_events WHERE actor_id = $1 AND action = 'asset.rejected' ORDER BY id DESC LIMIT 1", [actorId])).rows[0]?.metadata;

describe('declared metadata checks (presign)', () => {
  it.each([
    ['disallowed mime', { filename: 'a.exe', mime: 'application/x-msdownload', purpose: 'gallery' }, 'mime_not_allowed'],
    ['extension mismatch', { filename: 'a.pdf', mime: 'image/png', purpose: 'gallery' }, 'extension_mismatch'],
    ['wrong purpose', { filename: 'a.pdf', mime: 'application/pdf', purpose: 'cover' }, 'purpose_not_allowed'],
  ])('rejects %s and logs it', async (_n, body, reason) => {
    const res = await u.req('POST', '/api/v1/assets/presign', { ...body, byteSize: 100 });
    expect(res.statusCode).toBe(422);
    expect((await lastRejection(u.userId)).reason).toBe(reason);
  });

  it('rejects oversized declarations', async () => {
    const res = await u.req('POST', '/api/v1/assets/presign', { filename: 'a.png', mime: 'image/png', byteSize: 50 * 1024 * 1024, purpose: 'gallery' });
    expect(res.statusCode).toBe(422);
  });

  it('forces rights evidence to private', async () => {
    const up = await upload(u, PDF_CLEAN, { filename: 'license.pdf', mime: 'application/pdf', purpose: 'rights_evidence', visibility: 'public' });
    expect(up.put!.statusCode).toBe(200);
    expect(up.put!.json().visibility).toBe('private');
  });
});

describe('real content checks (upload)', () => {
  it('rejects bytes whose signature does not match the declared type, marks asset rejected, logs event', async () => {
    const up = await upload(u, PNG_1PX, { filename: 'fake.jpg', mime: 'image/jpeg', purpose: 'gallery' });
    expect(up.put!.statusCode).toBe(422);
    expect(up.put!.json().error.code).toBe('file_signature_mismatch');
    const { rows } = await sql.query('SELECT status, reject_reason FROM assets WHERE id = $1', [up.assetId]);
    expect(rows[0]).toEqual({ status: 'rejected', reject_reason: 'signature_mismatch' });
    expect((await lastRejection(u.userId)).reason).toBe('signature_mismatch');
  });

  it('rejects size mismatch between declaration and body', async () => {
    const pre = await u.req('POST', '/api/v1/assets/presign', { filename: 'a.png', mime: 'image/png', byteSize: PNG_1PX.length + 5, purpose: 'gallery' });
    const res = await u.req('PUT', pre.json().upload.url, PNG_1PX, { 'content-type': 'image/png' });
    expect(res.json().error.code).toBe('file_size_mismatch');
  });

  it('rejects a second upload to the same signed URL', async () => {
    const pre = await u.req('POST', '/api/v1/assets/presign', { filename: 'a.png', mime: 'image/png', byteSize: PNG_1PX.length, purpose: 'gallery' });
    expect((await u.req('PUT', pre.json().upload.url, PNG_1PX, { 'content-type': 'image/png' })).statusCode).toBe(200);
    expect((await u.req('PUT', pre.json().upload.url, PNG_1PX, { 'content-type': 'image/png' })).statusCode).toBe(409);
  });

  it('applies EXIF orientation, strips EXIF (GPS) from JPEG and stores the hash of the sanitized bytes', async () => {
    const original = await jpegWithExif();
    expect(original.toString('latin1')).toContain('GPSLatitude');
    const up = await upload(u, original, { filename: 'photo.jpg', mime: 'image/jpeg', purpose: 'gallery' });
    expect(up.put!.statusCode).toBe(200);
    const meta = (await u.req('GET', `/api/v1/assets/${up.assetId}`)).json();
    const stored = (await guest(app).req('GET', meta.downloadUrl)).rawPayload;
    expect(stored.toString('latin1')).not.toContain('GPS');
    expect(meta.contentHash).toBe(createHash('sha256').update(stored).digest('hex'));
    expect(meta.byteSize).toBe(stored.length);
    // 8x4 with orientation 6 → stored upright as 4x8, with WebP display variants.
    expect([meta.width, meta.height]).toEqual([4, 8]);
    expect(meta.variants).toEqual(['thumb', 'large']);
  });

  it('strips PNG text chunks', async () => {
    const up = await upload(u, png(true), { filename: 'p.png', mime: 'image/png', purpose: 'gallery', visibility: 'public' });
    expect(up.put!.statusCode).toBe(200);
    const stored = (await guest(app).req('GET', `/api/v1/assets/${up.assetId}/public`)).rawPayload;
    expect(stored.toString('latin1')).not.toContain('Seoul');
  });

  it('rejects PDFs with active content (even with escaped names) and serves clean PDFs as attachments', async () => {
    const bad = await upload(u, PDF_JS, { filename: 'x.pdf', mime: 'application/pdf', purpose: 'attachment' });
    expect(bad.put!.json().error.code).toBe('file_pdf_active_content');
    const good = await upload(u, PDF_CLEAN, { filename: 'guide.pdf', mime: 'application/pdf', purpose: 'attachment' });
    const meta = (await u.req('GET', `/api/v1/assets/${good.assetId}`)).json();
    const res = await u.req('GET', meta.downloadUrl);
    expect(res.headers['content-disposition']).toMatch(/^attachment/);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('private assets are not served from the public endpoint', async () => {
    const up = await upload(u, PNG_1PX, { filename: 'p.png', mime: 'image/png', purpose: 'gallery' });
    expect((await guest(app).req('GET', `/api/v1/assets/${up.assetId}/public`)).statusCode).toBe(404);
  });
});
