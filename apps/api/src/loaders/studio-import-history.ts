import { requireViewer } from '@api/lib/auth';
import { listImportJobs } from '@api/lib/queries/imports';
import { isActive } from '@api/lib/import/steps';
import type { LoadArgs } from '@api/wire';

// IMP-11 이력
export async function load({ sp }: LoadArgs) {
  const v = await requireViewer('/studio/import/history');
  const all = await listImportJobs(v.id, {}, 500);
  const source = ['instagram', 'files'].includes(sp.source ?? '') ? sp.source! : '';
  const status = ['active', 'complete', 'partial', 'failed', 'cancelled'].includes(sp.status ?? '') ? sp.status! : '';
  const list = all.filter((j) => (!source || j.source === source) && (!status || (status === 'active' ? isActive(j.status) : j.status === status)));
  return { list, source, status, counts: { all: all.length, active: all.filter((j) => isActive(j.status)).length, complete: all.filter((j) => j.status === 'complete').length, failed: all.filter((j) => j.status === 'failed' || j.status === 'partial').length } };
}
