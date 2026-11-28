import { getViewer } from '@api/lib/auth';
import { profileByHandle } from '@api/lib/queries/creators';
import { postsByAuthor } from '@api/lib/queries/posts';
import { galleryProjects } from '@api/lib/queries/projects';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// /u/:handle 과 /@handle (:at) 둘 다 여기로. ~id 는 profileByHandle이 받는다
export async function load({ params, sp }: LoadArgs) {
  const handle = params.handle ?? (params.at?.startsWith('@') ? params.at.slice(1) : notFound());
  const viewer = await getViewer();
  const p = await profileByHandle(viewer?.id ?? null, handle);
  if (!p) notFound();
  const tab = sp.tab === 'posts' ? 'posts' as const : 'projects' as const;
  const [projects, posts] = await Promise.all([
    tab === 'projects' ? galleryProjects(viewer?.id ?? null, { ownerId: p.id, sort: 'recent' }, 60) : null,
    tab === 'posts' ? postsByAuthor(viewer?.id ?? null, p.id) : null,
  ]);
  return { p, tab, projects, posts, viewerId: viewer?.id ?? null };
}
