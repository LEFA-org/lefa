// 출시 전 보호 장치 (실제 웹 경로 /api/rpc · /api/import · /api/uploads · Litor, lefa_test DB):
// 버전 다시 변환 · 올리기 취소의 상태 · 범위 확인, 메일 요청 횟수, 로그인 전 본문 한도, 가져오기 압축 한도, 사진 올리기 횟수
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CATALOGS } from '../../web/src/i18n';

const url = process.env.DATABASE_URL_TEST;
const MB = 1024 * 1024;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

describe('new messages', () => {
  it('have ko and ja', async () => {
    const { ARCHIVE_QUOTA_FULL, STORAGE_LOW } = await import('../src/lib/import/quota');
    const { ABANDONED_CONVERSION } = await import('../../../packages/pipeline/src/jobs');
    for (const lang of ['ko', 'ja'] as const) for (const s of [ARCHIVE_QUOTA_FULL, STORAGE_LOW, ABANDONED_CONVERSION, 'This file is larger than 20 MB. Reload the page and try again.']) expect(CATALOGS[lang][s], `${lang}: ${s}`).toBeTruthy();
  });
});

describe.skipIf(!url)('launch guards', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let limits: typeof import('../src/lib/limits'); let cfg: typeof import('../src/lib/abuse-limits-config');
  let outbox: typeof import('../src/lib/outbox'); let storage: typeof import('../src/lib/storage');
  type Who = { id: string; cookie: string; email: string };
  const stamp = Date.now(); let root = ''; let seq = 0;
  const mails: { to: string; subject: string }[] = [];
  const ip = () => `10.${(++seq >> 8) % 250}.${seq % 250}.${stamp % 250}`;

  async function person(name: string): Promise<Who> {
    const email = `guard-${name}-${stamp}@t.local`;
    const [u] = await db.insert(t.users).values({ email, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: `Guard ${name}` });
    const cookie = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
    return { id: u!.id, cookie, email };
  }
  const web = (path: string, as: Who | null, init: RequestInit = {}, from = '198.51.100.9') => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('x-forwarded-for', from);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  type Reply = { data?: any; redirect?: string; error?: string }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const decode = async (r: Response) => wire.decode<Reply>(await r.text());
  const RPC = { 'x-lefa-rpc': '1' };
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null, from?: string) =>
    decode(await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { ...RPC, 'content-type': 'application/json' } }, from));
  /** FormData를 받는 액션: args 뒤에 폼 하나 */
  const form = async (mod: string, fn: string, args: unknown[], as: Who | null, fields: [string, string | File][], from?: string) => {
    const body = new FormData(); body.set('__args', wire.encode([...args, { __form: args.length }]));
    for (const [k, v] of fields) body.append(`__${args.length}:${k}`, v);
    return decode(await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body, headers: RPC }, from));
  };
  const project = async (ownerId: string) => (await db.insert(t.projects).values({ ownerId, title: 'Guarded', slug: `guard-${stamp}-${++seq}`, permissions: t.DEFAULT_PERMISSIONS }).returning())[0]!;
  const file = (key: string) => { mkdirSync(dirname(join(root, key)), { recursive: true }); writeFileSync(join(root, key), '0 x'); return key; };
  const revision = async (projectId: string, status: 'uploaded' | 'converting' | 'ready' | 'failed', key?: string) => {
    const n = ++seq;
    return (await db.insert(t.revisions).values({ projectId, number: n, status, source: 'web_upload', sourceFileKey: key ?? file(`sources/${projectId}/r${n}/m.ldr`), sourceFileName: 'm.ldr' }).returning())[0]!;
  };
  const jobsFor = async (revisionId: string) => (await db.select().from(t.jobs).where(o.sql`${t.jobs.payload}->>'revisionId' = ${revisionId}`)).length;
  const statusOf = async (id: string) => (await db.select().from(t.revisions).where(o.eq(t.revisions.id, id)))[0]?.status;

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), 'lefa-guards-')); process.env.STORAGE_DIR = root;
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); limits = await import('../src/lib/limits'); cfg = await import('../src/lib/abuse-limits-config');
    outbox = await import('../src/lib/outbox'); storage = await import('../src/lib/storage');
    outbox.setMailTransport({ sendMail: async (m) => { mails.push({ to: m.to, subject: m.subject }); } });
  });
  beforeEach(async () => { await limits.resetLimits(); });
  afterAll(() => outbox.setMailTransport(null));

  describe('converting a version again', () => {
    let me: Who; let other: Who; let pid = '';
    beforeAll(async () => { me = await person('retry'); other = await person('retry-other'); pid = (await project(me.id)).id; });

    it('queues only a failed version, once', async () => {
      const ready = await revision(pid, 'ready'); const waiting = await revision(pid, 'uploaded'); const busy = await revision(pid, 'converting'); const failed = await revision(pid, 'failed');
      expect((await rpc('studio', 'retryRevision', [ready.id], me)).data).toEqual({ error: 'This version is already converted.' });
      for (const r of [waiting, busy]) { expect((await rpc('studio', 'retryRevision', [r.id], me)).data).toMatchObject({ ok: true }); expect(await jobsFor(r.id)).toBe(0); }
      expect([await statusOf(ready.id), await statusOf(waiting.id), await statusOf(busy.id)]).toEqual(['ready', 'uploaded', 'converting']);
      expect((await rpc('studio', 'retryRevision', [failed.id], other)).data).toEqual({ error: 'Version not found.' });
      expect((await rpc('studio', 'retryRevision', [failed.id], me)).data).toMatchObject({ ok: true });
      expect((await rpc('studio', 'retryRevision', [failed.id], me)).data).toMatchObject({ ok: true });
      expect([await statusOf(failed.id), await jobsFor(failed.id)]).toEqual(['uploaded', 1]);
      await db.delete(t.revisions).where(o.eq(t.revisions.projectId, pid));
    });

    it('has the same pending and hourly limits as an upload', async () => {
      const failed = await revision(pid, 'failed');
      for (let i = 0; i < limits.MAX_PENDING_CONVERSIONS; i++) await revision(pid, 'uploaded');
      expect((await rpc('studio', 'retryRevision', [failed.id], me)).data.error).toMatch(/still converting/);
      await db.delete(t.revisions).where(o.and(o.eq(t.revisions.projectId, pid), o.eq(t.revisions.status, 'uploaded')));
      const [max, win] = limits.LIMITS.uploadsPerUser;
      for (let i = 0; i < max; i++) await limits.rateLimited(`upload:${me.id}`, max, win);
      expect((await rpc('studio', 'retryRevision', [failed.id], me)).data).toEqual({ error: limits.SLOW_DOWN });
      expect([await statusOf(failed.id), await jobsFor(failed.id)]).toEqual(['failed', 0]);
    });
  });

  describe('cancelling an upload', () => {
    let me: Who;
    beforeAll(async () => { me = await person('cancel'); });

    it('removes the version’s own source folder', async () => {
      const p = await project(me.id); const a = await revision(p.id, 'uploaded'); const b = await revision(p.id, 'failed');
      expect((await rpc('studio', 'cancelUpload', [a.id], me)).data).toMatchObject({ ok: true });
      expect([existsSync(join(root, a.sourceFileKey)), existsSync(join(root, b.sourceFileKey))]).toEqual([false, true]);
    });

    it('leaves files outside the work’s source folder alone', async () => {
      const mine = await project(me.id); const theirs = await project((await person('cancel-other')).id);
      const theirFile = file(`sources/${theirs.id}/keep/m.ldr`);
      const borrowed = await revision(mine.id, 'failed', theirFile);
      expect((await rpc('studio', 'cancelUpload', [borrowed.id], me)).data).toMatchObject({ ok: true });
      expect(await statusOf(borrowed.id)).toBeUndefined();
      expect(existsSync(join(root, theirFile))).toBe(true);
    });

    it('deletes one file, not the folder, when a source sits directly in the work folder', async () => {
      const { removeOwnSource } = await import('../src/lib/revision-upload');
      const a = file('sources/p1/a.ldr'); const b = file('sources/p1/b.ldr'); const c = file('sources/p2/x/c.ldr');
      await removeOwnSource('p1', a);
      for (const key of [c, 'sources/p1/../p2/x/c.ldr', 'sources/p2', '']) await removeOwnSource('p1', key);
      expect([a, b, c].map((k) => existsSync(join(root, k)))).toEqual([false, true, true]);
    });
  });

  describe('mail requests', () => {
    const reset = (email: string, from: string) => form('auth', 'requestReset', [null], null, [['email', email]], from);
    const sentTo = (email: string) => mails.filter((m) => m.to === email).length;

    it('stops sending reset mail to one address after the limit, with the same screen', async () => {
      const me = await person('reset'); const nobody = `nobody-${stamp}@t.local`;
      const [max] = cfg.ABUSE_LIMITS.resetPerEmail;
      for (let i = 0; i < max + 2; i++) {
        expect(await reset(me.email, ip())).toEqual({ redirect: `/reset?sent=${encodeURIComponent(me.email)}` });
        expect(await reset(nobody, ip())).toEqual({ redirect: `/reset?sent=${encodeURIComponent(nobody)}` });
      }
      expect(sentTo(me.email)).toBe(max);
      expect(sentTo(nobody)).toBe(0);
    });

    it('stops one network from sending reset mail to many addresses', async () => {
      const [max] = cfg.ABUSE_LIMITS.resetPerIp; const from = ip();
      for (let i = 0; i < max; i++) await reset(`spray-${i}-${stamp}@t.local`, from);
      const me = await person('reset-ip');
      expect(await reset(me.email, from)).toEqual({ redirect: `/reset?sent=${encodeURIComponent(me.email)}` });
      expect(sentTo(me.email)).toBe(0);
      await reset(me.email, ip());
      expect(sentTo(me.email)).toBe(1);
    });

    it('limits confirmation mail per address and per network', async () => {
      const me = await person('verify');
      const [perMail] = cfg.ABUSE_LIMITS.verifyPerEmail;
      for (let i = 0; i < perMail; i++) expect((await rpc('settings', 'resendVerification', [], me, ip())).data).toMatchObject({ ok: true });
      expect((await rpc('settings', 'resendVerification', [], me, ip())).data).toEqual({ error: limits.SLOW_DOWN });
      expect(sentTo(me.email)).toBe(perMail);
      const b = await person('verify-b'); const from = ip();
      const [perIp, win] = cfg.ABUSE_LIMITS.verifyPerIp;
      for (let i = 0; i < perIp; i++) await limits.rateLimited(`verify-ip:${from}`, perIp, win);
      expect((await rpc('settings', 'resendVerification', [], b, from)).data).toEqual({ error: limits.SLOW_DOWN });
      expect(sentTo(b.email)).toBe(0);
    });
  });

  describe('large requests before login', () => {
    let me: Who; let token = '';
    beforeAll(async () => { me = await person('body'); token = await (await import('../src/lib/tokens')).createToken(me.id, 'Litor on test'); });
    /** 길이만 크게 말하고, 읽으면 표시가 남는 본문 */
    const watched = () => { const seen = { read: false }; const body = new ReadableStream<Uint8Array>({ pull(c) { seen.read = true; c.enqueue(new Uint8Array(8)); c.close(); } }, { highWaterMark: 0 }); return { seen, body }; };
    const big = async (path: string, as: Who | null, headers: Record<string, string>, bytes = 5 * MB) => {
      const w = watched();
      const res = await web(path, as, { method: 'POST', body: w.body, headers: { ...headers, 'content-length': String(bytes) }, duplex: 'half' } as RequestInit);
      return { res, read: w.seen.read };
    };
    const headers = { ...RPC, 'content-type': 'application/json', 'idempotency-key': 'guard-key-0001' };

    it('refuses them without reading the body, also with a session that doesn’t work', async () => {
      const before = (await db.select().from(t.idempotencyKeys)).length;
      for (const as of [null, { ...me, cookie: 'not-a-session-at-all' }]) {
        const r = await big('/api/rpc/studio/addProjectPhotos', as, headers);
        expect([r.res.status, r.read]).toEqual([413, false]);
        expect(await decode(r.res)).toEqual({ error: 'Log in first.' });
      }
      const auth = await big('/api/rpc/auth/login', me, headers);
      expect([auth.res.status, auth.read]).toEqual([413, false]);
      expect((await db.select().from(t.idempotencyKeys)).length).toBe(before);
    });

    it('counts a body of unknown length and stops at the small limit', async () => {
      const body = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array(2 * MB)); c.close(); } });
      const r = await web('/api/rpc/studio/addProjectPhotos', null, { method: 'POST', body, headers: RPC, duplex: 'half' } as RequestInit);
      expect(r.status).toBe(413);
    });

    it('still takes large requests from a logged-in person, and small ones from anyone', async () => {
      const p = await project(me.id);
      const r = await form('studio', 'addProjectPhotos', [p.id], me, [['photos', new File([Buffer.concat([PNG, Buffer.alloc(2 * MB)])], 'big.png', { type: 'image/png' })]]);
      expect(r.data).toMatchObject({ ok: true });
      expect((await rpc('auth', 'checkHandleAvailable', [`guard${stamp}`.slice(0, 20)], null)).data).toMatchObject({ ok: true });
    });

    it('checks the Litor token before reading a large body', async () => {
      const p = await project(me.id);
      const path = `/api/litor/v1/projects/${p.id}/media`;
      const bad = await big(path, null, { authorization: 'Bearer lefa_thisIsNotARealToken00000000', 'content-type': 'application/json' });
      expect([bad.res.status, bad.read]).toEqual([401, false]);
      expect(await bad.res.json()).toMatchObject({ code: 'unauthorized' });
      const ok = await big(path, null, { authorization: `Bearer ${token}`, 'content-type': 'multipart/form-data; boundary=x' });
      expect([ok.res.status === 401, ok.read]).toEqual([false, true]);
    });

    it('caps the event body before reading it', async () => {
      const r = await big('/api/events', null, { 'content-type': 'application/json' });
      expect([r.res.status, r.read]).toEqual([413, false]);
    });
  });

  describe('import archives', () => {
    const zip = (n = 1000) => Buffer.concat([Buffer.from('PK\x03\x04'), Buffer.alloc(n - 4)]);
    const importJob = async (userId: string) => (await db.insert(t.importJobs).values({ userId, source: 'instagram', title: 'Guard archive' }).returning())[0]!;
    const send = async (as: Who, id: string, bytes: Uint8Array, length = bytes.length) => {
      const r = await web(`/api/import/${id}/archive`, as, { method: 'POST', body: bytes as BodyInit, headers: { ...RPC, 'content-length': String(length) } });
      return { status: r.status, body: await r.json() as { ok?: boolean; error?: string } };
    };
    const startBig = async (as: Who, importId: string, size: number) => {
      const r = await web('/api/uploads', as, { method: 'POST', body: JSON.stringify({ name: 'ig.zip', size, purpose: 'import-archive', importId }), headers: { ...RPC, 'content-type': 'application/json' } });
      return { status: r.status, body: await r.json() as { code?: string } };
    };
    const archivesOf = async (id: string) => (await db.select().from(t.importJobs).where(o.eq(t.importJobs.id, id)))[0]!.stats.archives ?? [];
    let was: typeof import('../src/lib/abuse-limits-config')['ARCHIVE_LIMITS'];
    beforeEach(() => { was ??= { ...cfg.ARCHIVE_LIMITS }; Object.assign(cfg.ARCHIVE_LIMITS, was, { minFreeDiskBytes: 0 }); });
    afterAll(() => { if (was) Object.assign(cfg.ARCHIVE_LIMITS, was); });

    it('takes only what the web sends this way: up to 20 MB', async () => {
      expect(was.inlineBytes).toBe(20 * MB);
      const me = await person('zip-size'); const j = await importJob(me.id);
      expect((await send(me, j.id, zip(), 21 * MB)).status).toBe(413);
      cfg.ARCHIVE_LIMITS.inlineBytes = 500;
      expect((await send(me, j.id, zip(1000), 100)).status).toBe(413); // 말한 길이보다 많이 보내도 읽으면서 센다
      expect(await archivesOf(j.id)).toEqual([]);
      cfg.ARCHIVE_LIMITS.inlineBytes = was.inlineBytes;
      expect((await send(me, j.id, zip())).body).toMatchObject({ ok: true });
      expect((await send(me, j.id, zip())).body).toMatchObject({ ok: true });
      const keys = await archivesOf(j.id);
      expect(new Set(keys).size).toBe(2);
      for (const k of keys) expect(await storage.exists(k)).toBe(1000);
    });

    it('limits how often one person sends an archive', async () => {
      const me = await person('zip-rate'); const j = await importJob(me.id);
      cfg.ARCHIVE_LIMITS.inlinePerUser = [2, 60_000] as never;
      expect((await send(me, j.id, zip())).status).toBe(200);
      expect((await send(me, j.id, zip())).status).toBe(200);
      expect((await send(me, j.id, zip())).status).toBe(429);
    });

    it('limits how many archives and how many bytes one person keeps, across imports and open uploads', async () => {
      const me = await person('zip-quota'); const a = await importJob(me.id); const b = await importJob(me.id);
      cfg.ARCHIVE_LIMITS.countPerUser = 2;
      expect((await send(me, a.id, zip())).status).toBe(200);
      expect((await startBig(me, b.id, 3000)).status).toBe(200); // 열린 업로드도 하나로 센다
      expect((await send(me, b.id, zip())).status).toBe(429);
      expect(await startBig(me, b.id, 10)).toMatchObject({ status: 429, body: { code: 'import_quota' } });
      cfg.ARCHIVE_LIMITS.countPerUser = 10; cfg.ARCHIVE_LIMITS.bytesPerUser = 5000; // 1000 + 3000
      expect((await send(me, b.id, zip(1001))).status).toBe(429);
      expect((await send(me, b.id, zip(1000))).status).toBe(200);
      expect((await startBig(me, b.id, 1)).status).toBe(429);
      expect(await archivesOf(b.id)).toHaveLength(1);
      // 다른 사람은 그대로, 지난 가져오기를 지우면 자리가 난다
      const other = await person('zip-other');
      expect((await send(other, (await importJob(other.id)).id, zip())).status).toBe(200);
      expect((await rpc('imports', 'deleteImport', [a.id], me)).data).toMatchObject({ ok: true });
      expect((await send(me, b.id, zip(1000))).status).toBe(200);
    });

    it('does not let uploads sent at the same moment pass the limit', async () => {
      const me = await person('zip-race'); const j = await importJob(me.id);
      cfg.ARCHIVE_LIMITS.countPerUser = 2;
      const r = await Promise.all(Array.from({ length: 6 }, () => startBig(me, j.id, 100)));
      expect(r.filter((x) => x.status === 200)).toHaveLength(2);
    });

    it('정리된 failed 작업에 다시 올려도 한도에 잡히고, 바로 지워지지 않는다', async () => {
      const me = await person('zip-cleared');
      const { archiveUsage } = await import('../src/lib/import/quota');
      const { sweepImports } = await import('../src/lib/import/run');
      const long = new Date(Date.now() - 40 * 86_400_000);
      /** 보존 기간이 지나 임시 파일을 지운 실패한 작업 (지운 파일 이름은 남아 있다) */
      const cleared = async () => {
        const j = await importJob(me.id);
        await db.update(t.importJobs).set({ status: 'failed', completedAt: long, updatedAt: long, stats: { tempCleared: true, archives: [`imports/${j.id}/gone.zip`] } }).where(o.eq(t.importJobs.id, j.id));
        return j;
      };
      const sendBig = async (importId: string, bytes: Uint8Array) => {
        const s = await web('/api/uploads', me, { method: 'POST', body: JSON.stringify({ name: 'ig.zip', size: bytes.length, purpose: 'import-archive', importId }), headers: { ...RPC, 'content-type': 'application/json' } });
        const { id } = await s.json() as { id: string };
        const p = await web(`/api/uploads/${id}/parts/1`, me, { method: 'PUT', body: bytes as BodyInit, headers: { ...RPC, 'content-length': String(bytes.length) } });
        const { etag } = await p.json() as { etag: string };
        return web(`/api/uploads/${id}/complete`, me, { method: 'POST', body: JSON.stringify({ parts: [{ partNumber: 1, etag }] }), headers: { ...RPC, 'content-type': 'application/json' } });
      };
      const a = await cleared(); const b = await cleared();
      expect((await send(me, a.id, zip(1000))).status).toBe(200);
      expect((await sendBig(b.id, zip(2000))).status).toBe(200);
      expect(await archiveUsage(me.id)).toEqual({ count: 2, bytes: 3000 });
      await sweepImports();
      for (const [j, size] of [[a, 1000], [b, 2000]] as const) {
        const [row] = await db.select().from(t.importJobs).where(o.eq(t.importJobs.id, j.id));
        expect(row!.completedAt).toBeNull();
        expect(row!.stats.tempCleared).toBeUndefined();
        expect(row!.stats.archives).toHaveLength(1); // 지워진 파일 이름은 남기지 않는다
        expect(await storage.exists(row!.stats.archives![0]!)).toBe(size);
      }
      cfg.ARCHIVE_LIMITS.countPerUser = 2;
      expect((await send(me, a.id, zip())).status).toBe(429);
    });

    it('checks free space only when files go to the local disk', async () => {
      const me = await person('zip-disk'); const j = await importJob(me.id);
      cfg.ARCHIVE_LIMITS.minFreeDiskBytes = Number.MAX_SAFE_INTEGER;
      expect((await send(me, j.id, zip())).status).toBe(507);
      expect(await startBig(me, j.id, 100)).toMatchObject({ status: 507, body: { code: 'storage_low' } });
      const { diskShort } = await import('../src/lib/import/quota');
      const pipe = await import('../../../packages/pipeline/src/storage');
      const fakes = await import('../../../packages/pipeline/src/stores/fakes');
      expect(await diskShort(0)).toBe(true);
      pipe.configureStorage(pipe.createR2Storage(fakes.createFakeR2Bucket()));
      try { expect(await diskShort(0)).toBe(false); } finally { pipe.configureStorage(null); }
    });
  });

  describe('photo uploads', () => {
    const png = () => new File([PNG], 'p.png', { type: 'image/png' });
    const fill = async (who: Who) => { const [max, win] = cfg.ABUSE_LIMITS.photoUploadsPerUser; for (let i = 0; i < max; i++) await limits.rateLimited(`photos:${who.id}`, max, win); };
    const mediaCount = async (who: Who) => (await db.select().from(t.media).where(o.eq(t.media.ownerId, who.id))).length;

    it('limits adding photos to a work', async () => {
      const me = await person('photos'); const p = await project(me.id);
      expect((await form('studio', 'addProjectPhotos', [p.id], me, [['photos', png()]])).data).toMatchObject({ ok: true });
      await fill(me);
      expect((await form('studio', 'addProjectPhotos', [p.id], me, [['photos', png()]])).data).toEqual({ error: limits.SLOW_DOWN });
      expect(await mediaCount(me)).toBe(1);
    });

    it('limits saving posts with files, not editing words', async () => {
      const me = await person('posts');
      await fill(me);
      expect((await form('studio', 'savePost', [null, null], me, [['body', 'With a photo'], ['photos', png()]])).data).toEqual({ error: limits.SLOW_DOWN });
      expect(await mediaCount(me)).toBe(0);
      expect(await db.select().from(t.posts).where(o.eq(t.posts.authorId, me.id))).toHaveLength(0);
      expect((await form('studio', 'savePost', [null, null], me, [['body', 'Words only']])).redirect).toMatch(/^\/studio\/posts\?saved=/);
    });
  });
});
