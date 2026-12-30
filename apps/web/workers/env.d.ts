// Cloudflare 빌드(LEFA_TARGET=cloudflare)의 Worker 진입점이 쓰는 타입. 이 폴더는 Node 빌드에 들어가지 않는다
declare module 'virtual:react-router/server-build' {
  import type { ServerBuild } from 'react-router';
  const build: ServerBuild;
  export = build;
}

/** wrangler.jsonc의 vars (로컬은 --var 또는 .dev.vars) */
export interface Env {
  /** API Worker(lefa-api)의 서비스 바인딩. 있으면 API를 이것으로 부르고(공개 주소 없이), 없으면 API_ORIGIN으로 fetch한다 (wrangler.jsonc services) */
  API?: { fetch(request: Request): Promise<Response> };
  /** API(Hono) 주소 — SSR 로더와 /api · /files 넘기기가 쓴다. process.env.API_ORIGIN으로도 읽힌다(nodejs_compat) */
  API_ORIGIN?: string;
  /** '1'이면 서비스 바인딩 API가 있어도 API_ORIGIN으로만 부른다 (로컬에서 Node API로 돌려 볼 때) */
  API_ORIGIN_ONLY?: string;
  /** 공유 카드 · canonical의 절대 주소 (선택) */
  APP_URL?: string;
  /** 테스터 주소 (CBT). 이 호스트로 온 요청이 beta다 */
  BETA_URL?: string;
  /** CBT · OBT · RELEASE (API Worker와 같은 값) — 화면의 캐시 헤더에 쓴다 */
  SERVICE_PHASE?: string;
}
