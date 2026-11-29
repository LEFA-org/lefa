import { requireViewer } from '@api/lib/auth';
import { notFound } from '@api/request';
import { importJobDetail } from '@api/lib/queries/imports';
import type { LoadArgs } from '@api/wire';

// IMP-12 작업 상세
export async function load({ params }: LoadArgs) {
  const v = await requireViewer(`/studio/import/history/${params.jobId}`);
  const d = await importJobDetail(v.id, params.jobId ?? '');
  if (!d) notFound();
  return d;
}
