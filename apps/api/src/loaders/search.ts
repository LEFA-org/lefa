import { getViewer } from '@api/lib/auth';
import { creatorCount, creators } from '@api/lib/queries/creators';
import { padTags } from '@api/lib/default-tags';
import { spellingSuggestion, trendingTags } from '@api/lib/queries/discovery';
import { searchPostCount, searchPosts } from '@api/lib/queries/posts';
import { categories, galleryProjects } from '@api/lib/queries/projects';
import type { LoadArgs } from '@api/wire';

export type SearchTab = 'posts' | 'projects' | 'creators';
const TABS: SearchTab[] = ['posts', 'projects', 'creators'];

// 검색 결과 (E0_search): 글 · 프로젝트 · 창작자 탭마다 개수. 탭을 안 고르면 프로젝트, 없으면 결과가 있는 첫 탭
export async function load({ sp }: LoadArgs) {
  let q = (sp.q ?? '').trim().slice(0, 100);
  const vid = (await getViewer())?.id ?? null;
  if (!q) {
    const [realTags, popular] = await Promise.all([trendingTags(12), galleryProjects(vid, { sort: 'popular' }, 6)]);
    const tags = padTags(realTags, 12); // 모자라면 기본 태그로 채운다
    return { q, typed: null, tab: 'projects' as SearchTab, tags, vid, counts: null, projects: null, posts: null, people: null, cats: null, popular: popular.items, tryWords: [] };
  }
  const counted = async (term: string) => {
    const [projectAll, postCount, peopleCount] = await Promise.all([galleryProjects(vid, { q: term }, 1), searchPostCount(vid, term), creatorCount(vid, term)]);
    return { posts: postCount, projects: projectAll.total, creators: peopleCount };
  };
  let counts = await counted(q);
  // 결과가 하나도 없으면 비슷한 낱말로 고쳐 찾아 본다 (03-03). ?exact=1이면 고치지 않는다
  let typed: string | null = null;
  if (counts.posts + counts.projects + counts.creators === 0 && sp.exact !== '1') {
    const fixed = await spellingSuggestion(q);
    const c2 = fixed ? await counted(fixed) : null;
    if (fixed && c2 && c2.posts + c2.projects + c2.creators > 0) { typed = q; q = fixed; counts = c2; }
  }
  const filters = { q, category: sp.category, has3d: sp['3d'] === '1', buildable: sp.buildable === '1', sort: (sp.sort as 'recent' | 'popular') ?? 'recommended' } as const;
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
  return { q, typed, tab, tags: null, vid, counts, projects, posts, people, cats, popular: popular?.items ?? null, tryWords };
}
