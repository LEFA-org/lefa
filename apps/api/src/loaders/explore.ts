import { getViewer } from '@api/lib/auth';
import { creatorSpaceOn } from '@api/lib/creator-space';
import { heroSamples, homeBlocks, postExtras, workFilters, type Sample, type WorkMeta } from '@api/lib/explore-home';
import { firstVisit } from '@api/lib/first-visit';
import { showWelcomeImport } from '@api/lib/hints';
import { creators } from '@api/lib/queries/creators';
import { padTags } from '@api/lib/default-tags';
import { trendingTags } from '@api/lib/queries/discovery';
import { feedPostsFiltered, type FeedFilters } from '@api/lib/queries/posts';
import { categories, galleryProjects } from '@api/lib/queries/projects';
import type { LoadArgs } from '@api/wire';

export type ExploreTab = 'for-you' | 'following' | 'trending' | 'latest';
// 더 보기 (03-01 · 03-02): ?page=N이면 처음부터 N쪽까지 한 번에 — 순위가 시간에 따라 움직여도 겹치거나 빠지지 않는다
const FEED_PAGE = 20, GALLERY_PAGE = 30, MAX_PAGES = 10;

export async function load({ sp }: LoadArgs) {
  const viewer = await getViewer();
  // 창작자 공간이 꺼져 있으면 주제 · 제작 방식 · 최신 탭은 없는 값이고 화면은 그대로
  const space = creatorSpaceOn();
  const work = space ? workFilters(sp) : {};
  const tab = (['for-you', 'following', 'trending', ...(space ? ['latest'] : [])].includes(sp.tab ?? '') ? sp.tab : 'for-you') as ExploreTab;
  const page = Math.min(MAX_PAGES, Math.max(1, Number.parseInt(sp.page ?? '1', 10) || 1));
  if (sp.view === 'gallery') {
    const [{ items, total }, cats] = await Promise.all([
      galleryProjects(viewer?.id ?? null, { category: sp.category, has3d: sp['3d'] === '1', buildable: sp.buildable === '1', sort: (sp.sort as 'recent' | 'popular') ?? 'recommended', spread: space, ...work }, GALLERY_PAGE * page),
      categories(),
    ]);
    // 갤러리가 비었는데 걸러 낸 것도 아니면 처음 온 사람의 빈 화면 — 안내와 다음 걸음을 준다
    const filtered = !!(sp.category || sp['3d'] === '1' || sp.buildable === '1' || work.topic || work.made);
    return { view: 'gallery' as const, creator: space ? { filters: work } : null, signedIn: !!viewer, tab, items, total, cats, page, hasMore: page < MAX_PAGES && items.length < total, starter: items.length === 0 && !filtered ? await firstVisit(viewer?.id ?? null) : null };
  }
  const filters: FeedFilters = { kind: (['progress', 'showcase', 'general'] as const).find((k) => k === sp.kind), has3d: sp['3d'] === '1', category: sp.category || undefined, ...work };
  const shown = FEED_PAGE * page;
  // 한 개 더 읽어 다음 쪽이 있는지 안다
  const [more, suggested, cats, realTags, welcome] = await Promise.all([feedPostsFiltered(viewer?.id ?? null, tab, filters, shown + 1), creators(viewer?.id ?? null, 'recommended', undefined, 4), categories(), trendingTags(),
    viewer ? showWelcomeImport(viewer.id) : false]);
  const posts = more.slice(0, shown);
  // 실제로 쓰인 태그가 모자라면 기본 태그를 채우고, 그때는 "인기"라고 하지 않는다
  const tags = padTags(realTags, 9); const tagsTrending = realTags.length >= 9;
  // 글이 하나도 없고 거르지도 않았으면(Following은 따로 안내) 샘플 · 공개 작품과 다음 걸음 — 처음 온 사람이 빈 화면을 보지 않게
  const unfiltered = !filters.kind && !filters.has3d && !filters.category && !filters.topic && !filters.made;
  const starter = posts.length === 0 && unfiltered && tab !== 'following' ? await firstVisit(viewer?.id ?? null) : null;
  // 첫 방문 소개는 로그인 전에만, 추천 묶음은 거르지 않은 '추천'에서만 (위쪽 두 게시물의 작품은 뒤로 미룬다)
  const [extras, samples, blocks] = space ? await Promise.all([
    postExtras(viewer?.id ?? null, posts),
    viewer ? ([] as Sample[]) : heroSamples(null),
    tab === 'for-you' && unfiltered ? homeBlocks(viewer?.id ?? null, posts.slice(0, 2).flatMap((p) => (p.project ? [p.project.id] : []))) : null,
  ]) : [{} as Record<string, WorkMeta>, [] as Sample[], null];
  const creator = space ? { filters: work, extras, samples, blocks } : null;
  return { view: 'feed' as const, creator, starter, tab, filters, posts, page, hasMore: page < MAX_PAGES && more.length > shown, suggested, cats, tags, tagsTrending, viewerId: viewer?.id ?? null, signedIn: !!viewer, welcome: welcome ? { name: viewer!.displayName.split(' ')[0] || viewer!.displayName } : null };
}
