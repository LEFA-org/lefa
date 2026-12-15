import Link from '@/components/Link';
import { usePathname } from '@/lib/navigation';
import type { ReactNode } from 'react';

/** match가 여럿이면 그중 하나에 들면 켜진다 (Studio: 가져오기 화면에서 Works) */
export function NavLink({ href, match, icon, plain, exact, label, children }: { href: string; match: string | string[]; icon?: boolean; plain?: boolean; exact?: boolean; label?: string; children: ReactNode }) {
  const path = usePathname();
  const on = [match].flat().some((m) => path === m || (!exact && path.startsWith(m.endsWith('/') ? m : m + '/')));
  return (
    <Link href={href} aria-current={on ? 'page' : undefined} aria-label={label} title={label} className={plain ? undefined : icon ? 'lf-iconlink' : 'lf-navlink'}>
      {children}
    </Link>
  );
}
