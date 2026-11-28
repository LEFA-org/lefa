'use client';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Pagination } from 'ultima-ds';

// 쪽 번호를 URL(?param=)에 둔다 — 링크로 나눠 줄 수 있게
export function UrlPagination({ count, page, param = 'page', label }: { count: number; page: number; param?: string; label: string }) {
  const router = useRouter(); const path = usePathname(); const sp = useSearchParams();
  return <Pagination count={count} page={page} aria-label={label} onPageChange={(p) => { const n = new URLSearchParams(sp); n.set(param, String(p)); router.replace(`${path}?${n}`, { scroll: false }); }} />;
}
