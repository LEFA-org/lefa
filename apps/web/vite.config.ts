import { execSync } from 'node:child_process';
import { reactRouter } from '@react-router/dev/vite';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { securityHeaders } from './security-headers.mjs';
import { SITE_HEADER, siteOfHost } from './site.mjs';

// API(Hono)는 따로 뜬다. 개발 중에는 같은 주소로 보이게 /api · /files · /out · /og · /i를 넘긴다 (쿠키가 같은 출처로 오간다)
const target = process.env.API_ORIGIN ?? 'http://127.0.0.1:3100';
// 브라우저가 본 주소를 API에 알려 준다 — Google 로그인 돌아올 주소 등은 이것으로 만든다
const api = { target, configure: (proxy: { on: (e: 'proxyReq', f: (p: { setHeader: (k: string, v: string) => void }, req: { headers: Record<string, string | string[] | undefined>; socket?: { remoteAddress?: string } }) => void) => void }) => {
  proxy.on('proxyReq', (p, req) => { p.setHeader(SITE_HEADER, siteOfHost(req.headers.host as string | undefined, process.env.BETA_URL)); if (typeof req.headers.host === 'string') p.setHeader('x-forwarded-host', req.headers.host); p.setHeader('x-forwarded-proto', req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'); if (req.socket?.remoteAddress) p.setHeader('x-forwarded-for', req.socket.remoteAddress); });
} };
// 개발 서버도 운영과 같은 보안 헤더를 붙인다 — E2E가 CSP에 걸리는 것을 미리 잡는다
const devSecurity = (): Plugin => ({ name: 'lefa-security-headers', configureServer(server) { const h = securityHeaders({ dev: true }); server.middlewares.use((_req, res, next) => { for (const [k, v] of Object.entries(h)) res.setHeader(k, v); next(); }); } });
// LEFA_TARGET=cloudflare일 때만 Workers 빌드 도구를 올린다 — 기본(Node) 빌드는 이 파일의 다른 부분과 결과가 같다
const cloudflareTarget = process.env.LEFA_TARGET === 'cloudflare';
// 정적 파일(build-cf/client)에 붙는 헤더. Workers의 assets는 Worker 앞에서 답하므로 server.mjs가 하던 보안 헤더 · 오래 캐시를 _headers로 대신한다
// (Worker가 만드는 응답 — 화면 · API 넘기기 — 은 workers/app.ts가 붙인다). 값의 원본은 security-headers.mjs 하나
const cloudflareHeaders = (): Plugin => ({
  name: 'lefa-cloudflare-headers',
  apply: 'build',
  generateBundle() {
    if (this.environment.name !== 'client') return;
    const block = (pattern: string, h: Record<string, string>) => `${pattern}\n${Object.entries(h).map(([k, v]) => `  ${k}: ${v}`).join('\n')}\n`;
    this.emitFile({ type: 'asset', fileName: '_headers', source: [
      block('/*', securityHeaders()),
      block('/assets/*', { 'Cache-Control': 'public, max-age=31536000, immutable' }),
    ].join('\n') });
  },
});
// 번역 카탈로그: 브라우저는 화면 언어 하나만 받는다. 서버(SSR)와 테스트는 src/i18n/index.ts(둘 다)를 그대로 쓰고, 브라우저에서만 index.browser.ts로 바꿔 끼운다.
// 서버는 첫 HTML에 그 언어 파일의 modulepreload를 넣는다 — 진입점이 실행된 뒤에야 받기 시작하면 한 번 더 기다린다. 파일 이름은 브라우저 빌드(먼저 돈다)에서 적어 둔다
const localeSplit = (): Plugin => {
  const both = fileURLToPath(new URL('./src/i18n/index.ts', import.meta.url));
  const one = fileURLToPath(new URL('./src/i18n/index.browser.ts', import.meta.url));
  const chunks: Record<string, string> = {};
  return {
    name: 'lefa-locale-split',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (source === 'virtual:locale-chunks') return '\0locale-chunks';
      if (this.environment.name !== 'client' || !/(^|\/)i18n$/.test(source)) return null;
      const found = await this.resolve(source, importer, { ...options, skipSelf: true });
      return found?.id === both ? one : null;
    },
    load(id) {
      if (id === '\0locale-chunks') return `export default ${JSON.stringify(this.environment.name === 'client' ? {} : chunks)};`;
      return null;
    },
    generateBundle(_, bundle) {
      if (this.environment.name !== 'client') return;
      for (const file of Object.values(bundle)) {
        const lang = file.type === 'chunk' ? /\/src\/i18n\/(ko|ja)\.ts$/.exec(file.facadeModuleId ?? '')?.[1] : undefined;
        if (lang) chunks[lang] = `/${file.fileName}`;
      }
    },
  };
};
// 피드백에 함께 적는 서비스 버전 (빌드한 커밋). git이 없으면 'unknown'
const version = (() => { try { return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return 'unknown'; } })();
export default defineConfig(async ({ mode }) => {
  // 로컬 beta(beta.localhost:3000): 루트 .env의 BETA_URL만 읽는다 (프록시 · SSR이 도메인을 가리는 데 쓴다)
  const beta = loadEnv(mode, fileURLToPath(new URL('../..', import.meta.url)), 'BETA_URL').BETA_URL;
  if (beta) process.env.BETA_URL ??= beta;
  return {
  define: { __APP_VERSION__: JSON.stringify(process.env.APP_VERSION || version) },
  plugins: [
    localeSplit(),
    ...(cloudflareTarget ? [(await import('@cloudflare/vite-plugin')).cloudflare({ viteEnvironment: { name: 'ssr' } }), cloudflareHeaders()] : []),
    reactRouter(),
    devSecurity(),
  ],
  resolve: {
    alias: {
      '@api': fileURLToPath(new URL('../api/src', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  // 3D 뷰어(packages/viewer)가 쓰는 것까지 미리 묶는다 — 처음 3D 화면을 열 때 뒤늦게 찾으면 개발 서버가 화면을 통째로 새로 읽어, 적던 폼이 비워진다 (새 체크아웃의 E2E 첫 올리기가 깨졌다)
  optimizeDeps: { include: ['lucide-react', 'superjson', 'ultima-ds', 'mediabunny', 'three', 'three/examples/jsm/controls/OrbitControls.js', 'three/examples/jsm/loaders/GLTFLoader.js', '@lefa/viewer > three-mesh-bvh'] },
  // .ts.net: tailscale serve(HTTPS)로 밖에서 볼 때 허용한다
  server: { allowedHosts: ['.ts.net'], proxy: { '/api': api, '/files': api, '/robots.txt': api, '/sitemap.xml': api, '^/out/': api, '^/og/': api, '^/i/': api } },
  ssr: { noExternal: ['ultima-ds', '@lefa/viewer', '@lefa/model-package'] },
};
});
