// 13-03 · 04 · 08 · 03-08 · 03-09 통합 테스트 (lefa_test DB, 실제 웹 경로): 신고 → 운영자 조치 → 검색 · 피드 · 프로필 · 파일 · 직접 주소에서 사라짐 →
// 주인만 사유를 보고 이의 제기 → 복구, 계정 정지(세션 · 토큰 · 로그인), 감사 로그, 좋아요 알림 규칙, 추천에서 빼는 것
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('moderation, like notifications and recommendations', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage = '';
  type Who = { id: string; cookie: string; token: string };
  const who: Record<'owner' | 'fan' | 'staff' | 'other', Who> = {} as never;
  const stamp = Date.now();
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null, q: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean; redirect?: string }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path, ...q })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const notes = (userId: string, kind: string) => db.select().from(t.notifications).where(o.and(o.eq(t.notifications.userId, userId), o.sql`${t.notifications.kind}::text = ${kind}`));
  let post = ''; let photoKey = ''; let project = ''; let comment = '';

  beforeAll(async () => {
    storage = mkdtempSync(join(tmpdir(), 'lefa-mod-')); process.env.STORAGE_DIR = storage;
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    const { createToken } = await import('../src/lib/tokens');
    for (const name of ['owner', 'fan', 'staff', 'other'] as const) {
      const [u] = await db.insert(t.users).values({ email: `mod-${name}-${stamp}@t.local`, passwordHash: 'x', role: name === 'staff' ? 'staff' : 'member' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Mod ${name}`, handle: `mod-${name}-${stamp}` });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie, token: await createToken(u!.id, `Litor ${name}`) };
    }
    // 주인의 공개 게시물(사진 하나) · 공개 프로젝트 · 팬의 댓글
    photoKey = `media/${who.owner.id}/spam-${stamp}.png`;
    mkdirSync(join(storage, `media/${who.owner.id}`), { recursive: true }); writeFileSync(join(storage, photoKey), 'png');
    const [m] = await db.insert(t.media).values({ ownerId: who.owner.id, kind: 'image', storageKey: photoKey, mime: 'image/png', bytes: 3 }).returning();
    const [po] = await db.insert(t.posts).values({ authorId: who.owner.id, kind: 'general', body: `Cheap parts DM me ${stamp}`, visibility: 'public' }).returning(); post = po!.id;
    await db.insert(t.postMedia).values({ postId: post, mediaId: m!.id, position: 0 });
    const [pr] = await db.insert(t.projects).values({ ownerId: who.owner.id, title: `Spam tower ${stamp}`, slug: `spam-${stamp}`, status: 'published', publishedAt: new Date(), permissions: t.DEFAULT_PERMISSIONS }).returning(); project = pr!.id;
    const [c] = await db.insert(t.comments).values({ authorId: who.fan.id, targetKind: 'project', targetId: project, body: 'You copied this, loser' }).returning(); comment = c!.id;
  });

  it('reports on one thing are reviewed together, and only staff see the queue', async () => {
    for (const as of [who.fan, who.other]) expect((await rpc('settings', 'reportContent', ['post', post, 'spam', 'same message everywhere'], as)).data).toMatchObject({ ok: true });
    expect(await load('ops-reports', '/ops/reports', {}, who.fan)).toMatchObject({ notFound: true });
    const q = (await load('ops-reports', '/ops/reports', {}, who.staff)).data;
    const g = q.groups.find((x: { id: string }) => x.id === post);
    expect(g).toMatchObject({ kind: 'post', reports: 2, status: 'open', reasons: [{ reason: 'spam', n: 2 }] });
    expect((await rpc('moderation', 'assignToMe', ['post', post], who.staff)).data).toEqual({ ok: true });
    expect((await rpc('moderation', 'assignToMe', ['post', post], who.fan)).notFound).toBe(true); // 운영자만
    const detail = (await load('ops-report', `/ops/reports/post/${post}`, { kind: 'post', id: post }, who.staff)).data;
    expect(detail.reports.map((r: { status: string }) => r.status)).toEqual(['reviewing', 'reviewing']);
    expect(detail.target).toMatchObject({ title: expect.stringContaining('Cheap parts'), ownerId: who.owner.id });
  });

  it('hiding a post removes it from feeds, search, the profile, its photo and its URL — except for its owner, who can appeal once', async () => {
    expect((await rpc('moderation', 'decideReports', ['post', post, { action: 'hide' }], who.staff)).data).toMatchObject({ error: expect.stringMatching(/message/) });
    expect((await rpc('moderation', 'decideReports', ['post', post, { action: 'hide', message: 'Selling parts outside Lefa.' }], who.staff)).data).toEqual({ ok: true });
    expect((await db.select().from(t.reports).where(o.eq(t.reports.targetId, post))).map((r) => r.status)).toEqual(['actioned', 'actioned']);
    // 남에게는 없다
    expect(await load('post', `/posts/${post}`, { id: post }, who.fan)).toMatchObject({ notFound: true });
    expect(await load('post', `/posts/${post}`, { id: post }, null)).toMatchObject({ notFound: true });
    expect((await web(`/files/${photoKey}`, who.fan)).status).toBe(404);
    const feed = (await load('explore', '/explore', {}, who.fan, { tab: 'trending' })).data;
    expect(feed.posts.some((p: { id: string }) => p.id === post)).toBe(false);
    const search = (await load('search', '/search', {}, who.fan, { q: `Cheap parts DM me ${stamp}` })).data;
    expect(JSON.stringify(search)).not.toContain(post);
    // 주인은 사유와 함께 본다
    const mine = (await load('post', `/posts/${post}`, { id: post }, who.owner)).data;
    expect(mine.hidden).toEqual({ reason: 'Spam or advertising', message: 'Selling parts outside Lefa.', appeal: null });
    expect((await web(`/files/${photoKey}`, who.owner)).status).toBe(200);
    expect((await notes(who.owner.id, 'moderation')).map((n) => n.data.moderation?.action)).toEqual(['hidden']);
    // 이의 제기: 주인만, 결정마다 한 번
    expect((await rpc('moderation', 'appealDecision', ['post', post, 'These are my own spare parts.'], who.fan)).data).toMatchObject({ error: expect.any(String) });
    expect((await rpc('moderation', 'appealDecision', ['post', post, 'These are my own spare parts.'], who.owner)).data).toEqual({ ok: true });
    expect((await rpc('moderation', 'appealDecision', ['post', post, 'Again'], who.owner)).data).toMatchObject({ error: expect.stringMatching(/already/) });
    const appeals = (await load('ops-reports', '/ops/reports', {}, who.staff)).data.appeals;
    const a = appeals.find((x: { target: { id: string } }) => x.target.id === post);
    expect(a.body).toBe('These are my own spare parts.');
    expect((await rpc('moderation', 'decideAppealAs', [a.id, true], who.staff)).data).toEqual({ ok: true });
    expect((await load('post', `/posts/${post}`, { id: post }, who.fan)).data?.p.id).toBe(post);
    expect((await web(`/files/${photoKey}`, null)).status).toBe(200);
    expect((await notes(who.owner.id, 'moderation')).map((n) => n.data.moderation?.action).sort()).toEqual(['hidden', 'restored']);
  });

  it('a hidden comment stays only with its author', async () => {
    await rpc('settings', 'reportContent', ['comment', comment, 'harassment'], who.owner);
    expect((await rpc('moderation', 'decideReports', ['comment', comment, { action: 'hide', message: 'Be kind.' }], who.staff)).data).toEqual({ ok: true });
    const others = (await load('project', `/projects/${project}`, { id: project }, who.owner)).data;
    expect(JSON.stringify(others.discussion ?? others.comments ?? [])).not.toContain('You copied this');
    const { threads } = await import('../src/lib/queries/comments');
    const mine = await threads(who.fan.id, 'project', project);
    expect(mine.find((c) => c.id === comment)?.hidden).toEqual({ reason: 'Harassment or hate', message: 'Be kind.' });
    expect((await threads(who.owner.id, 'project', project)).some((c) => c.id === comment)).toBe(false);
  });

  it('suspending an account signs it out, stops its token, hides its profile and work, and login says why', async () => {
    await rpc('settings', 'reportContent', ['project', project, 'spam'], who.fan);
    expect((await rpc('moderation', 'decideReports', ['project', project, { action: 'suspend', message: 'Repeated spam.', suspendDays: 7 }], who.staff)).data).toEqual({ ok: true });
    expect(await db.select().from(t.sessions).where(o.eq(t.sessions.userId, who.owner.id))).toEqual([]);
    expect((await app.request('http://lefa.local/api/litor/v1/me', { headers: { authorization: `Bearer ${who.owner.token}` } })).status).toBe(401);
    expect(await load('profile', `/@mod-owner-${stamp}`, { handle: `mod-owner-${stamp}` }, who.fan)).toMatchObject({ notFound: true });
    expect(await load('project', `/projects/${project}`, { id: project }, who.fan)).toMatchObject({ notFound: true });
    expect(await load('post', `/posts/${post}`, { id: post }, who.fan)).toMatchObject({ notFound: true }); // 정지된 사람의 글은 숨기지 않았어도 안 보인다
    const { suspensionOf } = await import('../src/lib/moderation');
    expect(await suspensionOf(who.owner.id)).toMatchObject({ reason: 'Spam or advertising', message: 'Repeated spam.' });
    // 정지를 풀면 그대로 돌아온다 (프로젝트는 숨긴 채 — 따로 되돌린다)
    expect((await rpc('moderation', 'restoreItem', ['user', who.owner.id], who.staff)).data).toEqual({ ok: true });
    expect((await load('post', `/posts/${post}`, { id: post }, who.fan)).data?.p.id).toBe(post);
    expect(await load('project', `/projects/${project}`, { id: project }, who.fan)).toMatchObject({ notFound: true });
    await rpc('moderation', 'restoreItem', ['project', project], who.staff);
    expect((await load('project', `/projects/${project}`, { id: project }, who.fan)).data?.p.id).toBe(project);
  });

  it('every decision is in the audit log, without personal details, and only staff can read it', async () => {
    expect(await load('ops-audit', '/ops/audit', {}, who.owner)).toMatchObject({ notFound: true });
    const log = (await load('ops-audit', '/ops/audit', {}, who.staff)).data.entries as { action: string; targetId: string; data: Record<string, unknown>; actor: string }[];
    const mine = log.filter((e) => [post, project, comment, who.owner.id].includes(e.targetId)).map((e) => e.action);
    for (const a of ['report.assign', 'content.hide', 'report.action', 'appeal.create', 'content.restore', 'user.suspend', 'user.unsuspend']) expect(mine, a).toContain(a);
    expect(JSON.stringify(log)).not.toMatch(/@t\.local|Selling parts|spare parts|Repeated spam/); // 메일 · 메시지 본문 없음
    expect(log.find((e) => e.action === 'content.hide')!.actor).toBe('Mod staff (staff)');
  });

  it('a like notifies once: unliking before it is read takes it back, liking again does not notify again; comment likes too', async () => {
    // 정지할 때 세션이 지워졌다 — 다시 로그인한 것으로
    who.owner.cookie = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(who.owner.cookie).digest('hex'), userId: who.owner.id, expiresAt: new Date(Date.now() + 3600_000) });
    const like = () => rpc('social', 'toggleLike', [post], who.fan);
    await like();
    expect(await notes(who.owner.id, 'like')).toHaveLength(1);
    await like(); // 취소 — 안 읽었으니 거둬들인다
    expect(await notes(who.owner.id, 'like')).toHaveLength(0);
    await like(); await db.update(t.notifications).set({ readAt: new Date() }).where(o.eq(t.notifications.userId, who.owner.id));
    await like(); await like(); // 읽은 뒤 취소 · 다시 좋아요
    expect(await notes(who.owner.id, 'like')).toHaveLength(1);
    await rpc('social', 'toggleLike', [post], who.owner); // 자기 글
    expect(await notes(who.owner.id, 'like')).toHaveLength(1);
    const [c] = await db.insert(t.comments).values({ authorId: who.owner.id, targetKind: 'post', targetId: post, body: 'Thanks — the roof is 1x2 slopes' }).returning();
    await rpc('social', 'toggleCommentLike', [c!.id], who.fan);
    await rpc('social', 'toggleCommentLike', [c!.id], who.other);
    const cl = await notes(who.owner.id, 'comment_like');
    expect(cl.map((n) => n.data.commentId)).toEqual([c!.id, c!.id]);
    const list = (await load('notifications', '/notifications', {}, who.owner)).data;
    const row = JSON.stringify(list);
    expect(row).toContain('liked your comment on');
    await rpc('social', 'toggleCommentLike', [c!.id], who.fan);
    expect(await notes(who.owner.id, 'comment_like')).toHaveLength(1);
  });

  it('recommendations leave out posts waiting on 3+ reports and posts I reported, and show a creator at most twice', async () => {
    const { feedPostsFiltered } = await import('../src/lib/queries/posts');
    const [a, b2] = await db.insert(t.users).values([{ email: `mod-a-${stamp}@t.local`, passwordHash: 'x' }, { email: `mod-b-${stamp}@t.local`, passwordHash: 'x' }]).returning();
    await db.insert(t.profiles).values([{ userId: a!.id, displayName: 'Prolific' }, { userId: b2!.id, displayName: 'Reported' }]);
    const many = await db.insert(t.posts).values(Array.from({ length: 5 }, (_, i) => ({ authorId: a!.id, kind: 'general' as const, body: `prolific ${i}`, visibility: 'public' as const, createdAt: new Date(Date.now() + 60_000 * (i + 1)) }))).returning();
    for (const p of many) await db.insert(t.likes).values({ userId: who.other.id, postId: p.id });
    const [bad] = await db.insert(t.posts).values({ authorId: b2!.id, kind: 'general', body: 'reported thrice', visibility: 'public', createdAt: new Date(Date.now() + 600_000) }).returning();
    for (const as of [who.fan.id, who.other.id, who.staff.id]) await db.insert(t.reports).values({ reporterId: as, targetKind: 'post', targetId: bad!.id, reason: 'spam' });
    const forYou = await feedPostsFiltered(who.owner.id, 'for-you', {}, 50);
    expect(forYou.filter((p) => p.author.id === a!.id)).toHaveLength(2);
    expect(forYou.some((p) => p.id === bad!.id)).toBe(false);
    expect((await feedPostsFiltered(who.owner.id, 'trending', {}, 100)).some((p) => p.id === bad!.id)).toBe(false);
    await db.insert(t.follows).values({ followerId: who.owner.id, followeeId: b2!.id });
    expect((await feedPostsFiltered(who.owner.id, 'following', {}, 50)).some((p) => p.id === bad!.id)).toBe(true); // 팔로우한 글은 그대로
    // 내가 신고한 글은 추천에서 빠진다
    expect((await feedPostsFiltered(who.fan.id, 'trending', {}, 200)).some((p) => p.id === many[0]!.id)).toBe(true);
    await db.insert(t.reports).values({ reporterId: who.fan.id, targetKind: 'post', targetId: many[0]!.id, reason: 'other' });
    expect((await feedPostsFiltered(who.fan.id, 'trending', {}, 200)).some((p) => p.id === many[0]!.id)).toBe(false);
  });
});
