import { requireViewer } from '@api/lib/auth';
import { workFeed } from '@api/lib/studio-feed';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// 작품 편집기 "Posts & log" 탭의 목록 (work-feed): 이 작품의 사진 · 제작 기록 · 게시물. 주인만 — 남의 작품 · 없는 작품은 404.
// 주소 변수: id = 작품 id. 검색어: filter = all | photo | log | post | draft, offset = 이어 읽기 위치
export async function load({ params, sp }: LoadArgs) {
  const id = params.id ?? '';
  const v = await requireViewer(`/studio/projects/${id}`);
  const feed = await workFeed(v.id, id, { filter: sp.filter, offset: sp.offset });
  if (!feed) notFound();
  return feed;
}
