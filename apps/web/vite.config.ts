import { reactRouter } from '@react-router/dev/vite';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { securityHeaders } from './security-headers.mjs';

// API(Hono)는 따로 뜬다. 개발 중에는 같은 주소로 보이게 /api · /files · /out · /og · /i를 넘긴다 (쿠키가 같은 출처로 오간다)
const target = process.env.API_ORIGIN ?? 'http://127.0.0.1:3100';
// 브라우저가 본 주소를 API에 알려 준다 — Google 로그인 돌아올 주소 등은 이것으로 만든다
const api = { target, configure: (proxy: { on: (e: 'proxyReq', f: (p: { setHeader: (k: string, v: string) => void }, req: { headers: Record<string, string | string[] | undefined>; socket?: { remoteAddress?: string } }) => void) => void }) => {
  proxy.on('proxyReq', (p, req) => { if (typeof req.headers.host === 'string') p.setHeader('x-forwarded-host', req.headers.host); p.setHeader('x-forwarded-proto', 'http'); if (req.socket?.remoteAddress) p.setHeader('x-forwarded-for', req.socket.remoteAddress); });
} };
// 개발 서버도 운영과 같은 보안 헤더를 붙인다 — E2E가 CSP에 걸리는 것을 미리 잡는다
const devSecurity = (): Plugin => ({ name: 'lefa-security-headers', configureServer(server) { const h = securityHeaders({ dev: true }); server.middlewares.use((_req, res, next) => { for (const [k, v] of Object.entries(h)) res.setHeader(k, v); next(); }); } });
export default defineConfig({
  plugins: [reactRouter(), devSecurity()],
  resolve: {
    alias: {
      '@api': fileURLToPath(new URL('../api/src', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  optimizeDeps: { include: ['lucide-react', 'superjson', 'ultima-ds', 'mediabunny', 'three'] },
  server: { proxy: { '/api': api, '/files': api, '/robots.txt': api, '/sitemap.xml': api, '^/out/': api, '^/og/': api, '^/i/': api } },
  ssr: { noExternal: ['ultima-ds', '@lefa/viewer', '@lefa/model-package'] },
});
