// 쓰기의 Idempotency-Key: 응답을 못 받은 쪽이 같은 키로 다시 보내면 처음 결과를 그대로 돌려준다 (다시 만들지 않는다).
// Litor API는 토큰마다, 웹 액션(/api/rpc, 08-04)은 로그인 세션마다 키가 따로다. 같은 키로 다른 요청(경로 · 크기)을 보내면 422, 처음 요청이 아직 도는 중이면 409. 실패(5xx · 401 · 429)는 남기지 않아 다시 시도할 수 있다
import { createHash } from 'node:crypto';
import { eq, lt } from 'drizzle-orm';
import type { Context, Next } from 'hono';
import { idempotencyKeys } from '@lefa/db';
import { db } from './db';

export const IDEMPOTENCY_TTL_MS = 24 * 3600_000;

export async function idempotent(c: Context, next: Next) {
  const key = c.req.header('idempotency-key');
  // 누구의 키인지: Litor는 토큰, 웹은 세션 쿠키. 로그인 · 가입(auth)은 쿠키를 새로 주므로 다시 돌린다
  const session = c.req.header('cookie')?.match(/(?:^|;\s*)lefa_session=([^;]+)/)?.[1];
  const auth = c.req.header('authorization') ?? (session && !c.req.path.startsWith('/api/rpc/auth/') ? `session ${session}` : undefined);
  if (!key || !auth || c.req.method === 'GET' || c.req.method === 'HEAD') return next();
  if (!/^[\w.-]{8,200}$/.test(key)) return c.json({ error: 'Idempotency-Key must be 8–200 letters, digits, dots, dashes or underscores.', code: 'invalid_request' }, 400);
  const id = createHash('sha256').update(`${auth}\n${key}`).digest('hex');
  // 다시 보낸 multipart는 경계(boundary)가 달라질 수 있어 형식은 ; 앞까지만, 크기로 본다. JSON(웹 액션 인자)은 본문 그대로의 해시
  const type = (c.req.header('content-type') ?? '').split(';')[0]!;
  const size = type === 'application/json' ? createHash('sha256').update(await c.req.raw.clone().text()).digest('hex') : c.req.header('content-length') ?? '';
  const fingerprint = [c.req.method, c.req.path, size, type].join(' ');
  const fresh = await db.insert(idempotencyKeys).values({ id, fingerprint }).onConflictDoNothing().returning({ id: idempotencyKeys.id });
  if (!fresh.length) {
    const [row] = await db.select().from(idempotencyKeys).where(eq(idempotencyKeys.id, id));
    if (row && row.createdAt.getTime() < Date.now() - IDEMPOTENCY_TTL_MS) { await db.delete(idempotencyKeys).where(eq(idempotencyKeys.id, id)); return idempotent(c, next); }
    if (!row || row.fingerprint !== fingerprint) return c.json({ error: 'This Idempotency-Key was already used for a different request.', code: 'idempotency_mismatch' }, 422);
    if (row.status === null) return c.json({ error: 'A request with this Idempotency-Key is still running. Try again in a moment.', code: 'idempotency_in_progress' }, 409);
    return new Response(row.body, { status: row.status, headers: { 'content-type': 'application/json', 'idempotent-replayed': 'true' } });
  }
  try { await next(); } catch (e) { await db.delete(idempotencyKeys).where(eq(idempotencyKeys.id, id)); throw e; }
  const res = c.res;
  if (res.status >= 500 || res.status === 401 || res.status === 429) { await db.delete(idempotencyKeys).where(eq(idempotencyKeys.id, id)); return; }
  await db.update(idempotencyKeys).set({ status: res.status, body: await res.clone().text() }).where(eq(idempotencyKeys.id, id));
}

/** 하루 지난 키 치우기 (워커 정리 작업) */
export const sweepIdempotencyKeys = () => db.delete(idempotencyKeys).where(lt(idempotencyKeys.createdAt, new Date(Date.now() - IDEMPOTENCY_TTL_MS)));
