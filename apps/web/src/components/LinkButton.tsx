import Link from '@/components/Link';
import type { ReactNode } from 'react';

// 링크인데 Ultima 버튼처럼 보이는 것. <Link><Button/></Link>는 대화형 요소 중첩이라 쓰지 않는다
export function LinkButton({ href, variant = 'secondary', size = 'md', icon, trailing, full, children, ...rest }: {
  href: string; variant?: 'primary' | 'secondary' | 'soft' | 'ghost' | 'danger'; size?: 'sm' | 'md' | 'lg'; icon?: ReactNode; trailing?: ReactNode; full?: boolean; children?: ReactNode;
  'aria-label'?: string; 'aria-current'?: 'page'; prefetch?: boolean; scroll?: boolean; onClick?: () => void;
}) {
  return (
    <Link href={href} className="ult-button" data-variant={variant} data-size={size} data-full={full || undefined} {...rest}>
      {icon && <span className="ult-button__icon" aria-hidden>{icon}</span>}
      {children !== undefined && <span className="ult-button__label">{children}</span>}
      {trailing && <span className="ult-button__icon" aria-hidden>{trailing}</span>}
    </Link>
  );
}
