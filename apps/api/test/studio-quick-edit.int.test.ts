// Studio IA v2 빠른 편집 (S5) 통합 테스트 (lefa_test DB, 실제 웹 경로 /api/rpc · /api/load): cropProjectPhoto · restoreProjectPhoto · photoUses.
// 주인만(남은 404 · 쓰기 없음) · 같은 자리 · 표지는 다듬은 사진이 표지였을 때만 · 동시에 두 번 = 하나만(GALLERY_CHANGED, 고아 파일 없음) ·
// 파생본은 최초 원본의 kind · credit · origin · 크롭 검증(범위 · 모양 · 긴 변 · 횟수) · 원본 복구 · 공개 작품은 고치는 쪽만(공개 JSON 그대로) · 워커 정리
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;

/** 진짜 PNG (w × h) — 파일 머리 확인을 그대로 지난다 */
function png(w: number, h: number, seed = 0): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h); for (let i = 0; i < raw.length; i++) raw[i] = (i * 7 + seed) & 0xff;
  for (let y = 0; y < h; y++) raw[y * (w * 4 + 1)] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
// 원본 40 × 30 (4:3) → 왼쪽 절반 · 위 2/3 = 20 × 20 정사각형
const SQUARE = { x: 0, y: 0, w: 0.5, h: 2 / 3 };

describe.skipIf(!url)('studio quick edit: crop, restore and what the original still shows', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage'); let limits: typeof import('../src/lib/limits');
  type Who = { id: string; cookie: string };
  const who: Record<'owner' | 'other', Who> = {} as never;
  const stamp = Date.now(); let n = 0;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any }>(await (await web(`/api/rpc/studio/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  /** 브라우저와 같은 multipart: 세 번째 인자가 FormData(file) */
  const crop = async (as: Who, project: string, mediaId: string, bytes: Buffer | null, c: unknown = SQUARE, rotate: unknown = 0) => {
    const body = new FormData();
    if (bytes) body.append('__2:file', new File([new Uint8Array(bytes)], 'photo.png', { type: 'image/png' }));
    body.set('__args', wire.encode([project, mediaId, { __form: 2 }, c, rotate]));
    return wire.decode<{ data?: any }>(await (await web('/api/rpc/studio/cropProjectPhoto', as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  };

  const photo = async (owner: string, v: { kind?: 'image' | 'render' | 'video'; credit?: string | null; origin?: unknown; w?: number; h?: number } = {}) => {
    const key = `media/${owner}/${randomUUID()}.png`; await storage.put(key, png(v.w ?? 40, v.h ?? 30, ++n));
    const [m] = await db.insert(t.media).values({ ownerId: owner, kind: v.kind ?? 'image', storageKey: key, mime: 'image/png', width: v.w ?? 40, height: v.h ?? 30, bytes: 100,
      credit: v.credit ?? null, origin: (v.origin ?? null) as never }).returning();
    return m!;
  };
  /** 작품 하나 + 사진들 (첫 장이 표지) */
  const work = async (owner: string, count = 3, status: 'draft' | 'published' = 'draft') => {
    const [p] = await db.insert(t.projects).values({ ownerId: owner, title: `QE ${++n}`, slug: `qe-${stamp}-${n}`, status, publishedAt: status === 'published' ? new Date() : null, permissions: t.DEFAULT_PERMISSIONS }).returning();
    const ids: string[] = [];
    for (let i = 0; i < count; i++) { const m = await photo(owner); ids.push(m.id); await db.insert(t.projectMedia).values({ projectId: p!.id, mediaId: m.id, position: i }); }
    if (ids.length) await db.update(t.projects).set({ coverMediaId: ids[0] }).where(o.eq(t.projects.id, p!.id));
    return { id: p!.id, ids };
  };
  const galleryOf = async (p: string) => (await db.select().from(t.projectMedia).where(o.eq(t.projectMedia.projectId, p)).orderBy(t.projectMedia.position)).map((r) => r.mediaId);
  const coverOf = async (p: string) => (await db.select({ c: t.projects.coverMediaId, pc: t.projects.publishedCoverMediaId }).from(t.projects).where(o.eq(t.projects.id, p)))[0]!;
  const mediaRow = async (id: string) => (await db.select().from(t.media).where(o.eq(t.media.id, id)))[0];
  /** 이 사람의 media/ 파일 수 = media 행 수 (고아 파일이 없으면) */
  const orphanFree = async (owner: string) => (await storage.children(`media/${owner}`)).length
    === (await db.execute(o.sql`select count(*)::int as n from media where owner_id = ${owner}`) as unknown as { n: number }[])[0]!.n;

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-quick-edit-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    storage = await import('../src/lib/storage'); limits = await import('../src/lib/limits');
    for (const name of ['owner', 'other'] as const) {
      const [u] = await db.insert(t.users).values({ email: `qe-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `QE ${name}`, handle: `qe-${name}-${stamp}` });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
  });
  beforeEach(async () => { await limits.resetLimits('crop:'); });

  it('the owner crops a photo in place: same position, the cover follows only if it was the cover, the original stays in the account', async () => {
    const w = await work(who.owner.id);
    // 2번(표지 아님)을 다듬는다 → 같은 자리, 표지 그대로
    const r = await crop(who.owner, w.id, w.ids[1]!, png(20, 20));
    expect(r).toMatchObject({ ok: true, message: 'Photo touched up' });
    expect(await galleryOf(w.id)).toEqual([w.ids[0], r.mediaId, w.ids[2]]);
    expect((await coverOf(w.id)).c).toBe(w.ids[0]);
    expect(await mediaRow(w.ids[1]!)).toBeTruthy(); // 원본은 지우지 않는다
    expect(await mediaRow(r.mediaId)).toMatchObject({ sourceMediaId: w.ids[1], derivation: { kind: 'crop', crop: SQUARE, rotate: 0 }, width: 20, height: 20 });
    // 표지를 다듬으면 표지도 다듬은 것으로
    const c = await crop(who.owner, w.id, w.ids[0]!, png(20, 20));
    expect((await coverOf(w.id)).c).toBe(c.mediaId);
    expect(await galleryOf(w.id)).toEqual([c.mediaId, r.mediaId, w.ids[2]]);
    expect(await orphanFree(who.owner.id)).toBe(true);
  });

  it('the derived photo keeps kind, credit and origin of the first original, also after cropping again', async () => {
    const origin = { provider: 'instagram', externalId: `x${stamp}`, url: null, postedAt: null, account: 'me' };
    const w = await work(who.owner.id, 0);
    const O = await photo(who.owner.id, { kind: 'render', credit: 'Photo: Ann (CC BY 2.0)', origin });
    await db.insert(t.projectMedia).values({ projectId: w.id, mediaId: O.id, position: 0 });
    const d1 = await crop(who.owner, w.id, O.id, png(20, 20));
    expect(await mediaRow(d1.mediaId)).toMatchObject({ kind: 'render', credit: 'Photo: Ann (CC BY 2.0)', origin, sourceMediaId: O.id });
    // 다듬은 것을 다시 다듬어도 최초 원본 기준이고, 밀려난 d1은 어디에도 안 쓰여 지워진다
    const d2 = await crop(who.owner, w.id, d1.mediaId, png(40, 30), { x: 0, y: 0, w: 1, h: 1 }, 0); // 모양은 다듬은 사진(20 × 20)이 아니라 최초 원본(40 × 30) 기준
    expect(await mediaRow(d2.mediaId)).toMatchObject({ kind: 'render', credit: 'Photo: Ann (CC BY 2.0)', sourceMediaId: O.id });
    expect(await mediaRow(d1.mediaId)).toBeUndefined();
    expect(await orphanFree(who.owner.id)).toBe(true);
  });

  it('turning by 90° is recorded, and the file must have the turned shape', async () => {
    const w = await work(who.owner.id, 1);
    // 40 × 30을 90° 돌리면 30 × 40, 전체 = 세로 사진. 모양이 다른 파일은 받지 않는다 (저장한 가로 · 세로는 EXIF 방향 전이라 눕힌 쪽은 받는다)
    const bad = await crop(who.owner, w.id, w.ids[0]!, png(40, 10), { x: 0, y: 0, w: 1, h: 1 }, 90);
    expect(bad).toMatchObject({ code: 'BAD_INPUT' });
    const ok = await crop(who.owner, w.id, w.ids[0]!, png(30, 40), { x: 0, y: 0, w: 1, h: 1 }, 90);
    expect(ok).toMatchObject({ ok: true });
    expect((await mediaRow(ok.mediaId))!.derivation).toEqual({ kind: 'crop', crop: { x: 0, y: 0, w: 1, h: 1 }, rotate: 90 });
    expect(await orphanFree(who.owner.id)).toBe(true);
  });

  it('refuses bad crops, rotations, files and sizes without writing anything', async () => {
    const w = await work(who.owner.id, 1); const before = await galleryOf(w.id);
    expect(await crop(who.owner, w.id, w.ids[0]!, png(20, 20), { x: 0.6, y: 0, w: 0.5, h: 0.5 })).toMatchObject({ code: 'BAD_INPUT' }); // 그림 밖
    expect(await crop(who.owner, w.id, w.ids[0]!, png(20, 20), SQUARE, 45)).toMatchObject({ code: 'BAD_INPUT' });
    expect(await crop(who.owner, w.id, w.ids[0]!, null)).toMatchObject({ code: 'BAD_INPUT' }); // 파일 없음
    expect(await crop(who.owner, w.id, w.ids[0]!, Buffer.from('not an image'))).toMatchObject({ code: 'BAD_INPUT' });
    expect(await crop(who.owner, w.id, w.ids[0]!, png(4097, 1))).toMatchObject({ code: 'TOO_LARGE' }); // 긴 변 한도 (media-derive-config)
    expect(await crop(who.owner, w.id, randomUUID(), png(20, 20))).toMatchObject({ code: 'GALLERY_CHANGED' }); // 이 작품 갤러리에 없는 사진
    const video = await photo(who.owner.id, { kind: 'video' });
    await db.insert(t.projectMedia).values({ projectId: w.id, mediaId: video.id, position: 5 });
    expect(await crop(who.owner, w.id, video.id, png(20, 20))).toMatchObject({ code: 'BAD_INPUT' });
    await db.delete(t.projectMedia).where(o.eq(t.projectMedia.mediaId, video.id));
    expect(await galleryOf(w.id)).toEqual(before);
    expect(await orphanFree(who.owner.id)).toBe(true);
  });

  it('stops at the crop limit (restoring is not counted)', async () => {
    const { DERIVE_CONFIG } = await import('../src/lib/media-derive-config');
    const w = await work(who.owner.id, 1);
    await db.insert(t.rateHits).values(Array.from({ length: DERIVE_CONFIG.cropsPerWindow }, () => ({ key: `crop:${who.owner.id}` })));
    expect(await crop(who.owner, w.id, w.ids[0]!, png(20, 20))).toMatchObject({ code: 'RATE_LIMITED' });
    expect(await galleryOf(w.id)).toEqual(w.ids);
    expect(await orphanFree(who.owner.id)).toBe(true);
  });

  it('two tabs cropping the same photo at once: one wins, the other gets GALLERY_CHANGED and leaves no file', async () => {
    const w = await work(who.owner.id, 2);
    const [a, b] = await Promise.all([crop(who.owner, w.id, w.ids[0]!, png(20, 20, 1)), crop(who.owner, w.id, w.ids[0]!, png(20, 20, 2))]);
    const ok = [a, b].filter((x) => x?.ok); const lost = [a, b].filter((x) => x?.code === 'GALLERY_CHANGED');
    expect(ok).toHaveLength(1); expect(lost).toHaveLength(1);
    expect(await galleryOf(w.id)).toEqual([ok[0].mediaId, w.ids[1]]);
    expect((await coverOf(w.id)).c).toBe(ok[0].mediaId);
    expect(await orphanFree(who.owner.id)).toBe(true);
    // 낡은 화면(옛 id)으로 다시 눌러도 같은 답
    expect(await crop(who.owner, w.id, w.ids[0]!, png(20, 20))).toMatchObject({ code: 'GALLERY_CHANGED' });
    // 다듬은 사진을 두 탭에서 동시에 다시 다듬어도: 진 쪽은 (지워진 파생본이라도) GALLERY_CHANGED
    const D = ok[0].mediaId as string;
    const again = await Promise.all([crop(who.owner, w.id, D, png(20, 20, 3)), crop(who.owner, w.id, D, png(20, 20, 4))]);
    expect(again.filter((x) => x?.ok)).toHaveLength(1);
    expect(again.filter((x) => x?.code === 'GALLERY_CHANGED')).toHaveLength(1);
    expect(await orphanFree(who.owner.id)).toBe(true);
    // 낡은 탭에서 원본으로 되돌리기: 그 다듬은 사진은 이미 없다 → GALLERY_CHANGED
    expect(await rpc('restoreProjectPhoto', [w.id, D], who.owner)).toMatchObject({ code: 'GALLERY_CHANGED' });
  });

  it('restoring puts the original back in the same place (and cover); if the original is already there only the copy leaves', async () => {
    const w = await work(who.owner.id, 3);
    const c = await crop(who.owner, w.id, w.ids[0]!, png(20, 20));
    expect(await rpc('restoreProjectPhoto', [w.id, c.mediaId], who.owner)).toMatchObject({ ok: true, mediaId: w.ids[0] });
    expect(await galleryOf(w.id)).toEqual(w.ids);
    expect((await coverOf(w.id)).c).toBe(w.ids[0]);
    expect(await mediaRow(c.mediaId)).toBeUndefined(); // 어디에도 안 쓰이는 다듬은 사진은 지운다
    // 원본이 이미 갤러리에 있으면 (같은 사진을 두 번 올린 것처럼) 다듬은 것만 뺀다
    const d = await crop(who.owner, w.id, w.ids[1]!, png(20, 20));
    await db.insert(t.projectMedia).values({ projectId: w.id, mediaId: w.ids[1]!, position: 9 });
    expect(await rpc('restoreProjectPhoto', [w.id, d.mediaId], who.owner)).toMatchObject({ ok: true });
    expect(await galleryOf(w.id)).toEqual([w.ids[0], w.ids[2], w.ids[1]]);
    // 다듬은 사진이 아니면 되돌릴 원본이 없다
    expect(await rpc('restoreProjectPhoto', [w.id, w.ids[0]], who.owner)).toMatchObject({ code: 'BAD_INPUT' });
    expect(await orphanFree(who.owner.id)).toBe(true);
  });

  it('someone else gets nothing: no screen, no crop, no restore, no uses, and nothing changes', async () => {
    const w = await work(who.owner.id, 1);
    const c = await crop(who.owner, w.id, w.ids[0]!, png(20, 20));
    expect(await load('studio-project', `/studio/projects/${w.id}`, { id: w.id }, who.other)).toMatchObject({ notFound: true });
    expect(await crop(who.other, w.id, c.mediaId, png(20, 20))).toMatchObject({ code: 'NOT_FOUND' });
    expect(await rpc('restoreProjectPhoto', [w.id, c.mediaId], who.other)).toMatchObject({ code: 'NOT_FOUND' });
    expect(await rpc('photoUses', [w.id, c.mediaId], who.other)).toBeNull();
    expect(await galleryOf(w.id)).toEqual([c.mediaId]);
    expect((await storage.children(`media/${who.other.id}`).catch(() => [])).length).toBe(0);
  });

  it('the Studio screen knows which photos are touched up (original, crop); a public work only changes on Publish changes', async () => {
    const w = await work(who.owner.id, 2, 'published');
    const { publishMedia } = await import('../src/lib/published-media');
    await publishMedia(w.id);
    // 원본이 게시물에도 쓰였다 → 다듬기 전에 알린다
    const [post] = await db.insert(t.posts).values({ authorId: who.owner.id, body: 'Look', kind: 'general', visibility: 'public' }).returning();
    await db.insert(t.postMedia).values({ postId: post!.id, mediaId: w.ids[0]!, position: 0 });
    expect(await rpc('photoUses', [w.id, w.ids[0]], who.owner)).toMatchObject({ posts: 1, published: true, works: 0 });
    const c = await crop(who.owner, w.id, w.ids[0]!, png(20, 20));
    expect(c.alsoUsedIn).toMatchObject({ posts: 1, published: true });
    expect(await rpc('photoUses', [w.id, c.mediaId], who.owner)).toMatchObject({ posts: 1 }); // 다듬은 사진으로 물어도 최초 원본 기준
    // Studio 로더: 다듬은 사진에 원본 · crop, 아닌 것은 null
    const page = await load('studio-project', `/studio/projects/${w.id}`, { id: w.id }, who.owner);
    const own = page.data.own as { id: string; mime: string; original: { id: string; url: string } | null; crop: unknown }[];
    expect(own[0]).toMatchObject({ id: c.mediaId, mime: 'image/png', original: { id: w.ids[0] }, crop: { crop: SQUARE, rotate: 0 } });
    expect(own[1]).toMatchObject({ id: w.ids[1], original: null, crop: null });
    // 공개본은 그대로: 표지 · 사진이 원본, 공개 응답에 새 칸이 없다
    expect((await coverOf(w.id)).pc).toBe(w.ids[0]);
    const pub = await load('project', `/projects/${w.id}`, { id: w.id }, who.other);
    const body = JSON.stringify(pub);
    expect(body).toContain(w.ids[0]); expect(body).not.toContain(c.mediaId);
    for (const k of ['derivation', 'sourceMediaId', 'source_media_id', '"original"']) expect(body).not.toContain(k);
    // Publish changes 뒤에 남에게도 다듬은 사진
    expect(await rpc('publishProjectChanges', [w.id], who.owner)).toMatchObject({ ok: true });
    const after = JSON.stringify(await load('project', `/projects/${w.id}`, { id: w.id }, who.other));
    expect(after).toContain(c.mediaId);
    for (const k of ['derivation', 'sourceMediaId', 'source_media_id']) expect(after).not.toContain(k);
  });

  it('the worker sweep removes a superseded crop once nothing uses it, and keeps originals and used crops', async () => {
    const { sweep } = await import('../../worker/src/sweep');
    const w = await work(who.owner.id, 1);
    const used = await crop(who.owner, w.id, w.ids[0]!, png(20, 20));
    // 공개본에 남았던 밀려난 파생본처럼: source가 있고 어디에도 안 쓰이며 오래됐다
    const key = `media/${who.owner.id}/${randomUUID()}.png`; await storage.put(key, png(20, 20));
    const [old] = await db.insert(t.media).values({ ownerId: who.owner.id, kind: 'image', storageKey: key, mime: 'image/png', width: 20, height: 20, bytes: 100,
      sourceMediaId: w.ids[0], derivation: { kind: 'crop', crop: SQUARE, rotate: 0 }, createdAt: new Date(Date.now() - 30 * 86_400_000) }).returning();
    await db.update(t.media).set({ createdAt: new Date(Date.now() - 30 * 86_400_000) }).where(o.inArray(t.media.id, [used.mediaId, w.ids[0]!]));
    await sweep(db);
    expect(await mediaRow(old!.id)).toBeUndefined();
    expect(await storage.exists(key)).toBeNull();
    expect(await mediaRow(used.mediaId)).toBeTruthy();
    expect(await mediaRow(w.ids[0]!)).toBeTruthy();
  });
});
