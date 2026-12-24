// 작업 워커: 큐를 비우고, 새 작업 알림(LISTEN lefa_jobs)이나 15초마다 다시 본다
import { connect } from '@lefa/db';
import { claim, litorPackBin, runJob, withLease } from '@lefa/pipeline';
import { runImportJob } from './imports';
import { sendNotificationMail } from './notify-mail';
import { sweep } from './sweep';
import { buildExport } from '../../api/src/lib/data-export';
import { runPlan } from '../../api/src/lib/parts/plan';
import { runSellerPlans } from '../../api/src/lib/parts/seller-plans-job';
import { assertEnv, lefaEnv, redact } from '../../api/src/lib/env';

assertEnv('worker'); // 배포 환경에서 빠진 설정이 있으면 멈춘다
const { db, client } = connect(process.env.DATABASE_URL);
let wake: (() => void) | null = null;
await client.listen('lefa_jobs', () => wake?.());
console.log(`worker ready (${lefaEnv()}) — converter ${litorPackBin()}`);

// 알림 메일 (notify-mail.ts) — 1분마다
const mail = setInterval(() => { sendNotificationMail(db).then((n) => n && console.log(`notification mail — ${n} sent`)).catch((e) => console.error('[mail]', e)); }, 60_000);
// 멈춘 업로드 다시 넣기 · 남은 원본 폴더 정리 (sweep.ts) — 5분마다
const tidy = setInterval(() => { sweep(db).then((r) => (r.requeued || r.removed) && console.log(`sweep — ${r.requeued} requeued, ${r.removed} folders removed`)).catch((e) => console.error('[sweep]', e)); }, 5 * 60_000);

let stopping = false;
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { stopping = true; wake?.(); });

while (!stopping) {
  const job = await claim(db);
  if (job) {
    const t = Date.now();
    if (job.kind.startsWith('import_')) await runImportJob(db, job);
    else if (job.kind === 'wanted_optimize') await withLease(db, job, () => runPlan(String(job.payload.planId)), (e) => ({ status: 'failed', error: e.message }));
    else if (job.kind === 'wanted_optimize_sellers') await withLease(db, job, () => runSellerPlans(String(job.payload.planId)), (e) => ({ status: 'failed', error: e.message }));
    else if (job.kind === 'data_export') await withLease(db, job, () => buildExport(String(job.payload.exportId)), (e) => ({ status: 'failed', error: e.message }));
    else await runJob(db, job);
    console.log(redact(`${job.kind} ${JSON.stringify(job.payload)} — ${Date.now() - t}ms`));
    continue;
  }
  await new Promise<void>((r) => { wake = r; setTimeout(r, 15_000); });
  wake = null;
}
clearInterval(mail); clearInterval(tidy);
await client.end();
