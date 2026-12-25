// 로컬 디스크 저장소 (기본). 디스크 배치는 처음부터 같다: STORAGE_DIR 아래에 키 그대로 놓인다 — 이미 쌓인 파일이 그대로 읽힌다
import { createReadStream } from 'node:fs';
import { appendFile, cp, mkdir, open, readdir, readFile, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, normalize, resolve, sep } from 'node:path';
import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import { repoRoot } from '../repo-root';
import { checkKey, checkPrefix, chunksOf, clampRange, isValidKey, MULTIPART_MIN_PART, StorageNotFoundError, toBytes, type ByteRange, type MultipartApi, type MultipartPart, type PutOptions, type Storage, type StorageBody, type StorageHead, type StorageObject } from './types';

export const defaultStorageRoot = (env: Record<string, string | undefined> = process.env): string => {
  const dir = env.STORAGE_DIR ?? '.storage';
  return isAbsolute(dir) ? dir : resolve(repoRoot, dir);
};

// 올리는 중인 파일: 끝나면 이름을 바꿔 놓는다 (읽는 쪽이 반쯤 쓰인 파일을 보지 않게). 목록에는 보이지 않는다
const TMP = /\.part-[0-9a-f]{12}$/;
// 조각 올리기의 임시 폴더: STORAGE_DIR/.multipart/<id>/ (키 목록에는 보이지 않는다)
const MP_DIR = '.multipart';
const enoent = (e: unknown) => (e as NodeJS.ErrnoException)?.code === 'ENOENT' || (e as NodeJS.ErrnoException)?.code === 'ENOTDIR';

export function createLocalStorage(rootDir: string = defaultStorageRoot()): Storage & { readonly root: string; localPath(key: string): string } {
  const root = resolve(rootDir);
  const pathOf = (key: string): string => {
    checkKey(key);
    const p = normalize(join(root, key));
    if (!p.startsWith(root + sep)) throw new Error('storage key escapes the root');
    return p;
  };
  const headOf = (s: { size: number; mtimeMs: number }): StorageHead => ({ size: s.size, etag: `${s.size}-${s.mtimeMs}`, modified: s.mtimeMs });

  async function head(key: string): Promise<StorageHead | null> {
    if (!isValidKey(key)) return null;
    try { const s = await stat(pathOf(key)); return s.isFile() ? headOf(s) : null; } catch { return null; }
  }

  async function get(key: string, range?: ByteRange): Promise<Uint8Array> {
    const p = pathOf(key);
    let fh;
    try {
      fh = await open(p, 'r');
      const st = await fh.stat();
      if (!st.isFile()) throw new StorageNotFoundError(key);
      const r = range ? clampRange(range, st.size) : { start: 0, end: st.size - 1 };
      if (!r || st.size === 0) return new Uint8Array(0);
      const len = r.end - r.start + 1; const buf = new Uint8Array(len);
      let got = 0;
      while (got < len) { const { bytesRead } = await fh.read(buf, got, len - got, r.start + got); if (!bytesRead) break; got += bytesRead; }
      return got === len ? buf : buf.subarray(0, got);
    } catch (e) { if (enoent(e)) throw new StorageNotFoundError(key); throw e; } finally { await fh?.close().catch(() => {}); }
  }

  async function put(key: string, body: StorageBody, _opts?: PutOptions): Promise<void> {
    const p = pathOf(key);
    await mkdir(dirname(p), { recursive: true });
    const tmp = `${p}.part-${randomBytes(6).toString('hex')}`;
    let fh;
    try {
      fh = await open(tmp, 'w');
      if (body instanceof Uint8Array || typeof body === 'string') await fh.writeFile(toBytes(body));
      else for await (const c of chunksOf(body)) await fh.write(c);
      await fh.close(); fh = undefined;
      await rename(tmp, p);
    } catch (e) { await fh?.close().catch(() => {}); await unlink(tmp).catch(() => {}); throw e; }
  }

  async function stream(key: string, range?: ByteRange): Promise<ReadableStream<Uint8Array>> {
    const p = pathOf(key);
    const s = await stat(p).catch((e) => { if (enoent(e)) throw new StorageNotFoundError(key); throw e; });
    if (!s.isFile()) throw new StorageNotFoundError(key);
    const r = range ? clampRange(range, s.size) : null;
    if (range && !r) return new ReadableStream({ start: (c) => c.close() });
    if (!range && s.size === 0) return new ReadableStream({ start: (c) => c.close() });
    return Readable.toWeb(createReadStream(p, r ?? undefined)) as ReadableStream<Uint8Array>;
  }

  async function del(key: string): Promise<void> {
    try { await unlink(pathOf(key)); } catch (e) { const c = (e as NodeJS.ErrnoException).code; if (!enoent(e) && c !== 'EISDIR' && c !== 'EPERM') throw e; }
  }

  async function walk(dir: string, rel: string, startsWith: string, out: StorageObject[]): Promise<void> {
    const ents = await readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const e of ents) {
      if (TMP.test(e.name) || (!rel && e.name === MP_DIR)) continue;
      const key = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { if (key.startsWith(startsWith) || startsWith.startsWith(`${key}/`)) await walk(join(dir, e.name), key, startsWith, out); continue; }
      if (!e.isFile() || !key.startsWith(startsWith)) continue;
      const s = await stat(join(dir, e.name)).catch(() => null);
      if (s) out.push({ key, ...headOf(s) });
    }
  }

  async function list(prefix: string): Promise<StorageObject[]> {
    if (prefix) checkKey(prefix);
    const out: StorageObject[] = [];
    const cut = prefix.lastIndexOf('/');
    const dirPart = cut < 0 ? '' : prefix.slice(0, cut);
    await walk(dirPart ? pathOf(dirPart) : root, dirPart, prefix, out);
    return out.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  }

  // ── 조각 올리기: 조각을 임시 폴더에 두었다가 complete에서 이어 붙여 키 자리로 옮긴다 (R2와 같은 규칙을 미리 검사한다)
  const mpRoot = join(root, MP_DIR);
  const ID = /^[0-9a-f]{32}$/;
  const ETAG = /^\d+-[0-9a-f]{12}$/; // uploadPart가 만드는 모양 그대로만 — etag는 파일 이름이 되고 클라이언트를 거쳐 돌아온다
  async function mpDir(key: string, id: string): Promise<string> {
    checkKey(key);
    if (!ID.test(id)) throw new Error('multipart upload not found');
    const dir = join(mpRoot, id);
    const owner = await readFile(join(dir, 'key'), 'utf8').catch(() => null);
    if (owner !== key) throw new Error('multipart upload not found');
    return dir;
  }
  const multipart: MultipartApi = {
    async create(key) {
      checkKey(key);
      const id = randomBytes(16).toString('hex');
      await mkdir(join(mpRoot, id), { recursive: true });
      await writeFile(join(mpRoot, id, 'key'), key);
      return id;
    },
    async uploadPart(key, uploadId, partNumber, body): Promise<MultipartPart> {
      const dir = await mpDir(key, uploadId);
      if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > 10_000) throw new Error('part number must be 1..10000');
      const tmp = join(dir, `${partNumber}.tmp-${randomBytes(6).toString('hex')}`);
      let size = 0; let fh;
      try {
        fh = await open(tmp, 'w');
        if (body instanceof Uint8Array) { await fh.writeFile(body); size = body.length; }
        else for await (const c of chunksOf(body)) { await fh.write(c); size += c.length; }
        await fh.close(); fh = undefined;
        const etag = `${size}-${randomBytes(6).toString('hex')}`;
        for (const f of await readdir(dir)) if (f.startsWith(`${partNumber}.`) && !f.startsWith(`${partNumber}.tmp-`)) await unlink(join(dir, f)).catch(() => {}); // 같은 번호는 바뀐다
        await rename(tmp, join(dir, `${partNumber}.${etag}`));
        return { partNumber, etag };
      } catch (e) { await fh?.close().catch(() => {}); await unlink(tmp).catch(() => {}); throw e; }
    },
    async complete(key, uploadId, parts) {
      const dir = await mpDir(key, uploadId);
      if (!parts.length) throw new Error('multipart upload needs at least one part');
      const files = parts.map((p, i) => { if (p.partNumber !== i + 1) throw new Error('parts must be numbered 1..n in order'); if (!ETAG.test(p.etag)) throw new Error(`multipart part ${p.partNumber} is missing or changed`); return { ...p, path: join(dir, `${p.partNumber}.${p.etag}`) }; });
      const sizes: number[] = [];
      for (const f of files) { const st = await stat(f.path).catch(() => null); if (!st?.isFile()) throw new Error(`multipart part ${f.partNumber} is missing or changed`); sizes.push(st.size); }
      // 실제 R2처럼: 마지막 빼고 크기가 모두 같고 5MiB 이상
      for (const n of sizes.slice(0, -1)) if (n !== sizes[0] || n < MULTIPART_MIN_PART) throw new Error('all parts but the last must be the same size and at least 5MiB');
      const p = pathOf(key);
      await mkdir(dirname(p), { recursive: true });
      const tmp = `${p}.part-${randomBytes(6).toString('hex')}`;
      let out;
      try {
        out = await open(tmp, 'w');
        for (const f of files) { const src = await open(f.path, 'r'); try { for await (const c of src.createReadStream()) await out.write(c as Uint8Array); } finally { await src.close().catch(() => {}); } }
        await out.close(); out = undefined;
        await rename(tmp, p);
      } catch (e) { await out?.close().catch(() => {}); await unlink(tmp).catch(() => {}); throw e; }
      await rm(dir, { recursive: true, force: true });
      return (await head(key))!;
    },
    async abort(key, uploadId) { const dir = await mpDir(key, uploadId).catch(() => null); if (dir) await rm(dir, { recursive: true, force: true }); },
    async sweep(olderThanMs) {
      let n = 0;
      for (const id of await readdir(mpRoot).catch(() => [] as string[])) {
        const st = await stat(join(mpRoot, id)).catch(() => null);
        if (st && Date.now() - st.mtimeMs > olderThanMs) { await rm(join(mpRoot, id), { recursive: true, force: true }); n++; }
      }
      return n;
    },
  };

  return {
    kind: 'local', root, multipart,
    put, get, stream, head, delete: del, list,
    localPath: pathOf,
    async append(key, text) { const p = pathOf(key); await mkdir(dirname(p), { recursive: true }); await appendFile(p, text); },
    async deletePrefix(prefix) {
      const dir = checkPrefix(prefix);
      const n = (await list(`${dir}/`)).length + ((await head(dir)) ? 1 : 0);
      await rm(pathOf(dir), { recursive: true, force: true });
      return n;
    },
    async children(dir) {
      const p = dir ? pathOf(dir.replace(/\/+$/, '')) : root;
      return (await readdir(p).catch(() => [] as string[])).filter((n) => !TMP.test(n) && !(p === root && n === MP_DIR)).sort();
    },
    async putDir(key, fromDir) {
      const p = pathOf(key);
      await rm(p, { recursive: true, force: true });
      await mkdir(dirname(p), { recursive: true });
      await cp(fromDir, p, { recursive: true });
    },
  };
}
