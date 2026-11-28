import { requireViewer } from '@api/lib/auth';
import { studioProjects } from '@api/lib/queries/studio';
import type { LoadArgs } from '@api/wire';

export async function load({ sp }: LoadArgs) {
  const v = await requireViewer('/studio/posts/new');
  const projects = await studioProjects(v.id);
  return { presetProject: sp.project, projects: projects.map((p) => ({ id: p.id, title: p.title, has3d: p.current !== null })) };
}
