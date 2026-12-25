// lefa-jobs-runner: 작업 워커 컨테이너(apps/worker/src/container.ts)를 소유하는 작은 Worker.
//   Queue(lefa-jobs) 소비자 → 컨테이너 깨우기, Cron → 주기 작업 + 놓친 작업 훑기, Durable Object(JobsContainer) = 컨테이너 하나.
// 컨테이너는 jobs 표를 비울 때까지 처리하고, 처리 중에는 재우지 않는다. 설명: docs/cloudflare-worker-container.md
import { Container, getContainer } from '@cloudflare/containers';
import { containerEnv, isBusy, onQueue, onScheduled, type Tick, type Wake } from './logic';

export interface Env {
  JOBS_CONTAINER: DurableObjectNamespace<JobsContainer>;
  /** 로컬 시험용: 같은 Queue(lefa-jobs)로 메시지를 넣는다 (운영에서는 API Worker가 넣는다) */
  JOBS_QUEUE: Queue<{ jobId: string }>;
  /** 이 Worker 자신의 설정 (컨테이너로 보내지 않는다) */
  JOBS_RUNNER_DEV_ROUTES?: string;
  /** 가만히 있을 때 컨테이너를 재우기까지 (기본 10m). 처리 중이면 이 시간이 지나도 재우지 않는다 */
  JOBS_RUNNER_SLEEP_AFTER?: string;
  [name: string]: unknown;
}

export class JobsContainer extends Container<Env> {
  defaultPort = 8080;
  requiredPorts = [8080];
  /** 요청이 없어도 이만큼은 살려 둔다. 처리 중에는 onActivityExpired가 /health로 확인해 더 살린다. TBD: 가장 긴 작업(변환 5분 제한 · 가져오기 · 내보내기)보다 길게 정하고 재 본다 */
  sleepAfter = '10m'; // JOBS_RUNNER_SLEEP_AFTER로 바꾼다
  enableInternet = true;
  pingEndpoint = 'container/health';

  constructor(ctx: ConstructorParameters<typeof Container<Env>>[0], env: Env) {
    super(ctx, env);
    this.envVars = containerEnv(env);
    if (env.JOBS_RUNNER_SLEEP_AFTER) this.sleepAfter = env.JOBS_RUNNER_SLEEP_AFTER;
  }

  override async onActivityExpired(): Promise<void> {
    // 잠들 시간이 됐다. 아직 작업을 하고 있으면(긴 변환 · 가져오기) 그대로 둔다 — 아니면 SIGTERM으로 재운다 (도는 작업은 끝내고 나간다)
    if (!this.ctx.container?.running) return;
    console.log('jobs container: activity expired — checking /health');
    let busy = false;
    try { busy = isBusy(await (await this.containerFetch('http://container/health')).json()); } catch { /* 답이 없으면 재운다 */ }
    if (busy) { console.log('jobs container: still busy — keeping it'); this.renewActivityTimeout(); return; }
    console.log('jobs container: idle — stopping');
    await this.stop();
  }

  /** Cron이 "이미 깨어 있을 때만" 보내려고 묻는다 (DO RPC) */
  async isUp(): Promise<boolean> { return !!this.ctx.container?.running; }

  override onStop(): void { console.log('jobs container stopped'); }
  override onError(error: unknown): void { console.error('jobs container error', error); }
}

const stub = (env: Env) => getContainer(env.JOBS_CONTAINER, 'jobs');
const wakeWith = (env: Env): Wake => async (path, body?: Tick) => {
  const res = await stub(env).fetch(new Request(`http://container${path}`, { method: 'POST', body: body ? JSON.stringify(body) : undefined, headers: { 'content-type': 'application/json' } }));
  await res.arrayBuffer(); // 본문을 끝까지 읽는다 — 안 읽으면 Container가 요청이 아직 진행 중이라 보고 재우지 않는다 (inflight)
  if (!res.ok) throw new Error(`container ${path} → ${res.status}`);
};

export default {
  async queue(batch: MessageBatch<{ jobId: string }>, env: Env): Promise<void> { await onQueue(batch, wakeWith(env)); },
  async scheduled(controller: ScheduledController, env: Env): Promise<void> { await onScheduled(controller.cron, wakeWith(env), () => stub(env).isUp()); },
  // 공개 주소는 없다 (workers_dev · routes 꺼 둠). 아래는 로컬 시험(wrangler dev)에서만 켜는 길: JOBS_RUNNER_DEV_ROUTES=1
  async fetch(request: Request, env: Env): Promise<Response> {
    if (env.JOBS_RUNNER_DEV_ROUTES !== '1') return new Response('Not found', { status: 404 });
    const url = new URL(request.url);
    if (url.pathname === '/__dev/enqueue' && request.method === 'POST') { await env.JOBS_QUEUE.send({ jobId: url.searchParams.get('jobId') ?? 'dev' }); return Response.json({ queued: true }); }
    if (url.pathname === '/__dev/health') return stub(env).fetch(new Request('http://container/health'));
    if (url.pathname === '/__dev/tick' && request.method === 'POST') { return Response.json({ ticked: await onScheduled(url.searchParams.get('cron') ?? '* * * * *', wakeWith(env), () => stub(env).isUp()) }); }
    return new Response('Not found', { status: 404 });
  },
};
