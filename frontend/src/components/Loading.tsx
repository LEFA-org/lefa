/** Placeholder while a page's first API response is in flight. */
export function Loading({ label = '불러오는 중…' }: { label?: string }) {
  return <p className="lefa-muted page-loading" role="status" aria-live="polite">{label}</p>;
}
