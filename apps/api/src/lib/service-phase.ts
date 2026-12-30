// 서비스 단계 (CBT → OBT → RELEASE): 지금 단계 · 어느 도메인으로 들어왔는지 · 단계가 바뀔 때 거는 공개 보류.
// 단계는 SERVICE_PHASE(대문자 그대로) 하나로 정한다. 설정이 잘못됐으면 CLOSED — 권한은 CBT와 같고 가입 · 대기 신청을 닫고 도메인 이동을 하지 않는다. 서버는 죽이지 않는다.
// phase()는 어디서나 읽어도 된다. syncPhase()는 API 게이트만 부른다 (워커가 부르면 워커의 환경 변수가 이력에 섞인다)
import { desc, eq, sql, type SQL } from 'drizzle-orm';
import { SERVICE_PHASES, servicePhaseLog } from '@lefa/db';
import { runInBackground } from '../request';
import { CBT_CONFIG } from './cbt-config';
import { db } from './db';
import { rateLimited, refundHit } from './limits';
import { sendMailSoft } from './outbox';
import { projectPublished, projectShared } from './visibility';

export type ServicePhase = (typeof SERVICE_PHASES)[number];
export type Phase = ServicePhase | 'CLOSED';
export type Site = 'main' | 'beta';
/** 웹 계층이 받은 값을 버리고 실제 호스트로 다시 쓰는 머리. 이 값은 권한을 늘리지 않는다 */
export const SITE_HEADER = 'x-lefa-site';
/** 머리가 없거나 모르는 값이면 main */
export const siteOf = (h: Headers | null | undefined): Site => (h?.get(SITE_HEADER) === 'beta' ? 'beta' : 'main');

const hostOfUrl = (v: string | undefined) => { try { return v ? new URL(v).host : ''; } catch { return ''; } };

/** 환경 변수에서 단계를 정한다. problem은 CLOSED인 까닭 */
export function phaseState(env: Record<string, string | undefined> = process.env): { phase: Phase; problem: string | null } {
  const raw = env.SERVICE_PHASE;
  const closed = (problem: string) => ({ phase: 'CLOSED' as const, problem });
  const known = SERVICE_PHASES.find((p) => p === raw);
  if (!known) return closed(raw ? `SERVICE_PHASE must be ${SERVICE_PHASES.join(', ')} (it is "${raw}").` : 'SERVICE_PHASE is not set.');
  if (known === 'CBT') {
    // beta로 보낼 곳이 없거나 main과 같은 호스트면 이동이 돌고 돈다
    const beta = hostOfUrl(env.BETA_URL), main = hostOfUrl(env.APP_URL);
    if (!beta) return closed('SERVICE_PHASE=CBT needs BETA_URL (a full URL).');
    if (!main) return closed('SERVICE_PHASE=CBT needs APP_URL (a full URL).');
    if (beta === main) return closed('SERVICE_PHASE=CBT needs BETA_URL on a different host from APP_URL.');
  }
  return { phase: known, problem: null };
}
export const phase = (): Phase => phaseState().phase;
/** 작업 화면 · API · 파일이 참여자 전용인 단계 */
export const gated = (p: Phase = phase()): boolean => p === 'CBT' || p === 'CLOSED';

// ── 설정 오류 알림: console.error는 격리 환경(프로세스)마다 한 번, 운영자 메일은 하루 한 통
const MAIL_KEY = 'opmail:service-phase';
let logged = false;
let mailTriedAt = 0;
async function mailProblem(to: string, problem: string): Promise<void> {
  if (await rateLimited(MAIL_KEY, 1, 86_400_000)) return;
  if (!(await sendMailSoft(to, '[Lefa] The service is closed by a settings error', problem))) await refundHit(MAIL_KEY);
}
function reportProblem(problem: string): void {
  if (!logged) { logged = true; console.error(`[service-phase] closed: ${problem}`); }
  const to = process.env.OPERATOR_EMAIL?.trim();
  if (!to || Date.now() - mailTriedAt < 3_600_000) return; // 요청마다 rate_hits를 읽지 않게
  mailTriedAt = Date.now();
  runInBackground(mailProblem(to, problem));
}

// ── 단계가 바뀌면 (§2.2). 닫힘은 이력에 넣지 않는다
let synced: ServicePhase | null = null;
/** 테스트용: 이 프로세스가 기억한 것을 잊는다 */
export function resetPhaseSync(): void { synced = null; logged = false; mailTriedAt = 0; }

type Tx = Pick<typeof db, 'execute' | 'select'>;

/** CBT에서 나올 때: 이번 CBT에 들어올 때 공개 중이 아니었던 공개작과, 공개 승인 기록이 생긴 작품 · 전시관을 보류한다. 첫 CBT는 모든 기록이 대상 */
async function holdOnLeavingCbt(tx: Tx): Promise<void> {
  const [entry, earlier] = await tx.select({ id: servicePhaseLog.id }).from(servicePhaseLog).where(eq(servicePhaseLog.toPhase, 'CBT')).orderBy(desc(servicePhaseLog.id)).limit(2);
  if (!entry) return;
  const entered = sql`(select observed_at from service_phase_log where id = ${entry.id})`;
  // 항목 끄기는 줄의 시각을 바꾸지 않으므로 감사 로그에서 본다
  const since = earlier ? sql`and (greatest(pu.submitted_at, pu.reviewed_at, pu.withdrawn_at) >= ${entered}
    or exists (select 1 from audit_log al where al.target_kind = 'publication' and al.target_id = pu.id::text and al.action = 'publication.narrow' and al.created_at >= ${entered}))` : sql``;
  const recorded = (kind: 'work' | 'creator', target: SQL) => sql`exists (select 1 from publications pu where pu.target_kind = ${kind} and pu.target_id = ${target} ${since})`;
  await tx.execute(sql`update projects pr set public_hold = true where not pr.public_hold and (
    (${projectPublished('pr')} and not exists (select 1 from service_phase_log l where l.id = ${entry.id} and pr.id = any(l.kept_ids)))
    or ${recorded('work', sql`pr.id`)})`);
  await tx.execute(sql`update profiles pf set public_hold = true where not pf.public_hold and ${recorded('creator', sql`pf.user_id`)}`);
}

/** 이력의 마지막 행. settled = 적힌 지 오래돼 배포가 끝났다고 보는가 (DB 시계) */
async function lastRow(q: Tx) {
  const [last] = await q.select({ to: servicePhaseLog.toPhase, settled: sql<boolean>`${servicePhaseLog.observedAt} <= now() - make_interval(secs => ${CBT_CONFIG.phaseSettleMs / 1000})` })
    .from(servicePhaseLog).orderBy(desc(servicePhaseLog.id)).limit(1);
  return last;
}

/**
 * 지금 단계를 이력과 맞추고 돌려준다. 마지막 행을 잠금 없이 먼저 읽고, 다를 때만 잠금을 잡고 한 트랜잭션으로 보류 · 이력을 적는다.
 * 적은 뒤에는 다음 요청들이 마지막 행을 다시 확인하고, 그 행이 CBT_CONFIG.phaseSettleMs를 넘긴 뒤에야 프로세스가 기억한다.
 * 실패하면 던진다 — 보류를 걸지 못한 채 요청을 처리하지 않는다
 */
export async function syncPhase(): Promise<Phase> {
  const { phase: now, problem } = phaseState();
  if (now === 'CLOSED') { reportProblem(problem!); return now; }
  if (synced === now) return now;
  const seen = await lastRow(db);
  if (seen?.to === now) {
    if (seen.settled) synced = now;
    return now;
  }
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('lefa:service-phase', 0))`);
    const last = await lastRow(tx);
    if (last?.to === now) return;
    let keptIds: string[] = [];
    if (now === 'CBT') {
      // 첫 CBT는 비워 둔다. 되돌리기 CBT는 지금 공개 중인 작품을 적어, 나올 때 다시 걸지 않는다
      const [before] = await tx.select({ id: servicePhaseLog.id }).from(servicePhaseLog).where(eq(servicePhaseLog.toPhase, 'CBT')).limit(1);
      if (before) keptIds = (await tx.execute(sql`select pr.id from projects pr where ${projectShared('pr')}`) as unknown as { id: string }[]).map((r) => r.id);
    } else if (last?.to === 'CBT') await holdOnLeavingCbt(tx);
    await tx.insert(servicePhaseLog).values({ fromPhase: last?.to ?? null, toPhase: now, keptIds });
  });
  return now;
}
