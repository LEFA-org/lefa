// 쓰기 권한 — 댓글 · 반응은 볼 수 있는 대상에만, 댓글을 껐으면 주인만, 차단 관계면 없는 것처럼, 도배는 막는다 (lefa_test DB)
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('write access: comments and reactions', () => {
  let f: typeof import('../src/lib/feedback'); let a: typeof import('../src/lib/access'); let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db');
  let owner = '', other = '', blocked = '', spammer = '';
  const ids: Record<string, string> = {};
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); f = await import('../src/lib/feedback'); a = await import('../src/lib/access');
    const s = Date.now();
    const us = await db.insert(t.users).values(['owner', 'other', 'blocked', 'spam'].map((k) => ({ email: `acc-${k}-${s}@t.local`, passwordHash: 'x' }))).returning();
    [owner, other, blocked, spammer] = us.map((u) => u.id) as [string, string, string, string];
    await db.insert(t.blocks).values({ blockerId: owner, blockedId: blocked });
    const off = { ...t.DEFAULT_PERMISSIONS, allowComments: false };
    const ps = await db.insert(t.projects).values([
      { ownerId: owner, title: 'Draft', slug: `draft-${s}`, status: 'draft', permissions: t.DEFAULT_PERMISSIONS },
      { ownerId: owner, title: 'Open', slug: `open-${s}`, status: 'published', permissions: t.DEFAULT_PERMISSIONS },
      { ownerId: owner, title: 'Quiet', slug: `quiet-${s}`, status: 'published', permissions: off },
    ]).returning();
    [ids.draft, ids.open, ids.quiet] = ps.map((p) => p.id) as [string, string, string];
    const po = await db.insert(t.posts).values([{ authorId: owner, kind: 'general', body: 'hi', visibility: 'public' }, { authorId: owner, kind: 'general', body: 'secret', visibility: 'private' }]).returning();
    [ids.pub, ids.priv] = po.map((p) => p.id) as [string, string];
  });

  it('only lets people comment on what they can see', async () => {
    expect(await f.postComment(other, 'project', ids.open!, 'Nice')).toMatchObject({ ok: true });
    expect(await f.postComment(other, 'project', ids.draft!, 'Peek')).toEqual({ ok: false, error: 'This isn’t available.' });
    expect(await f.postComment(other, 'post', ids.priv!, 'Peek')).toEqual({ ok: false, error: 'This isn’t available.' });
    expect(await f.postComment(other, 'post', ids.pub!, 'Hello')).toMatchObject({ ok: true });
    expect(await f.postComment(other, 'project', '00000000-0000-0000-0000-000000000000', 'x')).toMatchObject({ ok: false });
    // 주인은 자기 초안에도 쓸 수 있다
    expect(await f.postComment(owner, 'project', ids.draft!, 'Note to self')).toMatchObject({ ok: true });
  });

  it('respects comments turned off, except for the owner', async () => {
    expect(await f.postComment(other, 'project', ids.quiet!, 'Hi')).toEqual({ ok: false, error: 'Comments are turned off here.' });
    expect(await f.postComment(owner, 'project', ids.quiet!, 'Update')).toMatchObject({ ok: true });
  });

  it('treats a block either way as if the target were gone', async () => {
    expect(await f.postComment(blocked, 'project', ids.open!, 'Hi')).toEqual({ ok: false, error: 'This isn’t available.' });
    expect(await f.postComment(blocked, 'post', ids.pub!, 'Hi')).toEqual({ ok: false, error: 'This isn’t available.' });
    expect(await a.isBlocked(blocked, owner)).toBe(true);
    expect(await a.isBlocked(owner, blocked)).toBe(true);
    expect(await a.isBlocked(other, owner)).toBe(false);
    expect(await a.visibleTarget(blocked, 'project', ids.open!)).toBeNull();
    expect(await a.visibleTarget(other, 'project', ids.open!)).toEqual({ ownerId: owner, allowComments: true });
  });

  it('slows down rapid commenting', async () => {
    for (let i = 0; i < a.COMMENT_LIMIT.perMinute; i++) expect(await f.postComment(spammer, 'project', ids.open!, `spam ${i}`)).toMatchObject({ ok: true });
    expect(await f.postComment(spammer, 'project', ids.open!, 'one more')).toMatchObject({ ok: false, error: expect.stringContaining('very fast') });
  });
});
