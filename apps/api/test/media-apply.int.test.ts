// Studio IA v2 S7 · 결과를 작품에 적용 — 실제 웹 경로 (/api/rpc/media-outputs/applyOutput · /api/load/studio-project · studio-media-project-job, lefa_test DB):
// 주인만(남의 것 · 로그인 안 함은 아무것도 쓰지 않는다) · 두 번 적용 = 사진 하나 · 두 작품에 적용 = media 하나 · 표지로 사용 = 갤러리 맨 앞(옛 표지는 2번) · 샘플 거절 · 기한 지남 EXPIRED ·
// 표지 충돌은 아무것도 쓰지 않는다 · 공개 작품은 고치는 쪽에만 · 작업 화면의 apply(작품 갤러리 · 이미 넣은 것) · 결과의 usedIn ·
// 작품 화면의 편집 작업 줄(v2 켜짐일 때만 · 내 것 · 보관 뺌) · ?from=media&mp=는 내 것이고 이 작품에 이어진 것만 · MEDIA_LAB=0이면 액션은 404이고 작품 화면은 그대로
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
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

describe.skipIf(!url)('applying a Media Lab result to a work (Studio IA v2 S7)', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage'); let pm: typeof import('../src/lib/published-media');
  type Who = { id: string; cookie: string };
  const stamp = Date.now(); let n = 0;
  const who: Record<'a' | 'b', Who> = {} as never;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 11) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, path: string, as: Who | null, params: Record<string, string> = {}, sp: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path, ...sp })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const apply = async (as: Who | null, ...args: unknown[]) => {
    const res = await web('/api/rpc/media-outputs/applyOutput', as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return { status: res.status, ...wire.decode<{ data?: any; notFound?: boolean }>(await res.text()) }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const photo = async (owner: string) => {
    const key = `media/${owner}/${randomUUID()}.png`; await storage.put(key, png(8, 8, ++n));
    return (await db.insert(t.media).values({ ownerId: owner, kind: 'image', storageKey: key, mime: 'image/png', width: 8, height: 8, bytes: 100 }).returning())[0]!.id;
  };
  const work = async (owner: string, v: { published?: boolean; photos?: string[] } = {}) => {
    const [p] = await db.insert(t.projects).values({ ownerId: owner, title: `Apply work ${++n}`, slug: `ia-s7-${stamp}-${n}`, status: v.published ? 'published' : 'draft', visibility: 'public',
      publishedAt: v.published ? new Date() : null, permissions: t.DEFAULT_PERMISSIONS }).returning();
    const ids = v.photos ?? [];
    if (ids.length) {
      await db.insert(t.projectMedia).values(ids.map((m, i) => ({ projectId: p!.id, mediaId: m, position: i })));
      await db.update(t.projects).set({ coverMediaId: ids[0] }).where(o.eq(t.projects.id, p!.id));
    }
    if (v.published) await pm.publishMedia(p!.id);
    return p!.id;
  };
  /** 작품에 이어진 Media Lab 작업 + 다 된 스틸 내보내기 + 계정에 보관한 사본 */
  const result = async (owner: string, workId: string | null, v: { source?: 'work' | 'sample'; expired?: boolean; status?: 'draft' | 'archived' } = {}) => {
    const [mp] = await db.insert(t.mediaProjects).values({ ownerId: owner, title: `Cover edit ${++n}`, aspect: '1:1', durationS: 10, template: 'detail_reveal', sourceKind: v.source ?? 'work',
      workId, entry: workId ? { intent: 'cover', origin: 'showcase' } : null, status: v.status ?? 'draft' }).returning();
    const [job] = await db.insert(t.mediaJobs).values({ userId: owner, kind: 'image', format: 'png', aspect: '1:1', status: 'ready', tokenHash: randomBytes(16).toString('hex'), width: 8, height: 8, bytes: 200,
      mediaProjectId: mp!.id, snapshot: { scenes: [{ id: 's0', kind: 'media' }], assets: [] } as never,
      settings: { v2: { quality: '1080p', fps: 30, frames: 1, seconds: 0, projectRevision: 0, frame: null } } as never }).returning();
    const id = randomUUID(); const key = `outputs/${owner}/${id}.png`; const bytes = png(8, 8, ++n); await storage.put(key, bytes);
    await db.insert(t.mediaOutputs).values({ id, ownerId: owner, mediaProjectId: mp!.id, jobId: job!.id, kind: 'image', format: 'png', aspect: '1:1', width: 8, height: 8, bytes: bytes.length,
      fileName: 'cover-1x1.png', storageKey: key, sha256: 'x', expiresAt: new Date(Date.now() + (v.expired ? -1 : 1) * 86_400_000) });
    return { id, jobId: job!.id, mpId: mp!.id };
  };
  const galleryOf = async (p: string) => (await db.select().from(t.projectMedia).where(o.eq(t.projectMedia.projectId, p)).orderBy(t.projectMedia.position)).map((r) => r.mediaId);
  const publishedOf = async (p: string) => (await db.select().from(t.projectMediaPublished).where(o.eq(t.projectMediaPublished.projectId, p)).orderBy(t.projectMediaPublished.position)).map((r) => r.mediaId);
  const coverOf = async (p: string) => (await db.select({ c: t.projects.coverMediaId, pc: t.projects.publishedCoverMediaId }).from(t.projects).where(o.eq(t.projects.id, p)))[0]!;
  const fromOutput = async (outputId: string) => db.select().from(t.media).where(o.eq(t.media.outputId, outputId));

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-apply-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage'); pm = await import('../src/lib/published-media');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `apply-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Apply ${name}`, handle: `ap_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    process.env.MEDIA_LAB_V2 = '1';
  });
  afterEach(() => { process.env.MEDIA_LAB_V2 = '1'; delete process.env.MEDIA_LAB; });

  it('owner only: someone else, a stranger’s work, or nobody signed in writes nothing', async () => {
    const mine = await work(who.a.id, { photos: [await photo(who.a.id)] }); const theirs = await work(who.b.id, { photos: [await photo(who.b.id)] });
    const out = await result(who.a.id, mine);
    expect((await apply(who.b, out.id, theirs, 'gallery')).data).toMatchObject({ code: 'NOT_FOUND' }); // 남의 결과
    expect((await apply(who.a, out.id, theirs, 'gallery')).data).toMatchObject({ code: 'NOT_FOUND' }); // 남의 작품
    expect((await apply(null, out.id, mine, 'gallery')).data).toMatchObject({ error: 'Log in first.' });
    expect(await fromOutput(out.id)).toHaveLength(0);
    expect(await galleryOf(theirs)).toHaveLength(1);
  });

  it('applying twice is one photo; a second work gets the same media; the result says where it’s used', async () => {
    const P = await photo(who.a.id); const w1 = await work(who.a.id, { photos: [P] }); const w2 = await work(who.a.id);
    const out = await result(who.a.id, w1);
    const r1 = (await apply(who.a, out.id, w1, 'gallery')).data; const r2 = (await apply(who.a, out.id, w1, 'gallery')).data;
    expect(r1).toMatchObject({ ok: true, added: true }); expect(r2).toEqual({ ok: true, mediaId: r1.mediaId, added: false });
    expect(await galleryOf(w1)).toEqual([P, r1.mediaId]);
    expect((await coverOf(w1)).c).toBe(P); // 갤러리에 추가는 표지를 바꾸지 않는다
    expect((await apply(who.a, out.id, w2, 'gallery')).data).toEqual({ ok: true, mediaId: r1.mediaId, added: true });
    expect(await fromOutput(out.id)).toHaveLength(1);
    const job = await load('studio-media-project-job', `/studio/media/projects/${out.mpId}/exports/${out.jobId}`, who.a, { id: out.mpId, jobId: out.jobId });
    expect(job.data.saved).toMatchObject({ id: out.id, usedIn: 2 });
    expect(job.data.apply).toMatchObject({ work: { id: w1, coverId: P, published: false }, applied: { mediaId: r1.mediaId, inGallery: true, isCover: false } });
    expect(job.data.apply.gallery.map((g: { id: string }) => g.id)).toEqual([P, r1.mediaId]);
  });

  it('Use as cover puts the result first and makes it the cover; the old cover stays as photo 2; again changes nothing', async () => {
    const A = await photo(who.a.id); const B = await photo(who.a.id); const w = await work(who.a.id, { photos: [A, B] });
    const out = await result(who.a.id, w);
    const r = (await apply(who.a, out.id, w, 'cover', A)).data;
    expect(r).toMatchObject({ ok: true, added: true });
    expect(await galleryOf(w)).toEqual([r.mediaId, A, B]);
    expect((await coverOf(w)).c).toBe(r.mediaId);
    expect((await apply(who.a, out.id, w, 'cover', r.mediaId)).data).toEqual({ ok: true, mediaId: r.mediaId, added: false });
    expect(await galleryOf(w)).toEqual([r.mediaId, A, B]);
    // 이미 갤러리 끝에 있는 결과를 표지로 쓰면 맨 앞으로 옮긴다 (줄은 늘지 않는다)
    const w2 = await work(who.a.id, { photos: [A, B] }); const out2 = await result(who.a.id, w2);
    const g = (await apply(who.a, out2.id, w2, 'gallery')).data;
    expect(await galleryOf(w2)).toEqual([A, B, g.mediaId]);
    expect((await apply(who.a, out2.id, w2, 'cover', A)).data).toEqual({ ok: true, mediaId: g.mediaId, added: false });
    expect(await galleryOf(w2)).toEqual([g.mediaId, A, B]);
  });

  it('a changed cover, a sample, or an expired copy writes nothing', async () => {
    const A = await photo(who.a.id); const B = await photo(who.a.id); const w = await work(who.a.id, { photos: [A, B] });
    const out = await result(who.a.id, w);
    expect((await apply(who.a, out.id, w, 'cover', B)).data).toMatchObject({ code: 'COVER_CHANGED' }); // 본 표지는 B — 지금은 A
    expect((await apply(who.a, out.id, w, 'cover', null)).data).toMatchObject({ code: 'COVER_CHANGED' });
    expect(await galleryOf(w)).toEqual([A, B]); expect((await coverOf(w)).c).toBe(A);
    expect(await fromOutput(out.id)).toHaveLength(0);
    const sample = await result(who.a.id, w, { source: 'sample' });
    expect((await apply(who.a, sample.id, w, 'cover', A)).data).toMatchObject({ code: 'SAMPLE' });
    const old = await result(who.a.id, w, { expired: true });
    expect((await apply(who.a, old.id, w, 'gallery')).data).toMatchObject({ code: 'EXPIRED' });
    expect(await galleryOf(w)).toEqual([A, B]);
  });

  it('a re-saved copy that expired still uses the photo already made from the same export', async () => {
    const A = await photo(who.a.id); const w = await work(who.a.id, { photos: [A] }); const w2 = await work(who.a.id);
    const out = await result(who.a.id, w);
    const first = (await apply(who.a, out.id, w, 'gallery')).data;
    await db.update(t.mediaOutputs).set({ deletedAt: new Date() }).where(o.eq(t.mediaOutputs.id, out.id));
    const again = randomUUID(); const key = `outputs/${who.a.id}/${again}.png`; await storage.put(key, png(8, 8, ++n));
    await db.insert(t.mediaOutputs).values({ id: again, ownerId: who.a.id, mediaProjectId: out.mpId, jobId: out.jobId, kind: 'image', format: 'png', aspect: '1:1', width: 8, height: 8, bytes: 100,
      fileName: 'cover-1x1.png', storageKey: key, sha256: 'x', expiresAt: new Date(Date.now() - 1000) });
    expect((await apply(who.a, again, w2, 'gallery')).data).toEqual({ ok: true, mediaId: first.mediaId, added: true });
  });

  it('a public work changes only on the editing side until Publish changes', async () => {
    const A = await photo(who.a.id); const w = await work(who.a.id, { published: true, photos: [A] });
    await db.update(t.projects).set({ publishedCoverMediaId: A }).where(o.eq(t.projects.id, w));
    const out = await result(who.a.id, w);
    const r = (await apply(who.a, out.id, w, 'cover', A)).data;
    expect(await galleryOf(w)).toEqual([r.mediaId, A]);
    expect(await publishedOf(w)).toEqual([A]);
    expect(await coverOf(w)).toEqual({ c: r.mediaId, pc: A });
    const job = await load('studio-media-project-job', `/studio/media/projects/${out.mpId}/exports/${out.jobId}`, who.a, { id: out.mpId, jobId: out.jobId });
    expect(job.data.apply.work).toMatchObject({ published: true, space: false });
    // 창작자 공간이 켜져 있으면 화면은 게시 확인 화면을 안내한다
    vi.stubEnv('CREATOR_SPACE_ENABLED', '1');
    try {
      const on = await load('studio-media-project-job', `/studio/media/projects/${out.mpId}/exports/${out.jobId}`, who.a, { id: out.mpId, jobId: out.jobId });
      expect(on.data.apply.work.space).toBe(true);
    } finally { vi.unstubAllEnvs(); }
  });

  it('the work editor lists my linked edit jobs (newest first, archived left out) and trusts ?mp= only when it’s mine and linked', async () => {
    const w = await work(who.a.id); const other = await work(who.a.id);
    const jobs = [];
    for (let i = 0; i < 4; i++) jobs.push(await result(who.a.id, w));
    const archived = await result(who.a.id, w, { status: 'archived' });
    const elsewhere = await result(who.a.id, other); const theirs = await result(who.b.id, await work(who.b.id));
    await db.update(t.mediaProjects).set({ updatedAt: new Date(Date.now() + 60_000) }).where(o.eq(t.mediaProjects.id, archived.mpId)); // 가장 최근이지만 보관함
    const path = `/studio/projects/${w}`;
    const r = await load('studio-project', path, who.a, { id: w }, { from: 'media', mp: jobs[0]!.mpId });
    expect(r.data.mediaJobs.map((j: { id: string }) => j.id)).toEqual([jobs[3]!.mpId, jobs[2]!.mpId, jobs[1]!.mpId]);
    expect(r.data.mediaJobs[0].entry).toEqual({ intent: 'cover', origin: 'showcase' });
    expect(r.data.mediaJobs[0].total).toBe(4); // 줄은 3개여도 카드 제목은 이어진 작업 수 (보관함 빼고)
    // 작업이 담은 사진 (작품 화면이 "이 사진에 이미 작업이 있는지" 본다)
    const P = await photo(who.a.id);
    await db.insert(t.mediaProjectAssets).values({ projectId: jobs[3]!.mpId, kind: 'image', name: 'p.png', mediaId: P, status: 'ready' });
    expect((await load('studio-project', path, who.a, { id: w })).data.mediaJobs.map((j: { mediaIds: string[] }) => j.mediaIds)).toEqual([[P], [], []]);
    expect(r.data.returned).toBe(jobs[0]!.mpId); // 줄에 없는 오래된 작업이어도 내 것이고 이어져 있으면
    for (const mp of [elsewhere.mpId, theirs.mpId, 'junk']) expect((await load('studio-project', path, who.a, { id: w }, { from: 'media', mp })).data.returned).toBeNull();
    expect((await load('studio-project', path, who.a, { id: w }, { mp: jobs[0]!.mpId })).data.returned).toBeNull(); // from=media가 없으면
    expect((await load('studio-project', path, who.b, { id: w })).notFound).toBe(true);
  });

  it('with Media Lab v2 or Media Lab off: no apply action, and the work editor reads no media projects but still works', async () => {
    const A = await photo(who.a.id); const w = await work(who.a.id, { photos: [A] }); const out = await result(who.a.id, w);
    for (const env of [{ MEDIA_LAB_V2: '0' }, { MEDIA_LAB: '0' }]) {
      Object.assign(process.env, env);
      const r = await apply(who.a, out.id, w, 'gallery');
      expect(r.status).toBe(404);
      const page = await load('studio-project', `/studio/projects/${w}`, who.a, { id: w }, { from: 'media', mp: out.mpId });
      expect(page.data).toMatchObject({ mediaJobs: [], returned: null, own: [{ id: A }] });
      delete process.env.MEDIA_LAB; process.env.MEDIA_LAB_V2 = '1';
    }
    expect(await galleryOf(w)).toEqual([A]);
    expect(await fromOutput(out.id)).toHaveLength(0);
  });
});
