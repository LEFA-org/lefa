import { notFound } from '@api/request';
import { requireViewer } from '@api/lib/auth';
import { postForEdit, projectsForPosts } from '@api/lib/queries/studio';
import type { LoadArgs } from '@api/wire';

export async function load({ params }: LoadArgs) {
  const id = params.id!;
  const v = await requireViewer(`/studio/posts/${id}`);
  const [post, projects] = await Promise.all([postForEdit(v.id, id), projectsForPosts(v.id)]);
  if (!post) notFound();
  return { post, projects, viewer: { id: v.id, handle: v.handle, displayName: v.displayName, avatarKey: v.avatarKey } };
}
