'use client';
import { useState } from 'react';
import { Alert, Button, Grid } from '@lefa/ui';
import { apiFetch, errorText } from '@/lib/client';
import type { Creation } from '@/lib/types';
import { CreationCard } from './CreationCard';

export function LoadMore({ query, cursor: initial }: { query: string; cursor: string }) {
  const [items, setItems] = useState<Creation[]>([]);
  const [cursor, setCursor] = useState<string | null>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function more() {
    if (!cursor) return;
    setBusy(true); setError(null);
    try {
      const r = await apiFetch<{ items: Creation[]; nextCursor: string | null }>(`/explore?${query}${query ? '&' : ''}cursor=${encodeURIComponent(cursor)}`);
      setItems((prev) => [...prev, ...r.items.filter((c) => !prev.some((p) => p.id === c.id))]);
      setCursor(r.nextCursor);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {items.length > 0 && <div style={{ marginTop: 'var(--lefa-space-4)' }}><Grid>{items.map((c) => <CreationCard key={c.id} c={c} />)}</Grid></div>}
      {error && <div style={{ marginTop: 'var(--lefa-space-4)' }}><Alert tone="danger">{error}</Alert></div>}
      {cursor && (
        <div style={{ marginTop: 'var(--lefa-space-5)', textAlign: 'center' }}>
          <Button variant="secondary" onClick={more} disabled={busy}>{busy ? '불러오는 중…' : '더 보기'}</Button>
        </div>
      )}
    </>
  );
}
