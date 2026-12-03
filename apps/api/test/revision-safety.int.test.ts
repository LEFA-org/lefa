// 리비전 안전: Sync는 기본값 · 공개된 적 없는 버전은 주인만 · 동시 업로드 · 늦게 끝난 옛 버전 (lefa_test DB)
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('revision safety', () => {
  let app: typeof import('../src/server')['default'];
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let access: typeof import('../src/lib/queries/revisions'); let proj: typeof import('../src/lib/queries/project'); let pipe: typeof import('@lefa/pipeline');
  let up: typeof import('../src/lib/revision-upload');
  let me = ''; let other = ''; let token = '';
  const V1 = 'http://lefa.local/api/litor/v1';
  const upload = (projectId: string, fields: Record<string, string> = {}) => {
    const f = new FormData(); f.set('file', new File([new Uint8Array(Buffer.from('0 FILE m.ldr\n1 4 0 0 0 1 0 0 0 1 0 0 0 1 3001.dat\n'))], 'model.ldr'));
    for (const [k, v] of Object.entries(fields)) f.set(k, v);
    return app.request(`${V1}/projects/${projectId}/revisions`, { method: 'POST', body: f, headers: { authorization: `Bearer ${token}` } });
  };
  const project = async (status: 'draft' | 'published') => (await db.insert(t.projects).values({ ownerId: me, title: 'Safe', slug: `safe-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, status, permissions: t.DEFAULT_PERMISSIONS }).returning())[0]!;
  const ready = (projectId: string, number: number) => db.insert(t.revisions).values({ projectId, number, status: 'ready', source: 'litor', sourceFileKey: `sources/x/${number}`, sourceFileName: 'm.ldr' }).returning().then((r) => r[0]!);
  const jobOf = async (revisionId: string) => (await db.select().from(t.jobs).where(o.sql`${t.jobs.payload}->>'revisionId' = ${revisionId}`))[0]!.payload;

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-revsafe-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db'));
    access = await import('../src/lib/queries/revisions'); proj = await import('../src/lib/queries/project'); pipe = await import('@lefa/pipeline'); up = await import('../src/lib/revision-upload');
    app = (await import('../src/server')).default;
    const s = Date.now();
    const [a, b] = await db.insert(t.users).values([{ email: `rs-${s}@t.local`, passwordHash: 'x' }, { email: `rs-other-${s}@t.local`, passwordHash: 'x' }]).returning();
    me = a!.id; other = b!.id;
    await db.insert(t.profiles).values([{ userId: me, displayName: 'Maker' }, { userId: other, displayName: 'Visitor' }]);
    token = await (await import('../src/lib/tokens')).createToken(me, 'Litor on test');
  });

  it('treats a missing "current" as a Sync and rejects a malformed one', async () => {
    const p = await project('published');
    const plain = (await (await upload(p.id)).json() as { revision: { id: string } }).revision;
    expect(await jobOf(plain.id)).toMatchObject({ makeCurrent: false, sync: true });
    const yes = (await (await upload(p.id, { current: 'true' })).json() as { revision: { id: string } }).revision;
    expect(await jobOf(yes.id)).toMatchObject({ makeCurrent: true, sync: false });
    const bad = await upload(p.id, { current: 'yes' });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: '"current" must be "true" or "false".', code: 'invalid_request' });
  });

  it('gives concurrent uploads distinct numbers and separate source files', async () => {
    const p = await project('draft');
    const made = await Promise.all(Array.from({ length: 8 }, (_, i) => up.createRevision(p.id, { bytes: Buffer.from(`file ${i}`), fileName: 'same name.ldr', label: '', source: 'litor', job: { makeCurrent: false, sync: true } })));
    const nums = made.map((m) => (m.kind === 'created' ? m.number : -1)).sort((a, b) => a - b);
    expect(nums).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    const rows = await db.select().from(t.revisions).where(o.eq(t.revisions.projectId, p.id));
    expect(new Set(rows.map((r) => r.sourceFileKey)).size).toBe(8);
    // 버전마다 변환 작업이 같은 트랜잭션으로 들어갔다
    const queued = await db.select().from(t.jobs).where(o.inArray(o.sql`${t.jobs.payload}->>'revisionId'`, rows.map((r) => r.id)));
    expect(queued).toHaveLength(8);
    // 오래된 base는 아무것도 남기지 않는다
    const before = rows.length;
    const c = await up.createRevision(p.id, { bytes: Buffer.from('late'), fileName: 'm.ldr', label: '', source: 'litor', base: 3, job: { makeCurrent: false, sync: true } });
    expect(c.kind).toBe('conflict');
    expect((await db.select().from(t.revisions).where(o.eq(t.revisions.projectId, p.id))).length).toBe(before);
  });

  it('shows others only revisions that have been made current', async () => {
    const p = await project('published');
    const v1 = await ready(p.id, 1); const v2 = await ready(p.id, 2);
    await pipe.setCurrentRevision(db, p.id, v1.id); // v1 공개, v2는 Sync로 올린 상태
    expect((await access.revisionAccess(other, v1.id))!.canView).toBe(true);
    expect((await access.revisionAccess(other, v2.id))!.canView).toBe(false);
    expect((await access.revisionAccess(null, v2.id))!.canView).toBe(false);
    expect((await access.revisionAccess(me, v2.id))!.canView).toBe(true);
    expect((await proj.projectById(other, p.id))!.revisions.map((r) => r.number)).toEqual([1]);
    expect((await proj.projectById(me, p.id))!.revisions.map((r) => r.number)).toEqual([2, 1]);
    // 공개하면 보인다 — 그리고 다시 이전 버전으로 돌려도 v2는 공개된 적이 있으니 계속 보인다
    await pipe.setCurrentRevision(db, p.id, v2.id);
    await pipe.setCurrentRevision(db, p.id, v1.id);
    expect((await access.revisionAccess(other, v2.id))!.canView).toBe(true);
  });

  it('hides the model of a project that moderation hid or whose owner is suspended — from everyone but the owner', async () => {
    const p = await project('published');
    const v1 = await ready(p.id, 1); await pipe.setCurrentRevision(db, p.id, v1.id);
    expect((await access.revisionAccess(other, v1.id))!.canView).toBe(true);
    await db.update(t.projects).set({ hiddenAt: new Date() }).where(o.eq(t.projects.id, p.id));
    expect((await access.revisionAccess(other, v1.id))!.canView).toBe(false);
    expect((await access.revisionAccess(me, v1.id))!.canView).toBe(true);
    await db.update(t.projects).set({ hiddenAt: null }).where(o.eq(t.projects.id, p.id));
    expect((await access.revisionAccess(other, v1.id))!.canView).toBe(true);
    await db.update(t.users).set({ suspendedUntil: new Date(Date.now() + 3600_000) }).where(o.eq(t.users.id, me));
    expect((await access.revisionAccess(other, v1.id))!.canView).toBe(false);
    await db.update(t.users).set({ suspendedUntil: null }).where(o.eq(t.users.id, me));
  });

  it("doesn't let an older conversion that finishes late replace a newer current", async () => {
    const p = await project('published');
    const v2 = await ready(p.id, 2); const v3 = await ready(p.id, 3);
    await pipe.setCurrentRevision(db, p.id, v3.id);
    const late = await pipe.setCurrentRevision(db, p.id, v2.id, { onlyIfNewer: true });
    expect(late.skipped).toBe(true);
    const [row] = await db.select().from(t.projects).where(o.eq(t.projects.id, p.id));
    expect(row!.currentRevisionId).toBe(v3.id);
    const [v2row] = await db.select().from(t.revisions).where(o.eq(t.revisions.id, v2.id));
    expect(v2row!.publishedAt).toBeNull();
    // 주인이 일부러 되돌리는 건 된다 (Make current)
    expect((await pipe.setCurrentRevision(db, p.id, v2.id)).skipped).toBeUndefined();
  });
});
