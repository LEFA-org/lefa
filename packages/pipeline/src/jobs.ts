// Postgres 작업 큐 — SKIP LOCKED로 여러 워커가 겹치지 않게 하나씩 가져간다
import { and, eq, sql } from 'drizzle-orm';
import { jobs, type Db } from '@lefa/db';
import { convertRevision } from './convert';

// import_*는 워커가 apps/api의 가져오기 코드로 돌린다 (apps/worker/src/imports.ts)
export type JobPayloads = { convert_revision: { revisionId: string; makeCurrent?: boolean; sync?: boolean }; import_fetch: { jobId: string }; import_process: { jobId: string }; import_ai: { jobId: string; step: 'classify' | 'organize'; ids?: string[] }; data_export: { exportId: string }; wanted_optimize: { planId: string }; wanted_optimize_sellers: { planId: string } };
export type JobKind = keyof JobPayloads;
const MAX_ATTEMPTS = 3;

/** db 대신 트랜잭션을 넘기면 그 트랜잭션과 함께 들어간다 (알림은 커밋할 때 간다) */
export async function enqueue<K extends JobKind>(db: Pick<Db, 'insert' | 'execute'>, kind: K, payload: JobPayloads[K]): Promise<string> {
  const [j] = await db.insert(jobs).values({ kind, payload }).returning({ id: jobs.id });
  await db.execute(sql`select pg_notify('lefa_jobs', ${j!.id})`);
  return j!.id;
}

/** lease: 가져갈 때의 locked_at. 이 값이 그대로일 때만 작업을 끝낼 수 있다 (오래 걸려 다른 워커가 다시 가져갔으면 늦게 끝난 쪽은 무시된다) */
export type Claimed = { id: string; kind: JobKind; payload: Record<string, unknown>; attempts: number; lease: string };

export async function claim(db: Db): Promise<Claimed | null> {
  // 오래 잠긴 작업(워커가 죽은 경우)은 10분 뒤 다시 가져간다 — 도는 동안은 1분마다 lease를 늘린다 (withLease)
  const rows = await db.execute(sql`
    update jobs set status = 'running', locked_at = clock_timestamp(), attempts = attempts + 1
    where id = (select id from jobs where (status = 'queued' and run_after <= now()) or (status = 'running' and locked_at < now() - interval '10 minutes')
      order by run_after for update skip locked limit 1)
    returning id, kind, payload, attempts, locked_at::text as lease`) as unknown as Claimed[];
  return rows[0] ?? null;
}

/**
 * 작업을 도는 동안 1분마다 lease를 늘리고, 끝나면 lease가 그대로일 때만 결과를 적는다.
 * finish가 false를 돌려주면 그 사이 다른 워커가 가져간 것 — 이 워커의 결과는 버린다
 */
export async function withLease(db: Db, job: Claimed, run: () => Promise<void>, onError: (e: Error) => Partial<typeof jobs.$inferInsert>): Promise<boolean> {
  let lease = job.lease;
  const beat = setInterval(() => {
    db.execute(sql`update jobs set locked_at = clock_timestamp() where id = ${job.id} and locked_at::text = ${lease} returning locked_at::text as lease`)
      .then((r) => { const next = (r as unknown as { lease: string }[])[0]?.lease; if (next) lease = next; }).catch(() => {});
  }, 60_000);
  let patch: Partial<typeof jobs.$inferInsert>;
  try { await run(); patch = { status: 'done', error: null }; } catch (e) { patch = onError(e as Error); }
  finally { clearInterval(beat); }
  const done = await db.update(jobs).set({ ...patch, lockedAt: patch.status === 'done' ? undefined : null }).where(and(eq(jobs.id, job.id), sql`${jobs.lockedAt}::text = ${lease}`)).returning({ id: jobs.id });
  return done.length > 0;
}

export async function runJob(db: Db, job: Claimed): Promise<void> {
  await withLease(db, job, async () => {
    if (job.kind === 'convert_revision') {
      const p = job.payload as JobPayloads['convert_revision'];
      await convertRevision(db, p.revisionId, { makeCurrent: p.makeCurrent, sync: p.sync }); // 변환 실패는 revisions.failure에 남는다 — 작업 자체는 끝
    } else throw new Error(`Unknown job kind ${job.kind}`);
  }, (e) => {
    const retry = job.attempts < MAX_ATTEMPTS;
    return { status: retry ? 'queued' : 'failed', error: e.message, runAfter: new Date(Date.now() + 2 ** job.attempts * 5000) };
  });
}

/** 큐가 빌 때까지 처리 (테스트 · 시드에서) */
export async function drain(db: Db): Promise<number> {
  let n = 0;
  for (let j = await claim(db); j; j = await claim(db)) { await runJob(db, j); n++; }
  return n;
}
