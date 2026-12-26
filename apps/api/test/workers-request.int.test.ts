// Workers처럼 돌릴 때(요청마다 DB 연결 · 응답 뒤 일 · 요청별 상태)의 이음새를 Node에서 확인한다 — 실제 workerd는 `pnpm size:cloudflare` · wrangler dev로 따로 확인 (lefa_test DB)
import { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('request-scoped seams (Workers mode)', () => {
  let rt: typeof import('../src/lib/runtime'); let dbm: typeof import('../src/lib/db'); let req: typeof import('../src/request'); let ss: typeof import('../src/lib/shared-state');
  let q: typeof import('@lefa/pipeline/enqueue'); let o: typeof import('drizzle-orm'); let t: typeof import('@lefa/db');
  const pending: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => { pending.push(p); }, passThroughOnException() {}, props: {} };
  const settle = async () => { while (pending.length) await Promise.allSettled(pending.splice(0)); };
  const env = (extra: Record<string, unknown> = {}) => ({ HYPERDRIVE: { connectionString: `${url}${url!.includes('?') ? '&' : '?'}application_name=hd-test` }, ...extra });

  beforeAll(async () => {
    rt = await import('../src/lib/runtime'); rt.forceRuntime('workers'); // lib/db가 불러지기 전에
    dbm = await import('../src/lib/db'); req = await import('../src/request'); ss = await import('../src/lib/shared-state');
    q = await import('@lefa/pipeline/enqueue'); o = await import('drizzle-orm'); t = await import('@lefa/db');
  });
  afterAll(() => { rt.forceRuntime(null); q.setJobWaker(null); });

  const appWith = (setup: (a: Hono) => void) => { const a = new Hono(); a.use('*', (c, next) => req.runInRequest(c, next)); setup(a); return a; };

  it('uses the Hyperdrive connection string and a fresh client per request, closed after the request', async () => {
    const clients: { end: unknown; options: unknown }[] = []; const names: string[] = [];
    const a = appWith((x) => x.get('/x', async (c) => {
      const [r] = await dbm.db.execute(o.sql`select current_setting('application_name') as n`) as unknown as { n: string }[];
      names.push(r!.n); clients.push((dbm.db as unknown as { $client: { end: unknown; options: unknown } }).$client);
      return c.text('ok');
    }));
    expect((await a.fetch(new Request('http://x/x'), env(), ctx)).status).toBe(200);
    expect((await a.fetch(new Request('http://x/x'), env(), ctx)).status).toBe(200);
    await settle();
    expect(names).toEqual(['hd-test', 'hd-test']);
    expect(clients[0]).not.toBe(clients[1]); // 요청 사이에 연결을 나누지 않는다
    // 닫혔다: 끝난 클라이언트는 더 쓸 수 없다
    await expect((clients[0] as unknown as (s: TemplateStringsArray) => Promise<unknown>)`select 1`).rejects.toThrow();
  });

  it('keeps the client open for background work after the response, then closes it', async () => {
    let client: unknown; let release!: () => void; const gate = new Promise<void>((r) => { release = r; }); let done = false;
    const a = appWith((x) => x.get('/bg', async (c) => {
      client = (dbm.db as unknown as { $client: unknown }).$client;
      req.runInBackground((async () => { await gate; await dbm.db.execute(o.sql`select 1`); done = true; })());
      return c.text('sent');
    }));
    const res = await a.fetch(new Request('http://x/bg'), env(), ctx);
    expect(await res.text()).toBe('sent'); expect(done).toBe(false);
    release(); await settle();
    expect(done).toBe(true); // 응답 뒤에도 같은 연결로 끝났다
    await expect((client as (s: TemplateStringsArray) => Promise<unknown>)`select 1`).rejects.toThrow(); // 그리고 닫혔다
  });

  it('a transaction in a request wakes through the Queue only after commit, via waitUntil; a rollback wakes nothing', async () => {
    const sent: { body: unknown }[] = [];
    q.setJobWaker(q.queueWaker({ sendBatch: async (m) => { sent.push(...m); } }, req.runInBackground));
    const a = appWith((x) => {
      x.post('/ok', async (c) => c.json({ id: await dbm.db.transaction(async (tx) => q.enqueue(tx, 'import_fetch', { jobId: '00000000-0000-0000-0000-000000000000' })) }));
      x.post('/boom', async (c) => { await dbm.db.transaction(async (tx) => { await q.enqueue(tx, 'import_fetch', { jobId: '00000000-0000-0000-0000-000000000000' }); throw new Error('rollback'); }).catch(() => {}); return c.text('rolled back'); });
    });
    const ok = await (await a.fetch(new Request('http://x/ok', { method: 'POST' }), env(), ctx)).json() as { id: string };
    await settle();
    expect(sent).toEqual([{ body: { jobId: ok.id } }]);
    expect(await dbm.db.select().from(t.jobs).where(o.eq(t.jobs.id, ok.id))).toHaveLength(1);
    await a.fetch(new Request('http://x/boom', { method: 'POST' }), env(), ctx); await settle();
    expect(sent).toHaveLength(1);
  });

  it('outside a request it falls back to DATABASE_URL (scripts · tests)', async () => {
    const [r] = await dbm.db.execute(o.sql`select 1 as one`) as unknown as { one: number }[];
    expect(r!.one).toBe(1);
  });

  it('shared state: per request on Workers (never a Promise from another request), one per process on Node', async () => {
    const flight = ss.singleFlight<number>('t'); let runs = 0;
    const work = () => flight('k', async () => { runs++; await new Promise((r) => setTimeout(r, 20)); return runs; });
    const seen: Promise<number>[][] = [];
    const a = appWith((x) => x.get('/f', async (c) => { const both = [work(), work()]; seen.push(both); await Promise.all(both); return c.text('ok'); }));
    await Promise.all([a.fetch(new Request('http://x/f'), env(), ctx), a.fetch(new Request('http://x/f'), env(), ctx)]);
    await settle();
    expect(runs).toBe(2); // 요청 안에서는 하나로 묶고(2개 중 1번), 요청 사이에는 나누지 않는다
    expect(seen[0]![0]).toBe(seen[0]![1]); expect(seen[0]![0]).not.toBe(seen[1]![0]);
    // Node: 프로세스에 하나 (전과 같다)
    rt.forceRuntime('node'); runs = 0;
    const [x, y] = await Promise.all([work(), work()]);
    expect(runs).toBe(1); expect(x).toBe(y);
    rt.forceRuntime('workers');
  });
});
