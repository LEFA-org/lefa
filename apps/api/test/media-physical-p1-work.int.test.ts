// 실물 창작자 P1 · D16 E: 작품 페이지 Build Log 탭의 "Make a progress video" 입구 (loader progressVideo).
// 주인만 · Media Lab v2가 켜져 있을 때만 · 진행 글 사진이 한 장 이상일 때만 (숨긴 · 운영자가 가린 글의 사진은 세지 않는다). 남의 작품 · 로그인 없음은 false
import { createHash, randomBytes } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
describe.skipIf(!url)('progress video entry on the work page', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let wire: typeof import('../src/wire');
  let count: typeof import('../src/lib/media-buildlog')['buildLogPhotoCount'];
  type Who = { id: string; cookie: string };
  const stamp = Date.now(); const ip = `198.51.100.${(stamp + 7) % 200}`;
  const who = {} as Record<'a' | 'b', Who>;
  const work = {} as Record<'photos' | 'hiddenOnly' | 'none', string>;
  const load = async (id: string, as: Who | null) => {
    const headers = new Headers({ 'user-agent': UA, 'x-forwarded-for': ip }); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    const q = new URLSearchParams({ __p: JSON.stringify({ id }), __path: `/projects/${id}?tab=log`, tab: 'log' });
    const res = await app.request(`http://lefa.local/api/load/project?${q}`, { headers });
    return wire.decode<{ data?: { progressVideo: boolean; tab: string } }>(await res.text()).data;
  };

  beforeAll(async () => {
    process.env.MEDIA_LAB_V2 = '1';
    t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    ({ buildLogPhotoCount: count } = await import('../src/lib/media-buildlog'));
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `pv-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Pv ${name}`, handle: `pv_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const mk = async (name: string) => (await db.insert(t.projects).values({ ownerId: who.a.id, title: `Pv ${name} ${stamp}`, slug: `pv-${name}-${stamp}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning())[0]!.id;
    work.photos = await mk('photos'); work.hiddenOnly = await mk('hidden'); work.none = await mk('none');
    const post = async (projectId: string, o: { photos: number; hidden?: boolean; moderated?: boolean }) => {
      const [p] = await db.insert(t.posts).values({ authorId: who.a.id, kind: 'progress', body: 'Update', projectId, visibility: 'public', ...(o.hidden ? { hiddenAt: new Date() } : {}),
        ...(o.moderated ? { moderation: { reason: 'x', message: 'x', by: 'ops', at: new Date().toISOString() } } : {}) }).returning();
      for (let i = 0; i < o.photos; i++) {
        const [m] = await db.insert(t.media).values({ ownerId: who.a.id, kind: 'image', storageKey: `media/pv-${stamp}-${projectId}-${p!.id}-${i}.jpg`, mime: 'image/jpeg', bytes: 1000, width: 800, height: 600 }).returning();
        await db.insert(t.postMedia).values({ postId: p!.id, mediaId: m!.id, position: i });
      }
    };
    await post(work.photos, { photos: 2 }); await post(work.photos, { photos: 1, hidden: true });
    await post(work.hiddenOnly, { photos: 2, hidden: true }); await post(work.hiddenOnly, { photos: 1, moderated: true });
    await post(work.none, { photos: 0 }); // 진행 글은 있지만 사진이 없다
  });

  it('counts Build Log photos without hidden or moderated posts', async () => {
    expect(await count(who.a.id, work.photos)).toBe(2);
    expect(await count(who.a.id, work.hiddenOnly)).toBe(0);
    expect(await count(who.a.id, work.none)).toBe(0);
    expect(await count(who.b.id, work.photos)).toBe(0); // 남의 작품은 센 것이 없다
  });

  it('shows the entry to the owner of a work with photos, on the Build Log tab', async () => {
    const d = await load(work.photos, who.a);
    expect(d?.tab).toBe('log');
    expect(d?.progressVideo).toBe(true);
  });
  it('hides it when the only photos are in hidden or moderated posts, or when there are none', async () => {
    expect((await load(work.hiddenOnly, who.a))?.progressVideo).toBe(false);
    expect((await load(work.none, who.a))?.progressVideo).toBe(false);
  });
  it('hides it from other people and signed-out visitors (never reveals the count)', async () => {
    expect((await load(work.photos, who.b))?.progressVideo).toBe(false);
    expect((await load(work.photos, null))?.progressVideo).toBe(false);
  });
  it('hides it when Media Lab v2 is off (the old pages stay as they were)', async () => {
    process.env.MEDIA_LAB_V2 = '0';
    try { expect((await load(work.photos, who.a))?.progressVideo).toBe(false); } finally { process.env.MEDIA_LAB_V2 = '1'; }
  });
});
