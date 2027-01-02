// OBT 대기 신청 (계약 §3.2): 신청 · 관리 링크 · 철회 · 재신청 확인 · 보관 만료.
// 등록 여부는 응답 내용 · 시간으로 드러내지 않는다 — 응답 전에는 입력 · 개방 여부 · IP 한도만 보고, 메일 주소를 쓰는 일은 모두 runInBackground에서 한다.
// 워커(sweep)도 가져가는 파일이라 로그인 조회(lib/auth, '@api' 별칭)는 부르는 쪽(actions)이 해서 넘긴다.
// 로그에는 메일 주소를 남기지 않는다: DB 오류 메시지에는 질의의 값이 들어가므로 오류 코드만 적는다
import { and, eq, gt, inArray, isNotNull, isNull, lte } from 'drizzle-orm';
import { WAITLIST_CREATOR_TYPES, WAITLIST_ENTRIES, waitlistSignups, waitlistTokens, type WAITLIST_TOKEN_PURPOSES } from '@lefa/db';
import { cookies, headers, runInBackground } from '../request';
import { recordEvent, eventContext, type EventContext } from './analytics-events';
import { cleanLabel } from './analytics-normalize';
import { settleCampaigns } from './campaign';
import { CBT_CONFIG, waitlistOpen } from './cbt-config';
import { db } from './db';
import { rateLimited, requestIp } from './limits';
import { LOCALES, pickLocale, type Locale } from './locale';
import { sendMailQuiet } from './outbox';
import { phase } from './service-phase';
import { expireApplications } from './cbt-apply-expiry';
import { confirmLink, issueToken, manageLink, serviceUrl, sha256, waitlistMail } from './waitlist-mail';

type CreatorType = (typeof WAITLIST_CREATOR_TYPES)[number];
type Entry = (typeof WAITLIST_ENTRIES)[number];
export type Utm = { source?: unknown; medium?: unknown; campaign?: unknown; content?: unknown };
export type JoinInput = { email?: unknown; consent?: unknown; consentVersion?: unknown; creatorType?: unknown; entry?: unknown; utm?: Utm | null };
export type JoinResult = { code: 'accepted' | 'invalid_email' | 'consent_required' | 'rate_limited' | 'unavailable' } | { code: 'closed'; serviceUrl: string };

// 쉼표 · 꺾쇠가 있으면 메일 라이브러리가 받는 사람 여럿으로 읽을 수 있다
const EMAIL = /^[^\s@<>(),;:"\\[\]]+@[^\s@<>(),;:"\\[\]]+\.[^\s@<>(),;:"\\[\]]+$/;
export function normalizeEmail(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  return s.length <= 254 && EMAIL.test(s) ? s : null;
}
export const emailHash = (email: string) => sha256(email);
/** 로그에 남겨도 되는 것: 오류 코드나 종류만 (메시지에는 질의 값이 들어갈 수 있다) */
export const errorCode = (e: unknown): string => {
  const x = e as { code?: unknown; name?: unknown; cause?: { code?: unknown } } | null;
  return String(x?.cause?.code ?? x?.code ?? x?.name ?? 'error');
};
export const later = (what: string, work: () => Promise<void>) => runInBackground(work().catch((e) => console.error(`[waitlist] ${what} failed: ${errorCode(e)}`)));
export const label = (v: unknown) => (typeof v === 'string' && v.length <= 200 ? cleanLabel(v) : null);

const [ipLimit, ipWindow] = CBT_CONFIG.perIp;
/** 신청 · 관리 링크의 IP 한도 (IP 원문은 키에 남기지 않는다) */
const ipLimited = async () => rateLimited(`waitlist-ip:${sha256(await requestIp()).slice(0, 16)}`, ipLimit, ipWindow);
/** 한 메일 주소로 보내는 메일 수 — 넘으면 메일만 보내지 않는다 */
const mailLimited = (hash: string) => rateLimited(`waitlist-mail:${hash.slice(0, 32)}`, ...CBT_CONFIG.perEmail);
export async function requestLocale(): Promise<Locale> {
  const h = await headers();
  return pickLocale((await cookies()).get('lefa_lang')?.value, h.get('accept-language'), h.get('cf-ipcountry'));
}
async function send(to: string, kind: 'manage' | 'resubscribe', locale: Locale, link: string) {
  const m = waitlistMail(kind, locale, link);
  await sendMailQuiet(to, m.subject, m.body);
}

export async function join(input: JoinInput | null | undefined, viewer: () => Promise<string | null> = async () => null): Promise<JoinResult> {
  if (!waitlistOpen(phase())) return { code: 'closed', serviceUrl: serviceUrl() };
  const email = normalizeEmail(input?.email);
  if (!email) return { code: 'invalid_email' };
  if (input!.consent !== true || input!.consentVersion !== CBT_CONFIG.consentVersion) return { code: 'consent_required' };
  const creatorType: CreatorType | null = WAITLIST_CREATOR_TYPES.find((t) => t === input!.creatorType) ?? null;
  const entry: Entry = WAITLIST_ENTRIES.find((e) => e === input!.entry) ?? 'direct';
  const utm = { source: label(input!.utm?.source), medium: label(input!.utm?.medium), campaign: label(input!.utm?.campaign), content: label(input!.utm?.content) };
  try {
    if (await ipLimited()) return { code: 'rate_limited' };
    const viewerId = await viewer();
    const ctx = await eventContext();
    const locale = await requestLocale();
    later('join', () => store({ email, creatorType, entry, utm }, viewerId, ctx, locale));
  } catch (e) {
    console.error(`[waitlist] join unavailable: ${errorCode(e)}`);
    return { code: 'unavailable' };
  }
  return { code: 'accepted' };
}

type Application = { email: string; creatorType: CreatorType | null; entry: Entry; utm: { source: string | null; medium: string | null; campaign: string | null; content: string | null } };
const keepUntil = () => new Date(Date.now() + CBT_CONFIG.retentionDays! * 86_400_000);

/** 새 메일이면 저장하고, 이미 있으면 최초 유형 · 유입을 그대로 둔다. 철회한 메일이면 확인 링크를 보낸다 */
async function store(a: Application, viewerId: string | null, ctx: EventContext, locale: Locale): Promise<void> {
  const hash = emailHash(a.email);
  await expireSignups(hash);
  const [fresh] = await db.insert(waitlistSignups)
    .values({ email: a.email, emailHash: hash, creatorType: a.creatorType, consentVersion: CBT_CONFIG.consentVersion, entry: a.entry, locale, ...a.utm, expiresAt: keepUntil() })
    .onConflictDoNothing({ target: waitlistSignups.emailHash }).returning({ id: waitlistSignups.id });
  if (fresh) {
    await recordEvent({ kind: 'waitlist_created', viewerId, detail: a.entry, utmSource: a.utm.source, utmMedium: a.utm.medium, utmCampaign: a.utm.campaign, utmContent: a.utm.content }, ctx);
    return;
  }
  const [old] = await db.select({ id: waitlistSignups.id }).from(waitlistSignups).where(and(eq(waitlistSignups.emailHash, hash), eq(waitlistSignups.status, 'cancelled')));
  if (!old || await mailLimited(hash)) return;
  const token = await issueToken(old.id, 'resubscribe', { creatorType: a.creatorType, consentVersion: CBT_CONFIG.consentVersion, locale });
  await send(a.email, 'resubscribe', locale, confirmLink(token));
}

/** 관리 링크 요청. 활성 신청자에게만 보내고 응답은 늘 같다. 개방한 뒤에도 쓸 수 있다 */
export async function requestManageLink(input: { email?: unknown } | null | undefined): Promise<{ code: 'accepted' | 'invalid_email' | 'rate_limited' | 'unavailable' }> {
  const email = normalizeEmail(input?.email);
  if (!email) return { code: 'invalid_email' };
  try {
    if (await ipLimited()) return { code: 'rate_limited' };
    const locale = await requestLocale();
    later('manage link', async () => {
      const hash = emailHash(email);
      const [s] = await db.select({ id: waitlistSignups.id }).from(waitlistSignups).where(and(eq(waitlistSignups.emailHash, hash), eq(waitlistSignups.status, 'active'), gt(waitlistSignups.expiresAt, new Date())));
      if (!s || await mailLimited(hash)) return;
      await send(email, 'manage', locale, manageLink(await issueToken(s.id, 'manage')));
    });
  } catch (e) {
    console.error(`[waitlist] manage link unavailable: ${errorCode(e)}`);
    return { code: 'unavailable' };
  }
  return { code: 'accepted' };
}

type Purpose = (typeof WAITLIST_TOKEN_PURPOSES)[number];
const usable = (token: unknown, purpose: Purpose) => and(
  eq(waitlistTokens.id, typeof token === 'string' && token.length <= 100 ? sha256(token) : ''),
  eq(waitlistTokens.purpose, purpose), isNull(waitlistTokens.usedAt), gt(waitlistTokens.expiresAt, new Date()));
/** 링크를 열었을 때: 토큰을 쓰지 않고 쓸 수 있는지만 */
export async function tokenValid(token: unknown, purpose: Purpose): Promise<boolean> {
  return (await db.select({ id: waitlistTokens.id }).from(waitlistTokens).where(usable(token, purpose))).length > 0;
}
/** 관리 링크 화면에 보일 신청: 가린 메일과 신청한 날. 토큰은 쓰지 않는다. 쓸 수 없는 링크면 null */
export async function manageTarget(token: unknown): Promise<{ email: string; createdAt: Date } | null> {
  const [s] = await db.select({ email: waitlistSignups.email, createdAt: waitlistSignups.createdAt }).from(waitlistTokens)
    .innerJoin(waitlistSignups, eq(waitlistSignups.id, waitlistTokens.signupId)).where(usable(token, 'manage'));
  return s?.email ? { email: maskEmail(s.email), createdAt: s.createdAt } : null;
}
export const maskEmail = (email: string) => { const at = email.lastIndexOf('@'); return `${email.slice(0, Math.min(2, at))}•••${email.slice(at)}`; };
/** 이 신청에 남은 토큰을 모두 못 쓰게 — 예전 확인 링크가 나중의 철회를 되돌리지 않게 */
const burn = (tx: Pick<typeof db, 'update'>, signupId: string) => tx.update(waitlistTokens).set({ usedAt: new Date() }).where(and(eq(waitlistTokens.signupId, signupId), isNull(waitlistTokens.usedAt)));

export async function cancel(input: { token?: unknown } | null | undefined, viewer: () => Promise<string | null> = async () => null): Promise<{ code: 'cancelled' | 'expired' }> {
  const changed = await db.transaction(async (tx) => {
    const [t] = await tx.update(waitlistTokens).set({ usedAt: new Date() }).where(usable(input?.token, 'manage')).returning({ signupId: waitlistTokens.signupId });
    if (!t) return null;
    const rows = await tx.update(waitlistSignups).set({ status: 'cancelled', cancelledAt: new Date() }).where(and(eq(waitlistSignups.id, t.signupId), eq(waitlistSignups.status, 'active'))).returning({ id: waitlistSignups.id });
    await burn(tx, t.signupId);
    return rows.length > 0;
  });
  if (changed === null) return { code: 'expired' };
  if (changed) await recordEvent({ kind: 'waitlist_cancelled', viewerId: await viewer() });
  return { code: 'cancelled' };
}

/** 재신청 확인: 메일 주인이 링크에서 새로 동의한 것. 신청을 받지 않는 단계면 토큰을 남겨 둔다 */
export async function confirm(input: { token?: unknown } | null | undefined): Promise<{ code: 'accepted' | 'expired' } | { code: 'closed'; serviceUrl: string }> {
  if (!waitlistOpen(phase())) return { code: 'closed', serviceUrl: serviceUrl() };
  const ok = await db.transaction(async (tx) => {
    const [t] = await tx.update(waitlistTokens).set({ usedAt: new Date() }).where(usable(input?.token, 'resubscribe')).returning({ signupId: waitlistTokens.signupId, payload: waitlistTokens.payload });
    if (!t || t.payload.consentVersion !== CBT_CONFIG.consentVersion) return false;
    const creatorType = WAITLIST_CREATOR_TYPES.find((c) => c === t.payload.creatorType);
    const locale = LOCALES.find((l) => l === t.payload.locale); // 다시 신청한 화면의 언어
    await tx.update(waitlistSignups).set({ status: 'active', cancelledAt: null, consentVersion: CBT_CONFIG.consentVersion, consentedAt: new Date(), expiresAt: keepUntil(), ...(creatorType ? { creatorType } : {}), ...(locale ? { locale } : {}) })
      .where(and(eq(waitlistSignups.id, t.signupId), eq(waitlistSignups.status, 'cancelled'), isNotNull(waitlistSignups.emailHash)));
    await burn(tx, t.signupId);
    return true;
  });
  return { code: ok ? 'accepted' : 'expired' };
}

/** 보관 기한이 지난 신청의 메일 · 해시를 지운다 (남는 것은 유형 · 유입 · 날짜) */
async function expireSignups(hash?: string): Promise<void> {
  await db.transaction(async (tx) => {
    const rows = await tx.update(waitlistSignups).set({ email: null, emailHash: null, status: 'expired' })
      .where(and(isNotNull(waitlistSignups.emailHash), lte(waitlistSignups.expiresAt, new Date()), hash ? eq(waitlistSignups.emailHash, hash) : undefined))
      .returning({ id: waitlistSignups.id });
    if (rows.length) await tx.delete(waitlistTokens).where(inArray(waitlistTokens.signupId, rows.map((r) => r.id)));
  });
}

/** 워커의 정리 작업이 부른다: 만료 삭제 · 지난 토큰 · 멈춘 발송 */
export async function sweepWaitlist(): Promise<void> {
  await expireSignups();
  // CBT 참여 신청도 같은 기한 정리 (lib/cbt-apply-expiry). 실패해도 아래 발송 정산을 건너뛰지 않게 따로 받는다
  await expireApplications().catch((e) => console.error(`[waitlist] expire applications failed: ${errorCode(e)}`));
  await db.delete(waitlistTokens).where(lte(waitlistTokens.expiresAt, new Date()));
  await settleCampaigns();
}
