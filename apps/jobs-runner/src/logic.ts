// lefa-jobs-runner의 순수 로직 (Cloudflare 모듈을 가져오지 않아 Node에서 시험한다)

/**
 * Cron은 한 시간에 한 번이다. 더 자주 부르면 컨테이너가 잠들 틈이 없어 계속 과금된다
 * (깨어 있는 컨테이너에 요청을 보낼 때마다 sleepAfter가 다시 시작한다). 새 작업은 Queue가 바로 깨우므로 Cron은 놓친 것만 줍는다
 */
export const HOURLY: Tick = { tasks: ['sweep', 'mail'], drain: true };
export type Tick = { tasks: string[]; drain: boolean };

/** JOBS_RUNNER_CRON_TASKS(쉼표로 나눔)가 있으면 Cron이 그 주기 작업만 시킨다. 훑기(drain)는 늘 한다. 없으면 HOURLY 그대로 */
export const hourly = (tasks?: string): Tick => tasks === undefined ? HOURLY : { ...HOURLY, tasks: tasks.split(',').map((t) => t.trim()).filter(Boolean) };

/** 컨테이너에 보내는 요청 (Durable Object 스텁의 fetch로) */
export type Wake = (path: '/wake' | '/tick', body?: Tick) => Promise<void>;

/** Queue 소비자: 메시지가 몇 개든 컨테이너를 한 번 깨우고 바로 ack한다 (일은 jobs 표에 있다 — 메시지는 깨우는 신호일 뿐). 깨우지 못하면 전부 다시 시도 */
export async function onQueue(batch: { ackAll(): void; retryAll(opts?: { delaySeconds?: number }): void }, wake: Wake): Promise<void> {
  try { await wake('/wake'); batch.ackAll(); } catch (e) { console.error('[queue] wake failed', (e as Error).message); batch.retryAll({ delaySeconds: 10 }); }
}

/** Cron: 잠들어 있어도 깨워 주기 작업을 시키고 놓친 작업을 훑게 한다. 실패하면 던진다 (Cloudflare가 실패로 기록하고 다음 Cron에 다시 한다) */
export async function onScheduled(wake: Wake, tasks?: string): Promise<void> { await wake('/tick', hourly(tasks)); }

/** Worker의 문자열 바인딩(vars · secrets)을 컨테이너 환경 변수로. JOBS_RUNNER_* 는 이 Worker 자신의 설정이라 보내지 않는다 */
export function containerEnv(env: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) if (typeof v === 'string' && !k.startsWith('JOBS_RUNNER_')) out[k] = v;
  return out;
}

/** 처리 중이면 재우지 않는다: /health 답이 busy면 true */
export const isBusy = (health: unknown): boolean => !!health && typeof health === 'object' && (health as { busy?: unknown }).busy === true;
