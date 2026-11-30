import { notFound } from '@api/request';
import { requireViewer } from '@api/lib/auth';
import { projectById } from '@api/lib/queries/project';
import { mediaChanges } from '@api/lib/published-media';
import { projectEditExtras, projectPhotos, versionsFor } from '@api/lib/queries/studio';
import { sourcesFor } from '@api/lib/queries/imports';
import type { LoadArgs } from '@api/wire';

export async function load({ params, sp }: LoadArgs) {
  const id = params.id!;
  const v = await requireViewer(`/studio/projects/${id}`);
  const p = await projectById(v.id, id);
  if (!p || !p.isOwner) notFound();
  const [own, extras, versions, changes, links] = await Promise.all([projectPhotos(p.id), projectEditExtras(p.id), versionsFor(v.id, p.id), mediaChanges(p.id), sourcesFor(p.id)]);
  return { p, own, links, created: !!sp.created, ...extras, changes, versions: versions?.versions ?? [], viewer: { id: v.id, handle: v.handle, displayName: v.displayName, avatarKey: v.avatarKey } };
}
