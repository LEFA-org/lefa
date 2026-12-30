// Google로 로그인 (OAuth 2.0 authorization code + OpenID userinfo). 키: GOOGLE_CLIENT_ID · GOOGLE_CLIENT_SECRET
// 같은 메일(Google이 확인한 것)로 가입한 계정이 있으면 그 계정에 잇고, 없으면 새로 만든다
import { randomBytes } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { profiles, sessions, users } from '@lefa/db';
import { recordEvent } from './analytics-events';
import { signupBlock } from './cbt-access';
import { claimInvite } from './invites';
import { db } from './db';

export const googleConfigured = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

export function googleAuthUrl(redirectUri: string, state: string): string {
  const q = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID ?? '', redirect_uri: redirectUri, response_type: 'code', scope: 'openid email profile', state, prompt: 'select_account' });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

export type GoogleProfile = { sub: string; email: string; emailVerified: boolean; name: string };

/** code → 토큰 → 사용자 정보. 실패하면 throw */
export async function googleProfile(code: string, redirectUri: string, f: typeof fetch = fetch): Promise<GoogleProfile> {
  const tok = await f('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: process.env.GOOGLE_CLIENT_ID ?? '', client_secret: process.env.GOOGLE_CLIENT_SECRET ?? '', redirect_uri: redirectUri, grant_type: 'authorization_code' }),
  });
  if (!tok.ok) throw new Error(`google token ${tok.status}`);
  const { access_token } = (await tok.json()) as { access_token?: string };
  if (!access_token) throw new Error('google token missing');
  const me = await f('https://openidconnect.googleapis.com/v1/userinfo', { headers: { authorization: `Bearer ${access_token}` } });
  if (!me.ok) throw new Error(`google userinfo ${me.status}`);
  const u = (await me.json()) as { sub?: string; email?: string; email_verified?: boolean; name?: string };
  if (!u.sub || !u.email) throw new Error('google userinfo incomplete');
  return { sub: u.sub, email: u.email.toLowerCase(), emailVerified: u.email_verified === true, name: (u.name ?? '').trim() || u.email.split('@')[0]! };
}

/** 지금 단계에서는 새 계정을 만들 수 없다 (CBT의 초대받지 않은 메일 · 닫힘). 있는 계정의 로그인은 된다 */
export class SignupRefused extends Error {
  constructor(readonly reason: 'invite_only' | 'closed') { super(`google signup refused: ${reason}`); }
}

/** Google로만 가입해 아직 비밀번호가 없는 계정의 password_hash 앞부분 */
export const NO_PASSWORD = 'google$';
export const hasPassword = (hash: string) => !hash.startsWith(NO_PASSWORD);

/**
 * Google 계정 → Lefa 사용자 id (있으면 잇고, 없으면 만든다).
 * 같은 메일의 계정이 있을 때: 그 메일이 확인된 계정이면 그대로 잇는다. 확인 안 된 계정이면 — 누군가 남의 메일로 먼저 가입해 둔 것일 수 있으니 —
 * Google이 방금 이 메일의 주인을 확인했으므로 그 계정의 비밀번호와 로그인을 모두 끊고 잇는다 (주인은 설정에서 새 비밀번호를 정할 수 있다)
 */
export async function googleUser(g: GoogleProfile): Promise<string> {
  const [bySub] = await db.select({ id: users.id }).from(users).where(eq(users.googleSub, g.sub));
  if (bySub) return bySub.id;
  if (g.emailVerified) {
    const [byEmail] = await db.select({ id: users.id, verified: users.emailVerifiedAt }).from(users).where(sql`lower(${users.email}) = ${g.email}`);
    if (byEmail) {
      if (byEmail.verified) { await db.update(users).set({ googleSub: g.sub }).where(eq(users.id, byEmail.id)); return byEmail.id; }
      await db.transaction(async (tx) => {
        await tx.update(users).set({ googleSub: g.sub, emailVerifiedAt: new Date(), passwordHash: `${NO_PASSWORD}${randomBytes(16).toString('hex')}` }).where(eq(users.id, byEmail.id));
        await tx.delete(sessions).where(eq(sessions.userId, byEmail.id));
      });
      return byEmail.id;
    }
  } else {
    // 확인 안 된 메일로는 남의 계정에 잇지 않는다 — 같은 메일이 있으면 막는다
    const [taken] = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${g.email}`);
    if (taken) throw new Error('google email not verified');
  }
  const block = await signupBlock(g.email);
  if (block) throw new SignupRefused(block);
  // 비밀번호로는 들어올 수 없는 값 (scrypt 형식이 아니다) — 설정에서 비밀번호를 정하면 바뀐다 (hasPassword)
  const [u] = await db.insert(users).values({ email: g.email, passwordHash: `${NO_PASSWORD}${randomBytes(16).toString('hex')}`, googleSub: g.sub, emailVerifiedAt: g.emailVerified ? new Date() : null }).returning({ id: users.id });
  await db.insert(profiles).values({ userId: u!.id, displayName: g.name.slice(0, 60) });
  await recordEvent({ kind: 'signup_completed', ownerId: u!.id, viewerId: u!.id, detail: 'google' }); // 분석 (S1): 새 계정일 때만
  await claimInvite(u!.id); // 초대 링크로 왔으면 (S3 · FND-06)
  return u!.id;
}
