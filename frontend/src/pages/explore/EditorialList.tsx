import { Link } from '@/components/Link';
import { ButtonLink, EmptyState } from '@lefa/ui';
import { Loading } from '@/components/Loading';
import { useApi, useTitle } from '@/lib/api';
import { fmtDate } from '@/lib/labels';
import type { Article } from '@/lib/types';

export function Editorial() {
  useTitle('Editorial');
  const r = useApi<{ items: Article[] }>('/editorial');
  return (
    <>
      <div className="page-head">
        <h1>Editorial</h1>
        <nav aria-label="Explore 하위 메뉴" className="chips">
          <Link className="chip" href="/explore">작품</Link>
          <Link className="chip" href="/explore/editorial" aria-current="true">Editorial</Link>
        </nav>
      </div>
      {!r ? <Loading /> : !r.ok ? <EmptyState title="글을 불러오지 못했어요">{r.error.message}</EmptyState>
        : r.data.items.length === 0 ? (
          <EmptyState title="아직 발행된 글이 없어요" action={<ButtonLink as={Link} href="/explore" variant="secondary">작품 둘러보기</ButtonLink>}>
            창작자 인터뷰, 테마 큐레이션, 조립 팁을 이곳에서 소개할 예정이에요.
          </EmptyState>
        ) : (
          <ul className="list" style={{ gap: 'var(--lefa-space-5)' }}>
            {r.data.items.map((a) => (
              <li key={a.id}>
                <Link href={`/explore/editorial/${a.slug}`} className="article-teaser">
                  {a.heroUrl && <img src={a.heroUrl} alt="" loading="lazy" width={1600} height={1200} />}
                  <div className="article-teaser__body">
                    <span className="lefa-muted">{fmtDate(a.publishedAt)}{a.editor && ` · ${a.editor.displayName}`}</span>
                    <h2 className="article-teaser__title">{a.title}</h2>
                    {a.summary && <p className="lefa-muted">{a.summary}</p>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
    </>
  );
}
