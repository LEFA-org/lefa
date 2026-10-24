import { Link } from '@/components/Link';
import { EmptyState } from '@lefa/ui';
import { useTitle } from '@/lib/api';

export function Collections() {
  useTitle('내 컬렉션');
  return (
    <>
      <div className="page-head">
        <h1>내 컬렉션</h1>
        <nav aria-label="Parts 하위 메뉴" className="chips">
          <Link className="chip" href="/parts">부품 검색</Link>
          <Link className="chip" href="/parts/collections" aria-current="true">내 컬렉션</Link>
        </nav>
      </div>
      <EmptyState title="보유 부품 기능 준비 중">가지고 있는 부품을 등록하면, 작품을 만들 때 부족한 부품만 골라 볼 수 있게 될 예정이에요.</EmptyState>
    </>
  );
}
