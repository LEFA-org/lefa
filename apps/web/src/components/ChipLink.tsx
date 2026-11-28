import Link from '@/components/Link';
import type { ReactNode } from 'react';

// 칩처럼 보이는 링크 (Chip은 버튼이라 링크 안에 넣지 않는다)
export function ChipLink({ href, selected, children }: { href: string; selected?: boolean; children: ReactNode }) {
  return <Link href={href} className="ult-chip" data-selected={selected || undefined} aria-current={selected ? 'page' : undefined}>{children}</Link>;
}
