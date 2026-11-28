import { requireViewer } from '@api/lib/auth';
import { notFound } from '@api/request';
import { wantedList } from '@api/lib/queries/parts';
import type { LoadArgs } from '@api/wire';

export async function load({ params }: LoadArgs) {
  const id = params.id!;
  const v = await requireViewer(`/library/wanted/${id}`);
  const l = await wantedList(v.id, id); if (!l) notFound();
  return { l };
}
