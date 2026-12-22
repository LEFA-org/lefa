// Litor API 쓰기 통합 테스트 — lefa_test DB: 피드백 답글 · 해결 · 다시 붙이기, 사진 · 표지 · 초안 게시물, 설명서 PDF, Wanted List
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

// 1×1 PNG — 끝에 한 바이트를 붙여 파일마다 다르게
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const png = (n: number) => new File([Buffer.concat([PNG, Buffer.from([n])])], `shot-${n}.png`, { type: 'image/png' });
const pdf = (s: string) => new File([Buffer.from(`%PDF-1.4\n${s}\n%%EOF`)], 'instructions.pdf', { type: 'application/pdf' });

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('Litor API writes', () => {
  let app: typeof import('../src/server')['default'];
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let owner = ''; let fan = ''; let token = ''; let otherToken = '';
  let projectId = ''; let otherProjectId = ''; let revId = '';
  let pinA = ''; let pinB = ''; let otherPin = '';

  const call = (path: string, init: RequestInit & { as?: string | null } = {}) => {
    const { as = token, ...rest } = init;
    const headers = new Headers(rest.headers);
    if (as) headers.set('authorization', `Bearer ${as}`);
    if (typeof rest.body === 'string') headers.set('content-type', 'application/json');
    return app.request(`/api/litor/v1${path}`, { ...rest, headers });
  };
  const post = (path: string, body: unknown, method = 'POST', as?: string | null) => call(path, { method, body: JSON.stringify(body), as });
  const form = (fields: Record<string, string | File | File[]>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) for (const x of Array.isArray(v) ? v : [v]) f.append(k, x);
    return f;
  };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-litor-'));
    o = await import('drizzle-orm');
    t = await import('@lefa/db'); ({ db } = await import('../src/lib/db'));
    ({ default: app } = await import('../src/server'));
    const { createToken } = await import('../src/lib/tokens');
    const stamp = Date.now();
    const [u1, u2, u3] = await db.insert(t.users).values([{ email: `litor-owner-${stamp}@t.local`, passwordHash: 'x' }, { email: `litor-fan-${stamp}@t.local`, passwordHash: 'x' }, { email: `litor-other-${stamp}@t.local`, passwordHash: 'x' }]).returning();
    owner = u1!.id; fan = u2!.id;
    await db.insert(t.profiles).values([{ userId: owner, displayName: 'Owner' }, { userId: fan, displayName: 'Fan' }, { userId: u3!.id, displayName: 'Other' }]);
    token = await createToken(owner, 'Litor on test');
    otherToken = await createToken(u3!.id, 'Litor on other');
    const [p, q] = await db.insert(t.projects).values([
      { ownerId: owner, slug: `castle-${stamp}`, title: 'Castle', permissions: t.DEFAULT_PERMISSIONS },
      { ownerId: u3!.id, slug: `tower-${stamp}`, title: 'Tower', permissions: t.DEFAULT_PERMISSIONS },
    ]).returning();
    projectId = p!.id; otherProjectId = q!.id;
    // 변환이 끝난 v1 · v2 (v2 패키지에 부품 7 · 9가 있다)
    const pkg = `packages/${projectId}/2`;
    mkdirSync(join(process.env.STORAGE_DIR, pkg), { recursive: true });
    writeFileSync(join(process.env.STORAGE_DIR, pkg, 'parts.json'), JSON.stringify({ instances: [{ id: '7', part: '3001', color: 4 }, { id: '9', part: '3023', color: 1 }] }));
    const [, r2, r3] = await db.insert(t.revisions).values([
      { projectId, number: 1, source: 'litor', sourceFileKey: 'x', sourceFileName: 'a.litor', status: 'ready' },
      { projectId, number: 2, source: 'litor', sourceFileKey: 'x', sourceFileName: 'a.litor', status: 'ready', packageKey: pkg },
      { projectId: otherProjectId, number: 1, source: 'litor', sourceFileKey: 'x', sourceFileName: 'b.litor', status: 'ready' },
    ]).returning();
    revId = r2!.id;
    await db.update(t.projects).set({ currentRevisionId: revId }).where(o.eq(t.projects.id, projectId));
    const cam = { position: [0, 0, 100] as [number, number, number], target: [0, 0, 0] as [number, number, number], fov: 40 };
    const [cA, cB, cO] = await db.insert(t.comments).values([
      { authorId: fan, targetKind: 'project', targetId: projectId, body: 'This wall leans' },
      { authorId: fan, targetKind: 'project', targetId: projectId, body: 'Missing tile here' },
      { authorId: u3!.id, targetKind: 'project', targetId: otherProjectId, body: 'Not yours' },
    ]).returning();
    pinA = cA!.id; pinB = cB!.id; otherPin = cO!.id;
    await db.insert(t.annotations).values([
      { commentId: pinA, revisionId: revId, number: 1, anchorKind: 'part', partId: 3n, localPoint: [1, 2, 3], camera: cam },
      { commentId: pinB, revisionId: revId, number: 2, anchorKind: 'part', partId: 5n, localPoint: [4, 5, 6], camera: cam, status: 'needs_review', rebase: { fromRevisionId: revId, reason: 'removed' } },
      { commentId: otherPin, revisionId: r3!.id, number: 1, anchorKind: 'part', partId: 1n, localPoint: [0, 0, 0], camera: cam },
    ]);
  });

  describe('feedback', () => {
    it('GET has comment_id and status on every row', async () => {
      const r = await call(`/projects/${projectId}/feedback`);
      expect(r.status).toBe(200);
      const { feedback } = await r.json() as { feedback: { comment_id: string; status: string }[] };
      expect(feedback.map((f) => [f.comment_id, f.status]).sort()).toEqual([[pinA, 'open'], [pinB, 'needs_review']].sort());
    });

    it('replies as the token user and notifies the root author', async () => {
      const r = await post(`/projects/${projectId}/feedback/${pinA}/replies`, { body: '  Fixed in v3  ' });
      expect(r.status).toBe(201);
      const { reply } = await r.json() as { reply: { id: string; author: string; body: string; created_at: string } };
      expect(reply).toMatchObject({ author: 'Owner', body: 'Fixed in v3' });
      const [c] = await db.select().from(t.comments).where(o.eq(t.comments.id, reply.id));
      expect(c).toMatchObject({ authorId: owner, parentId: pinA, targetKind: 'project', targetId: projectId });
      const n = await db.select().from(t.notifications).where(o.and(o.eq(t.notifications.userId, fan), o.eq(t.notifications.kind, 'reply')));
      expect(n).toHaveLength(1);
      expect(n[0]).toMatchObject({ actorId: owner, targetId: projectId, data: { commentId: reply.id, excerpt: 'Fixed in v3' } });
      // 자기 프로젝트라 주인에게는 알림이 가지 않는다
      expect(await db.select().from(t.notifications).where(o.eq(t.notifications.userId, owner))).toHaveLength(0);
      const g = await (await call(`/projects/${projectId}/feedback`)).json() as { feedback: { comment_id: string; replies: { id: string }[] }[] };
      expect(g.feedback.find((f) => f.comment_id === pinA)!.replies.map((x) => x.id)).toEqual([reply.id]);
    });

    it('refuses empty and over-long replies, a reply as the target, and bad tokens', async () => {
      expect((await post(`/projects/${projectId}/feedback/${pinA}/replies`, { body: '   ' })).status).toBe(400);
      expect((await post(`/projects/${projectId}/feedback/${pinA}/replies`, { body: 'x'.repeat(4001) })).status).toBe(400);
      const [rep] = await db.select().from(t.comments).where(o.eq(t.comments.parentId, pinA));
      expect((await post(`/projects/${projectId}/feedback/${rep!.id}/replies`, { body: 'nested' })).status).toBe(404);
      expect((await post(`/projects/${projectId}/feedback/${pinA}/replies`, { body: 'hi' }, 'POST', null)).status).toBe(401);
      expect((await post(`/projects/${projectId}/feedback/${pinA}/replies`, { body: 'hi' }, 'POST', 'lefa_notarealtokenatallxxxxxxx')).status).toBe(401);
    });

    it('is 404 for someone else’s project and for a comment from another project', async () => {
      expect((await post(`/projects/${otherProjectId}/feedback/${otherPin}/replies`, { body: 'hi' })).status).toBe(404);
      expect((await post(`/projects/${projectId}/feedback/${otherPin}/replies`, { body: 'hi' })).status).toBe(404);
      expect((await post(`/projects/${projectId}/feedback/${otherPin}`, { status: 'resolved' }, 'PATCH')).status).toBe(404);
      expect((await post(`/projects/${projectId}/feedback/${pinA}`, { status: 'resolved' }, 'PATCH', otherToken)).status).toBe(404);
      expect((await post(`/projects/${projectId}/feedback/not-a-uuid`, { status: 'resolved' }, 'PATCH')).status).toBe(404);
      expect((await post(`/projects/${projectId}/feedback/${pinA}`, { status: 'resolved' }, 'PATCH', null)).status).toBe(401);
      expect((await call(`/projects/${otherProjectId}/feedback`)).status).toBe(404);
    });

    it('resolves, notifying the author, then reopens', async () => {
      // 앞 테스트에서 주인이 답글을 달아 핀이 이미 '답했어요'가 됐다 — 해결 경로를 보려고 다시 연다
      await db.update(t.annotations).set({ status: 'open', resolvedBy: null, resolvedAt: null }).where(o.eq(t.annotations.commentId, pinA));
      const r = await post(`/projects/${projectId}/feedback/${pinA}`, { status: 'resolved' }, 'PATCH');
      expect(r.status).toBe(200);
      expect(await r.json()).toMatchObject({ comment_id: pinA, status: 'resolved', number: 1 });
      const [a] = await db.select().from(t.annotations).where(o.eq(t.annotations.commentId, pinA));
      expect(a).toMatchObject({ status: 'resolved', resolvedBy: owner });
      expect(a!.resolvedAt).toBeInstanceOf(Date);
      const n = await db.select().from(t.notifications).where(o.and(o.eq(t.notifications.userId, fan), o.eq(t.notifications.kind, 'resolved')));
      expect(n).toHaveLength(1); expect(n[0]!.data).toMatchObject({ commentId: pinA, pin: 1 });

      const back = await post(`/projects/${projectId}/feedback/${pinA}`, { status: 'open' }, 'PATCH');
      expect(await back.json()).toMatchObject({ comment_id: pinA, status: 'open' });
      const [b] = await db.select().from(t.annotations).where(o.eq(t.annotations.commentId, pinA));
      expect(b).toMatchObject({ status: 'open', resolvedBy: null, resolvedAt: null });
      expect((await post(`/projects/${projectId}/feedback/${pinA}`, { status: 'closed' }, 'PATCH')).status).toBe(400);
      expect((await post(`/projects/${projectId}/feedback/${pinA}`, {}, 'PATCH')).status).toBe(400);
    });

    it('re-attaches a needs_review pin to a part on its revision and keeps the rebase note', async () => {
      // 확인이 필요 없는 핀은 그대로, 그 버전에 없는 부품 · 잘못된 id는 거절
      expect((await post(`/projects/${projectId}/feedback/${pinA}`, { partId: '7' }, 'PATCH')).status).toBe(409);
      expect((await post(`/projects/${projectId}/feedback/${pinB}`, { partId: '8' }, 'PATCH')).status).toBe(400);
      expect((await post(`/projects/${projectId}/feedback/${pinB}`, { partId: '-1' }, 'PATCH')).status).toBe(400);
      expect((await post(`/projects/${projectId}/feedback/${pinB}`, { partId: 7 }, 'PATCH')).status).toBe(400);
      const r = await post(`/projects/${projectId}/feedback/${pinB}`, { partId: '9', localPoint: [10, 0, -4] }, 'PATCH');
      expect(r.status).toBe(200);
      expect(await r.json()).toMatchObject({ comment_id: pinB, status: 'open', part: '9', local_point: [10, 0, -4], rebase: { reason: 'removed' }, revision: 2 });
      const [a] = await db.select().from(t.annotations).where(o.eq(t.annotations.commentId, pinB));
      expect(a).toMatchObject({ status: 'open', partId: 9n, anchorKind: 'part', revisionId: revId, rebase: { fromRevisionId: revId, reason: 'removed' } });
      // 이제 needs_review가 아니라 다시 붙일 수 없다
      expect((await post(`/projects/${projectId}/feedback/${pinB}`, { partId: '7' }, 'PATCH')).status).toBe(409);
    });
  });

  describe('media', () => {
    const media = (fields: Record<string, string | File | File[]>, as?: string | null) => call(`/projects/${projectId}/media`, { method: 'POST', body: form(fields), as });
    const gallery = async () => (await db.select().from(t.projectMedia).where(o.eq(t.projectMedia.projectId, projectId)).orderBy(t.projectMedia.position)).map((m) => [m.mediaId, m.position]);
    const cover = async () => (await db.select().from(t.projects).where(o.eq(t.projects.id, projectId)))[0]!.coverMediaId;

    it('appends to the gallery in order; the first photo becomes the cover only when there was none', async () => {
      const r = await media({ to: 'gallery', files: [png(1), png(2)] });
      expect(r.status).toBe(201);
      const first = await r.json() as { media: { id: string; url: string }[]; post?: unknown };
      expect(first.media).toHaveLength(2); expect(first.post).toBeUndefined();
      expect(first.media[0]!.url).toMatch(new RegExp(`^/files/media/${owner}/[0-9a-f-]+\\.png$`));
      const [m] = await db.select().from(t.media).where(o.eq(t.media.id, first.media[0]!.id));
      expect(m).toMatchObject({ ownerId: owner, kind: 'image', mime: 'image/png', width: 1, height: 1 });
      expect(await cover()).toBe(first.media[0]!.id);
      const second = await (await media({ to: 'gallery', files: png(3) })).json() as { media: { id: string }[] };
      expect(await gallery()).toEqual([[first.media[0]!.id, 0], [first.media[1]!.id, 1], [second.media[0]!.id, 2]]);
      expect(await cover()).toBe(first.media[0]!.id);
    });

    it('sets the cover and adds it to the gallery', async () => {
      const before = (await gallery()).length;
      const r = await media({ to: 'cover', files: png(4) });
      expect(r.status).toBe(201);
      const { media: [m] } = await r.json() as { media: { id: string }[] };
      expect(await cover()).toBe(m!.id);
      expect((await gallery()).at(-1)).toEqual([m!.id, before]);
    });

    it('makes a draft post with the photos, not in the gallery', async () => {
      const before = (await gallery()).length;
      const r = await media({ to: 'post_draft', files: [png(5), png(6)] });
      expect(r.status).toBe(201);
      const body = await r.json() as { media: { id: string }[]; post: { id: string; url: string } };
      expect(body.post.url).toBe(`/studio/posts/${body.post.id}`);
      const [p] = await db.select().from(t.posts).where(o.eq(t.posts.id, body.post.id));
      expect(p).toMatchObject({ authorId: owner, projectId, visibility: 'draft', kind: 'progress' });
      const pm = await db.select().from(t.postMedia).where(o.eq(t.postMedia.postId, body.post.id)).orderBy(t.postMedia.position);
      expect(pm.map((x) => [x.mediaId, x.position])).toEqual([[body.media[0]!.id, 0], [body.media[1]!.id, 1]]);
      expect(await gallery()).toHaveLength(before);
    });

    it('refuses bad requests without storing anything', async () => {
      const count = async () => (await db.select().from(t.media).where(o.eq(t.media.ownerId, owner))).length;
      const n = await count();
      const notImage = new File([Buffer.from('hello')], 'a.png', { type: 'image/png' });
      expect((await media({ to: 'gallery', files: [png(7), notImage] })).status).toBe(400);
      expect((await media({ to: 'wall', files: png(8) })).status).toBe(400);
      expect((await media({ to: 'gallery' })).status).toBe(400);
      expect((await media({ to: 'gallery', files: Array.from({ length: 13 }, (_, i) => png(20 + i)) })).status).toBe(400);
      expect(await count()).toBe(n);
      expect((await media({ to: 'gallery', files: png(9) }, null)).status).toBe(401);
      expect((await call(`/projects/${otherProjectId}/media`, { method: 'POST', body: form({ to: 'gallery', files: png(9) }) })).status).toBe(404);
    });

    it('sets the instructions PDF, replaces it, and refuses a non-PDF', async () => {
      const put = (file: File, id = projectId, as?: string | null) => call(`/projects/${id}/instructions`, { method: 'PUT', body: form({ file }), as });
      const r1 = await put(pdf('one'));
      expect(r1.status).toBe(200);
      const a = (await r1.json() as { instructions: { id: string; url: string; bytes: number } }).instructions;
      expect(a.url).toMatch(/\.pdf$/); expect(a.bytes).toBe(pdf('one').size);
      const [m] = await db.select().from(t.media).where(o.eq(t.media.id, a.id));
      expect(m).toMatchObject({ kind: 'document', mime: 'application/pdf' });
      const b = (await (await put(pdf('two'))).json() as { instructions: { id: string } }).instructions;
      expect(b.id).not.toBe(a.id);
      const [p] = await db.select().from(t.projects).where(o.eq(t.projects.id, projectId));
      expect((await db.select().from(t.instructionPdfs).where(o.eq(t.instructionPdfs.projectId, projectId))).map((x) => x.mediaId)).toEqual([b.id]); // 모델이 없으니 버전 없는 PDF 하나
      expect(p!.kind).toBe('showcase'); // Studio와 같이 종류는 그대로
      expect((await put(png(1))).status).toBe(400);
      expect((await call(`/projects/${projectId}/instructions`, { method: 'PUT', body: form({}) })).status).toBe(400);
      expect((await db.select().from(t.instructionPdfs).where(o.eq(t.instructionPdfs.projectId, projectId))).map((x) => x.mediaId)).toEqual([b.id]);
      expect((await put(pdf('x'), projectId, null)).status).toBe(401);
      expect((await put(pdf('x'), otherProjectId)).status).toBe(404);
    });
  });

  describe('wanted', () => {
    it('makes a list with duplicate lines summed and a web url', async () => {
      const r = await post(`/projects/${projectId}/wanted`, { revision: 2, lines: [{ part: '3001', color: 4, qty: 2 }, { part: '3001.dat', color: 4, qty: 3 }, { part: '3001', color: 0, qty: 1 }, { part: '3023B', color: 1, qty: 10 }] });
      expect(r.status).toBe(201);
      const { wanted } = await r.json() as { wanted: { id: string; url: string } };
      expect(wanted.url).toBe(`/library/wanted/${wanted.id}`);
      const [l] = await db.select().from(t.wantedLists).where(o.eq(t.wantedLists.id, wanted.id));
      expect(l).toMatchObject({ ownerId: owner, projectId, revisionId: revId, name: 'Castle — parts (v2)' });
      const lines = (await db.select().from(t.wantedLines).where(o.eq(t.wantedLines.listId, wanted.id))).map((x) => [x.part, x.color, x.qty]).sort();
      expect(lines).toEqual([['3001', 0, 1], ['3001', 4, 5], ['3023b', 1, 10]]);
      const named = await (await post(`/projects/${projectId}/wanted`, { name: 'For the keep', lines: [{ part: '3001', color: 4, qty: 1 }] })).json() as { wanted: { id: string } };
      expect((await db.select().from(t.wantedLists).where(o.eq(t.wantedLists.id, named.wanted.id)))[0]).toMatchObject({ name: 'For the keep', revisionId: null });
    });

    it('refuses bad lines, too many lines and unknown revisions', async () => {
      const before = (await db.select().from(t.wantedLists).where(o.eq(t.wantedLists.ownerId, owner))).length;
      for (const bad of [{ part: '', color: 4, qty: 1 }, { part: '../x', color: 4, qty: 1 }, { part: '3001', color: -1, qty: 1 }, { part: '3001', color: 1.5, qty: 1 }, { part: '3001', color: '4', qty: 1 },
        { part: '3001', color: 4, qty: 0 }, { part: '3001', color: 4, qty: 2.5 }, { part: '3001', color: 4, qty: 100_001 }, null]) {
        const r = await post(`/projects/${projectId}/wanted`, { lines: [{ part: '3002', color: 4, qty: 1 }, bad] });
        expect(r.status, JSON.stringify(bad)).toBe(400);
        expect((await r.json() as { error: string }).error).toMatch(/^Line 2:/);
      }
      expect((await post(`/projects/${projectId}/wanted`, { lines: [] })).status).toBe(400);
      expect((await post(`/projects/${projectId}/wanted`, { lines: Array.from({ length: 5001 }, () => ({ part: '3001', color: 4, qty: 1 })) })).status).toBe(400);
      expect((await post(`/projects/${projectId}/wanted`, { revision: 9, lines: [{ part: '3001', color: 4, qty: 1 }] })).status).toBe(404);
      expect((await db.select().from(t.wantedLists).where(o.eq(t.wantedLists.ownerId, owner))).length).toBe(before);
      // 5,000줄까지는 된다
      expect((await post(`/projects/${projectId}/wanted`, { lines: Array.from({ length: 5000 }, (_, i) => ({ part: `p${i}`, color: 4, qty: 1 })) })).status).toBe(201);
      expect((await post(`/projects/${projectId}/wanted`, { lines: [{ part: '3001', color: 4, qty: 1 }] }, 'POST', null)).status).toBe(401);
      expect((await post(`/projects/${otherProjectId}/wanted`, { lines: [{ part: '3001', color: 4, qty: 1 }] })).status).toBe(404);
    });
  });
});
