// 작품 화면 개요 탭의 제작 기록 카드 (D23) 통합 테스트 (lefa_test DB, 실제 웹 경로):
// progress 글만 센다 · 내 글만 · 초안과 나만 보기도 센다(= /studio/posts?project=&type=progress 목록과 같은 수) · 최신순 · 한도(BUILDLOG_CARD.rows) · 주인만 · 남의 작품은 404.
// 공개 작품 페이지의 Build Log 탭(postsForProject)은 건드리지 않는다
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('studio work overview: the Build Log card', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let cfg: typeof import('../src/lib/studio-buildlog-config');
  type Who = { id: string; cookie: string };
  const who: Record<'owner' | 'other', Who> = {} as never;
  const stamp = Date.now();
  const web = (path: string, as: Who | null) => {
    const headers = new Headers(); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { headers });
  };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null, sp: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path, ...sp })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  let work = ''; let elsewhere = ''; let empty = '';
  const ago = (min: number) => new Date(Date.now() - min * 60_000);
  const post = async (authorId: string, projectId: string | null, kind: 'progress' | 'showcase' | 'general', body: string, minutesAgo: number, visibility: 'public' | 'followers' | 'private' | 'draft' = 'public', extra: Record<string, unknown> = {}) =>
    (await db.insert(t.posts).values({ authorId, projectId, kind, body, visibility, createdAt: ago(minutesAgo), ...extra }).returning())[0]!;
  const card = async (project: string, as: Who | null = who.owner) => (await load('studio-project', `/studio/projects/${project}`, { id: project }, as)).data.buildLog as { total: number; rows: { id: string; title: string; visibility: string; hidden: boolean; at: string; thumb: string | null }[] };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-buildlog-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    cfg = await import('../src/lib/studio-buildlog-config');
    for (const name of ['owner', 'other'] as const) {
      const [u] = await db.insert(t.users).values({ email: `bl-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `BL ${name}`, handle: `bl-${name}-${stamp}` });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const mk = async (title: string) => (await db.insert(t.projects).values({ ownerId: who.owner.id, title, slug: `bl-${title}-${stamp}`, permissions: t.DEFAULT_PERMISSIONS }).returning())[0]!.id;
    work = await mk('work'); elsewhere = await mk('elsewhere'); empty = await mk('empty');
  });

  it('a work with no linked progress posts has an empty card', async () => {
    expect(await card(empty)).toEqual({ total: 0, rows: [] });
  });

  it('counts only my progress posts on this work (not showcase · general · other works · other people), drafts and Only me included', async () => {
    await post(who.owner.id, work, 'progress', 'Oldest step\nsecond line', 600);
    await post(who.owner.id, work, 'progress', 'Private note', 500, 'private');
    await post(who.owner.id, work, 'progress', 'Followers step', 400, 'followers');
    await post(who.owner.id, work, 'progress', 'Draft step', 300, 'draft');
    await post(who.owner.id, work, 'progress', 'Newest step', 10);
    await post(who.owner.id, work, 'showcase', 'A showcase', 5);
    await post(who.owner.id, work, 'general', 'A general post', 5);
    await post(who.owner.id, elsewhere, 'progress', 'Other work step', 5);
    await post(who.owner.id, null, 'progress', 'Unlinked step', 5);
    await post(who.other.id, work, 'progress', 'Someone else linked this', 5);
    const c = await card(work);
    expect(c.total).toBe(5);
    expect(c.rows.length).toBe(cfg.BUILDLOG_CARD.rows);
  });

  it('shows the newest first, the first line as the title, and each status', async () => {
    const c = await card(work);
    expect(c.rows.map((r) => [r.title, r.visibility])).toEqual([['Newest step', 'public'], ['Draft step', 'draft'], ['Followers step', 'followers']].slice(0, cfg.BUILDLOG_CARD.rows));
    expect(c.rows[0]!.thumb).toBeNull();
    expect(new Date(c.rows[0]!.at).getTime()).toBeGreaterThan(new Date(c.rows[1]!.at).getTime());
  });

  it('an edit moves a post up (same order as the Posts list)', async () => {
    const [old] = await db.select().from(t.posts).where(o.and(o.eq(t.posts.authorId, who.owner.id), o.eq(t.posts.body, 'Oldest step\nsecond line')));
    await db.update(t.posts).set({ editedAt: ago(1) }).where(o.eq(t.posts.id, old!.id));
    const c = await card(work);
    expect(c.rows[0]).toMatchObject({ id: old!.id, title: 'Oldest step' });
  });

  it('a hidden post still counts for its author, like the Posts list', async () => {
    const hidden = await post(who.owner.id, work, 'progress', 'Hidden by a moderator', 700, 'public', { hiddenAt: new Date() });
    await db.update(t.posts).set({ editedAt: new Date() }).where(o.eq(t.posts.id, hidden.id)); // 맨 위로 올려 카드 줄에 보이게
    const c = await card(work);
    expect(c.total).toBe(6);
    // 숨긴 글은 공개로 저장돼 있어도 '게시됨'으로 보이지 않게 hidden 표시를 함께 준다
    expect(c.rows.find((r) => r.title === 'Hidden by a moderator')).toMatchObject({ hidden: true, visibility: 'public' });
    expect(c.rows.filter((r) => r.title !== 'Hidden by a moderator').every((r) => r.hidden === false)).toBe(true);
  });

  it('the card total equals the Posts list that "See all" opens (project + type=progress)', async () => {
    const c = await card(work);
    const list = await load('studio-posts', '/studio/posts', {}, who.owner, { project: work, type: 'progress' });
    expect(list.data.list.length).toBe(c.total);
    expect(list.data.list.every((p: { kind: string; projectId: string }) => p.kind === 'progress' && p.projectId === work)).toBe(true);
  });

  it('someone else gets 404 for the work and never sees the owner’s card', async () => {
    expect(await load('studio-project', `/studio/projects/${work}`, { id: work }, who.other)).toMatchObject({ notFound: true });
  });

  it('the public Build Log query is unchanged: every public linked post regardless of kind, no drafts', async () => {
    const { postsForProject } = await import('../src/lib/queries/posts');
    const bodies = (await postsForProject(null, work)).map((p) => p.body);
    expect(bodies).toContain('A showcase');
    expect(bodies).toContain('Someone else linked this');
    expect(bodies).not.toContain('Draft step');
    expect(bodies).not.toContain('Private note');
  });
});
