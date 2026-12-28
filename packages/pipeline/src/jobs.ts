// Postgres 작업 큐 — SKIP LOCKED로 여러 워커가 겹치지 않게 하나씩 가져간다
import { and, eq, sql } from 'drizzle-orm';
import { jobs, type Db } from '@lefa/db';
import type { JobKind, JobPayloads } from './enqueue';
import { convertRevision } from './convert';


// enqueue · 깨우기(JobWaker)는 enqueue.ts — API가 child_process 없이 쓰도록 따로 두었고, 배럴(@lefa/pipeline)은 그대로 다시 내보낸다
export * from './enqueue';
const MAX_ATTEMPTS = 3;

/** lease: 가져갈 때의 locked_at. 이 값이 그대로일 때만 작업을 끝낼 수 있다 (오래 걸려 다른 워커가 다시 가져갔으면 늦게 끝난 쪽은 무시된다) */
export type Claimed = { id: string; kind: JobKind; payload: Record<string, unknown>; attempts: number; lease: string };

/** 화면 카탈로그의 키이기도 하다 (apps/web/src/i18n/{ko,ja}/security-guards.ts) */
export const ABANDONED_CONVERSION = 'The conversion kept stopping before it could finish.';

/**
 * 워커가 죽어 남은 변환 작업이 시도 횟수를 다 썼으면 다시 잡지 않고 failed로 끝낸다. 그 버전도 함께 failed
 * (같은 버전에 다른 작업이 기다리거나 돌고 있으면 버전은 그대로). 한 문장이라 중간에 멈춰도 한쪽만 바뀌지 않는다
 */
async function failAbandoned(db: Db): Promise<void> {
  await db.execute(sql`
    with dead as (
      update jobs set status = 'failed', locked_at = null, error = ${ABANDONED_CONVERSION}
      where id in (select id from jobs where kind = 'convert_revision' and status = 'running' and locked_at < now() - interval '10 minutes' and attempts >= ${MAX_ATTEMPTS} for update skip locked)
      returning id, payload->>'revisionId' as revision
    )
    update revisions r set status = 'failed', failure = ${JSON.stringify({ step: 'internal', message: ABANDONED_CONVERSION })}::jsonb
    from dead d
    where r.id::text = d.revision and r.status in ('uploaded', 'converting')
      and not exists (select 1 from jobs j where j.kind = 'convert_revision' and j.payload->>'revisionId' = d.revision and j.status in ('queued', 'running') and j.id not in (select id from dead))`);
}

export async function claim(db: Db): Promise<Claimed | null> {
  await failAbandoned(db);
  // 오래 잠긴 작업(워커가 죽은 경우)은 10분 뒤 다시 가져간다 — 도는 동안은 1분마다 lease를 늘린다 (withLease). 변환은 MAX_ATTEMPTS번까지만
  const rows = await db.execute(sql`
    update jobs set status = 'running', locked_at = clock_timestamp(), attempts = attempts + 1
    where id = (select id from jobs where (status = 'queued' and run_after <= now())
        or (status = 'running' and locked_at < now() - interval '10 minutes' and (kind <> 'convert_revision' or attempts < ${MAX_ATTEMPTS}))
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
