import Link from 'next/link';
import { notFound } from 'next/navigation';
import { EmptyState, Grid } from '@lefa/ui';
import { CreationCard } from '@/components/CreationCard';
import { serverApi } from '@/lib/api';
import { fmtDate } from '@/lib/labels';
import { renderMarkdown } from '@/lib/markdown';
import type { Article, Creation } from '@/lib/types';

type ArticleDetail = { article: Article; creations: Array<Creation & { note?: string }> };

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const r = await serverApi<ArticleDetail>(`/editorial/${encodeURIComponent((await params).slug)}`);
  return { title: r.ok ? r.data.article.title : 'Editorial' };
}

export default async function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const r = await serverApi<ArticleDetail>(`/editorial/${encodeURIComponent(slug)}`);
  if (!r.ok) {
    if (r.status === 404 || r.status === 400) notFound();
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
