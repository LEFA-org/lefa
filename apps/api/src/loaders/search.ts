import { getViewer } from '@api/lib/auth';
import { creators } from '@api/lib/queries/creators';
import { trendingTags } from '@api/lib/queries/discovery';
import { searchPosts } from '@api/lib/queries/posts';
import { categories, galleryProjects } from '@api/lib/queries/projects';
import type { LoadArgs } from '@api/wire';

export const TABS = [['all', 'All'], ['projects', 'Projects'], ['posts', 'Posts'], ['creators', 'Creators']] as const;
export type SearchTab = (typeof TABS)[number][0];

export async function load({ sp }: LoadArgs) {
  const q = (sp.q ?? '').trim().slice(0, 100);
  const tab = (TABS.find(([t]) => t === sp.tab)?.[0] ?? 'all') as SearchTab;
  if (!q) return { q, tab, tags: await trendingTags(12), vid: null, projects: null, posts: null, people: null, cats: null };
  const viewer = await getViewer(); const vid = viewer?.id ?? null;
  const [projects, posts, people, cats] = await Promise.all([
    tab === 'all' || tab === 'projects' ? galleryProjects(vid, { q, category: sp.category, has3d: sp['3d'] === '1', buildable: sp.buildable === '1', sort: (sp.sort as 'recent' | 'popular') ?? 'recommended' }, tab === 'all' ? 6 : 60) : null,
    tab === 'all' || tab === 'posts' ? searchPosts(vid, q, tab === 'all' ? 3 : 30) : null,
    tab === 'all' || tab === 'creators' ? creators(vid, 'popular', q, tab === 'all' ? 4 : 40) : null,
    tab === 'projects' ? categories() : null,
  ]);
  return { q, tab, tags: null, vid, projects, posts, people, cats };
}
