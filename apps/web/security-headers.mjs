// 모든 응답에 붙이는 보안 헤더 — 운영 웹 서버(server.mjs)와 개발 서버(vite.config.ts)가 같은 값을 쓴다.
// CSP는 지금 앱이 실제로 쓰는 것만 허용한다: 같은 출처 + 데이터 · blob 이미지 + YouTube · Vimeo 재생기(작품의 외부 영상).
// 스크립트의 'unsafe-inline'은 React Router가 첫 HTML에 넣는 시작 스크립트 때문이다 (nonce로 바꾸는 일은 따로).
// R12: 막힌 화면(비공개 · 삭제 · 없는 주소)은 색인하지도 저장하지도 말라고 알린다. API가 이미 정한 머리는 그대로 둔다
export function deniedHeaders(status) {
  return status === 401 || status === 403 || status === 404 || status === 410 ? { 'x-robots-tag': 'noindex', 'cache-control': 'no-store' } : {};
}

export function securityHeaders({ dev = false } = {}) {
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob:",
    "font-src 'self' data:",
    `connect-src 'self'${dev ? ' ws: wss:' : ''}`,
    "frame-src 'self' https://www.youtube-nocookie.com https://player.vimeo.com",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
    ...(dev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
  return {
    'content-security-policy': csp,
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'SAMEORIGIN',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
    'cross-origin-opener-policy': 'same-origin-allow-popups',
    ...(dev ? {} : { 'strict-transport-security': 'max-age=15552000' }),
  };
}
