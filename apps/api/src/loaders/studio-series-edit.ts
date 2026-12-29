import { requireViewer } from '@api/lib/auth';
import { creatorSpaceOn } from '@api/lib/creator-space';
import { myWorks } from '@api/lib/creator-works';
import { seriesDraft } from '@api/lib/series';
import { profileHref } from '@api/lib/view';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// /studio/portfolio/series/new · :id (A04). 주인만 — 남의 것 · 없는 것은 404
export async function load({ params }: LoadArgs) {
  if (!creatorSpaceOn()) notFound();
  const isNew = !params.id || params.id === 'new';
  const v = await requireViewer(`/studio/portfolio/series/${params.id ?? 'new'}`);
  const series = isNew ? null : await seriesDraft(v.id, params.id!);
  if (!isNew && !series) notFound();
  return { series, works: await myWorks(v.id), publicBase: profileHref(v) };
}
