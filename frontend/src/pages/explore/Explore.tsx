import { Link } from '@/components/Link';
import { Feed } from '@/components/Feed';
import { Loading } from '@/components/Loading';
import { LoginPrompt } from '@/components/LoginPrompt';
import { useSearchParams } from 'react-router-dom';
import { useSession, useTitle } from '@/lib/api';
import { BUILD_STATUS_LABEL, CATEGORIES, CATEGORY_LABEL, SORT_LABEL } from '@/lib/labels';

type Q = { sort?: string; category?: string; tag?: string; q?: string; buildable?: string; status?: string };

const href = (cur: Q, patch: Partial<Q>) => {
  const next = { ...cur, ...patch };
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(next)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `/explore?${s}` : '/explore';
};

export function Explore() {
  useTitle('Explore');
  const sp = Object.fromEntries(useSearchParams()[0]);
  const { me, ready } = useSession();
  const cur: Q = {
    sort: sp.sort && sp.sort in SORT_LABEL && sp.sort !== 'recent' ? sp.sort : undefined,
    category: sp.category && CATEGORIES.includes(sp.category) ? sp.category : undefined,
    tag: sp.tag?.trim().slice(0, 40) || undefined,
    q: sp.q?.trim().slice(0, 100) || undefined,
    buildable: sp.buildable === '1' ? '1' : undefined,
    status: sp.status === 'wip' || sp.status === 'completed' ? sp.status : undefined,
  };
  const sort = cur.sort ?? 'recent';

  return (
    <>
      <div className="page-head">
        <h1>Explore</h1>
        <nav aria-label="Explore 하위 메뉴" className="chips">
          <Link className="chip" href="/explore" aria-current="true">작품</Link>
          <Link className="chip" href="/explore/editorial">Editorial</Link>
        </nav>
      </div>

      <nav aria-label="정렬" className="sort-tabs">
        {Object.entries(SORT_LABEL).map(([k, label]) => (
          <Link key={k} href={href(cur, { sort: k === 'recent' ? undefined : k })} aria-current={sort === k ? 'page' : undefined}>{label}</Link>
        ))}
      </nav>

      <div className="filters">
        <div className="chips" aria-label="카테고리 필터">
          <Link className="chip" href={href(cur, { category: undefined })} aria-current={!cur.category}>전체</Link>
          {CATEGORIES.map((c) => (
            <Link key={c} className="chip" href={href(cur, { category: c })} aria-current={cur.category === c}>{CATEGORY_LABEL[c]}</Link>
          ))}
        </div>
        <div className="chips" aria-label="추가 필터">
          <Link className="chip" href={href(cur, { buildable: cur.buildable ? undefined : '1' })} aria-current={!!cur.buildable}>만들 수 있는 작품</Link>
          {(['completed', 'wip'] as const).map((st) => (
            <Link key={st} className="chip" href={href(cur, { status: cur.status === st ? undefined : st })} aria-current={cur.status === st}>{BUILD_STATUS_LABEL[st]}</Link>
          ))}
        </div>
        {(cur.tag || cur.q) && (
          <p className="lefa-muted filter-note">
            {cur.tag && <>태그 <strong>#{cur.tag}</strong> </>}
            {cur.q && <>검색어 <strong>“{cur.q}”</strong> </>}
            <Link href={href(cur, { tag: undefined, q: undefined })}>조건 지우기</Link>
          </p>
        )}
      </div>

      {sort === 'following' && !ready ? <Loading /> : sort === 'following' && !me ? (
        <LoginPrompt next={href(cur, {})} message="팔로잉 피드는 로그인 후 볼 수 있어요." />
      ) : (
        <Feed
          query={{ ...cur, sort }}
          emptyTitle={sort === 'following' ? '팔로우한 창작자의 작품이 없어요' : sort === 'featured' ? '추천 작품이 아직 없어요' : undefined}
          emptyBody={sort === 'following' ? '마음에 드는 창작자를 팔로우하면 새 작품이 이곳에 모여요.' : undefined}
        />
      )}
    </>
  );
}
