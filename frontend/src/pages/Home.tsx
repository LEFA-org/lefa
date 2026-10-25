import { Link } from '@/components/Link';
import { Button, ButtonLink, EmptyState, Grid, Panel } from '@lefa/ui';
import { CreationCard } from '@/components/CreationCard';
import { Form } from 'react-router-dom';
import { Loading } from '@/components/Loading';
import { useApi, useTitle } from '@/lib/api';
import { CATEGORIES, CATEGORY_LABEL, fmtDate } from '@/lib/labels';
import type { Article, Creation } from '@/lib/types';

export function Home() {
  useTitle(null);
  const latest = useApi<{ items: Creation[] }>('/explore?limit=8');
  const featured = useApi<{ items: Creation[] }>('/explore?sort=featured&limit=4');
  const articles = useApi<{ items: Article[] }>('/editorial');
  const items = latest?.ok ? latest.data.items : [];
  const picks = featured?.ok ? featured.data.items : [];
  const article = articles?.ok ? articles.data.items[0] : undefined;
  return (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <h1 id="hero-title">마음에 드는 작품을 찾고, 직접 만들어 보세요</h1>
        <p className="lefa-muted">창작자들이 공개한 브릭 작품을 둘러보고, 준비가 된 작품은 따라 만들 수 있어요.</p>
        <Form action="/search" role="search" className="hero__search">
          <label htmlFor="home-q" className="lefa-sr-only">작품 검색</label>
          <input id="home-q" name="q" type="search" className="lefa-input" placeholder="예: 예인선, 빵집, 메카" />
          <Button type="submit">검색</Button>
        </Form>
        <div className="chips" aria-label="카테고리">
          {CATEGORIES.filter((c) => c !== 'other').map((c) => (
            <Link key={c} className="chip" href={`/explore?category=${c}`}>{CATEGORY_LABEL[c]}</Link>
          ))}
          <Link className="chip" href="/explore?buildable=1">만들 수 있는 작품</Link>
        </div>
      </section>

      {picks.length > 0 && (
        <section className="section" aria-labelledby="featured">
          <div className="page-head">
            <h2 id="featured">추천 작품</h2>
            <ButtonLink as={Link} href="/explore?sort=featured" variant="secondary" size="sm">추천 더 보기</ButtonLink>
          </div>
          <Grid>{picks.map((c) => <CreationCard key={c.id} c={c} />)}</Grid>
        </section>
      )}

      <section className="section" aria-labelledby="latest">
        <div className="page-head">
          <h2 id="latest">최신 작품</h2>
          <ButtonLink as={Link} href="/explore" variant="secondary" size="sm">전체 보기</ButtonLink>
        </div>
        {!latest ? (
          <Loading />
        ) : !latest.ok ? (
          <EmptyState title="작품을 불러오지 못했어요">{latest.error.message}</EmptyState>
        ) : items.length === 0 ? (
          <EmptyState title="아직 공개된 작품이 없어요" action={<ButtonLink as={Link} href="/create">첫 작품 올리기</ButtonLink>} />
        ) : (
          <Grid>{items.map((c) => <CreationCard key={c.id} c={c} />)}</Grid>
        )}
      </section>

      <section className="section" aria-labelledby="curation">
        <div className="page-head">
          <h2 id="curation">Magazine</h2>
          <ButtonLink as={Link} href="/explore/editorial" variant="secondary" size="sm">모든 글</ButtonLink>
        </div>
        {article ? (
          <Link href={`/explore/editorial/${article.slug}`} className="article-teaser">
            {article.heroUrl && <img src={article.heroUrl} alt="" loading="lazy" width={1600} height={1200} />}
            <div className="article-teaser__body">
              <span className="lefa-muted">{fmtDate(article.publishedAt)}</span>
              <h3>{article.title}</h3>
              {article.summary && <p className="lefa-muted">{article.summary}</p>}
            </div>
          </Link>
        ) : (
          <Panel><p className="lefa-muted" style={{ margin: 0 }}>에디터가 고른 작품 소개가 곧 이곳에 올라와요.</p></Panel>
        )}
      </section>
    </>
  );
}
