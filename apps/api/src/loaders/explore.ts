import { getViewer } from '@api/lib/auth';
import { showWelcomeImport } from '@api/lib/hints';
import { creators } from '@api/lib/queries/creators';
import { trendingTags } from '@api/lib/queries/discovery';
import { feedPostsFiltered, type FeedFilters } from '@api/lib/queries/posts';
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
  const filters: FeedFilters = { kind: (['progress', 'showcase', 'general'] as const).find((k) => k === sp.kind), has3d: sp['3d'] === '1', category: sp.category || undefined };
  const [posts, suggested, cats, tags, welcome] = await Promise.all([feedPostsFiltered(viewer?.id ?? null, tab, filters), creators(viewer?.id ?? null, 'recommended', undefined, 4), categories(), trendingTags(),
    viewer ? showWelcomeImport(viewer.id) : false]);
  return { view: 'feed' as const, tab, filters, posts, suggested, cats, tags, viewerId: viewer?.id ?? null, signedIn: !!viewer, welcome: welcome ? { name: viewer!.displayName.split(' ')[0] || viewer!.displayName } : null };
}
