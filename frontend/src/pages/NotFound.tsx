import { Link } from '@/components/Link';
import { ButtonLink, EmptyState } from '@lefa/ui';
import { useTitle } from '@/lib/api';

export function NotFound() {
  useTitle('페이지를 찾을 수 없어요');
  return (
    <EmptyState title="페이지를 찾을 수 없어요" action={<ButtonLink as={Link} href="/explore">작품 둘러보기</ButtonLink>}>
      주소가 바뀌었거나, 볼 수 있는 권한이 없는 페이지일 수 있어요.
    </EmptyState>
  );
}
