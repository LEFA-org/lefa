// 파일 저장소. 코드는 여기 함수들만 부른다 — 로컬 디스크인지 S3 호환 API인지 R2 바인딩인지는 설정이 정한다 (stores/*.ts가 같은 인터페이스를 구현).
//   기본(아무것도 안 정함)  로컬 디스크: STORAGE_DIR(기본 .storage) 아래에 키 그대로
//   STORAGE_DRIVER=s3        S3 호환 API: S3_ENDPOINT · S3_BUCKET · S3_ACCESS_KEY_ID · S3_SECRET_ACCESS_KEY (· S3_REGION 기본 auto · S3_SESSION_TOKEN)
//   Workers(R2 바인딩)       configureStorage(createR2Storage(env.BUCKET))를 요청을 받기 전에 부른다
// 로컬 경로가 꼭 필요한 곳(변환기 · zip 읽기)은 withLocalFile / withLocalDir — 로컬 디스크면 그 경로를 그대로, 원격이면 임시 폴더에 내려받아 쓰고 지운다.
import { checkKey, isNotFound, StorageNotFoundError, type ByteRange, type PutOptions, type Storage, type StorageBody, type StorageHead, type StorageObject } from './stores/types';
import { createS3Storage } from './stores/s3';

export * from './stores/types';
export { createS3Storage, S3Error, type S3Config } from './stores/s3';
export { createR2Storage, type R2BucketLike, type R2Config } from './stores/r2';

type Env = Record<string, string | undefined>;

/** 설정(환경 변수)에서 저장소를 만든다. R2 바인딩은 환경 변수로 만들 수 없다 — configureStorage로 넣는다 */
export async function storageFromEnv(env: Env = process.env): Promise<Storage> {
  const driver = (env.STORAGE_DRIVER ?? 'local').toLowerCase();
  if (driver === 's3') {
    const need = (k: string) => { const v = env[k]; if (!v) throw new Error(`STORAGE_DRIVER=s3 needs ${k}.`); return v; };
    return createS3Storage({ endpoint: need('S3_ENDPOINT'), bucket: need('S3_BUCKET'), accessKeyId: need('S3_ACCESS_KEY_ID'), secretAccessKey: need('S3_SECRET_ACCESS_KEY'), region: env.S3_REGION || 'auto', sessionToken: env.S3_SESSION_TOKEN || undefined });
  }
  if (driver !== 'local') throw new Error(`Unknown STORAGE_DRIVER "${env.STORAGE_DRIVER}". Use local or s3 (an R2 binding is set with configureStorage).`);
  const { createLocalStorage, defaultStorageRoot } = await import('./stores/local');
  return createLocalStorage(defaultStorageRoot(env));
}

let current: Promise<Storage> | null = null;
/** 켜 둘 저장소를 직접 정한다 (Workers의 R2 바인딩 · 시험). null이면 다음에 설정에서 다시 고른다 */
export function configureStorage(s: Storage | null): void { current = s ? Promise.resolve(s) : null; }
export function getStorage(): Promise<Storage> {
  if (!current) { const p = storageFromEnv(); current = p; p.catch(() => { if (current === p) current = null; }); }
  return current;
}

// ── 함수 모양 (예전 storage.ts와 같은 이름 — 부르는 쪽은 어느 구현인지 모른다)
export const put = async (key: string, body: StorageBody, opts?: PutOptions): Promise<void> => (await getStorage()).put(key, body, opts);
/** 통째로(또는 범위만) 바이트로. 없으면 StorageNotFoundError */
export const read = async (key: string, range?: ByteRange): Promise<Uint8Array> => (await getStorage()).get(key, range);
export const readText = async (key: string): Promise<string> => new TextDecoder().decode(await read(key));
export const readJson = async <T = unknown>(key: string): Promise<T> => JSON.parse(await readText(key)) as T;
/** 크기(바이트). 없으면 null */
export const exists = async (key: string): Promise<number | null> => (await head(key))?.size ?? null;
/** 크기 · 바뀐 표시(etag) · 바뀐 때. 없으면 null */
export const head = async (key: string): Promise<StorageHead | null> => (await getStorage()).head(key);
/** range: 바이트 start ~ end (끝 포함) — 동영상 이어 보기 (HTTP Range). 웹 표준 ReadableStream이라 Response에 그대로 넣는다 */
export const stream = async (key: string, range?: ByteRange): Promise<ReadableStream<Uint8Array>> => (await getStorage()).stream(key, range);
/** 파일 하나, 또는 폴더째(키 자신과 `<키>/` 아래 전부) 지운다. 없어도 오류 없음 */
export const remove = async (key: string): Promise<void> => { await (await getStorage()).deletePrefix(key); };
export const removeObject = async (key: string): Promise<void> => (await getStorage()).delete(key);
/** 끝에 덧붙인다 (개발용 메일 로그 같은 것). 로컬 디스크는 그대로 덧붙이고, 다른 구현은 읽고 다시 쓴다 — 같은 프로세스 안에서는 차례대로 */
let appending: Promise<unknown> = Promise.resolve();
export async function append(key: string, text: string): Promise<void> {
  const s = await getStorage();
  if (s.append) return s.append(key, text);
  const run = appending.then(async () => { const old = await s.get(key).then((b) => new TextDecoder().decode(b), (e) => { if (isNotFound(e)) return ''; throw e; }); await s.put(key, old + text); });
  appending = run.catch(() => {});
  return run;
}
/** 폴더 바로 아래 이름들 (없으면 빈 목록) */
export const children = async (key: string): Promise<string[]> => (await getStorage()).children(key);
export const list = async (prefix: string): Promise<StorageObject[]> => (await getStorage()).list(prefix);

/** 디렉터리 하나를 통째로 키 아래로 옮긴다 (그 키 아래 있던 것은 먼저 지운다) */
export async function putDir(key: string, from: string): Promise<void> {
  const s = await getStorage();
  if (s.putDir) return s.putDir(key, from);
  checkKey(key);
  const [{ readdir }, { createReadStream }, { join }, { Readable }] = await Promise.all([import('node:fs/promises'), import('node:fs'), import('node:path'), import('node:stream')]);
  await s.deletePrefix(key);
  const walk = async (dir: string, rel: string): Promise<void> => {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) await walk(join(dir, e.name), r);
      else if (e.isFile()) await s.put(`${key}/${r}`, Readable.toWeb(createReadStream(join(dir, e.name))) as ReadableStream<Uint8Array>);
    }
  };
  await walk(from, '');
}

/** 공개 미디어 주소 (권한이 필요한 3D 패키지는 /api/revisions/... 로 나간다) */
export const mediaUrl = (key: string) => `/files/${key}`;

// ── 로컬 경로가 꼭 필요한 곳 (변환기 · zip)
// 임시 폴더 자리. node:os는 Workers 번들에 넣지 않는다 (os.tmpdir()와 같은 규칙)
const tmpRoot = () => process.env.TMPDIR || '/tmp';
/** 파일 하나를 로컬 경로로 쓴다. 로컬 디스크 저장소면 그 경로 그대로(복사 없음), 원격이면 임시 폴더에 내려받고 끝나면 지운다. 임시 파일은 원래 파일 이름을 지닌다 (확장자로 형식을 가리는 도구가 있다) */
export async function withLocalFile<T>(key: string, fn: (path: string) => Promise<T>): Promise<T> {
  const s = await getStorage();
  if (s.localPath) { const p = s.localPath(key); if (!(await s.head(key))) throw new StorageNotFoundError(key); return fn(p); }
  checkKey(key);
  const [{ mkdtemp, rm }, { join, basename }] = await Promise.all([import('node:fs/promises'), import('node:path')]);
  const tmp = await mkdtemp(join(tmpRoot(), 'lefa-file-'));
  try { const path = join(tmp, basename(key)); await download(s, key, path); return await fn(path); }
  finally { await rm(tmp, { recursive: true, force: true }); }
}
/** 폴더(키 접두사) 하나를 로컬 폴더로 쓴다 — withLocalFile의 폴더판. 없는 폴더면 비어 있는 폴더(로컬 디스크는 없는 경로 그대로) */
export async function withLocalDir<T>(prefix: string, fn: (dir: string) => Promise<T>): Promise<T> {
  const s = await getStorage();
  if (s.localPath) return fn(s.localPath(prefix));
  const dir = checkKey(prefix.replace(/\/+$/, ''));
  const [{ mkdtemp, mkdir, rm }, { join, dirname }] = await Promise.all([import('node:fs/promises'), import('node:path')]);
  const tmp = await mkdtemp(join(tmpRoot(), 'lefa-dir-'));
  try {
    const root = join(tmp, 'dir'); await mkdir(root);
    const objs = await s.list(`${dir}/`);
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(4, objs.length) }, async () => {
      while (i < objs.length) { const o = objs[i++]!; const to = join(root, o.key.slice(dir.length + 1)); await mkdir(dirname(to), { recursive: true }); await download(s, o.key, to); }
    }));
    return await fn(root);
  } finally { await rm(tmp, { recursive: true, force: true }); }
}
async function download(s: Storage, key: string, to: string): Promise<void> {
  const [{ createWriteStream }, { Readable }, { pipeline }] = await Promise.all([import('node:fs'), import('node:stream'), import('node:stream/promises')]);
  await pipeline(Readable.fromWeb(await s.stream(key) as import('node:stream/web').ReadableStream), createWriteStream(to));
}

export { isNotFound, StorageNotFoundError };
