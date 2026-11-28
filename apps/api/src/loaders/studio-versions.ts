import { notFound } from '@api/request';
import { requireViewer } from '@api/lib/auth';
import { versionsFor } from '@api/lib/queries/studio';
import type { LoadArgs } from '@api/wire';

export async function load({ params }: LoadArgs) {
  const id = params.id!;
  const v = await requireViewer(`/studio/projects/${id}/versions`);
  const r = await versionsFor(v.id, id);
  if (!r) notFound();
  return r;
}
