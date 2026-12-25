// Cloudflare Workers 진입점 (LEFA_TARGET=cloudflare 빌드만 쓴다). Node 쪽 apps/web/server.mjs가 하던 일을 같은 규칙으로 한다:
//  · /api · /files · /robots.txt · /sitemap.xml · /out · /og · /i는 API로 넘긴다 (API_ORIGIN으로 fetch)
//  · 요청한 사람의 IP는 workers/client-ip.ts가 정한 값 하나만 x-forwarded-for로 넘긴다
//  · 모든 응답에 보안 헤더 (정적 파일은 빌드가 만든 _headers가 같은 값을 붙인다)
//  · 정적 파일(build-cf/client)은 assets 바인딩이 Worker보다 먼저 답한다 — 여기까지 온 요청은 화면(SSR) 또는 API 넘기기다
import { createRequestHandler } from 'react-router';
import { clientIp, withClientIp } from './client-ip';
import { withSecurityHeaders } from './security-headers';
import type { Env } from './env';

const handler = createRequestHandler(() => import('virtual:react-router/server-build'), import.meta.env.MODE);
const DEFAULT_API = 'http://127.0.0.1:3100';

// server.mjs와 같은 목록: /api · /files는 모든 메서드, 나머지는 GET(HEAD)만
const ALL_METHODS = [/^\/api(\/|$)/, /^\/files(\/|$)/];
const GET_ONLY = [/^\/robots\.txt$/, /^\/sitemap\.xml$/, /^\/out\//, /^\/og\//, /^\/i\//];
const isProxied = (method: string, path: string) =>
  ALL_METHODS.some((r) => r.test(path)) || ((method === 'GET' || method === 'HEAD') && GET_ONLY.some((r) => r.test(path)));

function proxy(request: Request, url: URL, api: string): Promise<Response> {
  const headers = new Headers(request.headers);
  headers.delete('host');
  // 브라우저가 본 주소 (Google 로그인 돌아올 주소 등). 앞에 프록시가 이미 붙였으면 그대로 둔다
  if (!headers.has('x-forwarded-host')) headers.set('x-forwarded-host', url.host);
  if (!headers.has('x-forwarded-proto')) headers.set('x-forwarded-proto', url.protocol.replace(':', ''));
  // 요청에 적혀 온 IP 헤더는 믿지 않고 client-ip.ts가 정한 값 하나만 넘긴다
  headers.set('x-forwarded-for', clientIp(request.headers));
  for (const h of ['x-real-ip', 'forwarded', 'true-client-ip', 'cf-connecting-ip']) headers.delete(h);
  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  return fetch(api.replace(/\/$/, '') + url.pathname + url.search, { method: request.method, headers, body: hasBody ? request.body : undefined, redirect: 'manual' });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const api = env.API_ORIGIN ?? DEFAULT_API;
    const url = new URL(request.url);
    if (isProxied(request.method, url.pathname)) return withSecurityHeaders(await proxy(request, url, api));
    // 화면(SSR)은 API를 부를 때 요청의 헤더를 넘긴다 — IP 헤더는 우리가 정한 값으로 바꾼다
    return withSecurityHeaders(await handler(new Request(request, { headers: withClientIp(request.headers) })));
  },
} satisfies { fetch(request: Request, env: Env): Promise<Response> };
