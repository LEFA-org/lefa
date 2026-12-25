// Lefa API — Cloudflare Workers 진입점. 앱(Hono)은 Node와 같은 app.ts다. 여기에는 Workers 바인딩을 이음새에 꽂는 일만 있다:
//  · JOBS_QUEUE(Queue 바인딩)가 있으면 작업 깨우기를 pg_notify 대신 Queue로 보낸다 (@lefa/pipeline/enqueue — 커밋된 뒤에, waitUntil로)
//  · BUCKET(R2 바인딩)이 있으면 파일 저장소를 R2로 (lefa-files)
//  · HYPERDRIVE 바인딩은 lib/db.ts가 요청마다 읽는다 (c.env)
// 설정(vars · secrets)은 process.env로 들어온다 (nodejs_compat_populate_process_env — 호환 날짜 2025-04-01 이후 기본)
import { queueWaker, setJobWaker, type QueueLike } from '@lefa/pipeline/enqueue';
import { configureStorage, createR2Storage, type R2BucketLike } from '@lefa/pipeline/storage';
import type { ExecutionContext } from 'hono';
import { sweepUploads } from './lib/big-upload';
import app from './app';
import { runInBackground } from './request';

export type Bindings = { HYPERDRIVE?: { connectionString: string }; JOBS_QUEUE?: QueueLike; BUCKET?: R2BucketLike } & Record<string, unknown>;

let wired = false;
function wire(env: Bindings): void {
  if (wired) return;
  wired = true;
  if (env.JOBS_QUEUE) setJobWaker(queueWaker(env.JOBS_QUEUE, runInBackground));
  // 파일은 R2 바인딩 (lefa-files). 바인딩이 없으면(번들 확인 · 시험) 설정(STORAGE_DRIVER)대로
  if (env.BUCKET) configureStorage(createR2Storage(env.BUCKET));
}

export default {
  /** Cron(wrangler.jsonc triggers): 끝나지 않은 큰 업로드와 쓰이지 않은 업로드 파일을 치운다. 그 밖의 정리(표 · 메일 · 변환)는 워커 컨테이너가 한다 (5단계) */
  async scheduled(_event: unknown, env: Bindings, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<void> {
    wire(env);
    ctx.waitUntil(sweepUploads().then((r) => console.log(`[cron] uploads swept: ${r.removed}`)));
  },
  fetch(req: Request, env: Bindings, ctx: ExecutionContext): Response | Promise<Response> {
    wire(env);
    return app.fetch(req, env, ctx);
  },
};
