import { NextResponse } from 'next/server';
import { getViewer } from '@/lib/auth';
import { creators } from '@/lib/queries/creators';
import { matchingTags, trendingTags } from '@/lib/queries/discovery';
import { galleryProjects } from '@/lib/queries/projects';
import type { CreatorRef } from '@/lib/view';

export type SearchSuggest = {
  projects: { id: string; title: string; category: string; cover: string | null; owner: string }[];
  creators: (CreatorRef & { followers: number })[];
  tags: string[];
};

// GET /api/search?q= — 헤더 검색 드롭다운. 비어 있으면 인기 태그만
export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get('q') ?? '').trim().slice(0, 100);
  if (!q) return NextResponse.json({ projects: [], creators: [], tags: await trendingTags(6) } satisfies SearchSuggest);
  const vid = (await getViewer())?.id ?? null;
  const [projects, people, tags] = await Promise.all([galleryProjects(vid, { q, sort: 'recommended' }, 4), creators(vid, 'popular', q, 3), matchingTags(q, 4)]);
  return NextResponse.json({
    projects: projects.items.map((p) => ({ id: p.id, title: p.title, category: p.category, cover: p.cover?.url ?? null, owner: p.owner.displayName })),
    creators: people.map((c) => ({ id: c.id, handle: c.handle, displayName: c.displayName, avatarUrl: c.avatarUrl, tone: c.tone, followers: c.followers })),
    tags,
  } satisfies SearchSuggest);
}
