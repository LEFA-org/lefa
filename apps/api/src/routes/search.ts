import { getViewer } from '@api/lib/auth';
import { creators } from '@api/lib/queries/creators';
import { matchingTags, trendingTags } from '@api/lib/queries/discovery';
import { galleryProjects } from '@api/lib/queries/projects';
import type { CreatorRef } from '@api/lib/view';

export type SearchSuggest = {
  projects: { id: string; title: string; category: string; cover: string | null; owner: string }[];
  creators: (CreatorRef & { followers: number; topCategory: string | null })[];
  tags: string[];
};

const creatorRef = (c: Awaited<ReturnType<typeof creators>>[number]) => ({ id: c.id, handle: c.handle, displayName: c.displayName, avatarUrl: c.avatarUrl, tone: c.tone, followers: c.followers, topCategory: c.topCategory });

// GET /api/search?q= — 헤더 검색 드롭다운. 비어 있으면 인기 태그 + 추천 창작자
export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get('q') ?? '').trim().slice(0, 100);
  const vid = (await getViewer())?.id ?? null;
  if (!q) {
    const [tags, people] = await Promise.all([trendingTags(6), creators(vid, 'recommended', undefined, 2)]);
    return Response.json({ projects: [], creators: people.map(creatorRef), tags } satisfies SearchSuggest);
  }
  const [projects, people, tags] = await Promise.all([galleryProjects(vid, { q, sort: 'recommended' }, 4), creators(vid, 'popular', q, 3), matchingTags(q, 4)]);
  return Response.json({
    projects: projects.items.map((p) => ({ id: p.id, title: p.title, category: p.category, cover: p.cover?.url ?? null, owner: p.owner.displayName })),
    creators: people.map(creatorRef),
    tags,
  } satisfies SearchSuggest);
}
