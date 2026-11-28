'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

export function NavLink({ href, match, icon, plain, exact, label, children }: { href: string; match: string; icon?: boolean; plain?: boolean; exact?: boolean; label?: string; children: ReactNode }) {
  const path = usePathname();
  const on = path === match || (!exact && path.startsWith(match.endsWith('/') ? match : match + '/'));
  return (
    <Link href={href} aria-current={on ? 'page' : undefined} aria-label={label} title={label} className={plain ? undefined : icon ? 'lf-iconlink' : 'lf-navlink'}>
      {children}
    </Link>
  );
}
