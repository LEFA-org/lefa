// 로컬 디스크 저장소 (기본). 디스크 배치는 처음부터 같다: STORAGE_DIR 아래에 키 그대로 놓인다 — 이미 쌓인 파일이 그대로 읽힌다
import { createReadStream } from 'node:fs';
import { appendFile, cp, mkdir, open, readdir, rename, rm, stat, unlink } from 'node:fs/promises';
import { dirname, isAbsolute, join, normalize, resolve, sep } from 'node:path';
import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import { repoRoot } from '../repo-root';
import { checkKey, checkPrefix, chunksOf, clampRange, isValidKey, StorageNotFoundError, toBytes, type ByteRange, type PutOptions, type Storage, type StorageBody, type StorageHead, type StorageObject } from './types';

export const defaultStorageRoot = (env: Record<string, string | undefined> = process.env): string => {
  const dir = env.STORAGE_DIR ?? '.storage';
  return isAbsolute(dir) ? dir : resolve(repoRoot, dir);
};

// 올리는 중인 파일: 끝나면 이름을 바꿔 놓는다 (읽는 쪽이 반쯤 쓰인 파일을 보지 않게). 목록에는 보이지 않는다
const TMP = /\.part-[0-9a-f]{12}$/;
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
      if (TMP.test(e.name)) continue;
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

  return {
    kind: 'local', root,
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
      return (await readdir(p).catch(() => [] as string[])).filter((n) => !TMP.test(n)).sort();
    },
    async putDir(key, fromDir) {
      const p = pathOf(key);
      await rm(p, { recursive: true, force: true });
      await mkdir(dirname(p), { recursive: true });
      await cp(fromDir, p, { recursive: true });
    },
  };
}
