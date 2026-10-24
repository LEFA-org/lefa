import { Link } from '@/components/Link';
import { ButtonLink, EmptyState } from '@lefa/ui';

export function LoginPrompt({ next, message = '로그인이 필요한 페이지입니다.' }: { next: string; message?: string }) {
  return (
    <EmptyState title={message} action={<ButtonLink as={Link} href={`/login?next=${encodeURIComponent(next)}`}>로그인</ButtonLink>}>
      계정이 없다면 가입 후 이용할 수 있어요.
    </EmptyState>
  );
}
