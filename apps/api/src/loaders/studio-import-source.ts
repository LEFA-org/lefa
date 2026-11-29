import { requireViewer } from '@api/lib/auth';
import { notFound, redirect } from '@api/request';
import { ownImportJob } from '@api/lib/queries/imports';
import { importPath } from '@api/lib/import/steps';
import type { LoadArgs } from '@api/wire';
import { targetProject } from './studio-import-new';

// IMP-04 올리기 (Instagram 압축 · 내 파일). ?job=이면 파일을 기다리는 그 작업을 이어서
export async function load({ params, sp }: LoadArgs) {
  const provider = params.provider;
  if (provider !== 'instagram' && provider !== 'files') notFound();
  const v = await requireViewer(`/studio/import/new/${provider}`);
  const job = sp.job ? await ownImportJob(v.id, sp.job) : null;
  if (job && job.status !== 'created') redirect(importPath(job));
  return { provider: provider as 'instagram' | 'files', job, target: await targetProject(v.id, sp.project ?? job?.targetProjectId ?? undefined) };
}
