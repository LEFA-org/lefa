// 보안 헤더 · 정적 파일 캐시 — server.mjs와 같은 값을 쓴다 (security-headers.mjs가 원본)
import { deniedHeaders, securityHeaders } from '../security-headers.mjs';

export const SECURITY = securityHeaders();

/** 응답에 보안 헤더를, 막힌 응답에는 색인 · 저장 금지도 붙인다 (API가 이미 정한 값은 그대로 둔다). 응답 본문은 스트림 그대로 넘긴다 */
export function withSecurityHeaders(res: Response): Response {
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries({ ...SECURITY, ...deniedHeaders(res.status) })) if (!h.has(k)) h.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}
