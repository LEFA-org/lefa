// 역할이 Post인 항목은 프로젝트 안의 게시물(초안)이 된다: 항목마다 글 하나, 제작 기록으로 합친 것은 글 하나, Gallery는 사진만. 표지는 묶음의 coverKey가 정한다 (lefa_test DB)
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const png = (n: number) => Buffer.concat([PNG, Buffer.from([n])]);
const D1 = new Date('2023-09-02T10:00:00Z'), D2 = new Date('2023-09-10T10:00:00Z'), D3 = new Date('2023-09-18T10:00:00Z');

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('imported posts become posts of the project', () => {
  let run: typeof import('../src/lib/import/run'); let DEFAULT_PERMISSIONS: (typeof import('@lefa/db'))['DEFAULT_PERMISSIONS'];
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let me = ''; let n = 0;

  type Role = 'post' | 'gallery' | 'build_log' | 'cover';
  /** 묶음 하나: 완성 · 중간 · 처음(가장 일찍) 게시물 3개, 사진 1장씩. 역할은 a b c 차례로 (기본: Post · Post · 제작 기록), coverIndex로 표지를 고른다 */
  const job = async (mode: 'project' | 'existing', roles: [Role, Role, Role] = ['post', 'post', 'build_log'], targetProjectId: string | null = null, coverIndex?: number, source: 'instagram' | 'files' = 'instagram') => {
    const [j] = await db.insert(t.importJobs).values({ userId: me, source, title: 'IG', status: 'ready', stats: { account: 'brickfox' } }).returning();
    const [g] = await db.insert(t.importGroups).values({ jobId: j!.id, title: 'Castle', mode, targetProjectId, position: 0 }).returning();
    const rows = [['a', 'Finished castle #medieval', D3, roles[0]], ['b', 'Walls going up', D2, roles[1]], ['c', 'Day one', D1, roles[2]]] as const;
    const keys: string[] = [];
    for (const [i, [id, caption, takenAt, role]] of rows.entries()) {
      const m = await run.stashMedia(j!.id, png(40 + i + ++n));
      keys.push(m!.key);
      await db.insert(t.importItems).values({ jobId: j!.id, externalId: `ig:${id}:${j!.id}`, caption, takenAt, media: [m!], position: i, groupId: g!.id, role });
    }
    if (coverIndex !== undefined) await db.update(t.importGroups).set({ coverKey: keys[coverIndex]! }).where(o.eq(t.importGroups.id, g!.id));
    return { jobId: j!.id, groupId: g!.id };
  };
  const postsOf = async (projectId: string) => (await db.select().from(t.posts).where(o.eq(t.posts.projectId, projectId)).orderBy(o.asc(t.posts.createdAt)));

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-posts-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); run = await import('../src/lib/import/run'); ({ DEFAULT_PERMISSIONS } = t);
    const [u] = await db.insert(t.users).values({ email: `posts-${Date.now()}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: 'Poster' }); me = u!.id;
  });

  it('posts imported from your files stay drafts, and an Instagram post hides its project card until the project is published', async () => {
    const files = await job('project', ['post', 'post', 'build_log'], null, undefined, 'files');
    await run.processImport(files.jobId);
    const [fg] = await db.select().from(t.importGroups).where(o.eq(t.importGroups.id, files.groupId));
    expect((await postsOf(fg!.projectId!)).every((p) => p.visibility === 'draft')).toBe(true);
    const { jobId, groupId } = await job('project');
    await run.processImport(jobId);
    const [g] = await db.select().from(t.importGroups).where(o.eq(t.importGroups.id, groupId));
    const [post] = await postsOf(g!.projectId!);
    const { postById } = await import('../src/lib/queries/posts');
    expect((await postById(null, post!.id))?.project).toBeNull(); // 프로젝트가 아직 초안이라 남에게는 카드도 링크도 없다
    await db.update(t.projects).set({ status: 'published' }).where(o.eq(t.projects.id, g!.projectId!));
    expect((await postById(null, post!.id))?.project).toMatchObject({ id: g!.projectId });
  });

  it('a new project gets one post per Post item, plus one for the build log entry — public, since they come from Instagram; photos are shared with the gallery', async () => {
    const { jobId, groupId } = await job('project');
    await run.processImport(jobId);
    const [g] = await db.select().from(t.importGroups).where(o.eq(t.importGroups.id, groupId));
    const posts = await postsOf(g!.projectId!);
    expect(posts).toHaveLength(3);
    expect(posts.every((p) => p.kind === 'progress' && p.visibility === 'public')).toBe(true);
    expect(new Set(posts.map((p) => p.body))).toEqual(new Set(['Finished castle #medieval', 'Walls going up', 'Day one']));
    // 원래 올린 날짜는 글마다 그 게시물의 것
    const byBody = new Map(posts.map((p) => [p.body, p]));
    expect(byBody.get('Walls going up')!.origin).toMatchObject({ provider: 'instagram', postedAt: D2.toISOString(), account: 'brickfox' });
    // 갤러리: Post 항목의 사진 2장 + 제작 기록 사진(갤러리에도) 1장, 글의 사진은 갤러리와 같은 사진 기록
    const gallery = await db.select().from(t.projectMedia).where(o.eq(t.projectMedia.projectId, g!.projectId!));
    expect(gallery).toHaveLength(3);
    const galleryIds = new Set(gallery.map((m) => m.mediaId));
    for (const p of posts) { const pm = await db.select().from(t.postMedia).where(o.eq(t.postMedia.postId, p.id)); expect(pm).toHaveLength(1); expect(galleryIds.has(pm[0]!.mediaId)).toBe(true); }
    // 가져온 항목은 자기 글을 가리킨다
    const items = await db.select().from(t.importItems).where(o.eq(t.importItems.jobId, jobId));
    expect(items.every((i) => i.status === 'imported' && i.postId)).toBe(true);
    // 다시 돌려도 글이 늘지 않는다
    await run.processImport(jobId);
    expect(await postsOf(g!.projectId!)).toHaveLength(3);
  });

  it('Gallery items leave their photos in the gallery without a post; only the build log entry is a post', async () => {
    const { jobId, groupId } = await job('project', ['gallery', 'gallery', 'build_log']);
    await run.processImport(jobId);
    const [g] = await db.select().from(t.importGroups).where(o.eq(t.importGroups.id, groupId));
    const posts = await postsOf(g!.projectId!);
    expect(posts.map((p) => p.body)).toEqual(['Day one']);
    expect(await db.select().from(t.projectMedia).where(o.eq(t.projectMedia.projectId, g!.projectId!))).toHaveLength(3);
  });

  it('adding to an existing project adds the same posts to it, and leaves its other posts alone', async () => {
    const [p] = await db.insert(t.projects).values({ ownerId: me, slug: `castle-${Date.now()}`, title: 'Old castle', description: 'x', category: 'Castle', tags: [], status: 'draft', kind: 'showcase', permissions: DEFAULT_PERMISSIONS }).returning();
    const [old] = await db.insert(t.posts).values({ authorId: me, kind: 'progress', body: 'Earlier note', projectId: p!.id, visibility: 'draft' }).returning();
    const { jobId } = await job('existing', ['post', 'post', 'build_log'], p!.id);
    await run.processImport(jobId);
    const posts = await postsOf(p!.id);
    expect(posts).toHaveLength(4);
    expect(posts.some((x) => x.id === old!.id && x.body === 'Earlier note')).toBe(true);
  });

  it('only Post items become posts — a mix of Post and Gallery makes exactly the Post ones', async () => {
    const { jobId, groupId } = await job('project', ['gallery', 'post', 'gallery']);
    await run.processImport(jobId);
    const [g] = await db.select().from(t.importGroups).where(o.eq(t.importGroups.id, groupId));
    expect((await postsOf(g!.projectId!)).map((p) => p.body)).toEqual(['Walls going up']);
    const items = await db.select().from(t.importItems).where(o.eq(t.importItems.jobId, jobId));
    expect(items.filter((i) => i.postId).map((i) => i.role)).toEqual(['post']);
    expect(await db.select().from(t.projectMedia).where(o.eq(t.projectMedia.projectId, g!.projectId!))).toHaveLength(3);
  });

  /** 프로젝트 표지 사진이 어느 항목의 것인가 — 사진 기록에 남은 원래 올린 날짜로 (a = D3, b = D2, c = D1) */
  const coverPostedAt = async (groupId: string) => {
    const [g] = await db.select().from(t.importGroups).where(o.eq(t.importGroups.id, groupId));
    const [p] = await db.select().from(t.projects).where(o.eq(t.projects.id, g!.projectId!));
    const [m] = await db.select().from(t.media).where(o.eq(t.media.id, p!.coverMediaId!));
    return m!.origin?.postedAt;
  };

  it('the group’s coverKey decides the project cover; without one the latest non-build-log item is the cover', async () => {
    const picked = await job('project', ['gallery', 'post', 'gallery'], null, 1); // b를 골랐다 (a가 가장 늦은데도)
    await run.processImport(picked.jobId);
    expect(await coverPostedAt(picked.groupId)).toBe(D2.toISOString());
    const none = await job('project', ['post', 'gallery', 'build_log']); // 고른 것 없음: 제작 기록(c)이 아닌 가장 늦은 a
    await run.processImport(none.jobId);
    expect(await coverPostedAt(none.groupId)).toBe(D3.toISOString());
  });

  it('legacy cover items still work: the cover is that item, and it makes no post', async () => {
    const { jobId, groupId } = await job('project', ['gallery', 'cover', 'gallery']);
    await run.processImport(jobId);
    const [g] = await db.select().from(t.importGroups).where(o.eq(t.importGroups.id, groupId));
    expect(await postsOf(g!.projectId!)).toHaveLength(0);
    expect(await coverPostedAt(groupId)).toBe(D2.toISOString());
  });
});
