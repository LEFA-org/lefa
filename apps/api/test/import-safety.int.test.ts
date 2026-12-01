// 06-06 · 06-09 · 06-11 · 06-24 · 06-05: 나쁜 압축 거절, 멈췄다 다시 돌아도 중복 0, 기록을 지워도 중복 판단, 임시 파일 보존 기간, 갤러리 한도 (lefa_test DB)
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const png = (n: number) => Buffer.concat([PNG, Buffer.from([n])]);

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('import safety', () => {
  let run: typeof import('../src/lib/import/run'); let archive: typeof import('../src/lib/import/archive');
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let storage: typeof import('../src/lib/storage');
  let userId = ''; let n = 0;

  /** 압축을 저장하고 사진 압축(files) 작업을 만든다 */
  const jobWith = async (files: Record<string, Uint8Array>, source: 'files' | 'instagram' = 'files') => {
    const key = `imports/safety/archive-${++n}.zip`;
    const path = storage.storagePath(key); mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, zipSync(files, { level: 6 }));
    const [j] = await db.insert(t.importJobs).values({ userId, source, title: 'Safety', stats: { archives: [key] } }).returning();
    return j!.id;
  };
  const jobOf = async (id: string) => (await db.select().from(t.importJobs).where(o.eq(t.importJobs.id, id)))[0]!;
  const itemsOf = (id: string) => db.select().from(t.importItems).where(o.eq(t.importItems.jobId, id)).orderBy(t.importItems.position);

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-impsafe-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db'));
    run = await import('../src/lib/import/run'); archive = await import('../src/lib/import/archive'); storage = await import('../src/lib/storage');
    const [u] = await db.insert(t.users).values({ email: `impsafe-${Date.now()}@t.local`, passwordHash: 'x' }).returning(); userId = u!.id;
    await db.insert(t.profiles).values({ userId, displayName: 'Safe importer' });
  });

  it('refuses an archive with an unsafe path and keeps nothing', async () => {
    const id = await jobWith({ '../../evil.png': png(1), 'ok.png': png(2) });
    await run.fetchImport(id);
    const j = await jobOf(id);
    expect(j.status).toBe('failed'); expect(j.error).toMatch(/unsafe name/);
    expect(await itemsOf(id)).toHaveLength(0);
  });

  it('refuses an archive with too many files', async () => {
    const was = archive.ZIP_LIMITS.entries; archive.ZIP_LIMITS.entries = 5;
    try {
      const files: Record<string, Uint8Array> = {}; for (let i = 0; i < 8; i++) files[`p/${i}.png`] = png(i);
      const id = await jobWith(files); await run.fetchImport(id);
      expect((await jobOf(id)).error).toMatch(/more than 5 files/);
    } finally { archive.ZIP_LIMITS.entries = was; }
  });

  it('skips a compression bomb and a file that only pretends to be a photo', async () => {
    const id = await jobWith({ 'a/real.png': png(3), 'a/bomb.png': new Uint8Array(40 * 1024 * 1024), 'a/fake.jpg': strToU8('not a photo at all') });
    await run.fetchImport(id);
    const items = await itemsOf(id);
    expect((await jobOf(id)).status).toBe('ready');
    expect(items.map((i) => [i.caption, i.status])).toEqual([['bomb', 'failed'], ['fake', 'failed'], ['real', 'ok']]);
    expect(items.find((i) => i.caption === 'fake')!.error).toMatch(/not a JPEG/);
    expect(items.find((i) => i.caption === 'bomb')!.selected).toBe(false);
  });

  it('stops collecting at the size budget and says so', async () => {
    const was = archive.ZIP_LIMITS.extractBytes; archive.ZIP_LIMITS.extractBytes = PNG.length + 1;
    try {
      const id = await jobWith({ 'b/1.png': png(11), 'b/2.png': png(12), 'b/3.png': png(13) });
      await run.fetchImport(id);
      const j = await jobOf(id);
      expect(j.status).toBe('ready'); expect(j.error).toMatch(/We stopped after/);
      expect((await itemsOf(id)).length).toBeLessThan(3);
    } finally { archive.ZIP_LIMITS.extractBytes = was; }
  });

  it('runs again after a stop without making anything twice, and remembers imports after the history is gone', async () => {
    const id = await jobWith({ 'trip/1.png': png(21), 'trip/2.png': png(22) });
    await run.fetchImport(id);
    await run.fetchImport(id); // 워커가 멈췄다 다시 가져간 것처럼
    const items = await itemsOf(id);
    expect(items).toHaveLength(2);
    const [g] = await db.insert(t.importGroups).values({ jobId: id, title: 'Road trip', position: 0 }).returning();
    for (const it of items) await db.update(t.importItems).set({ groupId: g!.id }).where(o.eq(t.importItems.id, it.id));
    await run.processImport(id);
    // 끝 표시 직전에 멈춘 것처럼 되돌리고 다시 돌린다
    await db.update(t.importGroups).set({ status: 'pending' }).where(o.eq(t.importGroups.id, g!.id));
    await run.processImport(id);
    const made = await db.select().from(t.projects).where(o.and(o.eq(t.projects.ownerId, userId), o.eq(t.projects.title, 'Road trip')));
    expect(made).toHaveLength(1);
    expect(await db.select().from(t.projectMedia).where(o.eq(t.projectMedia.projectId, made[0]!.id))).toHaveLength(2);
    expect(made[0]!.coverMediaId).toBeTruthy();

    // 기록을 지워도(작업 삭제) 같은 사진은 다음에 중복이다
    await run.cleanupImport(id); await db.delete(t.importJobs).where(o.eq(t.importJobs.id, id));
    const again = await jobWith({ 'trip/1.png': png(21), 'trip/2.png': png(22) });
    await run.fetchImport(again);
    expect((await jobOf(again)).stats).toMatchObject({ duplicates: 2 });
    expect((await itemsOf(again)).every((i) => !i.selected)).toBe(true);

    // 중복은 사람마다 따로 — 다른 사람이 같은 사진을 가져오면 새것이다 (06-11)
    const mine = userId;
    const [u2] = await db.insert(t.users).values({ email: `impsafe2-${Date.now()}@t.local`, passwordHash: 'x' }).returning(); userId = u2!.id;
    await db.insert(t.profiles).values({ userId, displayName: 'Other importer' });
    const theirs = await jobWith({ 'trip/1.png': png(21), 'trip/2.png': png(22) });
    await run.fetchImport(theirs);
    expect((await jobOf(theirs)).stats).toMatchObject({ duplicates: 0 });
    expect((await itemsOf(theirs)).every((i) => i.selected)).toBe(true);
    userId = mine;
  });

  it('removes temporary copies after the keep period and cancels imports left unfinished', async () => {
    const done = await jobWith({ 'c/1.png': png(31) }); await run.fetchImport(done);
    await db.update(t.importJobs).set({ status: 'complete', completedAt: new Date(Date.now() - 8 * 86_400_000) }).where(o.eq(t.importJobs.id, done));
    const stale = await jobWith({ 'd/1.png': png(32) }); await run.fetchImport(stale);
    await db.update(t.importJobs).set({ updatedAt: new Date(Date.now() - 31 * 86_400_000) }).where(o.eq(t.importJobs.id, stale));
    const fresh = await jobWith({ 'e/1.png': png(33) }); await run.fetchImport(fresh);
    expect(await run.sweepImports()).toBeGreaterThanOrEqual(2);
    expect((await jobOf(done)).stats.tempCleared).toBe(true);
    expect(await storage.exists(`media/imports/${done}`)).toBeNull();
    expect(await jobOf(stale)).toMatchObject({ status: 'cancelled', error: expect.stringMatching(/30 days/) });
    expect((await jobOf(fresh)).stats.tempCleared).toBeUndefined();
    expect(await storage.exists(`media/imports/${fresh}`)).not.toBeNull();
    // 작업 행이 없어진 파일(예전에 탈퇴한 계정이 남긴 압축)도 지운다. 작업이 있는 것 · ID 모양이 아닌 폴더는 그대로
    const gone = '0b9a3c52-1d4e-4f6a-9b7c-2e5d8f1a3c40';
    await storage.put(`imports/${gone}/archive-1.zip`, new Uint8Array([1])); await storage.put(`media/imports/${gone}/x.jpg`, new Uint8Array([1]));
    await storage.put(`imports/${fresh}/archive-1.zip`, new Uint8Array([1]));
    await run.sweepImports();
    expect(await storage.exists(`imports/${gone}`)).toBeNull();
    expect(await storage.exists(`media/imports/${gone}`)).toBeNull();
    expect(await storage.exists(`imports/${fresh}/archive-1.zip`)).not.toBeNull();
    expect(await storage.exists('imports/safety')).not.toBeNull();
  });

  it('caps a project gallery at 100 photos', async () => {
    const { galleryFull, MAX_GALLERY } = await import('../src/lib/project-media');
    expect(MAX_GALLERY).toBe(100);
    expect(galleryFull(5, 3)).toBeNull();
    expect(galleryFull(2, 3)).toMatch(/room for 2 more photos/);
    expect(galleryFull(0, 1)).toMatch(/already has 100 photos/);
  });
});
