import { requireViewer } from '@api/lib/auth';
import { creatorSpaceOn } from '@api/lib/creator-space';
import { ownedWork } from '@api/lib/media-projects';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// 제작 일지 (J01). 작품 주인만 — 남의 작품은 404. CREATOR_SPACE_ENABLED가 꺼져 있으면 404. 기록 읽기는 J01 갈래가 더한다
export async function load({ params }: LoadArgs) {
  if (!creatorSpaceOn()) notFound();
  const id = params.id ?? '';
  const v = await requireViewer(`/studio/projects/${id}`);
  if (!(await ownedWork(v.id, id))) notFound();
  return { workId: id };
}
