import { requestToken } from '@api/lib/tokens';

/**
 * 오류 코드 (07-19): 모든 오류는 { error: 사람이 읽는 문장, code: 아래 중 하나 }. 문장은 바뀔 수 있지만 code는 고정 — Litor는 code로 갈래를 나눈다.
 * 새 코드는 더할 수만 있다 (docs/litor-api.md "Errors", docs/litor-openapi.json)
 */
export const ERROR_CODES = [
  'invalid_request', 'unauthorized', 'forbidden', 'not_found', 'too_large', 'rate_limited', 'internal',
  'base_conflict', 'not_ready', 'already_converted', 'not_converting', 'still_stopping', 'source_missing', 'gallery_full', 'pin_not_in_review',
  'idempotency_mismatch', 'idempotency_in_progress',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
const BY_STATUS: Record<number, ErrorCode> = { 400: 'invalid_request', 401: 'unauthorized', 403: 'forbidden', 404: 'not_found', 413: 'too_large', 422: 'idempotency_mismatch', 429: 'rate_limited', 500: 'internal' };

export const json = (body: unknown, status = 200, headers?: Record<string, string>) => Response.json(body, { status, headers });
/** 오류 응답. 409처럼 상태만으로 뜻이 정해지지 않는 것은 code를 꼭 적는다 */
export const problem = (status: number, message: string, code: ErrorCode = BY_STATUS[status] ?? 'internal', extra?: Record<string, unknown>) =>
  json({ error: message, code, ...extra }, status);

/** 요청한 토큰 (이름이 기기 — 거절된 Sync를 남길 때). 읽기 전용 토큰(08-09)으로 쓰기를 하면 403 forbidden */
export async function authedToken(req: Request): Promise<NonNullable<Awaited<ReturnType<typeof requestToken>>> | Response> {
  const t = await requestToken(req);
  if (!t) return problem(401, 'Missing or invalid token. Create one in Lefa → Settings → Connections.');
  if (t.scope === 'read' && req.method !== 'GET' && req.method !== 'HEAD') return problem(403, 'This token can only read. Use a token with full access to make changes.', 'forbidden');
  return t;
}

/** 토큰의 사용자 id */
export async function authed(req: Request): Promise<string | Response> {
  const t = await authedToken(req);
  return t instanceof Response ? t : t.userId;
}
