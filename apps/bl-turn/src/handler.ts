// 문 앞 — 비밀값 확인 → 경로·매개변수 해석 → (잘못된 요청은 여기서 400, DO를 깨우지 않는다) → DO가 읽는다.
// index.ts와 나눈 까닭: 이 파일은 Workers 전용 가져오기(cloudflare:workers · 브라우저 패키지)가 없어 vitest로 그대로 시험한다
import { checkKey, KEY_HEADER } from './auth';
import { meta, type Reply } from './api';
import { parseRoute, type Route } from './route';

export type Backend = { serve(route: Route): Promise<Reply> };
export type HandlerEnv = { BL_TURN_SECRET?: string; backend: () => Backend };

export const toResponse = (r: Reply) =>
  new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...r.headers } });

export async function handle(request: Request, env: HandlerEnv): Promise<Response> {
  const t0 = Date.now();
  const u = new URL(request.url);
  const gate = checkKey(request.headers.get(KEY_HEADER), env.BL_TURN_SECRET);
  if (gate !== 'ok') {
    // 비밀값이 서버에 없으면 열어 두지 않는다 (503으로 설정 누락을 알린다) — 있는데 틀리거나 없으면 401
    return toResponse(gate === 'unconfigured'
      ? { status: 503, body: meta(503, '(turn) BL_TURN_SECRET is not set on this Worker — refusing all requests'), headers: {} }
      : { status: 401, body: meta(401, `Missing or wrong ${KEY_HEADER}`), headers: { 'www-authenticate': KEY_HEADER } });
  }
  const route = parseRoute(request.method, u);
  const reply: Reply = route.kind === 'error'
    ? { status: route.status, body: meta(route.status, route.description), headers: {} }
    : await env.backend().serve(route);
  console.log(`[api] ${request.method} ${u.pathname}${u.search} -> ${reply.status} ${Date.now() - t0}ms`);
  return toResponse(reply);
}
