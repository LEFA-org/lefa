/** 로그인 뒤 돌아갈 주소 — 같은 사이트 경로만 (열린 리다이렉트 막기) */
export function safeNext(next: unknown, fallback = '/explore'): string {
  return typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : fallback;
}

/**
 * Litor 브라우저 로그인의 redirect_uri — 이 컴퓨터(loopback)의 http 주소만: http://127.0.0.1:<port>/… · http://localhost:<port>/…
 * 포트는 꼭 있어야 하고, 사용자 정보(user@)는 받지 않는다. 아니면 null (화면이 거절하고 아무 데도 보내지 않는다)
 */
export function loopbackRedirect(uri: unknown): URL | null {
  if (typeof uri !== 'string' || uri.length > 2000) return null;
  let u: URL;
  try { u = new URL(uri); } catch { return null; }
  if (u.protocol !== 'http:' || (u.hostname !== '127.0.0.1' && u.hostname !== 'localhost')) return null;
  if (!u.port || u.username || u.password || u.hash) return null;
  return u;
}
