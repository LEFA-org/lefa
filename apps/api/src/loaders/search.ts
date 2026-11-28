import { getViewer } from '@api/lib/auth';
import { creatorCount, creators } from '@api/lib/queries/creators';
import { trendingTags } from '@api/lib/queries/discovery';
import { searchPostCount, searchPosts } from '@api/lib/queries/posts';
import { categories, galleryProjects } from '@api/lib/queries/projects';
import type { LoadArgs } from '@api/wire';

export type SearchTab = 'posts' | 'projects' | 'creators';
const TABS: SearchTab[] = ['posts', 'projects', 'creators'];

// 검색 결과 (E0_search): 글 · 프로젝트 · 창작자 탭마다 개수. 탭을 안 고르면 프로젝트, 없으면 결과가 있는 첫 탭
export async function load({ sp }: LoadArgs) {
  const q = (sp.q ?? '').trim().slice(0, 100);
  const vid = (await getViewer())?.id ?? null;
  if (!q) {
    const [tags, popular] = await Promise.all([trendingTags(12), galleryProjects(vid, { sort: 'popular' }, 6)]);
    return { q, tab: 'projects' as SearchTab, tags, vid, counts: null, projects: null, posts: null, people: null, cats: null, popular: popular.items, tryWords: [] };
  }
  const filters = { q, category: sp.category, has3d: sp['3d'] === '1', buildable: sp.buildable === '1', sort: (sp.sort as 'recent' | 'popular') ?? 'recommended' } as const;
  const [projectAll, postCount, peopleCount] = await Promise.all([galleryProjects(vid, { q }, 1), searchPostCount(vid, q), creatorCount(vid, q)]);
  const counts = { posts: postCount, projects: projectAll.total, creators: peopleCount };
  const picked = TABS.find((t) => t === sp.tab);
  const tab: SearchTab = picked ?? (counts.projects ? 'projects' : TABS.find((t) => counts[t] > 0) ?? 'projects');
  const [projects, posts, people, cats] = await Promise.all([
    tab === 'projects' ? galleryProjects(vid, filters, 60) : null,
    tab === 'posts' ? searchPosts(vid, q, 30) : null,
    tab === 'creators' ? creators(vid, 'popular', q, 40) : null,
    tab === 'projects' ? categories() : null,
  ]);
  const none = counts.posts + counts.projects + counts.creators === 0;
  // 결과가 없을 때: 인기 프로젝트 + 검색어를 쪼갠 낱말과 인기 태그로 "Try" 제안
  const [popular, tags] = none ? await Promise.all([galleryProjects(vid, { sort: 'popular' }, 3), trendingTags(4)]) : [null, null];
  const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  const tryWords = none ? [...new Set([...(words.length > 1 ? words : []), ...(tags ?? [])])].filter((w) => w !== q.toLowerCase()).slice(0, 4) : [];
  return { q, tab, tags: null, vid, counts, projects, posts, people, cats, popular: popular?.items ?? null, tryWords };
}
