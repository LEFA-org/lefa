// 외부 콘텐츠 가져오기 작업 (Studio › Import) — 실제 일은 apps/api의 가져오기 코드가 한다
import { eq } from 'drizzle-orm';
import { importJobs, jobs, type Db } from '@lefa/db';
import type { Claimed } from '@lefa/pipeline';
import { fetchImport, processImport } from '../../api/src/lib/import/run';

export async function runImportJob(db: Db, job: Claimed): Promise<void> {
  const { jobId } = job.payload as { jobId: string };
  try {
    if (job.kind === 'import_fetch') await fetchImport(jobId);
    else if (job.kind === 'import_process') await processImport(jobId);
    else throw new Error(`Unknown job kind ${job.kind}`);
    await db.update(jobs).set({ status: 'done', error: null }).where(eq(jobs.id, job.id));
  } catch (e) {
    // 가져오기는 다시 돌리지 않는다 — 사용자가 화면에서 다시 시도한다
    await db.update(jobs).set({ status: 'failed', error: (e as Error).message, lockedAt: null }).where(eq(jobs.id, job.id));
    await db.update(importJobs).set({ status: 'failed', error: (e as Error).message, updatedAt: new Date() }).where(eq(importJobs.id, jobId));
  }
}
