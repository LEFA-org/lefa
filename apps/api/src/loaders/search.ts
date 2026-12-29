import { getViewer } from '@api/lib/auth';
import { creatorSpaceOn } from '@api/lib/creator-space';
import { creatorCount, creators } from '@api/lib/queries/creators';
import { padTags } from '@api/lib/default-tags';
import { spellingSuggestion, trendingTags } from '@api/lib/queries/discovery';
import { searchPostCount, searchPosts } from '@api/lib/queries/posts';
import { categories, galleryProjects } from '@api/lib/queries/projects';
import { searchExhibitionCount, searchExhibitions, searchSeries, searchSeriesCount } from '@api/lib/queries/search-creator';
import { parseFacets, workViews, type WorkFacets } from '@api/lib/queries/work-facets';
import type { WorkView } from '@api/lib/creator-space-config';
import type { LoadArgs } from '@api/wire';

export type SearchTab = 'posts' | 'projects' | 'creators' | 'series' | 'exhibitions';
const TABS: SearchTab[] = ['posts', 'projects', 'creators'];
// CREATOR_SPACE_ENABLED: 시리즈 · 전시 탭을 더하고 작품이 앞에 온다 (E02)
const SPACE_TABS: SearchTab[] = ['projects', 'creators', 'series', 'exhibitions', 'posts'];
const NO_FACETS: WorkFacets = { topics: [], methods: [], views: [] };

// 검색 결과 (E0_search): 글 · 프로젝트 · 창작자 탭마다 개수. 탭을 안 고르면 프로젝트, 없으면 결과가 있는 첫 탭
export async function load({ sp }: LoadArgs) {
  let q = (sp.q ?? '').trim().slice(0, 100);
  const vid = (await getViewer())?.id ?? null;
  const space = creatorSpaceOn();
  if (!q) {
    const [realTags, popular] = await Promise.all([trendingTags(12), galleryProjects(vid, { sort: 'popular' }, 6)]);
    const tags = padTags(realTags, 12); // 모자라면 기본 태그로 채운다
    return { q, typed: null, none: false, space, facets: NO_FACETS, views: {} as Record<string, WorkView[]>, series: null, exhibitions: null, tab: 'projects' as SearchTab, tags, vid, counts: null, projects: null, posts: null, people: null, cats: null, popular: popular.items, tryWords: [] };
  }
  const counted = async (term: string) => {
    const [projectAll, postCount, peopleCount, seriesCount, exhibitionCount] = await Promise.all([galleryProjects(vid, { q: term }, 1), searchPostCount(vid, term), creatorCount(vid, term),
      space ? searchSeriesCount(vid, term) : 0, space ? searchExhibitionCount(vid, term) : 0]);
    return { posts: postCount, projects: projectAll.total, creators: peopleCount, series: seriesCount, exhibitions: exhibitionCount };
  };
  const sum = (c: Awaited<ReturnType<typeof counted>>) => c.posts + c.projects + c.creators + c.series + c.exhibitions;
  let counts = await counted(q);
  // 결과가 하나도 없으면 비슷한 낱말로 고쳐 찾아 본다 (03-03). ?exact=1이면 고치지 않는다
  let typed: string | null = null;
  if (sum(counts) === 0 && sp.exact !== '1') {
    const fixed = await spellingSuggestion(q);
    const c2 = fixed ? await counted(fixed) : null;
    if (fixed && c2 && sum(c2) > 0) { typed = q; q = fixed; counts = c2; }
  }
  // 거르기 전 합계로 정한다 — 조건 때문에 0건이면 "결과 없음"이 아니라 조건을 풀 수 있는 화면이다
  const none = sum(counts) === 0;
  const facets = space ? parseFacets(sp) : NO_FACETS;
  const filters = { q, category: sp.category, has3d: !space && sp['3d'] === '1', buildable: sp.buildable === '1', sort: (sp.sort as 'recent' | 'popular') ?? 'recommended', facets } as const;
  const tabs = space ? SPACE_TABS : TABS;
  const picked = tabs.find((t) => t === sp.tab);
  // 탭 고르기 · "결과 없음"은 거르기 전 개수로 — 조건을 걸어도 작품 탭에 그대로 있다
  const tab: SearchTab = picked ?? (counts.projects ? 'projects' : tabs.find((t) => counts[t] > 0) ?? 'projects');
  const filtered = space && !!(sp.category || sp.buildable === '1' || facets.topics.length || facets.methods.length || facets.views.length);
  if (filtered) counts = { ...counts, projects: (await galleryProjects(vid, filters, 1)).total };
  // 작품 탭 아래에는 "시리즈와 전시에서도 찾았어요" 한 줄씩
  const [projects, posts, people, cats, series, exhibitions] = await Promise.all([
    tab === 'projects' ? galleryProjects(vid, filters, 60) : null,
    tab === 'posts' ? searchPosts(vid, q, 30) : null,
    tab === 'creators' ? creators(vid, 'popular', q, 40) : null,
    tab === 'projects' ? categories() : null,
    space && (tab === 'series' || tab === 'projects') ? searchSeries(vid, q, tab === 'series' ? 40 : 1) : null,
    space && (tab === 'exhibitions' || tab === 'projects') ? searchExhibitions(vid, q, tab === 'exhibitions' ? 40 : 1) : null,
  ]);
  const views: Record<string, WorkView[]> = space && projects ? await workViews(vid, projects.items.map((p) => p.id)) : {};
  // 결과가 없을 때: 인기 프로젝트 + 검색어를 쪼갠 낱말과 인기 태그로 "Try" 제안
  const [popular, tags] = none ? await Promise.all([galleryProjects(vid, { sort: 'popular' }, 3), trendingTags(4)]) : [null, null];
  const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  const tryWords = none ? [...new Set([...(words.length > 1 ? words : []), ...(tags ?? [])])].filter((w) => w !== q.toLowerCase()).slice(0, 4) : [];
  return { q, typed, none, space, facets, views, series, exhibitions, tab, tags: null, vid, counts, projects, posts, people, cats, popular: popular?.items ?? null, tryWords };
}
