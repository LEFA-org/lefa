import { useRouter } from '@/lib/navigation';
import { useState } from 'react';
import { SearchInput } from 'ultima-ds';
import { useT } from '@/lib/i18n';

// 모바일에서는 헤더 검색창이 없으니 검색 화면 위에 둔다
export function MobileSearch({ initial = '' }: { initial?: string }) {
  const [q, setQ] = useState(initial); const router = useRouter(); const t = useT();
  return (
    <form className="lf-mobile-only" style={{ marginBottom: 16 }} role="search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) router.push(`/search?q=${encodeURIComponent(q.trim())}`); }}>
      <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search projects, posts and creators')} aria-label={t('Search')} autoFocus={!initial} />
    </form>
  );
}
