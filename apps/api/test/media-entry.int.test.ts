// Studio IA v2 S6 · 작품에서 Media Lab으로 통합 테스트 (lefa_test DB, 실제 웹 경로 /api/load · /api/rpc/media-projects):
// 진입 주소는 읽기만 한다(새로고침해도 프로젝트 · 작업이 생기지 않는다) · 내 작품이면 entry(목적 · 서버가 만든 돌아갈 주소 · 그 작품 갤러리의 고른 사진만) ·
// 남의 작품 · 남의 사진 · 모르는 값은 버리고 이름을 돌려주지 않는다 · v2 꺼짐 + intent → 안내(옛 편집 아님), intent 없는 옛 주소는 그대로 · MEDIA_LAB=0 → 404 ·
// createMediaProject는 고른 사진만 담고 들어온 길을 남긴다(남의 것 · 갤러리 밖 · 렌더는 버린다) · /studio/media?work= 필터(남의 작품이면 무시)
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

describe.skipIf(!url)('media entry from a work (Studio IA v2 S6)', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  const work: Record<'a' | 'aOther' | 'b' | 'aModel' | 'aVideos', string> = {} as never;
  const photo: Record<'a1' | 'a2' | 'a3' | 'aLoose' | 'aRender' | 'aOther' | 'b1' | 'v1' | 'v2', string> = {} as never;
  const B_TITLE = `Secret B work ${stamp}`;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 7) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const loadRaw = async (name: string, path: string, as: Who | null, sp: Record<string, string> = {}) =>
    (await web(`/api/load/${name}?${new URLSearchParams({ __p: '{}', __path: path, ...sp })}`, as)).text();
  const load = async (name: string, path: string, as: Who | null, sp: Record<string, string> = {}) => wire.decode<{ data?: any; notFound?: boolean }>(await loadRaw(name, path, as, sp)); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (fn: string, args: unknown[], as: Who | null) => {
    const res = await web(`/api/rpc/media-projects/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return { status: res.status, ...wire.decode<{ data?: any; notFound?: boolean }>(await res.text()) }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const create = async (as: Who, extra: Record<string, unknown>) => (await rpc('createMediaProject', [{ source: 'work', aspect: '4:5', duration: 20, title: 'Cover', ...extra }], as)).data;
  const counts = async (userId: string) => {
    const [p] = await db.execute(o.sql`select (select count(*)::int from media_projects where owner_id = ${userId}) as projects, (select count(*)::int from media_jobs where user_id = ${userId}) as jobs`) as unknown as { projects: number; jobs: number }[];
    return p!;
  };
  const assetsOf = async (id: string) => (await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, id))).filter((a) => a.kind !== 'model').map((a) => a.mediaId).sort();
  const entryUrl = (w: string, extra: Record<string, string> = {}) => ({ source: 'work', work: w, intent: 'cover', origin: 'showcase', ...extra });

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-entry-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `entry-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Entry ${name}`, handle: `en_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const mk = async (ownerId: string, title: string) => (await db.insert(t.projects).values({ ownerId, title, slug: `en-${randomBytes(4).toString('hex')}-${stamp}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning())[0]!.id;
    work.a = await mk(who.a.id, `Entry A ${stamp}`); work.aOther = await mk(who.a.id, `Entry A other ${stamp}`); work.b = await mk(who.b.id, B_TITLE);
    const media = async (ownerId: string, kind: 'image' | 'render' | 'video' = 'image') => (await db.insert(t.media).values({ ownerId, kind, storageKey: `media/${ownerId}/en-${randomBytes(6).toString('hex')}.${kind === 'video' ? 'mp4' : 'png'}`, mime: kind === 'video' ? 'video/mp4' : 'image/png', bytes: 68, width: 1, height: 1 }).returning())[0]!.id;
    for (const k of ['a1', 'a2', 'a3', 'aLoose', 'aOther'] as const) photo[k] = await media(who.a.id);
    photo.aRender = await media(who.a.id, 'render'); photo.b1 = await media(who.b.id); photo.v1 = await media(who.a.id, 'video'); photo.v2 = await media(who.a.id, 'video');
    // 3D 모델만 있는 작품 · 동영상만 있는 작품
    work.aModel = await mk(who.a.id, `Entry A model ${stamp}`); work.aVideos = await mk(who.a.id, `Entry A videos ${stamp}`);
    const [rv] = await db.insert(t.revisions).values({ projectId: work.aModel, number: 1, source: 'web_upload', sourceFileKey: `sources/${work.aModel}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready',
      packageKey: `packages/${work.aModel}/1`, partCount: 12, capabilities: { view3d: true, partSelection: true, poses: false, steps: false } }).returning();
    await db.update(t.projects).set({ currentRevisionId: rv!.id }).where(o.eq(t.projects.id, work.aModel));
    await db.insert(t.projectMedia).values([
      { projectId: work.a, mediaId: photo.a1, position: 0 }, { projectId: work.a, mediaId: photo.a2, position: 1 }, { projectId: work.a, mediaId: photo.a3, position: 2 }, { projectId: work.a, mediaId: photo.aRender, position: 3 },
      { projectId: work.aOther, mediaId: photo.aOther, position: 0 }, { projectId: work.b, mediaId: photo.b1, position: 0 },
      { projectId: work.aVideos, mediaId: photo.v1, position: 0 }, { projectId: work.aVideos, mediaId: photo.v2, position: 1 },
    ]);
    process.env.MEDIA_LAB_V2 = '1';
  });
  afterEach(() => { vi.unstubAllEnvs(); process.env.MEDIA_LAB_V2 = '1'; });

  it('my work + intent: the wizard gets the entry (server-made return address, only photos from that work’s gallery); reloading makes nothing', async () => {
    const before = await counts(who.a.id);
    const media = [photo.a2, 'junk', photo.aLoose, photo.b1, photo.aOther, photo.aRender, photo.a2.toUpperCase(), photo.a1].join(',');
    for (let i = 0; i < 3; i++) {
      const r = await load('studio-media-new', '/studio/media/new', who.a, entryUrl(work.a, { origin: 'publish', media, back: 'https://evil.example/', flow: 'v2' }));
      expect(r.data.mode).toBe('wizard');
      expect(r.data.wizard.tour).toBe(false); // 목적을 갖고 왔으면 둘러보기가 저절로 열리지 않는다
      const e = r.data.wizard.entry;
      expect(e).toMatchObject({ workId: work.a, intent: 'cover', origin: 'publish', back: `/studio/projects/${work.a}?tab=publish` });
      expect(e.photos.map((p: { id: string }) => p.id)).toEqual([photo.a2, photo.a1]); // 받은 순서, 남의 것 · 갤러리 밖 · 다른 작품 · 렌더 · 겹친 것은 뺀다
      expect(JSON.stringify(r.data)).not.toContain('evil.example');
    }
    expect(await counts(who.a.id)).toEqual(before); // 새로고침만으로는 프로젝트도 내보내기 작업도 생기지 않는다
  });

  it('junk values are dropped: unknown intent → the old source=work wizard, unknown origin → showcase', async () => {
    const junk = await load('studio-media-new', '/studio/media/new', who.a, entryUrl(work.a, { intent: 'poster' }));
    expect(junk.data.mode).toBe('wizard'); expect(junk.data.wizard.entry).toBeNull();
    const odd = await load('studio-media-new', '/studio/media/new', who.a, entryUrl(work.a, { origin: '//evil.example', intent: 'promo' }));
    expect(odd.data.wizard.entry).toMatchObject({ intent: 'promo', origin: 'showcase', back: `/studio/projects/${work.a}?tab=showcase`, photos: [] });
  });

  it('someone else’s work: no entry and no title, even though the work is public', async () => {
    const raw = await loadRaw('studio-media-new', '/studio/media/new', who.a, entryUrl(work.b, { media: photo.b1 }));
    const r = wire.decode<{ data: any }>(raw); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(r.data.mode).toBe('wizard'); expect(r.data.wizard.entry).toBeNull();
    expect(raw).not.toContain(B_TITLE); expect(raw).not.toContain(photo.b1);
    expect((await load('studio-media-new', '/studio/media/new', null, entryUrl(work.a))).data).toBeUndefined(); // 로그인하지 않으면 로그인으로
  });

  it('v2 off + intent → an “isn’t available yet” notice with a way back, not the old editor; old addresses without intent stay as they were', async () => {
    vi.stubEnv('MEDIA_LAB_V2', '');
    const r = await load('studio-media-new', '/studio/media/new', who.a, entryUrl(work.a, { origin: 'publish' }));
    expect(r.data).toMatchObject({ mode: 'unavailable', back: `/studio/projects/${work.a}?tab=publish`, wizard: null, work: null });
    const raw = await loadRaw('studio-media-new', '/studio/media/new', who.a, entryUrl(work.b));
    expect(wire.decode<{ data: { back: string } }>(raw).data.back).toBe('/studio/projects'); expect(raw).not.toContain(B_TITLE);
    expect((await load('studio-media-new', '/studio/media/new', who.a, { source: 'work', work: work.a })).data.mode).toBe('edit'); // 옛 북마크
    expect((await load('studio-media-new', '/studio/media/new', who.a, { work: work.a })).data.mode).toBe('edit');
    expect((await load('studio-media-new', '/studio/media/new', who.a, entryUrl(work.a, { intent: 'nope' }))).data.mode).toBe('edit');
  });

  it('MEDIA_LAB=0: the entry address is a 404 like every Media screen', async () => {
    vi.stubEnv('MEDIA_LAB', '0');
    expect((await load('studio-media-new', '/studio/media/new', who.a, entryUrl(work.a))).notFound).toBe(true);
    expect((await load('studio-media', '/studio/media', who.a, { work: work.a })).notFound).toBe(true);
  });

  it('createMediaProject takes only the chosen photos that are in that work’s gallery and keeps the entry', async () => {
    const r = await create(who.a, { workId: work.a, mediaIds: [photo.a3, photo.aLoose, photo.b1, photo.aOther, photo.aRender, 'junk', photo.a3], entry: { intent: 'cover', origin: 'showcase', back: 'https://evil.example' } });
    expect(r).toMatchObject({ ok: true });
    expect(await assetsOf(r.id)).toEqual([photo.a3]);
    const [row] = await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, r.id));
    expect(row!.entry).toEqual({ intent: 'cover', origin: 'showcase' }); expect(row!.workId).toBe(work.a);
    expect((await counts(who.a.id)).jobs).toBe(0); // 만들어도 한도는 쓰지 않는다 (내보내기 작업만)
  });

  it('picked photos that are all gone → refused (nothing made, no other photos swapped in); a bad entry is not kept; too many ids are cut to PHOTOS_MAX', async () => {
    const before = await counts(who.a.id);
    const gone = await rpc('createMediaProject', [{ source: 'work', workId: work.a, mediaIds: [photo.b1, photo.aLoose], entry: { intent: 'cover', origin: 'showcase' }, aspect: '4:5', duration: 20, title: 'x' }], who.a);
    expect(gone.data).toMatchObject({ code: 'BAD_INPUT', error: 'The photos you picked aren’t in this work anymore. Reload and pick again.' });
    const many = await rpc('createMediaProject', [{ source: 'work', workId: work.a, mediaIds: [...Array.from({ length: 25 }, () => crypto.randomUUID()), photo.a1], aspect: '4:5', duration: 20, title: 'x' }], who.a);
    expect(many.data).toMatchObject({ code: 'BAD_INPUT' }); // a1은 21번째라 잘렸고, 남은 20개는 이 작품 사진이 아니다
    expect(await counts(who.a.id)).toEqual(before);
    const bad = await create(who.a, { workId: work.a, mediaIds: [photo.a2], entry: { intent: 'banner', origin: 'showcase' } });
    expect(await assetsOf(bad.id)).toEqual([photo.a2]);
    expect((await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, bad.id)))[0]!.entry).toBeNull();
    const plain = await create(who.a, { workId: work.a }); // 진입이 아니면 예전처럼 작품 사진 전부
    expect(await assetsOf(plain.id)).toEqual([photo.a1, photo.a2, photo.a3].sort());
    expect((await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, plain.id)))[0]!.entry).toBeNull();
  });

  it('a still (cover, gallery) with nothing picked takes one photo: the cover, else the first photo; model only → the model; videos only → the videos', async () => {
    const still = (workId: string, intent = 'cover') => create(who.a, { workId, entry: { intent, origin: 'showcase' } });
    expect(await assetsOf((await still(work.a)).id)).toEqual([photo.a1]); // 표지가 없으면 갤러리의 첫 사진
    await db.update(t.projects).set({ coverMediaId: photo.a3 }).where(o.eq(t.projects.id, work.a));
    expect(await assetsOf((await still(work.a, 'gallery')).id)).toEqual([photo.a3]); // 표지
    await db.update(t.projects).set({ coverMediaId: photo.aRender }).where(o.eq(t.projects.id, work.a));
    expect(await assetsOf((await still(work.a)).id)).toEqual([photo.a1]); // 렌더 표지는 사진이 아니다 → 첫 사진
    await db.update(t.projects).set({ coverMediaId: null }).where(o.eq(t.projects.id, work.a));
    const model = await still(work.aModel);
    expect(await assetsOf(model.id)).toEqual([]);
    expect((await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, model.id))).map((x) => x.kind)).toEqual(['model']);
    expect(await assetsOf((await still(work.aVideos)).id)).toEqual([photo.v1, photo.v2].sort()); // 빈 장면이 되지 않게
    const picked = await create(who.a, { workId: work.a, mediaIds: [photo.a3, photo.a1], entry: { intent: 'cover', origin: 'showcase' } });
    expect(await assetsOf(picked.id)).toEqual([photo.a1, photo.a3].sort()); // 여러 장을 골랐으면 그것들
    const promo = await create(who.a, { workId: work.a, entry: { intent: 'promo', origin: 'publish' } });
    expect(await assetsOf(promo.id)).toEqual([photo.a1, photo.a2, photo.a3].sort()); // 홍보는 작품 사진 전부 (예전처럼)
  });

  it('someone else’s work or photos: the work is refused, their photos never get in', async () => {
    const r = await rpc('createMediaProject', [{ source: 'work', workId: work.b, mediaIds: [photo.b1], aspect: '4:5', duration: 20, title: 'x', entry: { intent: 'cover', origin: 'showcase' } }], who.a);
    expect(r.data).toMatchObject({ code: 'NOT_FOUND' });
    const mine = await create(who.b, { workId: work.b, mediaIds: [photo.a1, photo.b1] });
    expect(await assetsOf(mine.id)).toEqual([photo.b1]);
  });

  it('/studio/media?work=: my work filters the list; someone else’s work is ignored without its title', async () => {
    const other = await create(who.a, { workId: work.aOther });
    const all = (await load('studio-media', '/studio/media', who.a)).data;
    expect(all.work).toBeNull();
    expect(all.works.map((w: { id: string }) => w.id).sort()).toEqual([work.a, work.aOther, work.aModel, work.aVideos].sort());
    const only = (await load('studio-media', '/studio/media', who.a, { work: work.aOther })).data;
    expect(only.work).toEqual({ id: work.aOther, title: `Entry A other ${stamp}` });
    expect(only.projects.map((p: { id: string }) => p.id)).toEqual([other.id]);
    const raw = await loadRaw('studio-media', '/studio/media', who.a, { work: work.b });
    const ignored = wire.decode<{ data: any }>(raw).data; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(ignored.work).toBeNull(); expect(ignored.projects.length).toBe(all.projects.length); expect(raw).not.toContain(B_TITLE);
    expect((await load('studio-media', '/studio/media', who.a, { work: 'not-a-uuid' })).data.projects.length).toBe(all.projects.length);
    // b의 목록에는 a의 작품이 없다 (a의 작품 id로 걸러도 무시)
    const b = (await load('studio-media', '/studio/media', who.b, { work: work.a })).data;
    expect(b.work).toBeNull(); expect(b.works.map((w: { id: string }) => w.id)).toEqual([work.b]);
  });
});
