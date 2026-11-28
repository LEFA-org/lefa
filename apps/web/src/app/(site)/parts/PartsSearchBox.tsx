'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { SearchInput } from 'ultima-ds';

export function PartsSearchBox({ initial }: { initial: string }) {
  const router = useRouter(); const [q, setQ] = useState(initial);
  return (
    <form role="search" onSubmit={(e) => { e.preventDefault(); const v = q.trim(); router.push(v ? `/parts?q=${encodeURIComponent(v)}` : '/parts'); }}>
      <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="3004, “plate 1 x 2”, technic pin…" aria-label="Search parts" autoFocus={!initial} />
    </form>
  );
}
