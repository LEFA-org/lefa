// 작품 편집기 사진 탭 "기록·게시물에 붙은 사진" 통합 테스트 (임시 DB, 실제 웹 경로 /api/load/studio-project-post-photos):
// 내 글에 붙은 이미지만 최신순 · 남의 글 · 연결 안 된 글 · 이미지가 아닌 파일 제외 · 글의 상태 그대로 · 주인만(남의 작품은 404).
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('studio work editor: photos from build log and posts', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string };
  const who: Record<'owner' | 'other', Who> = {} as never;
  const stamp = Date.now();
  type Res = { data?: { items: { postId: string; kind: 'log' | 'post'; visibility: string; hidden: boolean; url: string }[]; total: number }; notFound?: boolean };
  const load = async (project: string, as: Who | null) => {
    const headers = new Headers(); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    const q = new URLSearchParams({ __p: JSON.stringify({ id: project }), __path: `/studio/projects/${project}` });
    return wire.decode<Res>(await (await app.request(`http://lefa.local/api/load/studio-project-post-photos?${q}`, { headers })).text());
  };
  const ago = (min: number) => new Date(Date.now() - min * 60_000);
  let work = ''; let other = ''; let empty = '';
  const post = async (authorId: string, projectId: string | null, kind: 'progress' | 'general', body: string, minutesAgo: number, visibility: 'public' | 'followers' | 'draft' = 'public', extra: Partial<typeof t.posts.$inferInsert> = {}) =>
    (await db.insert(t.posts).values({ authorId, projectId, kind, body, visibility, createdAt: ago(minutesAgo), ...extra }).returning())[0]!;
  const attach = async (ownerId: string, postId: string, position: number, mime = 'image/jpeg') => {
    const [m] = await db.insert(t.media).values({ ownerId, kind: 'image', storageKey: `pp/${stamp}-${postId}-${position}.jpg`, mime, bytes: 10 }).returning();
    await db.insert(t.postMedia).values({ postId, mediaId: m!.id, position });
  };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-pp-'));
    t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    for (const name of ['owner', 'other'] as const) {
      const [u] = await db.insert(t.users).values({ email: `pp-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `PP ${name}`, handle: `pp-${name}-${stamp}` });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const mk = async (ownerId: string, title: string) => (await db.insert(t.projects).values({ ownerId, title, slug: `pp-${title}-${stamp}`, permissions: t.DEFAULT_PERMISSIONS }).returning())[0]!.id;
    work = await mk(who.owner.id, 'work'); empty = await mk(who.owner.id, 'empty'); other = await mk(who.other.id, 'theirs');
  });

  it('a work with no post photos has an empty list', async () => {
    expect((await load(empty, who.owner)).data).toEqual({ items: [], total: 0 });
  });

  it('collects only images on my posts linked to this work, newest first, with the post state', async () => {
    const log = await post(who.owner.id, work, 'progress', 'Trunk done', 10); await attach(who.owner.id, log.id, 0); await attach(who.owner.id, log.id, 1);
    const draft = await post(who.owner.id, work, 'progress', 'Draft notes', 5, 'draft'); await attach(who.owner.id, draft.id, 0);
    const gen = await post(who.owner.id, work, 'general', 'Why brass', 30, 'followers'); await attach(who.owner.id, gen.id, 0);
    const hidden = await post(who.owner.id, work, 'progress', 'Hidden one', 40, 'public', { hiddenAt: new Date() }); await attach(who.owner.id, hidden.id, 0);
    const files = await post(who.owner.id, work, 'general', 'A pdf', 50); await attach(who.owner.id, files.id, 0, 'application/pdf');
    const unlinked = await post(who.owner.id, null, 'general', 'No work', 20); await attach(who.owner.id, unlinked.id, 0);
    const theirs = await post(who.other.id, work, 'general', 'Someone else tied this', 15); await attach(who.other.id, theirs.id, 0);
    const d = (await load(work, who.owner)).data!;
    expect(d.total).toBe(5); // log 2 + draft 1 + followers 1 + hidden 1 (pdf · unlinked · others' post are left out)
    expect(d.items.map((i) => i.postId)).toEqual([draft.id, log.id, log.id, gen.id, hidden.id]); // newest first, a post's own photos stay together
    expect(d.items.find((i) => i.postId === draft.id)).toMatchObject({ kind: 'log', visibility: 'draft', hidden: false });
    expect(d.items.find((i) => i.postId === gen.id)).toMatchObject({ kind: 'post', visibility: 'followers' });
    expect(d.items.find((i) => i.postId === hidden.id)).toMatchObject({ hidden: true });
    expect(d.items.every((i) => i.url.length > 0)).toBe(true);
  });

  it("someone else's work and a missing work are 404, and so is signed-out", async () => {
    expect((await load(other, who.owner)).notFound).toBe(true);
    expect((await load('00000000-0000-0000-0000-000000000000', who.owner)).notFound).toBe(true);
    expect((await load('not-an-id', who.owner)).notFound).toBe(true);
    expect((await load(work, who.other)).notFound).toBe(true);
  });
});
