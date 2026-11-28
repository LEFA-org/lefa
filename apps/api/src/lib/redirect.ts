/** 로그인 뒤 돌아갈 주소 — 같은 사이트 경로만 (열린 리다이렉트 막기) */
export function safeNext(next: unknown, fallback = '/explore'): string {
  return typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : fallback;
}
