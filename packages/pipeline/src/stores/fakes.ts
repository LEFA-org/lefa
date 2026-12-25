// 시험용 가짜 R2 바인딩 · 가짜 S3 서버 (프로세스 안, 소켓 없음). 실제 서비스가 거절하는 것을 같이 거절해서(조각 크기 · 서명 없음 · 없는 업로드) 구현의 실수를 잡는다.
import type { R2BucketLike, R2MultipartUploadLike, R2ObjectBodyLike, R2ObjectLike } from './r2';

type Obj = { bytes: Uint8Array; etag: string; uploaded: Date; contentType?: string };
const MIN_PART = 5 * 1024 * 1024;
let counter = 0;
const etagOf = (bytes: Uint8Array) => { let h = 0x811c9dc5; for (let i = 0; i < bytes.length; i += 1 + (bytes.length >> 10)) h = Math.imul(h ^ bytes[i]!, 0x01000193); return `${(h >>> 0).toString(16).padStart(8, '0')}${bytes.length.toString(16).padStart(8, '0')}${(++counter).toString(16).padStart(8, '0')}`; };
const cat = (parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
/** 진짜 복사 (Node의 Buffer.slice는 같은 메모리를 가리킨다 — 보관한 바이트가 나중에 덮이면 안 된다) */
const copy = (b: Uint8Array): Uint8Array => { const o = new Uint8Array(b.length); o.set(b); return o; };
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** 목록: 접두사 · 구분자 · 페이지 (R2 · S3 공통 규칙) */
function listOf(objs: Map<string, Obj>, prefix: string, delimiter: string | undefined, after: string | undefined, limit: number) {
  const keys = [...objs.keys()].filter((k) => k.startsWith(prefix)).sort(cmp);
  const entries: { key: string; prefix?: boolean }[] = []; const seen = new Set<string>();
  for (const k of keys) {
    const rest = k.slice(prefix.length); const i = delimiter ? rest.indexOf(delimiter) : -1;
    if (i < 0) entries.push({ key: k });
    else { const p = prefix + rest.slice(0, i + delimiter!.length); if (!seen.has(p)) { seen.add(p); entries.push({ key: p, prefix: true }); } }
  }
  const from = after ? entries.findIndex((e) => e.key > after) : 0;
  const page = from < 0 ? [] : entries.slice(from, from + limit);
  const truncated = from >= 0 && from + limit < entries.length;
  return { page, truncated, last: page.at(-1)?.key };
}

export type FakeR2 = R2BucketLike & { objects: Map<string, Obj>; calls: { put: number; multipartUploads: number } };

/** R2 바인딩 모양의 메모리 구현. 범위가 크기를 넘으면 실제처럼 던진다 */
export function createFakeR2Bucket(): FakeR2 {
  const objects = new Map<string, Obj>(); const uploads = new Map<string, { key: string; parts: Map<number, Uint8Array>; contentType?: string }>();
  const calls = { put: 0, multipartUploads: 0 };
  const info = (key: string, o: Obj): R2ObjectLike => ({ key, size: o.bytes.length, etag: o.etag, uploaded: o.uploaded });
  const bodyOf = (key: string, o: Obj, bytes: Uint8Array): R2ObjectBodyLike => ({ ...info(key, o), body: new ReadableStream({ start(c) { if (bytes.length) c.enqueue(bytes); c.close(); } }), arrayBuffer: async () => bytes.slice().buffer as ArrayBuffer });
  return {
    objects, calls,
    async head(key) { const o = objects.get(key); return o ? info(key, o) : null; },
    async get(key, opts) {
      const o = objects.get(key); if (!o) return null;
      if (!opts?.range) return bodyOf(key, o, o.bytes);
      const { offset, length } = opts.range;
      if (offset >= o.bytes.length && o.bytes.length > 0 || offset < 0 || length <= 0) throw new Error('R2 get: The requested range is not satisfiable (10039)');
      return bodyOf(key, o, o.bytes.slice(offset, offset + length));
    },
    async put(key, value, opts) {
      calls.put++;
      const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : copy(value);
      const o: Obj = { bytes, etag: etagOf(bytes), uploaded: new Date(), contentType: opts?.httpMetadata?.contentType };
      objects.set(key, o); return info(key, o);
    },
    async delete(keys) { const arr = Array.isArray(keys) ? keys : [keys]; if (arr.length > 1000) throw new Error('R2 delete: too many keys'); for (const k of arr) objects.delete(k); },
    async list(opts = {}) {
      const { page, truncated, last } = listOf(objects, opts.prefix ?? '', opts.delimiter, opts.cursor, Math.min(opts.limit ?? 1000, 1000));
      return { objects: page.filter((e) => !e.prefix).map((e) => info(e.key, objects.get(e.key)!)), delimitedPrefixes: page.filter((e) => e.prefix).map((e) => e.key), truncated, cursor: truncated ? last : undefined };
    },
    async createMultipartUpload(key, opts) {
      calls.multipartUploads++;
      const id = `u${uploads.size + 1}-${Math.random().toString(36).slice(2)}`; uploads.set(id, { key, parts: new Map(), contentType: opts?.httpMetadata?.contentType });
      return resume(key, id);
    },
    resumeMultipartUpload(key, id) { return resume(key, id); },
  };
  function resume(key: string, id: string): R2MultipartUploadLike {
    const u: R2MultipartUploadLike = {
      uploadId: id,
      async uploadPart(n, value) {
        const up = uploads.get(id); if (!up || up.key !== key) throw new Error('R2: upload is gone');
        const bytes = value instanceof Uint8Array ? copy(value) : await readAll(value);
        up.parts.set(n, bytes); return { partNumber: n, etag: `p${n}-${bytes.length}` };
      },
      async complete(parts) {
        const up = uploads.get(id); if (!up || up.key !== key) throw new Error('R2: upload is gone');
        const bodies = parts.map((p) => { const b = up.parts.get(p.partNumber); if (!b || p.etag !== `p${p.partNumber}-${b.length}`) throw new Error('R2: bad part'); return b; });
        // 실제 R2처럼: 마지막 빼고 5MiB 이상이고 크기가 모두 같아야 한다
        bodies.slice(0, -1).forEach((b) => { if (b.length < MIN_PART || b.length !== bodies[0]!.length) throw new Error('R2: all parts but the last must be the same size and at least 5MiB'); });
        const bytes = cat(bodies); uploads.delete(id);
        const o: Obj = { bytes, etag: etagOf(bytes), uploaded: new Date(), contentType: up.contentType }; objects.set(key, o); return info(key, o);
      },
      async abort() { uploads.delete(id); },
    };
    return u;
  }
}

async function readAll(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = stream.getReader(); const parts: Uint8Array[] = [];
  for (;;) { const { done, value } = await reader.read(); if (done) break; if (value) parts.push(value); }
  return cat(parts);
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const urlenc = (s: string) => encodeURIComponent(s).replace(/%20/g, '+').replace(/%2F/g, '/');
const err = (status: number, code: string) => new Response(`<?xml version="1.0"?><Error><Code>${code}</Code><Message>${code}</Message></Error>`, { status, headers: { 'content-type': 'application/xml' } });

export type FakeS3 = { fetch: (req: Request) => Promise<Response>; objects: Map<string, Obj>; calls: { requests: number; failNext: number; multipartUploads: number }; bucket: string };

/** 경로 방식 S3 서버 하나 (버킷 하나). 서명(Authorization · x-amz-date)이 없는 요청은 403으로 거절한다 */
export function createFakeS3(bucket = 'lefa-test'): FakeS3 {
  const objects = new Map<string, Obj>(); const uploads = new Map<string, { key: string; parts: Map<number, { bytes: Uint8Array; etag: string }> }>();
  const calls = { requests: 0, failNext: 0, multipartUploads: 0 };
  const headersOf = (o: Obj, len = o.bytes.length): Record<string, string> => ({ etag: `"${o.etag}"`, 'last-modified': o.uploaded.toUTCString(), 'content-length': String(len), 'accept-ranges': 'bytes', ...(o.contentType ? { 'content-type': o.contentType } : {}) });

  async function handle(req: Request): Promise<Response> {
    calls.requests++;
    if (calls.failNext > 0) { calls.failNext--; return err(503, 'SlowDown'); }
    const auth = req.headers.get('authorization') ?? '';
    if (!auth.startsWith('AWS4-HMAC-SHA256 ') || !req.headers.get('x-amz-date') || !req.headers.get('x-amz-content-sha256')) return err(403, 'AccessDenied');
    const url = new URL(req.url); const q = url.searchParams;
    const path = url.pathname.split('/').slice(1).map(decodeURIComponent);
    if (path[0] !== bucket) return err(404, 'NoSuchBucket');
    const key = path.slice(1).join('/');
    const method = req.method;

    if (!key) {
      if (method !== 'GET' || q.get('list-type') !== '2') return err(400, 'InvalidRequest');
      const prefix = q.get('prefix') ?? ''; const delimiter = q.get('delimiter') ?? undefined; const url_ = q.get('encoding-type') === 'url';
      const enc = (s: string) => (url_ ? urlenc(s) : xml(s));
      const { page, truncated, last } = listOf(objects, prefix, delimiter, q.get('continuation-token') ?? undefined, 3); // 페이지를 작게 해서 이어받기를 늘 시험한다
      const body = `<?xml version="1.0"?><ListBucketResult><Name>${bucket}</Name><Prefix>${enc(prefix)}</Prefix><KeyCount>${page.length}</KeyCount><IsTruncated>${truncated}</IsTruncated>${truncated ? `<NextContinuationToken>${xml(last!)}</NextContinuationToken>` : ''}${url_ ? '<EncodingType>url</EncodingType>' : ''}` +
        page.filter((e) => !e.prefix).map((e) => { const o = objects.get(e.key)!; return `<Contents><Key>${enc(e.key)}</Key><LastModified>${o.uploaded.toISOString()}</LastModified><ETag>&quot;${o.etag}&quot;</ETag><Size>${o.bytes.length}</Size></Contents>`; }).join('') +
        page.filter((e) => e.prefix).map((e) => `<CommonPrefixes><Prefix>${enc(e.key)}</Prefix></CommonPrefixes>`).join('') + '</ListBucketResult>';
      return new Response(body, { headers: { 'content-type': 'application/xml' } });
    }

    if (method === 'POST' && q.has('uploads')) {
      calls.multipartUploads++;
      const id = `upload-${uploads.size + 1}-${Math.random().toString(36).slice(2)}`; uploads.set(id, { key, parts: new Map() });
      return new Response(`<?xml version="1.0"?><InitiateMultipartUploadResult><Bucket>${bucket}</Bucket><Key>${xml(key)}</Key><UploadId>${id}</UploadId></InitiateMultipartUploadResult>`);
    }
    if (q.has('uploadId')) {
      const up = uploads.get(q.get('uploadId')!); if (!up || up.key !== key) return err(404, 'NoSuchUpload');
      if (method === 'PUT') { const bytes = new Uint8Array(await req.arrayBuffer()); const etag = etagOf(bytes); up.parts.set(Number(q.get('partNumber')), { bytes, etag }); return new Response(null, { headers: { etag: `"${etag}"` } }); }
      if (method === 'DELETE') { uploads.delete(q.get('uploadId')!); return new Response(null, { status: 204 }); }
      if (method === 'POST') {
        const text = await req.text();
        const listed = [...text.matchAll(/<Part><PartNumber>(\d+)<\/PartNumber><ETag>([^<]*)<\/ETag><\/Part>/g)].map((m) => ({ n: Number(m[1]), etag: m[2]!.replace(/"/g, '') }));
        const bodies: Uint8Array[] = [];
        for (const [i, p] of listed.entries()) {
          const got = up.parts.get(p.n);
          if (p.n !== i + 1 || !got || got.etag !== p.etag) return err(400, 'InvalidPart');
          bodies.push(got.bytes);
        }
        for (const b of bodies.slice(0, -1)) if (b.length < MIN_PART) return err(400, 'EntityTooSmall');
        const bytes = cat(bodies); uploads.delete(q.get('uploadId')!);
        const o: Obj = { bytes, etag: `${etagOf(bytes)}-${bodies.length}`, uploaded: new Date() }; objects.set(key, o);
        return new Response(`<?xml version="1.0"?><CompleteMultipartUploadResult><Key>${xml(key)}</Key><ETag>&quot;${o.etag}&quot;</ETag></CompleteMultipartUploadResult>`);
      }
      return err(400, 'InvalidRequest');
    }
    if (method === 'PUT') {
      const bytes = new Uint8Array(await req.arrayBuffer());
      const o: Obj = { bytes, etag: etagOf(bytes), uploaded: new Date(), contentType: req.headers.get('content-type') ?? undefined }; objects.set(key, o);
      return new Response(null, { headers: { etag: `"${o.etag}"` } });
    }
    if (method === 'DELETE') { objects.delete(key); return new Response(null, { status: 204 }); }
    if (method === 'GET' || method === 'HEAD') {
      const o = objects.get(key); if (!o) return err(404, 'NoSuchKey');
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get('range') ?? '');
      if (range && method === 'GET') {
        const start = Number(range[1]); const end = Math.min(range[2] ? Number(range[2]) : o.bytes.length - 1, o.bytes.length - 1);
        if (start >= o.bytes.length || start > end) return err(416, 'InvalidRange');
        return new Response(o.bytes.slice(start, end + 1), { status: 206, headers: { ...headersOf(o, end - start + 1), 'content-range': `bytes ${start}-${end}/${o.bytes.length}` } });
      }
      return new Response(method === 'HEAD' ? null : o.bytes.slice(), { headers: headersOf(o) });
    }
    return err(405, 'MethodNotAllowed');
  }
  return { fetch: handle, objects, calls, bucket };
}
