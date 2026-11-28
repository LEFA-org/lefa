import { getViewer } from '@api/lib/auth';
import { creatorCount, creators, type CreatorSort } from '@api/lib/queries/creators';
import type { LoadArgs } from '@api/wire';

const SORTS: CreatorSort[] = ['recommended', 'popular', 'new'];

// 창작자 목록 (C01): 정렬 · 이름 검색(?q) · 전체 수. 검색 결과가 없으면 인기 창작자 셋
export async function load({ sp }: LoadArgs) {
  const sort = SORTS.find((s) => s === sp.sort) ?? 'recommended';
  const q = (sp.q ?? '').trim().slice(0, 60);
  const vid = (await getViewer())?.id ?? null;
  const [list, total] = await Promise.all([creators(vid, sort, q || undefined, 60), creatorCount(vid, q || undefined)]);
  const popular = q && list.length === 0 ? await creators(vid, 'popular', undefined, 3) : null;
  return { sort, q, viewerId: vid, list, total, popular };
}
