import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

/**
 * Private object storage behind short-lived HMAC-signed URLs (FND-05).
 * The local-disk driver keeps the interface an S3/R2 presigned-URL driver would implement later.
 */
export interface ObjectStore {
  put(key: string, bytes: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
}

export class LocalObjectStore implements ObjectStore {
  private readonly root: string;
  constructor(dir: string) {
    this.root = resolve(dir);
  }
  private path(key: string): string {
    const p = resolve(join(this.root, key));
    if (!p.startsWith(this.root + '/')) throw new Error('invalid storage key');
    return p;
  }
  async put(key: string, bytes: Buffer): Promise<void> {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p + '.tmp', bytes);
    await rename(p + '.tmp', p);
  }
  get(key: string): Promise<Buffer> {
    return readFile(this.path(key));
  }
}

export type SignedOp = 'upload' | 'download';

export const UPLOAD_TTL_S = 15 * 60;
export const DOWNLOAD_TTL_S = 5 * 60;

export class UrlSigner {
  constructor(private readonly secret: string) {}

  private mac(op: SignedOp, assetId: string, exp: number): string {
    return createHmac('sha256', this.secret).update(`${op}:${assetId}:${exp}`).digest('base64url');
  }

  sign(op: SignedOp, assetId: string, ttlSeconds: number, now = Date.now()): { exp: number; sig: string } {
    const exp = Math.floor(now / 1000) + ttlSeconds;
    return { exp, sig: this.mac(op, assetId, exp) };
  }

  verify(op: SignedOp, assetId: string, exp: unknown, sig: unknown, now = Date.now()): boolean {
    const expNum = Number(exp);
    if (!Number.isInteger(expNum) || typeof sig !== 'string') return false;
    if (expNum < Math.floor(now / 1000)) return false;
    const expected = Buffer.from(this.mac(op, assetId, expNum));
    const given = Buffer.from(sig);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }
}
