// CBT 참여 권한 (계약 §1 · §1.4). "참여자" = 운영자(role = 'staff')이거나 활성 cbt_access가 있는 계정.
// 권한은 요청마다 DB에서 읽는다(perRequest 메모만) — 회수하면 다음 요청부터 막힌다. 이메일 초대를 계정에 잇는 곳도 여기의 접근 검사 하나다
import { and, desc, eq, isNull, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { cbtAccess, profiles, users } from '@lefa/db';
import { perRequest } from '../request';
import { db } from './db';
import { audit } from './moderation';
import { phase } from './service-phase';

export type Access = 'anon' | 'none' | 'verify_email' | 'member' | 'staff';
type Who = { id: string; role: string };

export const emailKey = (email: string) => email.trim().toLowerCase();
const duplicate = (e: unknown) => (e as { cause?: { code?: string } }).cause?.code === '23505';
const active = eq(cbtAccess.status, 'active');
/** 아직 계정에 잇지 않은 이메일 초대 */
const waiting = (key: string) => and(active, isNull(cbtAccess.userId), eq(cbtAccess.emailKey, key));

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const linked = async (userId: string, q: Pick<Tx, 'select'> = db) => (await q.select({ id: cbtAccess.id }).from(cbtAccess).where(and(active, eq(cbtAccess.userId, userId))).limit(1)).length > 0;

/** 메일 주소를 확인한 계정에 같은 주소의 초대를 잇는다. 그 사이 다른 활성 권한이 생겼으면(유니크 충돌) 그대로 둔다 */
async function claim(userId: string): Promise<void> {
  try {
    await db.execute(sql`update cbt_access a set user_id = u.id, claimed_at = now() from users u
      where u.id = ${userId} and u.email_verified_at is not null and a.status = 'active' and a.user_id is null and a.email_key = lower(btrim(u.email))`);
  } catch (e) {
    if (!duplicate(e)) throw e;
  }
}

/** 활성 권한이 있는가 (없으면 확인된 메일의 초대를 먼저 잇는다). 운영자 판단은 isParticipant */
export const hasAccess = (userId: string): Promise<boolean> => perRequest(`cbt:${userId}`, async () => {
  if (await linked(userId)) return true;
  await claim(userId);
  return linked(userId); // 동시에 온 다른 요청이 이었을 수 있어 다시 읽는다
});

/** 참여자(운영자 포함)인가 — 게이트와, 분석에서 빼야 하는 곳이 쓴다 */
export const isParticipant = async (who: Who): Promise<boolean> => who.role === 'staff' || hasAccess(who.id);

export async function accessOf(who: Who | null): Promise<Access> {
  if (!who) return 'anon';
  if (who.role === 'staff') return 'staff';
  if (await hasAccess(who.id)) return 'member';
  // 초대는 있는데 메일 확인 전이면 "확인을 마쳐 주세요"
  const [pending] = await db.select({ id: cbtAccess.id }).from(cbtAccess)
    .innerJoin(users, and(eq(users.id, who.id), sql`${cbtAccess.emailKey} = lower(btrim(${users.email}))`))
    .where(and(active, isNull(cbtAccess.userId), isNull(users.emailVerifiedAt))).limit(1);
  return pending ? 'verify_email' : 'none';
}

/** 새 계정을 만들 수 있는가. null이면 된다. CBT는 초대받은 메일만, 닫힘은 아무도 */
export async function signupBlock(email: string): Promise<'invite_only' | 'closed' | null> {
  const p = phase();
  if (p === 'CLOSED') return 'closed';
  if (p !== 'CBT') return null;
  const [invite] = await db.select({ id: cbtAccess.id }).from(cbtAccess).where(waiting(emailKey(email))).limit(1);
  return invite ? null : 'invite_only';
}

/** CBT로 되돌렸을 때: 첫 OBT 뒤에 가입한 비참여자에게는 일시 점검 안내 (PRD §7) */
export async function joinedAfterOpening(userId: string): Promise<boolean> {
  const rows = await db.execute(sql`select 1 from users u where u.id = ${userId}
    and u.created_at >= (select min(observed_at) from service_phase_log where to_phase = 'OBT')`) as unknown as unknown[];
  return rows.length > 0;
}

// ── 운영 (Ops › Access). 권한 확인은 부르는 쪽(requireStaff). 감사 로그에는 메일을 남기지 않는다
export type AccessResult = { ok: true } | { error: string };
export const ACCESS_ALREADY_ERROR = 'That account already has access.';
const ALREADY = { error: ACCESS_ALREADY_ERROR };
const NOT_FOUND = { error: 'That access record wasn’t found.' };
const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const userByEmail = async (key: string, q: Pick<Tx, 'select'> = db) => (await q.select({ id: users.id }).from(users).where(sql`lower(btrim(${users.email})) = ${key}`).limit(1))[0];

/** tx를 주면 그 트랜잭션 안에서 한다 (부르는 쪽이 커밋하기 전에는 초대도 감사 로그도 남지 않는다). 유니크 충돌은 savepoint로 감싸 트랜잭션이 중단되지 않게 한다 */
export async function grantAccess(staffId: string, input: { userId?: unknown; email?: unknown }, tx?: Tx): Promise<AccessResult> {
  const q: Tx | typeof db = tx ?? db;
  const userId = typeof input.userId === 'string' && isUuid(input.userId) ? input.userId : null;
  const key = !userId && typeof input.email === 'string' ? emailKey(input.email) : '';
  if (!userId && !(key.length <= 254 && /^\S+@\S+\.\S+$/.test(key))) return { error: 'Enter an account or a valid email address.' };
  const [account] = userId ? await q.select({ id: users.id, email: users.email }).from(users).where(eq(users.id, userId)) : [];
  if (userId && !account) return NOT_FOUND;
  const holder = userId ?? (await userByEmail(key, q))?.id;
  if (holder && await linked(holder, q)) return ALREADY;
  const write = async (w: Tx | typeof db) => {
    // 계정으로 줄 때 그 메일의 초대가 기다리고 있으면 새 줄을 만들지 않고 그 줄을 잇는다
    const [taken] = account ? await w.update(cbtAccess).set({ userId: account.id, claimedAt: new Date() }).where(waiting(emailKey(account.email))).returning({ id: cbtAccess.id }) : [];
    const [row] = taken ? [taken] : await w.insert(cbtAccess).values({ userId, emailKey: key || null, grantedBy: staffId }).returning({ id: cbtAccess.id });
    await audit(staffId, 'cbt_access.grant', 'cbt_access', row!.id, { by: userId ? 'user' : 'email' }, w);
  };
  try {
    await (tx ? tx.transaction(write) : write(db));
  } catch (e) {
    if (duplicate(e)) return ALREADY;
    throw e;
  }
  if (!userId && holder && !tx) await hasAccess(holder); // 이미 확인된 계정이면 바로 이어 목록에 보이게 (tx 안에서는 아직 커밋 전이라 부르는 쪽이 커밋 뒤에)
  return { ok: true };
}

/** 회수된 적이 있는 계정인가 (B03이 "참여가 끝났어요"를 보인다) */
export const wasRevoked = async (userId: string): Promise<boolean> =>
  (await db.select({ id: cbtAccess.id }).from(cbtAccess).leftJoin(users, eq(users.id, userId))
    .where(and(eq(cbtAccess.status, 'revoked'), or(eq(cbtAccess.userId, userId), sql`${cbtAccess.emailKey} = lower(btrim(${users.email}))`))).limit(1)).length > 0;

/** 승인 창의 입력(@handle 또는 메일)이 누구인가. 계정이 없는 메일은 초대가 된다 */
export async function findAccount(query: string): Promise<{ kind: 'account'; userId: string; handle: string | null; email: string } | { kind: 'email'; email: string } | { kind: 'none' }> {
  const text = query.trim();
  const byEmail = /^\S+@\S+\.\S+$/.test(text) && !text.startsWith('@');
  const handle = text.replace(/^@/, '').toLowerCase();
  if (!text || text.length > 254) return { kind: 'none' };
  const [row] = await db.select({ userId: users.id, email: users.email, handle: profiles.handle }).from(users).leftJoin(profiles, eq(profiles.userId, users.id))
    .where(byEmail ? sql`lower(btrim(${users.email})) = ${emailKey(text)}` : sql`lower(${profiles.handle}) = ${handle}`).limit(1);
  if (row) return { kind: 'account', ...row };
  return byEmail ? { kind: 'email', email: emailKey(text) } : { kind: 'none' };
}

/** 변경 이력 (Ops › Access). 감사 로그에는 메일이 없으므로 누구였는지는 여기서 권한 줄을 따라 읽는다 */
export async function accessHistory() {
  return [...await db.execute(sql`select l.id, l.created_at as "at", l.action, l.data->>'by' as "by", l.data->>'reason' as reason, ap.display_name as actor,
      p.handle, coalesce(u.email, a.email_key) as email
    from audit_log l join cbt_access a on a.id::text = l.target_id::text
      left join users u on u.id = a.user_id left join profiles p on p.user_id = a.user_id left join profiles ap on ap.user_id = l.actor_id
    where l.action in ('cbt_access.grant', 'cbt_access.revoke') order by l.created_at desc limit 30`) as unknown as
    { id: string; at: string; action: string; by: string | null; reason: string | null; actor: string | null; handle: string | null; email: string | null }[]];
}

/** 회수. 계정에 이은 줄이면 그 계정의 메일 초대도 함께 거둔다 (남은 초대가 다음 요청에서 권한을 되살리지 않게) */
export async function revokeAccess(staffId: string, id: string, reason?: string): Promise<AccessResult> {
  if (!isUuid(id)) return NOT_FOUND;
  const [row] = await db.select({ userId: cbtAccess.userId, email: users.email }).from(cbtAccess).leftJoin(users, eq(users.id, cbtAccess.userId))
    .where(and(eq(cbtAccess.id, id), active));
  if (!row) return NOT_FOUND;
  const same = row.userId ? or(eq(cbtAccess.userId, row.userId), waiting(emailKey(row.email!))) : eq(cbtAccess.id, id);
  await db.update(cbtAccess).set({ status: 'revoked', revokedBy: staffId, revokedAt: new Date() }).where(and(active, same));
  await audit(staffId, 'cbt_access.revoke', 'cbt_access', id, reason ? { reason } : {});
  return { ok: true };
}

/** 참여자 목록 · 변경 이력 (활성이 먼저). 아직 잇지 않은 초대는 userId가 null */
export async function accessRows() {
  const by = alias(profiles, 'granted_by_profile'), revoker = alias(profiles, 'revoked_by_profile');
  return db.select({
    id: cbtAccess.id, status: cbtAccess.status, userId: cbtAccess.userId, email: sql<string | null>`coalesce(${users.email}, ${cbtAccess.emailKey})`,
    handle: profiles.handle, displayName: profiles.displayName, grantedAt: cbtAccess.grantedAt, claimedAt: cbtAccess.claimedAt, revokedAt: cbtAccess.revokedAt,
    grantedBy: by.displayName, revokedBy: revoker.displayName,
  }).from(cbtAccess)
    .leftJoin(users, eq(users.id, cbtAccess.userId)).leftJoin(profiles, eq(profiles.userId, cbtAccess.userId))
    .leftJoin(by, eq(by.userId, cbtAccess.grantedBy)).leftJoin(revoker, eq(revoker.userId, cbtAccess.revokedBy))
    .orderBy(sql`${cbtAccess.status} = 'active' desc`, desc(cbtAccess.grantedAt)).limit(500);
}
