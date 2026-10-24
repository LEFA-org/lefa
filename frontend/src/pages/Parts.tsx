import { Link } from '@/components/Link';
import { Button, ButtonLink, EmptyState } from '@lefa/ui';
import { useTitle } from '@/lib/api';

export function Parts() {
  useTitle('Parts');
  return (
    <>
      <div className="page-head">
        <h1>Parts</h1>
        <nav aria-label="Parts 하위 메뉴" className="chips">
          <Link className="chip" href="/parts" aria-current="true">부품 검색</Link>
          <Link className="chip" href="/parts/collections">내 컬렉션</Link>
        </nav>
      </div>
      <form className="hero__search" role="search" style={{ marginBottom: 'var(--lefa-space-5)' }} aria-disabled="true">
        <label htmlFor="parts-q" className="lefa-sr-only">부품 검색</label>
        <input id="parts-q" className="lefa-input" placeholder="부품 이름 또는 번호" disabled />
        <Button disabled>검색</Button>
      </form>
      <EmptyState title="부품 데이터 준비 중" action={<ButtonLink as={Link} href="/explore" variant="secondary">작품 둘러보기</ButtonLink>}>
        부품 검색과 상세 정보는 데이터 이용 조건 검토 후 제공됩니다.
      </EmptyState>
    </>
  );
}
