import { requireViewer } from '@api/lib/auth';
import { studioPosts } from '@api/lib/queries/studio';

export async function load() {
  const v = await requireViewer('/studio/posts');
  return { list: await studioPosts(v.id) };
}
