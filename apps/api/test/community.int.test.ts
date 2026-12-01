// 02-06 · 03-01 · 03-03 · 03-06 · 13-02 통합 테스트 (lefa_test DB, 실제 웹 경로): 차단한 사이에서 프로젝트 · 프로필 · 컬렉션이 숨는지,
// 피드 · 갤러리 더 보기, 검색 오타 교정, 좋아요 · 저장 · 팔로우 토글과 권한, 프로젝트 · 댓글 신고
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('community: blocking, paging, search and reports', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string; handle: string };
  const who: Record<'owner' | 'fan' | 'blocker' | 'stranger', Who> = {} as never;
  const stamp = Date.now();
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null, q: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean; redirect?: string }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path, ...q })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  let project = ''; let collection = ''; let post = ''; let comment = '';
  const category = `Paging${stamp}`;
  const word = `quokkatower${stamp}`;

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-community-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    for (const name of ['owner', 'fan', 'blocker', 'stranger'] as const) {
      const [u] = await db.insert(t.users).values({ email: `com-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      const handle = `com-${name}-${stamp}`;
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Com ${name}`, handle });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie, handle };
    }
    const [pr] = await db.insert(t.projects).values({ ownerId: who.owner.id, title: `The ${word}`, slug: `com-${stamp}`, category, status: 'published', publishedAt: new Date(), permissions: t.DEFAULT_PERMISSIONS }).returning();
    project = pr!.id;
    const [c] = await db.insert(t.collections).values({ ownerId: who.owner.id, name: 'Towers', visibility: 'public' }).returning(); collection = c!.id;
    await db.insert(t.collectionItems).values({ collectionId: collection, projectId: project });
    // 피드 더 보기: 이 분류의 공개 글 25개
    const rows = await db.insert(t.posts).values(Array.from({ length: 25 }, (_, i) => ({ authorId: who.owner.id, kind: 'progress' as const, body: `Step ${i} ${stamp}`, visibility: 'public' as const, projectId: project, createdAt: new Date(Date.now() - i * 60_000) }))).returning();
    post = rows[0]!.id;
    const [cm] = await db.insert(t.comments).values({ authorId: who.fan.id, targetKind: 'project', targetId: project, body: 'Nice tower' }).returning(); comment = cm!.id;
    // blocker는 owner를 차단, owner는 stranger를 차단
    await db.insert(t.blocks).values([{ blockerId: who.blocker.id, blockedId: who.owner.id }, { blockerId: who.owner.id, blockedId: who.stranger.id }]);
  });

  it('a project, profile and collection are gone for someone in a block, both ways, but not for the owner', async () => {
    const path = `/projects/${project}`;
    expect((await load('project', path, { id: project }, who.fan)).data).toBeTruthy();
    expect((await load('project', path, { id: project }, who.owner)).data).toBeTruthy();
    // 내가 차단한 사람의 프로젝트 · 컬렉션은 보이지 않는다
    expect(await load('project', path, { id: project }, who.blocker)).toMatchObject({ notFound: true });
    expect(await load('collection', `/collections/${collection}`, { id: collection }, who.blocker)).toMatchObject({ notFound: true });
    // 나를 차단한 사람의 것도
    expect(await load('project', path, { id: project }, who.stranger)).toMatchObject({ notFound: true });
    expect(await load('collection', `/collections/${collection}`, { id: collection }, who.stranger)).toMatchObject({ notFound: true });
    // 프로필: 나를 차단한 사람은 없는 것처럼, 내가 차단한 사람은 머리만 (작품 · 글 · 컬렉션 없이)
    expect(await load('profile', `/@${who.owner.handle}`, { at: `@${who.owner.handle}` }, who.stranger)).toMatchObject({ notFound: true });
    const mine = (await load('profile', `/@${who.owner.handle}`, { at: `@${who.owner.handle}` }, who.blocker)).data;
    expect(mine).toMatchObject({ blocked: true, projects: null, posts: null, featured: [], collections: [] });
    const open = (await load('profile', `/@${who.owner.handle}`, { at: `@${who.owner.handle}` }, who.fan)).data;
    expect(open.blocked).toBe(false);
    expect(open.projects.items.map((x: { id: string }) => x.id)).toContain(project);
    // 풀면 다시 보인다
    expect((await rpc('settings', 'unblockUser', [who.owner.id], who.blocker)).data).toMatchObject({ ok: true });
    expect((await load('project', path, { id: project }, who.blocker)).data).toBeTruthy();
    await db.insert(t.blocks).values({ blockerId: who.blocker.id, blockedId: who.owner.id });
  });

  it('the feed and the gallery show more a page at a time', async () => {
    const q = { tab: 'trending', category };
    const one = (await load('explore', '/explore', {}, who.fan, q)).data;
    expect(one.posts).toHaveLength(20); expect(one.hasMore).toBe(true); expect(one.page).toBe(1);
    const two = (await load('explore', '/explore', {}, who.fan, { ...q, page: '2' })).data;
    expect(two.posts).toHaveLength(25); expect(two.hasMore).toBe(false);
    // 1쪽은 2쪽의 앞부분 그대로 — 겹치거나 빠지지 않는다
    expect(two.posts.slice(0, 20).map((p: { id: string }) => p.id)).toEqual(one.posts.map((p: { id: string }) => p.id));
    // 차단한 사람의 글은 피드에도 없다
    expect((await load('explore', '/explore', {}, who.blocker, q)).data.posts).toHaveLength(0);
    // 갤러리: 이 분류의 프로젝트는 하나라 더 볼 것이 없다, 엉뚱한 쪽 번호는 1로
    const g = (await load('explore', '/explore', {}, who.fan, { view: 'gallery', category, page: 'x' })).data;
    expect(g).toMatchObject({ page: 1, hasMore: false, total: 1 });
  });

  it('a misspelled search shows results for the closest word, and exact=1 keeps the typo', async () => {
    const typo = `quokatower${stamp}`;
    const fixed = (await load('search', '/search', {}, who.fan, { q: typo })).data;
    expect(fixed).toMatchObject({ typed: typo, q: word, tab: 'projects' });
    expect(fixed.counts.projects).toBe(1);
    expect(fixed.projects.items.map((x: { id: string }) => x.id)).toEqual([project]);
    const exact = (await load('search', '/search', {}, who.fan, { q: typo, exact: '1' })).data;
    expect(exact).toMatchObject({ typed: null, q: typo, counts: { posts: 0, projects: 0, creators: 0 } });
    // 맞게 쓰면 고치지 않는다, 차단한 사람의 작품은 검색에도 없다
    expect((await load('search', '/search', {}, who.fan, { q: word })).data).toMatchObject({ typed: null, counts: { projects: 1 } });
    expect((await load('search', '/search', {}, who.blocker, { q: word, exact: '1' })).data.counts.projects).toBe(0);
  });

  it('likes, saves and follows toggle on and off, and need a login and a visible target', async () => {
    expect((await rpc('social', 'toggleLike', [post], null)).data).toMatchObject({ ok: false, needLogin: true });
    expect((await rpc('social', 'toggleLike', [post], who.fan)).data).toMatchObject({ ok: true, on: true });
    expect((await rpc('social', 'toggleLike', [post], who.fan)).data).toMatchObject({ ok: true, on: false });
    expect(await db.select().from(t.likes).where(o.and(o.eq(t.likes.userId, who.fan.id), o.eq(t.likes.postId, post)))).toHaveLength(0);
    expect((await rpc('social', 'toggleSave', ['project', project], who.fan)).data).toMatchObject({ ok: true, on: true });
    expect((await rpc('social', 'toggleSave', ['project', project], who.fan)).data).toMatchObject({ ok: true, on: false });
    expect((await rpc('social', 'toggleFollow', [who.owner.id], who.fan)).data).toMatchObject({ ok: true, on: true });
    expect((await rpc('social', 'toggleFollow', [who.owner.id], who.fan)).data).toMatchObject({ ok: true, on: false });
    // 차단한 사이에서는 좋아요 · 저장 · 팔로우가 되지 않는다
    expect((await rpc('social', 'toggleLike', [post], who.blocker)).data.ok).toBe(false);
    expect((await rpc('social', 'toggleSave', ['project', project], who.blocker)).data.ok).toBe(false);
    expect((await rpc('social', 'toggleFollow', [who.owner.id], who.blocker)).data.ok).toBe(false);
    // 자기 자신은 팔로우되지 않는다 (아무것도 하지 않음)
    expect((await rpc('social', 'toggleFollow', [who.fan.id], who.fan)).data).toMatchObject({ on: false });
    expect(await db.select().from(t.follows).where(o.eq(t.follows.followerId, who.fan.id))).toHaveLength(0);
  });

  it('projects and comments can be reported, once while open, and only when logged in', async () => {
    expect((await rpc('settings', 'reportContent', ['project', project, 'spam', ''], null)).data).toMatchObject({ error: expect.stringContaining('Log in') });
    expect((await rpc('settings', 'reportContent', ['project', project, 'spam', 'copied'], who.fan)).data).toMatchObject({ ok: true });
    expect((await rpc('settings', 'reportContent', ['comment', comment, 'harassment', ''], who.owner)).data).toMatchObject({ ok: true });
    const open = await db.select().from(t.reports).where(o.and(o.eq(t.reports.targetId, project), o.eq(t.reports.reporterId, who.fan.id)));
    expect(open).toHaveLength(1);
    // 같은 사람이 열린 신고를 또 내도 하나로
    await rpc('settings', 'reportContent', ['project', project, 'spam', 'again'], who.fan);
    expect(await db.select().from(t.reports).where(o.and(o.eq(t.reports.targetId, project), o.eq(t.reports.reporterId, who.fan.id)))).toHaveLength(1);
  });
});
