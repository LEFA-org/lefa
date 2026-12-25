// lefa-jobs-runner의 순수 로직 (Cloudflare 모듈을 가져오지 않아 Node에서 시험한다)

/**
 * Cron 표현식 → 컨테이너가 할 주기 작업.
 *  - 5분마다: 청소 + 메일 + 놓친 작업 훑기. 잠든 컨테이너도 깨운다 (일이 없으면 컨테이너는 곧 다시 잠든다)
 *  - 매분: 메일 + 훑기. 이미 깨어 있는 컨테이너에만 보낸다 — 잠든 컨테이너를 매분 깨우면 영영 못 잔다
 * 그래서 잠든 상태에서 놓친 깨우기를 알아채는 데는 최대 5분이 걸린다 (Queue 메시지는 바로 깨운다)
 */
export const CRON_EVERY_MINUTE = '* * * * *';
export const CRON_EVERY_5_MINUTES = '*/5 * * * *';
export type Tick = { tasks: string[]; drain: boolean };
export type CronPlan = Tick & { wakeIfAsleep: boolean };

export function tickFor(cron: string): CronPlan {
  if (cron === CRON_EVERY_5_MINUTES) return { tasks: ['sweep', 'mail'], drain: true, wakeIfAsleep: true };
  return { tasks: ['mail'], drain: true, wakeIfAsleep: false }; // 매분 (알 수 없는 표현식도 가장 가벼운 일)
}

/** 컨테이너에 보내는 요청 (Durable Object 스텁의 fetch로) */
export type Wake = (path: '/wake' | '/tick', body?: Tick) => Promise<void>;

/** Queue 소비자: 메시지가 몇 개든 컨테이너를 한 번 깨우고 바로 ack한다 (일은 jobs 표에 있다 — 메시지는 깨우는 신호일 뿐). 깨우지 못하면 전부 다시 시도 */
export async function onQueue(batch: { ackAll(): void; retryAll(opts?: { delaySeconds?: number }): void }, wake: Wake): Promise<void> {
  try { await wake('/wake'); batch.ackAll(); } catch (e) { console.error('[queue] wake failed', (e as Error).message); batch.retryAll({ delaySeconds: 10 }); }
}

/** Cron: 주기 작업을 시키고 놓친 작업을 훑게 한다. 실패하면 던진다 (Cloudflare가 실패로 기록하고 다음 Cron에 다시 한다). isUp: 컨테이너가 지금 깨어 있는지 */
export async function onScheduled(cron: string, wake: Wake, isUp: () => Promise<boolean>): Promise<'sent' | 'skipped'> {
  const { wakeIfAsleep, ...tick } = tickFor(cron);
  if (!wakeIfAsleep && !(await isUp())) return 'skipped';
  await wake('/tick', tick);
  return 'sent';
}

/** Worker의 문자열 바인딩(vars · secrets)을 컨테이너 환경 변수로. JOBS_RUNNER_* 는 이 Worker 자신의 설정이라 보내지 않는다 */
export function containerEnv(env: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) if (typeof v === 'string' && !k.startsWith('JOBS_RUNNER_')) out[k] = v;
  return out;
}

/** 처리 중이면 재우지 않는다: /health 답이 busy면 true */
export const isBusy = (health: unknown): boolean => !!health && typeof health === 'object' && (health as { busy?: unknown }).busy === true;
