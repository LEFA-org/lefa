import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { and, eq, gt, sql } from 'drizzle-orm';
import { cookies, notFound, perRequest, redirect } from '@api/request';
import { profiles, sessions, users } from '@lefa/db';
import { db } from './db';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const COOKIE = 'lefa_session';
const SESSION_DAYS = 30;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, saltB64, keyB64] = stored.split('$');
  if (algo !== 'scrypt' || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, 'base64');
  const actual = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length);
  return timingSafeEqual(expected, actual);
}

const tokenId = (token: string) => createHash('sha256').update(token).digest('hex');

export async function startSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await db.insert(sessions).values({ id: tokenId(token), userId, expiresAt });
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', expires: expiresAt });
}

export async function endSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.id, tokenId(token)));
  jar.delete(COOKIE);
}

export type Viewer = { id: string; email: string; handle: string | null; displayName: string; avatarKey: string | null; role: string };

/** 지금 요청의 로그인 사용자. 요청마다 한 번만 조회한다 */
export const getViewer = () => perRequest('viewer', async (): Promise<Viewer | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const rows = await db.select({ id: users.id, email: users.email, role: users.role, handle: profiles.handle, displayName: profiles.displayName, avatarKey: sql<string | null>`(select storage_key from media where id = ${profiles.avatarMediaId})` })
    .from(sessions).innerJoin(users, eq(users.id, sessions.userId)).innerJoin(profiles, eq(profiles.userId, users.id))
    // 정지된 계정은 로그인한 것으로 보지 않는다 (13-04 — 정지할 때 세션도 지우지만, 남은 것이 있어도)
    .where(and(eq(sessions.id, tokenId(token)), gt(sessions.expiresAt, new Date()), sql`(${users.suspendedUntil} is null or ${users.suspendedUntil} <= now())`)).limit(1);
  return rows[0] ?? null;
});

/** 로그인이 필요한 곳. 로그인 뒤 원래 자리로 돌아오게 next를 붙인다 */
export async function requireViewer(next: string): Promise<Viewer> {
  const v = await getViewer();
  if (!v) redirect(`/login?next=${encodeURIComponent(next)}`);
  return v;
}

/** 외부로 튕기지 않게: 같은 사이트 경로만 받는다 */
export { safeNext } from './redirect';

/** /ops — 운영자만. 아니면 404처럼 보인다(있는지조차 알리지 않는다) */
export async function requireStaff(): Promise<Viewer> {
  const v = await getViewer();
  if (!v || v.role !== 'staff') notFound();
  return v;
}
