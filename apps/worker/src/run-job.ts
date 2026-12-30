// 가져온 작업 하나를 종류에 맞게 돌린다 — Node 워커(main.ts)와 컨테이너 진입점(container.ts)이 같이 쓴다
import type { Db } from '@lefa/db';
import { runJob, withLease, type Claimed } from '@lefa/pipeline';
import { runImportJob } from './imports';
import { buildExport } from '../../api/src/lib/data-export';
import { runCampaign } from '../../api/src/lib/campaign';
import { runPlan } from '../../api/src/lib/parts/plan';
import { runSellerPlans } from '../../api/src/lib/parts/seller-plans-job';

export async function runClaimed(db: Db, job: Claimed): Promise<void> {
  if (job.kind.startsWith('import_')) await runImportJob(db, job);
  else if (job.kind === 'wanted_optimize') await withLease(db, job, () => runPlan(String(job.payload.planId)), (e) => ({ status: 'failed', error: e.message }));
  else if (job.kind === 'wanted_optimize_sellers') await withLease(db, job, () => runSellerPlans(String(job.payload.planId)), (e) => ({ status: 'failed', error: e.message }));
  else if (job.kind === 'data_export') await withLease(db, job, () => buildExport(String(job.payload.exportId)), (e) => ({ status: 'failed', error: e.message }));
  else if (job.kind === 'send_campaign') await withLease(db, job, () => runCampaign(String(job.payload.campaignId)), (e) => ({ status: 'failed', error: e.message }));
  else await runJob(db, job);
}
