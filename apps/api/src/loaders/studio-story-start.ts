import { requireViewer } from '@api/lib/auth';
import { creatorSpaceOn } from '@api/lib/creator-space';
import { storyStart } from '@api/lib/story-start';
import { notFound, redirect } from '@api/request';
import type { LoadArgs } from '@api/wire';

// 스토리 시작 흐름 (/studio/projects/:id/story/start). 작품 주인만 — 남의 작품은 404. CREATOR_SPACE_ENABLED가 꺼져 있으면 404.
// 이미 스토리가 있으면 덮어쓰지 않고 스토리 편집으로 보낸다
export async function load({ params }: LoadArgs) {
  if (!creatorSpaceOn()) notFound();
  const id = params.id ?? '';
  const v = await requireViewer(`/studio/projects/${id}/story/start`);
  const data = await storyStart(v.id, id);
  if (!data) notFound();
  if (data === 'exists') redirect(`/studio/projects/${id}/story`);
  return data!;
}
