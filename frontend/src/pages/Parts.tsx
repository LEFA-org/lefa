import { Badge, Button, EmptyState } from '@lefa/ui';
import { Form, useSearchParams } from 'react-router-dom';
import { Link } from '@/components/Link';
import { Loading } from '@/components/Loading';
import { useApi, useTitle } from '@/lib/api';
import { NAMESPACE_LABEL } from '@/lib/parts';
import type { PartSummary } from '@/lib/types';

export function PartsNav({ active }: { active: 'search' | 'collections' }) {
  return (
    <nav aria-label="Parts 하위 메뉴" className="chips">
      <Link className="chip" href="/parts" aria-current={active === 'search'}>부품 검색</Link>
      <Link className="chip" href="/parts/collections" aria-current={active === 'collections'}>내 컬렉션</Link>
    </nav>
  );
}

/** Part search by name, LDraw number or a mapped external code (PRT-02). Expert filters stay out of the way. */
export function Parts() {
  useTitle('Parts');
  const q = useSearchParams()[0].get('q')?.trim() ?? '';
  const r = useApi<{ q: string | null; items: PartSummary[] }>(`/parts${q ? `?q=${encodeURIComponent(q)}` : ''}`);
  return (
    <>
      <div className="page-head">
        <h1>Parts</h1>
        <PartsNav active="search" />
      </div>
      <Form action="/parts" role="search" className="hero__search" style={{ marginBottom: 'var(--lefa-space-3)' }}>
        <label htmlFor="parts-q" className="lefa-sr-only">부품 검색</label>
        <input id="parts-q" key={q} name="q" type="search" className="lefa-input" defaultValue={q} placeholder="이름(예: Brick 2 x 4) 또는 부품 번호" />
        <Button type="submit">검색</Button>
      </Form>
      <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)', marginTop: 0 }}>
        부품 번호는 LDraw 기준이에요. BrickLink 등 다른 번호는 확인된 대응표가 있을 때만 찾아 드려요.
      </p>
      {!r ? <Loading /> : !r.ok ? <EmptyState title="부품을 불러오지 못했어요">{r.error.message}</EmptyState>
        : r.data.items.length === 0 ? (
          <EmptyState title={q ? `“${q}”에 맞는 부품이 없어요` : '아직 공개된 작품에 쓰인 부품이 없어요'}>
            번호를 정확히 입력했는지, 다른 사이트의 번호라면 대응표가 없는 번호인지 확인해 주세요.
          </EmptyState>
        ) : (
          <>
            {!q && <h2 style={{ fontSize: 'var(--lefa-text-md)' }}>공개 작품에 많이 쓰인 부품</h2>}
            <ul className="list">
              {r.data.items.map((p) => (
                <li key={p.id} className="list-item">
                  <div style={{ flex: '1 1 240px' }}>
                    <Link href={`/parts/${encodeURIComponent(p.id)}`}><strong>{p.name}</strong></Link>
                    <div className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>
                      <span className="bld-part-id">{p.id}</span>{p.category && ` · ${p.category}`}
                    </div>
                  </div>
                  <div className="lefa-row" style={{ gap: 'var(--lefa-space-1)' }}>
                    {p.identifiers.map((i) => <Badge key={`${i.namespace}-${i.code}`} tone={i.confidence === 'exact' ? 'success' : 'neutral'}>{NAMESPACE_LABEL[i.namespace] ?? i.namespace} {i.code}</Badge>)}
                    {p.usedIn > 0 && <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)' }}>작품 {p.usedIn}개에 쓰임</span>}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
    </>
  );
}
