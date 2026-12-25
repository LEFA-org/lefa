// 변환 다시 하기 · 취소 — Litor API (routes/litor/revisions.ts)가 쓴다. 주인 확인은 부르는 쪽이 한다.
// 상태: uploaded · converting --취소--> failed(step cancelled) --다시--> uploaded --워커--> converting --> ready | failed
// 워커는 변환을 시작할 때 · 진행을 올릴 때마다 상태를 보고, 취소됐으면 변환기를 멈추고 결과를 버린다 (pipeline convertRevision)
import { and, desc, eq, sql } from 'drizzle-orm';
import { jobs, revisions } from '@lefa/db';
import { enqueue } from '@lefa/pipeline/enqueue';
import { CANCELLED_STEP } from '@lefa/pipeline/revisions';
import { db } from './db';
import { MAX_PENDING_CONVERSIONS } from './limits';
import { exists } from './storage';

type Rev = typeof revisions.$inferSelect;
export type ConversionResult =
  | { ok: true; revision: Rev; changed: boolean }
  | { ok: false; status: 404 | 409 | 429; error: string; code?: 'already_converted' | 'not_converting' | 'still_stopping' | 'source_missing'; revision?: Rev };

const at = () => new Date().toISOString();
const byNumber = async (projectId: string, number: number) =>
  (await db.select().from(revisions).where(and(eq(revisions.projectId, projectId), eq(revisions.number, number))))[0] ?? null;

/** 이 버전의 변환 작업이 도는 중인지 (워커가 죽어 10분 넘게 잠긴 것은 빼고 — 그건 다시 가져간다) */
async function running(revisionId: string): Promise<boolean> {
  const [j] = await db.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.kind, 'convert_revision'), eq(jobs.status, 'running'), sql`${jobs.payload}->>'revisionId' = ${revisionId}`,
    sql`${jobs.lockedAt} > now() - interval '10 minutes'`)).limit(1);
  return !!j;
}

export const isCancelled = (r: Pick<Rev, 'status' | 'failure'>) => r.status === 'failed' && r.failure?.step === CANCELLED_STEP;

/**
 * 기다리거나 도는 변환을 멈춘다. 버전은 남는다 (failed, step cancelled): 번호 · 원본이 그대로라 다시 할 수 있다.
 * 이미 취소된 것은 그대로 성공 (같은 요청을 두 번 보내도 된다). 변환이 끝났거나 실패한 것은 409
 */
export async function cancelConversion(projectId: string, number: number): Promise<ConversionResult> {
  const [rv] = await db.update(revisions)
    .set({ status: 'failed', failure: { step: CANCELLED_STEP, message: 'The conversion was cancelled.' }, progress: { stage: 'convert', pct: 0, at: at() } })
    .where(and(eq(revisions.projectId, projectId), eq(revisions.number, number), sql`${revisions.status} in ('uploaded', 'converting')`)).returning();
  if (rv) {
    // 아직 기다리는 작업은 돌지 않게 (지우지 않는다 — 다시 할 때 처음의 뜻을 읽는다). 도는 작업은 워커가 알아채고 멈춘다
    await db.update(jobs).set({ status: 'failed', error: 'cancelled' })
      .where(and(eq(jobs.kind, 'convert_revision'), eq(jobs.status, 'queued'), sql`${jobs.payload}->>'revisionId' = ${rv.id}`));
    return { ok: true, revision: rv, changed: true };
  }
  const had = await byNumber(projectId, number);
  if (!had) return { ok: false, status: 404, error: `Version ${number} not found.` };
  if (isCancelled(had)) return { ok: true, revision: had, changed: false };
  if (had.status === 'ready') return { ok: false, status: 409, error: `Version ${number} is already converted, so there is nothing to cancel.`, code: 'already_converted', revision: had };
  return { ok: false, status: 409, error: `Version ${number} isn’t converting, so there is nothing to cancel.`, code: 'not_converting', revision: had };
}

/**
 * 실패하거나 취소된 변환을 처음부터 다시. 처음 올릴 때 정한 것(현재 버전으로 만들지, Sync인지)을 그대로 쓴다.
 * 이미 기다리거나 도는 중이면 그대로 성공 (두 번 눌러도 한 번). 변환이 끝난 것은 409, 취소한 변환이 아직 멈추는 중이면 409
 */
export async function retryConversion(ownerId: string, projectId: string, number: number): Promise<ConversionResult> {
  const rv = await byNumber(projectId, number);
  if (!rv) return { ok: false, status: 404, error: `Version ${number} not found.` };
  if (rv.status === 'uploaded' || rv.status === 'converting') return { ok: true, revision: rv, changed: false };
  if (rv.status === 'ready') return { ok: false, status: 409, error: `Version ${number} is already converted.`, code: 'already_converted', revision: rv };
  if (await running(rv.id)) return { ok: false, status: 409, error: `Version ${number} is still stopping. Try again in a moment.`, code: 'still_stopping', revision: rv };
  if ((await exists(rv.sourceFileKey)) === null) return { ok: false, status: 409, error: `The uploaded file for version ${number} is missing, so it can’t be converted again. Upload it again instead.`, code: 'source_missing', revision: rv };
  const [pending] = await db.execute(sql`select count(*)::int as n from revisions r join projects p on p.id = r.project_id where p.owner_id = ${ownerId} and r.status in ('uploaded', 'converting')`) as unknown as { n: number }[];
  if ((pending?.n ?? 0) >= MAX_PENDING_CONVERSIONS) return { ok: false, status: 429, error: `You have ${MAX_PENDING_CONVERSIONS} versions still converting — wait for them to finish first.` };
  // 처음 작업의 뜻: 없으면(오래돼 지워졌으면) Sync — 남에게 보이는 것을 바꾸지 않는다
  const [last] = await db.select({ payload: jobs.payload }).from(jobs).where(and(eq(jobs.kind, 'convert_revision'), sql`${jobs.payload}->>'revisionId' = ${rv.id}`)).orderBy(desc(jobs.createdAt)).limit(1);
  const makeCurrent = last?.payload.makeCurrent === true;
  const sync = last ? last.payload.sync === true : true;
  const out = await db.transaction(async (tx) => {
    const [again] = await tx.update(revisions).set({ status: 'uploaded', failure: null, progress: { stage: 'parse', pct: 0, at: at() } })
      .where(and(eq(revisions.id, rv.id), eq(revisions.status, 'failed'))).returning();
    if (!again) return null;
    await enqueue(tx, 'convert_revision', { revisionId: rv.id, makeCurrent, sync: makeCurrent ? undefined : sync });
    return again;
  });
  if (!out) return { ok: true, revision: (await byNumber(projectId, number)) ?? rv, changed: false }; // 그 사이 다른 요청이 먼저 했다
  return { ok: true, revision: out, changed: true };
}
