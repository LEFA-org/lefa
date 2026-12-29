import { requireViewer } from '@api/lib/auth';
import { creatorSpaceOn } from '@api/lib/creator-space';
import { publishState } from '@api/lib/work-publish';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// 게시 확인 (S04, /studio/projects/:id/publish). 작품 주인만 — 남의 작품은 404. CREATOR_SPACE_ENABLED가 꺼져 있으면 404
export async function load({ params }: LoadArgs) {
  if (!creatorSpaceOn()) notFound();
  const id = params.id ?? '';
  const v = await requireViewer(`/studio/projects/${id}/publish`);
  const state = await publishState(v.id, id);
  if (!state) notFound();
  return { state: state! };
}
