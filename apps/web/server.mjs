// 배포용 웹 서버: 빌드한 React Router 앱 + /api · /files · /out · /og · /i는 API 서버로 넘긴다 (개발 중에는 Vite가 같은 일을 한다)
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { createRequestHandler } from 'react-router';
import { withClientIp } from './client-ip.mjs';
import { deniedHeaders, securityHeaders } from './security-headers.mjs';
import { SITE_HEADER, siteOfHost, withSiteCache } from './site.mjs';

const api = process.env.API_ORIGIN ?? 'http://127.0.0.1:3100';
const handler = createRequestHandler(() => import('./build/server/index.js'), 'production');
const app = new Hono();
const SECURITY = securityHeaders();
// 들어온 도메인 (lefa.pics = main, BETA_URL의 호스트 = beta)
const siteOf = (c) => siteOfHost(new URL(c.req.url).host, process.env.BETA_URL);
// 모든 응답에 보안 헤더, 막힌 응답에는 색인 · 저장 금지도 (API가 이미 정한 값은 그대로 둔다)
app.use('*', async (c, next) => {
  await next();
  const res = c.res; const h = new Headers(res.headers);
  for (const [k, v] of Object.entries({ ...SECURITY, ...deniedHeaders(res.status) })) if (!h.has(k)) h.set(k, v);
  c.res = withSiteCache(new Response(res.body, { status: res.status, statusText: res.statusText, headers: h }), siteOf(c), process.env.SERVICE_PHASE);
});

const proxy = (c) => {
  const u = new URL(c.req.url);
  const headers = new Headers(c.req.raw.headers); headers.delete('host');
  // 브라우저가 본 주소 (Google 로그인 돌아올 주소 등). 앞에 프록시가 이미 붙였으면 그대로 둔다
  if (!headers.has('x-forwarded-host')) headers.set('x-forwarded-host', u.host);
  if (!headers.has('x-forwarded-proto')) headers.set('x-forwarded-proto', u.protocol.replace(':', ''));
  // 요청한 사람의 IP (API의 횟수 제한 · 방문자 키가 쓴다). 요청에 적혀 온 x-forwarded-for는 믿지 않고 client-ip.mjs가 정한 값 하나만 넘긴다
  const safe = withClientIp(c.env?.incoming?.socket?.remoteAddress, headers); headers.set('x-forwarded-for', safe.get('x-forwarded-for')); for (const h of ['x-real-ip', 'forwarded', 'true-client-ip', 'cf-connecting-ip']) headers.delete(h);
  headers.set(SITE_HEADER, siteOf(c)); // 요청에 적혀 온 값은 버린다
  return fetch(api + u.pathname + u.search, { method: c.req.method, headers, body: c.req.raw.body, duplex: 'half', redirect: 'manual' });
};
app.all('/api/*', proxy);
app.all('/files/*', proxy);
app.get('/robots.txt', proxy); // 검색엔진 (S1) — API가 만든다
app.get('/sitemap.xml', proxy);
app.get('/out/*', proxy); // 작품의 외부 링크로 나가는 문 (API가 세고 302)
app.get('/og/*', proxy); // 공유 카드 PNG (API가 그린다)
app.get('/i/*', proxy); // 초대 링크 (S3 · FND-06 — API가 세고 302)
app.use('/assets/*', serveStatic({ root: './build/client', onFound: (_, c) => c.header('cache-control', 'public, max-age=31536000, immutable') }));
app.use('*', serveStatic({ root: './build/client' }));
// 화면(SSR)은 API를 부를 때 요청의 헤더를 넘긴다 — 같은 이유로 IP 헤더는 우리가 정한 값으로 바꾼다
app.all('*', (c) => handler(new Request(c.req.raw, { headers: withClientIp(c.env?.incoming?.socket?.remoteAddress, c.req.raw.headers), duplex: 'half' })));

const port = Number(process.env.PORT ?? 3000);
serve({ fetch: app.fetch, port }, () => console.log(`[web] http://localhost:${port}`));
