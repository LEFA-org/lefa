// 초대 링크 (S3 · FND-06 · Figma AN07): 창작자가 이름을 붙여 만드는 /i/:code. 정책 · 이벤트는 docs/analytics-events.md "초대 링크"
// - 만들기 · 이름 바꾸기 · 멈추기 · 다시 켜기 · 지우기는 주인만 (모든 쿼리가 owner_id로 좁힌다 — 남의 링크는 없는 것과 같다)
// - 한 번에 켜 둘 수 있는 수는 entitlements.getLimits('invite_links') (무료 값은 founding-config의 FREE_LIMITS), 나머지 숫자는 INVITES
// - 열기(routes/invite.ts): 켜 둔 링크면 invite_opened를 남기고(링크마다 하루 한 사람 한 번 · 익명 키 · IP 미저장), 로그인하지 않은 브라우저에
//   초대 쿠키(코드만)를 두고 여는 곳으로 보낸다. 멈춘 · 끝난 · 지운 · 없는 코드는 아무것도 남기지 않고 보통 방문으로 넘긴다
// - 가입(claimInvite): 초대 쿠키가 있으면 그 링크에 가입을 붙인다 — 같은 브라우저 · 같은 날은 한 번, 링크마다 INVITES.signupsPerLink까지.
//   되풀이가 INVITES.reviewAfterRepeats번이면 링크를 멈추고(review) Lefa가 본다
// - 창작자에게는 숫자만 — 1 ~ 4인 칸은 서버가 숫자를 빼고 보낸다 (Analytics와 같은 SMALL)
import { randomInt } from 'node:crypto';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { inviteLinks, inviteSignups, type InviteStatus } from '@lefa/db';
import { cookies } from '../request';
import { contentError } from './content-filter';
import { SMALL } from './analytics';
import { eventContext, isUuid, recordEvent } from './analytics-events';
import { dayKey, isBot, visitorHash, visitorWho } from './analytics-normalize';
import { db } from './db';
import { getLimits, type UsageCounter } from './entitlements';
import { INVITES } from './founding-config';
import { profileHref } from './view';
import { projectReachable, suspended } from './visibility';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Q = typeof db | Tx;

export const INVITE_COOKIE = 'lefa_invite';
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const CODE_LENGTH = 10; // 62^10 ≈ 8 × 10^17 — 더듬어 찾을 수 없다
export const isInviteCode = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9]{10}$/.test(v);
/** 추측할 수 없는 코드 (crypto의 고른 난수) */
export const newInviteCode = () => Array.from({ length: CODE_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
export const invitePath = (code: string) => `/i/${code}`;
const DAY = 86_400_000;

/** 화면의 상태: 켜 둠 · 주인이 멈춤 · Lefa가 멈춤(되풀이된 가입) · 기간 끝 · 가입 수가 다 참 */
export type InviteState = 'active' | 'paused' | 'review' | 'expired' | 'full';
const stateOf = (status: InviteStatus, expiresAt: Date, signups: number, now: Date): InviteState =>
  status !== 'active' ? status : expiresAt <= now ? 'expired' : signups >= INVITES.signupsPerLink ? 'full' : 'active';

/** 지금 켜 둔 링크 수 (멈추지 않았고 · 끝나지 않았고 · 지우지 않은 것) — 한도는 기간이 아니라 이 수를 본다 */
const countRunning = (q: Q): UsageCounter => async (userId) => {
  const [r] = await q.execute(sql`select count(*)::int as n from invite_links where owner_id = ${userId} and deleted_at is null and status = 'active' and expires_at > now()`) as unknown as { n: number }[];
  return r?.n ?? 0;
};
export async function inviteLimit(ownerId: string, q: Q = db) {
  const l = await getLimits(ownerId, 'invite_links', { countUsed: countRunning(q), tx: q });
  return { running: l.used ?? 0, max: l.limit };
}

const cleanName = (v: unknown) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');
const nameError = (name: string) => (!name ? 'Give the link a name.' : name.length > INVITES.maxName ? `Keep the name under ${INVITES.maxName} characters.` : null);
const FULL = (max: number) => `You have ${max} invite links running. Stop one to make another.`;

/** 여는 곳으로 고를 수 있는 작품: 내 것이고 남이 열 수 있는 것 (공개 · 링크 공개) */
export async function inviteWorks(ownerId: string, q: Q = db) {
  return await q.execute(sql`select pr.id, pr.title from projects pr where pr.owner_id = ${ownerId} and ${projectReachable()} order by pr.published_at desc nulls last, pr.title limit 200`) as unknown as { id: string; title: string }[];
}

/** 새 링크. 계정마다 잠가서 동시에 둘이 마지막 자리를 쓰지 못한다 */
export async function createInvite(ownerId: string, input: { name?: unknown; projectId?: unknown }): Promise<{ ok: true; id: string; code: string } | { error: string }> {
  const name = cleanName(input.name); const bad = nameError(name) ?? contentError(name);
  if (bad) return { error: bad };
  const projectId = input.projectId == null || input.projectId === '' ? null : input.projectId;
  if (projectId !== null && !isUuid(projectId)) return { error: 'Choose one of your public works.' };
  return await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`invites:${ownerId}`}, 0))`);
    if (projectId && !(await inviteWorks(ownerId, tx)).some((w) => w.id === projectId)) return { error: 'Choose one of your public works.' };
    const { running, max } = await inviteLimit(ownerId, tx);
    if (running >= max) return { error: FULL(max) };
    for (let i = 0; i < 5; i++) { // 코드가 겹치면 (거의 없다) 다시
      const code = newInviteCode();
      const [r] = await tx.insert(inviteLinks).values({ ownerId, code, name, projectId, expiresAt: new Date(Date.now() + INVITES.expiresDays * DAY) }).onConflictDoNothing().returning({ id: inviteLinks.id });
      if (r) return { ok: true as const, id: r.id, code };
    }
    return { error: 'Couldn’t make a link. Try again.' };
  });
}

const mine = (ownerId: string, id: string) => and(eq(inviteLinks.id, id), eq(inviteLinks.ownerId, ownerId), isNull(inviteLinks.deletedAt));
const GONE = { error: 'That invite link isn’t there any more.' } as const;

export async function renameInvite(ownerId: string, id: string, rawName: unknown): Promise<{ ok: true; id: string } | { error: string }> {
  if (!isUuid(id)) return GONE;
  const name = cleanName(rawName); const bad = nameError(name) ?? contentError(name);
  if (bad) return { error: bad };
  const [r] = await db.update(inviteLinks).set({ name }).where(mine(ownerId, id)).returning({ id: inviteLinks.id });
  return r ? { ok: true, id: r.id } : GONE;
}

/** 멈추기 · 다시 켜기. Lefa가 멈춘 것(review)과 끝난 것은 주인이 다시 켜지 못한다 */
export async function setInvitePaused(ownerId: string, id: string, paused: boolean): Promise<{ ok: true; id: string } | { error: string }> {
  if (!isUuid(id)) return GONE;
  return await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`invites:${ownerId}`}, 0))`);
    const [l] = await tx.select().from(inviteLinks).where(mine(ownerId, id)).for('update');
    if (!l) return GONE;
    if (l.status === 'review') return { error: 'Lefa paused this link because many sign-ups came from the same place. You can delete it and make another.' };
    if (paused) {
      if (l.status !== 'paused') await tx.update(inviteLinks).set({ status: 'paused' }).where(eq(inviteLinks.id, id));
      return { ok: true as const, id };
    }
    if (l.expiresAt <= new Date()) return { error: 'This link has expired. Make a new one.' };
    if (l.status !== 'active') {
      const { running, max } = await inviteLimit(ownerId, tx);
      if (running >= max) return { error: FULL(max) };
      await tx.update(inviteLinks).set({ status: 'active' }).where(eq(inviteLinks.id, id));
    }
    return { ok: true as const, id };
  });
}

/** 지우기: 목록 · 숫자에서 빠지고 코드는 다시 쓰지 않는다 (열면 보통 방문). 가입한 계정은 그대로 */
export async function deleteInvite(ownerId: string, id: string): Promise<{ ok: true; id: string } | { error: string }> {
  if (!isUuid(id)) return GONE;
  const [r] = await db.update(inviteLinks).set({ deletedAt: new Date() }).where(mine(ownerId, id)).returning({ id: inviteLinks.id });
  return r ? { ok: true, id: r.id } : GONE;
}

/**
 * /i/:code를 열었을 때 어디로 보낼지. 켜 둔 링크면 세고(invite_opened) 쿠키에 둘 코드를 돌려준다 — 로그인한 사람에게는 쿠키를 두지 않는다.
 * count가 false면(같은 곳에서 너무 잦음) 세지도 쿠키를 두지도 않는다. 멈춤 · 끝남 · Lefa가 멈춤은 세지 않고 태그 없이 여는 곳으로, 지움 · 없음 · 정지된 주인은 첫 화면으로 (무엇이 있었는지 드러내지 않는다)
 */
export async function openInvite(code: string, viewerId: string | null, req: { referrer: string | null; headers: Headers; count?: boolean }): Promise<{ location: string; cookie: string | null }> {
  const home = { location: '/', cookie: null };
  if (!isInviteCode(code)) return home;
  const [l] = await db.execute(sql`
    select l.id, l.owner_id, l.status, l.expires_at, p.handle, (select pr.id from projects pr where pr.id = l.project_id and ${projectReachable()}) as project,
      (select count(*)::int from invite_signups s where s.invite_id = l.id) as signups
    from invite_links l join profiles p on p.user_id = l.owner_id
    where l.code = ${code} and l.deleted_at is null and not ${suspended(sql`l.owner_id`)}`) as unknown as { id: string; owner_id: string; status: InviteStatus; expires_at: string | Date; handle: string | null; project: string | null; signups: number }[];
  if (!l) return home;
  const target = l.project ? `/projects/${l.project}` : profileHref({ handle: l.handle, id: l.owner_id });
  const state = stateOf(l.status, new Date(l.expires_at), l.signups, new Date());
  if (state !== 'active' && state !== 'full') return { location: target, cookie: null };
  if (req.count === false) return { location: target, cookie: null }; // 너무 잦은 곳: 보내기만 한다
  await recordEvent({
    kind: 'invite_opened', target: l.project ? { kind: 'project', id: l.project } : { kind: 'profile', id: l.owner_id }, ownerId: l.owner_id, viewerId, linkId: l.id, referrer: req.referrer,
  }, await eventContext(req.headers));
  // 여는 곳의 조회도 "초대 링크"에서 온 것으로 (Sources의 Invite links). 사람에 관한 것은 붙이지 않는다
  return { location: `${target}?utm_source=invite&utm_medium=invite-link`, cookie: viewerId || state === 'full' ? null : code };
}

/**
 * 막 만든 계정을 초대 링크에 붙인다 (메일 가입 · Google 새 계정). 쿠키가 없거나 링크가 켜져 있지 않으면 아무것도 하지 않는다.
 * 쿠키는 늘 지운다. 세지 못해도 가입은 그대로 — 던지지 않는다
 */
export async function claimInvite(userId: string): Promise<boolean> {
  try {
    const jar = await cookies();
    const code = jar.get(INVITE_COOKIE)?.value;
    if (!code) return false;
    jar.delete(INVITE_COOKIE);
    if (!isInviteCode(code)) return false;
    const c = await eventContext();
    if (isBot(c.ua)) return false;
    const day = dayKey(); const visitor = visitorHash(day, visitorWho(null, c.ip, c.ua)); // 브라우저(IP · 브라우저 정보)의 그날 해시 — 원문은 남지 않는다
    return await db.transaction(async (tx) => {
      const [l] = await tx.select().from(inviteLinks).where(and(eq(inviteLinks.code, code), isNull(inviteLinks.deletedAt))).for('update');
      if (!l || l.ownerId === userId) return false;
      const [{ n } = { n: 0 }] = await tx.execute(sql`select count(*)::int as n from invite_signups where invite_id = ${l.id}`) as unknown as { n: number }[];
      if (stateOf(l.status, l.expiresAt, n, new Date()) !== 'active') return false;
      const [r] = await tx.insert(inviteSignups).values({ userId, inviteId: l.id, day, visitor }).onConflictDoNothing().returning({ userId: inviteSignups.userId });
      if (r) return true;
      // 같은 브라우저 · 같은 날 되풀이: 세지 않고, 많으면 링크를 멈춘다
      const repeats = l.repeats + 1;
      await tx.update(inviteLinks).set({ repeats, ...(repeats >= INVITES.reviewAfterRepeats ? { status: 'review' as const } : {}) }).where(eq(inviteLinks.id, l.id));
      return false;
    });
  } catch { return false; }
}

// ── Analytics › Invites (AN07) ──

/** 1 ~ 4인 칸은 숫자를 빼고(null), 뺀 칸의 합이 SMALL 이상일 때만 합계에 넣는다 (Analytics의 protect와 같은 규칙. 0은 그대로) */
export function guardSmall(values: readonly number[]) {
  const small = values.filter((v) => v > 0 && v < SMALL); const smallSum = small.reduce((s, v) => s + v, 0);
  const big = values.filter((v) => v >= SMALL).reduce((s, v) => s + v, 0);
  return {
    shown: values.map((v) => (v > 0 && v < SMALL ? null : v)),
    /** 보여 줄 수 있는 합계 */
    total: big + (smallSum >= SMALL ? smallSum : 0),
    /** 작아서 합계에서 뺀 것이 있는지 (몇인지는 알려 주지 않는다) */
    hidden: small.length > 0 && smallSum < SMALL,
  };
}

export type InviteRow = {
  id: string; code: string; path: string; name: string; work: { id: string; title: string } | null; createdAt: string; expiresAt: string; state: InviteState;
  /** null = 1 ~ 4 (보여 주지 않는다) */
  opened: number | null; signedUp: number | null; firstWork: number | null;
};

/** 전체 기간 (링크를 처음 만든 날부터). 지운 링크는 목록 · 합계 어디에도 없다 */
export async function invitesTab(ownerId: string, now = new Date()) {
  const rows = await db.execute(sql`
    select l.id, l.code, l.name, l.status, l.expires_at, l.created_at, pr.id as work_id, pr.title as work_title,
      (select count(*)::int from analytics_events e where e.owner_id = l.owner_id and e.kind = 'invite_opened' and e.link_id = l.id) as opened,
      (select count(*)::int from invite_signups s where s.invite_id = l.id) as signed,
      (select count(*)::int from invite_signups s where s.invite_id = l.id and exists (select 1 from projects p2 where p2.owner_id = s.user_id and p2.status = 'published')) as first_work
    from invite_links l left join projects pr on pr.id = l.project_id and ${projectReachable()}
    where l.owner_id = ${ownerId} and l.deleted_at is null
    order by l.created_at desc`) as unknown as { id: string; code: string; name: string; status: InviteStatus; expires_at: string | Date; created_at: string | Date; work_id: string | null; work_title: string | null; opened: number; signed: number; first_work: number }[];
  const [opened, signed, first] = [guardSmall(rows.map((r) => r.opened)), guardSmall(rows.map((r) => r.signed)), guardSmall(rows.map((r) => r.first_work))];
  const links: InviteRow[] = rows.map((r, i) => ({
    id: r.id, code: r.code, path: invitePath(r.code), name: r.name, work: r.work_id ? { id: r.work_id, title: r.work_title ?? '' } : null,
    createdAt: new Date(r.created_at).toISOString(), expiresAt: new Date(r.expires_at).toISOString(), state: stateOf(r.status, new Date(r.expires_at), r.signed, now),
    opened: opened.shown[i]!, signedUp: signed.shown[i]!, firstWork: first.shown[i]!,
  }));
  const [limit, works] = await Promise.all([inviteLimit(ownerId), inviteWorks(ownerId)]);
  const since = rows.length ? new Date(Math.min(...rows.map((r) => new Date(r.created_at).getTime()))).toISOString() : null;
  return {
    since, links, works,
    kpis: { opened: { n: opened.total, hidden: opened.hidden }, signedUp: { n: signed.total, hidden: signed.hidden }, firstWork: { n: first.total, hidden: first.hidden } },
    limits: { running: limit.running, max: limit.max, signupsPerLink: INVITES.signupsPerLink, expiresDays: INVITES.expiresDays, cookieDays: INVITES.cookieDays },
  };
}
