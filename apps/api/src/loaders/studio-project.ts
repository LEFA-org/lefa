import { notFound } from '@api/request';
import { requireViewer } from '@api/lib/auth';
import { projectById } from '@api/lib/queries/project';
import { projectPhotos } from '@api/lib/queries/studio';
import type { LoadArgs } from '@api/wire';

export async function load({ params, sp }: LoadArgs) {
  const id = params.id!;
  const v = await requireViewer(`/studio/projects/${id}`);
  const p = await projectById(v.id, id);
  if (!p || !p.isOwner) notFound();
  return { p, own: await projectPhotos(p.id), created: !!sp.created };
}
