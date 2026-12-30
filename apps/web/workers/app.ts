// Cloudflare Workers 진입점 (LEFA_TARGET=cloudflare 빌드만 쓴다). Node 쪽 apps/web/server.mjs가 하던 일을 같은 규칙으로 한다:
//  · /api · /files · /robots.txt · /sitemap.xml · /out · /og · /i는 API로 넘긴다 (서비스 바인딩 API가 있으면 그것으로, 없으면 API_ORIGIN으로 fetch)
//  · 요청한 사람의 IP는 workers/client-ip.ts가 cf-connecting-ip에서 정한 값 하나만 넘기고(x-forwarded-for · cf-connecting-ip), 요청에 적혀 온 IP 머리는 버린다
//  · 모든 응답에 보안 헤더 (정적 파일은 빌드가 만든 _headers가 같은 값을 붙인다)
//  · 정적 파일(build-cf/client)은 assets 바인딩이 Worker보다 먼저 답한다 — 여기까지 온 요청은 화면(SSR) 또는 API 넘기기다
import { createRequestHandler } from 'react-router';
import { setApiTransport } from '../src/lib/api.server';
import { SITE_HEADER, siteOfHost, withSiteCache } from '../site.mjs';
import { withClientIp } from './client-ip';
import { withSecurityHeaders } from './security-headers';
import type { Env } from './env';

const handler = createRequestHandler(() => import('virtual:react-router/server-build'), import.meta.env.MODE);
const DEFAULT_API = 'http://127.0.0.1:3100';

// server.mjs와 같은 목록: /api · /files는 모든 메서드, 나머지는 GET(HEAD)만
const ALL_METHODS = [/^\/api(\/|$)/, /^\/files(\/|$)/];
const GET_ONLY = [/^\/robots\.txt$/, /^\/sitemap\.xml$/, /^\/out\//, /^\/og\//, /^\/i\//];
const isProxied = (method: string, path: string) =>
  ALL_METHODS.some((r) => r.test(path)) || ((method === 'GET' || method === 'HEAD') && GET_ONLY.some((r) => r.test(path)));

/** 서비스 바인딩 주소의 호스트는 의미가 없다 (바인딩이 API Worker로 곧장 간다). 로그에 보이는 이름일 뿐 */
const BINDING_ORIGIN = 'http://lefa-api.internal';
/** 서비스 바인딩을 쓸지. API_ORIGIN_ONLY=1이면 바인딩이 있어도 쓰지 않는다 (로컬에서 기존 Node API로만 돌려 볼 때) */
const viaBinding = (env: Env) => (env.API && env.API_ORIGIN_ONLY !== '1' ? env.API : null);

function proxy(request: Request, url: URL, env: Env): Promise<Response> {
  // 요청에 적혀 온 IP 헤더는 모두 버리고 client-ip.ts가 정한 값 하나만 넘긴다 (x-forwarded-for · cf-connecting-ip에 같은 값)
  const headers = withClientIp(request.headers);
  headers.delete('host');
  // 브라우저가 본 주소 (Google 로그인 돌아올 주소 등). 앞에 프록시가 이미 붙였으면 그대로 둔다
  if (!headers.has('x-forwarded-host')) headers.set('x-forwarded-host', url.host);
  if (!headers.has('x-forwarded-proto')) headers.set('x-forwarded-proto', url.protocol.replace(':', ''));
  // 들어온 도메인 (요청에 적혀 온 값은 버린다)
  headers.set(SITE_HEADER, siteOfHost(url.host, env.BETA_URL));
  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  const init = { method: request.method, headers, body: hasBody ? request.body : undefined, redirect: 'manual' as const };
  const path = url.pathname + url.search;
  // 서비스 바인딩(API)이 있으면 그것으로 — API Worker는 공개 주소가 없다. 없으면 API_ORIGIN으로 fetch (Node API · 로컬)
  const binding = viaBinding(env);
  if (binding) return binding.fetch(new Request(BINDING_ORIGIN + path, init));
  return fetch((env.API_ORIGIN ?? DEFAULT_API).replace(/\/$/, '') + path, init);
}

/** lefa.pics/bl-turn/* 은 EC2의 시세 · 판매자 모사 서버(Cloudflare 터널)가 답한다. Worker 경로가 lefa.pics 전체를 받으니 원래 서버로 그대로 넘긴다 */
const TO_ORIGIN = /^\/bl-turn(\/|$)/;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.hostname === 'lefa.pics' && TO_ORIGIN.test(url.pathname)) return fetch(request);
    // 로그인 쿠키와 출처 검사(APP_URL)가 lefa.pics 하나라 www는 옮겨 보낸다
    if (url.hostname === 'www.lefa.pics') { url.hostname = 'lefa.pics'; return Response.redirect(url.toString(), 301); }
    // 화면(SSR) 로더도 같은 길로 API를 읽는다 (lib/api.server의 apiFetch)
    const binding = viaBinding(env);
    setApiTransport(binding ? (req) => binding.fetch(req) : null);
    // 화면(SSR)은 API를 부를 때 요청의 헤더를 넘긴다 — IP 헤더는 우리가 정한 값으로 바꾼다
    const res = isProxied(request.method, url.pathname) ? await proxy(request, url, env) : await handler(new Request(request, { headers: withClientIp(request.headers) }));
    return withSiteCache(withSecurityHeaders(res), siteOfHost(url.host, env.BETA_URL), env.SERVICE_PHASE);
  },
} satisfies { fetch(request: Request, env: Env): Promise<Response> };
