// 공개 판단 (S0, lib/visibility): 지금의 규칙을 못 박는다 — 초안 · 비공개 · 보관은 남에게 안 보이고, 주인은 자기 것을 보고,
// 운영자가 숨기거나 주인이 정지된 것은 주인 말고 아무도 못 보고, 차단 관계면 없는 것처럼 (lefa_test DB)
// 같은 규칙이 SQL 조각 · 목록(Explore · 검색) · 프로필 · 프로젝트 화면 · 파일에서 똑같이 나온다
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { isPublishedStatus } from '../src/lib/visibility';

describe('isPublishedStatus', () => {
  it('only a published project is public', () => {
    expect(isPublishedStatus('published')).toBe(true);
    for (const s of ['draft', 'private', 'archived', '', null, undefined]) expect(isPublishedStatus(s)).toBe(false);
  });
});

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('visibility rules', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db');
  let o: typeof import('drizzle-orm'); let wire: typeof import('../src/wire'); let v: typeof import('../src/lib/visibility');
  type Who = { id: string; cookie: string };
  const stamp = Date.now(); const tag = `vis${stamp}`;
  const who: Record<string, Who> = {};
  let theirsId = ''; const proj: Record<string, string> = {}; const post: Record<string, string> = {}; const files: Record<string, string> = {};
  const nameOf = (id: string, of: Record<string, string> = proj) => Object.entries(of).find(([, x]) => x === id)?.[0];

  const web = (path: string, as: Who | null) => app.request(`http://lefa.local${path}`, { headers: as ? { cookie: `lefa_session=${as.cookie}` } : {} });
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null, q: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path, ...q })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const person = async (name: string, extra: Partial<typeof import('@lefa/db').users.$inferInsert> = {}): Promise<Who> => {
    const [u] = await db.insert(t.users).values({ email: `${tag}-${name}@t.local`, passwordHash: 'x', ...extra }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: `Vis ${name}`, handle: `${tag}-${name}` });
    const cookie = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
    return { id: u!.id, cookie };
  };
  /** 이 시험이 만든 프로젝트 중 이 사람에게 보이는 것의 이름들 */
  const seen = async (frag: ReturnType<typeof v.projectPublic>) =>
    ((await db.execute(o.sql`select pr.id from projects pr where pr.slug like ${tag + '%'} and ${frag}`)) as unknown as { id: string }[]).map((r) => nameOf(r.id)!).sort();
  const seenPosts = async (frag: ReturnType<typeof v.postPublic>) =>
    ((await db.execute(o.sql`select po.id from posts po where po.body like ${tag + '%'} and ${frag}`)) as unknown as { id: string }[]).map((r) => nameOf(r.id, post)!).sort();

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-vis-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire'); v = await import('../src/lib/visibility');
    const { put } = await import('../src/lib/storage');
    who.owner = await person('owner'); who.fan = await person('fan'); who.stranger = await person('stranger'); who.blocked = await person('blocked');
    who.gone = await person('gone', { suspendedUntil: new Date(Date.now() + 86_400_000) }); // 정지된 주인
    await db.insert(t.follows).values({ followerId: who.fan!.id, followeeId: who.owner!.id });
    await db.insert(t.blocks).values({ blockerId: who.owner!.id, blockedId: who.blocked!.id });
    const cover = async (name: string, ownerId: string) => {
      const key = `media/${ownerId}/${randomUUID()}.jpg`; await put(key, Buffer.from(`jpeg ${name}`)); files[name] = key;
      const [m] = await db.insert(t.media).values({ ownerId, kind: 'image', storageKey: key, mime: 'image/jpeg', bytes: 10 }).returning(); return m!.id;
    };
    // 이름이 곧 상태: published만 남에게 보인다. hidden = 공개했지만 운영자가 숨김, gone = 정지된 사람의 공개 프로젝트
    const mk = async (name: string, status: 'draft' | 'published' | 'private' | 'archived', extra: Partial<typeof t.projects.$inferInsert> = {}, ownerId = who.owner!.id) => {
      const media = await cover(name, ownerId);
      const [p] = await db.insert(t.projects).values({ ownerId, title: `${tag} ${name}`, slug: `${tag}-${name}`, status, permissions: t.DEFAULT_PERMISSIONS, coverMediaId: media, publishedCoverMediaId: status === 'published' ? media : null, publishedAt: status === 'published' ? new Date() : null, ...extra }).returning();
      proj[name] = p!.id;
    };
    await mk('published', 'published'); await mk('draft', 'draft'); await mk('private', 'private'); await mk('archived', 'archived');
    await mk('hidden', 'published', { hiddenAt: new Date() }); await mk('gone', 'published', {}, who.gone!.id);
    theirsId = (await db.insert(t.projects).values({ ownerId: who.blocked!.id, title: 'Theirs', slug: `x-${tag}-theirs`, status: 'published', permissions: t.DEFAULT_PERMISSIONS }).returning())[0]!.id;
    const mp = async (name: string, visibility: 'public' | 'followers' | 'private' | 'draft', extra: Partial<typeof t.posts.$inferInsert> = {}, authorId = who.owner!.id) => {
      const [p] = await db.insert(t.posts).values({ authorId, kind: 'general', body: `${tag} ${name}`, visibility, ...extra }).returning(); post[name] = p!.id;
    };
    await mp('public', 'public'); await mp('followers', 'followers'); await mp('private', 'private'); await mp('draft', 'draft');
    await mp('hidden', 'public', { hiddenAt: new Date() }); await mp('gone', 'public', {}, who.gone!.id);
  });

  it('projectPublished is only the status; projectPublic adds hidden and suspended', async () => {
    expect(await seen(v.projectPublished())).toEqual(['gone', 'hidden', 'published']);
    expect(await seen(v.projectPublic())).toEqual(['published']);
  });

  it('projectVisible: strangers and signed-out see published only, the owner sees everything of their own', async () => {
    expect(await seen(v.projectVisible(null))).toEqual(['published']);
    expect(await seen(v.projectVisible(who.stranger!.id))).toEqual(['published']);
    expect(await seen(v.projectVisible(who.fan!.id))).toEqual(['published']);
    expect(await seen(v.projectVisible(who.owner!.id))).toEqual(['archived', 'draft', 'hidden', 'private', 'published']); // 숨겨진 것도 주인은 본다 (이의 제기)
    expect(await seen(v.projectVisible(who.gone!.id))).toEqual(['gone', 'published']); // 정지된 사람도 자기 것은 본다
  });

  it('a block hides the work from the blocked person, and the blocked person’s work from the blocker', async () => {
    expect(await seen(v.projectVisible(who.blocked!.id))).toEqual([]);
    const theirs = async (as: Who) => ((await db.execute(o.sql`select pr.id from projects pr where pr.id = ${theirsId} and ${v.projectVisible(as.id)}`)) as unknown as unknown[]).length;
    expect(await theirs(who.blocked!)).toBe(1); // 자기 것은 늘 보인다
    expect(await theirs(who.owner!)).toBe(0);
    expect(await theirs(who.stranger!)).toBe(1);
  });

  it('postVisible: public to all, followers only to followers, private and draft only to the author, hidden and suspended only to the author', async () => {
    expect(await seenPosts(v.postVisible(null))).toEqual(['public']);
    expect(await seenPosts(v.postVisible(who.stranger!.id))).toEqual(['public']);
    expect(await seenPosts(v.postVisible(who.fan!.id))).toEqual(['followers', 'public']);
    expect(await seenPosts(v.postVisible(who.owner!.id))).toEqual(['draft', 'followers', 'hidden', 'private', 'public']);
    expect(await seenPosts(v.postVisible(who.blocked!.id))).toEqual([]);
    expect(await seenPosts(v.postPublic())).toEqual(['public']);
  });

  it('Explore gallery and search list published work only', async () => {
    for (const as of [null, who.stranger!, who.fan!, who.owner!]) {
      const g = await load('explore', '/explore', {}, as, { view: 'gallery', sort: 'recent' });
      const names = (g.data.items as { id: string }[]).map((i) => nameOf(i.id)).filter(Boolean);
      expect(names).toEqual(['published']);
      const s = await load('search', '/search', {}, as, { q: tag, tab: 'projects' });
      expect((s.data.projects.items as { id: string }[]).map((i) => nameOf(i.id))).toEqual(['published']);
      expect(s.data.counts.projects).toBe(1);
    }
    // 차단한 사람의 작품은 목록에서도 빠진다
    expect((await load('search', '/search', {}, who.owner!, { q: tag, tab: 'projects' })).data.projects.items.map((i: { id: string }) => nameOf(i.id))).toEqual(['published']);
    expect((await load('search', '/search', {}, who.blocked!, { q: tag, tab: 'projects' })).data.counts.projects).toBe(0);
  });

  it('search and the profile posts tab list only the posts the viewer may see', async () => {
    const find = async (as: Who | null) => ((await load('search', '/search', {}, as, { q: tag, tab: 'posts' })).data.posts as { id: string }[]).map((p) => nameOf(p.id, post)).sort();
    expect(await find(null)).toEqual(['public']);
    expect(await find(who.fan!)).toEqual(['followers', 'public']);
    expect(await find(who.owner!)).toEqual(['followers', 'hidden', 'private', 'public']); // 초안은 검색에 나오지 않는다
    const profilePosts = async (as: Who | null) => ((await load('profile', '/u/x', { handle: `${tag}-owner` }, as, { tab: 'posts' })).data.posts as { id: string }[]).map((p) => nameOf(p.id, post)).sort();
    expect(await profilePosts(who.stranger!)).toEqual(['public']);
    expect(await profilePosts(who.fan!)).toEqual(['followers', 'public']);
  });

  it('the profile lists published projects to others, and the owner’s own drafts to the owner', async () => {
    const mine = async (as: Who | null, handle = 'owner') => ((await load('profile', '/u/x', { handle: `${tag}-${handle}` }, as)).data.projects.items as { id: string }[]).map((i) => nameOf(i.id)).sort();
    expect(await mine(null)).toEqual(['published']);
    expect(await mine(who.stranger!)).toEqual(['published']);
    expect(await mine(who.owner!)).toEqual(['archived', 'draft', 'hidden', 'private', 'published']);
    expect(await load('profile', '/u/x', { handle: `${tag}-gone` }, who.stranger!)).toMatchObject({ notFound: true }); // 정지된 사람의 프로필 · 작품은 남에게 없는 것
    // 나를 차단한 사람의 프로필은 없는 것처럼
    expect(await load('profile', '/u/x', { handle: `${tag}-owner` }, who.blocked!)).toMatchObject({ notFound: true });
  });

  it('the project page: published for anyone, the rest only for the owner, hidden or suspended for nobody else', async () => {
    const page = (name: string, as: Who | null) => load('project', `/projects/${proj[name]}`, { id: proj[name]! }, as);
    for (const as of [null, who.stranger!, who.fan!]) {
      expect((await page('published', as)).data.p.id).toBe(proj.published);
      for (const n of ['draft', 'private', 'archived', 'hidden', 'gone']) expect(await page(n, as)).toMatchObject({ notFound: true });
    }
    for (const n of ['published', 'draft', 'private', 'archived', 'hidden']) expect((await page(n, who.owner!)).data?.p.id).toBe(proj[n]);
    expect(await page('published', who.blocked!)).toMatchObject({ notFound: true }); // 차단된 사람에게는 없는 것
  });

  it('files: a published project’s cover is public, anything else is only for its owner', async () => {
    const file = async (name: string, as: Who | null) => (await web(`/files/${files[name]}`, as)).status;
    expect(await file('published', null)).toBe(200);
    for (const n of ['draft', 'private', 'archived', 'hidden', 'gone']) {
      expect(await file(n, null)).toBe(404);
      expect(await file(n, who.stranger!)).toBe(404);
    }
    for (const n of ['draft', 'private', 'archived', 'hidden']) expect(await file(n, who.owner!)).toBe(200);
  });
});
