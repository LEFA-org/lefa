// CBT 참여 신청 (0081): 테스터가 되고 싶다는 신청을 받고 운영자가 승인 · 거절한다. OBT 알림 동의(lib/waitlist)와는 표도 동의도 따로다.
// 등록 여부는 응답 내용 · 시간으로 드러내지 않는다 — 응답 전에는 입력 · 벌집 · 한도 · 대기 건수만 보고(모든 신청에 똑같다), 메일 주소로 찾는 일은 모두 runInBackground에서 한다.
// 이미 신청했거나 이미 권한이 있는 메일도 같은 accepted다 (메일함 주인에게만 상태 링크 · 가입 안내가 간다). 로그에는 메일 주소를 남기지 않는다 (오류 코드만)
import { randomBytes } from 'node:crypto';
import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import { WAITLIST_CREATOR_TYPES, WAITLIST_ENTRIES, cbtAccess, cbtApplicationTokens, cbtApplications, users } from '@lefa/db';
import { isUuid } from './analytics-events';
import { ACCESS_ALREADY_ERROR, grantAccess, hasAccess } from './cbt-access';
import { applyOpen, CBT_CONFIG } from './cbt-config';
import { expireApplications } from './cbt-apply-expiry';
import { db } from './db';
import { rateLimited, requestIp } from './limits';
import { type Locale } from './locale';
import { audit } from './moderation';
import { sendMailQuiet } from './outbox';
import { phase } from './service-phase';
import { emailHash, errorCode, later, label, maskEmail, normalizeEmail, requestLocale, type Utm } from './waitlist';
import { applicationMail, serviceUrl, sha256, type ApplicationMailKind } from './waitlist-mail';

type CreatorType = (typeof WAITLIST_CREATOR_TYPES)[number];
type Entry = (typeof WAITLIST_ENTRIES)[number];
export type ApplyInput = { email?: unknown; consent?: unknown; consentVersion?: unknown; age14?: unknown; creatorType?: unknown; note?: unknown; entry?: unknown; utm?: Utm | null; website?: unknown };
export type ApplyResult = { code: 'accepted' | 'invalid_email' | 'consent_required' | 'note_too_long' | 'rate_limited' | 'full' | 'unavailable' } | { code: 'closed'; serviceUrl: string };

const DAY = 86_400_000;
const LIVE = ['pending', 'approved', 'rejected'] as const;
const keepUntil = (from = Date.now()) => new Date(from + CBT_CONFIG.applyRetentionDays! * DAY);
/** 처리를 기다리는(살아 있는) 신청 수 */
const pendingCount = async (): Promise<number> => (await db.select({ n: sql<number>`count(*)::int` }).from(cbtApplications).where(and(eq(cbtApplications.status, 'pending'), gt(cbtApplications.expiresAt, new Date()))))[0]!.n;
const ipKey = async (prefix: string) => `${prefix}:${sha256(await requestIp()).slice(0, 16)}`;

// ── 신청 상태 · 철회 링크: 토큰은 sha256만 저장한다. 만료 전에는 여러 번 열 수 있다
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
async function issueToken(tx: Pick<Tx, 'insert'>, applicationId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await tx.insert(cbtApplicationTokens).values({ id: sha256(token), applicationId, expiresAt: new Date(Date.now() + CBT_CONFIG.applyLinkDays * DAY) });
  return token;
}
/**
 * 메일을 보내기 직전 확인: 줄을 잠그고 아직 기대한 상태이며 메일이 남아 있을 때만 (토큰과 함께) 보낼 대상을 돌려준다.
 * 결정 뒤 보내기 전에 철회 · 만료가 끼어들면 null — 철회한 사람에게 메일도 토큰도 나가지 않는다
 */
async function mailTarget(id: string, statuses: readonly string[], withToken: boolean): Promise<{ email: string; locale: Locale; token?: string } | null> {
  return db.transaction(async (tx) => {
    const [row] = await tx.select({ email: cbtApplications.email, status: cbtApplications.status, locale: cbtApplications.locale }).from(cbtApplications).where(eq(cbtApplications.id, id)).for('update');
    if (!row?.email || !statuses.includes(row.status)) return null;
    return { email: row.email, locale: row.locale, ...(withToken ? { token: await issueToken(tx, id) } : {}) };
  });
}
/** 메일 한 통. 받는 사람의 언어로, 실패해도 던지지 않고 보냈는지만 돌려준다 (로그에는 오류 코드만) */
async function send(to: string, kind: ApplicationMailKind, locale: Locale, token?: string): Promise<boolean> {
  try {
    const m = applicationMail(kind, locale, token);
    await sendMailQuiet(to, m.subject, m.body);
    return true;
  } catch (e) {
    console.error(`[cbt-apply] ${kind} mail failed: ${errorCode(e)}`);
    return false;
  }
}

/** 신청 (누구나). 순서: 단계 → 메일 형식 → 동의(만 14세 확인 포함) → 메모 길이 → 벌집 → IP · 메일 한도 → 대기 건수 상한 */
export async function apply(input: ApplyInput | null | undefined): Promise<ApplyResult> {
  if (!applyOpen(phase())) return { code: 'closed', serviceUrl: serviceUrl() };
  const email = normalizeEmail(input?.email);
  if (!email) return { code: 'invalid_email' };
  if (input!.consent !== true || input!.age14 !== true || input!.consentVersion !== CBT_CONFIG.consentVersion) return { code: 'consent_required' };
  const note = typeof input!.note === 'string' ? input!.note.trim().replace(/\s+/g, ' ') : '';
  if (note.length > CBT_CONFIG.applyNoteMax) return { code: 'note_too_long' };
  const creatorType: CreatorType | null = WAITLIST_CREATOR_TYPES.find((t) => t === input!.creatorType) ?? null;
  const entry: Entry = WAITLIST_ENTRIES.find((e) => e === input!.entry) ?? 'direct';
  const utm = { source: label(input!.utm?.source), medium: label(input!.utm?.medium), campaign: label(input!.utm?.campaign), content: label(input!.utm?.content) };
  // 벌집: 사람 눈에 보이지 않는 칸이 차 있으면 봇이다. 같은 답을 주되 아무것도 저장하지 않는다 (한도도 쓰지 않는다)
  const trap = input!.website;
  if (trap !== undefined && trap !== null && trap !== '' && trap !== false) return { code: 'accepted' };
  const hash = emailHash(email);
  try {
    const [ipMax, ipWindow] = CBT_CONFIG.applyPerIp;
    if (await rateLimited(await ipKey('cbt-apply-ip'), ipMax, ipWindow)) return { code: 'rate_limited' };
    if (await rateLimited(`cbt-apply-mail:${hash.slice(0, 32)}`, ...CBT_CONFIG.applyPerEmail)) return { code: 'rate_limited' };
    if (await pendingCount() >= CBT_CONFIG.applyPendingMax) return { code: 'full' };
    const locale = await requestLocale();
    later('apply', () => store({ email, creatorType, note: note || null, entry, utm }, locale));
  } catch (e) {
    console.error(`[cbt-apply] apply unavailable: ${errorCode(e)}`);
    return { code: 'unavailable' };
  }
  return { code: 'accepted' };
}

/** 상태 링크 다시 받기 ("Already applied? Check your application"). 신청이 있는 메일에만 보내고 응답은 늘 같다. 받지 않는 단계에서도 쓸 수 있다 */
export async function requestStatusLink(input: { email?: unknown } | null | undefined): Promise<{ code: 'accepted' | 'invalid_email' | 'rate_limited' | 'unavailable' }> {
  const email = normalizeEmail(input?.email);
  if (!email) return { code: 'invalid_email' };
  try {
    const [ipMax, ipWindow] = CBT_CONFIG.applyPerIp;
    if (await rateLimited(await ipKey('cbt-status-ip'), ipMax, ipWindow)) return { code: 'rate_limited' };
    const hash = emailHash(email);
    if (await rateLimited(`cbt-status-mail:${hash.slice(0, 32)}`, ...CBT_CONFIG.applyPerEmail)) return { code: 'rate_limited' };
    later('status link', async () => {
      await expireApplications(hash);
      const [a] = await db.select({ id: cbtApplications.id }).from(cbtApplications).where(and(eq(cbtApplications.emailHash, hash), inArray(cbtApplications.status, LIVE)));
      const to = a ? await mailTarget(a.id, LIVE, true) : null;
      if (to) await send(to.email, 'status', to.locale, to.token);
    });
  } catch (e) {
    console.error(`[cbt-apply] status link unavailable: ${errorCode(e)}`);
    return { code: 'unavailable' };
  }
  return { code: 'accepted' };
}

type Application = { email: string; creatorType: CreatorType | null; note: string | null; entry: Entry; utm: { source: string | null; medium: string | null; campaign: string | null; content: string | null } };

/** 이 메일에 이미 권한이 있는가 (메일 초대, 계정에 이은 권한, 운영자). unclaimed는 아직 계정에 잇지 않은 초대 */
async function accessOf(email: string): Promise<{ has: boolean; unclaimed: boolean }> {
  const rows = await db.execute(sql`select a.user_id is null as unclaimed from cbt_access a left join users u on u.id = a.user_id
    where a.status = 'active' and (a.email_key = ${email} or lower(btrim(u.email)) = ${email})
    union all select false from users where role = 'staff' and lower(btrim(email)) = ${email}`) as unknown as { unclaimed: boolean }[];
  return { has: rows.length > 0, unclaimed: rows.some((r) => r.unclaimed) };
}

/**
 * 새 메일이면 pending으로 저장하고 접수 메일(상태 링크)을 보낸다. 이미 신청했으면(pending · approved) 그대로 두고 상태 링크 메일만 보낸다.
 * 거절된 메일은 다시 pending이 된다 (최초 유입은 새 신청의 것으로). 이미 권한이 있으면 저장하지 않고, 아직 계정에 잇지 않은 초대라면 가입 안내를 다시 보낸다
 */
async function store(a: Application, locale: Locale): Promise<void> {
  const hash = emailHash(a.email);
  await expireApplications(hash);
  const held = await accessOf(a.email);
  if (held.has) {
    if (held.unclaimed) await send(a.email, 'approved', locale);
    return;
  }
  const values = { email: a.email, emailHash: hash, creatorType: a.creatorType, note: a.note, consentVersion: CBT_CONFIG.consentVersion, entry: a.entry, locale, ...a.utm, expiresAt: keepUntil() };
  const [fresh] = await db.insert(cbtApplications).values(values).onConflictDoNothing({ target: cbtApplications.emailHash }).returning({ id: cbtApplications.id });
  let id = fresh?.id ?? null;
  let kind: ApplicationMailKind = 'receipt';
  if (!id) {
    const [again] = await db.update(cbtApplications).set({ ...values, status: 'pending', consentedAt: new Date(), createdAt: new Date(), decidedBy: null, decidedAt: null, accessId: null, receiptMailAt: null, decisionMailAt: null })
      .where(and(eq(cbtApplications.emailHash, hash), eq(cbtApplications.status, 'rejected'))).returning({ id: cbtApplications.id });
    id = again?.id ?? null;
  }
  if (!id) { // 이미 pending · approved: 같은 응답을 주되 메일함 주인에게 상태 링크를 보낸다
    const [old] = await db.select({ id: cbtApplications.id }).from(cbtApplications).where(eq(cbtApplications.emailHash, hash));
    if (!old) return;
    id = old.id; kind = 'status';
  }
  const to = await mailTarget(id, LIVE, true); // 보내기 직전에 철회 · 만료가 끼어들지 않았는지 다시 본다
  if (!to) return;
  const ok = await send(to.email, kind, kind === 'status' ? to.locale : locale, to.token);
  if (ok && kind === 'receipt') await db.update(cbtApplications).set({ receiptMailAt: new Date() }).where(eq(cbtApplications.id, id));
}

// ── 신청자의 링크 (상태 확인 · 철회). 토큰이 곧 신원이다
const usable = (token: unknown) => and(eq(cbtApplicationTokens.id, typeof token === 'string' && token.length <= 100 ? sha256(token) : ''), gt(cbtApplicationTokens.expiresAt, new Date()));
export type StatusTarget = { valid: false } | { valid: true; email: string; status: 'pending' | 'approved' | 'rejected'; appliedAt: Date; creatorType: CreatorType | null; expiresAt: Date; canWithdraw: boolean };

/** 링크를 열었을 때 보일 것: 가린 메일 · 상태 · 신청일 · 만드는 방식 · 보관 만료일. 토큰은 쓰지 않는다 */
export async function statusTarget(token: unknown): Promise<StatusTarget> {
  const [a] = await db.select({ email: cbtApplications.email, status: cbtApplications.status, createdAt: cbtApplications.createdAt, creatorType: cbtApplications.creatorType, expiresAt: cbtApplications.expiresAt })
    .from(cbtApplicationTokens).innerJoin(cbtApplications, eq(cbtApplications.id, cbtApplicationTokens.applicationId)).where(usable(token));
  if (!a?.email || !(LIVE as readonly string[]).includes(a.status)) return { valid: false };
  const status = a.status as 'pending' | 'approved' | 'rejected';
  return { valid: true, email: maskEmail(a.email), status, appliedAt: a.createdAt, creatorType: a.creatorType, expiresAt: a.expiresAt, canWithdraw: status !== 'approved' };
}

/** 철회: 메일 · 해시 · 메모를 바로 지우고 withdrawn. 승인된 신청은 메일 초대가 따로 있어 여기서 지우지 않는다 (문의처로) */
export async function withdraw(input: { token?: unknown } | null | undefined): Promise<{ code: 'withdrawn' | 'expired' | 'not_allowed' }> {
  return db.transaction(async (tx) => {
    const [t] = await tx.select({ applicationId: cbtApplicationTokens.applicationId }).from(cbtApplicationTokens).where(usable(input?.token));
    if (!t) return { code: 'expired' as const };
    const [a] = await tx.select({ status: cbtApplications.status, email: cbtApplications.email }).from(cbtApplications).where(eq(cbtApplications.id, t.applicationId)).for('update');
    if (!a?.email) return { code: 'expired' as const };
    if (a.status === 'approved') return { code: 'not_allowed' as const };
    if (a.status !== 'pending' && a.status !== 'rejected') return { code: 'expired' as const };
    await tx.update(cbtApplications).set({ email: null, emailHash: null, note: null, status: 'withdrawn' }).where(eq(cbtApplications.id, t.applicationId));
    await tx.delete(cbtApplicationTokens).where(eq(cbtApplicationTokens.applicationId, t.applicationId));
    return { code: 'withdrawn' as const };
  });
}

// ── 운영 (Ops). 권한 확인은 부르는 쪽(requireStaff). 감사 로그에는 메일을 남기지 않는다
export type DecideResult = { ok: true } | { error: 'not_found' | 'not_pending' | 'bad_input' | 'grant_failed' };

const accessIdFor = async (tx: Pick<Tx, 'select'>, email: string): Promise<string | null> => (await tx.select({ id: cbtAccess.id }).from(cbtAccess).leftJoin(users, eq(users.id, cbtAccess.userId))
  .where(and(eq(cbtAccess.status, 'active'), sql`(${cbtAccess.emailKey} = ${email} or lower(btrim(${users.email})) = ${email})`)).limit(1))[0]?.id ?? null;

/** 승인: pending 줄을 잠그고 → 기존 grantAccess(메일 초대) → approved. 이미 권한이 있으면 그 권한에 이어 승인 처리한다. 커밋 뒤에 승인 안내 메일 */
export async function approveApplication(staffId: string, id: unknown): Promise<DecideResult> {
  if (typeof id !== 'string' || !isUuid(id)) return { error: 'not_found' };
  const sent = await db.transaction(async (tx): Promise<DecideResult | { email: string; locale: Locale }> => {
    const [row] = await tx.select().from(cbtApplications).where(eq(cbtApplications.id, id)).for('update');
    if (!row) return { error: 'not_found' };
    if (row.status !== 'pending' || !row.email) return { error: 'not_pending' };
    const granted = await grantAccess(staffId, { email: row.email }, tx); // 같은 트랜잭션: 뒤의 update가 실패하면 초대도 함께 되돌아간다
    if ('error' in granted && granted.error !== ACCESS_ALREADY_ERROR) return { error: 'grant_failed' };
    const accessId = await accessIdFor(tx, row.email);
    await tx.update(cbtApplications).set({ status: 'approved', decidedBy: staffId, decidedAt: new Date(), accessId, expiresAt: keepUntil() }).where(eq(cbtApplications.id, id));
    await audit(staffId, 'cbt_application.approve', 'cbt_application', id, { already: 'error' in granted }, tx);
    // 이미 권한이 있던 메일에는 안내 메일을 다시 보내지 않는다
    return 'error' in granted ? { ok: true } : { email: row.email, locale: row.locale };
  });
  if (!('email' in sent)) return sent;
  // 이미 계정이 있는 메일이면 초대를 바로 잇는다 (커밋 전에는 다른 연결에서 보이지 않아 여기서)
  const [holder] = await db.select({ id: users.id }).from(users).where(sql`lower(btrim(${users.email})) = ${sent.email}`).limit(1);
  if (holder) await hasAccess(holder.id);
  const to = await mailTarget(id, ['approved'], false); // 보내기 직전에 다시 확인
  if (to && await send(to.email, 'approved', to.locale)) await db.update(cbtApplications).set({ decisionMailAt: new Date() }).where(eq(cbtApplications.id, id));
  return { ok: true };
}

/** 거절: 감사 로그용 메모가 필수다 (신청자에게는 보이지 않는다). 신청자에게는 거절 메일(상태 링크 포함)이 간다 */
export async function rejectApplication(staffId: string, id: unknown, note: unknown): Promise<DecideResult> {
  if (typeof id !== 'string' || !isUuid(id)) return { error: 'not_found' };
  const text = typeof note === 'string' ? note.trim() : '';
  if (!text || text.length > 500) return { error: 'bad_input' };
  const mail = await db.transaction(async (tx): Promise<DecideResult | { email: string; locale: Locale }> => {
    const [row] = await tx.select({ status: cbtApplications.status, email: cbtApplications.email, locale: cbtApplications.locale }).from(cbtApplications).where(eq(cbtApplications.id, id)).for('update');
    if (!row) return { error: 'not_found' };
    if (row.status !== 'pending' || !row.email) return { error: 'not_pending' };
    await tx.update(cbtApplications).set({ status: 'rejected', decidedBy: staffId, decidedAt: new Date(), expiresAt: keepUntil() }).where(eq(cbtApplications.id, id));
    await audit(staffId, 'cbt_application.reject', 'cbt_application', id, { note: text }, tx);
    return { email: row.email, locale: row.locale };
  });
  if (!('email' in mail)) return mail;
  const to = await mailTarget(id, ['rejected'], true); // 그 사이 철회했으면 메일도 토큰도 없다
  if (to && await send(to.email, 'declined', to.locale, to.token)) await db.update(cbtApplications).set({ decisionMailAt: new Date() }).where(eq(cbtApplications.id, id));
  return { ok: true };
}

export const APPLICATION_FILTERS = ['pending', 'approved', 'rejected', 'all'] as const;
export type ApplicationFilter = (typeof APPLICATION_FILTERS)[number];

type Row = { id: string; email: string | null; creatorType: string | null; note: string | null; status: string; locale: string; entry: string; source: string | null; medium: string | null; campaign: string | null;
  createdAt: Date; expiresAt: Date; decidedAt: Date | null; accessId: string | null; decidedBy: string | null };
/** raw 질의의 날짜 열은 문자열로 온다 */
const toDate = <T extends Record<string, unknown>>(r: T, keys: string[]): T => { for (const k of keys) if (typeof r[k] === 'string') (r as Record<string, unknown>)[k] = new Date(r[k] as string); return r; };
const TIMES = ['createdAt', 'expiresAt', 'decidedAt', 'consentedAt', 'receiptMailAt', 'decisionMailAt'];
const ROW = sql`a.id, a.email, a.creator_type as "creatorType", a.note, a.status, a.locale, a.entry, a.source, a.medium, a.campaign,
  a.created_at as "createdAt", a.expires_at as "expiresAt", a.decided_at as "decidedAt", a.access_id as "accessId", d.display_name as "decidedBy"`;

/** 운영 목록 (Ops › Testers › Applied). 메일은 운영자에게만 보이고 로그 · 감사 로그에는 남지 않는다. 오래된 것부터(pending) · 최근 결정부터(그 밖) */
export async function applicationRows(filter: ApplicationFilter, q: string) {
  const term = q.trim().slice(0, 100).replace(/[\\%_]/g, (c) => `\\${c}`);
  const where = and(
    // 기한이 지난 pending은 정리 작업이 지우기 전에도 보이지 않는다 (배지 · 대기 건수와 같은 기준)
    filter === 'all' ? sql`(a.status in ('approved', 'rejected') or (a.status = 'pending' and a.expires_at > now()))`
      : filter === 'pending' ? sql`(a.status = 'pending' and a.expires_at > now())` : sql`a.status = ${filter}`,
    term ? sql`(a.email ilike ${`%${term}%`} or a.note ilike ${`%${term}%`})` : undefined);
  const rows = (await db.execute(sql`select ${ROW} from cbt_applications a left join profiles d on d.user_id = a.decided_by where ${where}
    order by ${filter === 'pending' ? sql`a.created_at asc` : sql`coalesce(a.decided_at, a.created_at) desc`} limit ${CBT_CONFIG.applyListMax}`) as unknown as Row[]).map((r) => toDate(r, TIMES));
  const [c] = await db.execute(sql`select count(*) filter (where status = 'pending' and expires_at > now())::int as pending, count(*) filter (where status = 'approved')::int as approved, count(*) filter (where status = 'rejected')::int as rejected
    from cbt_applications`) as unknown as { pending: number; approved: number; rejected: number }[];
  return { rows, counts: c! };
}

/** 신청 한 건의 상세: 유입 · 언어 · 동의 · 같은 메일의 이전 결정 · 이력(신청 · 메일 발송 · 결정) */
export async function applicationDetail(id: unknown) {
  if (typeof id !== 'string' || !isUuid(id)) return null;
  const [a] = (await db.execute(sql`select ${ROW}, a.content, a.consent_version as "consentVersion", a.consented_at as "consentedAt", a.receipt_mail_at as "receiptMailAt", a.decision_mail_at as "decisionMailAt"
    from cbt_applications a left join profiles d on d.user_id = a.decided_by where a.id = ${id} and a.status in ('pending', 'approved', 'rejected')`) as unknown as (Row & { content: string | null; consentVersion: string; consentedAt: Date; receiptMailAt: Date | null; decisionMailAt: Date | null })[]).map((r) => toDate(r, TIMES));
  if (!a) return null;
  // 감사 로그에는 이 줄의 결정이 모두 남아 있다. 신청을 다시 낸 줄이면 그 전의 결정은 "이전 신청"
  const log = (await db.execute(sql`select l.created_at as "at", l.action, l.data->>'note' as note, p.display_name as by from audit_log l left join profiles p on p.user_id = l.actor_id
    where l.target_kind = 'cbt_application' and l.target_id = ${id} and l.action in ('cbt_application.approve', 'cbt_application.reject') order by l.created_at`) as unknown as { at: string; action: string; note: string | null; by: string | null }[])
    .map((l) => ({ at: new Date(l.at), decision: l.action.endsWith('approve') ? 'approved' as const : 'declined' as const, by: l.by, note: l.note }));
  const earlier = log.filter((l) => l.at.getTime() < a.createdAt.getTime());
  const current = log.filter((l) => l.at.getTime() >= a.createdAt.getTime()).at(-1) ?? null;
  const history = [
    { at: a.createdAt, kind: 'applied' as 'applied' | 'receipt_mail' | 'approved' | 'declined' | 'decision_mail', by: null as string | null, note: null as string | null },
    ...(a.receiptMailAt ? [{ at: a.receiptMailAt, kind: 'receipt_mail' as const, by: null, note: null }] : []),
    ...(a.decidedAt ? [{ at: a.decidedAt, kind: current?.decision ?? (a.status === 'approved' ? 'approved' as const : 'declined' as const), by: a.decidedBy, note: current?.note ?? null }] : []),
    ...(a.decisionMailAt ? [{ at: a.decisionMailAt, kind: 'decision_mail' as const, by: null, note: null }] : []),
  ].sort((x, y) => x.at.getTime() - y.at.getTime());
  return { ...a, ageConfirmed: true as const, earlier, history };
}
