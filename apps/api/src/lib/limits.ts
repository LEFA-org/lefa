// 요청 횟수 제한 — 최근 시간 창 안의 횟수를 센다. API 프로세스 하나 기준이다 (여러 대로 늘리면 공유 저장소로 옮긴다)
import { headers } from '@api/request';

const hits = new Map<string, number[]>();
let swept = Date.now();

/** key로 windowMs 안에 limit번을 넘었으면 true (이번 요청은 세지 않는다). 넘지 않았으면 세고 false */
export function rateLimited(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  if (now - swept > 60_000) { for (const [k, v] of hits) if (!v.length || now - v[v.length - 1]! > 3_600_000) hits.delete(k); swept = now; }
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= limit) { hits.set(key, list); return true; }
  list.push(now); hits.set(key, list);
  return false;
}
export const resetLimits = () => hits.clear(); // 테스트용

/** 요청한 사람의 IP — 웹 서버(프록시)가 붙인 x-forwarded-for의 첫 값. API는 웹 서버 뒤에만 둔다 */
export async function requestIp(): Promise<string> {
  try { return (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'; } catch { return 'local'; }
}

/** 화면에 보일 말 */
export const SLOW_DOWN = 'You’re doing that too often — wait a little and try again.';

export const LIMITS = {
  signupPerIp: [10, 3_600_000],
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
  litorWritesPerToken: [120, 60_000],
} as const satisfies Record<string, readonly [number, number]>;
/** 변환을 기다리는 버전은 한 사람에 이만큼까지 */
export const MAX_PENDING_CONVERSIONS = 5;
