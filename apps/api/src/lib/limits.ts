// 요청 횟수 제한 — 최근 시간 창 안의 횟수를 센다. Postgres(rate_hits)에 적어 API 프로세스가 여러 대여도 함께 센다 (08-10)
import { lt, sql } from 'drizzle-orm';
import { rateHits } from '@lefa/db';
import { headers } from '../request';
import { clientIpOf } from './client-ip';
import { db } from './db';

/**
 * key로 windowMs 안에 limit번을 넘었으면 true (이번 요청은 세지 않는다). 넘지 않았으면 세고 false.
 * 같은 키는 트랜잭션 잠금으로 한 번에 하나씩 — 동시에 와도 limit을 넘겨 통과시키지 않는다
 */
export async function rateLimited(key: string, limit: number, windowMs: number): Promise<boolean> {
  return db.transaction(async (t) => {
    await t.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
    const [r] = await t.execute(sql`select count(*)::int as n from rate_hits where key = ${key} and at > now() - make_interval(secs => ${windowMs / 1000})`) as unknown as { n: number }[];
    if ((r?.n ?? 0) >= limit) return true;
    await t.insert(rateHits).values({ key });
    return false;
  });
}
/**
 * key를 마지막으로 센 때부터 windowMs가 아직 안 지났으면 그것이 풀리는 시각, 아니면 null. 세지 않는다 — 단추를 잠글지 읽기만 한다 (limit 1짜리 쿨다운 키용).
 * 같은 키를 rateLimited(key, 1, windowMs)로 센다
 */
export async function cooldownEndsAt(key: string, windowMs: number): Promise<Date | null> {
  const [r] = await db.execute(sql`select max(at) as at from rate_hits where key = ${key}`) as unknown as { at: Date | string | null }[];
  if (!r?.at) return null;
  const end = new Date(new Date(r.at).getTime() + windowMs);
  return end.getTime() > Date.now() ? end : null;
}
/** rateLimited로 센 가장 최근 한 번을 거둔다 (센 뒤에 실제로는 아무것도 하지 못했을 때). 같은 키의 가장 최근 줄 하나만 지운다 */
export const refundHit = (key: string) => db.execute(sql`delete from rate_hits where ctid = (select ctid from rate_hits where key = ${key} order by at desc limit 1)`);
/** 테스트용: 이 접두어로 시작하는 키를 지운다 (없으면 전부) */
export const resetLimits = (prefix = '') => db.delete(rateHits).where(sql`${rateHits.key} like ${`${prefix.replace(/[%_]/g, '')}%`}`);
/** 하루 지난 기록 치우기 (워커 정리 작업) */
export const sweepRateHits = () => db.delete(rateHits).where(lt(rateHits.at, new Date(Date.now() - 86_400_000)));

/** 요청한 사람의 IP — 웹 서버(프록시)가 붙인 x-forwarded-for의 첫 값. API는 웹 서버 뒤에만 둔다 */
export async function requestIp(): Promise<string> {
  try { return clientIpOf(await headers()) || 'local'; } catch { return 'local'; }
}

/** 화면에 보일 말 */
export const SLOW_DOWN = 'You’re doing that too often — wait a little and try again.';

export const LIMITS = {
  signupPerIp: [10, 3_600_000],
  handleCheckPerIp: [60, 60_000], // 가입 칸에서 핸들이 비었는지 묻는 횟수 (입력하는 동안 여러 번)
  loginPerIp: [30, 15 * 60_000],
  uploadsPerUser: [30, 3_600_000],
  importsPerUser: [10, 3_600_000],
  // 링크 확인은 서버가 남의 주소에 접속한다 — 대신 접속해 주는 통로가 되지 않게
  linkChecksPerUser: [60, 3_600_000],
  // AI 제안은 돈이 든다
  aiRunsPerUser: [30, 86_400_000],
  // 구매 계획: 한 사람이 한 시간에 (시세 호출은 캐시 · 하루 한도가 따로 막는다)
  buyPlansPerUser: [30, 3_600_000],
  // 고객지원 문의: 하루 5건
  supportPerUser: [5, 86_400_000],
  // 설명서 오류 신고 (10-07): 한 사람 하루 10건, 한 프로젝트에는 3건
  instructionReportsPerUser: [10, 86_400_000],
  instructionReportsPerProject: [3, 86_400_000],
  // 완성 기록 (10-08): 올리고 고치는 것 하루 20번
  buildRecordsPerUser: [20, 86_400_000],
  litorWritesPerToken: [120, 60_000],
  // 댓글 (08-11): 한 사람 1분 10개(lib/access.ts)에 더해, 같은 IP에서 여러 계정으로 쓰는 도배를 막는다
  commentsPerIp: [30, 60_000],
  // 분석 이벤트 (S0): 한 곳에서 1분 120번까지 — 사람이 누르는 속도로는 닿지 않는다
  eventsPerIp: [120, 60_000],
  // Media Lab v2 프로젝트 복제 · "Keep mine as a copy": 한 사람이 한 시간에 30번 (프로젝트 수 한도는 media-project-config의 PROJECTS_MAX)
  mediaCopiesPerUser: [30, 3_600_000],
  // Media Lab v2 자동 저장: 한 사람이 1분에 120번 (편집기는 조용해진 뒤 1.5초, Quick Create는 0.8초마다 — 탭 둘을 열어 쉬지 않고 고쳐도 닿지 않는다)
  mediaSavesPerUser: [120, 60_000],
} as const satisfies Record<string, readonly [number, number]>;
/** 변환을 기다리는 버전은 한 사람에 이만큼까지 */
export const MAX_PENDING_CONVERSIONS = 5;
/** 변환 큐 전체 상한 (08-10) — 넘으면 누구의 새 업로드도 잠시 받지 않는다 */
export const MAX_QUEUED_CONVERSIONS = 200;
