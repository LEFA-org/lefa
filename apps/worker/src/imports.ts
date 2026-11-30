// 외부 콘텐츠 가져오기 작업 (Studio › Import) — 실제 일은 apps/api의 가져오기 코드가 한다
import { eq } from 'drizzle-orm';
import { importJobs, type Db } from '@lefa/db';
import { withLease, type Claimed } from '@lefa/pipeline';
import { fetchImport, processImport } from '../../api/src/lib/import/run';
import { runAiSuggestions } from '../../api/src/lib/ai/suggest';

export async function runImportJob(db: Db, job: Claimed): Promise<void> {
  const { jobId } = job.payload as { jobId: string };
  // AI 제안은 실패해도 가져오기를 실패로 만들지 않는다 (상태는 stats.ai에)
  if (job.kind === 'import_ai') {
    const { step, ids } = job.payload as { step: 'classify' | 'organize'; ids?: string[] };
    await withLease(db, job, () => runAiSuggestions(jobId, step, ids ?? []), (e) => ({ status: 'failed', error: e.message }));
    return;
  }
  let failure: string | null = null;
  const mine = await withLease(db, job, async () => {
    if (job.kind === 'import_fetch') await fetchImport(jobId);
    else if (job.kind === 'import_process') await processImport(jobId);
    else throw new Error(`Unknown job kind ${job.kind}`);
  }, (e) => { failure = e.message; return { status: 'failed', error: e.message }; }); // 가져오기는 다시 돌리지 않는다 — 사용자가 화면에서 다시 시도한다
  if (mine && failure) await db.update(importJobs).set({ status: 'failed', error: failure, updatedAt: new Date() }).where(eq(importJobs.id, jobId));
}
