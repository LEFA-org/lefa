// 실물 창작자 P1 통합 (lefa_test DB, 실제 웹 경로 /api/rpc · /api/load): Build Log 사진 목록(날짜순 · 숨긴 글 · 가린 글 제외) · 남의 작품은 404 · 만들기(같은 사진을 가리킴 · 날짜 · 템플릿 · 사진 한도) ·
// 프로젝트를 지워도 원본 사진은 남는다 · 편집기에서 사진 더하기(내 작품 진행 글 사진만) · 데이터 내려받기에 날짜가 실린다 · 계정 삭제
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import { PHYSICAL_CONFIG } from '../src/lib/media-physical-p1-config';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

describe.skipIf(!url)('media lab physical P1: Build Log photos', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let ms: typeof import('../src/lib/media-scene'); let storage: typeof import('../src/lib/storage');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b' | 'gone', Who> = {} as never;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 31) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  const edit = async (id: string, as: Who | null) =>
    wire.decode<{ data?: any }>(await (await web(`/api/load/studio-media-project-export?${new URLSearchParams({ __p: JSON.stringify({ id }), __path: `/studio/media/projects/${id}/export` })}`, as)).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  let workA = ''; let workGone = ''; let workEmpty = ''; let workBig = '';
  const mediaOf: Record<string, string[]> = {}; // 작품 → 진행 글 사진(날짜순)
  let draftMedia = ''; let workKst = ''; let hiddenMedia = ''; let moderatedMedia = ''; let otherMedia = '';
  const day = (n: number) => new Date(Date.UTC(2026, 10, 3 + n, 12));

  const mkWork = async (owner: string, name: string) => (await db.insert(t.projects).values({ ownerId: owner, title: `P1 ${name} ${stamp}`, slug: `p1-${name}-${stamp}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning())[0]!.id;
  /** 진행 글 하나 + 사진 n장 (날짜 = day(at)). origin을 주면 가져온 글 — 원래 올린 날을 쓴다 */
  const post = async (owner: string, projectId: string, o: { at: number; photos: number; hidden?: boolean; moderated?: boolean; draft?: boolean; kind?: 'progress' | 'general'; postedAt?: string; createdAt?: Date }) => {
    const [p] = await db.insert(t.posts).values({ authorId: owner, kind: o.kind ?? 'progress', body: 'Update', projectId, visibility: o.draft ? 'draft' : 'public', createdAt: o.createdAt ?? day(o.at),
      ...(o.hidden ? { hiddenAt: new Date() } : {}), ...(o.moderated ? { moderation: { reason: 'x', message: 'x', by: 'ops', at: new Date().toISOString() } } : {}),
      ...(o.postedAt ? { origin: { provider: 'instagram' as const, externalId: `x${randomBytes(3).toString('hex')}`, url: null, postedAt: o.postedAt, account: null } } : {}) }).returning();
    const ids: string[] = [];
    for (let i = 0; i < o.photos; i++) {
      const [m] = await db.insert(t.media).values({ ownerId: owner, kind: 'image', storageKey: `media/p1-${stamp}-${p!.id}-${i}.jpg`, mime: 'image/jpeg', bytes: 1000, width: 800, height: 600 }).returning();
      await db.insert(t.postMedia).values({ postId: p!.id, mediaId: m!.id, position: i }); ids.push(m!.id);
    }
    return ids;
  };

  beforeAll(async () => {
    process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); ms = await import('../src/lib/media-scene'); storage = await import('../src/lib/storage');
    for (const name of ['a', 'b', 'gone'] as const) {
      const [u] = await db.insert(t.users).values({ email: `p1-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `P1 ${name}`, handle: `p1_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    workA = await mkWork(who.a.id, 'a'); workGone = await mkWork(who.gone.id, 'gone'); workEmpty = await mkWork(who.a.id, 'empty'); workBig = await mkWork(who.a.id, 'big');
    // 날짜가 뒤섞인 순서로 만든다 — 목록은 글 날짜순이어야 한다 (11/9 글이 먼저 만들어졌어도 11/3 글 뒤)
    const late = await post(who.a.id, workA, { at: 6, photos: 2 });
    const early = await post(who.a.id, workA, { at: 0, photos: 2 });
    const imported = await post(who.a.id, workA, { at: 20, photos: 1, postedAt: new Date(Date.UTC(2026, 10, 4, 12)).toISOString() }); // 가져온 글: Lefa에 쓴 날(11/23)이 아니라 원래 올린 날(11/4)
    hiddenMedia = (await post(who.a.id, workA, { at: 2, photos: 1, hidden: true }))[0]!;
    moderatedMedia = (await post(who.a.id, workA, { at: 3, photos: 1, moderated: true }))[0]!;
    await post(who.a.id, workA, { at: 4, photos: 1, kind: 'general' }); // 진행 글이 아니다
    draftMedia = (await post(who.a.id, workA, { at: 5, photos: 1, draft: true }))[0]!; // 초안 글 — Build Log 탭에도 안 나온다
    mediaOf.a = [...early, ...imported, ...late];
    // 한국 기준 날짜: UTC로는 11/9 20:00 · 11/10 02:00 (날짜가 갈린다) = 한국 시간 11/10 05:00 · 11:00 (같은 날)
    workKst = await mkWork(who.a.id, 'kst');
    await post(who.a.id, workKst, { at: 0, photos: 1, createdAt: new Date(Date.UTC(2026, 10, 9, 20)) });
    await post(who.a.id, workKst, { at: 0, photos: 1, createdAt: new Date(Date.UTC(2026, 10, 10, 2)) });
    otherMedia = (await post(who.gone.id, workGone, { at: 1, photos: 2 }))[0]!;
    await post(who.a.id, workEmpty, { at: 1, photos: 0 }); // 진행 글은 있지만 사진이 없다
    // 한도를 넘는 사진: 진행 글 하나에 65장
    mediaOf.big = await post(who.a.id, workBig, { at: 1, photos: PHYSICAL_CONFIG.maxPhotos + 5 });
    // 작품 사진(진행 글이 아닌 갤러리)도 둔다 — Build Log가 없을 때 대신 쓴다
    const [wm] = await db.insert(t.media).values({ ownerId: who.a.id, kind: 'image', storageKey: `media/p1-work-${stamp}.jpg`, mime: 'image/jpeg', bytes: 1000, width: 800, height: 600 }).returning();
    await db.insert(t.projectMedia).values({ projectId: workEmpty, mediaId: wm!.id, position: 0 });
  });

  it('lists the Build Log photos oldest first (imported posts by their original date), without hidden · moderated posts or non-progress posts', async () => {
    const r = await rpc('media-projects', 'listBuildLogPhotos', [workA], who.a);
    expect(r.ok).toBe(true);
    expect(r.photos.map((p: { mediaId: string }) => p.mediaId)).toEqual(mediaOf.a);
    expect(r.photos.map((p: { date: string }) => p.date)).toEqual(['2026-11-03', '2026-11-03', '2026-11-04', '2026-11-09', '2026-11-09']);
    expect(r.photos.some((p: { mediaId: string }) => [hiddenMedia, moderatedMedia, draftMedia].includes(p.mediaId))).toBe(false);
    expect(r.posts).toBe(3); expect(r.photos.every((p: { url: string }) => typeof p.url === 'string' && p.url.length > 0)).toBe(true);
  });

  it('dates are cut in Korean time: posts written before 09:00 KST do not fall on the day before', async () => {
    const r = await rpc('media-projects', 'listBuildLogPhotos', [workKst], who.a);
    expect(r.photos.map((p: { date: string }) => p.date)).toEqual(['2026-11-10', '2026-11-10']);
  });

  it('only the owner can list: someone else’s work (even public) and a missing work are the same NOT_FOUND', async () => {
    expect(await rpc('media-projects', 'listBuildLogPhotos', [workA], who.b)).toMatchObject({ code: 'NOT_FOUND' });
    expect(await rpc('media-projects', 'listBuildLogPhotos', [workGone], who.a)).toMatchObject({ code: 'NOT_FOUND' });
    expect(await rpc('media-projects', 'listBuildLogPhotos', [workA], null)).toMatchObject({ code: 'NOT_FOUND' });
    expect(await rpc('media-projects', 'listBuildLogPhotos', ['00000000-0000-4000-8000-000000000000'], who.a)).toMatchObject({ code: 'NOT_FOUND' });
    expect(await rpc('media-projects', 'listBuildLogPhotos', ['nope'], who.a)).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('reports a work with a progress post but no photos (and its own photos for the fallback)', async () => {
    const r = await rpc('media-projects', 'listBuildLogPhotos', [workEmpty], who.a);
    expect(r).toMatchObject({ ok: true, posts: 1, workPhotos: 1 }); expect(r.photos).toEqual([]);
  });

  it('creates a project from the Build Log: same media (no copy), post dates on the files and the snapshot, Build Timelapse with Day labels', async () => {
    const made = await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: workA, aspect: '9:16', duration: 20, title: `Log ${stamp}`, buildLog: 'all', template: 'build_timelapse' }], who.a);
    expect(made.ok).toBe(true);
    const rows = await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, made.id)).orderBy(t.mediaProjectAssets.position);
    expect(rows.map((r) => r.mediaId)).toEqual(mediaOf.a); // 같은 media 줄, 날짜순
    expect(rows.every((r) => (r.meta as Record<string, unknown>).from === 'buildlog' && !(r.meta as Record<string, unknown>).uploaded)).toBe(true);
    expect(rows.map((r) => (r.meta as Record<string, unknown>).date)).toEqual(['2026-11-03', '2026-11-03', '2026-11-04', '2026-11-09', '2026-11-09']);
    const page = await edit(made.id, who.a); const s = page.snapshot as import('../src/lib/media-scene').ProjectSnapshot;
    expect(s.templateSlug).toBe('build-timelapse');
    const tl = ms.timelapseOf(s)!; expect(tl.photos).toHaveLength(5); expect(tl.days).toBe(true);
    expect(s.assets.filter((a) => a.kind === 'image').map((a) => a.date)).toEqual(['2026-11-03', '2026-11-03', '2026-11-04', '2026-11-09', '2026-11-09']);
    expect(ms.validateSnapshot(s).ok).toBe(true);
    expect(await db.select({ n: o.sql<number>`count(*)::int` }).from(t.media).where(o.inArray(t.media.id, mediaOf.a!))).toEqual([{ n: 5 }]);
  });

  it('a chosen subset keeps its post order; a photo from a hidden or someone else’s post is refused; a duplicate is refused', async () => {
    const pick = [mediaOf.a![4]!, mediaOf.a![0]!]; // 일부러 거꾸로 — 담기는 것은 날짜순
    const made = await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: workA, aspect: '4:5', duration: 20, title: `Two ${stamp}`, buildLog: pick, template: 'before_after' }], who.a);
    expect(made.ok).toBe(true);
    const rows = await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, made.id)).orderBy(t.mediaProjectAssets.position);
    expect(rows.map((r) => r.mediaId)).toEqual([mediaOf.a![0], mediaOf.a![4]]);
    const s = (await edit(made.id, who.a)).snapshot as import('../src/lib/media-scene').ProjectSnapshot;
    expect(s.templateSlug).toBe('before-after'); expect(ms.beforeAfterOf(s)).toMatchObject({ beforeId: expect.any(String), afterId: expect.any(String) });
    const bad = (ids: string[]) => rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: workA, aspect: '9:16', duration: 20, title: 'x', buildLog: ids }], who.a);
    expect(await bad([hiddenMedia])).toMatchObject({ code: 'BAD_INPUT' });
    expect(await bad([moderatedMedia])).toMatchObject({ code: 'BAD_INPUT' });
    expect(await bad([draftMedia])).toMatchObject({ code: 'BAD_INPUT' });
    expect(await bad([otherMedia])).toMatchObject({ code: 'BAD_INPUT' }); // 남의 작품의 사진
    expect(await bad([mediaOf.a![0]!, mediaOf.a![0]!])).toMatchObject({ code: 'BAD_INPUT' });
    expect(await bad(['nope'] as string[])).toMatchObject({ error: 'Choose photos from your Build Log.' });
    // 남의 작품으로 만들기 (공개된 것도)
    expect(await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: workGone, aspect: '9:16', duration: 20, title: 'x', buildLog: 'all' }], who.a)).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('caps one video at the photo limit: "all" takes the first photos up to the limit, a longer explicit list is refused', async () => {
    const max = PHYSICAL_CONFIG.maxPhotos;
    const all = await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: workBig, aspect: '9:16', duration: 20, title: `Big ${stamp}`, buildLog: 'all', template: 'build_timelapse' }], who.a);
    expect(all.ok).toBe(true);
    const rows = await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, all.id)).orderBy(t.mediaProjectAssets.position);
    expect(rows).toHaveLength(max); expect(rows.map((r) => r.mediaId)).toEqual(mediaOf.big!.slice(0, max));
    const s = (await edit(all.id, who.a)).snapshot as import('../src/lib/media-scene').ProjectSnapshot;
    expect(ms.timelapseOf(s)!.photos).toHaveLength(max); expect(s.scenes).toHaveLength(3); expect(ms.validateSnapshot(s).ok).toBe(true);
    expect(await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: workBig, aspect: '9:16', duration: 20, title: 'x', buildLog: mediaOf.big }], who.a)).toMatchObject({ code: 'LIMIT' });
  });

  it('Build Log photos do not count toward the upload limit of a project (only uploaded files do)', async () => {
    const made = await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: workBig, aspect: '9:16', duration: 20, title: `Cap ${stamp}`, buildLog: 'all', template: 'build_timelapse' }], who.a);
    const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    const form = new FormData(); form.append('files', new File([PNG], 'up.png', { type: 'image/png' }));
    const mp = await import('../src/lib/media-projects');
    const r = await mp.addProjectAssets(who.a.id, made.id, form);
    expect(r).toMatchObject({ ok: true }); // 60장을 담아 두었어도 업로드는 막히지 않는다
  });

  it('a work with no Build Log photos and no 3D model cannot start from the Build Log; without buildLog the old path (work photos) is unchanged', async () => {
    expect(await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: workEmpty, aspect: '9:16', duration: 20, title: 'x', buildLog: 'all' }], who.a)).toMatchObject({ code: 'BAD_INPUT' });
    const made = await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: workEmpty, aspect: '9:16', duration: 20, title: `Old ${stamp}` }], who.a);
    expect(made.ok).toBe(true);
    const rows = await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, made.id));
    expect(rows.map((r) => (r.meta as Record<string, unknown>).from)).toEqual(['work']);
  });

  it('deleting the project keeps the source photos and the posts (the files are pointers)', async () => {
    const made = await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: workA, aspect: '9:16', duration: 20, title: `Del ${stamp}`, buildLog: 'all', template: 'build_timelapse' }], who.a);
    expect(made.ok).toBe(true);
    expect(await rpc('media-projects', 'deleteMediaProject', [made.id], who.a)).toMatchObject({ ok: true });
    expect(await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, made.id))).toHaveLength(0);
    expect(await db.select({ n: o.sql<number>`count(*)::int` }).from(t.media).where(o.inArray(t.media.id, mediaOf.a!))).toEqual([{ n: 5 }]);
    expect(await db.select({ n: o.sql<number>`count(*)::int` }).from(t.postMedia).where(o.inArray(t.postMedia.mediaId, mediaOf.a!))).toEqual([{ n: 5 }]);
    expect((await rpc('media-projects', 'listBuildLogPhotos', [workA], who.a)).photos).toHaveLength(5);
  });

  it('"Choose photos" in the editor adds Build Log photos of the linked work only (idempotent), and refuses others’', async () => {
    const made = await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: workA, aspect: '9:16', duration: 20, title: `Add ${stamp}`, buildLog: [mediaOf.a![0]!, mediaOf.a![1]!], template: 'before_after' }], who.a);
    const list = await rpc('media-projects', 'listProjectBuildLog', [made.id], who.a);
    expect(list.ok).toBe(true); expect(list.log.photos).toHaveLength(5); expect(Object.keys(list.have).sort()).toEqual([mediaOf.a![0]!, mediaOf.a![1]!].sort());
    const add = await rpc('media-projects', 'addMediaProjectBuildLog', [made.id, [mediaOf.a![0]!, mediaOf.a![3]!]], who.a);
    expect(add.ok).toBe(true); expect(add.assets).toHaveLength(2);
    expect(add.assets[0].assetId).toBe(list.have[mediaOf.a![0]!]); // 이미 든 것은 그대로
    const again = await rpc('media-projects', 'addMediaProjectBuildLog', [made.id, [mediaOf.a![3]!]], who.a);
    expect(again.assets[0].assetId).toBe(add.assets[1].assetId);
    const rows = await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, made.id));
    expect(rows).toHaveLength(3);
    expect(await rpc('media-projects', 'addMediaProjectBuildLog', [made.id, [hiddenMedia]], who.a)).toMatchObject({ code: 'BAD_INPUT' });
    expect(await rpc('media-projects', 'addMediaProjectBuildLog', [made.id, [otherMedia]], who.a)).toMatchObject({ code: 'BAD_INPUT' });
    expect(await rpc('media-projects', 'addMediaProjectBuildLog', [made.id, [mediaOf.a![0]!]], who.b)).toMatchObject({ code: 'NOT_FOUND' }); // 남의 프로젝트
    expect(await rpc('media-projects', 'listProjectBuildLog', [made.id], who.b)).toMatchObject({ code: 'NOT_FOUND' });
    expect(await rpc('media-projects', 'addMediaProjectBuildLog', [made.id, Array.from({ length: PHYSICAL_CONFIG.maxPhotos + 1 }, () => mediaOf.a![0]!)], who.a)).toMatchObject({ code: expect.stringMatching(/BAD_INPUT|LIMIT/) });
  });

  it('a copy keeps the Build Log pointers and dates; the data download lists the date; account deletion removes the project but nothing else breaks', async () => {
    const made = await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId: workGone, aspect: '9:16', duration: 20, title: `Gone ${stamp}`, buildLog: 'all', template: 'before_after' }], who.gone);
    expect(made.ok).toBe(true);
    const copy = await rpc('media-projects', 'duplicateMediaProject', [made.id], who.gone);
    const copied = await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, copy.id));
    expect(copied.map((r) => (r.meta as Record<string, unknown>).from)).toEqual(['buildlog', 'buildlog']);
    expect(copied.every((r) => (r.meta as Record<string, unknown>).date === '2026-11-04')).toBe(true);
    const ex = await import('../src/lib/data-export');
    const req = await ex.requestExport(who.gone.id); await ex.buildExport(req.id);
    const files = unzipSync(new Uint8Array(readFileSync(storage.storagePath(`exports/${who.gone.id}/${req.id}.zip`))));
    const data = JSON.parse(strFromU8(files['lefa-data.json']!));
    const mine = data.mediaProjects.find((x: { id: string }) => x.id === made.id);
    expect(mine.files).toEqual([expect.objectContaining({ origin: 'buildlog', date: '2026-11-04' }), expect.objectContaining({ origin: 'buildlog', date: '2026-11-04' })]);
    expect(mine.snapshot).toBeNull(); // 편집기가 저장하기 전에는 스냅샷이 없다 — 날짜는 파일 줄에 있다 (저장한 뒤의 스냅샷은 자산의 date를 그대로 싣는다)
    const { deleteAccount } = await import('../src/lib/account-delete');
    expect(await deleteAccount(who.gone.id)).toMatchObject({ ok: true });
    expect(await db.select().from(t.mediaProjectAssets).where(o.inArray(t.mediaProjectAssets.projectId, [made.id, copy.id]))).toHaveLength(0);
    // 다른 사람의 Build Log는 그대로
    expect((await rpc('media-projects', 'listBuildLogPhotos', [workA], who.a)).photos).toHaveLength(5);
  });
});
