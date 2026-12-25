// 파일 저장소의 경계. 로컬 디스크 · S3 호환 API · R2 바인딩이 같은 모양을 구현하고, 어느 것이 켜져 있는지는 설정(storage.ts)만 안다.
// 키는 '/'로 나뉜 경로(`media/<user>/<id>.jpg`)이고 DB에 그대로 적힌다. 모두 비동기이며 Node 전용 타입을 쓰지 않는다 (Workers에서도 도는 모양).

/** 바이트 범위 — 시작 · 끝 모두 포함 (HTTP Range와 같다). 끝이 파일 크기를 넘으면 파일 끝까지, 시작이 크기 이상이면 빈 결과 */
export type ByteRange = { start: number; end: number };

/** 올릴 내용. 스트림은 크기를 몰라도 된다 (R2 · S3는 조각 올리기로 받는다). Node의 Readable도 AsyncIterable이라 그대로 들어간다 */
export type StorageBody = Uint8Array | string | ReadableStream<Uint8Array> | AsyncIterable<Uint8Array>;

export type PutOptions = { contentType?: string };

/** 객체 하나의 정보. etag는 내용이 바뀌면 바뀌는 표시 — mtime 대신 캐시를 비교할 때 쓴다 (로컬은 `<크기>-<mtimeMs>`, 원격은 서버의 ETag). modified는 ms epoch */
export type StorageHead = { size: number; etag: string; modified: number };
export type StorageObject = StorageHead & { key: string };

/** 조각 올리기의 조각 최소 크기 (마지막 조각 빼고) — R2 · S3의 규칙 */
export const MULTIPART_MIN_PART = 5 * 1024 * 1024;

/** 조각 올리기의 조각 하나 (partNumber는 1부터, etag는 구현이 정한 표시 — complete에 그대로 돌려준다) */
export type MultipartPart = { partNumber: number; etag: string };

/**
 * 크기를 모르는 쪽(브라우저)이 조각으로 나눠 올리는 파일 하나. 상태는 저장소가 가진다(R2 · S3는 uploadId, 로컬은 임시 폴더) — 서버에 DB 행이 필요 없다.
 * 규칙은 R2와 같다: 마지막 빼고 조각 크기가 모두 같고, R2 · S3는 5MiB 이상 (로컬은 같은 규칙을 미리 검사해 Node에서도 같은 실수가 드러난다)
 */
export interface MultipartApi {
  /** 새 조각 올리기를 연다. 돌려주는 id는 그 업로드만의 것 */
  create(key: string, opts?: PutOptions): Promise<string>;
  /** 조각 하나를 올린다 (같은 번호를 다시 올리면 바뀐다). body는 바이트 또는 길이를 아는 스트림 */
  uploadPart(key: string, uploadId: string, partNumber: number, body: Uint8Array | ReadableStream<Uint8Array>): Promise<MultipartPart>;
  /** 조각을 이어 객체를 만든다. 조각이 빠지거나 크기가 맞지 않으면 던진다 */
  complete(key: string, uploadId: string, parts: MultipartPart[]): Promise<StorageHead>;
  /** 올린 조각을 버린다 (없어도 오류 없음) */
  abort(key: string, uploadId: string): Promise<void>;
  /** 오래 끝나지 않은 조각 올리기를 치운다 (로컬 디스크의 임시 폴더). R2는 버킷의 lifecycle 규칙이 하므로 없다. 치운 수를 돌려준다 */
  sweep?(olderThanMs: number): Promise<number>;
}

export interface Storage {
  readonly kind: 'local' | 's3' | 'r2' | (string & {});
  /** 올린다 (있으면 덮어쓴다). 부모 폴더는 알아서 만든다 */
  put(key: string, body: StorageBody, opts?: PutOptions): Promise<void>;
  /** 통째로(또는 범위만) 읽는다. 없으면 StorageNotFoundError */
  get(key: string, range?: ByteRange): Promise<Uint8Array>;
  /** 스트림으로 읽는다 (큰 파일 · 동영상 이어 보기). 없으면 StorageNotFoundError */
  stream(key: string, range?: ByteRange): Promise<ReadableStream<Uint8Array>>;
  /** 크기 · 바뀐 표시. 없거나 폴더면 null (잘못된 키도 null — 예전 exists와 같다) */
  head(key: string): Promise<StorageHead | null>;
  /** 객체 하나를 지운다 (없어도 오류 없음). 폴더째 지우려면 deletePrefix */
  delete(key: string): Promise<void>;
  /** 폴더처럼 지운다: 키 자신과 `<prefix>/` 아래 전부. 지운 객체 수를 돌려준다. 빈 접두사는 거절 */
  deletePrefix(prefix: string): Promise<number>;
  /** 문자열 접두사로 시작하는 모든 객체 (하위 폴더까지, 키 순서) */
  list(prefix: string): Promise<StorageObject[]>;
  /** 폴더 바로 아래 이름들 (파일 · 하위 폴더, 정렬, 없으면 빈 목록) */
  children(dir: string): Promise<string[]>;
  /** 디렉터리 하나를 통째로 키 아래로 올린다 (그 키 아래 있던 것은 먼저 지운다). 구현이 더 빠른 방법을 가지면 덮어쓴다 */
  putDir?(key: string, fromDir: string): Promise<void>;
  /** 끝에 덧붙인다 (로그용). 구현이 한 번에 안전하게 하는 방법이 있으면 둔다 — 없으면 storage.ts의 append가 읽고 다시 쓴다 */
  append?(key: string, text: string): Promise<void>;
  /** 조각 올리기 (큰 업로드 — 웹이 조각으로 보낸다). 모든 구현에 있다 */
  readonly multipart: MultipartApi;
  /** 로컬 디스크 구현만: 키가 놓인 실제 경로. 있으면 withLocalFile이 내려받지 않고 이 경로를 쓴다 */
  localPath?(key: string): string;
}

export class StorageNotFoundError extends Error {
  readonly code = 'ENOENT';
  constructor(readonly key: string) { super(`storage key not found: ${key}`); this.name = 'StorageNotFoundError'; }
}
export const isNotFound = (e: unknown): e is StorageNotFoundError => e instanceof StorageNotFoundError;

/** 모든 구현이 같은 키만 받게: 빈 키 · 앞의 '/' · '..' 조각 · NUL을 거절한다 (로컬 경로를 벗어나는 키를 막는 것과 같은 이유) */
export function checkKey(key: string): string {
  if (typeof key !== 'string' || !key || key.startsWith('/') || key.includes('\0') || key.split('/').some((s) => s === '..')) throw new Error('storage key escapes the root');
  return key;
}
export const isValidKey = (key: string): boolean => { try { checkKey(key); return true; } catch { return false; } };
/** 폴더 접두사 정규화: 끝의 '/'를 떼고 키처럼 검사한다 */
export function checkPrefix(prefix: string): string {
  return checkKey(prefix.replace(/\/+$/, ''));
}

export const toBytes = (b: Uint8Array | string): Uint8Array => (typeof b === 'string' ? new TextEncoder().encode(b) : b);

/** 어떤 본문이든 바이트 조각들로. ReadableStream은 reader로 읽는다 (Workers · Node 모두) */
export async function* chunksOf(body: Exclude<StorageBody, Uint8Array | string>): AsyncGenerator<Uint8Array> {
  if (typeof (body as ReadableStream<Uint8Array>).getReader === 'function') {
    const reader = (body as ReadableStream<Uint8Array>).getReader();
    try { for (;;) { const { done, value } = await reader.read(); if (done) return; if (value?.length) yield value; } } finally { reader.releaseLock(); }
  } else {
    for await (const c of body as AsyncIterable<Uint8Array>) if (c.length) yield c;
  }
}

/** 스트림을 정확히 partSize 바이트씩(마지막만 작게) 끊는다 — R2 · S3의 조각 올리기는 마지막 빼고 크기가 같고 최소 5MiB여야 한다 */
export async function* partsOf(body: Exclude<StorageBody, Uint8Array | string>, partSize: number): AsyncGenerator<Uint8Array> {
  let buf = new Uint8Array(partSize); let n = 0;
  for await (const c of chunksOf(body)) {
    let off = 0;
    while (off < c.length) {
      const take = Math.min(partSize - n, c.length - off);
      buf.set(c.subarray(off, off + take), n); n += take; off += take;
      if (n === partSize) { yield buf; buf = new Uint8Array(partSize); n = 0; }
    }
  }
  if (n > 0) yield buf.subarray(0, n);
}

/** 바이트 배열 한 덩이를 스트림으로 */
export function streamOf(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream({ start(c) { if (bytes.length) c.enqueue(bytes); c.close(); } });
}

/** 범위를 파일 크기에 맞춰 자른다. 빈 범위면 null */
export function clampRange(range: ByteRange, size: number): ByteRange | null {
  if (!(range.start >= 0) || range.end < range.start || range.start >= size) return null;
  return { start: range.start, end: Math.min(range.end, size - 1) };
}

/** 동시에 limit개씩 */
export async function eachLimit<T>(items: readonly T[], limit: number, fn: (t: T) => Promise<void>): Promise<void> {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => { while (i < items.length) await fn(items[i++]!); }));
}
