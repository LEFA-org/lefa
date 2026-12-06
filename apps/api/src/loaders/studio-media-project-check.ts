import { requireViewer } from '@api/lib/auth';
import { getProject } from '@api/lib/media-projects';
import { mediaV2On } from '@api/lib/media-v2';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Media Lab v2 · 파일 확인 (D4 MLS03a · b · c): 고정한 모델 버전의 실제 변환 상태(변환 중 · 경고 · 실패)와 올린 파일. 주인만, 꺼져 있으면 404
export async function load({ params }: LoadArgs) {
  if (!mediaV2On()) notFound();
  const v = await requireViewer(`/studio/media/projects/${params.id ?? ''}/check`);
  const project = await getProject(v.id, params.id ?? '');
  if (!project) notFound();
  return { project: project! };
}
