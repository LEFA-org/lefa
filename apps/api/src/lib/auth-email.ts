// 메일 주소 확인과 로그인 실패 제한
import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, sql } from 'drizzle-orm';
import { authFailures, emailVerifications, users } from '@lefa/db';
import { db } from './db';
import { sendMailSoft } from './outbox';

const hash = (t: string) => createHash('sha256').update(t).digest('hex');
const appUrl = () => process.env.APP_URL ?? 'http://localhost:3000';

/** 확인 메일 보내기 — 링크는 3일 동안 */
export async function sendVerification(userId: string, email: string): Promise<void> {
  const token = randomBytes(24).toString('base64url');
  await db.insert(emailVerifications).values({ id: hash(token), userId, expiresAt: new Date(Date.now() + 3 * 86_400_000) });
  await sendMailSoft(email, 'Confirm your email for Lefa', `Open ${appUrl()}/verify-email/${token} to confirm this is your email. The link works for 3 days.`);
}

/** 링크의 토큰으로 확인. 쓴 토큰은 지운다 */
export async function verifyEmail(token: string): Promise<'verified' | 'expired'> {
  const [row] = await db.delete(emailVerifications).where(and(eq(emailVerifications.id, hash(token)), gt(emailVerifications.expiresAt, new Date()))).returning();
  if (!row) return 'expired';
  await db.update(users).set({ emailVerifiedAt: sql`coalesce(${users.emailVerifiedAt}, now())` }).where(eq(users.id, row.userId));
  return 'verified';
}

/** 로그인 실패: 메일 주소마다 15분에 5번까지 */
export const LOGIN_LIMIT = { tries: 5, minutes: 15 };
export async function loginLocked(email: string): Promise<boolean> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(authFailures).where(and(eq(authFailures.email, email), gt(authFailures.createdAt, new Date(Date.now() - LOGIN_LIMIT.minutes * 60_000))));
  return (r?.n ?? 0) >= LOGIN_LIMIT.tries;
}
export const loginFailed = (email: string) => db.insert(authFailures).values({ email });
export const loginSucceeded = (email: string) => db.delete(authFailures).where(eq(authFailures.email, email));
