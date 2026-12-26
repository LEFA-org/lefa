// S3 호환 API 저장소 — 컨테이너 · Node 프로세스 · 어떤 S3 호환 서비스(R2의 S3 도메인 · MinIO · AWS)든.
// aws4fetch(서명만 하는 6KB 라이브러리, fetch + SubtleCrypto라 Node · Workers 모두에서 돈다)로 요청하고 XML은 필요한 칸만 읽는다.
// 경로 방식(https://<endpoint>/<bucket>/<key>)을 쓴다.
import { AwsClient } from 'aws4fetch';
import { checkKey, checkPrefix, chunksOf, eachLimit, isValidKey, partsOf, StorageNotFoundError, toBytes, type ByteRange, type MultipartApi, type PutOptions, type Storage, type StorageBody, type StorageHead, type StorageObject } from './types';

export type S3Config = {
  endpoint: string; bucket: string; accessKeyId: string; secretAccessKey: string; sessionToken?: string;
  /** 기본 'auto' (R2). AWS는 실제 지역 */
  region?: string;
  /** 시험용으로 바꿔 끼운다. 기본 전역 fetch */
  fetch?: (req: Request) => Promise<Response>;
  /** 조각 올리기의 조각 크기 (기본 8MiB, 최소 5MiB). 이보다 작은 스트림은 한 번에 올린다 */
  partSize?: number;
};

const decodeXml = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|quot|apos|amp);/gi, (_, e: string) => {
  if (e[0] === '#') return String.fromCodePoint(e[1]!.toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
  return ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' } as Record<string, string>)[e.toLowerCase()]!;
});
const tag = (xml: string, name: string) => { const m = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(xml); return m ? decodeXml(m[1]!) : null; };
const tagsAll = (xml: string, name: string) => [...xml.matchAll(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'g'))].map((m) => m[1]!);
// encoding-type=url로 받은 키 (공백은 '+')
const unurl = (s: string) => decodeURIComponent(decodeXml(s).replace(/\+/g, ' '));
const encKey = (key: string) => key.split('/').map((s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)).join('/');

export class S3Error extends Error {
  constructor(readonly status: number, op: string, detail: string) { super(`S3 ${op} failed (${status})${detail ? `: ${detail.slice(0, 200)}` : ''}`); this.name = 'S3Error'; }
}

export function createS3Storage(cfg: S3Config): Storage {
  const client = new AwsClient({ accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey, sessionToken: cfg.sessionToken, service: 's3', region: cfg.region ?? 'auto', retries: 0 });
  const doFetch = cfg.fetch ?? ((r: Request) => fetch(r));
  const base = `${cfg.endpoint.replace(/\/+$/, '')}/${encodeURIComponent(cfg.bucket)}`;
  const partSize = Math.max(5 * 1024 * 1024, cfg.partSize ?? 8 * 1024 * 1024);

  async function call(op: string, method: string, key: string | null, query: Record<string, string> | null, init: { headers?: Record<string, string>; body?: Uint8Array } = {}): Promise<Response> {
    const q = query ? `?${Object.entries(query).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}` : '';
    const url = `${base}${key === null ? '' : `/${encKey(key)}`}${q}`;
    // 일시 오류(5xx · 429)는 두 번 더 해 본다. 본문은 바이트 배열이라 다시 보내도 된다
    for (let i = 0; ; i++) {
      const res = await doFetch(await client.sign(url, { method, headers: init.headers, body: init.body as BodyInit | undefined }));
      if ((res.status >= 500 || res.status === 429) && i < 2) { await res.body?.cancel().catch(() => {}); await new Promise((r) => setTimeout(r, 100 * 2 ** i)); continue; }
      return res;
    }
  }
  const fail = async (op: string, res: Response): Promise<never> => { throw new S3Error(res.status, op, await res.text().catch(() => '')); };
  const rangeHeader = (r: ByteRange) => ({ range: `bytes=${r.start}-${r.end}` });

  async function head(key: string): Promise<StorageHead | null> {
    if (!isValidKey(key)) return null;
    const res = await call('head', 'HEAD', key, null);
    if (res.status === 404) return null;
    if (!res.ok) return fail('head', res);
    return { size: Number(res.headers.get('content-length') ?? 0), etag: (res.headers.get('etag') ?? '').replace(/"/g, ''), modified: Date.parse(res.headers.get('last-modified') ?? '') || 0 };
  }

  async function putSmall(key: string, bytes: Uint8Array, opts?: PutOptions) {
    const res = await call('put', 'PUT', key, null, { body: bytes, headers: opts?.contentType ? { 'content-type': opts.contentType } : {} });
    if (!res.ok) await fail('put', res); else await res.body?.cancel().catch(() => {});
  }

  async function putMultipart(key: string, first: Uint8Array, rest: AsyncGenerator<Uint8Array>, opts?: PutOptions) {
    const init = await call('create multipart', 'POST', key, { uploads: '' }, { headers: opts?.contentType ? { 'content-type': opts.contentType } : {} });
    if (!init.ok) await fail('create multipart', init);
    const uploadId = tag(await init.text(), 'UploadId'); if (!uploadId) throw new S3Error(init.status, 'create multipart', 'no UploadId');
    try {
      const etags: string[] = []; let n = 0;
      const send = async (part: Uint8Array) => {
        n++;
        const r = await call('upload part', 'PUT', key, { partNumber: String(n), uploadId }, { body: part });
        if (!r.ok) await fail('upload part', r);
        etags.push(r.headers.get('etag') ?? ''); await r.body?.cancel().catch(() => {});
      };
      await send(first);
      for await (const part of rest) await send(part);
      const xml = `<CompleteMultipartUpload>${etags.map((e, i) => `<Part><PartNumber>${i + 1}</PartNumber><ETag>${e}</ETag></Part>`).join('')}</CompleteMultipartUpload>`;
      const done = await call('complete multipart', 'POST', key, { uploadId }, { body: toBytes(xml), headers: { 'content-type': 'application/xml' } });
      // 완료 응답은 200이어도 본문에 오류가 올 수 있다
      const text = await done.text();
      if (!done.ok || /<Error>/.test(text)) throw new S3Error(done.status, 'complete multipart', text);
    } catch (e) {
      await call('abort multipart', 'DELETE', key, { uploadId }).then((r) => r.body?.cancel()).catch(() => {});
      throw e;
    }
  }

  async function put(key: string, body: StorageBody, opts?: PutOptions) {
    checkKey(key);
    if (body instanceof Uint8Array || typeof body === 'string') return putSmall(key, toBytes(body), opts);
    const parts = partsOf(body, partSize);
    const first = await parts.next();
    if (first.done) return putSmall(key, new Uint8Array(0), opts);
    const second = await parts.next();
    if (second.done) return putSmall(key, first.value, opts); // 조각 하나 = 작은 파일
    // 읽어 둔 두 번째 조각을 다시 앞에 붙인다
    const rest = (async function* () { yield second.value; yield* parts; })();
    return putMultipart(key, first.value, rest, opts);
  }

  async function get(key: string, range?: ByteRange): Promise<Uint8Array> {
    checkKey(key);
    if (range && !(range.start >= 0 && range.end >= range.start)) return new Uint8Array(0);
    const res = await call('get', 'GET', key, null, { headers: range ? rangeHeader(range) : {} });
    if (res.status === 404) { await res.body?.cancel().catch(() => {}); throw new StorageNotFoundError(key); }
    if (res.status === 416) { await res.body?.cancel().catch(() => {}); return new Uint8Array(0); }
    if (!res.ok) return fail('get', res);
    return new Uint8Array(await res.arrayBuffer());
  }

  async function stream(key: string, range?: ByteRange): Promise<ReadableStream<Uint8Array>> {
    checkKey(key);
    const res = await call('stream', 'GET', key, null, { headers: range ? rangeHeader(range) : {} });
    if (res.status === 404) { await res.body?.cancel().catch(() => {}); throw new StorageNotFoundError(key); }
    if (res.status === 416) { await res.body?.cancel().catch(() => {}); return new ReadableStream({ start: (c) => c.close() }); }
    if (!res.ok) return fail('stream', res);
    return res.body ?? new ReadableStream({ start: (c) => c.close() });
  }

  async function del(key: string) {
    checkKey(key);
    const res = await call('delete', 'DELETE', key, null);
    if (!res.ok && res.status !== 404) await fail('delete', res); else await res.body?.cancel().catch(() => {});
  }

  /** 접두사 아래를 페이지 따라 모은다. delimiter를 주면 하위 폴더는 prefixes로 */
  async function listPages(prefix: string, delimiter?: string): Promise<{ objects: StorageObject[]; prefixes: string[] }> {
    const objects: StorageObject[] = []; const prefixes: string[] = [];
    let token: string | undefined;
    do {
      const q: Record<string, string> = { 'list-type': '2', 'encoding-type': 'url', prefix };
      if (delimiter) q.delimiter = delimiter;
      if (token) q['continuation-token'] = token;
      const res = await call('list', 'GET', null, q);
      if (!res.ok) await fail('list', res);
      const xml = await res.text();
      for (const c of tagsAll(xml, 'Contents')) {
        objects.push({ key: unurl(tag(c, 'Key')!), size: Number(tag(c, 'Size') ?? 0), etag: (tag(c, 'ETag') ?? '').replace(/"/g, ''), modified: Date.parse(tag(c, 'LastModified') ?? '') || 0 });
      }
      for (const c of tagsAll(xml, 'CommonPrefixes')) prefixes.push(unurl(tag(c, 'Prefix')!));
      token = tag(xml, 'IsTruncated') === 'true' ? tag(xml, 'NextContinuationToken') ?? undefined : undefined;
    } while (token);
    return { objects: objects.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)), prefixes };
  }

  // 조각 올리기 (웹이 조각으로 보내는 큰 업로드): put의 안쪽 조각 올리기를 밖으로 나눠 둔 것
  const multipart: MultipartApi = {
    async create(key, opts) {
      checkKey(key);
      const init = await call('create multipart', 'POST', key, { uploads: '' }, { headers: opts?.contentType ? { 'content-type': opts.contentType } : {} });
      if (!init.ok) await fail('create multipart', init);
      const uploadId = tag(await init.text(), 'UploadId'); if (!uploadId) throw new S3Error(init.status, 'create multipart', 'no UploadId');
      return uploadId;
    },
    async uploadPart(key, uploadId, partNumber, body) {
      checkKey(key);
      let bytes: Uint8Array;
      if (body instanceof Uint8Array) bytes = body;
      else { const all: Uint8Array[] = []; let n = 0; for await (const c of chunksOf(body)) { all.push(c); n += c.length; } bytes = new Uint8Array(n); let o = 0; for (const c of all) { bytes.set(c, o); o += c.length; } }
      const r = await call('upload part', 'PUT', key, { partNumber: String(partNumber), uploadId }, { body: bytes });
      if (!r.ok) await fail('upload part', r);
      await r.body?.cancel().catch(() => {});
      return { partNumber, etag: r.headers.get('etag') ?? '' };
    },
    async complete(key, uploadId, parts) {
      checkKey(key);
      const xml = `<CompleteMultipartUpload>${parts.map((p) => `<Part><PartNumber>${p.partNumber}</PartNumber><ETag>${p.etag.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</ETag></Part>`).join('')}</CompleteMultipartUpload>`;
      const done = await call('complete multipart', 'POST', key, { uploadId }, { body: toBytes(xml), headers: { 'content-type': 'application/xml' } });
      const text = await done.text();
      if (!done.ok || /<Error>/.test(text)) throw new S3Error(done.status, 'complete multipart', text);
      return (await head(key)) ?? fail('complete multipart', done);
    },
    async abort(key, uploadId) { checkKey(key); await call('abort multipart', 'DELETE', key, { uploadId }).then((r) => r.body?.cancel()).catch(() => {}); },
  };

  return {
    kind: 's3', multipart, put, get, stream, head, delete: del,
    async list(prefix) { if (prefix) checkKey(prefix); return (await listPages(prefix)).objects; },
    async deletePrefix(prefix) {
      const dir = checkPrefix(prefix);
      const keys = (await listPages(`${dir}/`)).objects.map((o) => o.key);
      if (await head(dir)) keys.push(dir);
      await eachLimit(keys, 8, del);
      return keys.length;
    },
    async children(dir) {
      const d = dir ? `${checkPrefix(dir)}/` : '';
      const { objects, prefixes } = await listPages(d, '/');
      const names = new Set([...objects.map((o) => o.key.slice(d.length)), ...prefixes.map((p) => p.slice(d.length).replace(/\/$/, ''))]);
      return [...names].filter(Boolean).sort();
    },
  };
}
