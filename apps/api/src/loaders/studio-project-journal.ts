import { requireViewer } from '@api/lib/auth';
import { creatorSpaceOn } from '@api/lib/creator-space';
import { journalView } from '@api/lib/journal';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// 제작 일지 (J01). 작품 주인만 — 남의 작품은 404. CREATOR_SPACE_ENABLED가 꺼져 있으면 404
export async function load({ params }: LoadArgs) {
  if (!creatorSpaceOn()) notFound();
  const id = params.id ?? '';
  const v = await requireViewer(`/studio/projects/${id}`);
  const journal = await journalView(v.id, id);
  if (!journal) notFound();
  return journal;
}
