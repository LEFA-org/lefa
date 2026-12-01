import { createHash, randomBytes } from 'node:crypto';
import { and, eq, lt, sql } from 'drizzle-orm';
import { apiTokens, connectCodes } from '@lefa/db';
import { db } from './db';

const hash = (t: string) => createHash('sha256').update(t).digest('hex');

/** 새 토큰 — 원문은 이때만 돌려준다. scope 'read'는 읽기만 (08-09) */
export async function createToken(userId: string, name: string, scope: 'full' | 'read' = 'full'): Promise<string> {
  const raw = `lefa_${randomBytes(24).toString('base64url')}`;
  await db.insert(apiTokens).values({ id: hash(raw), userId, name: name.slice(0, 60) || 'Litor', prefix: raw.slice(0, 9), scope });
  return raw;
}

const bearer = (req: Request) => req.headers.get('authorization')?.match(/^Bearer (lefa_[A-Za-z0-9_-]{20,})$/)?.[1] ?? null;

/** 이만큼 쓰지 않은 토큰은 더는 통하지 않는다 (쓸 때마다 다시 센다) */
export const TOKEN_IDLE_DAYS = 180;

/** Authorization: Bearer lefa_... → 그 토큰 (마지막 사용 시각을 남긴다). 오래 안 쓴 토큰은 null */
export async function requestToken(req: Request): Promise<typeof apiTokens.$inferSelect | null> {
  const raw = bearer(req);
  if (!raw) return null;
  const [t] = await db.update(apiTokens).set({ lastUsedAt: new Date() })
    .where(and(eq(apiTokens.id, hash(raw)), sql`coalesce(${apiTokens.lastUsedAt}, ${apiTokens.createdAt}) > now() - make_interval(days => ${TOKEN_IDLE_DAYS})`,
      // 정지된 계정의 토큰은 통하지 않는다 (정지할 때 지우지만, 남은 것이 있어도)
      sql`not exists (select 1 from users su where su.id = ${apiTokens.userId} and su.suspended_until > now())`)).returning();
  return t ?? null;
}

/** Authorization: Bearer lefa_... → 사용자 id */
export async function tokenUser(req: Request): Promise<string | null> {
  return (await requestToken(req))?.userId ?? null;
}

/** 요청을 보낸 토큰을 지운다 (Litor의 "Disconnect account") */
export async function revokeRequestToken(req: Request): Promise<boolean> {
  const raw = bearer(req);
  if (!raw) return false;
  return (await db.delete(apiTokens).where(eq(apiTokens.id, hash(raw))).returning({ id: apiTokens.id })).length > 0;
}

// ── Litor 브라우저 로그인: 일회용 코드 (5분, 한 번)
export const CONNECT_CODE_TTL_MS = 5 * 60_000;

/** PKCE code_challenge (S256, base64url 43자) — 형식이 맞으면 그대로, 아니면 null */
export const pkceChallenge = (c: unknown) => (typeof c === 'string' && /^[A-Za-z0-9_-]{43}$/.test(c) ? c : null);
const s256 = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');

/** /connect/litor에서 Connect를 누르면 — 원문 코드는 redirect_uri로만 나간다. 바꿀 때 verifier가 challenge와 맞아야 한다 (PKCE) */
export async function createConnectCode(userId: string, tokenName: string, challenge: string): Promise<string> {
  await db.delete(connectCodes).where(lt(connectCodes.expiresAt, new Date())); // 지난 코드 치우기
  const raw = randomBytes(32).toString('base64url');
  await db.insert(connectCodes).values({ id: hash(raw), userId, tokenName: tokenName.slice(0, 60), challenge, expiresAt: new Date(Date.now() + CONNECT_CODE_TTL_MS) });
  return raw;
}

/**
 * 코드 → 새 토큰. 코드는 이때 지워져 다시 쓸 수 없다 (동시에 두 번 와도 하나만 지운다). 틀리거나 쓴 · 지난 코드면 null.
 * verifier의 sha256이 코드를 만들 때 받은 challenge와 맞아야 한다 — 중간에 코드를 가로챈 쪽은 verifier가 없다
 */
export async function exchangeConnectCode(code: unknown, verifier?: unknown): Promise<string | null> {
  if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{20,100}$/.test(code)) return null;
  const [c] = await db.delete(connectCodes).where(eq(connectCodes.id, hash(code))).returning();
  if (!c || c.expiresAt.getTime() <= Date.now()) return null;
  if (!c.challenge || (typeof verifier !== 'string' || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) || s256(verifier) !== c.challenge)) return null;
  return createToken(c.userId, c.tokenName);
}

/** Litor가 보낸 기기 이름 — 제어 문자 없이 한 줄, 40자까지. 없으면 "this computer" */
export const deviceName = (d: unknown) => (typeof d === 'string' ? d.replace(/[\p{Cc}\p{Cf}]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) : '') || 'this computer';
export const litorTokenName = (device: string) => `Litor on ${device}`.slice(0, 60);
