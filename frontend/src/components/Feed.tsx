import { EmptyState, Grid } from '@lefa/ui';
import { useApi } from '@/lib/api';
import type { Creation } from '@/lib/types';
import { CreationCard } from './CreationCard';
import { Loading } from './Loading';
import { LoadMore } from './LoadMore';

export interface FeedQuery { sort?: string; category?: string; tag?: string; q?: string; buildable?: string; status?: string; creator?: string; limit?: number }

export function feedParams(q: FeedQuery): URLSearchParams {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== '' && v !== null) p.set(k, String(v));
  return p;
}

/** First page on load; further pages via cursor ("더 보기"). */
export function Feed({ query, emptyTitle, emptyBody }: { query: FeedQuery; emptyTitle?: string; emptyBody?: string }) {
  const params = feedParams(query);
  const r = useApi<{ items: Creation[]; nextCursor: string | null }>(`/explore?${params}`);
  if (!r) return <Loading />;
  if (!r.ok) return <EmptyState title="작품을 불러오지 못했어요">{r.error.message}</EmptyState>;
  if (r.data.items.length === 0) {
    return <EmptyState title={emptyTitle ?? (query.q ? `“${query.q}”에 맞는 작품이 없어요` : '해당하는 작품이 없어요')}>{emptyBody ?? '다른 검색어나 필터를 시도해 보세요.'}</EmptyState>;
  }
  return (
    <>
      <Grid>{r.data.items.map((c) => <CreationCard key={c.id} c={c} />)}</Grid>
      {r.data.nextCursor && <LoadMore key={params.toString()} query={params.toString()} cursor={r.data.nextCursor} />}
    </>
  );
}
