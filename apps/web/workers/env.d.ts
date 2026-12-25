// Cloudflare 빌드(LEFA_TARGET=cloudflare)의 Worker 진입점이 쓰는 타입. 이 폴더는 Node 빌드에 들어가지 않는다
declare module 'virtual:react-router/server-build' {
  import type { ServerBuild } from 'react-router';
  const build: ServerBuild;
  export = build;
}

/** wrangler.jsonc의 vars (로컬은 --var 또는 .dev.vars) */
export interface Env {
  /** API(Hono) 주소 — SSR 로더와 /api · /files 넘기기가 쓴다. process.env.API_ORIGIN으로도 읽힌다(nodejs_compat) */
  API_ORIGIN?: string;
  /** 공유 카드 · canonical의 절대 주소 (선택) */
  APP_URL?: string;
}
