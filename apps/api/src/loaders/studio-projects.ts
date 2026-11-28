import { requireViewer } from '@api/lib/auth';
import { studioProjects } from '@api/lib/queries/studio';

export async function load() {
  const v = await requireViewer('/studio/projects');
  return { list: await studioProjects(v.id) };
}
