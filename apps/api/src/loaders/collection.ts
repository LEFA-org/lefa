import { getViewer } from '@api/lib/auth';
import { collectionView } from '@api/lib/collections';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// /collections/:id — 비공개면 주인만 (03-10)
export async function load({ params }: LoadArgs) {
  const v = await getViewer();
  const c = await collectionView(v?.id ?? null, params.id!);
  if (!c) notFound();
  return { c };
}
