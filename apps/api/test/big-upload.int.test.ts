// 큰 업로드(조각): 웹이 20MB를 넘을 수 있는 파일을 조각으로 올리고(/api/uploads) 액션에는 참조만 담아 보낸다 — Node(로컬 디스크)에서 같은 길을 타는지.
// 시작 · 조각 · 완료의 검사(길이 · 종류 · 크기 · 앞 바이트 · 주인), 액션이 일반 File처럼 받는지(모델 · 사진 · 동영상), 가져오기 압축이 제자리로 가는지, 정리.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zipSync } from 'fflate';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { BIG_UPLOAD, UPLOAD_CLASSES, magicOk, partCount, partLength, uploadClassOf, uploadRef } from '../src/lib/big-upload-config';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const MiB = 1024 * 1024;
const FIXTURES = join(import.meta.dirname, 'fixtures/media');

describe('big upload config', () => {
  it('per-kind caps equal the limits of the paths that take those files', async () => {
    const media = await import('../src/lib/media'); const cfg = await import('../src/lib/media-project-config');
    expect(UPLOAD_CLASSES.model.max).toBe(cfg.MODEL_MAX_BYTES);
    expect(UPLOAD_CLASSES.video.max).toBe(media.MAX_VIDEO_BYTES);
    expect(UPLOAD_CLASSES.pdf.max).toBe(media.MAX_PDF_BYTES);
    expect(UPLOAD_CLASSES.audio.max).toBe(media.MAX_AUDIO_BYTES);
    expect(UPLOAD_CLASSES.image.max).toBe(media.MAX_IMAGE_BYTES);
    expect([...UPLOAD_CLASSES.audio.ext]).toEqual([...cfg.AUDIO_EXTENSIONS]);
    expect(BIG_UPLOAD.partBytes).toBeGreaterThanOrEqual(5 * MiB); // R2 규칙
    expect(BIG_UPLOAD.partBytes).toBeLessThan(100 * MiB); // Workers 요청 본문 한도 안
  });
  it('classifies by extension and splits sizes into equal parts with a short last one', () => {
    expect(uploadClassOf('a.LDR')).toBe('model'); expect(uploadClassOf('a.mp4')).toBe('video'); expect(uploadClassOf('a.exe')).toBeNull();
    expect(uploadClassOf('a.zip')).toBeNull(); expect(uploadClassOf('a.zip', 'import-archive')).toBe('archive'); expect(uploadClassOf('a.io', 'import-archive')).toBeNull();
    const size = 2 * BIG_UPLOAD.partBytes + 5;
    expect(partCount(size)).toBe(3); expect([1, 2, 3].map((n) => partLength(size, n))).toEqual([BIG_UPLOAD.partBytes, BIG_UPLOAD.partBytes, 5]);
    expect(partCount(1)).toBe(1); expect(partLength(1, 1)).toBe(1);
  });
});

describe.skipIf(!url)('big uploads over HTTP (local disk storage)', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage'); let bu: typeof import('../src/lib/big-upload');
  type Who = { id: string; cookie: string };
  const stamp = Date.now(); let root = '';
  const who: Record<'a' | 'b', Who> = {} as never;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${stamp % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const RPC = { 'x-lefa-rpc': '1' };
  const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
  const json = (path: string, as: Who | null, method: string, body?: unknown) => web(path, as, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { ...RPC, 'content-type': 'application/json' } });
  const start = async (as: Who | null, file: { name: string; type?: string; size: number }, extra: Record<string, unknown> = {}) => {
    const r = await json('/api/uploads', as, 'POST', { type: '', ...file, ...extra }); return { status: r.status, body: await r.json() as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const part = async (as: Who | null, id: string, n: number, bytes: Uint8Array, lengthHeader: string | null = String(bytes.length)) => {
    const headers: Record<string, string> = { ...RPC }; if (lengthHeader !== null) headers['content-length'] = lengthHeader;
    const r = await web(`/api/uploads/${id}/parts/${n}`, as, { method: 'PUT', body: bytes as BodyInit, headers });
    return { status: r.status, body: await r.json() as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const complete = async (as: Who | null, id: string, parts: { partNumber: number; etag: string }[]) => {
    const r = await json(`/api/uploads/${id}/complete`, as, 'POST', { parts }); return { status: r.status, body: await r.json() as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  /** 한 파일을 처음부터 끝까지 올린다 (조각은 서버가 알려 준 크기로) */
  async function uploadWhole(as: Who, name: string, bytes: Uint8Array, extra: Record<string, unknown> = {}, type = '') {
    const s = await start(as, { name, size: bytes.length, type }, extra); expect(s.status).toBe(200);
    const parts: { partNumber: number; etag: string }[] = [];
    for (let n = 1; n <= s.body.parts; n++) {
      const r = await part(as, s.body.id, n, bytes.subarray((n - 1) * s.body.partBytes, Math.min(bytes.length, n * s.body.partBytes))); expect(r.status).toBe(200);
      parts.push({ partNumber: n, etag: r.body.etag });
    }
    return { id: s.body.id as string, done: await complete(as, s.body.id, parts), parts };
  }
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null, files?: Record<string, File | string>) => {
    let res: Response;
    if (files) {
      const body = new FormData(); body.set('__args', wire.encode([...args, { __form: 0 }]));
      for (const [k, f] of Object.entries(files)) body.append(`__0:${k}`, f);
      res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body, headers: RPC });
    } else res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { ...RPC, 'content-type': 'application/json' } });
    return wire.decode<{ data?: any; notFound?: boolean }>(await res.text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const dirs = () => readdirSync(join(root, 'uploads', who.a.id), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
  const ldr = (n: number) => { const head = '0 FILE big.ldr\n0 Big model\n'; const line = '1 4 0 0 0 1 0 0 0 1 0 0 0 1 3001.dat\n'; return Buffer.from(head + line.repeat(Math.ceil((n - head.length) / line.length))).subarray(0, n); };
  const newProject = async (as: Who, title: string) => {
    const [p] = await db.insert(t.projects).values({ ownerId: as.id, title, slug: `bu-${title}-${stamp}`.toLowerCase().replace(/\W+/g, '-'), kind: 'buildable', permissions: t.DEFAULT_PERMISSIONS }).returning(); return p!;
  };

  async function newUser(name: string): Promise<Who> {
    const [u] = await db.insert(t.users).values({ email: `bu-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: `BU ${name}`, handle: `bu_${name}_${stamp}`.slice(0, 30) });
    const cookie = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
    return { id: u!.id, cookie };
  }

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), 'lefa-bu-')); process.env.STORAGE_DIR = root;
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage'); bu = await import('../src/lib/big-upload');
    for (const name of ['a', 'b'] as const) who[name] = await newUser(name);
    await db.delete(t.rateHits).where(o.like(t.rateHits.key, 'upload-start:%'));
  });

  it('refuses without login or the rpc header, and for kinds and sizes it does not take', async () => {
    expect((await start(null, { name: 'a.ldr', size: 10 })).status).toBe(401);
    expect((await web('/api/uploads', who.a, { method: 'POST', body: '{}' })).status).toBe(403); // x-lefa-rpc 없이
    expect((await start(who.a, { name: 'a.exe', size: 10 })).status).toBe(415);
    expect((await start(who.a, { name: 'noext', size: 10 })).status).toBe(415);
    expect((await start(who.a, { name: 'a.ldr', size: 0 })).status).toBe(400);
    expect((await start(who.a, { name: 'a.ldr', size: 1.5 })).status).toBe(400);
    const big = await start(who.a, { name: 'a.ldr', size: UPLOAD_CLASSES.model.max + 1 }); expect(big.status).toBe(413); expect(big.body.code).toBe('too_large');
    expect((await start(who.a, { name: 'a.zip', size: 10 })).status).toBe(415); // 압축은 가져오기에서만
    expect((await start(who.a, { name: 'a.ldr', size: 10 }, { purpose: 'other' })).status).toBe(400);
    expect(existsSync(join(root, 'uploads'))).toBe(false); // 거절한 것은 아무것도 남기지 않는다
  });

  it('takes a model larger than the inline limit in parts and the action reads it like a plain File', async () => {
    const bytes = ldr(2 * BIG_UPLOAD.partBytes + 777); // 조각 3개
    const p = await newProject(who.a, 'Big model');
    const up = await uploadWhole(who.a, 'big.ldr', bytes);
    expect(up.done.status).toBe(200); expect(up.done.body).toMatchObject({ name: 'big.ldr', size: bytes.length });
    // 액션 요청에는 참조만 (파일 바이트 없음) — 서버가 내 업로드로 바꿔 끼운다
    const r = await rpc('studio', 'uploadModel', [p.id, undefined], who.a, { model: uploadRef(up.id), label: 'v-big', makeCurrent: 'on' });
    expect(r).toMatchObject({ ok: true });
    const [rv] = await db.select().from(t.revisions).where(o.eq(t.revisions.projectId, p.id));
    expect(rv).toMatchObject({ sourceFileName: 'big.ldr', status: 'uploaded' });
    expect(sha(readFileSync(join(root, rv!.sourceFileKey)))).toBe(sha(bytes)); // 이어 붙인 파일이 그대로 (큰 버퍼는 toEqual이 아니라 해시로 — 실패했을 때 비교 출력이 메모리를 먹는다)
    const jobs = await db.execute(o.sql`select count(*)::int as n from jobs where kind = 'convert_revision' and payload->>'revisionId' = ${rv!.id}`) as unknown as { n: number }[];
    expect(jobs[0]!.n).toBe(1);
    // 쓴 업로드는 지워진다 (참조를 다시 쓸 수 없다)
    await new Promise((r2) => setTimeout(r2, 50));
    expect(existsSync(join(root, 'uploads', who.a.id, up.id))).toBe(false);
    const again = await rpc('studio', 'uploadModel', [p.id, undefined], who.a, { model: uploadRef(up.id) });
    expect(again).toMatchObject({ error: 'Choose a model file.' });
  });

  it('other people cannot see, fill or use an upload', async () => {
    const s = await start(who.a, { name: 'mine.ldr', size: 100 }); expect(s.status).toBe(200);
    expect((await part(who.b, s.body.id, 1, new Uint8Array(100))).status).toBe(404);
    expect((await complete(who.b, s.body.id, [{ partNumber: 1, etag: 'x' }])).status).toBe(404);
    const r = await part(who.a, s.body.id, 1, ldr(100)); expect(r.status).toBe(200);
    expect((await complete(who.a, s.body.id, [{ partNumber: 1, etag: r.body.etag }])).status).toBe(200);
    const p = await newProject(who.b, 'Not yours');
    // b가 a의 참조를 써도 파일로 바뀌지 않는다 (그냥 문자열 → 파일 없음)
    expect(await rpc('studio', 'uploadModel', [p.id, undefined], who.b, { model: uploadRef(s.body.id) })).toMatchObject({ error: 'Choose a model file.' });
    expect(existsSync(join(root, 'uploads', who.a.id, s.body.id, 'file'))).toBe(true); // 남의 요청이 내 파일을 지우지도 않는다
    await json(`/api/uploads/${s.body.id}`, who.b, 'DELETE'); expect(existsSync(join(root, 'uploads', who.a.id, s.body.id, 'file'))).toBe(true);
    await json(`/api/uploads/${s.body.id}`, who.a, 'DELETE'); expect(existsSync(join(root, 'uploads', who.a.id, s.body.id))).toBe(false);
  });

  it('checks every part length, the part list, and the file head when it finishes', async () => {
    const size = BIG_UPLOAD.partBytes + 10; const bytes = ldr(size);
    const s = await start(who.a, { name: 'parts.ldr', size }); const id = s.body.id as string;
    expect((await part(who.a, id, 0, ldr(10))).status).toBe(400); expect((await part(who.a, id, 3, ldr(10))).status).toBe(400); // 없는 번호
    expect((await part(who.a, id, 1, ldr(100))).status).toBe(400); // 첫 조각은 정확히 partBytes
    expect((await part(who.a, id, 2, ldr(11))).status).toBe(400); // 마지막 조각은 남는 만큼
    expect((await part(who.a, id, 2, ldr(10), null)).status).toBe(411); // 길이 없이는 받지 않는다
    expect((await part(who.a, id, 2, ldr(10), String(BIG_UPLOAD.partBytes))).status).toBe(400); // 말한 길이와 다르면
    const p1 = await part(who.a, id, 1, bytes.subarray(0, BIG_UPLOAD.partBytes)); const p2 = await part(who.a, id, 2, bytes.subarray(BIG_UPLOAD.partBytes));
    expect((await complete(who.a, id, [{ partNumber: 1, etag: p1.body.etag }])).status).toBe(400); // 조각이 빠졌다
    expect((await complete(who.a, id, [{ partNumber: 2, etag: p2.body.etag }, { partNumber: 1, etag: p1.body.etag }])).status).toBe(400); // 순서가 다르다
    expect((await complete(who.a, id, [{ partNumber: 1, etag: p1.body.etag }, { partNumber: 2, etag: 'forged' }])).status).toBe(400); // 위조한 표시
    // 표시에 경로를 섞어도 저장소 밖 파일을 읽지 못한다
    const t = await start(who.a, { name: 'escape.ldr', size: 10 }); const tid = t.body.id as string;
    writeFileSync(join(root, 'secret.txt'), '0123456789');
    expect((await complete(who.a, tid, [{ partNumber: 1, etag: '/../../../secret.txt' }])).status).toBe(400);
    expect(existsSync(join(root, 'uploads', who.a.id, tid, 'file'))).toBe(false);
    // 실패한 완료는 올린 것을 남기지 않는다
    expect(existsSync(join(root, 'uploads', who.a.id, id))).toBe(false);
    // ZIP이어야 하는 이름(.io)인데 앞 바이트가 ZIP이 아니면 완료에서 거절 · 파일을 남기지 않는다
    const fake = await uploadWhole(who.a, 'fake.io', Buffer.from('this is not a zip file at all'));
    expect(fake.done.status).toBe(400); expect(fake.done.body.code).toBe('bad_content');
    expect(existsSync(join(root, 'uploads', who.a.id, fake.id))).toBe(false);
    // 진짜 ZIP이면 받는다 · PDF도 앞 바이트를 본다
    const zip = zipSync({ 'a.ldr': ldr(50) });
    expect((await uploadWhole(who.a, 'real.io', zip)).done.status).toBe(200);
    expect((await uploadWhole(who.a, 'doc.pdf', Buffer.from('nope, not a pdf'))).done.status).toBe(400);
    expect((await uploadWhole(who.a, 'doc2.pdf', Buffer.from('%PDF-1.7\n%…'))).done.status).toBe(200);
    // 완료를 두 번 불러도(응답을 못 받아 다시 보낸 경우) 같은 답
    const once = await uploadWhole(who.a, 'twice.ldr', ldr(2000));
    expect((await complete(who.a, once.id, once.parts)).body).toEqual(once.done.body);
  });

  it('actions that take photos and videos get stored uploads as ordinary files too', async () => {
    const p = await newProject(who.a, 'Gallery');
    const png = readFileSync(join(FIXTURES, 'still-4x5.png')); const mp4 = readFileSync(join(FIXTURES, 'turn-9x16.mp4'));
    const a = await uploadWhole(who.a, 'still.png', png, {}, 'image/png'); const b = await uploadWhole(who.a, 'turn.mp4', mp4, {}, 'video/mp4'); // 종류(type)는 브라우저가 보낸 값 — 일반 업로드와 같다
    expect(a.done.status).toBe(200); expect(b.done.status).toBe(200);
    const form = new FormData(); form.append('photos', uploadRef(a.id)); form.append('photos', uploadRef(b.id)); form.set('duration:1', '2');
    const body = new FormData(); body.set('__args', wire.encode([p.id, { __form: 0 }]));
    for (const [k, v] of form) body.append(`__0:${k}`, v);
    const res = wire.decode<{ data?: any }>(await (await web('/api/rpc/studio/addProjectPhotos', who.a, { method: 'POST', body, headers: RPC })).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(res.data).toMatchObject({ ok: true, message: '2 files added' });
    const rows = await db.select().from(t.media).where(o.eq(t.media.ownerId, who.a.id));
    expect(rows.map((r) => r.kind).sort()).toEqual(['image', 'video']);
    expect(rows.find((r) => r.kind === 'video')!.bytes).toBe(mp4.length);
  });

  it('puts an import archive straight into the import and lists it; refuses other people’s imports and non-ZIP content', async () => {
    const [job] = await db.insert(t.importJobs).values({ userId: who.a.id, source: 'instagram', title: 'Big archive' }).returning();
    const zip = zipSync({ 'posts.json': Buffer.from('[]') });
    expect((await start(who.b, { name: 'ig.zip', size: zip.length }, { purpose: 'import-archive', importId: job!.id })).status).toBe(404); // 남의 가져오기
    expect((await start(who.a, { name: 'ig.zip', size: zip.length }, { purpose: 'import-archive' })).status).toBe(400);
    expect((await start(who.a, { name: 'ig.rar', size: 5 }, { purpose: 'import-archive', importId: job!.id })).status).toBe(415);
    const ok = await uploadWhole(who.a, 'ig.zip', zip, { purpose: 'import-archive', importId: job!.id });
    expect(ok.done.status).toBe(200);
    const [after] = await db.select().from(t.importJobs).where(o.eq(t.importJobs.id, job!.id));
    expect(after!.stats.archives).toHaveLength(1);
    const key = after!.stats.archives![0]!;
    expect(key).toMatch(new RegExp(`^imports/${job!.id}/archive-[0-9a-f]{8}\\.zip$`));
    expect(readFileSync(join(root, key))).toEqual(Buffer.from(zip)); // 제자리에 — 복사 없음
    expect(existsSync(join(root, 'uploads', who.a.id, ok.id))).toBe(false); // 상태만 있던 폴더는 치운다
    // 앞 바이트가 ZIP이 아니면 목록에 오르지 않는다
    const bad = await uploadWhole(who.a, 'ig2.zip', Buffer.from('not a zip'), { purpose: 'import-archive', importId: job!.id });
    expect(bad.done.status).toBe(400);
    expect((await db.select().from(t.importJobs).where(o.eq(t.importJobs.id, job!.id)))[0]!.stats.archives).toHaveLength(1);
    // 가져오는 중이면 더하지 않는다
    await db.update(t.importJobs).set({ status: 'fetching' }).where(o.eq(t.importJobs.id, job!.id));
    expect((await start(who.a, { name: 'ig3.zip', size: zip.length }, { purpose: 'import-archive', importId: job!.id })).status).toBe(409);
  });

  it('limits how many uploads one person can leave lying around, and takes an old QuickTime head', async () => {
    const who2 = await newUser('held');
    for (let i = 0; i < BIG_UPLOAD.heldPerUser; i++) expect((await start(who2, { name: `held${i}.ldr`, size: 10 })).status).toBe(200);
    expect((await start(who2, { name: 'one-more.ldr', size: 10 })).status).toBe(429);
    const head = (box: string) => Buffer.from(`\0\0\0\x08${box}\0\0\0\0`, 'latin1');
    expect(magicOk('a.mov', head('wide'))).toBe(true);
    expect(magicOk('a.mov', head('nope'))).toBe(false);
    expect(magicOk('a.mp4', head('wide'))).toBe(false);
  });

  it('limits how often uploads can be started', async () => {
    await db.delete(t.rateHits).where(o.eq(t.rateHits.key, `upload-start:${who.b.id}`));
    const [limit] = BIG_UPLOAD.startsPerUser;
    await db.insert(t.rateHits).values(Array.from({ length: limit }, () => ({ key: `upload-start:${who.b.id}` })));
    expect((await start(who.b, { name: 'x.ldr', size: 10 })).status).toBe(429);
    await db.delete(t.rateHits).where(o.eq(t.rateHits.key, `upload-start:${who.b.id}`));
  });

  it('sweeps unfinished uploads and unused finished ones (and only those older than the age)', async () => {
    // 새것: 열린 것 하나, 끝났지만 쓰이지 않은 것 하나
    const open = await start(who.a, { name: 'open.ldr', size: 20 }); await part(who.a, open.body.id, 1, ldr(20));
    const unused = await uploadWhole(who.a, 'unused.ldr', ldr(30)); expect(unused.done.status).toBe(200);
    expect(await bu.sweepUploads()).toEqual({ removed: 0 }); // 하루가 안 지났으니 그대로
    expect(dirs()).toEqual(expect.arrayContaining([open.body.id, unused.id]));
    // 하루가 지난 것으로 보고 치운다
    const future = Date.now() + BIG_UPLOAD.staleMs + 60_000;
    const swept = await bu.sweepUploads(BIG_UPLOAD.staleMs, future);
    expect(swept.removed).toBeGreaterThanOrEqual(2);
    expect(dirs()).not.toContain(open.body.id); expect(dirs()).not.toContain(unused.id);
    expect((await part(who.a, open.body.id, 1, ldr(20))).status).toBe(404); // 치운 업로드는 이을 수 없다
    // 조각 올리기의 임시 폴더도 남지 않는다
    expect(readdirSync(join(root, '.multipart')).filter((d) => d !== '')).not.toContain(open.body.id);
    expect(await storage.list('uploads/')).toEqual([]);
  });

  // 웹 클라이언트(apps/web/src/lib/big-upload.ts)를 진짜 서버(Hono 앱)에 그대로 붙여 본다: fetch만 앱으로 돌려 보낸다 (브라우저가 하는 Content-Length도 붙인다)
  describe('web client helper against the real server', () => {
    let client: typeof import('../../web/src/lib/big-upload'); let realFetch: typeof fetch; let as: Who;
    beforeAll(async () => {
      client = await import('../../web/src/lib/big-upload'); realFetch = globalThis.fetch; as = who.a;
    });
    const stub = () => {
      globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
        const headers = new Headers(init.headers); headers.set('cookie', `lefa_session=${as.cookie}`); headers.set('user-agent', UA);
        if (init.body instanceof Blob) headers.set('content-length', String(init.body.size));
        return app.request(`http://lefa.local${String(input)}`, { ...init, headers });
      }) as typeof fetch;
    };
    const restore = () => { globalThis.fetch = realFetch; };

    it('uploadBig sends the parts in order and reports progress; the action then reads the file', async () => {
      stub();
      try {
        const bytes = ldr(BIG_UPLOAD.partBytes + 5000); const seen: number[] = [];
        const { id } = await client.uploadBig(new File([new Uint8Array(bytes)], 'client.ldr'), { onBytes: (n) => seen.push(n) });
        expect(seen).toEqual([BIG_UPLOAD.partBytes, bytes.length]);
        const p = await newProject(who.a, 'Client');
        expect(await rpc('studio', 'uploadModel', [p.id, undefined], who.a, { model: uploadRef(id) })).toMatchObject({ ok: true });
        const [rv] = await db.select().from(t.revisions).where(o.eq(t.revisions.projectId, p.id));
        expect(sha(readFileSync(join(root, rv!.sourceFileKey)))).toBe(sha(bytes));
      } finally { restore(); }
    });

    it('uploadBig throws the server’s words and leaves nothing behind when the server refuses the end', async () => {
      stub();
      try {
        await expect(client.uploadBig(new File([new Uint8Array(Buffer.from('not a zip'))], 'bad.io'))).rejects.toThrow('doesn’t look like');
        await expect(client.uploadBig(new File([new Uint8Array(10)], 'virus.exe'))).rejects.toThrow('can’t be uploaded');
        expect(await storage.list('uploads/')).toEqual([]);
      } finally { restore(); }
    });

    it('externalizeBigFiles keeps small forms as they are and swaps the biggest files for references until the request is small', async () => {
      stub();
      try {
        const small = new FormData(); small.append('model', new File([new Uint8Array(1000)], 'a.ldr'));
        const out0 = await client.externalizeBigFiles(['x', small]);
        expect(out0.args[1]).toBe(small); expect(out0.uploaded).toBe(0); // 그대로
        // 12MB × 3 = 36MB > 20MB: 큰 것부터 참조로 (둘을 바꾸면 12MB가 남아 한도 안)
        const mk = (n: string) => new File([new Uint8Array(12 * MiB).fill(7)], n, { type: 'image/jpeg' });
        const f = new FormData(); f.append('photos', mk('1.jpg')); f.append('photos', mk('2.jpg')); f.append('photos', mk('3.jpg')); f.set('cover', 'on');
        const sent: number[] = [];
        const out = await client.externalizeBigFiles([f], (n) => sent.push(n));
        const next = out.args[0] as FormData;
        const vals = next.getAll('photos');
        expect(vals.filter((v) => typeof v === 'string' && /^lefa-upload:[0-9a-f]{32}$/.test(v))).toHaveLength(2);
        expect(vals.filter((v) => v instanceof File)).toHaveLength(1);
        expect(next.get('cover')).toBe('on'); expect(out.uploaded).toBe(24 * MiB); expect(sent.at(-1)).toBe(24 * MiB);
        // 그 폼을 액션에 보내면 서버가 참조를 파일로 바꿔 사진 세 장을 받는다
        const p = await newProject(who.a, 'Photos');
        const png = readFileSync(join(FIXTURES, 'still-4x5.png')); void png;
        const body = new FormData(); body.set('__args', wire.encode([p.id, { __form: 0 }])); for (const [k, v] of next) body.append(`__0:${k}`, v);
        const res = wire.decode<{ data?: any }>(await (await web('/api/rpc/studio/addProjectPhotos', who.a, { method: 'POST', body, headers: RPC })).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
        // 12MB의 같은 바이트는 JPEG가 아니라서 사진으로는 받지 않는다 — 요점은 참조가 파일로 바뀌어 액션까지 닿는다는 것 (이미지 검사가 파일 내용을 읽었다)
        expect(res.data.error).toContain('isn’t a JPEG, PNG, WebP or GIF image');
        expect(res.data.error.match(/\.jpg/g)).toHaveLength(3);
        // 쓴 업로드는 지워진다 — 응답 뒤에 지우므로 정해진 시간을 쉬지 않고 사라질 때까지 기다린다
        await vi.waitFor(async () => expect((await storage.list('uploads/')).filter((x) => x.key.includes(who.a.id))).toEqual([]), { timeout: 5000 });
        // 한도를 넘는 파일 · 모르는 종류는 건드리지 않는다 (액션이 자기 말로 거절한다)
        const odd = new FormData(); odd.append('file', new File([new Uint8Array(30 * MiB)], 'big.exe')); odd.append('doc', new File([new Uint8Array(30 * MiB)], 'big.csv'));
        const out2 = await client.externalizeBigFiles([odd]); expect(out2.args[0]).toBe(odd);
      } finally { restore(); }
    });
  });
});
