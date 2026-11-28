import { getViewer } from '@api/lib/auth';
import { pinsFor } from '@api/lib/pins';
import { threads } from '@api/lib/queries/comments';
import { postById } from '@api/lib/queries/posts';
import { revisionAccess } from '@api/lib/queries/revisions';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

export async function load({ params, sp }: LoadArgs) {
  const viewer = await getViewer();
  const p = await postById(viewer?.id ?? null, params.id!);
  if (!p) notFound();
  const comments = await threads(viewer?.id ?? null, 'post', p.id);
  const access = p.revision ? await revisionAccess(viewer?.id ?? null, p.revision.id) : null;
  const mode = (sp.mode === '3d' || p.media.length === 0) && p.has3d && access?.canView ? '3d' as const : 'photos' as const;
  return { p, comments, pins: p.revision ? pinsFor(comments, p.revision.id) : [], access, mode, signedIn: !!viewer, mine: viewer?.id === p.author.id, pin: sp.pin, pose: sp.pose };
}
