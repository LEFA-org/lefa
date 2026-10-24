import { Link } from '@/components/Link';
import { useParams } from 'react-router-dom';
import { EmptyState, Grid } from '@lefa/ui';
import { CreationCard } from '@/components/CreationCard';
import { Loading } from '@/components/Loading';
import { useApi, useTitle } from '@/lib/api';
import { NotFound } from '@/pages/NotFound';
import { fmtDate } from '@/lib/labels';
import { renderMarkdown } from '@/lib/markdown';
import type { Article, Creation } from '@/lib/types';

type ArticleDetail = { article: Article; creations: Array<Creation & { note?: string }> };

export function ArticlePage() {
  const { slug = '' } = useParams();
  const r = useApi<ArticleDetail>(`/editorial/${encodeURIComponent(slug)}`);
  useTitle(r?.ok ? r.data.article.title : 'Editorial');
  if (!r) return <Loading />;
  if (!r.ok) {
    if (r.status === 404 || r.status === 400) return <NotFound />;
    return <EmptyState title="글을 불러오지 못했어요">{r.error.message}</EmptyState>;
  }
  const { article: a, creations } = r.data;
  return (
    <article className="article">
      <p><Link href="/explore/editorial">← Editorial</Link></p>
      <header className="article__head">
        <h1>{a.title}</h1>
        {a.summary && <p className="article__summary">{a.summary}</p>}
        <p className="lefa-muted">{fmtDate(a.publishedAt)}{a.editor && ` · 글 ${a.editor.displayName}`}</p>
      </header>
      {a.heroUrl && <img className="article__hero" src={a.heroUrl} alt={`${a.title} 표지`} width={1600} height={1200} />}
      {/* Markdown with raw HTML escaped (lib/markdown.ts). */}
      {a.body && <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(a.body) }} />}
      {creations.length > 0 && (
        <section className="section" aria-labelledby="featured-works" style={{ marginTop: 'var(--lefa-space-6)' }}>
          <h2 id="featured-works">소개한 작품</h2>
          <Grid>{creations.map((c) => <CreationCard key={c.id} c={c} note={c.note} />)}</Grid>
        </section>
      )}
    </article>
  );
}
