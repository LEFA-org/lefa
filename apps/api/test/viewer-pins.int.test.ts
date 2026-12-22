// 05-06 기본 시점 · 05-07 맞추지 못한 부품 · 05-08 스레드에 답하는 핀과 3D 안에서 고치기 통합 테스트 (lefa_test DB, 웹 경로)
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { useFakePack } from './fake-pack';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('viewer: default view, unmatched parts, reply pins', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let pipe: typeof import('@lefa/pipeline'); let storage = '';
  type Who = { id: string; cookie: string };
  const who: Record<'owner' | 'fan' | 'other', Who> = {} as never;
  const stamp = Date.now();
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const h = new Headers(init.headers); if (as) h.set('cookie', `lefa_session=${as.cookie}`); h.set('user-agent', 'Mozilla/5.0 Test');
    return app.request(`http://lefa.local${path}`, { ...init, headers: h });
  };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null, q: Record<string, string> = {}) =>
    wire.decode<{ data?: any }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path, ...q })}`, as)).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  let project = ''; let rev = ''; let n = 0;
  const cam = { position: [120, 80, 150] as [number, number, number], target: [0, 10, 0] as [number, number, number], fov: 40 };
  const revision = async (parts: unknown[], unmatched?: unknown) => {
    const key = `sources/${project}/v${++n}.ldr`; mkdirSync(join(storage, `sources/${project}`), { recursive: true }); writeFileSync(join(storage, key), '0 x\n');
    const [r] = await db.insert(t.revisions).values({ projectId: project, number: n, source: 'web_upload', sourceFileKey: key, sourceFileName: 'x.ldr', status: 'converting' }).returning();
    process.env.FAKE_PACK_MS = '0'; process.env.FAKE_PACK_PARTS = JSON.stringify(parts);
    if (unmatched) process.env.FAKE_PACK_UNMATCHED = JSON.stringify(unmatched); else delete process.env.FAKE_PACK_UNMATCHED;
    const res = await pipe.convertRevision(db, r!.id); if (!res.ok) throw new Error(JSON.stringify(res.failure));
    return r!.id;
  };

  beforeAll(async () => {
    storage = mkdtempSync(join(tmpdir(), 'lefa-viewer-')); process.env.STORAGE_DIR = storage; useFakePack(storage);
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire'); pipe = await import('@lefa/pipeline');
    for (const name of ['owner', 'fan', 'other'] as const) {
      const [u] = await db.insert(t.users).values({ email: `viewer-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Viewer ${name}` });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [p] = await db.insert(t.projects).values({ ownerId: who.owner.id, title: `Viewer ${stamp}`, slug: `viewer-${stamp}`, status: 'published', publishedAt: new Date(), permissions: t.DEFAULT_PERMISSIONS }).returning(); project = p!.id;
    rev = await revision([{ id: '1', part: '3001', color: 4 }, { id: '2', part: '3001', color: 4, x: 40 }]);
    await db.update(t.revisions).set({ publishedAt: new Date() }).where(o.eq(t.revisions.id, rev));
  });

  it('records the unmatched parts the converter reports, and says nothing when an older converter did not count them', async () => {
    expect((await db.select().from(t.revisions).where(o.eq(t.revisions.id, rev)))[0]!.unmatched).toBeNull();
    const r2 = await revision([{ id: '1', part: '3001', color: 4 }, { id: '2', part: 'x99', color: 4 }], { undrawn: ['2'], skipped: [{ designation: 'zz9999.dat', count: 3 }] });
    expect((await db.select().from(t.revisions).where(o.eq(t.revisions.id, r2)))[0]!.unmatched).toEqual({ undrawn: 1, undrawnIds: ['2'], skipped: [{ designation: 'zz9999.dat', count: 3 }] });
    const v = (await load('studio-versions', `/studio/projects/${project}/versions`, { id: project }, who.owner)).versions;
    expect(v.find((x: { id: string }) => x.id === r2).unmatched.undrawn).toBe(1);
    expect(v.find((x: { id: string }) => x.id === rev).unmatched).toBeNull();
  });

  it('saves a default view only for the owner and only when it is a real camera; posts prefer their own preset', async () => {
    expect((await rpc('studio', 'setDefaultView', [rev, cam], who.fan)).error).toMatch(/not found/);
    for (const bad of [{ ...cam, fov: 400 }, { ...cam, position: [0, 'x', 0] }, { ...cam, position: cam.target }, { position: [1e9, 0, 0], target: [0, 0, 0], fov: 40 }, 'nope'])
      expect((await rpc('studio', 'setDefaultView', [rev, bad], who.owner)).error, JSON.stringify(bad)).toMatch(/can’t be saved/);
    expect((await rpc('studio', 'setDefaultView', [rev, cam], who.owner)).ok).toBe(true);
    const p = await load('project', `/projects/${project}`, { id: project }, null, { tab: '3d' });
    expect(p.p.revisions.find((r: { id: string }) => r.id === rev).camera).toEqual(cam);
    const [post] = await db.insert(t.posts).values({ authorId: who.owner.id, kind: 'showcase', body: 'look', visibility: 'public', projectId: project, revisionId: rev }).returning();
    expect((await load('post', `/posts/${post!.id}`, { id: post!.id }, null)).p.revision.camera).toEqual(cam);
    const preset = { position: [10, 10, 10], target: [0, 0, 0], fov: 30 };
    await db.update(t.posts).set({ preset: { camera: preset } as never }).where(o.eq(t.posts.id, post!.id));
    expect((await load('post', `/posts/${post!.id}`, { id: post!.id }, null)).p.revision.camera).toEqual(preset);
    expect((await rpc('studio', 'setDefaultView', [rev, null], who.owner)).ok).toBe(true);
    expect((await db.select().from(t.revisions).where(o.eq(t.revisions.id, rev)))[0]!.camera).toBeNull();
  });

  it('pins a reply to a thread, keeps the reference, tells the thread author, and lets only the author edit it in 3D', async () => {
    const base = { target: { kind: 'project', id: project }, revisionId: rev, localPoint: [0, 0, 0], localNormal: null, camera: cam, pose: null };
    const root = await rpc('annotations', 'addAnnotation', [{ ...base, body: 'How does this hold?', partId: '1' }], who.other);
    expect(root.ok).toBe(true);
    const [firstReply] = await db.insert(t.comments).values({ authorId: who.owner.id, targetKind: 'project', targetId: project, parentId: root.id, body: 'plain reply' }).returning();
    // 답글에 답해도 맨 위 스레드에 달린다
    const r = await rpc('annotations', 'addAnnotation', [{ ...base, body: 'Two beams share the weight', partId: '2', parentId: firstReply!.id }], who.fan);
    expect(r).toMatchObject({ ok: true, number: root.number + 1 });
    expect((await db.select().from(t.comments).where(o.eq(t.comments.id, r.id)))[0]!.parentId).toBe(root.id);
    const notes = await db.select().from(t.notifications).where(o.and(o.eq(t.notifications.userId, who.other.id), o.eq(t.notifications.kind, 'reply')));
    expect(notes.some((x) => (x.data as { commentId?: string }).commentId === r.id)).toBe(true);
    // 다른 대상의 스레드에는 달 수 없다
    const [elsewhere] = await db.insert(t.comments).values({ authorId: who.other.id, targetKind: 'post', targetId: (await db.select().from(t.posts).limit(1))[0]!.id, body: 'elsewhere' }).returning();
    expect((await rpc('annotations', 'addAnnotation', [{ ...base, body: 'x', partId: '1', parentId: elsewhere!.id }], who.fan)).error).toMatch(/thread is gone/);

    const pinsAs = async (as: Who) => (await load('project', `/projects/${project}`, { id: project }, as, { tab: '3d' })).threeD.pins as { number: number; replyTo: unknown; mine: boolean; edited: boolean; body: string }[];
    const mine = (await pinsAs(who.fan)).find((x) => x.number === r.number)!;
    expect(mine).toMatchObject({ replyTo: { number: root.number, author: 'Viewer other' }, mine: true, edited: false });
    expect((await pinsAs(who.other)).find((x) => x.number === r.number)!.mine).toBe(false);
    expect((await pinsAs(who.other)).find((x) => x.number === root.number)!.replyTo).toBeNull();
    expect((await rpc('comments', 'editComment', [r.id, 'hijacked'], who.other)).ok).toBe(false);
    expect((await rpc('comments', 'editComment', [r.id, 'Two beams inside share the weight'], who.fan)).ok).toBe(true);
    expect((await pinsAs(who.fan)).find((x) => x.number === r.number)).toMatchObject({ body: 'Two beams inside share the weight', edited: true, replyTo: { number: root.number } });
  });

  it('a pin the owner replies to stays in the inbox as answered; a visitor reply or an already-flagged pin changes nothing', async () => {
    const base = { target: { kind: 'project', id: project }, revisionId: rev, localPoint: [0, 0, 0], localNormal: null, camera: cam, pose: null };
    const status = async (id: string) => (await db.select({ s: t.annotations.status }).from(t.annotations).where(o.eq(t.annotations.commentId, id)))[0]!.s;
    const a = await rpc('annotations', 'addAnnotation', [{ ...base, body: 'Does this clip in?', partId: '1' }], who.other);
    const b = await rpc('annotations', 'addAnnotation', [{ ...base, body: 'Is this loose?', partId: '2' }], who.other);
    expect([await status(a.id), await status(b.id)]).toEqual(['open', 'open']);
    // 방문자의 답은 상태를 바꾸지 않는다
    expect((await rpc('comments', 'addComment', ['project', project, 'me too', a.id], who.fan)).ok).toBe(true);
    expect(await status(a.id)).toBe('open');
    // 주인이 댓글로 답하면 '답했어요'(resolved)로 남고, 목록에서 사라지지 않는다
    expect((await rpc('comments', 'addComment', ['project', project, 'Yes, it clips in.', a.id], who.owner)).ok).toBe(true);
    expect(await status(a.id)).toBe('resolved');
    const inbox = await load('studio-feedback', '/studio/feedback', {}, who.owner);
    expect(inbox.status).toBe('all');
    expect(inbox.items.some((x: { commentId: string; status: string }) => x.commentId === a.id && x.status === 'resolved')).toBe(true);
    expect(inbox.counts.all).toBe(inbox.counts.open + inbox.counts.needs_review + inbox.counts.resolved);
    // 확인 필요인 핀은 그대로 (답해도 위치 확인이 먼저)
    await db.update(t.annotations).set({ status: 'needs_review' }).where(o.eq(t.annotations.commentId, b.id));
    expect((await rpc('comments', 'addComment', ['project', project, 'Checking.', b.id], who.owner)).ok).toBe(true);
    expect(await status(b.id)).toBe('needs_review');
  });

  it('answering a pin that is already answered does not rewrite who/when or notify the author again', async () => {
    const base = { target: { kind: 'project', id: project }, revisionId: rev, localPoint: [0, 0, 0], localNormal: null, camera: cam, pose: null };
    const row = async (id: string) => (await db.select().from(t.annotations).where(o.eq(t.annotations.commentId, id)))[0]!;
    const notes = async () => (await db.select().from(t.notifications).where(o.and(o.eq(t.notifications.userId, who.other.id), o.eq(t.notifications.kind, 'resolved')))).length;
    const a = await rpc('annotations', 'addAnnotation', [{ ...base, body: 'Twice?', partId: '3' }], who.other);
    const before = await notes();
    expect((await rpc('annotations', 'setAnnotationStatus', [a.id, 'resolved'], who.owner)).ok).toBe(true);
    const first = await row(a.id);
    expect(first.status).toBe('resolved');
    expect(await notes()).toBe(before + 1);
    // 일괄 처리나 상세에서 한 번 더 눌러도 그대로
    expect((await rpc('annotations', 'setAnnotationStatus', [a.id, 'resolved'], who.owner)).ok).toBe(true);
    const again = await rpc('annotations', 'bulkAnnotationStatus', [[a.id], 'resolved'], who.owner);
    expect(again.done).toBe(1);
    const second = await row(a.id);
    expect(second.resolvedAt?.getTime()).toBe(first.resolvedAt?.getTime());
    expect(await notes()).toBe(before + 1);
  });

  it('3D comments from a post go on its project, keep the post as their origin, and the post shows the project’s pins', async () => {
    const [post] = await db.insert(t.posts).values({ authorId: who.owner.id, kind: 'progress', body: 'step two', visibility: 'public', projectId: project, revisionId: rev }).returning();
    const base = { revisionId: rev, localPoint: [0, 0, 0], localNormal: null, camera: cam, pose: null, partId: '2' };
    // 게시물의 3D 화면에서 (프로젝트 + 출처)
    const fromPost = await rpc('annotations', 'addAnnotation', [{ ...base, target: { kind: 'project', id: project }, originPostId: post!.id, body: 'Seen from the post' }], who.fan);
    expect(fromPost.ok).toBe(true);
    // 예전 클라이언트처럼 게시물을 대상으로 줘도 프로젝트에 달린다
    const legacy = await rpc('annotations', 'addAnnotation', [{ ...base, target: { kind: 'post', id: post!.id }, body: 'Old client' }], who.fan);
    expect(legacy.ok).toBe(true);
    for (const id of [fromPost.id, legacy.id]) {
      const [c] = await db.select().from(t.comments).where(o.eq(t.comments.id, id));
      expect([c!.targetKind, c!.targetId]).toEqual(['project', project]);
      const [a] = await db.select().from(t.annotations).where(o.eq(t.annotations.commentId, id));
      expect(a!.originPostId).toBe(post!.id);
    }
    // 핀 번호는 프로젝트 하나에 한 줄로
    const numbers = (await db.execute(o.sql`select a.number from annotations a join comments c on c.id = a.comment_id where c.target_kind = 'project' and c.target_id = ${project}`) as unknown as { number: number }[]).map((r) => r.number);
    expect(new Set(numbers).size).toBe(numbers.length);
    expect(legacy.number).toBe(fromPost.number + 1);
    // 다른 프로젝트의 게시물을 출처로 줄 수는 없다
    const [elsewhere] = await db.insert(t.projects).values({ ownerId: who.other.id, title: `Else ${stamp}`, slug: `else-${stamp}`, status: 'published', publishedAt: new Date(), permissions: t.DEFAULT_PERMISSIONS }).returning();
    const [foreign] = await db.insert(t.posts).values({ authorId: who.other.id, kind: 'progress', body: 'x', visibility: 'public', projectId: elsewhere!.id }).returning();
    expect((await rpc('annotations', 'addAnnotation', [{ ...base, target: { kind: 'project', id: project }, originPostId: foreign!.id, body: 'nope' }], who.fan)).error).toBe('Wrong post.');
    // 게시물 화면: 3D 토론은 프로젝트의 것, 글 아래 댓글에는 3D 댓글이 없다
    const page = await load('post', `/posts/${post!.id}`, { id: post!.id }, null);
    expect(page.pins.map((x: { commentId: string }) => x.commentId)).toEqual(expect.arrayContaining([fromPost.id, legacy.id]));
    expect(page.comments.some((th: { annotation: unknown }) => th.annotation)).toBe(false);
    expect(page.modelPins).toBeGreaterThanOrEqual(2);
    // 사진이 없는 제작 기록(progress)도 글 화면으로 열린다 — 3D 화면은 ?mode=3d로 열 때만
    expect(page.p.kind).toBe('progress');
    expect(page.p.media).toHaveLength(0);
    expect(page.mode).toBe('photos');
    expect((await load('post', `/posts/${post!.id}`, { id: post!.id }, null, { mode: '3d' })).mode).toBe('3d');
    const thread = page.modelThreads.find((th: { id: string }) => th.id === fromPost.id);
    expect(thread.annotation.originPostId).toBe(post!.id);
    // 프로젝트 화면에서도 같은 3D 댓글이 보인다
    const proj = await load('project', `/projects/${project}`, { id: project }, null, { tab: '3d' });
    expect(JSON.stringify(proj)).toContain(fromPost.id);
  });
});
