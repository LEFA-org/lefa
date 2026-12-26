// 컨테이너 진입점 (Cloudflare Containers · docker run). Node 방식(main.ts)과 달리 LISTEN도 타이머도 없다:
//   - 깨우기는 HTTP: Queue 소비자가 POST /wake, Cron이 POST /tick (메일 · 청소 같은 주기 작업) — 어느 쪽이든 빈 표를 만나면 처리를 멈춘다
//   - "표가 비면 끝": 처리 루프는 claim이 비고 곧 다가올 작업도 없으면 멈추고 대기한다. WORKER_EXIT_WHEN_EMPTY=1이면 대기하지 않고 프로세스를 끝낸다 (한 번 돌리기 · 시험)
//   - GET /health: 처리 중인지 알려 준다 — lefa-jobs-runner(Durable Object)가 이걸 보고 처리 중인 컨테이너를 재우지 않는다
// DB는 DATABASE_URL로 직접(TLS), 파일은 STORAGE_DRIVER=s3 (R2의 S3 호환 API). docs/cloudflare-worker-container.md
import { createServer } from 'node:http';
import { sql } from 'drizzle-orm';
import { connect, type Db } from '@lefa/db';
import { claim, CATALOG_KEY, exists, litorPackBin, writeCatalog } from '@lefa/pipeline';
import { runClaimed } from './run-job';
import { sendNotificationMail } from './notify-mail';
import { sweep } from './sweep';
import { assertEnv, lefaEnv, redact } from '../../api/src/lib/env';

assertEnv('worker');
const { db, client } = connect(process.env.DATABASE_URL, { max: 5 });
const PORT = Number(process.env.PORT ?? 8080);
const EXIT_WHEN_EMPTY = process.env.WORKER_EXIT_WHEN_EMPTY === '1';
/** claim이 비어도 이 안에 다시 가져갈 수 있는 작업(재시도 대기 · 기한이 거의 된 잠금)이 있으면 기다렸다 이어서 한다 */
const NEAR_MS = 90_000;
/** jobs.ts claim과 같은 값: 오래 잠긴 작업은 이 시간 뒤 다시 가져간다 */
const LEASE_MS = 10 * 60_000;

const started = Date.now();
const stats = { processed: 0, failedJobs: 0, lastJobAt: null as string | null, current: null as { id: string; kind: string; since: string } | null };
let stopping = false;
let draining: Promise<void> | null = null;
const running = new Set<string>(); // 도는 중인 주기 작업 (겹쳐 돌지 않게)

/** 가장 빨리 다시 가져갈 수 있는 작업까지 남은 ms (없으면 null). 잠금 기한은 jobs.ts claim과 같은 10분 */
async function nextDueMs(d: Db): Promise<number | null> {
  const rows = await d.execute(sql`
    select (extract(epoch from (min(case when status = 'queued' then run_after else locked_at + ${`${LEASE_MS / 1000} seconds`}::interval end) - now())) * 1000)::float8 as ms
    from jobs where status in ('queued', 'running')`) as unknown as { ms: number | null }[];
  return rows[0]?.ms ?? null;
}
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function drainLoop(): Promise<void> {
  for (;;) {
    if (stopping) return;
    const job = await claim(db);
    if (job) {
      const t = Date.now();
      stats.current = { id: job.id, kind: job.kind, since: new Date(t).toISOString() };
      try { await runClaimed(db, job); stats.processed++; }
      catch (e) { stats.failedJobs++; console.error('[job]', redact(`${job.kind} ${job.id}: ${(e as Error).message}`)); } // 작업 하나가 던져도 루프는 이어 간다 (lease가 끝나면 다시 가져간다)
      finally { stats.current = null; stats.lastJobAt = new Date().toISOString(); }
      console.log(redact(`${job.kind} ${JSON.stringify(job.payload)} — ${Date.now() - t}ms`));
      continue;
    }
    const due = await nextDueMs(db);
    if (due === null || due > NEAR_MS) return; // 표가 비었다 (멀리 있는 재시도는 다음 Cron이 깨운다)
    await sleep(Math.max(due, 500));
  }
}

/** 처리 시작 (이미 돌고 있으면 그대로). 끝나는 시점의 Promise를 돌려준다 */
function drain(): Promise<void> {
  if (!draining) draining = drainLoop().catch((e) => console.error('[drain]', redact((e as Error).message))).finally(() => { draining = null; });
  return draining;
}

/** 주기 작업 — main.ts의 타이머가 하던 일. Cron이 POST /tick으로 시킨다 */
const TASKS: Record<string, () => Promise<string | null>> = {
  mail: async () => { const n = await sendNotificationMail(db); return n ? `notification mail — ${n} sent` : null; },
  sweep: async () => { const r = await sweep(db); return r.requeued || r.removed ? `sweep — ${r.requeued} requeued, ${r.removed} folders removed` : null; },
  /** LDraw 부품 카탈로그가 저장소에 없으면 이미지의 LDraw로 만든다 (API의 부품 화면이 읽는다) */
  catalog: async () => { if (await exists(CATALOG_KEY) !== null) return null; const r = await writeCatalog(); return `catalog built — ${r.parts} parts, ${r.colors} colours`; },
};
function runTask(name: string): void {
  const fn = TASKS[name]; if (!fn || running.has(name)) return;
  running.add(name);
  fn().then((m) => m && console.log(m)).catch((e) => console.error(`[${name}]`, redact((e as Error).message))).finally(() => running.delete(name));
}

console.log(`worker container ready (${lefaEnv()}) — converter ${litorPackBin()}`);

if (EXIT_WHEN_EMPTY) {
  await drain();
  await client.end();
  console.log(`done — ${stats.processed} processed, ${stats.failedJobs} threw`);
  process.exit(0);
}

const json = (res: import('node:http').ServerResponse, code: number, body: unknown) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
const body = (req: import('node:http').IncomingMessage) => new Promise<string>((ok) => { let s = ''; req.on('data', (c) => { if (s.length < 10_000) s += c; }); req.on('end', () => ok(s)); });

const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    if (req.method === 'GET' && (path === '/health' || path === '/')) {
      return json(res, 200, { ok: true, busy: !!draining || running.size > 0, draining: !!draining, tasks: [...running], current: stats.current, processed: stats.processed, failedJobs: stats.failedJobs, lastJobAt: stats.lastJobAt, uptimeSec: Math.round((Date.now() - started) / 1000), stopping });
    }
    if (req.method === 'POST' && path === '/wake') { void drain(); return json(res, 202, { started: true }); }
    if (req.method === 'POST' && path === '/tick') {
      // { tasks?: ['mail','sweep','catalog'], drain?: boolean } — 기본: 훑기(drain)만. 답은 바로, 일은 뒤에서
      let want: { tasks?: string[]; drain?: boolean } = {};
      try { want = JSON.parse((await body(req)) || '{}'); } catch { return json(res, 400, { error: 'bad json' }); }
      const tasks = (want.tasks ?? []).filter((t) => t in TASKS);
      for (const t of tasks) runTask(t);
      if (want.drain !== false) void drain();
      return json(res, 202, { tasks, drain: want.drain !== false });
    }
    json(res, 404, { error: 'not found' });
  } catch (e) { json(res, 500, { error: (e as Error).message }); }
});
server.listen(PORT, () => console.log(`listening on :${PORT}`));

// 재우기(SIGTERM): 새 작업은 더 가져가지 않고, 도는 작업은 끝낸 뒤 나간다 (Cloudflare는 SIGTERM 뒤 한참 기다렸다 SIGKILL을 보낸다). 죽어도 작업은 lease가 끝나면 다시 잡힌다
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => {
  if (stopping) return; stopping = true; console.log(`${s} — finishing the current job`);
  server.close();
  void Promise.resolve(draining).then(() => client.end()).then(() => process.exit(0));
});
void drain(); // 시작하면서 한 번 훑는다 (깨운 이유가 Queue든 Cron이든, 이미 쌓인 일이 있을 수 있다)
runTask('catalog');
