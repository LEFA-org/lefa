// Studio IA v2 S2 (0064, lefa_test DB): 다듬은 사진(파생본) · 원본 복구 · 갤러리 바꿔 끼우기 · Media Lab 결과를 작품에 적용 — lib만 (액션 · 화면은 다음 조각).
// 파생본은 최초 원본의 kind · credit · origin을 물려받는다 · 주인만 · 0행 swap은 GALLERY_CHANGED(내 행 · 파일 없음) · 밀려난 파생본 정리 · 크롭 횟수 한도 ·
// 적용: 두 번 · 동시에 · 두 작품에 해도 media 하나 · 만료 · 샘플 · 출처 모름 · 갤러리 한도 · 표지 기대값 · 공개 응답에 새 칸 없음 · 계정 삭제
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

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
const file = (b: Buffer, name = 'crop.png') => new File([new Uint8Array(b)], name, { type: 'image/png' });
const CROP = { kind: 'crop' as const, crop: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 }, rotate: 0 as const };

describe.skipIf(!url)('Studio IA v2: derived media and applying Media Lab results', () => {
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let d: typeof import('../src/lib/media-derive'); let gallery: typeof import('../src/lib/project-media'); let outs: typeof import('../src/lib/media-outputs');
  let storage: typeof import('../src/lib/storage'); let limits: typeof import('../src/lib/limits'); let pm: typeof import('../src/lib/published-media');
  let app: typeof import('../src/server')['default'];
  const stamp = Date.now(); let n = 0;
  const who: Record<'a' | 'b', string> = { a: '', b: '' };

  const photo = async (owner: string, v: { kind?: 'image' | 'render' | 'video'; credit?: string | null; origin?: unknown } = {}) => {
    const key = `media/${owner}/${randomUUID()}.png`; await storage.put(key, png(8, 8, ++n));
    const [m] = await db.insert(t.media).values({ ownerId: owner, kind: v.kind ?? 'image', storageKey: key, mime: 'image/png', width: 8, height: 8, bytes: 100, credit: v.credit ?? null,
      origin: (v.origin ?? null) as never }).returning();
    return m!;
  };
  const work = async (owner: string, v: { origin?: string | null; status?: 'draft' | 'published' } = {}) => {
    const [p] = await db.insert(t.projects).values({ ownerId: owner, title: `Work ${++n}`, slug: `ia-s2-${stamp}-${n}`, status: v.status ?? 'draft', publishedAt: v.status === 'published' ? new Date() : null,
      permissions: t.DEFAULT_PERMISSIONS, origin: (v.origin ?? null) as 'media_lab' | null }).returning();
    return p!.id;
  };
  const galleryOf = async (p: string) => (await db.select().from(t.projectMedia).where(o.eq(t.projectMedia.projectId, p)).orderBy(t.projectMedia.position)).map((r) => [r.mediaId, r.position]);
  const coverOf = async (p: string) => (await db.select({ c: t.projects.coverMediaId, pc: t.projects.publishedCoverMediaId }).from(t.projects).where(o.eq(t.projects.id, p)))[0]!;
  const mediaRow = async (id: string) => (await db.select().from(t.media).where(o.eq(t.media.id, id)))[0];
  /** 이 사람의 media/ 폴더 파일 수와 media 행 수 — 고아 파일이 없으면 같다 */
  const files = async (owner: string) => (await storage.children(`media/${owner}`)).length;
  const rows = async (owner: string) => (await db.execute(o.sql`select count(*)::int as n from media where owner_id = ${owner} and storage_key like ${`media/${owner}/%`}`) as unknown as { n: number }[])[0]!.n;
  const prepare = async (owner: string, from: string, b = png(16, 16, ++n)) => { const r = await d.deriveMedia(owner, from, file(b), CROP); if (!('ok' in r)) throw new Error(r.error); return r.prepared; };

  /** 계정에 보관한 Media Lab 결과 하나 (프로젝트 · 작업 스냅샷 · 사본 파일) */
  const output = async (owner: string, v: { scenes?: ('model' | 'media')[] | null; source?: 'photos' | 'sample' | 'work'; sampleAsset?: boolean; kind?: 'image' | 'video';
    bytes?: number; expired?: boolean; credits?: string[]; noProject?: boolean; jobId?: string } = {}) => {
    const [mp] = await db.insert(t.mediaProjects).values({ ownerId: owner, title: 'Reel', aspect: '1:1', durationS: 10, template: 'blank', sourceKind: v.source ?? 'photos' }).returning();
    const assetIds: string[] = [];
    for (const c of v.credits ?? []) {
      const m = await photo(owner, { credit: c });
      const [a] = await db.insert(t.mediaProjectAssets).values({ projectId: mp!.id, kind: 'image', name: 'p.png', mediaId: m.id, status: 'ready' }).returning();
      assetIds.push(a!.id);
    }
    if (v.sampleAsset) await db.insert(t.mediaProjectAssets).values({ projectId: mp!.id, kind: 'model', name: 'Sample', status: 'ready', meta: { sample: true } });
    const snapshot = v.scenes === null ? null : { scenes: (v.scenes ?? ['media']).map((k, i) => ({ id: `s${i}`, kind: k })), assets: assetIds.map((id) => ({ id, kind: 'image' })) };
    const jobId = v.jobId ?? (await db.insert(t.mediaJobs).values({ userId: owner, kind: 'image', format: 'png', aspect: '1:1', status: 'ready', tokenHash: randomBytes(16).toString('hex'),
      width: 8, height: 8, bytes: 200, mediaProjectId: mp!.id, snapshot: snapshot as never }).returning())[0]!.id;
    const id = randomUUID(); const key = `outputs/${owner}/${id}.png`; const bytes = png(8, 8, ++n); await storage.put(key, bytes);
    await db.insert(t.mediaOutputs).values({ id, ownerId: owner, mediaProjectId: v.noProject ? null : mp!.id, jobId, kind: v.kind ?? 'image', format: 'png', aspect: '1:1', width: 8, height: 8,
      bytes: v.bytes ?? bytes.length, fileName: 'reel-1x1.png', storageKey: key, sha256: 'x', expiresAt: new Date(Date.now() + (v.expired ? -1 : 1) * 86_400_000) });
    if (v.noProject) await db.delete(t.mediaProjects).where(o.eq(t.mediaProjects.id, mp!.id));
    return { id, jobId, mpId: mp!.id, key };
  };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-derive-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db'));
    d = await import('../src/lib/media-derive'); gallery = await import('../src/lib/project-media'); outs = await import('../src/lib/media-outputs');
    storage = await import('../src/lib/storage'); limits = await import('../src/lib/limits'); pm = await import('../src/lib/published-media');
    app = (await import('../src/server')).default;
    for (const k of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `ia-s2-${k}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `IA ${k}` });
      who[k] = u!.id;
    }
  });
  beforeEach(async () => { await limits.resetLimits('crop:'); });
  afterEach(() => { delete process.env.MEDIA_LAB_V2; });

  describe('deriving a photo', () => {
    it('inherits kind, credit and origin from the first original, points at it, and re-cropping starts from it again', async () => {
      const origin = { provider: 'instagram', externalId: 'x1', url: null, postedAt: null, account: 'me' };
      const O = await photo(who.a, { kind: 'render', credit: 'Photo: Ann (CC BY 2.0)', origin });
      const p1 = await prepare(who.a, O.id);
      expect(p1.values).toMatchObject({ ownerId: who.a, kind: 'render', credit: 'Photo: Ann (CC BY 2.0)', origin, sourceMediaId: O.id, derivation: CROP, mime: 'image/png', width: 16, height: 16 });
      const w = await work(who.a); await gallery.appendToGallery({ id: w }, [O.id]);
      const r1 = await d.replaceGalleryPhoto(who.a, w, O.id, p1);
      expect(r1).toMatchObject({ ok: true });
      const D1 = (r1 as { mediaId: string }).mediaId;
      // D1을 다시 다듬어도 source는 최초 원본 O
      const p2 = await prepare(who.a, D1);
      expect(p2.values).toMatchObject({ sourceMediaId: O.id, kind: 'render', credit: 'Photo: Ann (CC BY 2.0)' });
      await d.discardPrepared(p2);
    });

    it('only from my own still photo; JPEG or PNG; size limits; a view render has no original', async () => {
      const mine = await photo(who.a); const video = await photo(who.a, { kind: 'video' });
      const before = await files(who.a);
      expect(await d.deriveMedia(who.b, mine.id, file(png(4, 4)), CROP)).toMatchObject({ code: 'NOT_FOUND' }); // 남의 사진
      expect(await d.deriveMedia(who.a, 'nope', file(png(4, 4)), CROP)).toMatchObject({ code: 'NOT_FOUND' });
      expect(await d.deriveMedia(who.a, video.id, file(png(4, 4)), CROP)).toMatchObject({ code: 'BAD_INPUT' });
      expect(await d.deriveMedia(who.a, mine.id, new File([new Uint8Array(Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00'))], 'x.gif'), CROP)).toMatchObject({ code: 'BAD_INPUT' });
      expect(await d.deriveMedia(who.a, mine.id, file(png(4097, 1)), CROP)).toMatchObject({ code: 'TOO_LARGE' }); // 긴 변 4096 (TBD)
      expect(await d.deriveMedia(who.a, mine.id, new File([new Uint8Array(21 * 1024 * 1024)], 'big.png'), CROP)).toMatchObject({ code: 'TOO_LARGE' });
      expect(await files(who.a)).toBe(before); // 거절한 것은 파일을 남기지 않는다
      const rev = randomUUID();
      const v = await d.deriveMedia(who.a, null, file(png(5000, 2)), { kind: 'view', revisionId: rev }); // 시점 렌더는 긴 변 한도를 보지 않는다
      expect(v).toMatchObject({ ok: true, prepared: { values: { kind: 'render', sourceMediaId: null, credit: null, derivation: { kind: 'view', revisionId: rev } } } });
      await d.discardPrepared((v as { prepared: import('../src/lib/media-derive').PreparedMedia }).prepared);
    });

    it('limits how often one person crops', async () => {
      const mine = await photo(who.a);
      const { DERIVE_CONFIG } = await import('../src/lib/media-derive-config');
      await db.insert(t.rateHits).values(Array.from({ length: DERIVE_CONFIG.cropsPerWindow }, () => ({ key: `crop:${who.a}` })));
      const before = await files(who.a);
      expect(await d.deriveMedia(who.a, mine.id, file(png(4, 4)), CROP)).toMatchObject({ code: 'RATE_LIMITED' });
      expect(await files(who.a)).toBe(before);
      expect(await d.deriveMedia(who.b, (await photo(who.b)).id, file(png(4, 4)), CROP)).toMatchObject({ ok: true }); // 다른 사람은 그대로
    });
  });

  describe('swapping in the gallery', () => {
    it('replaces at the same position, moves the cover, leaves the published side alone, and says where the original is still shown', async () => {
      const w = await work(who.a, { status: 'published' });
      const A = await photo(who.a); const O = await photo(who.a); const C = await photo(who.a);
      await gallery.appendToGallery({ id: w }, [A.id, O.id, C.id]);
      await db.update(t.projects).set({ coverMediaId: O.id }).where(o.eq(t.projects.id, w));
      await pm.publishMedia(w);
      // 원본은 공개 게시물에도 있다 (가져오기처럼 같은 media id)
      const [post] = await db.insert(t.posts).values({ authorId: who.a, kind: 'progress', body: 'hi', visibility: 'public' }).returning();
      await db.insert(t.postMedia).values({ postId: post!.id, mediaId: O.id, position: 0 });
      const r = await d.replaceGalleryPhoto(who.a, w, O.id, await prepare(who.a, O.id));
      expect(r).toMatchObject({ ok: true, alsoUsedIn: { works: 0, posts: 1, profile: false, published: true } });
      const D = (r as { mediaId: string }).mediaId;
      expect(await galleryOf(w)).toEqual([[A.id, 0], [D, 1], [C.id, 2]]);
      expect(await coverOf(w)).toEqual({ c: D, pc: O.id }); // 공개본은 Publish changes 전까지 그대로
      expect((await db.select().from(t.projectMediaPublished).where(o.eq(t.projectMediaPublished.projectId, w))).map((x) => x.mediaId)).toContain(O.id);
      expect(await mediaRow(O.id)).toBeTruthy(); // 원본은 지우지 않는다
      expect(await d.alsoUsedIn(who.b, O.id, w)).toBeNull(); // 남의 것은 알려 주지 않는다
    });

    it('a second tab swapping the same photo gets GALLERY_CHANGED and leaves no row or file behind', async () => {
      const w = await work(who.a); const O = await photo(who.a);
      await gallery.appendToGallery({ id: w }, [O.id]);
      const first = await prepare(who.a, O.id); const second = await prepare(who.a, O.id);
      expect(await d.replaceGalleryPhoto(who.a, w, O.id, first)).toMatchObject({ ok: true });
      const before = { files: await files(who.a), rows: await rows(who.a) };
      expect(await d.replaceGalleryPhoto(who.a, w, O.id, second)).toMatchObject({ code: 'GALLERY_CHANGED' });
      expect(await files(who.a)).toBe(before.files - 1); // 두 번째 탭의 파일은 지워졌다
      expect(await rows(who.a)).toBe(before.rows);
      expect(await storage.exists(second.key)).toBeNull();
      expect(await galleryOf(w)).toHaveLength(1);
    });

    it('others get nothing: not my work, a Media Lab hidden work, or a derived photo from another original', async () => {
      const w = await work(who.a); const O = await photo(who.a); const X = await photo(who.a);
      await gallery.appendToGallery({ id: w }, [O.id, X.id]);
      const p = await prepare(who.a, O.id);
      expect(await d.replaceGalleryPhoto(who.b, w, O.id, p)).toMatchObject({ code: 'NOT_FOUND' });
      expect(await d.replaceGalleryPhoto(who.a, w, X.id, p)).toMatchObject({ code: 'NOT_FOUND' }); // O에서 만든 것을 X 자리에 넣지 않는다
      const hidden = await work(who.a, { origin: 'media_lab' }); await gallery.appendToGallery({ id: hidden }, [O.id]);
      expect(await d.replaceGalleryPhoto(who.a, hidden, O.id, p)).toMatchObject({ code: 'NOT_FOUND' });
      expect(await storage.exists(p.key)).toBeNull();
      expect(await galleryOf(w)).toEqual([[O.id, 0], [X.id, 1]]);
    });

    it('re-cropping drops the superseded crop when nothing uses it, keeps it while the published side shows it, and the sweep takes it later', async () => {
      const w = await work(who.a, { status: 'published' }); const O = await photo(who.a);
      await gallery.appendToGallery({ id: w }, [O.id]);
      const D1 = (await d.replaceGalleryPhoto(who.a, w, O.id, await prepare(who.a, O.id)) as { mediaId: string }).mediaId;
      const D1key = (await mediaRow(D1))!.storageKey;
      // D1이 공개되지 않았으면 다시 다듬을 때 바로 지운다
      const D2 = (await d.replaceGalleryPhoto(who.a, w, D1, await prepare(who.a, D1)) as { mediaId: string }).mediaId;
      expect(await mediaRow(D1)).toBeUndefined();
      expect(await storage.exists(D1key)).toBeNull();
      expect((await mediaRow(D2))!.sourceMediaId).toBe(O.id);
      // D2를 공개한 뒤 다시 다듬으면 공개본이 쓰고 있어 남는다 → 공개 후 정리가 지운다
      await pm.publishMedia(w);
      const D3 = (await d.replaceGalleryPhoto(who.a, w, D2, await prepare(who.a, D2)) as { mediaId: string }).mediaId;
      expect(await mediaRow(D2)).toBeTruthy();
      await db.update(t.media).set({ createdAt: new Date(Date.now() - 8 * 86_400_000) }).where(o.inArray(t.media.id, [D2, D3, O.id]));
      await d.sweepSupersededMedia();
      expect(await mediaRow(D2)).toBeTruthy(); // 아직 공개본에 있다
      await pm.publishMedia(w);
      expect(await d.sweepSupersededMedia()).toBeGreaterThanOrEqual(1);
      expect(await mediaRow(D2)).toBeUndefined();
      expect(await mediaRow(D3)).toBeTruthy(); // 쓰이는 것 · 원본은 그대로
      expect(await mediaRow(O.id)).toBeTruthy();
    });

    it('restores the original in place (cover too), only drops the crop when the original is already there, and refuses a photo with no original', async () => {
      const w = await work(who.a); const O = await photo(who.a); const B = await photo(who.a);
      await gallery.appendToGallery({ id: w }, [O.id, B.id]);
      const D = (await d.replaceGalleryPhoto(who.a, w, O.id, await prepare(who.a, O.id)) as { mediaId: string }).mediaId;
      expect((await coverOf(w)).c).toBe(D);
      expect(await d.restoreGalleryPhoto(who.b, w, D)).toMatchObject({ code: 'NOT_FOUND' });
      expect(await d.restoreGalleryPhoto(who.a, w, B.id)).toMatchObject({ code: 'BAD_INPUT' }); // 다듬은 사진이 아니다
      expect(await d.restoreGalleryPhoto(who.a, w, D)).toEqual({ ok: true, mediaId: O.id });
      expect(await galleryOf(w)).toEqual([[O.id, 0], [B.id, 1]]);
      expect((await coverOf(w)).c).toBe(O.id);
      expect(await mediaRow(D)).toBeUndefined(); // 밀려난 파생본은 지운다
      expect(await d.restoreGalleryPhoto(who.a, w, D)).toMatchObject({ code: 'BAD_INPUT' });
      // 원본이 이미 갤러리에 있으면 (다른 탭에서 원본을 다시 올렸다) 파생본만 뺀다
      const D2 = (await d.replaceGalleryPhoto(who.a, w, O.id, await prepare(who.a, O.id)) as { mediaId: string }).mediaId;
      await gallery.appendToGallery({ id: w }, [O.id]);
      expect(await d.restoreGalleryPhoto(who.a, w, D2)).toEqual({ ok: true, mediaId: O.id });
      expect(await galleryOf(w)).toEqual([[B.id, 1], [O.id, 2]]);
      expect(await d.restoreGalleryPhoto(who.a, w, D2)).toMatchObject({ code: 'BAD_INPUT' });
    });

    it('appendToGallery adds a photo once and gives concurrent adds their own positions', async () => {
      const w = await work(who.a); const ps = await Promise.all([1, 2, 3, 4].map(() => photo(who.a)));
      await gallery.appendToGallery({ id: w }, [ps[0]!.id]);
      await gallery.appendToGallery({ id: w }, [ps[0]!.id]); // 두 번 넣어도 한 번
      await Promise.all(ps.slice(1).map((p) => gallery.appendToGallery({ id: w }, [p.id])));
      const g = await galleryOf(w);
      expect(g).toHaveLength(4);
      expect(new Set(g.map((x) => x[1])).size).toBe(4);
      expect((await coverOf(w)).c).toBe(ps[0]!.id);
    });
  });

  describe('applying a saved Media Lab image to a work', () => {
    it('copies the file into media once: applying twice, at the same time, or to two works uses one media row', async () => {
      const out = await output(who.a, { scenes: ['model', 'media'], credits: ['Photo: Bo (CC BY 2.0)'] });
      const w1 = await work(who.a); const w2 = await work(who.a);
      const filesBefore = await files(who.a);
      const r = await Promise.all([1, 2, 3].map(() => outs.applyOutputToWork(who.a, out.id, w1, 'gallery')));
      const ids = new Set(r.map((x) => ('mediaId' in x ? x.mediaId : x.code)));
      expect(ids.size).toBe(1);
      expect(r.filter((x) => 'added' in x && x.added)).toHaveLength(1);
      const mediaId = [...ids][0]!;
      expect(await mediaRow(mediaId)).toMatchObject({ ownerId: who.a, kind: 'render', outputId: out.id, credit: 'Photo: Bo (CC BY 2.0)', sourceMediaId: null,
        derivation: { kind: 'output', outputId: out.id, jobId: out.jobId, mediaProjectId: out.mpId } });
      expect(await files(who.a)).toBe(filesBefore + 1); // 동시에 눌러도 파일은 하나 (진 쪽은 지운다)
      expect(await galleryOf(w1)).toEqual([[mediaId, 0]]);
      expect((await coverOf(w1)).c).toBe(mediaId); // 표지가 없던 작품이면 표지
      expect(await outs.applyOutputToWork(who.a, out.id, w1, 'gallery')).toEqual({ ok: true, mediaId, added: false });
      expect(await outs.applyOutputToWork(who.a, out.id, w2, 'cover')).toEqual({ ok: true, mediaId, added: true });
      expect((await db.select().from(t.media).where(o.eq(t.media.outputId, out.id)))).toHaveLength(1);
    });

    it('applying to two works at the same time still makes one media row and one file', async () => {
      const out = await output(who.a); const w1 = await work(who.a); const w2 = await work(who.a);
      const filesBefore = await files(who.a);
      const [r1, r2] = await Promise.all([outs.applyOutputToWork(who.a, out.id, w1, 'gallery'), outs.applyOutputToWork(who.a, out.id, w2, 'gallery')]);
      expect(r1).toMatchObject({ ok: true, added: true }); expect(r2).toMatchObject({ ok: true, added: true });
      expect((r1 as { mediaId: string }).mediaId).toBe((r2 as { mediaId: string }).mediaId);
      expect(await db.select().from(t.media).where(o.eq(t.media.outputId, out.id))).toHaveLength(1);
      expect(await files(who.a)).toBe(filesBefore + 1);
    });

    it('the loser of the insert race uses the winner’s media and removes its own file', async () => {
      // 다른 적용이 같은 결과의 media를 넣고 아직 커밋하지 않은 상태 — 이쪽은 검사를 지나 insert에서 기다린다 (ON CONFLICT가 없으면 유니크 오류)
      const out = await output(who.a); const w = await work(who.a);
      const heldKey = `media/${who.a}/${randomUUID()}.png`; await storage.put(heldKey, png(8, 8, ++n));
      const filesBefore = await files(who.a);
      let release!: () => void; const gate = new Promise<void>((r) => { release = r; });
      let held!: () => void; const holding = new Promise<void>((r) => { held = r; });
      const winner = db.transaction(async (tx) => {
        const [m] = await tx.insert(t.media).values({ ownerId: who.a, kind: 'image', storageKey: heldKey, mime: 'image/png', width: 8, height: 8, bytes: 100, outputId: out.id }).returning();
        held(); await gate; return m!.id;
      });
      await holding;
      const applying = outs.applyOutputToWork(who.a, out.id, w, 'gallery');
      for (let i = 0; i < 100; i++) { // 이쪽 insert가 잠금을 기다릴 때까지
        const [waiting] = await db.execute(o.sql`select 1 from pg_stat_activity where wait_event_type = 'Lock' and query ilike 'insert into "media"%'`) as unknown as unknown[];
        if (waiting) break;
        await new Promise((r) => setTimeout(r, 50));
      }
      release();
      const winnerId = await winner;
      expect(await applying).toEqual({ ok: true, mediaId: winnerId, added: true });
      expect(await files(who.a)).toBe(filesBefore); // 진 쪽이 복사한 파일은 지웠다
      expect(await db.select().from(t.media).where(o.eq(t.media.outputId, out.id))).toHaveLength(1);
    });

    it('a transaction that fails leaves no copied file behind', async () => {
      const out = await output(who.a); const w = await work(who.a); const filesBefore = await files(who.a);
      const spy = vi.spyOn(db, 'transaction').mockRejectedValueOnce(new Error('db went away'));
      await expect(outs.applyOutputToWork(who.a, out.id, w, 'gallery')).rejects.toThrow('db went away');
      spy.mockRestore();
      expect(await files(who.a)).toBe(filesBefore);
      expect(await db.select().from(t.media).where(o.eq(t.media.outputId, out.id))).toHaveLength(0);
    });

    it('owner only: someone else’s result or work, a hidden Media Lab work, a bad target', async () => {
      const out = await output(who.a); const mine = await work(who.a); const theirs = await work(who.b);
      expect(await outs.applyOutputToWork(who.b, out.id, theirs, 'gallery')).toMatchObject({ code: 'NOT_FOUND' });
      expect(await outs.applyOutputToWork(who.a, out.id, theirs, 'gallery')).toMatchObject({ code: 'NOT_FOUND' });
      expect(await outs.applyOutputToWork(who.a, out.id, await work(who.a, { origin: 'media_lab' }), 'gallery')).toMatchObject({ code: 'NOT_FOUND' });
      expect(await outs.applyOutputToWork(who.a, out.id, mine, 'poster')).toMatchObject({ code: 'NOT_FOUND' });
      expect(await outs.applyOutputToWork(who.a, 'x', mine, 'gallery')).toMatchObject({ code: 'NOT_FOUND' });
      expect(await db.select().from(t.media).where(o.eq(t.media.outputId, out.id))).toHaveLength(0);
    });

    it('decides kind by the snapshot: photos only → image', async () => {
      const out = await output(who.a, { scenes: ['media'] }); const w = await work(who.a);
      const r = await outs.applyOutputToWork(who.a, out.id, w, 'gallery');
      expect((await mediaRow((r as { mediaId: string }).mediaId))!.kind).toBe('image');
    });

    it('refuses samples, results it can’t trace, videos and files over 20 MB — and writes nothing', async () => {
      const w = await work(who.a); const filesBefore = await files(who.a);
      expect(await outs.applyOutputToWork(who.a, (await output(who.a, { source: 'sample', scenes: ['model'] })).id, w, 'cover')).toMatchObject({ code: 'SAMPLE' });
      expect(await outs.applyOutputToWork(who.a, (await output(who.a, { sampleAsset: true, scenes: ['model'] })).id, w, 'cover')).toMatchObject({ code: 'SAMPLE' });
      expect(await outs.applyOutputToWork(who.a, (await output(who.a, { scenes: null })).id, w, 'cover')).toMatchObject({ code: 'UNKNOWN_SOURCE' }); // 0061 전 작업
      expect(await outs.applyOutputToWork(who.a, (await output(who.a, { noProject: true })).id, w, 'cover')).toMatchObject({ code: 'UNKNOWN_SOURCE' }); // 프로젝트를 지웠다
      expect(await outs.applyOutputToWork(who.a, (await output(who.a, { kind: 'video' })).id, w, 'gallery')).toMatchObject({ code: 'NOT_IMAGE' });
      expect(await outs.applyOutputToWork(who.a, (await output(who.a, { bytes: 21 * 1024 * 1024 })).id, w, 'gallery')).toMatchObject({ code: 'TOO_LARGE' });
      expect(await files(who.a)).toBe(filesBefore);
      expect(await galleryOf(w)).toEqual([]);
    });

    it('an expired result can’t be applied, but one already applied keeps working; a re-saved result reuses the same media', async () => {
      const w = await work(who.a); const w2 = await work(who.a);
      expect(await outs.applyOutputToWork(who.a, (await output(who.a, { expired: true })).id, w, 'gallery')).toMatchObject({ code: 'EXPIRED' }); // 기한만 지났다 (S7 — 지운 것 · 남의 것은 NOT_FOUND)
      const out = await output(who.a);
      const first = await outs.applyOutputToWork(who.a, out.id, w, 'gallery') as { mediaId: string };
      await db.update(t.mediaOutputs).set({ expiresAt: new Date(Date.now() - 1000) }).where(o.eq(t.mediaOutputs.id, out.id));
      expect(await outs.applyOutputToWork(who.a, out.id, w2, 'gallery')).toEqual({ ok: true, mediaId: first.mediaId, added: true });
      // 사본을 지우고 같은 작업을 다시 저장하면 output id가 바뀐다 → 같은 작업(jobId)으로 찾아 같은 media
      await db.update(t.mediaOutputs).set({ deletedAt: new Date() }).where(o.eq(t.mediaOutputs.id, out.id));
      const again = await output(who.a, { jobId: out.jobId });
      expect(await outs.applyOutputToWork(who.a, again.id, w, 'cover')).toEqual({ ok: true, mediaId: first.mediaId, added: false });
    });

    it('a full gallery or a changed cover writes nothing', async () => {
      const w = await work(who.a); const out = await output(who.a); const filesBefore = await files(who.a);
      const many = await Promise.all(Array.from({ length: gallery.MAX_GALLERY }, (_, i) => db.insert(t.media).values({ ownerId: who.a, kind: 'image', storageKey: `x/${stamp}-${i}`, mime: 'image/png', bytes: 1 }).returning()));
      await db.insert(t.projectMedia).values(many.map(([m], i) => ({ projectId: w, mediaId: m!.id, position: i })));
      expect(await outs.applyOutputToWork(who.a, out.id, w, 'gallery')).toMatchObject({ code: 'GALLERY_FULL' });
      expect(await files(who.a)).toBe(filesBefore);
      expect(await db.select().from(t.media).where(o.eq(t.media.outputId, out.id))).toHaveLength(0);

      const w2 = await work(who.a); const C = await photo(who.a);
      await gallery.appendToGallery({ id: w2 }, [C.id]);
      expect(await outs.applyOutputToWork(who.a, out.id, w2, 'cover', null)).toMatchObject({ code: 'COVER_CHANGED' }); // 표지 없음을 기대했는데 있다
      expect(await outs.applyOutputToWork(who.a, out.id, w2, 'cover', randomUUID())).toMatchObject({ code: 'COVER_CHANGED' });
      expect(await galleryOf(w2)).toEqual([[C.id, 0]]);
      expect(await db.select().from(t.media).where(o.eq(t.media.outputId, out.id))).toHaveLength(0);
      const ok = await outs.applyOutputToWork(who.a, out.id, w2, 'cover', C.id) as { mediaId: string };
      expect((await coverOf(w2)).c).toBe(ok.mediaId);
      const w3 = await work(who.a);
      expect(await outs.applyOutputToWork(who.a, out.id, w3, 'cover', null)).toMatchObject({ ok: true }); // 표지 없음을 기대 — 맞다
      // 갤러리에 추가는 표지를 바꾸지 않는다 (undefined = 표지를 보지 않는다)
      const out2 = await output(who.a);
      await outs.applyOutputToWork(who.a, out2.id, w2, 'gallery');
      expect((await coverOf(w2)).c).toBe(ok.mediaId);
    });
  });

  it('a failed crop transaction leaves no file behind', async () => {
    const w = await work(who.a); const O = await photo(who.a);
    await gallery.appendToGallery({ id: w }, [O.id]);
    const p = await prepare(who.a, O.id);
    const spy = vi.spyOn(db, 'transaction').mockRejectedValueOnce(new Error('db went away'));
    await expect(d.replaceGalleryPhoto(who.a, w, O.id, p)).rejects.toThrow('db went away');
    spy.mockRestore();
    expect(await storage.exists(p.key)).toBeNull();
    expect(await galleryOf(w)).toEqual([[O.id, 0]]);
  });

  it('alsoUsedIn counts build records and instruction step images too', async () => {
    const w = await work(who.a); const O = await photo(who.a);
    const [rec] = await db.insert(t.buildRecords).values({ projectId: w, userId: who.a }).returning();
    await db.insert(t.buildRecordMedia).values({ recordId: rec!.id, mediaId: O.id, position: 0 });
    expect(await d.alsoUsedIn(who.a, O.id, w)).toMatchObject({ buildRecords: 1, steps: 0 });
    const [rv] = await db.insert(t.revisions).values({ projectId: w, number: 1, source: 'web_upload', sourceFileKey: `sources/${w}/a.ldr`, sourceFileName: 'a.ldr' }).returning();
    await db.insert(t.revisionStepImages).values([{ revisionId: rv!.id, step: 1, mediaId: O.id }, { revisionId: rv!.id, step: 2, mediaId: O.id }]);
    expect(await d.alsoUsedIn(who.a, O.id, w)).toMatchObject({ buildRecords: 1, steps: 2, works: 0, posts: 0 });
  });

  describe('the sweep keeps a superseded crop that is still used for', () => {
    /** 만든 지 오래된 파생본 하나 (원본 O에서) — 아래 한 곳에서만 쓰인다 */
    const oldCrop = async () => {
      const O = await photo(who.a); const D = await photo(who.a);
      await db.update(t.media).set({ sourceMediaId: O.id, derivation: CROP, createdAt: new Date(Date.now() - 30 * 86_400_000) }).where(o.eq(t.media.id, D.id));
      return D.id;
    };
    const uses: [string, (id: string) => Promise<unknown>][] = [
      ['a work’s instructions file', async (id) => db.update(t.projects).set({ instructionsMediaId: id }).where(o.eq(t.projects.id, await work(who.a)))],
      ['a work’s published instructions file', async (id) => db.update(t.projects).set({ publishedInstructionsMediaId: id }).where(o.eq(t.projects.id, await work(who.a)))],
      ['an instructions PDF', async (id) => db.insert(t.instructionPdfs).values({ projectId: await work(who.a), mediaId: id })],
      ['a published instructions PDF', async (id) => db.insert(t.instructionPdfs).values({ projectId: await work(who.a), publishedMediaId: id })],
      ['an instructions report', async (id) => db.insert(t.instructionReports).values({ projectId: await work(who.a), reporterId: who.b, kind: 'other', pdfMediaId: id })],
      ['a creator feedback screenshot', async (id) => db.insert(t.creatorFeedback).values({ userId: who.a, kind: 'idea', message: 'x', screenshotMediaId: id })],
    ];
    it.each(uses)('%s', async (_name, use) => {
      const id = await oldCrop(); const unused = await oldCrop();
      await use(id);
      await d.sweepSupersededMedia();
      expect(await mediaRow(id)).toBeTruthy();
      expect(await mediaRow(unused)).toBeUndefined(); // 같은 정리가 안 쓰이는 것은 지운다
    });
  });

  it('public responses (project JSON, Litor v1) don’t carry the new columns', async () => {
    const w = await work(who.a, { status: 'published' }); const O = await photo(who.a);
    await gallery.appendToGallery({ id: w }, [O.id]);
    await d.replaceGalleryPhoto(who.a, w, O.id, await prepare(who.a, O.id));
    await gallery.appendToGallery({ id: w }, [(await outs.applyOutputToWork(who.a, (await output(who.a)).id, w, 'gallery') as { mediaId: string }).mediaId]);
    await pm.publishMedia(w);
    const q = await import('../src/lib/queries/project');
    const seen = JSON.stringify(await q.projectById(who.b, w));
    expect(JSON.parse(seen).media).toHaveLength(2); // 남에게 보이는 공개본: 다듬은 사진 + 적용한 결과
    const token = await (await import('../src/lib/tokens')).createToken(who.a, 'Litor on test');
    const lit = await (await app.request(`http://lefa.local/api/litor/v1/projects/${w}`, { headers: { authorization: `Bearer ${token}` } })).text();
    for (const body of [seen, lit]) for (const k of ['derivation', 'sourceMediaId', 'source_media_id', 'outputId', 'output_id', O.id]) expect(body).not.toContain(k);
  });

  it('reads a work’s Media Lab projects only when v2 is on, and only mine', async () => {
    const mp = await import('../src/lib/media-projects');
    const w = await work(who.a);
    await db.insert(t.mediaProjects).values({ ownerId: who.a, title: 'Promo', aspect: '9:16', durationS: 10, template: 'blank', sourceKind: 'work', workId: w, entry: { intent: 'promo', origin: 'showcase' } });
    expect(await mp.workMediaProjects(who.a, w)).toEqual([]);
    process.env.MEDIA_LAB_V2 = '1';
    expect(await mp.workMediaProjects(who.a, w)).toMatchObject([{ title: 'Promo', entry: { intent: 'promo', origin: 'showcase' } }]);
    expect(await mp.workMediaProjects(who.b, w)).toEqual([]);
  });

  it('finds the newest edit job for a photo beyond the few rows the work page shows, skipping archived ones and other works', async () => {
    const mp = await import('../src/lib/media-projects');
    process.env.MEDIA_LAB_V2 = '1';
    const w = await work(who.a); const other = await work(who.a);
    const target = await photo(who.a); const cover = await photo(who.a);
    const job = async (title: string, workId: string, mediaId: string, o: { status?: 'draft' | 'archived'; at: number }) => {
      const [m] = await db.insert(t.mediaProjects).values({ ownerId: who.a, title, aspect: '1:1', durationS: 10, template: 'blank', sourceKind: 'work', workId, status: o.status ?? 'draft', updatedAt: new Date(o.at) }).returning();
      await db.insert(t.mediaProjectAssets).values({ projectId: m!.id, kind: 'image', name: 'p.png', mediaId, status: 'ready' });
      return m!.id;
    };
    const base = Date.now() - 100_000;
    const oldest = await job('Old cover edit', w, target.id, { at: base });
    const older = await job('Older cover edit (archived)', w, target.id, { at: base + 10, status: 'archived' });
    await job('Other work, same photo', other, target.id, { at: base + 20 });
    for (let i = 0; i < 4; i++) await job(`Newer ${i}`, w, cover.id, { at: base + 100 + i });
    expect((await mp.workMediaProjects(who.a, w, 3)).some((j) => j.id === oldest)).toBe(false); // 줄에는 안 보인다
    const by = await mp.workJobsByPhoto(who.a, w);
    expect(by[target.id]).toMatchObject({ id: oldest, title: 'Old cover edit' });
    expect(by[target.id]!.id).not.toBe(older);
    expect(Object.keys(by).sort()).toEqual([target.id, cover.id].sort());
    expect(by[cover.id]!.title).toBe('Newer 3');
    expect(await mp.workJobsByPhoto(who.b, w)).toEqual({});
    delete process.env.MEDIA_LAB_V2;
    expect(await mp.workJobsByPhoto(who.a, w)).toEqual({});
  });

  it('deleting the account removes originals, crops and applied results', async () => {
    const [u] = await db.insert(t.users).values({ email: `ia-s2-gone-${stamp}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: 'Gone' });
    const w = await work(u!.id); const O = await photo(u!.id);
    await gallery.appendToGallery({ id: w }, [O.id]);
    const D = (await d.replaceGalleryPhoto(u!.id, w, O.id, await prepare(u!.id, O.id)) as { mediaId: string }).mediaId;
    const applied = await outs.applyOutputToWork(u!.id, (await output(u!.id)).id, w, 'gallery') as { mediaId: string };
    const keys = (await db.select().from(t.media).where(o.eq(t.media.ownerId, u!.id))).map((m) => m.storageKey);
    expect(await (await import('../src/lib/account-delete')).deleteAccount(u!.id)).toMatchObject({ ok: true });
    expect(await db.select().from(t.media).where(o.inArray(t.media.id, [O.id, D, applied.mediaId]))).toHaveLength(0);
    for (const k of keys) expect(await storage.exists(k)).toBeNull();
  });
});
