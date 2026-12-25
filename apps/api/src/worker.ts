// Lefa API — Cloudflare Workers 진입점. 앱(Hono)은 Node와 같은 app.ts다. 여기에는 Workers 바인딩을 이음새에 꽂는 일만 있다:
//  · JOBS_QUEUE(Queue 바인딩)가 있으면 작업 깨우기를 pg_notify 대신 Queue로 보낸다 (@lefa/pipeline/enqueue — 커밋된 뒤에, waitUntil로)
//  · HYPERDRIVE 바인딩은 lib/db.ts가 요청마다 읽는다 (c.env)
// 설정(vars · secrets)은 process.env로 들어온다 (nodejs_compat_populate_process_env — 호환 날짜 2025-04-01 이후 기본)
import { queueWaker, setJobWaker, type QueueLike } from '@lefa/pipeline/enqueue';
import type { ExecutionContext } from 'hono';
import app from './app';
import { runInBackground } from './request';

export type Bindings = { HYPERDRIVE?: { connectionString: string }; JOBS_QUEUE?: QueueLike } & Record<string, unknown>;

let wired = false;
function wire(env: Bindings): void {
  if (wired) return;
  wired = true;
  if (env.JOBS_QUEUE) setJobWaker(queueWaker(env.JOBS_QUEUE, runInBackground));
}

export default {
  fetch(req: Request, env: Bindings, ctx: ExecutionContext): Response | Promise<Response> {
    wire(env);
    return app.fetch(req, env, ctx);
  },
};
