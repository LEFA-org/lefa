import { useRouter } from '@/lib/navigation';
import { useState } from 'react';
import { SearchInput } from 'ultima-ds';
import { useT } from '@/lib/i18n';

export function PartsSearchBox({ initial }: { initial: string }) {
  const router = useRouter(); const [q, setQ] = useState(initial); const t = useT();
  return (
    <form role="search" onSubmit={(e) => { e.preventDefault(); const v = q.trim(); router.push(v ? `/parts?q=${encodeURIComponent(v)}` : '/parts'); }}>
      <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('3004, “plate 1 x 2”, technic pin…')} aria-label={t('Search parts')} autoFocus={!initial} />
    </form>
  );
}
