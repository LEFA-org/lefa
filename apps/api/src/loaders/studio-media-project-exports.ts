import { requireViewer } from '@api/lib/auth';
import { listJobs } from '@api/lib/media-jobs';
import { getProject } from '@api/lib/media-projects';
import { outputSpace, savedOutputs } from '@api/lib/media-outputs';
import { mediaV2On } from '@api/lib/media-v2';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Media Lab v2 · 이 프로젝트의 내보내기 (D4 MLS05 Outputs). 주인만, 꺼져 있으면 404. 파일은 기본으로 만든 기기의 브라우저 저장소에 — 주인이 계정에 보관한 것(saved)은 어느 기기에서나 받는다
export async function load({ params }: LoadArgs) {
  if (!mediaV2On()) notFound();
  const v = await requireViewer(`/studio/media/projects/${params.id ?? ''}/exports`);
  const project = await getProject(v.id, params.id ?? '');
  if (!project) notFound();
  const jobs = await listJobs(v.id, 60, project!.id);
  return { project: project!, jobs, creator: v.displayName, saved: await savedOutputs(v.id, jobs.map((j) => j.id)), space: await outputSpace(v.id) };
}
