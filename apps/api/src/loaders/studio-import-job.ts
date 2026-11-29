import { requireViewer } from '@api/lib/auth';
import { notFound, redirect } from '@api/request';
import { importJobDetail } from '@api/lib/queries/imports';
import { importPath } from '@api/lib/import/steps';
import type { LoadArgs } from '@api/wire';

// /studio/import/:jobId — 수집 중(IMP-05)이면 여기서 보여 주고, 아니면 맞는 단계로
export async function load({ params }: LoadArgs) {
  const v = await requireViewer(`/studio/import/${params.jobId}`);
  const d = await importJobDetail(v.id, params.jobId ?? '');
  if (!d) notFound();
  if (d.job.status !== 'fetching') redirect(importPath(d.job));
  return { job: d.job, items: d.items.length };
}
