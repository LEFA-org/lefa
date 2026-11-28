'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { SearchInput } from 'ultima-ds';

export function HeaderSearch() {
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  // ⌘K / Ctrl+K는 브라우저에서만 알 수 있다 — 마운트 뒤에 보인다 (hydration 불일치 방지)
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <form role="search" onSubmit={(e) => { e.preventDefault(); const v = q.trim(); router.push(v ? `/search?q=${encodeURIComponent(v)}` : '/search'); }}>
      <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search projects, posts and creators" hotkey="mod+k" showHotkey={mounted} aria-label="Search" />
    </form>
  );
}
