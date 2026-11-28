import { notFound } from '@api/request';
import { requireViewer } from '@api/lib/auth';
import { postForEdit, studioProjects } from '@api/lib/queries/studio';
import type { LoadArgs } from '@api/wire';

export async function load({ params }: LoadArgs) {
  const id = params.id!;
  const v = await requireViewer(`/studio/posts/${id}`);
  const [post, projects] = await Promise.all([postForEdit(v.id, id), studioProjects(v.id)]);
  if (!post) notFound();
  return { post, projects: projects.map((p) => ({ id: p.id, title: p.title, has3d: p.current !== null })) };
}
