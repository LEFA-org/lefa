import { requireViewer } from '@api/lib/auth';
import { feedback, studioProjects, studioStats } from '@api/lib/queries/studio';

export async function load() {
  const v = await requireViewer('/studio');
  const [s, projects, todo] = await Promise.all([studioStats(v.id), studioProjects(v.id), feedback(v.id)]);
  return { displayName: v.displayName, s, projects, todo };
}
