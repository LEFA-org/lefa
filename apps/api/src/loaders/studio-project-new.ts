import { requireViewer } from '@api/lib/auth';

export async function load() {
  await requireViewer('/studio/projects/new');
  return {};
}
