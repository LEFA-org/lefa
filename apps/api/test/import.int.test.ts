// 외부 가져오기 통합 테스트 — lefa_test DB: 가짜 Instagram 압축 → 수집 → 묶기 → 초안 만들기 → 두 번째 가져오기는 중복
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';

// 1×1 PNG — 사진 셋이 서로 다른 바이트가 되게 끝에 한 바이트씩 붙인다 (PNG 디코딩에는 영향 없다)
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const png = (n: number) => Buffer.concat([PNG, Buffer.from([n])]);
const T1 = Date.UTC(2026, 10, 20) / 1000, T2 = Date.UTC(2026, 10, 24) / 1000, T3 = Date.UTC(2026, 10, 18) / 1000;

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('external import: Instagram archive → project drafts', () => {
  let run: typeof import('../src/lib/import/run'); let grp: typeof import('../src/lib/import/group');
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let storagePath: (k: string) => string;
  let userId = ''; const key = 'imports/test/archive-1.zip';

  const newJob = async () => {
    const [j] = await db.insert(t.importJobs).values({ userId, source: 'instagram', title: 'Instagram archive', stats: { archives: [key] } }).returning();
    return j!.id;
  };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-import-'));
    o = await import('drizzle-orm');
    t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); run = await import('../src/lib/import/run'); grp = await import('../src/lib/import/group');
    ({ storagePath } = await import('../src/lib/storage'));
    const stamp = Date.now();
    const [u] = await db.insert(t.users).values({ email: `importer-${stamp}@t.local`, passwordHash: 'x' }).returning();
    userId = u!.id;
    await db.insert(t.profiles).values({ userId, displayName: 'Importer' });
    const posts = [
      { title: 'Castle WIP: the keep is up #medievalcastle #castlemoc #lego', creation_timestamp: T1, media: [{ uri: 'media/posts/202611/wip.jpg' }] },
      { title: 'Medieval Castle finished!\n#medievalcastle #castlemoc', creation_timestamp: T2, media: [{ uri: 'media/posts/202611/a.jpg' }, { uri: 'media/posts/202611/b.jpg' }] },
      { media: [{ uri: 'media/posts/202611/street.jpg', creation_timestamp: T3, title: 'Japanese street corner #japanesestreet' }] },
    ];
    const zip = zipSync({
      'ig/your_instagram_activity/media/posts_1.json': strToU8(JSON.stringify(posts)),
      'ig/personal_information/personal_information/personal_information.json': strToU8(JSON.stringify({ profile_user: [{ string_map_data: { Username: { value: 'brickfox' } } }] })),
      'ig/media/posts/202611/wip.jpg': png(1), 'ig/media/posts/202611/a.jpg': png(2), 'ig/media/posts/202611/b.jpg': png(3), 'ig/media/posts/202611/street.jpg': png(4),
    });
    const path = storagePath(key); mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, zip);
  });

  it('collects posts, groups them and creates drafts with sources and a notification', async () => {
    const jobId = await newJob();
    await run.fetchImport(jobId);
    const [job] = await db.select().from(t.importJobs).where(o.eq(t.importJobs.id, jobId));
    expect(job!.status).toBe('ready');
    expect(job!.stats).toMatchObject({ found: 3, account: 'brickfox', duplicates: 0 });
    const items = await db.select().from(t.importItems).where(o.eq(t.importItems.jobId, jobId)).orderBy(t.importItems.position);
    // 올린 날짜 순: 거리(11/18) · WIP(11/20) · 완성(11/24)
    expect(items.map((i) => [i.caption.slice(0, 6), i.media.length, i.selected, i.status])).toEqual([['Japane', 1, true, 'ok'], ['Castle', 1, true, 'ok'], ['Mediev', 2, true, 'ok']]);

    // 자동 묶기 그대로: 성 2개 게시물 한 묶음, 거리 하나
    const sug = grp.suggestGroups(items.map((i) => ({ id: i.id, caption: i.caption, takenAt: i.takenAt })));
    expect(sug.map((g) => g.items.length).sort()).toEqual([1, 2]);
    for (const [position, g] of sug.entries()) {
      const cover = items.find((i) => i.id === g.items.find((x) => x.role === 'cover')!.id)!;
      const [row] = await db.insert(t.importGroups).values({ jobId, title: g.title, category: g.category, tags: g.tags, position, coverKey: cover.media[0]!.key }).returning();
      for (const it of g.items) await db.update(t.importItems).set({ groupId: row!.id, role: it.role }).where(o.eq(t.importItems.id, it.id));
    }
    await run.processImport(jobId);

    const [done] = await db.select().from(t.importJobs).where(o.eq(t.importJobs.id, jobId));
    expect(done!.status).toBe('complete');
    expect(done!.stats).toMatchObject({ projects: 2, posts: 3, images: 4, failed: 0 });
    const projects = await db.select().from(t.projects).where(o.eq(t.projects.ownerId, userId));
    expect(projects.map((p) => p.status)).toEqual(['draft', 'draft']);
    const castle = projects.find((p) => p.title === 'Medieval Castle finished!')!;
    expect(castle.category).toBe('Castle');
    expect(castle.tags).toEqual(['medievalcastle', 'castlemoc']);
    expect(castle.coverMediaId).toBeTruthy();
    // 갤러리 = 완성 게시물 사진 2장 + WIP 사진 (제작 기록 게시물은 기본으로 사진이 갤러리에도 들어간다), WIP는 제작 기록 게시물로. 원래 날짜는 origin에만, 만든 날짜는 가져온 때 (06-18)
    expect(await db.select().from(t.projectMedia).where(o.eq(t.projectMedia.projectId, castle.id))).toHaveLength(3);
    const log = await db.select().from(t.posts).where(o.eq(t.posts.projectId, castle.id));
    expect(log.map((p) => [p.kind, p.visibility])).toEqual([['progress', 'public']]);
    expect(log[0]!.origin).toMatchObject({ provider: 'instagram', postedAt: new Date(T1 * 1000).toISOString(), account: 'brickfox' });
    expect(Date.now() - log[0]!.createdAt.getTime()).toBeLessThan(60_000);
    expect(await db.select().from(t.postMedia).where(o.eq(t.postMedia.postId, log[0]!.id))).toHaveLength(1);
    const [src] = await db.select().from(t.projectSources).where(o.eq(t.projectSources.projectId, castle.id));
    expect(src).toMatchObject({ provider: 'instagram', label: '@brickfox', url: 'https://www.instagram.com/brickfox/' });
    expect(src!.sharedAt!.getTime()).toBe(T1 * 1000);
    const [n] = await db.select().from(t.notifications).where(o.eq(t.notifications.userId, userId));
    expect(n).toMatchObject({ kind: 'import_done', data: { jobId, projects: 2, posts: 3, failed: 0, publicPosts: 3 } });
    // 알림 목록이 새 종류를 그린다 (Lefa가 보낸 것, 결과 화면으로)
    const { notificationList } = await import('../src/lib/queries/notifications');
    const [item] = await notificationList(userId);
    expect(item).toMatchObject({ actor: null, href: `/studio/import/${jobId}/complete`, action: { label: 'View drafts' } });
  });

  it('marks posts imported before as duplicates and leaves them unselected', async () => {
    const jobId = await newJob();
    await run.fetchImport(jobId);
    const [job] = await db.select().from(t.importJobs).where(o.eq(t.importJobs.id, jobId));
    expect(job!.stats).toMatchObject({ found: 3, duplicates: 3 });
    const items = await db.select().from(t.importItems).where(o.eq(t.importItems.jobId, jobId));
    expect(items.every((i) => !i.selected)).toBe(true);
    await run.cleanupImport(jobId);
  });
});
