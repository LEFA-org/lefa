import { requireViewer } from '@api/lib/auth';
import { creatorSpaceOn } from '@api/lib/creator-space';
import { myWorks } from '@api/lib/creator-works';
import { exhibitionDraft, today } from '@api/lib/exhibitions';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// /studio/portfolio/exhibitions/new · :id (X02). 주인만 — 남의 것 · 없는 것은 404
export async function load({ params }: LoadArgs) {
  if (!creatorSpaceOn()) notFound();
  const isNew = !params.id || params.id === 'new';
  const v = await requireViewer(`/studio/portfolio/exhibitions/${params.id ?? 'new'}`);
  const exhibition = isNew ? null : await exhibitionDraft(v.id, params.id!);
  if (!isNew && !exhibition) notFound();
  return { exhibition, works: await myWorks(v.id), today: today() };
}
