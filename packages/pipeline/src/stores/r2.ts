// Cloudflare R2 바인딩 저장소 (Workers). 바인딩의 모양만 구조적으로 적어 둔다 — @cloudflare/workers-types 없이도 타입이 맞고, 시험은 메모리 가짜(fakes.ts)로 한다
import { checkKey, checkPrefix, clampRange, eachLimit, isValidKey, partsOf, StorageNotFoundError, toBytes, type ByteRange, type MultipartApi, type PutOptions, type Storage, type StorageBody, type StorageHead, type StorageObject } from './types';

export interface R2ObjectLike { key: string; size: number; etag: string; uploaded: Date }
export interface R2ObjectBodyLike extends R2ObjectLike { body: ReadableStream<Uint8Array>; arrayBuffer(): Promise<ArrayBuffer> }
export interface R2MultipartUploadLike {
  readonly uploadId: string;
  /** 스트림은 길이를 알아야 한다 (요청 본문처럼). 조각 크기는 마지막 빼고 같고 5MiB 이상 */
  uploadPart(partNumber: number, value: Uint8Array | ReadableStream<Uint8Array>): Promise<{ partNumber: number; etag: string }>;
  complete(parts: { partNumber: number; etag: string }[]): Promise<R2ObjectLike>;
  abort(): Promise<void>;
}
export interface R2BucketLike {
  head(key: string): Promise<R2ObjectLike | null>;
  get(key: string, opts?: { range?: { offset: number; length: number } }): Promise<R2ObjectBodyLike | null>;
  put(key: string, value: Uint8Array | string, opts?: { httpMetadata?: { contentType?: string } }): Promise<R2ObjectLike | null>;
  delete(keys: string | string[]): Promise<void>;
  list(opts?: { prefix?: string; cursor?: string; delimiter?: string; limit?: number }): Promise<{ objects: R2ObjectLike[]; truncated: boolean; cursor?: string; delimitedPrefixes: string[] }>;
  createMultipartUpload(key: string, opts?: { httpMetadata?: { contentType?: string } }): Promise<R2MultipartUploadLike>;
  /** 열어 둔 조각 올리기를 이어 쓴다 (요청이 달라도 uploadId만 있으면 된다 — 상태는 R2가 가진다) */
  resumeMultipartUpload(key: string, uploadId: string): R2MultipartUploadLike;
}

export type R2Config = { /** 조각 크기 (기본 8MiB, 최소 5MiB) */ partSize?: number };

const cmp = (a: StorageObject, b: StorageObject) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
const infoOf = (o: R2ObjectLike): StorageHead => ({ size: o.size, etag: o.etag, modified: o.uploaded.getTime() });

export function createR2Storage(bucket: R2BucketLike, cfg: R2Config = {}): Storage {
  const partSize = Math.max(5 * 1024 * 1024, cfg.partSize ?? 8 * 1024 * 1024);
  const meta = (o?: PutOptions) => (o?.contentType ? { httpMetadata: { contentType: o.contentType } } : undefined);

  async function head(key: string): Promise<StorageHead | null> {
    if (!isValidKey(key)) return null;
    const o = await bucket.head(key);
    return o ? infoOf(o) : null;
  }

  async function getBody(key: string, range?: ByteRange): Promise<R2ObjectBodyLike | null> {
    checkKey(key);
    if (!range) return bucket.get(key);
    if (!(range.start >= 0 && range.end >= range.start)) return null;
    // 크기를 넘는 범위는 파일 끝까지로 줄인다. 시작이 크기 이상이면 R2가 거절하므로 크기부터 본다
    const h = await bucket.head(key);
    if (!h) throw new StorageNotFoundError(key);
    const r = clampRange(range, h.size);
    if (!r) return null;
    return bucket.get(key, { range: { offset: r.start, length: r.end - r.start + 1 } });
  }

  async function list(prefix: string): Promise<StorageObject[]> {
    if (prefix) checkKey(prefix);
    const out: StorageObject[] = []; let cursor: string | undefined;
    for (;;) {
      const r = await bucket.list({ prefix, cursor });
      for (const o of r.objects) out.push({ key: o.key, ...infoOf(o) });
      if (!r.truncated) break; cursor = r.cursor;
    }
    return out.sort(cmp);
  }

  async function del(key: string) { checkKey(key); await bucket.delete(key); }

  // 조각 올리기 (웹이 조각으로 보내는 큰 업로드). 이 Worker가 조각을 받아 바인딩으로 넘긴다 — 서명 URL을 쓰지 않는다
  const multipart: MultipartApi = {
    async create(key, opts) { checkKey(key); return (await bucket.createMultipartUpload(key, meta(opts))).uploadId; },
    async uploadPart(key, uploadId, partNumber, body) { checkKey(key); return bucket.resumeMultipartUpload(key, uploadId).uploadPart(partNumber, body); },
    async complete(key, uploadId, parts) { checkKey(key); return infoOf(await bucket.resumeMultipartUpload(key, uploadId).complete(parts)); },
    async abort(key, uploadId) { checkKey(key); await bucket.resumeMultipartUpload(key, uploadId).abort().catch(() => {}); },
  };

  return {
    kind: 'r2', multipart, head, list, delete: del,
    async put(key, body: StorageBody, opts) {
      checkKey(key);
      if (body instanceof Uint8Array || typeof body === 'string') { await bucket.put(key, toBytes(body), meta(opts)); return; }
      // 크기를 모르는 스트림: 조각 올리기 (작으면 한 번에)
      const parts = partsOf(body, partSize);
      const first = await parts.next();
      if (first.done) { await bucket.put(key, new Uint8Array(0), meta(opts)); return; }
      const second = await parts.next();
      if (second.done) { await bucket.put(key, first.value, meta(opts)); return; }
      const up = await bucket.createMultipartUpload(key, meta(opts));
      try {
        const done: { partNumber: number; etag: string }[] = [];
        done.push(await up.uploadPart(1, first.value)); done.push(await up.uploadPart(2, second.value));
        for await (const p of parts) done.push(await up.uploadPart(done.length + 1, p));
        await up.complete(done);
      } catch (e) { await up.abort().catch(() => {}); throw e; }
    },
    async get(key, range) {
      const o = await getBody(key, range);
      if (!o) { if (range) return new Uint8Array(0); throw new StorageNotFoundError(key); }
      return new Uint8Array(await o.arrayBuffer());
    },
    async stream(key, range) {
      const o = await getBody(key, range);
      if (!o) { if (range) return new ReadableStream({ start: (c) => c.close() }); throw new StorageNotFoundError(key); }
      return o.body;
    },
    async deletePrefix(prefix) {
      const dir = checkPrefix(prefix);
      const keys = (await list(`${dir}/`)).map((o) => o.key);
      if (await head(dir)) keys.push(dir);
      // 바인딩은 한 번에 1000개까지
      const batches: string[][] = []; for (let i = 0; i < keys.length; i += 1000) batches.push(keys.slice(i, i + 1000));
      await eachLimit(batches, 4, (b) => bucket.delete(b));
      return keys.length;
    },
    async children(dir) {
      const d = dir ? `${checkPrefix(dir)}/` : '';
      const names = new Set<string>(); let cursor: string | undefined;
      for (;;) {
        const r = await bucket.list({ prefix: d, delimiter: '/', cursor });
        for (const o of r.objects) names.add(o.key.slice(d.length));
        for (const p of r.delimitedPrefixes) names.add(p.slice(d.length).replace(/\/$/, ''));
        if (!r.truncated) break; cursor = r.cursor;
      }
      return [...names].filter(Boolean).sort();
    },
  };
}
