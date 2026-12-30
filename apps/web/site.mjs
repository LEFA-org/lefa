// 두 도메인(lefa.pics = main, beta.lefa.pics = beta)을 가리는 웹 계층의 한 곳 (CBT · OBT). Node(server.mjs) · Vite · Workers · SSR이 같이 쓴다 (import 없음).
// API는 여기서 쓴 x-lefa-site만 본다. 이 값은 권한을 늘리지 않는다 — beta의 익명 공개는 main의 부분집합이다
export const SITE_HEADER = 'x-lefa-site';

/** 브라우저가 부른 호스트가 BETA_URL의 호스트면 beta, 아니면 main */
export function siteOfHost(host, betaUrl) {
  try { return betaUrl && host && new URL(betaUrl).host === host.toLowerCase() ? 'beta' : 'main'; } catch { return 'main'; }
}

/**
 * 단계에 따른 캐시 · 색인 헤더 (계약 §1.5). OBT · RELEASE의 main은 그대로 둔다.
 * beta의 화면은 저장 · 색인 금지, CBT · 닫힘의 main 화면은 매번 확인(no-cache), 이동 · 오류는 저장 금지
 */
export function withSiteCache(res, site, servicePhase) {
  const beta = site === 'beta';
  if (!beta && (servicePhase === 'OBT' || servicePhase === 'RELEASE')) return res;
  const page = /^text\/(html|x-script)/.test(res.headers.get('content-type') ?? '');
  const moved = res.status >= 300 && res.status !== 304;
  if (!page && !moved) return res;
  const headers = new Headers(res.headers);
  // 이미 저장 금지로 정한 응답(토큰이 든 /waitlist/cancel · /confirm, 막힌 화면)은 그대로 둔다
  if (!/\bno-store\b/.test(headers.get('cache-control') ?? '')) headers.set('cache-control', beta ? 'private, no-store' : moved ? 'no-store' : 'no-cache');
  if (beta) headers.set('x-robots-tag', 'noindex');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
