// 작업 · 공개 전환의 안전: lease가 바뀐 작업은 늦게 끝난 워커가 덮지 않는다 · 멈춘 업로드 · 남은 원본 정리 · 공개 전환은 통째로 (lefa_test DB)
import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('job and publish safety', () => {
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm'); let pipe: typeof import('@lefa/pipeline');
  let dir = ''; let me = '';
  const project = async () => (await db.insert(t.projects).values({ ownerId: me, title: 'Jobs', slug: `jobs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, status: 'published', permissions: t.DEFAULT_PERMISSIONS }).returning())[0]!;
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'lefa-jobs-')); process.env.STORAGE_DIR = dir;
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); pipe = await import('@lefa/pipeline');
    const [u] = await db.insert(t.users).values({ email: `jobs-${Date.now()}@t.local`, passwordHash: 'x' }).returning(); me = u!.id;
  });

  it('ignores a worker that finishes after its job was taken over', async () => {
    const id = await pipe.enqueue(db, 'import_fetch', { jobId: '00000000-0000-0000-0000-000000000000' });
    await db.update(t.jobs).set({ runAfter: new Date(0) }).where(o.eq(t.jobs.id, id)); // 큐 맨 앞으로
    const first = (await pipe.claim(db))!;
    expect(first.id).toBe(id);
    // 첫 워커가 멈춘 것처럼 오래된 잠금 → 다른 워커가 다시 가져간다
    await db.update(t.jobs).set({ lockedAt: new Date(Date.now() - 11 * 60_000), runAfter: new Date(0) }).where(o.eq(t.jobs.id, id));
    const second = (await pipe.claim(db))!;
    expect(second.id).toBe(id); expect(second.lease).not.toBe(first.lease);
    // 늦게 끝난 첫 워커의 결과(실패)는 버려진다
    expect(await pipe.withLease(db, first, async () => { throw new Error('late'); }, (e) => ({ status: 'failed', error: e.message }))).toBe(false);
    expect((await db.select().from(t.jobs).where(o.eq(t.jobs.id, id)))[0]!.status).toBe('running');
    expect(await pipe.withLease(db, second, async () => {}, () => ({ status: 'failed' }))).toBe(true);
    expect((await db.select().from(t.jobs).where(o.eq(t.jobs.id, id)))[0]!.status).toBe('done');
  });

  it('stops taking back a conversion whose worker keeps dying, and marks the version failed', async () => {
    const p = await project();
    const rev = async (number: number) => (await db.insert(t.revisions).values({ projectId: p.id, number, status: 'converting', source: 'web_upload', sourceFileKey: `sources/${p.id}/${number}/m.ldr`, sourceFileName: 'm.ldr' }).returning())[0]!;
    const stale = (revisionId: string, attempts: number) => db.insert(t.jobs).values({ kind: 'convert_revision', payload: { revisionId }, status: 'running', attempts, lockedAt: new Date(Date.now() - 11 * 60_000), runAfter: new Date(0) }).returning();
    const spent = await rev(1); const again = await rev(2); const other = await rev(3);
    const [a] = await stale(spent.id, 3);
    const [b] = await stale(again.id, 2);
    const [c] = await stale(other.id, 3); // 같은 버전에 새 작업이 기다리면 버전은 그대로
    await db.insert(t.jobs).values({ kind: 'convert_revision', payload: { revisionId: other.id }, runAfter: new Date(Date.now() + 3600_000) });
    const claimed = (await pipe.claim(db))!;
    expect([claimed.id, claimed.attempts]).toEqual([b!.id, 3]);
    const job = async (id: string) => (await db.select().from(t.jobs).where(o.eq(t.jobs.id, id)))[0]!;
    const version = async (id: string) => (await db.select().from(t.revisions).where(o.eq(t.revisions.id, id)))[0]!;
    expect([(await job(a!.id)).status, (await job(c!.id)).status]).toEqual(['failed', 'failed']);
    expect(await version(spent.id)).toMatchObject({ status: 'failed', failure: { step: 'internal', message: pipe.ABANDONED_CONVERSION } });
    expect([(await version(again.id)).status, (await version(other.id)).status]).toEqual(['converting', 'converting']);
    // 세 번째도 죽으면 그때 끝낸다
    await db.update(t.jobs).set({ lockedAt: new Date(Date.now() - 11 * 60_000) }).where(o.eq(t.jobs.id, b!.id));
    expect((await pipe.claim(db))?.id).not.toBe(b!.id);
    expect([(await job(b!.id)).status, (await version(again.id)).status]).toEqual(['failed', 'failed']);
    await db.delete(t.jobs).where(o.sql`${t.jobs.payload}->>'revisionId' = ${other.id}`);
  });

  it('requeues an upload left without a job and removes source folders nothing points to', async () => {
    const { sweep } = await import('../../worker/src/sweep');
    const p = await project();
    const [stuck] = await db.insert(t.revisions).values({ projectId: p.id, number: 1, source: 'litor', sourceFileKey: `sources/${p.id}/kept/m.ldr`, sourceFileName: 'm.ldr', createdAt: new Date(Date.now() - 20 * 60_000) }).returning();
    const old = new Date(Date.now() - 2 * 3600_000);
    for (const d of ['kept', 'orphan', 'fresh']) { mkdirSync(join(dir, 'sources', p.id, d), { recursive: true }); writeFileSync(join(dir, 'sources', p.id, d, 'm.ldr'), 'x'); }
    // 폴더의 때 = 안의 파일 중 가장 늦게 바뀐 것 (원격 저장소에는 폴더 mtime이 없다)
    for (const d of ['kept', 'orphan']) utimesSync(join(dir, 'sources', p.id, d, 'm.ldr'), old, old);
    const r = await sweep(db);
    expect(r.requeued).toBeGreaterThanOrEqual(1);
    const [job] = await db.select().from(t.jobs).where(o.sql`${t.jobs.payload}->>'revisionId' = ${stuck!.id}`);
    expect(job!.payload).toMatchObject({ makeCurrent: false, sync: true });
    const { existsSync } = await import('node:fs');
    expect(existsSync(join(dir, 'sources', p.id, 'orphan'))).toBe(false); // 아무도 안 가리키고 오래됨
    expect(existsSync(join(dir, 'sources', p.id, 'kept'))).toBe(true); // 버전이 가리킨다
    expect(existsSync(join(dir, 'sources', p.id, 'fresh'))).toBe(true); // 방금 올라오는 중일 수 있다
    expect((await sweep(db)).requeued).toBe(0); // 이제 작업이 있다
  });

  it('changes nothing when a new version can’t be read', async () => {
    const p = await project();
    const [v1] = await db.insert(t.revisions).values({ projectId: p.id, number: 1, status: 'ready', source: 'litor', sourceFileKey: 'x', sourceFileName: 'm.ldr' }).returning();
    const [v2] = await db.insert(t.revisions).values({ projectId: p.id, number: 2, status: 'ready', source: 'litor', sourceFileKey: 'y', sourceFileName: 'm.ldr', packageKey: 'packages/missing' }).returning();
    await pipe.setCurrentRevision(db, p.id, v1!.id);
    await expect(pipe.setCurrentRevision(db, p.id, v2!.id)).rejects.toThrow();
    expect((await db.select().from(t.projects).where(o.eq(t.projects.id, p.id)))[0]!.currentRevisionId).toBe(v1!.id);
    expect((await db.select().from(t.revisions).where(o.eq(t.revisions.id, v2!.id)))[0]!.publishedAt).toBeNull();
  });
});
