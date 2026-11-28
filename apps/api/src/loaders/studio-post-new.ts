import { requireViewer } from '@api/lib/auth';
import { projectsForPosts } from '@api/lib/queries/studio';
import type { LoadArgs } from '@api/wire';

export async function load({ sp }: LoadArgs) {
  const v = await requireViewer('/studio/posts/new');
  return { presetProject: sp.project, projects: await projectsForPosts(v.id), viewer: { id: v.id, handle: v.handle, displayName: v.displayName, avatarKey: v.avatarKey } };
}
