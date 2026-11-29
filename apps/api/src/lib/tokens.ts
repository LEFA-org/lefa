import { createHash, randomBytes } from 'node:crypto';
import { eq, lt } from 'drizzle-orm';
import { apiTokens, connectCodes } from '@lefa/db';
import { db } from './db';

const hash = (t: string) => createHash('sha256').update(t).digest('hex');

/** 새 토큰 — 원문은 이때만 돌려준다 */
export async function createToken(userId: string, name: string): Promise<string> {
  const raw = `lefa_${randomBytes(24).toString('base64url')}`;
  await db.insert(apiTokens).values({ id: hash(raw), userId, name: name.slice(0, 60) || 'Litor', prefix: raw.slice(0, 9) });
  return raw;
}

const bearer = (req: Request) => req.headers.get('authorization')?.match(/^Bearer (lefa_[A-Za-z0-9_-]{20,})$/)?.[1] ?? null;

/** Authorization: Bearer lefa_... → 그 토큰 (마지막 사용 시각을 남긴다) */
export async function requestToken(req: Request): Promise<typeof apiTokens.$inferSelect | null> {
  const raw = bearer(req);
  if (!raw) return null;
  const [t] = await db.update(apiTokens).set({ lastUsedAt: new Date() }).where(eq(apiTokens.id, hash(raw))).returning();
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

/** /connect/litor에서 Connect를 누르면 — 원문 코드는 redirect_uri로만 나간다 */
export async function createConnectCode(userId: string, tokenName: string): Promise<string> {
  await db.delete(connectCodes).where(lt(connectCodes.expiresAt, new Date())); // 지난 코드 치우기
  const raw = randomBytes(32).toString('base64url');
  await db.insert(connectCodes).values({ id: hash(raw), userId, tokenName: tokenName.slice(0, 60), expiresAt: new Date(Date.now() + CONNECT_CODE_TTL_MS) });
  return raw;
}

/** 코드 → 새 토큰. 코드는 이때 지워져 다시 쓸 수 없다 (동시에 두 번 와도 하나만 지운다). 틀리거나 쓴 · 지난 코드면 null */
export async function exchangeConnectCode(code: unknown): Promise<string | null> {
  if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{20,100}$/.test(code)) return null;
  const [c] = await db.delete(connectCodes).where(eq(connectCodes.id, hash(code))).returning();
  if (!c || c.expiresAt.getTime() <= Date.now()) return null;
  return createToken(c.userId, c.tokenName);
}

/** Litor가 보낸 기기 이름 — 제어 문자 없이 한 줄, 40자까지. 없으면 "this computer" */
export const deviceName = (d: unknown) => (typeof d === 'string' ? d.replace(/[\p{Cc}\p{Cf}]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) : '') || 'this computer';
export const litorTokenName = (device: string) => `Litor on ${device}`.slice(0, 60);
