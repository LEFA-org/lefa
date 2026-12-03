// 가져온 게시물이 프로젝트 안의 게시물(초안)이 된다: 게시물마다 글 하나, 제작 기록으로 합친 것은 글 하나, 끄면 사진만 (lefa_test DB)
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

  /** 묶음 하나: 완성(표지) · 중간(갤러리) · 마무리(제작 기록) 게시물 3개, 사진 1장씩 */
  const job = async (mode: 'project' | 'existing', postEach: boolean, targetProjectId: string | null = null) => {
    const [j] = await db.insert(t.importJobs).values({ userId: me, source: 'instagram', title: 'IG', status: 'ready', stats: { account: 'brickfox' } }).returning();
    const [g] = await db.insert(t.importGroups).values({ jobId: j!.id, title: 'Castle', mode, postEach, targetProjectId, position: 0 }).returning();
    const rows = [['a', 'Finished castle #medieval', D3, 'cover'], ['b', 'Walls going up', D2, 'gallery'], ['c', 'Day one', D1, 'build_log']] as const;
    for (const [i, [id, caption, takenAt, role]] of rows.entries()) {
      const m = await run.stashMedia(j!.id, png(40 + i + ++n));
      await db.insert(t.importItems).values({ jobId: j!.id, externalId: `ig:${id}:${j!.id}`, caption, takenAt, media: [m!], position: i, groupId: g!.id, role });
    }
    return { jobId: j!.id, groupId: g!.id };
  };
  const postsOf = async (projectId: string) => (await db.select().from(t.posts).where(o.eq(t.posts.projectId, projectId)).orderBy(o.asc(t.posts.createdAt)));

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-posts-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); run = await import('../src/lib/import/run'); ({ DEFAULT_PERMISSIONS } = t);
    const [u] = await db.insert(t.users).values({ email: `posts-${Date.now()}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: 'Poster' }); me = u!.id;
  });

  it('a new project gets one draft post per post, plus one for the build log entry; photos are shared with the gallery', async () => {
    const { jobId, groupId } = await job('project', true);
    await run.processImport(jobId);
    const [g] = await db.select().from(t.importGroups).where(o.eq(t.importGroups.id, groupId));
    const posts = await postsOf(g!.projectId!);
    expect(posts).toHaveLength(3);
    expect(posts.every((p) => p.kind === 'progress' && p.visibility === 'draft')).toBe(true);
    expect(new Set(posts.map((p) => p.body))).toEqual(new Set(['Finished castle #medieval', 'Walls going up', 'Day one']));
    // 원래 올린 날짜는 글마다 그 게시물의 것
    const byBody = new Map(posts.map((p) => [p.body, p]));
    expect(byBody.get('Walls going up')!.origin).toMatchObject({ provider: 'instagram', postedAt: D2.toISOString(), account: 'brickfox' });
    // 갤러리: 표지 · 갤러리 게시물의 사진 2장 + 제작 기록 사진(갤러리에도) 1장, 글의 사진은 갤러리와 같은 사진 기록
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

  it('turning it off leaves the photos in the gallery and only the build log entry as a post', async () => {
    const { jobId, groupId } = await job('project', false);
    await run.processImport(jobId);
    const [g] = await db.select().from(t.importGroups).where(o.eq(t.importGroups.id, groupId));
    const posts = await postsOf(g!.projectId!);
    expect(posts.map((p) => p.body)).toEqual(['Day one']);
    expect(await db.select().from(t.projectMedia).where(o.eq(t.projectMedia.projectId, g!.projectId!))).toHaveLength(3);
  });

  it('adding to an existing project adds the same posts to it, and leaves its other posts alone', async () => {
    const [p] = await db.insert(t.projects).values({ ownerId: me, slug: `castle-${Date.now()}`, title: 'Old castle', description: 'x', category: 'Castle', tags: [], status: 'draft', kind: 'showcase', permissions: DEFAULT_PERMISSIONS }).returning();
    const [old] = await db.insert(t.posts).values({ authorId: me, kind: 'progress', body: 'Earlier note', projectId: p!.id, visibility: 'draft' }).returning();
    const { jobId } = await job('existing', true, p!.id);
    await run.processImport(jobId);
    const posts = await postsOf(p!.id);
    expect(posts).toHaveLength(4);
    expect(posts.some((x) => x.id === old!.id && x.body === 'Earlier note')).toBe(true);
  });
});
