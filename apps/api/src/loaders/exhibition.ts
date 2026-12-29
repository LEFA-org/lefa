import { getViewer } from '@api/lib/auth';
import { creatorSpaceOn } from '@api/lib/creator-space';
import { exhibitionView } from '@api/lib/exhibitions';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// /exhibitions/:id (X01 관람 · 전시 모드). 볼 수 없으면 404
export async function load({ params }: LoadArgs) {
  if (!creatorSpaceOn()) notFound();
  const v = await getViewer();
  const e = await exhibitionView(v?.id ?? null, params.id ?? '');
  if (!e) notFound();
  return { e: e! };
}
