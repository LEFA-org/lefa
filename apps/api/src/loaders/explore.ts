import { getViewer } from '@api/lib/auth';
import { creators } from '@api/lib/queries/creators';
import { trendingTags } from '@api/lib/queries/discovery';
import { feedPosts } from '@api/lib/queries/posts';
import { categories, galleryProjects } from '@api/lib/queries/projects';
import type { LoadArgs } from '@api/wire';

export type ExploreTab = 'for-you' | 'following' | 'trending';

export async function load({ sp }: LoadArgs) {
  const viewer = await getViewer();
  const tab = (['for-you', 'following', 'trending'].includes(sp.tab ?? '') ? sp.tab : 'for-you') as ExploreTab;
  if (sp.view === 'gallery') {
    const [{ items, total }, cats] = await Promise.all([
      galleryProjects(viewer?.id ?? null, { category: sp.category, has3d: sp['3d'] === '1', buildable: sp.buildable === '1', sort: (sp.sort as 'recent' | 'popular') ?? 'recommended' }),
      categories(),
    ]);
    return { view: 'gallery' as const, tab, items, total, cats };
  }
  const [posts, suggested, cats, tags] = await Promise.all([feedPosts(viewer?.id ?? null, tab), creators(viewer?.id ?? null, 'recommended', undefined, 4), categories(), trendingTags()]);
  return { view: 'feed' as const, tab, posts, suggested, cats, tags, viewerId: viewer?.id ?? null, signedIn: !!viewer };
}
