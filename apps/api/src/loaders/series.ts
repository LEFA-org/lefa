import { getViewer } from '@api/lib/auth';
import { creatorSpaceOn } from '@api/lib/creator-space';
import { seriesView } from '@api/lib/series';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// /@handle/series/:id (:at) · /u/:handle/series/:id (A03). 볼 수 없으면 404
export async function load({ params }: LoadArgs) {
  if (!creatorSpaceOn()) notFound();
  const handle = params.handle ?? (params.at?.startsWith('@') ? params.at.slice(1) : notFound());
  const v = await getViewer();
  const s = await seriesView(v?.id ?? null, params.id ?? '', handle);
  if (!s) notFound();
  return { s: s! };
}
