import { getViewer } from '@api/lib/auth';
import { creators, type CreatorSort } from '@api/lib/queries/creators';
import type { LoadArgs } from '@api/wire';

const SORTS: CreatorSort[] = ['recommended', 'popular', 'new'];

export async function load({ sp }: LoadArgs) {
  const sort = SORTS.find((s) => s === sp.sort) ?? 'recommended';
  const viewer = await getViewer();
  return { sort, viewerId: viewer?.id ?? null, list: await creators(viewer?.id ?? null, sort) };
}
