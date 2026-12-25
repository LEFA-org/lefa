// 파일 저장소 계약: 같은 시험을 로컬 디스크 · S3 호환 API(프로세스 안 가짜) · R2 바인딩(메모리 가짜)에 똑같이 돌린다.
// 이 시험을 통과하면 부르는 쪽은 어느 구현이 켜졌는지 몰라도 된다.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { configureStorage, createR2Storage, createS3Storage, exists, head, isNotFound, list, put, putDir, read, readJson, readText, remove, storageFromEnv, stream, withLocalDir, withLocalFile, children, type Storage } from '../src/storage';
import { createLocalStorage } from '../src/stores/local';
import { createFakeR2Bucket, createFakeS3 } from '../src/stores/fakes';

type Rig = { name: string; make: () => { storage: Storage; cleanup?: () => void; /** 구현이 조각 올리기를 몇 번 했나 (없으면 null) */ multipart?: () => number } };

const tmpRoots: string[] = [];
const RIGS: Rig[] = [
  { name: 'local disk', make: () => { const dir = mkdtempSync(join(tmpdir(), 'lefa-store-')); tmpRoots.push(dir); return { storage: createLocalStorage(dir), cleanup: () => rmSync(dir, { recursive: true, force: true }) }; } },
  { name: 'S3 API (in-process fake)', make: () => { const s3 = createFakeS3(); return { storage: createS3Storage({ endpoint: 'http://s3.fake', bucket: s3.bucket, accessKeyId: 'AKIAFAKE', secretAccessKey: 'secret', fetch: s3.fetch }), multipart: () => s3.calls.multipartUploads }; } },
  { name: 'R2 binding (in-memory fake)', make: () => { const b = createFakeR2Bucket(); return { storage: createR2Storage(b), multipart: () => b.calls.multipartUploads }; } },
];
afterAll(() => { for (const d of tmpRoots) rmSync(d, { recursive: true, force: true }); });

const enc = (s: string) => new TextEncoder().encode(s);
const dec = (b: Uint8Array) => new TextDecoder().decode(b);
async function drain(s: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const parts: Uint8Array[] = []; const r = s.getReader();
  for (;;) { const { done, value } = await r.read(); if (done) break; parts.push(value); }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
const chunked = (bytes: Uint8Array, size: number): ReadableStream<Uint8Array> => {
  let i = 0; return new ReadableStream({ pull(c) { if (i >= bytes.length) { c.close(); return; } c.enqueue(bytes.slice(i, i + size)); i += size; } });
};
const rand = (n: number) => { const b = new Uint8Array(n); let x = 12345; for (let i = 0; i < n; i++) { x = (Math.imul(x, 1103515245) + 12345) >>> 0; b[i] = x >>> 24; } return b; };

describe.each(RIGS)('storage contract — $name', ({ make }) => {
  let s: Storage; let cleanup: (() => void) | undefined; let multipart: (() => number) | undefined;
  beforeEach(() => { ({ storage: s, cleanup, multipart } = make()); });
  afterEach(() => cleanup?.());

  it('puts and gets bytes and strings, overwriting what was there', async () => {
    await s.put('a/b/c.txt', enc('hello'));
    expect(dec(await s.get('a/b/c.txt'))).toBe('hello');
    await s.put('a/b/c.txt', 'hello again', { contentType: 'text/plain' });
    expect(dec(await s.get('a/b/c.txt'))).toBe('hello again');
    await s.put('empty.bin', new Uint8Array(0));
    expect((await s.get('empty.bin')).length).toBe(0);
    expect(await s.head('empty.bin')).toMatchObject({ size: 0 });
  });

  it('keeps its own copy of what was put (a Node Buffer reused afterwards must not change the stored bytes)', async () => {
    const b = Buffer.from('abcdef'); await s.put('copy/a.txt', b); b.fill(0x7a);
    expect(dec(await s.get('copy/a.txt'))).toBe('abcdef');
    const got = await s.get('copy/a.txt'); got.fill(0x7a); // 읽은 것을 바꿔도 저장된 것은 그대로
    expect(dec(await s.get('copy/a.txt'))).toBe('abcdef');
  });

  it('puts a stream (any chunking), including one that ends empty', async () => {
    const bytes = rand(100_000);
    await s.put('s/one.bin', chunked(bytes, 7_777));
    expect(await s.get('s/one.bin')).toEqual(bytes);
    await s.put('s/empty.bin', chunked(new Uint8Array(0), 10));
    expect((await s.get('s/empty.bin')).length).toBe(0);
    // Node의 Readable처럼 AsyncIterable만 있어도 된다
    await s.put('s/iter.bin', (async function* () { yield enc('ab'); yield enc('cd'); })());
    expect(dec(await s.get('s/iter.bin'))).toBe('abcd');
  });

  it('puts a large stream of unknown size (multipart where the backend needs it) and reads it back identically', async () => {
    const bytes = rand(11 * 1024 * 1024 + 123);
    const before = multipart?.() ?? 0;
    await s.put('big/video.mp4', chunked(bytes, 1024 * 1024 + 17));
    if (multipart) expect(multipart() - before).toBe(1);
    const got = await s.get('big/video.mp4');
    expect(got.length).toBe(bytes.length);
    expect(Buffer.compare(Buffer.from(got), Buffer.from(bytes))).toBe(0);
    expect((await s.head('big/video.mp4'))!.size).toBe(bytes.length);
  }, 30_000);

  it('a stream that fails midway leaves nothing behind', async () => {
    const bytes = rand(6 * 1024 * 1024);
    let sent = 0;
    const bad = new ReadableStream<Uint8Array>({ pull(c) { if (sent >= bytes.length) { c.error(new Error('connection dropped')); return; } c.enqueue(bytes.slice(sent, sent + 1024 * 1024)); sent += 1024 * 1024; } });
    await expect(s.put('broken/x.zip', bad)).rejects.toThrow('connection dropped');
    expect(await s.head('broken/x.zip')).toBeNull();
    expect(await s.list('broken/')).toEqual([]);
  });

  it('reports missing objects the same way everywhere', async () => {
    await expect(s.get('nope.txt')).rejects.toSatisfy(isNotFound);
    await expect(s.stream('nope.txt')).rejects.toSatisfy(isNotFound);
    await expect(s.get('nope.txt', { start: 0, end: 5 })).rejects.toSatisfy(isNotFound);
    expect(await s.head('nope.txt')).toBeNull();
    await expect(s.delete('nope.txt')).resolves.toBeUndefined();
    expect(await s.deletePrefix('nope')).toBe(0);
    expect(await s.list('nope/')).toEqual([]);
    expect(await s.children('nope')).toEqual([]);
  });

  it('reads byte ranges (inclusive ends, clamped, empty past the end)', async () => {
    const text = '0123456789'; await s.put('r/ten.txt', enc(text));
    expect(dec(await s.get('r/ten.txt', { start: 2, end: 4 }))).toBe('234');
    expect(dec(await s.get('r/ten.txt', { start: 0, end: 0 }))).toBe('0');
    expect(dec(await s.get('r/ten.txt', { start: 7, end: 999 }))).toBe('789');
    expect((await s.get('r/ten.txt', { start: 10, end: 20 })).length).toBe(0);
    expect(dec(await drain(await s.stream('r/ten.txt', { start: 3, end: 5 })))).toBe('345');
    expect(dec(await drain(await s.stream('r/ten.txt', { start: 8, end: 99 })))).toBe('89');
    expect((await drain(await s.stream('r/ten.txt', { start: 50, end: 60 }))).length).toBe(0);
    expect(dec(await drain(await s.stream('r/ten.txt')))).toBe(text);
  });

  it('streams a large file without changing a byte', async () => {
    const bytes = rand(3 * 1024 * 1024 + 5); await s.put('st/large.bin', bytes);
    expect(Buffer.compare(Buffer.from(await drain(await s.stream('st/large.bin'))), Buffer.from(bytes))).toBe(0);
  });

  it('head gives size, a change marker that moves when the content does, and a modified time', async () => {
    const t0 = Date.now() - 5_000;
    await s.put('h/f.json', enc('{"a":1}'));
    const h1 = (await s.head('h/f.json'))!;
    expect(h1.size).toBe(7); expect(h1.etag).toBeTruthy(); expect(h1.modified).toBeGreaterThan(t0);
    expect((await s.head('h/f.json'))!.etag).toBe(h1.etag); // 안 바뀌면 그대로
    await new Promise((r) => setTimeout(r, 15));
    await s.put('h/f.json', enc('{"a":2}')); // 같은 크기, 다른 내용
    expect((await s.head('h/f.json'))!.etag).not.toBe(h1.etag);
  });

  it('head is null for a folder', async () => {
    await s.put('dir/inside.txt', enc('x'));
    expect(await s.head('dir')).toBeNull();
    expect(await s.head('dir/')).toBeNull();
  });

  it('lists recursively by string prefix, sorted, across pages, with awkward key characters', async () => {
    const keys = ['media/u1/a.jpg', 'media/u1/b.jpg', 'media/u2/c.mp4', 'media/ab/x', 'media/abc/y/z/deep.bin', 'sources/p/한글 파일 (1).ldr', 'sources/p/a+b&c%20#d?e.mpd', 'sources/p/q=1;r,s.io', 'other.txt'];
    for (const k of keys) await s.put(k, enc(k));
    expect((await s.list('')).map((o) => o.key)).toEqual([...keys].sort());
    expect((await s.list('media/')).map((o) => o.key)).toEqual(['media/ab/x', 'media/abc/y/z/deep.bin', 'media/u1/a.jpg', 'media/u1/b.jpg', 'media/u2/c.mp4']);
    expect((await s.list('media/u1/')).map((o) => o.key)).toEqual(['media/u1/a.jpg', 'media/u1/b.jpg']);
    expect((await s.list('media/ab')).map((o) => o.key)).toEqual(['media/ab/x', 'media/abc/y/z/deep.bin']); // 접두사는 글자 그대로
    expect((await s.list('sources/p/')).map((o) => o.key)).toEqual(['sources/p/a+b&c%20#d?e.mpd', 'sources/p/q=1;r,s.io', 'sources/p/한글 파일 (1).ldr']);
    const one = (await s.list('media/u2/'))[0]!; expect(one).toMatchObject({ key: 'media/u2/c.mp4', size: 'media/u2/c.mp4'.length });
    expect(dec(await s.get('sources/p/한글 파일 (1).ldr'))).toBe('sources/p/한글 파일 (1).ldr');
    expect(dec(await s.get('sources/p/a+b&c%20#d?e.mpd'))).toBe('sources/p/a+b&c%20#d?e.mpd');
  });

  it('lists the names right under a folder (files and subfolders)', async () => {
    for (const k of ['imports/id1/archive-1.zip', 'imports/id1/x/y.bin', 'imports/id2/a.zip', 'imports-old/z', 'top.txt']) await s.put(k, enc('x'));
    expect(await s.children('imports')).toEqual(['id1', 'id2']);
    expect(await s.children('imports/')).toEqual(['id1', 'id2']);
    expect(await s.children('imports/id1')).toEqual(['archive-1.zip', 'x']);
    expect(await s.children('')).toEqual(['imports', 'imports-old', 'top.txt']);
  });

  it('deletes one object, or a folder (the key itself and everything under key/ — not a sibling that shares the prefix)', async () => {
    for (const k of ['sources/p1/v1/model.ldr', 'sources/p1/v2/model.ldr', 'sources/p10/v1/model.ldr', 'sources/solo', 'solo.txt']) await s.put(k, enc('x'));
    await s.delete('solo.txt'); expect(await s.head('solo.txt')).toBeNull();
    await s.delete('sources/p1'); // 폴더 이름으로는 객체 하나만 지운다 — 아래 것은 그대로
    expect((await s.list('sources/p1/')).length).toBe(2);
    expect(await s.deletePrefix('sources/p1/')).toBe(2); // 끝의 '/'는 있어도 없어도 같다
    expect((await s.list('sources/')).map((o) => o.key)).toEqual(['sources/p10/v1/model.ldr', 'sources/solo']);
    expect(await s.deletePrefix('sources/solo')).toBe(1); // 파일 키도 같은 함수로
    expect((await s.list('sources/')).map((o) => o.key)).toEqual(['sources/p10/v1/model.ldr']);
    await expect(s.deletePrefix('')).rejects.toThrow();
    await expect(s.deletePrefix('/')).rejects.toThrow();
    expect(await s.head('sources/p10/v1/model.ldr')).not.toBeNull();
  });

  it('deletes more objects than one listing page holds', async () => {
    for (let i = 0; i < 11; i++) await s.put(`bulk/${i}.txt`, enc(String(i)));
    expect(await s.deletePrefix('bulk')).toBe(11);
    expect(await s.list('bulk/')).toEqual([]);
  });

  it('refuses keys that would leave the root', async () => {
    const bad = ['../escape.txt', 'a/../../escape.txt', 'a/..', '..', '/abs/path.txt', '', 'a\0b'];
    for (const k of bad) {
      await expect(s.put(k, enc('x')), `put ${JSON.stringify(k)}`).rejects.toThrow('escapes the root');
      await expect(s.get(k), `get ${JSON.stringify(k)}`).rejects.toThrow('escapes the root');
      await expect(s.stream(k), `stream ${JSON.stringify(k)}`).rejects.toThrow('escapes the root');
      await expect(s.delete(k), `delete ${JSON.stringify(k)}`).rejects.toThrow('escapes the root');
      await expect(s.deletePrefix(k), `deletePrefix ${JSON.stringify(k)}`).rejects.toThrow();
      expect(await s.head(k), `head ${JSON.stringify(k)}`).toBeNull(); // 예전 exists와 같다: 없는 파일
    }
    await expect(s.list('../')).rejects.toThrow('escapes the root');
  });
});

describe('local disk specifics', () => {
  let dir: string; let s: ReturnType<typeof createLocalStorage>;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'lefa-local-')); s = createLocalStorage(dir); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('keeps the on-disk layout: a key is a path under the root, so files written by older code are read as they are', async () => {
    mkdirSync(join(dir, 'media/u1'), { recursive: true }); writeFileSync(join(dir, 'media/u1/old.jpg'), 'old bytes');
    expect(dec(await s.get('media/u1/old.jpg'))).toBe('old bytes');
    await s.put('media/u1/new.jpg', enc('new')); expect(readFileSync(join(dir, 'media/u1/new.jpg'), 'utf8')).toBe('new');
    expect((await s.list('media/')).map((o) => o.key)).toEqual(['media/u1/new.jpg', 'media/u1/old.jpg']);
    expect(s.localPath!('media/u1/new.jpg')).toBe(join(dir, 'media/u1/new.jpg'));
    expect(() => s.localPath!('../x')).toThrow('escapes the root');
  });

  it('the change marker follows the file (size and mtime)', async () => {
    await s.put('k', enc('aa')); const a = (await s.head('k'))!;
    expect(a.etag).toBe(`2-${statSync(join(dir, 'k')).mtimeMs}`);
  });

  it('never shows a half-written upload, and a failed upload leaves no temp file', async () => {
    await s.put('x/ok.txt', enc('ok'));
    const bad = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(enc('part')); c.error(new Error('boom')); } });
    await expect(s.put('x/half.txt', bad)).rejects.toThrow('boom');
    expect(await s.children('x')).toEqual(['ok.txt']);
    expect(existsSync(join(dir, 'x/half.txt'))).toBe(false);
  });

  it('putDir replaces a folder with the contents of a local directory', async () => {
    const from = mkdtempSync(join(tmpdir(), 'lefa-from-')); mkdirSync(join(from, 'sub')); writeFileSync(join(from, 'a.json'), '{}'); writeFileSync(join(from, 'sub/b.glb'), 'glb');
    await s.put('packages/p/old.json', enc('old')); await s.putDir!('packages/p', from);
    expect((await s.list('packages/')).map((o) => o.key)).toEqual(['packages/p/a.json', 'packages/p/sub/b.glb']);
    rmSync(from, { recursive: true, force: true });
  });
});

describe('S3 specifics', () => {
  const make = () => { const s3 = createFakeS3(); return { s3, s: createS3Storage({ endpoint: 'http://s3.fake/', bucket: s3.bucket, accessKeyId: 'AK', secretAccessKey: 'SK', region: 'auto', fetch: s3.fetch }) }; };

  it('signs every request (the fake refuses unsigned ones)', async () => {
    const { s3, s } = make(); await s.put('a', enc('x'));
    const bare = await s3.fetch(new Request(`http://s3.fake/${s3.bucket}/a`));
    expect(bare.status).toBe(403);
    expect(s3.calls.requests).toBeGreaterThan(1);
  });

  it('retries a transient 503 twice, then gives up with the status', async () => {
    const { s3, s } = make(); await s.put('a', enc('x'));
    s3.calls.failNext = 2; expect(dec(await s.get('a'))).toBe('x');
    s3.calls.failNext = 3; await expect(s.get('a')).rejects.toThrow('503');
  });

  it('a failed multipart upload is aborted on the server', async () => {
    const { s3, s } = make();
    const bytes = rand(6 * 1024 * 1024); let sent = 0;
    const bad = new ReadableStream<Uint8Array>({ pull(c) { if (sent >= 12 * 1024 * 1024) { c.error(new Error('dropped')); return; } c.enqueue(bytes.slice(0, 1024 * 1024)); sent += 1024 * 1024; } });
    await expect(s.put('big.zip', bad)).rejects.toThrow('dropped');
    expect(s3.objects.size).toBe(0);
  });

  it('works path-style on a bucket name with an endpoint prefix and a trailing slash', async () => {
    const { s } = make(); await s.put('k/ü ñ.txt', enc('x')); expect(await s.list('k/')).toHaveLength(1);
  });
});

describe('R2 specifics', () => {
  it('uploads parts of equal size (R2 rejects uneven parts) and a small stream in one put', async () => {
    const b = createFakeR2Bucket(); const s = createR2Storage(b);
    await s.put('small', chunked(rand(1000), 100)); expect(b.calls.multipartUploads).toBe(0);
    await s.put('large', chunked(rand(17 * 1024 * 1024), 3_000_000)); expect(b.calls.multipartUploads).toBe(1);
    expect((await s.head('large'))!.size).toBe(17 * 1024 * 1024);
  }, 30_000);

  it('deletes a folder in batches of at most 1000 keys', async () => {
    const b = createFakeR2Bucket(); const s = createR2Storage(b);
    for (let i = 0; i < 1100; i++) b.objects.set(`many/${i}`, { bytes: new Uint8Array(1), etag: 'e', uploaded: new Date() });
    expect(await s.deletePrefix('many')).toBe(1100); expect(b.objects.size).toBe(0);
  });
});

// ── 설정으로 고르기와 함수 모양(storage.ts)
describe('the active storage is chosen by configuration, and the rest of the code only uses the functions', () => {
  afterEach(() => configureStorage(null));

  it('picks the driver from the environment', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lefa-env-'));
    try {
      const local = await storageFromEnv({ STORAGE_DIR: dir }); expect(local.kind).toBe('local');
      await local.put('k', enc('v')); expect(readFileSync(join(dir, 'k'), 'utf8')).toBe('v');
      expect((await storageFromEnv({ STORAGE_DIR: dir, STORAGE_DRIVER: 'local' })).kind).toBe('local');
      await expect(storageFromEnv({ STORAGE_DRIVER: 's3' })).rejects.toThrow('S3_ENDPOINT');
      expect((await storageFromEnv({ STORAGE_DRIVER: 's3', S3_ENDPOINT: 'https://x', S3_BUCKET: 'b', S3_ACCESS_KEY_ID: 'a', S3_SECRET_ACCESS_KEY: 's' })).kind).toBe('s3');
      await expect(storageFromEnv({ STORAGE_DRIVER: 'ftp' })).rejects.toThrow('Unknown STORAGE_DRIVER');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  describe.each(RIGS)('functions over $name', ({ make }) => {
    let cleanup: (() => void) | undefined;
    beforeEach(() => { const r = make(); cleanup = r.cleanup; configureStorage(r.storage); });
    afterEach(() => cleanup?.());

    it('put / read / readText / readJson / exists / head / stream / remove / children / list', async () => {
      await put('pkg/parts.json', '{"n":1}');
      expect(await readText('pkg/parts.json')).toBe('{"n":1}');
      expect(await readJson('pkg/parts.json')).toEqual({ n: 1 });
      expect(await exists('pkg/parts.json')).toBe(7); expect(await exists('pkg/none')).toBeNull();
      expect((await head('pkg/parts.json'))!.etag).toBeTruthy();
      expect(dec(await drain(await stream('pkg/parts.json', { start: 1, end: 3 })))).toBe('"n"');
      expect(dec(await read('pkg/parts.json', { start: 5, end: 5 }))).toBe('1');
      expect(await children('pkg')).toEqual(['parts.json']); expect((await list('pkg/')).length).toBe(1);
      await remove('pkg'); expect(await exists('pkg/parts.json')).toBeNull();
      await expect(read('pkg/parts.json')).rejects.toSatisfy(isNotFound);
    });

    it('putDir uploads a local folder and replaces what the key held', async () => {
      const from = mkdtempSync(join(tmpdir(), 'lefa-pd-')); mkdirSync(join(from, 'sub')); writeFileSync(join(from, 'manifest.json'), '{"m":1}'); writeFileSync(join(from, 'sub/model.glb'), 'glb');
      try {
        await put('packages/p/stale.json', '{}');
        await putDir('packages/p', from);
        expect((await list('packages/')).map((o) => o.key)).toEqual(['packages/p/manifest.json', 'packages/p/sub/model.glb']);
      } finally { rmSync(from, { recursive: true, force: true }); }
    });

    it('withLocalFile gives a real file with the original name; remote copies are removed afterwards, local files stay', async () => {
      await put('sources/p/v1/house.mpd', 'file body');
      let seen = '';
      const out = await withLocalFile('sources/p/v1/house.mpd', async (path) => { seen = path; expect(readFileSync(path, 'utf8')).toBe('file body'); expect(path.endsWith('/house.mpd')).toBe(true); return 42; });
      expect(out).toBe(42);
      const isLocal = (await import('../src/storage')).getStorage().then((x) => x.kind === 'local');
      expect(existsSync(seen)).toBe(await isLocal);
      await expect(withLocalFile('sources/p/v1/missing.mpd', async () => 1)).rejects.toThrow();
    });

    it('withLocalDir gives a folder with the same layout; a missing folder is just empty', async () => {
      await put('packages/p/manifest.json', '{}'); await put('packages/p/sub/deep/a.bin', 'a'); await put('packages/p2/other.json', '{}');
      let seen = '';
      await withLocalDir('packages/p', async (dir) => {
        seen = dir;
        expect(readFileSync(join(dir, 'manifest.json'), 'utf8')).toBe('{}'); expect(readFileSync(join(dir, 'sub/deep/a.bin'), 'utf8')).toBe('a');
        expect(existsSync(join(dir, 'other.json'))).toBe(false); expect(existsSync(dirname(join(dir, 'x')))).toBe(true);
      });
      const isLocal = await (await import('../src/storage')).getStorage().then((x) => x.kind === 'local');
      expect(existsSync(seen)).toBe(isLocal);
      if (!isLocal) await withLocalDir('packages/none', async (dir) => { expect(existsSync(dir)).toBe(true); });
    });
  });
});

// ── 조각 올리기 (웹의 큰 업로드): 같은 시험을 세 구현에 — 요청이 달라도 uploadId만으로 이어 가고, 규칙은 R2와 같다
describe.each(RIGS)('multipart uploads — $name', ({ make }) => {
  let s: Storage; let cleanup: (() => void) | undefined;
  beforeEach(() => { ({ storage: s, cleanup } = make()); });
  afterEach(() => cleanup?.());
  const MiB = 1024 * 1024;

  it('assembles parts uploaded out of order and by separate calls into one object', async () => {
    const bytes = rand(11 * MiB + 123); // 5MiB 조각 2개 + 꼬리
    const key = 'uploads/u1/file.bin';
    const id = await s.multipart.create(key, { contentType: 'application/octet-stream' });
    const p3 = await s.multipart.uploadPart(key, id, 3, bytes.slice(10 * MiB));
    const p1 = await s.multipart.uploadPart(key, id, 1, bytes.slice(0, 5 * MiB));
    const p2 = await s.multipart.uploadPart(key, id, 2, chunked(bytes.slice(5 * MiB, 10 * MiB), 64 * 1024)); // 스트림 조각
    expect(await s.head(key)).toBeNull(); // 끝내기 전에는 객체가 보이지 않는다
    const h = await s.multipart.complete(key, id, [p1, p2, p3]);
    expect(h.size).toBe(bytes.length);
    expect(await s.get(key)).toEqual(bytes);
  });

  it('a re-uploaded part number replaces the old one (retry after a dropped connection)', async () => {
    const key = 'uploads/u1/retry.bin'; const a = rand(5 * MiB); const tail = rand(10);
    const id = await s.multipart.create(key);
    await s.multipart.uploadPart(key, id, 1, rand(5 * MiB));
    const again = await s.multipart.uploadPart(key, id, 1, a);
    const last = await s.multipart.uploadPart(key, id, 2, tail);
    await s.multipart.complete(key, id, [again, last]);
    const got = await s.get(key);
    expect(got.length).toBe(5 * MiB + 10);
    expect(got.slice(0, 5 * MiB)).toEqual(a);
  });

  it('refuses parts that break the rules (small non-last part, unequal sizes, missing part, wrong key)', async () => {
    const key = 'uploads/u1/bad.bin';
    const id = await s.multipart.create(key);
    const small = await s.multipart.uploadPart(key, id, 1, rand(1000));
    const big = await s.multipart.uploadPart(key, id, 2, rand(5 * MiB));
    await expect(s.multipart.complete(key, id, [small, big])).rejects.toThrow(); // 마지막 아닌 조각이 작다
    await expect(s.multipart.complete(key, id, [big, { partNumber: 2, etag: 'nope' }])).rejects.toThrow(); // 없는 조각
    await expect(s.multipart.complete('uploads/u1/other.bin', id, [big])).rejects.toThrow(); // 다른 키로는 이어 쓸 수 없다
    expect(await s.head(key)).toBeNull();
    await s.multipart.abort(key, id);
    await s.multipart.abort(key, id); // 두 번 지워도 오류 없음
    expect(await s.head(key)).toBeNull();
  });

  it('does not show unfinished uploads in listings, and leaves no object after abort', async () => {
    const key = 'uploads/u2/x.bin'; const id = await s.multipart.create(key);
    await s.multipart.uploadPart(key, id, 1, rand(5 * MiB));
    expect((await s.list('')).map((o) => o.key)).toEqual([]);
    expect(await s.children('')).not.toContain('.multipart');
    await s.multipart.abort(key, id);
    expect(await s.head(key)).toBeNull();
  });
});

describe('local multipart sweep', () => {
  it('removes unfinished uploads older than the age and keeps newer ones', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lefa-store-')); tmpRoots.push(dir);
    const s = createLocalStorage(dir);
    const old = await s.multipart.create('uploads/u/old.bin'); const fresh = await s.multipart.create('uploads/u/new.bin');
    const { utimesSync } = await import('node:fs');
    utimesSync(join(dir, '.multipart', old), new Date(Date.now() - 3 * 3600_000), new Date(Date.now() - 3 * 3600_000));
    expect(await s.multipart.sweep!(3600_000)).toBe(1);
    await expect(s.multipart.uploadPart('uploads/u/old.bin', old, 1, rand(10))).rejects.toThrow();
    await expect(s.multipart.uploadPart('uploads/u/new.bin', fresh, 1, rand(10))).resolves.toMatchObject({ partNumber: 1 });
  });
});
