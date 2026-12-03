import { notFound } from '@api/request';
import { requireViewer } from '@api/lib/auth';
import { projectById } from '@api/lib/queries/project';
import { mediaChanges } from '@api/lib/published-media';
import { partsOverview, projectEditExtras, projectPhotos, versionsFor } from '@api/lib/queries/studio';
import { sourcesFor } from '@api/lib/queries/imports';
import { ownerLinks } from '@api/lib/external-links';
import type { LoadArgs } from '@api/wire';

export async function load({ params, sp }: LoadArgs) {
  const id = params.id!;
  const v = await requireViewer(`/studio/projects/${id}`);
  const p = await projectById(v.id, id);
  if (!p || !p.isOwner) notFound();
  const [own, extras, versions, changes, links] = await Promise.all([projectPhotos(p.id), projectEditExtras(p.id), versionsFor(v.id, p.id), mediaChanges(p.id), sourcesFor(p.id)]);
  const externalLinks = await ownerLinks(p.id); // 판매 · 받기 링크 (S1 · components/studio/ExternalLinks)
  const parts = await partsOverview(p.current?.id ?? null); // Parts 탭 (D1 · WE03)
  return { p, own, links, created: !!sp.created, ...extras, changes, versions: versions?.versions ?? [], externalLinks, parts, viewer: { id: v.id, handle: v.handle, displayName: v.displayName, avatarKey: v.avatarKey } };
}
