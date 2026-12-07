// 결과를 계정에 보관하기 통합 테스트 (ML-027 · API-10 · D-07, lefa_test DB, 실제 웹 경로 /api/rpc/media-outputs · /api/media/outputs/:id/download · /api/load):
// 내 ready 작업만 · 파일 머리 확인 · 두 번 눌러도 하나 · 남의 것은 404 · 파일 하나 · 전체 · 개수 · 올리기 횟수 한도(env) · 주인만 받는다(Range · inline · 머리) ·
// 지우기 · 목록에서 지우면 사본도 · 정리(기한 · 지운 것 — 줄 · 파일) · 프로젝트를 지워도 남는다 · 계정 삭제 · 데이터 내려받기 · 플래그가 꺼지면 404
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { strFromU8, unzipSync } from 'fflate';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const url = process.env.DATABASE_URL_TEST;

/** 진짜 PNG (w × h, RGBA) — 파일 머리 확인을 그대로 지난다 */
function png(w: number, h: number, seed = 0): Uint8Array {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h); for (let i = 0; i < raw.length; i++) raw[i] = (i * 7 + seed) & 0xff;
  for (let y = 0; y < h; y++) raw[y * (w * 4 + 1)] = 0;
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

describe.skipIf(!url)('media outputs saved to the account', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let outs: typeof import('../src/lib/media-outputs'); let storage: typeof import('../src/lib/storage');
  let limits: typeof import('../src/lib/limits');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b' | 'c', Who> = {} as never;
  let projectId = '';
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  /** 웹의 rpcUpload와 같은 multipart: __args + __<i>:<이름> */
  const save = async (as: Who | null, jobId: string, bytes: Uint8Array | null, name = 'x.png') => {
    const f = new FormData();
    f.set('__args', wire.encode([jobId, { __form: 1 }]));
    if (bytes) f.append('__1:file', new File([new Uint8Array(bytes)], name, { type: 'image/png' }));
    const res = await web('/api/rpc/media-outputs/saveOutput', as, { method: 'POST', body: f, headers: { 'x-lefa-rpc': '1' } });
    return wire.decode<{ data?: any; notFound?: boolean }>(await res.text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const rpc = async (as: Who, mod: string, fn: string, args: unknown[]) => {
    const res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return wire.decode<{ data?: any; notFound?: boolean }>(await res.text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  /** 다 된 v2 내보내기 하나 (브라우저가 만든 것처럼 ready · 크기) */
  const job = async (as: Who, o2: { w?: number; h?: number; status?: 'ready' | 'rendering'; mp?: string | null } = {}) => {
    const [j] = await db.insert(t.mediaJobs).values({ userId: as.id, kind: 'image', format: 'png', aspect: '1:1', status: o2.status ?? 'ready', tokenHash: randomBytes(16).toString('hex'),
      width: o2.w ?? 8, height: o2.h ?? 8, bytes: 200, mediaProjectId: o2.mp === undefined ? (as === who.a ? projectId : null) : o2.mp,
      settings: { v2: { quality: '1080p', fps: 30, frames: 1, seconds: 1, projectRevision: 1, frame: 0 } } }).returning();
    return j!.id;
  };
  const outRow = async (id: string) => (await db.select().from(t.mediaOutputs).where(o.eq(t.mediaOutputs.id, id)))[0];

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-outputs-'));
    process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); outs = await import('../src/lib/media-outputs'); storage = await import('../src/lib/storage'); limits = await import('../src/lib/limits');
    for (const name of ['a', 'b', 'c'] as const) {
      const [u] = await db.insert(t.users).values({ email: `mo-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `MO ${name}`, handle: `mo_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [p] = await db.insert(t.mediaProjects).values({ ownerId: who.a.id, title: 'Steampunk Elephant', aspect: '1:1', durationS: 10, template: 'blank', sourceKind: 'photos' }).returning();
    projectId = p!.id;
  });
  beforeEach(async () => { await limits.resetLimits('media-output:'); });
  afterEach(() => { vi.unstubAllEnvs(); process.env.MEDIA_LAB_V2 = '1'; });

  it('saves a finished export once: checked by its header, named after the project, sha256 kept, expires in keepDays', async () => {
    const id = await job(who.a); const bytes = png(8, 8);
    const r = (await save(who.a, id, bytes)).data;
    expect(r).toMatchObject({ ok: true, output: { jobId: id, kind: 'image', format: 'png', bytes: bytes.length, fileName: 'steampunk-elephant-1x1.png' } });
    const row = await outRow(r.output.id);
    expect(row).toMatchObject({ ownerId: who.a.id, mediaProjectId: projectId, width: 8, height: 8, sha256: createHash('sha256').update(bytes).digest('hex'), storageKey: `outputs/${who.a.id}/${r.output.id}.png`, deletedAt: null });
    expect(Math.round((row!.expiresAt.getTime() - row!.createdAt.getTime()) / 86_400_000)).toBe(30);
    expect(new Uint8Array(await storage.read(row!.storageKey))).toEqual(bytes);
    expect(r.space).toMatchObject({ usedBytes: bytes.length, count: 1 });
    // 두 번 눌러도 하나
    const again = (await save(who.a, id, bytes)).data;
    expect(again.output.id).toBe(r.output.id);
    expect((await db.select().from(t.mediaOutputs).where(o.eq(t.mediaOutputs.jobId, id))).length).toBe(1);
    // 작업 화면 · 프로젝트의 Exports가 사본 · 공간을 읽는다
    const ld = (await load('studio-media-project-job', `/studio/media/projects/${projectId}/exports/${id}`, { id: projectId, jobId: id }, who.a)).data;
    expect(ld?.saved).toMatchObject({ id: r.output.id, url: `/api/media/outputs/${r.output.id}/download` });
    expect(ld?.space).toMatchObject({ count: 1, keepDays: 30 });
    const list = (await load('studio-media-project-exports', `/studio/media/projects/${projectId}/exports`, { id: projectId }, who.a)).data;
    expect(list.saved[id].id).toBe(r.output.id);
    const mine = (await load('studio-media', '/studio/media', {}, who.a)).data;
    expect(mine.saved[id].id).toBe(r.output.id);
  });

  it('only my own ready, listed exports; the file must match the export', async () => {
    const id = await job(who.a);
    // 남의 작업 · 로그인 없이 · 만드는 중 · 없는 id → 찾을 수 없다 (있는지도 알리지 않는다)
    expect((await save(who.b, id, png(8, 8))).data).toMatchObject({ code: 'not_found' });
    expect((await save(null, id, png(8, 8))).data).toMatchObject({ code: 'not_found' });
    expect((await save(who.a, await job(who.a, { status: 'rendering' }), png(8, 8))).data).toMatchObject({ code: 'not_found' });
    expect((await save(who.a, 'nope', png(8, 8))).data).toMatchObject({ code: 'not_found' });
    // 파일이 없거나 · PNG가 아니거나 · 크기가 다르다
    expect((await save(who.a, id, null)).data).toMatchObject({ code: 'bad_file' });
    expect((await save(who.a, id, new TextEncoder().encode('not a picture at all'))).data).toMatchObject({ code: 'bad_file' });
    expect((await save(who.a, id, png(16, 8))).data).toMatchObject({ code: 'bad_file' });
    expect((await db.select().from(t.mediaOutputs).where(o.eq(t.mediaOutputs.jobId, id))).length).toBe(0);
  });

  it('refuses over the per-file size, the total, the count and the upload rate — with the numbers to show', async () => {
    const bytes = png(8, 8);
    vi.stubEnv('MEDIA_OUTPUTS_MAX_FILE_BYTES', String(bytes.length - 1));
    const big = (await save(who.c, await job(who.c), bytes)).data;
    expect(big).toMatchObject({ code: 'too_large', params: { max: '1 KB' } });
    vi.unstubAllEnvs();
    // 전체: 하나는 들어가고 둘째는 넘는다
    vi.stubEnv('MEDIA_OUTPUTS_MAX_TOTAL_BYTES', String(bytes.length + 10));
    expect((await save(who.c, await job(who.c), bytes)).data).toMatchObject({ ok: true });
    const full = (await save(who.c, await job(who.c), bytes)).data;
    expect(full).toMatchObject({ code: 'quota', params: { left: '1 KB', size: '1 KB' }, space: { usedBytes: bytes.length, maxTotalBytes: bytes.length + 10 } });
    expect(full.error).toContain('{left}');
    vi.unstubAllEnvs();
    // 개수
    vi.stubEnv('MEDIA_OUTPUTS_MAX_COUNT', '1');
    expect((await save(who.c, await job(who.c), bytes)).data).toMatchObject({ code: 'count', params: { count: 1 } });
    vi.unstubAllEnvs();
    // 올리기 횟수
    vi.stubEnv('MEDIA_OUTPUTS_UPLOADS_PER_HOUR', '1');
    expect((await save(who.c, await job(who.c), bytes)).data).toMatchObject({ code: 'rate_limited' });
    // 거절된 것은 파일을 남기지 않는다
    const rows = await db.select().from(t.mediaOutputs).where(o.eq(t.mediaOutputs.ownerId, who.c.id));
    expect(rows.length).toBe(1);
    expect(await storage.children(`outputs/${who.c.id}`)).toEqual([`${rows[0]!.id}.png`]);
  });

  it('only the owner downloads it: headers, ranges, inline preview; others and signed-out get 404', async () => {
    const id = await job(who.a); const bytes = png(8, 8, 3);
    const out = (await save(who.a, id, bytes)).data.output;
    const res = await web(out.url, who.a);
    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes);
    expect(Object.fromEntries(['content-type', 'x-content-type-options', 'cache-control', 'content-disposition', 'accept-ranges', 'content-length'].map((h) => [h, res.headers.get(h)]))).toEqual({
      'content-type': 'image/png', 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store', 'content-disposition': 'attachment; filename="steampunk-elephant-1x1.png"',
      'accept-ranges': 'bytes', 'content-length': String(bytes.length),
    });
    const part = await web(out.url, who.a, { headers: { range: 'bytes=0-7' } });
    expect(part.status).toBe(206);
    expect(part.headers.get('content-range')).toBe(`bytes 0-7/${bytes.length}`);
    expect(new Uint8Array(await part.arrayBuffer())).toEqual(bytes.subarray(0, 8));
    expect((await web(out.url, who.a, { headers: { range: `bytes=${bytes.length + 5}-` } })).status).toBe(416);
    expect((await web(`${out.url}?inline=1`, who.a)).headers.get('content-disposition')).toMatch(/^inline;/);
    for (const as of [who.b, null]) {
      const r = await web(out.url, as);
      expect(r.status).toBe(404); expect(r.headers.get('cache-control')).toBe('no-store');
    }
    expect((await web('/api/media/outputs/not-a-uuid/download', who.a)).status).toBe(404);
    // 파일은 /files로는 나가지 않는다
    expect((await web(`/files/outputs/${who.a.id}/${out.id}.png`, who.a)).status).toBe(404);
  });

  it('deleting frees the space at once; others can’t delete it; deleting the export from the list deletes the copy too', async () => {
    const id = await job(who.a); const out = (await save(who.a, id, png(8, 8, 5))).data.output;
    const key = (await outRow(out.id))!.storageKey;
    expect((await rpc(who.b, 'media-outputs', 'deleteOutput', [out.id])).data).toMatchObject({ code: 'not_found' });
    const before = await outs.outputSpace(who.a.id);
    const r = (await rpc(who.a, 'media-outputs', 'deleteOutput', [out.id])).data;
    expect(r.ok).toBe(true);
    expect(r.space.count).toBe(before.count - 1);
    expect(await storage.exists(key)).toBeNull();
    expect((await outRow(out.id))!.deletedAt).not.toBeNull();
    expect((await web(out.url, who.a)).status).toBe(404);
    expect((await rpc(who.a, 'media-outputs', 'deleteOutput', [out.id])).data).toMatchObject({ code: 'not_found' });
    // 지운 뒤에는 다시 보관할 수 있다
    const again = (await save(who.a, id, png(8, 8, 5))).data.output;
    expect(again.id).not.toBe(out.id);
    // 목록에서 내보내기를 지우면 사본도
    expect((await rpc(who.a, 'media-export', 'removeExport', [id])).data).toEqual({ ok: true });
    expect((await outRow(again.id))!.deletedAt).not.toBeNull();
    expect(await storage.exists((await outRow(again.id))!.storageKey)).toBeNull();
  });

  it('the sweep removes expired and deleted copies, rows and files, and running it again is harmless', async () => {
    const live = (await save(who.a, await job(who.a), png(8, 8, 7))).data.output;
    const old = (await save(who.a, await job(who.a), png(8, 8, 8))).data.output;
    const gone = (await save(who.a, await job(who.a), png(8, 8, 9))).data.output;
    await db.update(t.mediaOutputs).set({ expiresAt: new Date(Date.now() - 1000) }).where(o.eq(t.mediaOutputs.id, old.id));
    await db.update(t.mediaOutputs).set({ deletedAt: new Date() }).where(o.eq(t.mediaOutputs.id, gone.id)); // 파일 지우기가 실패한 것처럼 — 파일은 남아 있다
    const keys = { old: (await outRow(old.id))!.storageKey, gone: (await outRow(gone.id))!.storageKey, live: (await outRow(live.id))!.storageKey };
    // 기한이 지난 것은 정리 전에도 받을 수 없고 공간에 세지 않는다
    expect((await web(old.url, who.a)).status).toBe(404);
    expect(await outs.sweepOutputs()).toBeGreaterThanOrEqual(2);
    expect(await outRow(old.id)).toBeUndefined(); expect(await outRow(gone.id)).toBeUndefined();
    expect(await storage.exists(keys.old)).toBeNull(); expect(await storage.exists(keys.gone)).toBeNull();
    expect(await storage.exists(keys.live)).not.toBeNull();
    expect(await outs.sweepOutputs()).toBe(0);
    expect((await web(live.url, who.a)).status).toBe(200);
    // 워커의 정리 작업이 부른다
    const sweepSrc = readFileSync(new URL('../../worker/src/sweep.ts', import.meta.url), 'utf8');
    expect(sweepSrc).toContain('await sweepOutputs()');
  });

  it('deleting the project keeps the copy until it expires', async () => {
    const [p] = await db.insert(t.mediaProjects).values({ ownerId: who.a.id, title: 'Short lived', aspect: '1:1', durationS: 10, template: 'blank', sourceKind: 'photos' }).returning();
    const out = (await save(who.a, await job(who.a, { mp: p!.id }), png(8, 8, 11))).data.output;
    expect(out.fileName).toBe('short-lived-1x1.png');
    expect((await rpc(who.a, 'media-projects', 'deleteMediaProject', [p!.id])).data).toMatchObject({ ok: true });
    expect(await outRow(out.id)).toMatchObject({ mediaProjectId: null, deletedAt: null });
    const res = await web(out.url, who.a);
    expect(res.status).toBe(200); expect(res.headers.get('content-disposition')).toContain('short-lived-1x1.png');
  });

  it('the data download lists saved copies: name, kind, size, expiry', async () => {
    const ex = await import('../src/lib/data-export');
    const id = await job(who.b, { mp: null }); const bytes = png(8, 8, 13);
    const out = (await save(who.b, id, bytes)).data.output;
    const e = await ex.requestExport(who.b.id);
    await ex.buildExport(e.id);
    const files = unzipSync(new Uint8Array(readFileSync(storage.storagePath(`exports/${who.b.id}/${e.id}.zip`))));
    const data = JSON.parse(strFromU8(files['lefa-data.json']!));
    expect(data.mediaOutputs).toEqual([expect.objectContaining({ name: out.fileName, kind: 'image', format: 'png', bytes: bytes.length, expires_at: expect.any(String) })]);
    expect(strFromU8(files['README.txt']!)).toContain('mediaOutputs');
  });

  it('deleting the account removes the rows and the files', async () => {
    const del = await import('../src/lib/account-delete');
    const out = (await save(who.c, await job(who.c), png(8, 8, 17))).data;
    expect(out).toMatchObject({ ok: true });
    const key = (await outRow(out.output.id))!.storageKey;
    expect(await del.deleteAccount(who.c.id)).toMatchObject({ ok: true });
    expect((await db.select().from(t.mediaOutputs).where(o.eq(t.mediaOutputs.ownerId, who.c.id))).length).toBe(0);
    expect(await storage.exists(key)).toBeNull();
    expect(await storage.children(`outputs/${who.c.id}`)).toEqual([]);
  });

  it('with MEDIA_LAB_V2 off there are no actions and no downloads', async () => {
    const out = (await save(who.a, await job(who.a), png(8, 8, 19))).data.output;
    process.env.MEDIA_LAB_V2 = '';
    expect((await save(who.a, await job(who.a), png(8, 8, 21))).notFound).toBe(true);
    expect((await web(out.url, who.a)).status).toBe(404);
  });
});
