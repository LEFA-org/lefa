import { useT } from '@/lib/i18n';
import Link from './Link';

// 주소로 고르는 탭 (Ultima Tab 모양 + 개수 배지). 다른 탭으로 가도 화면을 다시 읽는다
export type UrlTab = { key: string; label: string; href: string; count?: number };
export function UrlTabs({ tabs, current, label }: { tabs: UrlTab[]; current: string; label: string }) {
  const t = useT();
  return (
    <nav className="ult-tab-list lf-urltabs" aria-label={label}>
      {tabs.map((tab) => (
        <Link key={tab.key} href={tab.href} className="ult-tab" data-selected={tab.key === current || undefined} aria-current={tab.key === current ? 'page' : undefined} scroll={false}>
          {tab.label}{tab.count !== undefined && <span className="ult-badge">{t.num(tab.count)}</span>}
        </Link>
      ))}
    </nav>
  );
}
