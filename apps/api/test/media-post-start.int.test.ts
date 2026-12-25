// Media Lab 결과로 글쓰기 — 실제 웹 경로 (/api/rpc/media-outputs/startPost · /api/load/studio-post-new · /api/rpc/studio/savePost, lefa_test DB):
// 주인만(남의 결과 · 로그인 안 함은 아무것도 쓰지 않는다) · 이미지 · 영상 둘 다 내 media로 옮겨 새 글 화면 주소가 그것을 가리킨다 · 두 번 눌러도 media 하나 (작품 적용과 같은 줄) ·
// 작품에 이어진 프로젝트만 project를 붙이고 작품 없는 프로젝트 · 지워진 작품은 없이 · 샘플 · 출처 모름 · 큰 영상 · 기한 지남 거절 · 새 글 화면의 미리 채움(남의 media · 모르는 종류는 버림) ·
// 글을 저장하기 전에는 글이 생기지 않고, 저장하면 결과가 붙는다 (남의 media id는 붙지 않는다)
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UUIDISH = '11111111-1111-1111-1111-11111111111';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

function png(w: number, h: number, seed = 0): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h); for (let i = 0; i < raw.length; i++) raw[i] = (i * 7 + seed) & 0xff;
  for (let y = 0; y < h; y++) raw[y * (w * 4 + 1)] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
/** 영상 파일처럼 보이는 바이트 (이 경로는 파일을 그대로 옮긴다 — 형식은 보관할 때 이미 확인했다) */
/** moov 안에 위치 같은 메모(udta)가 든 영상 — 복사본에서는 지워져야 한다 */
const box = (type: string, body: Buffer) => { const h = Buffer.alloc(8); h.writeUInt32BE(8 + body.length); h.write(type, 4, 'latin1'); return Buffer.concat([h, body]); };
const TAGGED = Buffer.concat([box('ftyp', Buffer.from('isom\0\0\0\0isom')), box('moov', box('udta', Buffer.from('GPS+37.5665+126.9780')))]);
const fakeMp4 = (seed: number) => Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(12, seed)]);

describe.skipIf(!url)('writing a post from a Media Lab result', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage');
  type Who = { id: string; cookie: string };
  const stamp = Date.now(); let n = 0;
  const who: Record<'a' | 'b', Who> = {} as never;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 41) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, path: string, as: Who | null, sp: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: '{}', __path: path, ...sp })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const start = async (as: Who | null, ...args: unknown[]) => {
    const res = await web('/api/rpc/media-outputs/startPost', as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return { status: res.status, ...wire.decode<{ data?: any; notFound?: boolean }>(await res.text()) }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const apply = async (as: Who | null, ...args: unknown[]) => wire.decode<{ data?: any }>(await (await web('/api/rpc/media-outputs/applyOutput', as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text());
  /** useActionState 꼴의 폼 액션 (폼 칸은 __0:이름) */
  const savePost = async (as: Who, fields: [string, string][]) => {
    const body = new FormData(); body.set('__args', wire.encode([null, null, { __form: 0 }]));
    for (const [k, v] of fields) body.append(`__0:${k}`, v);
    return wire.decode<{ data?: any; redirect?: string }>(await (await web('/api/rpc/studio/savePost', as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } })).text());
  };
  const work = async (owner: string) => {
    const [p] = await db.insert(t.projects).values({ ownerId: owner, title: `Post work ${++n}`, slug: `m2p-${stamp}-${n}`, status: 'draft', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS }).returning();
    return p!.id;
  };
  /** 다 된 내보내기 + 계정에 보관한 사본. 영상이면 mp4 (video: bytes로 크기를 속일 수 있다 — 파일은 작다) */
  const result = async (owner: string, workId: string | null, v: { video?: boolean; tagged?: boolean; source?: 'work' | 'sample'; expired?: boolean; noSnapshot?: boolean; bytes?: number } = {}) => {
    const [mp] = await db.insert(t.mediaProjects).values({ ownerId: owner, title: `Post source ${++n}`, aspect: '9:16', durationS: 10, template: 'detail_reveal', sourceKind: v.source ?? 'work',
      workId, entry: workId ? { intent: 'promo', origin: 'showcase' } : null, status: 'draft' }).returning();
    const format = v.video ? 'mp4' : 'png';
    const [job] = await db.insert(t.mediaJobs).values({ userId: owner, kind: v.video ? 'video' : 'image', format, aspect: '9:16', status: 'ready', tokenHash: randomBytes(16).toString('hex'), width: 8, height: 8, bytes: 200,
      mediaProjectId: mp!.id, snapshot: (v.noSnapshot ? null : { scenes: [{ id: 's0', kind: 'media' }], assets: [] }) as never,
      settings: { v2: { quality: '1080p', fps: 30, frames: v.video ? 300 : 1, seconds: v.video ? 10 : 0, projectRevision: 0, frame: null } } as never }).returning();
    const id = randomUUID(); const key = `outputs/${owner}/${id}.${format}`; const bytes = v.video ? (v.tagged ? Buffer.from(TAGGED) : fakeMp4(++n)) : png(8, 8, ++n); await storage.put(key, bytes);
    await db.insert(t.mediaOutputs).values({ id, ownerId: owner, mediaProjectId: mp!.id, jobId: job!.id, kind: v.video ? 'video' : 'image', format, aspect: '9:16', width: 8, height: 8, durationMs: v.video ? 10_000 : null,
      bytes: v.bytes ?? bytes.length, fileName: `clip.${format}`, storageKey: key, sha256: 'x', expiresAt: new Date(Date.now() + (v.expired ? -1 : 1) * 86_400_000) });
    return { id, jobId: job!.id, mpId: mp!.id };
  };
  const fromOutput = async (outputId: string) => db.select().from(t.media).where(o.eq(t.media.outputId, outputId));
  const postsOf = async (owner: string) => db.select().from(t.posts).where(o.eq(t.posts.authorId, owner));

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-m2p-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `m2p-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `M2p ${name}`, handle: `m2p_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    process.env.MEDIA_LAB_V2 = '1';
  });
  afterEach(() => { process.env.MEDIA_LAB_V2 = '1'; delete process.env.MEDIA_LAB; });

  it('owner only: someone else’s result, a stranger, a bad id or a bad kind writes nothing', async () => {
    const w = await work(who.a.id); const out = await result(who.a.id, w);
    expect((await start(who.b, out.id, 'progress')).data).toMatchObject({ code: 'NOT_FOUND' });
    expect((await start(null, out.id, 'progress')).data).toMatchObject({ error: 'Log in first.' });
    expect((await start(who.a, 'not-an-id', 'progress')).data).toMatchObject({ code: 'NOT_FOUND' });
    expect((await start(who.a, randomUUID(), 'progress')).data).toMatchObject({ code: 'NOT_FOUND' });
    expect((await start(who.a, out.id, 'poster')).data).toMatchObject({ code: 'NOT_FOUND' });
    expect(await fromOutput(out.id)).toHaveLength(0);
    expect(await postsOf(who.a.id)).toHaveLength(0);
  });

  it('an image becomes one media of mine, the address carries kind · media · work, and pressing again (or applying to the work) reuses it', async () => {
    const w = await work(who.a.id); const out = await result(who.a.id, w);
    const r = (await start(who.a, out.id, 'showcase')).data;
    expect(r).toMatchObject({ ok: true });
    expect(r.href).toBe(`/studio/posts/new?kind=showcase&media=${r.mediaId}&project=${w}`);
    const rows = await fromOutput(out.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: r.mediaId, ownerId: who.a.id, kind: 'image', mime: 'image/png', outputId: out.id, derivation: { kind: 'output', outputId: out.id, jobId: out.jobId, mediaProjectId: out.mpId } });
    expect(await storage.exists(rows[0]!.storageKey)).toBeTruthy();
    expect(await postsOf(who.a.id)).toHaveLength(0); // 글은 만들지 않는다
    expect((await start(who.a, out.id, 'progress')).data).toMatchObject({ ok: true, mediaId: r.mediaId });
    expect((await apply(who.a, out.id, w, 'gallery')).data).toMatchObject({ ok: true, mediaId: r.mediaId });
    expect(await fromOutput(out.id)).toHaveLength(1);
  });

  it('a video becomes a video media with its length and size, the file is copied, and the work gallery still refuses it', async () => {
    const w = await work(who.a.id); const out = await result(who.a.id, w, { video: true });
    const r = (await start(who.a, out.id, 'progress')).data;
    expect(r).toMatchObject({ ok: true });
    const [m] = await fromOutput(out.id);
    expect(m).toMatchObject({ id: r.mediaId, ownerId: who.a.id, kind: 'video', mime: 'video/mp4', width: 8, height: 8, durationS: 10 });
    expect(m!.storageKey).toMatch(new RegExp(`^media/${who.a.id}/.+\\.mp4$`));
    expect((await storage.read(m!.storageKey)).length).toBeGreaterThan(8);
    expect((await start(who.a, out.id, 'general')).data).toMatchObject({ ok: true, mediaId: r.mediaId });
    expect(await fromOutput(out.id)).toHaveLength(1);
    expect((await apply(who.a, out.id, w, 'gallery')).data).toMatchObject({ code: 'NOT_IMAGE' }); // 갤러리는 여전히 이미지만
  });

  it('the copied video has its location and device notes wiped, like an uploaded one (the saved copy is left as it was)', async () => {
    const out = await result(who.a.id, null, { video: true, tagged: true });
    const r = (await start(who.a, out.id, 'general')).data;
    const [m] = await fromOutput(out.id);
    const copy = await storage.readBuffer(m!.storageKey); const original = await storage.readBuffer(`outputs/${who.a.id}/${out.id}.mp4`);
    expect(r.ok).toBe(true);
    expect(original.includes('GPS+37.5665')).toBe(true);
    expect(copy.length).toBe(original.length);
    expect(copy.includes('GPS+37.5665')).toBe(false);
    expect(copy.includes(Buffer.from('udta'))).toBe(false);
  });

  it('a project without a work, or whose work was deleted, opens a post without a work', async () => {
    const out = await result(who.a.id, null); const r = (await start(who.a, out.id, 'general')).data;
    expect(r.href).toBe(`/studio/posts/new?kind=general&media=${r.mediaId}`);
    const w = await work(who.a.id); const linked = await result(who.a.id, w, { video: true });
    await db.delete(t.projects).where(o.eq(t.projects.id, w)); // 지우면 media_projects.work_id가 비워진다
    const r2 = (await start(who.a, linked.id, 'progress')).data;
    expect(r2.href).toBe(`/studio/posts/new?kind=progress&media=${r2.mediaId}`);
  });

  it('a sample, an unknown source, a too-large video or an expired copy is refused and writes nothing', async () => {
    const w = await work(who.a.id);
    const sample = await result(who.a.id, w, { source: 'sample' }); const unknown = await result(who.a.id, w, { noSnapshot: true });
    const big = await result(who.a.id, w, { video: true, bytes: 101 * 1024 * 1024 }); const bigImage = await result(who.a.id, w, { bytes: 21 * 1024 * 1024 }); const old = await result(who.a.id, w, { expired: true });
    expect((await start(who.a, sample.id, 'progress')).data).toMatchObject({ code: 'SAMPLE', error: 'This was made from a sample model, so it can’t be used in a post.' });
    expect((await start(who.a, unknown.id, 'progress')).data).toMatchObject({ code: 'UNKNOWN_SOURCE' });
    expect((await start(who.a, big.id, 'progress')).data).toMatchObject({ code: 'TOO_LARGE', error: 'This video is larger than 100 MB.' });
    expect((await start(who.a, bigImage.id, 'progress')).data).toMatchObject({ code: 'TOO_LARGE', error: 'This image is larger than 20 MB.' });
    expect((await start(who.a, old.id, 'progress')).data).toMatchObject({ code: 'EXPIRED' });
    for (const x of [sample, unknown, big, bigImage, old]) expect(await fromOutput(x.id)).toHaveLength(0);
  });

  it('a copy that expired still opens the post when a photo was already made from the same export', async () => {
    const w = await work(who.a.id); const out = await result(who.a.id, w);
    const first = (await start(who.a, out.id, 'progress')).data;
    await db.update(t.mediaOutputs).set({ expiresAt: new Date(Date.now() - 1000) }).where(o.eq(t.mediaOutputs.id, out.id));
    expect((await start(who.a, out.id, 'progress')).data).toMatchObject({ ok: true, mediaId: first.mediaId });
  });

  it('the new post screen fills in kind and media, and drops a stranger’s media, an unknown kind or a document', async () => {
    const w = await work(who.a.id); const out = await result(who.a.id, w, { video: true });
    const r = (await start(who.a, out.id, 'showcase')).data;
    const ok = await load('studio-post-new', '/studio/posts/new', who.a, { kind: 'showcase', media: r.mediaId, project: w });
    expect(ok.data).toMatchObject({ presetKind: 'showcase', presetProject: w, presetMedia: { id: r.mediaId, kind: 'video', width: 8, height: 8, durationS: 10 } });
    expect(ok.data.presetMedia.url).toMatch(/^\/files\//);
    expect((await load('studio-post-new', '/studio/posts/new', who.b, { kind: 'showcase', media: r.mediaId })).data).toMatchObject({ presetKind: 'showcase', presetMedia: null });
    expect((await load('studio-post-new', '/studio/posts/new', who.a, { kind: 'nonsense', media: 'nope' })).data).toMatchObject({ presetKind: null, presetMedia: null });
    const key = `media/${who.a.id}/${randomUUID()}.pdf`; await storage.put(key, Buffer.from('%PDF-1.4'));
    const [doc] = await db.insert(t.media).values({ ownerId: who.a.id, kind: 'document', storageKey: key, mime: 'application/pdf', bytes: 8 }).returning();
    expect((await load('studio-post-new', '/studio/posts/new', who.a, { media: doc!.id })).data.presetMedia).toBeNull();
    expect((await load('studio-post-new', '/studio/posts/new', null, { media: r.mediaId })).data ?? null).not.toMatchObject({ presetMedia: expect.anything() });
  });

  it('a media value that only looks like a uuid is ignored and the new post screen still opens', async () => {
    for (const bad of ['abcdefabcdefabcdefabcdefabcdefabcdef', '-'.repeat(36), '1'.repeat(36), 'not-a-uuid', `${UUIDISH}'`]) {
      const r = await load('studio-post-new', '/studio/posts/new', who.a, { media: bad, kind: 'progress' });
      expect(r.data, bad).toMatchObject({ presetKind: 'progress', presetMedia: null });
    }
  });

  it('saving the prefilled post attaches the result; someone else’s media id is not attached', async () => {
    const w = await work(who.a.id); const out = await result(who.a.id, w);
    const r = (await start(who.a, out.id, 'progress')).data;
    const key = `media/${who.b.id}/${randomUUID()}.png`; await storage.put(key, png(8, 8, ++n));
    const [theirs] = await db.insert(t.media).values({ ownerId: who.b.id, kind: 'image', storageKey: key, mime: 'image/png', width: 8, height: 8, bytes: 100 }).returning();
    await savePost(who.a, [['kind', 'progress'], ['visibility', 'draft'], ['body', 'Made in Media Lab'], ['projectId', w], ['keep', r.mediaId], ['order', `keep:${r.mediaId}`], ['keep', theirs!.id], ['order', `keep:${theirs!.id}`]]);
    const [post] = await postsOf(who.a.id);
    expect(post).toMatchObject({ kind: 'progress', visibility: 'draft', projectId: w, body: 'Made in Media Lab' });
    const attached = await db.select().from(t.postMedia).where(o.eq(t.postMedia.postId, post!.id)).orderBy(t.postMedia.position);
    expect(attached.map((a) => [a.mediaId, a.position])).toEqual([[r.mediaId, 0]]);
  });

  it('with Media Lab v2 off the action is gone', async () => {
    const w = await work(who.a.id); const out = await result(who.a.id, w);
    process.env.MEDIA_LAB_V2 = '0'; process.env.MEDIA_LAB = '0';
    expect((await start(who.a, out.id, 'progress')).status).toBe(404);
    expect(await fromOutput(out.id)).toHaveLength(0);
  });
});
