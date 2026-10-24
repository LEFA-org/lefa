import { Link } from '@/components/Link';
import { Button, EmptyState, Grid } from '@lefa/ui';
import { CreationCard } from '@/components/CreationCard';
import { Form, useSearchParams } from 'react-router-dom';
import { Loading } from '@/components/Loading';
import { useApi, useTitle } from '@/lib/api';
import type { Creation } from '@/lib/types';

interface SearchResult {
  q: string;
  creations: Creation[];
  creators: Array<{ id: string; handle: string; displayName: string; avatarUrl: string | null; creationCount: number }>;
  tags: Array<{ slug: string; displayName: string; count: number }>;
}

const SUGGESTIONS = ['항구', '메카', '모듈러', '로버', '숲'];

export function Search() {
  useTitle('검색');
  const q = useSearchParams()[0].get('q')?.trim().slice(0, 100) ?? '';
  const r = useApi<SearchResult>(q ? `/search?q=${encodeURIComponent(q)}` : null);
  const empty = r?.ok && !r.data.creations.length && !r.data.creators.length && !r.data.tags.length;
  return (
    <>
      <h1>검색</h1>
      <Form action="/search" role="search" className="hero__search" style={{ marginBottom: 'var(--lefa-space-5)' }}>
        <label htmlFor="search-q" className="lefa-sr-only">작품·창작자·태그 검색</label>
        <input id="search-q" name="q" type="search" className="lefa-input" key={q} defaultValue={q} placeholder="작품 이름, 태그, 창작자" autoFocus={!q} />
        <Button type="submit">검색</Button>
      </Form>
      {!q && <Suggestions />}
      {q && !r && <Loading />}
      {r && !r.ok && <EmptyState title="검색하지 못했어요">{r.error.message}</EmptyState>}
      {empty && <EmptyState title={`“${q}”에 맞는 결과가 없어요`}>철자를 확인하거나 더 짧은 단어로 검색해 보세요.<Suggestions /></EmptyState>}
      {r?.ok && !empty && (
        <>
          {r.data.tags.length > 0 && (
            <section className="section" aria-labelledby="r-tags">
              <h2 id="r-tags">태그</h2>
              <div className="chips">
                {r.data.tags.map((t) => <Link key={t.slug} className="chip" href={`/explore?tag=${encodeURIComponent(t.slug)}`}>#{t.displayName} <span className="lefa-muted">{t.count}</span></Link>)}
              </div>
            </section>
          )}
          {r.data.creators.length > 0 && (
            <section className="section" aria-labelledby="r-creators">
              <h2 id="r-creators">창작자</h2>
              <ul className="creator-list">
                {r.data.creators.map((c) => (
                  <li key={c.id}>
                    <Link href={`/creators/${c.handle}`} className="creator-chip">
                      <span className="avatar avatar--sm" aria-hidden>{c.avatarUrl ? <img src={c.avatarUrl} alt="" /> : c.displayName.slice(0, 1)}</span>
                      <span><strong>{c.displayName}</strong> <span className="lefa-muted">@{c.handle} · 작품 {c.creationCount}</span></span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {r.data.creations.length > 0 && (
            <section className="section" aria-labelledby="r-works">
              <h2 id="r-works">작품</h2>
              <Grid>{r.data.creations.map((c) => <CreationCard key={c.id} c={c} />)}</Grid>
            </section>
          )}
        </>
      )}
    </>
  );
}

function Suggestions() {
  return (
    <div className="chips" aria-label="추천 검색어" style={{ justifyContent: 'center', marginTop: 'var(--lefa-space-3)' }}>
      {SUGGESTIONS.map((s) => <Link key={s} className="chip" href={`/search?q=${encodeURIComponent(s)}`}>{s}</Link>)}
    </div>
  );
}
