// 작품 편집기 "Log & posts" 탭 (work-feed) 통합 테스트 (임시 DB, 실제 웹 경로 /api/load/studio-project-feed):
// 사진 · 제작 기록(progress) · 게시물(그 밖의 종류)을 한 목록에 최신순으로 · 필터 · 이어 읽기 · 초안/공개 상태 · 남의 글 · 연결 안 된 글 제외 · 주인만(남의 작품은 404).
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('studio work editor: the Log & posts tab', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let cfg: typeof import('../src/lib/studio-feed-config');
  type Who = { id: string; cookie: string };
  const who: Record<'owner' | 'other', Who> = {} as never;
  const stamp = Date.now();
  const web = (path: string, as: Who | null) => {
    const headers = new Headers(); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { headers });
  };
  type Item = { key: string; kind: 'photo' | 'log' | 'post'; id: string; at: string; title: string; thumb: string | null; visibility: string | null; hidden: boolean; position: number | null; cover: boolean; file: boolean; waiting: boolean; href: string | null };
  type Feed = { work: { id: string; reachable: boolean; state: 'unpublished' | 'private' | 'live' }; filter: string; counts: { photos: number; logs: number; posts: number; drafts: number; shown: number; waiting: number; followersOnly: number; notShown: number }; items: Item[]; total: number; nextOffset: number | null };
  const load = async (project: string, as: Who | null, sp: Record<string, string> = {}) =>
    wire.decode<{ data?: Feed; notFound?: boolean }>(await (await web(`/api/load/studio-project-feed?${new URLSearchParams({ __p: JSON.stringify({ id: project }), __path: `/studio/projects/${project}`, ...sp })}`, as)).text());
  const feed = async (project: string, sp: Record<string, string> = {}, as: Who | null = who.owner) => (await load(project, as, sp)).data!;
  let work = ''; let elsewhere = ''; let empty = ''; let live = ''; const photos: string[] = [];
  const ago = (min: number) => new Date(Date.now() - min * 60_000);
  const post = async (authorId: string, projectId: string | null, kind: 'progress' | 'showcase' | 'general', body: string, minutesAgo: number, visibility: 'public' | 'followers' | 'private' | 'draft' = 'public', extra: Record<string, unknown> = {}) =>
    (await db.insert(t.posts).values({ authorId, projectId, kind, body, visibility, createdAt: ago(minutesAgo), ...extra }).returning())[0]!;
  const photo = async (ownerId: string, projectId: string, position: number, minutesAgo: number, mime = 'image/jpeg') => {
    const [m] = await db.insert(t.media).values({ ownerId, kind: 'image', storageKey: `feed/${stamp}-${position}-${projectId}.jpg`, mime, bytes: 10, createdAt: ago(minutesAgo) }).returning();
    await db.insert(t.projectMedia).values({ projectId, mediaId: m!.id, position });
    return m!.id;
  };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-feed-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    cfg = await import('../src/lib/studio-feed-config');
    for (const name of ['owner', 'other'] as const) {
      const [u] = await db.insert(t.users).values({ email: `wf-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `WF ${name}`, handle: `wf-${name}-${stamp}` });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const mk = async (title: string, extra: Partial<typeof t.projects.$inferInsert> = {}) => (await db.insert(t.projects).values({ ownerId: who.owner.id, title, slug: `wf-${title}-${stamp}`, permissions: t.DEFAULT_PERMISSIONS, ...extra }).returning())[0]!.id;
    work = await mk('work'); elsewhere = await mk('elsewhere'); empty = await mk('empty'); live = await mk('live', { status: 'published', publishedAt: new Date() });
  });

  it('a work with nothing linked has an empty list and zero counts', async () => {
    expect(await feed(empty)).toMatchObject({ items: [], total: 0, nextOffset: null, counts: { photos: 0, logs: 0, posts: 0, drafts: 0, shown: 0, waiting: 0, followersOnly: 0, notShown: 0 } });
  });

  it('collects photos, progress posts (log) and the other kinds (post), newest first, only mine and only linked to this work', async () => {
    photos.push(await photo(who.owner.id, work, 0, 500), await photo(who.owner.id, work, 1, 100));
    await post(who.owner.id, work, 'progress', 'Build log newest\nsecond line', 10);
    await post(who.owner.id, work, 'progress', 'Build log older', 300);
    await post(who.owner.id, work, 'showcase', 'A showcase post', 50);
    await post(who.owner.id, work, 'general', 'A general post', 400, 'followers');
    await post(who.owner.id, work, 'general', 'A draft', 5, 'draft');
    await post(who.owner.id, work, 'general', 'Private one', 600, 'private');
    await post(who.owner.id, elsewhere, 'progress', 'Other work step', 5);
    await post(who.owner.id, null, 'progress', 'Unlinked step', 5);
    await post(who.other.id, work, 'progress', 'Someone else linked this', 5);
    await photo(who.owner.id, elsewhere, 0, 5);
    const f = await feed(work);
    expect(f.items.map((i) => [i.kind, i.title])).toEqual([
      ['post', 'A draft'], ['log', 'Build log newest'], ['post', 'A showcase post'], ['photo', ''], ['log', 'Build log older'], ['post', 'A general post'], ['photo', ''], ['post', 'Private one'],
    ]);
    expect(f.total).toBe(8);
    const times = f.items.map((i) => new Date(i.at).getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
    // 작품이 아직 공개 전이라 방문자에게 지금 보이는 것은 0개다. 공개하면 보일 것 = 사진 2 + 공개 글 3(로그 2 · 전시 1), 팔로워 전용 1, 초안 · 나만 보기 2는 안 보인다
    expect(f.counts).toEqual({ photos: 2, logs: 2, posts: 4, drafts: 1, shown: 0, waiting: 5, followersOnly: 1, notShown: 2 });
    expect(f.work).toMatchObject({ reachable: false, state: 'unpublished' });
  });

  it('gives each row what the screen needs: post links, photo order and the cover mark, status fields', async () => {
    await db.update(t.projects).set({ coverMediaId: photos[1]! }).where(o.eq(t.projects.id, work));
    const f = await feed(work);
    const log = f.items.find((i) => i.title === 'Build log newest')!;
    expect(log).toMatchObject({ kind: 'log', visibility: 'public', hidden: false, href: `/studio/posts/${log.id}`, position: null, cover: false });
    expect(f.items.find((i) => i.title === 'A draft')).toMatchObject({ kind: 'post', visibility: 'draft' });
    expect(f.items.find((i) => i.title === 'A general post')).toMatchObject({ visibility: 'followers' });
    const ph = f.items.filter((i) => i.kind === 'photo');
    expect(ph.map((i) => [i.id, i.position, i.cover, i.href])).toEqual([[photos[1], 2, true, null], [photos[0], 1, false, null]]);
    expect(ph[0]!.thumb).toContain(`feed/${stamp}-1-${work}.jpg`);
  });

  it('a hidden post is marked hidden and counts as not shown', async () => {
    const h = await post(who.owner.id, work, 'general', 'Hidden by a moderator', 700, 'public', { hiddenAt: new Date() });
    const f = await feed(work);
    expect(f.items.find((i) => i.id === h.id)).toMatchObject({ visibility: 'public', hidden: true });
    expect(f.counts).toEqual({ photos: 2, logs: 2, posts: 5, drafts: 1, shown: 0, waiting: 5, followersOnly: 1, notShown: 3 }); // 숨긴 글은 공개로 저장돼 있어도 안 보이는 쪽
  });

  it('filters: photo · log · post · draft (default = all, unknown = all)', async () => {
    expect((await feed(work, { filter: 'photo' })).items.every((i) => i.kind === 'photo')).toBe(true);
    expect((await feed(work, { filter: 'log' })).items.map((i) => i.title)).toEqual(['Build log newest', 'Build log older']);
    expect((await feed(work, { filter: 'post' })).items.every((i) => i.kind === 'post')).toBe(true);
    const d = await feed(work, { filter: 'draft' });
    expect(d.items.map((i) => i.title)).toEqual(['A draft']);
    expect(d.total).toBe(1);
    expect(d.counts.photos).toBe(2); // 개수 요약은 필터와 상관없다
    expect((await feed(work, { filter: 'nope' })).filter).toBe('all');
    expect((await feed(work)).filter).toBe('all');
  });

  it('reads on in pages of the configured size (offset), without repeats, and stops at the end', async () => {
    const big = await (async () => (await db.insert(t.projects).values({ ownerId: who.owner.id, title: 'big', slug: `wf-big-${stamp}`, permissions: t.DEFAULT_PERMISSIONS }).returning())[0]!.id)();
    const n = cfg.WORK_FEED.pageSize * 2 + 7;
    await db.insert(t.posts).values(Array.from({ length: n }, (_, i) => ({ authorId: who.owner.id, projectId: big, kind: 'progress' as const, body: `step ${i}`, createdAt: ago(i + 1) })));
    const a = await feed(big);
    expect(a.items.length).toBe(cfg.WORK_FEED.pageSize);
    expect(a.total).toBe(n);
    expect(a.nextOffset).toBe(cfg.WORK_FEED.pageSize);
    const b = await feed(big, { offset: String(a.nextOffset) });
    const c = await feed(big, { offset: String(b.nextOffset) });
    expect(c.items.length).toBe(7);
    expect(c.nextOffset).toBeNull();
    const all = [...a.items, ...b.items, ...c.items].map((i) => i.title);
    expect(all).toEqual(Array.from({ length: n }, (_, i) => `step ${i}`));
    expect(new Set(all).size).toBe(n);
    expect((await feed(big, { offset: 'abc' })).items.length).toBe(cfg.WORK_FEED.pageSize); // 이상한 값은 처음부터
    expect((await feed(big, { offset: '-5' })).items[0]!.title).toBe('step 0');
  });

  it('marks what visitors do not see yet: a public post and a photo on a draft work are waiting; on a published work only the new photo is', async () => {
    const f = await feed(work);
    expect(f.work.reachable).toBe(false);
    expect(f.items.find((i) => i.title === 'Build log newest')!.waiting).toBe(true); // 공개 글이지만 작품이 아직 공개 전
    expect(f.items.find((i) => i.title === 'A draft')!.waiting).toBe(false); // 초안은 작품이 열려도 안 보인다 — 기다리는 것이 아니라 초안
    expect(f.items.find((i) => i.title === 'Private one')!.waiting).toBe(false);
    expect(f.items.find((i) => i.title === 'Hidden by a moderator')!.waiting).toBe(false);
    expect(f.items.filter((i) => i.kind === 'photo').every((i) => i.waiting)).toBe(true);
    // 공개된 작품: 공개본에 있는 사진은 보이고 새 사진만 기다린다
    const p1 = await photo(who.owner.id, live, 0, 30); const p2 = await photo(who.owner.id, live, 1, 20);
    await db.insert(t.projectMediaPublished).values({ projectId: live, mediaId: p1, position: 0 });
    await post(who.owner.id, live, 'progress', 'Live log', 10);
    // 공개 작품 + public 글 + 팔로워 전용 글 + 숨긴 글 + 초안: 방문자에게 지금 보이는 것은 공개본 사진 · public 글뿐
    await post(who.owner.id, live, 'general', 'Live followers only', 11, 'followers');
    await post(who.owner.id, live, 'general', 'Live hidden', 12, 'public', { hiddenAt: new Date() });
    await post(who.owner.id, live, 'general', 'Live draft', 13, 'draft');
    const g = await feed(live);
    expect(g.work).toMatchObject({ reachable: true, state: 'live' });
    expect(g.counts).toMatchObject({ photos: 2, shown: 2, waiting: 1, followersOnly: 1, notShown: 2 });
    expect(g.counts.shown + g.counts.waiting + g.counts.followersOnly + g.counts.notShown).toBe(g.counts.photos + g.counts.logs + g.counts.posts); // 넷은 겹치지 않고 전체가 된다
    expect(g.items.find((i) => i.title === 'Live followers only')!.waiting).toBe(false);
    expect(g.items.find((i) => i.id === p1)!.waiting).toBe(false);
    expect(g.items.find((i) => i.id === p2)!.waiting).toBe(true);
    expect(g.items.find((i) => i.title === 'Live log')!.waiting).toBe(false);
    // 링크 공개는 주소로 열리므로 보인다, 나만 보기(private)는 아니다
    await db.update(t.projects).set({ visibility: 'private' }).where(o.eq(t.projects.id, live));
    const h = await feed(live);
    expect(h.work).toMatchObject({ reachable: false, state: 'private' });
    expect(h.counts).toMatchObject({ shown: 0, waiting: 3, followersOnly: 1, notShown: 2 });
    expect(h.items.find((i) => i.title === 'Live log')!.waiting).toBe(true);
    expect(h.items.find((i) => i.id === p1)!.waiting).toBe(true);
  });

  it('a non-image attachment gets no thumbnail', async () => {
    const id = await photo(who.owner.id, empty, 0, 1, 'application/pdf');
    const it = (await feed(empty)).items.find((i) => i.id === id)!;
    expect(it.thumb).toBeNull();
    expect(it.file).toBe(true); // 사진이 아닌 파일은 'file'로 불러 'Photo n'이라 하지 않는다
    expect(it.kind).toBe('photo'); // 필터 · 사진 탭의 갤러리에서는 같은 줄
  });

  it('someone else gets 404 for the work, a missing or malformed id is 404, and a signed-out visitor is sent to sign in', async () => {
    expect(await load(work, who.other)).toMatchObject({ notFound: true });
    expect(await load('00000000-0000-0000-0000-000000000000', who.owner)).toMatchObject({ notFound: true });
    expect(await load('not-an-id', who.owner)).toMatchObject({ notFound: true });
    expect(await load(work, null)).not.toHaveProperty('data');
  });

  it('a post someone else linked to my work never shows up', async () => {
    expect((await feed(work)).items.some((i) => i.title === 'Someone else linked this')).toBe(false);
  });
});
