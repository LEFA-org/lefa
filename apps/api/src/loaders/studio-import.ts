import { requireViewer } from '@api/lib/auth';
import { importOverview, listImportJobs } from '@api/lib/queries/imports';
import { isActive } from '@api/lib/import/steps';

// IMP-01 개요: 숫자 · 진행 중 · 최근
export async function load() {
  const v = await requireViewer('/studio/import');
  const jobs = await listImportJobs(v.id, {}, 50);
  return { overview: await importOverview(v.id), active: jobs.filter((j) => isActive(j.status)).slice(0, 5), recent: jobs.filter((j) => !isActive(j.status)).slice(0, 5), total: jobs.length };
}
