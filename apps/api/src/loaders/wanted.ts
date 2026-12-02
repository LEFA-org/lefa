import { requireViewer } from '@api/lib/auth';
import { notFound } from '@api/request';
import { wantedList } from '@api/lib/queries/parts';
import { wantedPlanState } from '@api/lib/parts/wanted-edits';
import type { LoadArgs } from '@api/wire';

export async function load({ params }: LoadArgs) {
  const id = params.id!;
  const v = await requireViewer(`/library/wanted/${id}`);
  const l = await wantedList(v.id, id); if (!l) notFound();
  return { l, plan: await wantedPlanState(v.id, l) };
}
