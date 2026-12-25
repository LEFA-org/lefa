// 작업 깨우기 이음새: jobs 표가 원본이고, 깨우기는 커밋된 뒤에만 한 번씩 간다 — 넣은 작업 수 == 보낸 깨우기 수, 롤백이면 깨우기 없음 (lefa_test DB)
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('job wake-up', () => {
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm'); let q: typeof import('@lefa/pipeline/enqueue');
  let exp: typeof import('../src/lib/data-export'); let me = '';
  const woken: string[][] = [];
  const insertedSince = async (since: Date) => (await db.select({ id: t.jobs.id }).from(t.jobs).where(o.gte(t.jobs.createdAt, since))).map((r) => r.id).sort();
  beforeAll(async () => {
    process.env.MAIL_PROVIDER = 'log';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); q = await import('@lefa/pipeline/enqueue'); exp = await import('../src/lib/data-export');
    const [u] = await db.insert(t.users).values({ email: `wake-${Date.now()}@t.local`, passwordHash: 'x' }).returning(); me = u!.id;
  });
  afterEach(() => { q.setJobWaker(null); woken.length = 0; });
  const record = () => q.setJobWaker(async (ids) => { woken.push([...ids]); });
  const flat = () => woken.flat().sort();
  const payload = { jobId: '00000000-0000-0000-0000-000000000000' };

  it('wakes once per job after a transaction commits, and the woken ids are exactly the inserted jobs', async () => {
    record(); const since = new Date(Date.now() - 1000);
    const ids = await db.transaction(async (tx) => [await q.enqueue(tx, 'import_fetch', payload), await q.enqueue(tx, 'import_process', payload)]);
    expect(flat()).toEqual([...ids].sort());
    expect(await insertedSince(since)).toEqual(expect.arrayContaining(ids));
    expect(woken).toHaveLength(1); // 한꺼번에 한 번
  });

  it('does not wake while the transaction is still open, and not at all after a rollback (no job rows either)', async () => {
    record(); let during = -1; let id = '';
    await expect(db.transaction(async (tx) => { id = await q.enqueue(tx, 'import_fetch', payload); during = woken.length; throw new Error('boom'); })).rejects.toThrow('boom');
    expect(during).toBe(0); expect(woken).toHaveLength(0);
    expect(await db.select().from(t.jobs).where(o.eq(t.jobs.id, id))).toHaveLength(0);
    // tx.rollback()으로 되돌려도 같다
    await db.transaction(async (tx) => { await q.enqueue(tx, 'import_fetch', payload); tx.rollback(); }).catch(() => {});
    expect(woken).toHaveLength(0);
  });

  it('wakes a plain (autocommit) enqueue right away', async () => {
    record();
    const id = await q.enqueue(db, 'import_fetch', payload);
    expect(woken).toEqual([[id]]);
  });

  it('a rolled back savepoint drops only its own wakes', async () => {
    record();
    const kept = await db.transaction(async (tx) => {
      const a = await q.enqueue(tx, 'import_fetch', payload);
      await tx.transaction(async (inner) => { await q.enqueue(inner, 'import_process', payload); inner.rollback(); }).catch(() => {});
      const c = await tx.transaction(async (inner) => q.enqueue(inner, 'import_ai', { jobId: payload.jobId, step: 'classify' }));
      return [a, c];
    });
    expect(flat()).toEqual([...kept].sort());
    expect(woken).toHaveLength(1);
  });

  it('a failing waker never fails the request — the job is already in the table', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    q.setJobWaker(async () => { throw new Error('queue down'); });
    const id = await db.transaction(async (tx) => q.enqueue(tx, 'import_fetch', payload));
    expect(await db.select().from(t.jobs).where(o.eq(t.jobs.id, id))).toHaveLength(1);
    expect(err.mock.calls.join(' ')).toMatch(/wake failed.*queue down/); err.mockRestore();
  });

  it('data export goes through enqueue: one job row, one wake carrying that job id', async () => {
    record();
    const s = await exp.requestExport(me);
    expect(s.status).toBe('preparing');
    // 다른 시험 파일도 같은 DB에 내보내기 작업을 넣는다 — 이 내보내기의 작업만 본다
    const rows = await db.select().from(t.jobs).where(o.and(o.eq(t.jobs.kind, 'data_export'), o.sql`${t.jobs.payload}->>'exportId' = ${s.id}`));
    expect(rows).toHaveLength(1); expect(flat()).toEqual(rows.map((r) => r.id)); expect(rows[0]!.payload).toEqual({ exportId: s.id });
  });

  it('the Node waker is pg_notify on lefa_jobs, delivered after commit', async () => {
    const { client: listener } = t.connect(url!, { max: 1 }); const got: string[] = [];
    const sub = await listener.listen('lefa_jobs', (p) => { got.push(p); });
    try {
      let early = 0; const id = await db.transaction(async (tx) => { const i = await q.enqueue(tx, 'import_fetch', payload); await new Promise((r) => setTimeout(r, 100)); early = got.length; return i; });
      await vi.waitFor(() => expect(got).toContain(id), { timeout: 3000 });
      expect(early).toBe(0);
    } finally { await sub.unlisten(); await listener.end(); }
  });

  it('the Queue waker splits more than 100 jobs into several sendBatch calls', async () => {
    const sizes: number[] = []; const bg: Promise<unknown>[] = [];
    const w = q.queueWaker({ sendBatch: async (m) => { sizes.push(m.length); } }, (p) => bg.push(p));
    await w(Array.from({ length: 250 }, (_, i) => `id-${i}`), db); await Promise.all(bg);
    expect(sizes).toEqual([100, 100, 50]);
  });

  it('the Queue waker sends one message per job via waitUntil-style background, none for a rollback', async () => {
    const sent: unknown[][] = []; const bg: Promise<unknown>[] = [];
    q.setJobWaker(q.queueWaker({ sendBatch: async (m) => { sent.push(m); } }, (p) => bg.push(p)));
    const ids = await db.transaction(async (tx) => [await q.enqueue(tx, 'import_fetch', payload), await q.enqueue(tx, 'import_process', payload)]);
    await Promise.all(bg);
    expect(sent.flat()).toEqual(ids.map((id) => ({ body: { jobId: id } })));
    await db.transaction(async (tx) => { await q.enqueue(tx, 'import_fetch', payload); tx.rollback(); }).catch(() => {});
    await Promise.all(bg); expect(sent).toHaveLength(1);
  });
});
