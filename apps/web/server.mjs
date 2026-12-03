// 배포용 웹 서버: 빌드한 React Router 앱 + /api · /files · /out · /og는 API 서버로 넘긴다 (개발 중에는 Vite가 같은 일을 한다)
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { createRequestHandler } from 'react-router';

const api = process.env.API_ORIGIN ?? 'http://127.0.0.1:3100';
const handler = createRequestHandler(() => import('./build/server/index.js'), 'production');
const app = new Hono();

const proxy = (c) => {
  const u = new URL(c.req.url);
  const headers = new Headers(c.req.raw.headers); headers.delete('host');
  // 브라우저가 본 주소 (Google 로그인 돌아올 주소 등). 앞에 프록시가 이미 붙였으면 그대로 둔다
  if (!headers.has('x-forwarded-host')) headers.set('x-forwarded-host', u.host);
  if (!headers.has('x-forwarded-proto')) headers.set('x-forwarded-proto', u.protocol.replace(':', ''));
  // 요청한 사람의 IP (API의 횟수 제한이 쓴다). 앞에 다른 프록시가 있으면 그 값을 그대로 넘긴다
  if (!headers.has('x-forwarded-for')) { const ip = c.env?.incoming?.socket?.remoteAddress; if (ip) headers.set('x-forwarded-for', ip); }
  return fetch(api + u.pathname + u.search, { method: c.req.method, headers, body: c.req.raw.body, duplex: 'half', redirect: 'manual' });
};
app.all('/api/*', proxy);
app.all('/files/*', proxy);
app.get('/robots.txt', proxy); // 검색엔진 (S1) — API가 만든다
app.get('/sitemap.xml', proxy);
app.get('/out/*', proxy); // 작품의 외부 링크로 나가는 문 (API가 세고 302)
app.get('/og/*', proxy); // 공유 카드 PNG (API가 그린다)
app.use('/assets/*', serveStatic({ root: './build/client', onFound: (_, c) => c.header('cache-control', 'public, max-age=31536000, immutable') }));
app.use('*', serveStatic({ root: './build/client' }));
app.all('*', (c) => handler(c.req.raw));

const port = Number(process.env.PORT ?? 3000);
serve({ fetch: app.fetch, port }, () => console.log(`[web] http://localhost:${port}`));
