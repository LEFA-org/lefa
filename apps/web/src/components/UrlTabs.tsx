import Link from './Link';

// 주소로 고르는 탭 (Ultima Tab 모양 + 개수 배지). 다른 탭으로 가도 화면을 다시 읽는다
export type UrlTab = { key: string; label: string; href: string; count?: number };
export function UrlTabs({ tabs, current, label }: { tabs: UrlTab[]; current: string; label: string }) {
  return (
    <nav className="ult-tab-list lf-urltabs" aria-label={label}>
      {tabs.map((t) => (
        <Link key={t.key} href={t.href} className="ult-tab" data-selected={t.key === current || undefined} aria-current={t.key === current ? 'page' : undefined} scroll={false}>
          {t.label}{t.count !== undefined && <span className="ult-badge">{t.count.toLocaleString('en')}</span>}
        </Link>
      ))}
    </nav>
  );
}
