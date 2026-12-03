// 06-17 · 06-18 · 06-12: 기존 프로젝트에 합치기(한 번에, 실패하면 그대로) · 원래 출처와 날짜 · 묶기 저장 (lefa_test DB)
import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const png = (n: number) => Buffer.concat([PNG, Buffer.from([n])]);
const SEP2 = new Date('2023-09-02T10:00:00Z'), SEP18 = new Date('2023-09-18T10:00:00Z');

// 액션은 지금 로그인한 사람을 본다
const viewer = vi.hoisted(() => ({ id: '' }));
vi.mock('@api/lib/auth', () => ({ getViewer: async () => (viewer.id ? { id: viewer.id, email: 'x', handle: null, displayName: 'x', avatarKey: null, role: 'member' } : null) }));

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('import into an existing project', () => {
  let run: typeof import('../src/lib/import/run'); let actions: typeof import('../src/actions/imports');
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let storage: typeof import('../src/lib/storage'); let posts: typeof import('../src/lib/queries/posts');
  let me = '', other = ''; let n = 0;

  const user = async (name: string) => {
    const [u] = await db.insert(t.users).values({ email: `merge-${name}-${Date.now()}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: name });
    return u!.id;
  };
  /** 공개된 프로젝트 — 사진 photos장, 표지 · 설명이 있다 */
  const project = async (ownerId: string, photos: number) => {
    const ids: string[] = [];
    for (let i = 0; i < photos; i++) ids.push((await db.insert(t.media).values({ ownerId, kind: 'image', storageKey: `media/${ownerId}/seed-${++n}.png`, mime: 'image/png', bytes: 1 }).returning())[0]!.id);
    const [p] = await db.insert(t.projects).values({ ownerId, slug: `alpine-${++n}`, title: 'Alpine Line', description: 'Keep me as I am', category: 'Vehicles', tags: ['train'], status: 'published', coverMediaId: ids[0] ?? null, permissions: t.DEFAULT_PERMISSIONS }).returning();
    if (ids.length) await db.insert(t.projectMedia).values(ids.map((mediaId, position) => ({ projectId: p!.id, mediaId, position })));
    return p!;
  };
  /** 기존 프로젝트로 가는 묶음 하나: 갤러리 게시물 2개(사진 1장씩) + 제작 기록 1개 */
  const mergeJob = async (targetProjectId: string) => {
    const [j] = await db.insert(t.importJobs).values({ userId: me, source: 'instagram', title: 'IG', status: 'ready', stats: { account: 'brickfox' } }).returning();
    const [g] = await db.insert(t.importGroups).values({ jobId: j!.id, title: 'Add to project', mode: 'existing', targetProjectId, position: 0 }).returning();
    const rows = [['ig:1', 'Gatehouse walls', SEP2, 'gallery'], ['ig:2', 'The keep is up', SEP18, 'build_log'], ['ig:3', 'Towers', SEP18, 'gallery']] as const;
    for (const [i, [externalId, caption, takenAt, role]] of rows.entries()) {
      const m = await run.stashMedia(j!.id, png(10 + i + n));
      await db.insert(t.importItems).values({ jobId: j!.id, externalId: `${externalId}:${j!.id}`, caption, takenAt, media: [m!], position: i, groupId: g!.id, role });
    }
    return { jobId: j!.id, groupId: g!.id };
  };
  const count = async (table: typeof t.projectMedia | typeof t.projectSources, projectId: string) => (await db.select().from(table).where(o.eq(table.projectId, projectId))).length;

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-merge-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db'));
    run = await import('../src/lib/import/run'); actions = await import('../src/actions/imports'); storage = await import('../src/lib/storage'); posts = await import('../src/lib/queries/posts');
    me = await user('Merger'); other = await user('Someone else');
    viewer.id = me;
  });

  it('adds photos, a build log draft and the source in one go, and leaves the project itself alone', async () => {
    const p = await project(me, 3);
    const { jobId, groupId } = await mergeJob(p.id);
    await run.processImport(jobId);
    expect((await db.select().from(t.importGroups).where(o.eq(t.importGroups.id, groupId)))[0]).toMatchObject({ status: 'done', projectId: p.id });
    const [after] = await db.select().from(t.projects).where(o.eq(t.projects.id, p.id));
    // 제목 · 설명 · 분류 · 태그 · 표지 · 공개 상태는 그대로
    expect(after).toMatchObject({ title: 'Alpine Line', description: 'Keep me as I am', category: 'Vehicles', tags: ['train'], status: 'published', coverMediaId: p.coverMediaId });
    expect(await count(t.projectMedia, p.id)).toBe(6); // 3 + 갤러리 2 + 제작 기록 게시물의 사진 1 (기본으로 갤러리에도)
    // 새 사진은 원래 출처를 안다
    const added = await db.select({ origin: t.media.origin }).from(t.projectMedia).innerJoin(t.media, o.eq(t.media.id, t.projectMedia.mediaId)).where(o.and(o.eq(t.projectMedia.projectId, p.id), o.gte(t.projectMedia.position, 3))).orderBy(t.projectMedia.position);
    expect(added.map((m) => m.origin?.postedAt)).toEqual([SEP2.toISOString(), SEP18.toISOString(), SEP18.toISOString()]);
    // 제작 기록 = 초안 글, 원래 날짜는 origin에만
    const [log] = await db.select().from(t.posts).where(o.eq(t.posts.projectId, p.id));
    expect(log).toMatchObject({ kind: 'progress', visibility: 'public', body: 'The keep is up' });
    expect(log!.origin).toMatchObject({ provider: 'instagram', postedAt: SEP18.toISOString(), account: 'brickfox' });
    expect(Date.now() - log!.createdAt.getTime()).toBeLessThan(60_000);
    const [src] = await db.select().from(t.projectSources).where(o.eq(t.projectSources.projectId, p.id));
    expect(src).toMatchObject({ provider: 'instagram', label: '@brickfox', url: 'https://www.instagram.com/brickfox/' });
    expect((await db.select().from(t.importItems).where(o.eq(t.importItems.jobId, jobId))).every((i) => i.status === 'imported')).toBe(true);
  });

  it('turns every post a group marks as a build log into one build log entry; its photos also go to the gallery unless the post says otherwise, sharing one media record', async () => {
    for (const mode of ['existing', 'project'] as const) for (const also of [true, false]) {
      const p = mode === 'existing' ? await project(me, 2) : null;
      const [j] = await db.insert(t.importJobs).values({ userId: me, source: 'instagram', title: 'IG', status: 'ready', stats: { account: 'brickfox' } }).returning();
      const [g] = await db.insert(t.importGroups).values({ jobId: j!.id, title: 'Castle', mode, targetProjectId: p?.id ?? null, position: 0 }).returning();
      const rows = [['ig:a', 'Day one', SEP2, mode === 'project' ? 'cover' : 'build_log'], ['ig:b', 'Day two', SEP18, 'build_log'], ['ig:c', 'Day three', SEP18, 'build_log']] as const;
      for (const [i, [externalId, caption, takenAt, role]] of rows.entries()) {
        const m = await run.stashMedia(j!.id, png(40 + i + n));
        await db.insert(t.importItems).values({ jobId: j!.id, externalId: `${externalId}:${j!.id}`, caption, takenAt, media: [m!], position: i, groupId: g!.id, role, alsoGallery: also });
      }
      await run.processImport(j!.id);
      const [done] = await db.select().from(t.importGroups).where(o.eq(t.importGroups.id, g!.id));
      expect(done).toMatchObject({ status: 'done' });
      const projectId = p?.id ?? done!.projectId!;
      const logs = await db.select().from(t.posts).where(o.eq(t.posts.projectId, projectId));
      expect(logs).toHaveLength(1); // 게시물마다 하나씩이 아니라 묶음마다 하나
      expect(logs[0]).toMatchObject({ kind: 'progress', visibility: 'public', body: mode === 'project' ? 'Day two\n\nDay three' : 'Day one\n\nDay two\n\nDay three' });
      expect(logs[0]!.origin).toMatchObject({ postedAt: SEP18.toISOString() }); // 가장 늦은 게시물의 날짜
      const postPhotos = await db.select().from(t.postMedia).where(o.eq(t.postMedia.postId, logs[0]!.id));
      const logN = mode === 'project' ? 2 : 3;
      expect(postPhotos).toHaveLength(logN);
      const gallery = await db.select().from(t.projectMedia).where(o.eq(t.projectMedia.projectId, projectId));
      // 갤러리: 원래 있던 사진 + (project 묶음은 표지 게시물 1장) + 제작 기록 사진은 "갤러리에도"일 때만
      expect(gallery).toHaveLength((mode === 'project' ? 1 : 2) + (also ? logN : 0));
      // 같은 사진 기록을 글과 갤러리가 함께 쓴다 (파일을 두 번 저장하지 않는다)
      const shared = gallery.filter((m) => postPhotos.some((x) => x.mediaId === m.mediaId));
      expect(shared).toHaveLength(also ? logN : 0);
      // 표지는 제작 기록 사진이 저절로 되지 않는다
      if (mode === 'project') {
        const [made] = await db.select().from(t.projects).where(o.eq(t.projects.id, projectId));
        expect(postPhotos.some((x) => x.mediaId === made!.coverMediaId)).toBe(false);
      }
      const its = await db.select().from(t.importItems).where(o.eq(t.importItems.jobId, j!.id));
      expect(its.every((i) => i.status === 'imported')).toBe(true);
      expect(new Set(its.filter((i) => i.role === 'build_log').map((i) => i.postId))).toEqual(new Set([logs[0]!.id]));
    }
  });

  it('a post that is the cover can also go into the build log entry, and stays the cover', async () => {
    const [j] = await db.insert(t.importJobs).values({ userId: me, source: 'instagram', title: 'IG', status: 'ready', stats: { account: 'brickfox' } }).returning();
    const [g] = await db.insert(t.importGroups).values({ jobId: j!.id, title: 'Castle', mode: 'project', position: 0 }).returning();
    const rows = [['ig:a', 'Finished castle', SEP2, 'cover', true, true], ['ig:b', 'Just a photo', SEP2, 'gallery', true, false], ['ig:c', 'Day three', SEP18, 'build_log', false, false]] as const;
    for (const [i, [externalId, caption, takenAt, role, alsoGallery, alsoBuildLog]] of rows.entries()) {
      const m = await run.stashMedia(j!.id, png(70 + i + n));
      await db.insert(t.importItems).values({ jobId: j!.id, externalId: `${externalId}:${j!.id}`, caption, takenAt, media: [m!], position: i, groupId: g!.id, role, alsoGallery, alsoBuildLog });
    }
    await run.processImport(j!.id);
    const [done] = await db.select().from(t.importGroups).where(o.eq(t.importGroups.id, g!.id));
    expect(done).toMatchObject({ status: 'done' });
    const projectId = done!.projectId!;
    const logs = await db.select().from(t.posts).where(o.eq(t.posts.projectId, projectId));
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ kind: 'progress', body: 'Finished castle\n\nDay three' }); // 표지 게시물도 제작 기록 글에
    const postPhotos = await db.select().from(t.postMedia).where(o.eq(t.postMedia.postId, logs[0]!.id));
    expect(postPhotos).toHaveLength(2);
    const gallery = await db.select().from(t.projectMedia).where(o.eq(t.projectMedia.projectId, projectId));
    expect(gallery).toHaveLength(2); // 표지 게시물 + 갤러리 게시물 (제작 기록만인 게시물은 갤러리에 안 들어간다)
    const [made] = await db.select().from(t.projects).where(o.eq(t.projects.id, projectId));
    expect(postPhotos.some((x) => x.mediaId === made!.coverMediaId)).toBe(true); // 표지는 그대로 그 게시물의 사진이고 글과 같은 사진 기록을 쓴다
    expect(gallery.some((x) => x.mediaId === made!.coverMediaId)).toBe(true);
    const its = await db.select().from(t.importItems).where(o.eq(t.importItems.jobId, j!.id));
    expect(its.every((i) => i.status === 'imported')).toBe(true);
    expect(its.find((i) => i.role === 'gallery')!.postId).toBeNull();
  });

  it('adds nothing when the project runs out of room, and removes the copies it made', async () => {
    const p = await project(me, 99);
    const { jobId, groupId } = await mergeJob(p.id);
    const mediaBefore = (await db.select().from(t.media).where(o.eq(t.media.ownerId, me))).length;
    const dirBefore = storage.storagePath(`media/${me}`); const copiesBefore = existsSync(dirBefore) ? readdirSync(dirBefore).filter((f) => !f.startsWith('seed-')) : [];
    await run.processImport(jobId);
    const [g] = await db.select().from(t.importGroups).where(o.eq(t.importGroups.id, groupId));
    expect(g).toMatchObject({ status: 'failed' }); expect(g!.error).toMatch(/room for 1 more photo/);
    expect(await count(t.projectMedia, p.id)).toBe(99);
    expect(await count(t.projectSources, p.id)).toBe(0);
    expect(await db.select().from(t.posts).where(o.eq(t.posts.projectId, p.id))).toHaveLength(0);
    expect((await db.select().from(t.media).where(o.eq(t.media.ownerId, me))).length).toBe(mediaBefore);
    expect((await db.select().from(t.importItems).where(o.eq(t.importItems.jobId, jobId))).every((i) => i.status === 'ok')).toBe(true);
    const dir = storage.storagePath(`media/${me}`);
    expect(existsSync(dir) ? readdirSync(dir).filter((f) => !f.startsWith('seed-')) : []).toEqual(copiesBefore);
    expect((await db.select().from(t.importJobs).where(o.eq(t.importJobs.id, jobId)))[0]!.status).toBe('failed');
  });

  it('won’t add to someone else’s project, even if the group points there', async () => {
    const theirs = await project(other, 1);
    const { jobId, groupId } = await mergeJob(theirs.id);
    await run.processImport(jobId);
    const [g] = await db.select().from(t.importGroups).where(o.eq(t.importGroups.id, groupId));
    expect(g!.status).toBe('failed'); expect(g!.error).toMatch(/belongs to someone else/);
    expect(await count(t.projectMedia, theirs.id)).toBe(1);
  });

  it('checks the room before starting (createDrafts)', async () => {
    const p = await project(me, 99);
    const { jobId } = await mergeJob(p.id);
    await db.update(t.importItems).set({ selected: true }).where(o.eq(t.importItems.jobId, jobId));
    const r = await actions.createDrafts(jobId, [], true);
    expect(r?.error).toMatch(/“Alpine Line” has room for 1 more photo, and this adds 3/);
    expect((await db.select().from(t.importJobs).where(o.eq(t.importJobs.id, jobId)))[0]!.status).toBe('ready'); // 시작하지 않았다
  });

  it('lists imported build log posts by the date they were first posted', async () => {
    const p = await project(me, 0);
    const [fresh] = await db.insert(t.posts).values({ authorId: me, kind: 'progress', body: 'Posted on Lefa', projectId: p.id, visibility: 'public', createdAt: new Date('2026-10-30T00:00:00Z') }).returning();
    const { jobId } = await mergeJob(p.id);
    await run.processImport(jobId);
    await db.update(t.posts).set({ visibility: 'public' }).where(o.eq(t.posts.projectId, p.id));
    const list = await posts.postsForProject(me, p.id);
    expect(list.map((x) => x.id)[0]).toBe(fresh!.id); // 새로 올린 것 → 가져온 2023년 글
    expect(list[1]!.origin).toMatchObject({ provider: 'instagram', postedAt: SEP18.toISOString(), account: 'brickfox' });
    expect(list[0]!.origin).toBeNull();
  });

  describe('saveOrganization (06-12)', () => {
    const job = async () => {
      const [j] = await db.insert(t.importJobs).values({ userId: me, source: 'files', title: 'Files', status: 'ready' }).returning();
      const ids: string[] = [];
      for (let i = 0; i < 4; i++) ids.push((await db.insert(t.importItems).values({ jobId: j!.id, externalId: `file:${j!.id}:${i}`, caption: `p${i}`, position: i, selected: true }).returning())[0]!.id);
      return { jobId: j!.id, ids };
    };
    const items = async (jobId: string) => db.select().from(t.importItems).where(o.eq(t.importItems.jobId, jobId)).orderBy(t.importItems.position);

    it('saves groups, roles and exclusions, and moves on to review', async () => {
      const { jobId, ids } = await job();
      const g1 = crypto.randomUUID(), g2 = crypto.randomUUID();
      const r = await actions.saveOrganization(jobId, [
        { id: g1, title: '  Castle  ', mode: 'project', targetProjectId: null, coverKey: null, items: [{ id: ids[0]!, role: 'post' }, { id: ids[1]!, role: 'build_log' }] },
        { id: g2, title: '', mode: 'post', targetProjectId: null, coverKey: null, items: [{ id: ids[2]! , role: 'gallery' }] },
        { id: crypto.randomUUID(), title: 'Empty', mode: 'project', targetProjectId: null, coverKey: null, items: [] },
      ], [ids[3]!]);
      expect(r).toEqual({ ok: true });
      const gs = await db.select().from(t.importGroups).where(o.eq(t.importGroups.jobId, jobId)).orderBy(t.importGroups.position);
      expect(gs.map((g) => [g.id, g.title, g.mode])).toEqual([[g1, 'Castle', 'project'], [g2, 'Untitled creation', 'post']]); // 빈 묶음은 버린다
      expect((await items(jobId)).map((i) => [i.groupId, i.role, i.selected])).toEqual([[g1, 'post', true], [g1, 'build_log', true], [g2, 'gallery', true], [null, 'gallery', false]]);
      expect((await db.select().from(t.importJobs).where(o.eq(t.importJobs.id, jobId)))[0]!.step).toBe('review');
    });

    it('saves the chosen cover as the group’s coverKey, not as an item role', async () => {
      const { jobId, ids } = await job();
      const g = crypto.randomUUID();
      await actions.saveOrganization(jobId, [{ id: g, title: 'Castle', mode: 'project', targetProjectId: null, coverKey: 'media/imports/x/cover.png', items: [{ id: ids[0]!, role: 'post' }, { id: ids[1]!, role: 'gallery' }] }], []);
      const [row] = await db.select().from(t.importGroups).where(o.eq(t.importGroups.id, g));
      expect(row!.coverKey).toBe('media/imports/x/cover.png');
      expect((await items(jobId)).slice(0, 2).map((i) => i.role)).toEqual(['post', 'gallery']);
    });

    it('auto-grouping makes Post items (Gallery for local photos), keeps build logs, and stores the suggested cover as coverKey', async () => {
      for (const [source, role] of [['instagram', 'post'], ['files', 'gallery']] as const) {
        const [j] = await db.insert(t.importJobs).values({ userId: me, source, title: 'Auto', status: 'ready' }).returning();
        const at = (d: number) => new Date(Date.UTC(2023, 8, d, 10));
        const rows = [['Castle WIP the keep is up #castle', 1], ['Castle finished #castle', 2]] as const;
        const ids: string[] = []; const keys: string[] = [];
        for (const [i, [caption, d]] of rows.entries()) {
          const m = { key: `media/imports/${j!.id}/${i}.png`, mime: 'image/png', width: 1, height: 1, bytes: 1 };
          keys.push(m.key);
          ids.push((await db.insert(t.importItems).values({ jobId: j!.id, externalId: `${source}:${j!.id}:${i}`, caption, takenAt: at(d), media: [m], position: i, selected: true }).returning())[0]!.id);
        }
        await actions.saveSelection(j!.id, ids);
        const [g] = await db.select().from(t.importGroups).where(o.eq(t.importGroups.jobId, j!.id));
        const its = await items(j!.id);
        expect(its.map((i) => i.role)).toEqual(['build_log', role]); // 앞의 WIP 글은 제작 기록, 나머지는 Post (로컬 사진은 Gallery) — 'cover' 역할은 만들지 않는다
        expect(g!.coverKey).toBe(keys[1]); // 가장 늦은 글이 표지
      }
    });

    it('keeps a group that was already created when saving again', async () => {
      const { jobId, ids } = await job();
      const done = crypto.randomUUID();
      await db.insert(t.importGroups).values({ id: done, jobId, title: 'Made already', position: 0, status: 'done' });
      await db.update(t.importItems).set({ groupId: done }).where(o.eq(t.importItems.id, ids[0]!));
      await actions.saveOrganization(jobId, [{ id: done, title: 'Renamed', mode: 'project', targetProjectId: null, coverKey: null, items: [{ id: ids[0]!, role: 'post' }] },
        { id: crypto.randomUUID(), title: 'New', mode: 'project', targetProjectId: null, coverKey: null, items: [{ id: ids[1]!, role: 'gallery' }] }], []);
      const [kept] = await db.select().from(t.importGroups).where(o.eq(t.importGroups.id, done));
      expect(kept).toMatchObject({ title: 'Made already', status: 'done' });
    });

    it('refuses an empty organization and a project that isn’t mine', async () => {
      const { jobId, ids } = await job();
      expect(await actions.saveOrganization(jobId, [], [])).toEqual({ error: 'Make at least one group.' });
      const theirs = await project(other, 0);
      expect(await actions.saveOrganization(jobId, [{ id: crypto.randomUUID(), title: 'x', mode: 'existing', targetProjectId: theirs.id, coverKey: null, items: [{ id: ids[0]!, role: 'gallery' }] }], []))
        .toEqual({ error: 'Pick one of your projects to add to.' });
      expect(await db.select().from(t.importGroups).where(o.eq(t.importGroups.jobId, jobId))).toHaveLength(0); // 아무것도 바꾸지 않았다
    });

    it('ignores posts from another import and someone else’s import', async () => {
      const a = await job(), b = await job();
      const g = crypto.randomUUID();
      await actions.saveOrganization(a.jobId, [{ id: g, title: 'Mix', mode: 'project', targetProjectId: null, coverKey: null, items: [{ id: a.ids[0]!, role: 'cover' }, { id: b.ids[0]!, role: 'gallery' }] }], []);
      expect((await items(b.jobId))[0]!.groupId).toBeNull();
      viewer.id = other;
      try { expect(await actions.saveOrganization(a.jobId, [{ id: g, title: 'x', mode: 'project', targetProjectId: null, coverKey: null, items: [{ id: a.ids[1]!, role: 'cover' }] }], [])).toEqual({ error: 'This import was deleted, or it isn’t yours. Start a new import.' }); }
      finally { viewer.id = me; }
    });
  });
});
