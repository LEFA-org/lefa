import { Alert, Badge, Button, EmptyState, Panel } from '@lefa/ui';
import { useCallback, useEffect, useState } from 'react';
import { api, errorText, fmtDate, FRONTEND_URL } from '../api';
import { useLoad } from '../useLoad';

interface Card {
  id: string; slug: string; title: string; category: string; featuredAt: string | null; publishedAt: string | null;
  coverThumbUrl: string | null; owner?: { handle: string }; buildable?: boolean;
}
interface Page { items: Card[]; nextCursor: string | null }

/** Manual curation for Explore's "추천" feed (no algorithmic popularity — PRD S1 COM-04). */
export function FeaturedPage() {
  const featured = useLoad(() => api<Page>('/explore?sort=featured&limit=48'), []);
  const [items, setItems] = useState<Card[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const loadPage = useCallback(async (after: string | null) => {
    setLoadingMore(true); setError(null);
    try {
      const p = await api<Page>(`/explore?sort=recent&limit=48${after ? `&cursor=${encodeURIComponent(after)}` : ''}`);
      setItems((prev) => (after ? [...prev, ...p.items] : p.items));
      setCursor(p.nextCursor);
    } catch (e) { setError(errorText(e)); } finally { setLoadingMore(false); }
  }, []);
  useEffect(() => { void loadPage(null); }, [loadPage]);

  async function toggle(c: Card, on: boolean) {
    setBusyId(c.id); setError(null);
    try {
      const r = await api<{ featuredAt: string | null }>(`/admin/creations/${c.id}/feature`, { method: 'PATCH', body: { featured: on } });
      setItems((list) => list.map((x) => (x.id === c.id ? { ...x, featuredAt: r.featuredAt } : x)));
      await featured.reload();
    } catch (e) { setError(errorText(e)); } finally { setBusyId(null); }
  }

  const row = (c: Card) => (
    <tr key={c.id}>
      <td className="ops-thumb-cell">{c.coverThumbUrl ? <img src={c.coverThumbUrl} alt="" /> : <span className="ops-thumb-empty" />}</td>
      <td>
        <a href={`${FRONTEND_URL}/creations/${c.slug}`} target="_blank" rel="noopener noreferrer">{c.title}</a>
        <div className="lefa-muted ops-small">{c.owner ? `@${c.owner.handle}` : ''} · 공개 {fmtDate(c.publishedAt)}</div>
      </td>
      <td>{c.buildable ? <Badge tone="success">만들 수 있음</Badge> : <span className="lefa-muted">—</span>}</td>
      <td>{c.featuredAt ? <Badge tone="info">추천 중 · {fmtDate(c.featuredAt)}</Badge> : <span className="lefa-muted">—</span>}</td>
      <td>
        {c.featuredAt
          ? <Button size="sm" variant="secondary" disabled={busyId === c.id} onClick={() => void toggle(c, false)}>추천 해제</Button>
          : <Button size="sm" disabled={busyId === c.id} onClick={() => void toggle(c, true)}>추천</Button>}
      </td>
    </tr>
  );

  return (
    <>
      <div className="ops-head"><h1>추천 큐레이션</h1></div>
      <p className="lefa-muted">Explore의 ‘추천’ 정렬은 여기서 직접 고른 작품만 보여줍니다. 공개 중인 작품만 추천할 수 있고, 비공개·제한되면 자동으로 빠집니다.</p>
      {error && <Alert tone="danger">{error}</Alert>}
      <Panel>
        <h2>현재 추천 중</h2>
        {featured.error && <Alert tone="danger">{featured.error}</Alert>}
        {featured.data && featured.data.items.length === 0 && <EmptyState title="추천 중인 작품이 없습니다" />}
        {featured.data && featured.data.items.length > 0 && (
          <div className="lefa-table-wrap">
            <table className="lefa-table"><thead><tr><th /><th>작품</th><th>빌드</th><th>추천</th><th>조치</th></tr></thead>
              <tbody>{featured.data.items.map(row)}</tbody></table>
          </div>
        )}
      </Panel>
      <Panel className="ops-gap-top">
        <h2>최근 공개된 작품</h2>
        {items.length === 0 && !loadingMore && <EmptyState title="공개된 작품이 없습니다" />}
        {items.length > 0 && (
          <div className="lefa-table-wrap">
            <table className="lefa-table"><thead><tr><th /><th>작품</th><th>빌드</th><th>추천</th><th>조치</th></tr></thead>
              <tbody>{items.map(row)}</tbody></table>
          </div>
        )}
        {cursor && <div className="ops-gap-top"><Button variant="secondary" disabled={loadingMore} onClick={() => void loadPage(cursor)}>{loadingMore ? '불러오는 중…' : '더 보기'}</Button></div>}
      </Panel>
    </>
  );
}
