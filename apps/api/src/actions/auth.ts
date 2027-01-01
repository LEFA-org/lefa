import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { redirect } from '@api/request';
import { passwordResets, profiles, sessions, users } from '@lefa/db';
import { endSession, hashPassword, safeNext, startSession, verifyPassword } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { appeal, suspensionOf } from '@api/lib/moderation';
import { sendMailSoft } from '@api/lib/outbox';
import { LOGIN_LIMIT, loginFailed, loginLocked, loginSucceeded, sendVerification } from '@api/lib/auth-email';
import { LIMITS, rateLimited, requestIp, SLOW_DOWN } from '@api/lib/limits';
import { mailLimited } from '@api/lib/mail-limits';
import { ABUSE_LIMITS } from '@api/lib/abuse-limits-config';
import { checkHandle, type HandleCheck } from '@api/lib/handles';
import { recordEvent } from '@api/lib/analytics-events';
import { claimInvite } from '@api/lib/invites';
import { nameError } from '@api/lib/content-filter';
import { signupBlock } from '@api/lib/cbt-access';
import { phase } from '@api/lib/service-phase';

export type FormState = { error?: string; fields?: Record<string, string>; suspended?: { until: string; reason: string; message: string }; /** 가입이 거절된 이유가 이미 있는 계정일 때 — 화면이 로그인 · 재설정 링크를 붙인다 */ signin?: true } | undefined;

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const validPassword = (p: string) => p.length >= 8 && /\d/.test(p);

export async function signup(_: FormState, form: FormData): Promise<FormState> {
  const name = str(form, 'name'), email = str(form, 'email').toLowerCase(), password = String(form.get('password') ?? '');
  const fields = { name, email };
  if (!name) return { error: 'Enter your name.', fields };
  const rude = nameError(name);
  if (rude) return { error: rude, fields };
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: 'Enter a valid email address.', fields };
  if (!validPassword(password)) return { error: 'Use at least 8 characters, including a number.', fields };
  if (form.get('age') !== 'on') return { error: 'Lefa is for people aged 14 and over.', fields };
  if (form.get('agree') !== 'on') return { error: 'Please agree to the Terms and Privacy Policy.', fields };
  if (await rateLimited(`signup:${await requestIp()}`, ...LIMITS.signupPerIp)) return { error: SLOW_DOWN, fields };
  // CBT는 초대받은 메일만, 닫힘은 아무도 (계약 §1.4). 가입만으로 참여 권한이 생기지는 않는다
  const block = await signupBlock(email);
  if (block === 'closed') return { error: 'New accounts can’t be created right now.', fields, signin: true };
  const taken = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${email}`).limit(1);
  if (taken.length || block) {
    // 이미 있는 메일인지 응답 문구 · 시간으로 드러내지 않는다: 문구는 일반적으로, 해시 시간은 새 계정을 만들 때와 같게.
    // CBT는 초대 여부도 드러나지 않게 거절과 '이미 있는 계정'이 같은 문구다
    await hashPassword(password);
    return { error: block || phase() === 'CBT' ? 'We couldn’t create an account with these details. During the closed beta only invited emails can sign up. If you already have an account, log in.' : 'We couldn’t create an account with these details. If you already have one, log in or reset your password.', fields, signin: true };
  }
  // 핸들은 가입 직후 안내(welcome)의 첫 단계에서 정한다 — 이름에서 짐작한 빈 핸들을 미리 채워 준다
  const userId = await db.transaction(async (tx) => {
    const [u] = await tx.insert(users).values({ email, passwordHash: await hashPassword(password) }).returning({ id: users.id });
    await tx.insert(profiles).values({ userId: u!.id, displayName: name });
    return u!.id;
  });
  await sendVerification(userId, email);
  await startSession(userId);
  // 분석 (S1): 가입을 마친 자리에서 서버가 남긴다. 유입처는 가입 화면 주소의 utm_* (랜딩의 버튼이 넘겨준다)
  await recordEvent({ kind: 'signup_completed', ownerId: userId, viewerId: userId, detail: 'email', utmSource: str(form, 'utm_source'), utmMedium: str(form, 'utm_medium'), utmCampaign: str(form, 'utm_campaign') });
  await claimInvite(userId); // 초대 링크로 왔으면 그 링크에 가입을 붙인다 (S3 · FND-06, 던지지 않는다)
  redirect(`/welcome?next=${encodeURIComponent(safeNext(form.get('next')))}`);
}

/** 가입 칸에서 핸들이 쓸 만한지 (입력하는 동안 묻는다). 쓸 수 없으면 이유와 비슷한 빈 핸들을 같이 */
export async function checkHandleAvailable(raw: string): Promise<HandleCheck | { ok: false; error: string }> {
  if (await rateLimited(`handle:${await requestIp()}`, ...LIMITS.handleCheckPerIp)) return { ok: false, error: SLOW_DOWN };
  return checkHandle(raw);
}

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const email = str(form, 'email').toLowerCase(), password = String(form.get('password') ?? '');
  if (await rateLimited(`login:${await requestIp()}`, ...LIMITS.loginPerIp)) return { error: SLOW_DOWN, fields: { email } };
  if (await loginLocked(email)) return { error: `Too many tries. Wait ${LOGIN_LIMIT.minutes} minutes, or reset your password.`, fields: { email } };
  const [u] = await db.select().from(users).where(sql`lower(${users.email}) = ${email}`).limit(1);
  if (!u || !(await verifyPassword(password, u.passwordHash))) { await loginFailed(email); return { error: 'Email or password is incorrect.', fields: { email } }; }
  await loginSucceeded(email);
  // 정지된 계정 (13-04): 로그인하지 않고 그 사실 · 사유를 알린다 — 화면에서 이의 제기를 할 수 있다
  const held = await suspensionOf(u.id);
  if (held) return { error: 'Your account is suspended.', suspended: held, fields: { email } };
  await startSession(u.id);
  redirect(safeNext(form.get('next')));
}

export async function logout(): Promise<void> {
  await endSession();
}

const resetId = (t: string) => createHash('sha256').update(t).digest('hex');

export async function requestReset(_: FormState, form: FormData): Promise<FormState> {
  const email = str(form, 'email').toLowerCase();
  const sent = `/reset?sent=${encodeURIComponent(email)}`;
  // 횟수를 넘으면 메일만 보내지 않는다. 계정이 있든 없든 똑같이 세고, 화면도 같다
  if (await mailLimited('reset', email, ABUSE_LIMITS.resetPerIp, ABUSE_LIMITS.resetPerEmail)) redirect(sent);
  const [u] = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${email}`).limit(1);
  // 계정이 있든 없든 같은 화면 — 어떤 메일이 가입돼 있는지 드러내지 않는다
  if (u) {
    const token = randomBytes(24).toString('base64url');
    await db.insert(passwordResets).values({ id: resetId(token), userId: u.id, expiresAt: new Date(Date.now() + 30 * 60_000) });
    await sendMailSoft(email, 'Reset your Lefa password', `Open ${process.env.APP_URL ?? 'http://localhost:3000'}/reset/${token} within 30 minutes.`);
  }
  redirect(sent);
}

export async function resetPassword(_: FormState, form: FormData): Promise<FormState> {
  const token = str(form, 'token'), password = String(form.get('password') ?? '');
  if (!validPassword(password)) return { error: 'Use at least 8 characters, including a number.' };
  const [r] = await db.select().from(passwordResets).where(and(eq(passwordResets.id, resetId(token)), gt(passwordResets.expiresAt, new Date()), isNull(passwordResets.usedAt))).limit(1);
  if (!r) return { error: 'This link has expired. Ask for a new one.' };
  await db.update(users).set({ passwordHash: await hashPassword(password) }).where(eq(users.id, r.userId));
  await db.update(passwordResets).set({ usedAt: new Date() }).where(eq(passwordResets.id, r.id));
  await db.delete(sessions).where(eq(sessions.userId, r.userId));
  await startSession(r.userId);
  redirect('/explore');
}

/** 정지된 계정의 이의 제기 — 로그인할 수 없으니 메일 · 비밀번호를 다시 받는다 */
export async function appealSuspension(email: string, password: string, body: string): Promise<{ ok?: true; error?: string }> {
  const e = email.trim().toLowerCase();
  if (await loginLocked(e)) return { error: `Too many tries. Wait ${LOGIN_LIMIT.minutes} minutes.` };
  const [u] = await db.select().from(users).where(sql`lower(${users.email}) = ${e}`).limit(1);
  if (!u || !(await verifyPassword(password, u.passwordHash))) { await loginFailed(e); return { error: 'Email or password is incorrect.' }; }
  return appeal(u.id, 'user', u.id, body);
}
