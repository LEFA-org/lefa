import { requireViewer } from '@api/lib/auth';
import { listJobs } from '@api/lib/media-jobs';
import { getProject } from '@api/lib/media-projects';
import { mediaV2On } from '@api/lib/media-v2';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Media Lab v2 · 이 프로젝트의 내보내기 (D4 MLS05 Outputs). 주인만, 꺼져 있으면 404. 파일은 서버에 없다 — 내려받기는 그 기기의 브라우저 저장소에서
export async function load({ params }: LoadArgs) {
  if (!mediaV2On()) notFound();
  const v = await requireViewer(`/studio/media/projects/${params.id ?? ''}/exports`);
  const project = await getProject(v.id, params.id ?? '');
  if (!project) notFound();
  return { project: project!, jobs: await listJobs(v.id, 60, project!.id), creator: v.displayName };
}
