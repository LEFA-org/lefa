// 작업 넣기 — API가 쓰는 부분만 따로 (child_process · os 없이: Workers 번들에 들어간다).
// 원본은 jobs 표다: enqueue는 항상 행을 넣고, "깨우기"(워커에게 일이 생겼다고 알리는 신호)는 따로 모아 **트랜잭션이 끝난 뒤** 보낸다.
// 깨우기를 놓쳐도 일은 표에 남는다 (Node 워커는 15초마다 표를 보고, Workers는 Cron이 훑는다).
import { sql } from 'drizzle-orm';
import { jobs, type Db } from '@lefa/db';

// import_*는 워커가 apps/api의 가져오기 코드로 돌린다 (apps/worker/src/imports.ts)
export type JobPayloads = { convert_revision: { revisionId: string; makeCurrent?: boolean; sync?: boolean }; import_fetch: { jobId: string }; import_process: { jobId: string }; import_ai: { jobId: string; step: 'classify' | 'organize'; ids?: string[] }; data_export: { exportId: string }; wanted_optimize: { planId: string }; wanted_optimize_sellers: { planId: string }; send_campaign: { campaignId: string } };
export type JobKind = keyof JobPayloads;

/** 깨우기를 보내는 쪽이 쓰는 DB 부분 (Node 알림은 SQL 한 줄) */
export type WakeDb = Pick<Db, 'execute'>;
/** 방금 커밋된 작업 id들을 워커에게 알린다. 실패해도 일은 표에 있다 — 던지지 않는 것이 좋다 */
export type JobWaker = (ids: string[], db: WakeDb) => Promise<void>;

/** Node: Postgres NOTIFY (워커가 LISTEN lefa_jobs). 지금까지와 같은 채널 · 같은 내용 */
export const pgNotifyWaker: JobWaker = async (ids, db) => {
  for (const id of ids) await db.execute(sql`select pg_notify('lefa_jobs', ${id})`);
};

/** Workers: Cloudflare Queue로 보낸다. queue는 바인딩 (sendBatch만 쓴다). background는 응답 뒤에 이어 갈 일을 맡기는 곳 (waitUntil) */
export type QueueLike = { sendBatch(messages: { body: unknown }[]): Promise<void> };
export function queueWaker(queue: QueueLike, background: (p: Promise<unknown>) => void = () => {}): JobWaker {
  const BATCH = 100; // sendBatch 한 번에 최대 100개 (Cloudflare Queues 한도)
  return async (ids) => {
    for (let i = 0; i < ids.length; i += BATCH) background(queue.sendBatch(ids.slice(i, i + BATCH).map((id) => ({ body: { jobId: id } }))));
  };
}

let waker: JobWaker = pgNotifyWaker;
/** 깨우는 방법을 바꾼다 (Workers 진입점이 Queue로, 테스트가 기록하는 것으로). 인자 없이 부르면 Node 기본 */
export function setJobWaker(w: JobWaker | null): void { waker = w ?? pgNotifyWaker; }
export const getJobWaker = (): JobWaker => waker;

// ── 트랜잭션 안에서 넣은 작업의 깨우기는 커밋될 때까지 모은다 (롤백되면 버린다)
type Scope = { ids: string[] };
const scopes = new WeakMap<object, Scope>();
type Transactional = { transaction: (fn: (tx: never) => Promise<unknown>, config?: unknown) => Promise<unknown> };

function track(tx: object, scope: Scope): void {
  scopes.set(tx, scope);
  const t = tx as unknown as Partial<Transactional> & { __wakeTracked?: boolean };
  if (typeof t.transaction !== 'function' || t.__wakeTracked) return;
  t.__wakeTracked = true; // 안쪽 트랜잭션(savepoint): 안쪽이 끝나야 바깥 몫으로 넘어간다 — 안쪽만 롤백하면 그 몫만 버린다
  const inner = t.transaction.bind(tx);
  t.transaction = (async (fn: (tx: never) => Promise<unknown>, config?: unknown) => {
    const mine: Scope = { ids: [] };
    const result = await inner((async (child: never) => { track(child, mine); return fn(child); }) as never, config);
    scope.ids.push(...mine.ids);
    return result;
  }) as never;
}

/**
 * db.transaction에 "커밋된 뒤에 깨운다"를 붙인다 (같은 객체를 돌려준다). 이 db로 연 트랜잭션 안의 enqueue는 커밋 뒤에 한꺼번에 깨우고,
 * 롤백되면 깨우지 않는다. API의 db(lib/db)가 이걸 거친다
 */
export function wakeAfterCommit<T extends object>(db: T): T {
  const d = db as unknown as Partial<Transactional> & { __wakeAfterCommit?: boolean };
  if (typeof d.transaction !== 'function' || d.__wakeAfterCommit) return db;
  d.__wakeAfterCommit = true;
  const open = d.transaction.bind(db);
  d.transaction = (async (fn: (tx: never) => Promise<unknown>, config?: unknown) => {
    const scope: Scope = { ids: [] };
    const result = await open((async (tx: never) => { track(tx, scope); return fn(tx); }) as never, config);
    if (scope.ids.length) await sendWakes(scope.ids, db as unknown as WakeDb);
    return result;
  }) as never;
  return db;
}

async function sendWakes(ids: string[], db: WakeDb): Promise<void> {
  try { await waker(ids, db); } catch (e) { console.error(`[jobs] wake failed (the jobs are still queued): ${(e as Error).message}`); }
}

/** db 대신 트랜잭션을 넘기면 그 트랜잭션과 함께 들어간다 (깨우기는 커밋할 때 간다) */
export async function enqueue<K extends JobKind>(db: Pick<Db, 'insert' | 'execute'>, kind: K, payload: JobPayloads[K]): Promise<string> {
  const [j] = await db.insert(jobs).values({ kind, payload }).returning({ id: jobs.id });
  const id = j!.id;
  const isTx = typeof (db as { rollback?: unknown }).rollback === 'function'; // drizzle 트랜잭션에만 있다
  if (!isTx) await sendWakes([id], db); // 바로 커밋되는 한 문장
  else {
    const scope = scopes.get(db);
    if (scope) scope.ids.push(id);
    else await db.execute(sql`select pg_notify('lefa_jobs', ${id})`); // wakeAfterCommit을 거치지 않은 트랜잭션 (워커 · 스크립트): 전과 같이 트랜잭션 안에서 — 커밋될 때 간다
  }
  return id;
}
