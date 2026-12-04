// 혜택 · 한도 (S2 · FND-04). 계약 — Media Lab이 이 이름 그대로 쓴다 (docs/entitlements.md):
//   getLimits(userId, kind, { countUsed?, now? }) → { kind, limit, used?, period, source, endsAt, window, resetsAt, entitlementId }
//     살아 있는 혜택(시작했고 · 끝나지 않았고 · 거두지 않은 것)이 그 종류의 무료 한도를 **대신한다** (더하지 않는다). 여럿이면 한도가 가장 큰 것.
//     없으면(끝났거나 거뒀으면) 무료 한도 (founding-config의 FREE_LIMITS). month는 UTC 달력 한 달, once는 혜택의 시작 ~ 끝
//   assertWithinLimit(userId, kind, countUsed, { tx?, need?, now? }) → { ok: true, limits } | { ok: false, code: 'limit_reached', error, limits }
//     렌더를 시작할 때 서버에서 — 작업 행을 넣는 같은 트랜잭션(tx)을 넘기면 계정 · 종류마다 잠가서 동시에 둘이 한도를 넘지 못한다
// 세는 일(얼마나 썼는지)은 부르는 쪽이 한다 — UsageCounter. 숫자는 founding-config 한 곳
import { and, desc, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import { entitlements, notifications, profiles, users, ENTITLEMENT_KINDS, type EntitlementKind, type EntitlementSource } from '@lefa/db';
import { db } from './db';
import { ENDS_SOON_DAYS, FOUNDING, FREE_LIMITS, METERED_KINDS, type MeteredKind } from './founding-config';
import { audit } from './moderation';
import { foundingBadgeSql } from './founding-badge';

export type { EntitlementKind, EntitlementSource } from '@lefa/db';
export type { MeteredKind } from './founding-config';
export { ENTITLEMENT_KINDS, METERED_KINDS };

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Q = typeof db | Tx;

export type UsageWindow = { start: Date; end: Date };
/** 이 계정이 이 종류를 window 안에 얼마나 썼는지 (시작한 렌더 수) — 세는 쪽이 만든다 */
export type UsageCounter = (userId: string, kind: MeteredKind, window: UsageWindow) => Promise<number>;
export type Limits = {
  kind: MeteredKind; limit: number; used?: number; period: 'month' | 'once'; source: EntitlementSource;
  /** 혜택이 끝나는 때 (무료 한도면 null) */
  endsAt: Date | null;
  /** 쓴 양을 세는 기간 */
  window: UsageWindow;
  /** 다음에 다시 차는 때 (month만) */
  resetsAt: Date | null;
  entitlementId: string | null;
};

/** 한도가 있는 종류: Media Lab 둘 + invite_links (무료 한도가 있는 것) */
const isMetered = (k: unknown): k is MeteredKind => typeof k === 'string' && Object.hasOwn(FREE_LIMITS, k);
export const isEntitlementKind = (k: unknown): k is EntitlementKind => (ENTITLEMENT_KINDS as readonly unknown[]).includes(k);

/** 살아 있는 혜택 (별칭 e): 시작했고 · 끝나지 않았고 · 거두지 않았다 */
export const entitlementLive = (now: Date | null, e = 'e') => {
  const n = now ? sql`${now.toISOString()}::timestamptz` : sql`now()`; // 시각을 넘기지 않으면 DB 시계 (주고 거둔 시각도 DB 시계다)
  return sql`${sql.raw(e)}.revoked_at is null and ${sql.raw(e)}.starts_at <= ${n} and (${sql.raw(e)}.ends_at is null or ${sql.raw(e)}.ends_at > ${n})`;
};

export { foundingBadgeSql };

export async function hasFoundingBadge(userId: string): Promise<boolean> {
  const [r] = await db.execute(sql`select ${foundingBadgeSql(sql`${userId}::uuid`)} as on`) as unknown as { on: boolean }[];
  return !!r?.on;
}

const monthWindow = (now: Date): UsageWindow => ({ start: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)), end: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)) });
const FAR = new Date(Date.UTC(9999, 0, 1));

export async function getLimits(userId: string, kind: MeteredKind, opts: { countUsed?: UsageCounter; now?: Date; tx?: Q } = {}): Promise<Limits> {
  if (!isMetered(kind)) throw new Error(`Not a metered entitlement: ${String(kind)}`);
  const now = opts.now ?? new Date(); const q = opts.tx ?? db;
  const [g] = await q.select().from(entitlements).where(and(eq(entitlements.userId, userId), eq(entitlements.kind, kind), sql`${entitlementLive(opts.now ?? null, 'entitlements')}`, sql`${entitlements.limit} is not null`))
    .orderBy(sql`${entitlements.limit} desc`, sql`${entitlements.endsAt} desc nulls first`).limit(1);
  const limits: Limits = g
    ? g.period === 'once'
      ? { kind, limit: g.limit!, period: 'once', source: g.source, endsAt: g.endsAt, window: { start: g.startsAt, end: g.endsAt ?? FAR }, resetsAt: null, entitlementId: g.id }
      : { kind, limit: g.limit!, period: 'month', source: g.source, endsAt: g.endsAt, window: monthWindow(now), resetsAt: monthWindow(now).end, entitlementId: g.id }
    : { kind, limit: FREE_LIMITS[kind].limit, period: 'month', source: 'free', endsAt: null, window: monthWindow(now), resetsAt: monthWindow(now).end, entitlementId: null };
  if (opts.countUsed) limits.used = await opts.countUsed(userId, kind, limits.window);
  return limits;
}

const KIND_WORD: Record<MeteredKind, [string, string]> = { media_video_monthly: ['video', 'videos'], media_image_monthly: ['image', 'images'], invite_links: ['invite link', 'invite links'] };

/**
 * 한도 안인지 서버에서 확인한다 (need: 이번에 쓸 수, 기본 1). tx를 넘기면 그 트랜잭션이 끝날 때까지 이 계정 · 종류를 잠근다 —
 * 같은 트랜잭션에서 작업 행을 넣으면, 동시에 온 다른 시작은 그 행을 보고 센다
 */
export async function assertWithinLimit(userId: string, kind: MeteredKind, countUsed: UsageCounter, opts: { tx?: Tx; need?: number; now?: Date } = {}):
  Promise<{ ok: true; limits: Limits & { used: number } } | { ok: false; code: 'limit_reached'; error: string; limits: Limits & { used: number } }> {
  const need = Math.max(1, Math.floor(opts.need ?? 1));
  const run = async (tx: Tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`entitlement:${userId}:${kind}`}, 0))`);
    const l = await getLimits(userId, kind, { countUsed, now: opts.now, tx });
    const limits = { ...l, used: l.used ?? 0 };
    if (limits.used + need <= limits.limit) return { ok: true as const, limits };
    const [one, many] = KIND_WORD[kind];
    const when = limits.resetsAt ? ` It resets on ${limits.resetsAt.toISOString().slice(0, 10)}.` : '';
    return { ok: false as const, code: 'limit_reached' as const, error: `You’ve used all ${limits.limit} ${limits.limit === 1 ? one : many} ${limits.period === 'month' ? 'for this month' : 'in this benefit'}.${when}`, limits };
  };
  return opts.tx ? run(opts.tx) : db.transaction(run);
}

// ── 상태 (화면): 살아 있음 · 곧 끝남 · 시작 전 · 끝남 · 거둠
export type EntitlementState = 'active' | 'ends_soon' | 'scheduled' | 'expired' | 'revoked';
export function entitlementState(e: { startsAt: Date | string; endsAt: Date | string | null; revokedAt: Date | string | null }, now = new Date(), soonDays: number = ENDS_SOON_DAYS.ops): EntitlementState {
  if (e.revokedAt) return 'revoked';
  const ends = e.endsAt ? new Date(e.endsAt).getTime() : null;
  if (ends !== null && ends <= now.getTime()) return 'expired';
  if (new Date(e.startsAt).getTime() > now.getTime()) return 'scheduled';
  if (ends !== null && ends - now.getTime() <= soonDays * 86_400_000) return 'ends_soon';
  return 'active';
}

const DAY = 86_400_000;
/** 승인하면 주는 것 (FND-04): 배지 + Media Lab 한도. 기간 · 한도는 founding-config */
export async function grantFounding(tx: Tx, staffId: string, userId: string, applicationId: string, now = new Date()) {
  const benefitEnds = new Date(now.getTime() + FOUNDING.benefitDays * DAY);
  const rows = [
    { userId, kind: 'founding_badge' as const, limit: null, period: null, source: 'founding' as const, applicationId, endsAt: FOUNDING.badgeEndsWithBenefits ? benefitEnds : null, note: 'Founding Creator', createdBy: staffId },
    ...METERED_KINDS.map((kind) => ({ userId, kind, limit: FOUNDING.mediaLimits[kind], period: 'month' as const, source: 'founding' as const, applicationId, endsAt: benefitEnds, note: 'Founding Creator', createdBy: staffId })),
  ];
  const made = await tx.insert(entitlements).values(rows).returning({ id: entitlements.id, kind: entitlements.kind });
  for (const m of made) await audit(staffId, 'entitlement.grant', 'entitlement', m.id, { kind: m.kind, source: 'founding', user: userId }, tx);
  return made;
}

// ── Ops › Entitlements
export type GrantInput = { handle?: unknown; kind?: unknown; limit?: unknown; period?: unknown; startsAt?: unknown; endsAt?: unknown; reason?: unknown; notify?: unknown };
const day = (v: unknown): Date | null => {
  if (typeof v !== 'string' && !(v instanceof Date)) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** 손으로 주기 (OPS-E2): 계정 · 종류 · 한도 · 기간 · 시작 · 끝 · 사유(필수, 감사 로그). 알리기를 고르면 알림(메일은 알림 메일이) */
export async function grantEntitlement(staffId: string, input: GrantInput): Promise<{ ok: true; id: string } | { error: string }> {
  const handle = typeof input.handle === 'string' ? input.handle.trim().replace(/^@/, '') : '';
  if (!handle) return { error: 'Choose an account.' };
  const [who] = await db.select({ id: profiles.userId }).from(profiles).innerJoin(users, eq(users.id, profiles.userId)).where(and(sql`lower(${profiles.handle}) = lower(${handle})`, isNull(users.deletedAt)));
  if (!who) return { error: `No account @${handle}.` };
  if (!isEntitlementKind(input.kind)) return { error: 'Choose a kind.' };
  const kind = input.kind;
  const reason = typeof input.reason === 'string' ? input.reason.trim().slice(0, 500) : '';
  if (!reason) return { error: 'Write a reason — it goes to the audit log with your name.' };
  // 시작을 비우면 지금 (DB 시계 — 살아 있는지 볼 때도 DB 시계다)
  const given = input.startsAt !== undefined && input.startsAt !== '' && input.startsAt !== null;
  const startsAt = given ? day(input.startsAt) : new Date();
  if (!startsAt) return { error: 'Pick a start date.' };
  const endsAt = input.endsAt === undefined || input.endsAt === '' || input.endsAt === null ? null : day(input.endsAt);
  if (input.endsAt && !endsAt) return { error: 'Pick an end date.' };
  if (endsAt && endsAt <= startsAt) return { error: 'The end has to be after the start.' };
  let limit: number | null = null; let period: 'month' | 'once' | null = null;
  if (isMetered(kind)) {
    limit = typeof input.limit === 'number' ? input.limit : Number(input.limit);
    if (!Number.isInteger(limit) || limit < 0 || limit > 10_000) return { error: 'The limit has to be a whole number from 0 to 10,000.' };
    period = input.period === 'once' ? 'once' : input.period === 'month' || input.period === undefined ? 'month' : null;
    if (!period) return { error: 'Choose per month or one-off.' };
    if (period === 'once' && !endsAt) return { error: 'A one-off grant needs an end date.' };
  }
  const id = await db.transaction(async (tx) => {
    const [e] = await tx.insert(entitlements).values({ userId: who.id, kind, limit, period, source: 'grant', ...(given ? { startsAt } : {}), endsAt, note: reason, createdBy: staffId }).returning({ id: entitlements.id });
    await audit(staffId, 'entitlement.grant', 'entitlement', e!.id, { kind, source: 'grant', limit, period, user: who.id }, tx);
    if (input.notify !== false) await tx.insert(notifications).values({ userId: who.id, kind: 'founding', actorId: null, data: { founding: { action: 'granted', kind, limit, endsAt: endsAt?.toISOString() ?? null } } });
    return e!.id;
  });
  return { ok: true, id };
}

export const REVOKE_REASONS = [['broke_conditions', 'Broke the conditions'], ['not_their_work', 'Builds aren’t theirs'], ['mistake', 'Granted by mistake'], ['asked', 'They asked'], ['other', 'Something else']] as const;

/**
 * 거두기 (OPS-E3): 바로 끝난다 — 배지는 프로필 · 작품에서 사라지고, Media Lab은 무료 한도로 (만든 파일은 남는다).
 * alsoFounding: Founding에서 온 것이면 같은 계정의 다른 Founding 혜택도 함께. 주인에게 알림 · 감사 로그
 */
export async function revokeEntitlement(staffId: string, id: string, input: { reason?: unknown; message?: unknown; alsoFounding?: unknown }): Promise<{ ok: true; revoked: number } | { error: string }> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: 'That benefit is gone.' };
  const reason = REVOKE_REASONS.find(([k]) => k === input.reason)?.[0];
  if (!reason) return { error: 'Choose a reason.' };
  const message = typeof input.message === 'string' ? input.message.trim().slice(0, 1000) : '';
  const now = new Date();
  return db.transaction(async (tx) => {
    const [e] = await tx.select().from(entitlements).where(eq(entitlements.id, id)).for('update');
    if (!e) return { error: 'That benefit is gone.' };
    if (e.revokedAt) return { error: 'This benefit was revoked already.' };
    const ids = [e.id];
    if (input.alsoFounding === true && e.source === 'founding') {
      const others = await tx.select({ id: entitlements.id }).from(entitlements).where(and(eq(entitlements.userId, e.userId), eq(entitlements.source, 'founding'), isNull(entitlements.revokedAt), sql`${entitlements.id} <> ${e.id}`, sql`(${entitlements.endsAt} is null or ${entitlements.endsAt} > ${now.toISOString()}::timestamptz)`));
      ids.push(...others.map((o) => o.id));
    }
    const done = await tx.update(entitlements).set({ revokedAt: now, revokedBy: staffId, revokeReason: reason, revokeMessage: message || null }).where(and(inArray(entitlements.id, ids), isNull(entitlements.revokedAt))).returning({ id: entitlements.id, kind: entitlements.kind });
    for (const d of done) await audit(staffId, 'entitlement.revoke', 'entitlement', d.id, { kind: d.kind, reason, user: e.userId }, tx);
    await tx.insert(notifications).values({ userId: e.userId, kind: 'founding', actorId: null, data: { founding: { action: 'revoked', kind: e.kind, message: message || undefined } } });
    return { ok: true as const, revoked: done.length };
  });
}

export type OpsEntitlementTab = 'active' | 'ends' | 'expired' | 'revoked' | 'all';
const TAB_WHERE = (tab: OpsEntitlementTab, now: Date): SQL => {
  const n = sql`${now.toISOString()}::timestamptz`;
  if (tab === 'revoked') return sql`e.revoked_at is not null`;
  if (tab === 'expired') return sql`e.revoked_at is null and e.ends_at is not null and e.ends_at <= ${n}`;
  if (tab === 'ends') return sql`e.revoked_at is null and e.ends_at > ${n} and e.ends_at <= ${n} + make_interval(days => ${ENDS_SOON_DAYS.ops})`;
  if (tab === 'active') return sql`e.revoked_at is null and (e.ends_at is null or e.ends_at > ${n})`;
  return sql`true`;
};

/** Ops › Entitlements 목록 (OPS-E1): 거르기 · @핸들 찾기 · 개수 */
export async function opsEntitlements(tab: OpsEntitlementTab, q = '', now = new Date()) {
  const search = q.trim().replace(/^@/, '').replace(/[\\%_]/g, (c) => `\\${c}`);
  const rows = await db.execute(sql`select e.id, e.user_id, e.kind, e.limit, e.period, e.source, e.starts_at, e.ends_at, e.revoked_at, e.note, e.revoke_reason,
      p.handle, p.display_name, a.number as app_number, cp.display_name as created_by_name
    from entitlements e join profiles p on p.user_id = e.user_id left join creator_applications a on a.id = e.application_id left join profiles cp on cp.user_id = e.created_by
    where ${TAB_WHERE(tab, now)} ${search ? sql`and (p.handle ilike ${`%${search}%`} or p.display_name ilike ${`%${search}%`})` : sql``}
    order by e.created_at desc, e.kind limit 200`) as unknown as { id: string; user_id: string; kind: EntitlementKind; limit: number | null; period: 'month' | 'once' | null; source: EntitlementSource; starts_at: string; ends_at: string | null; revoked_at: string | null; note: string; revoke_reason: string | null; handle: string | null; display_name: string; app_number: number | null; created_by_name: string | null }[];
  const [c] = await db.execute(sql`select ${sql.join((['active', 'ends', 'expired', 'revoked', 'all'] as const).map((t) => sql`count(*) filter (where ${TAB_WHERE(t, now)})::int as ${sql.raw(t)}`), sql`, `)} from entitlements e`) as unknown as Record<OpsEntitlementTab, number>[];
  // 같은 계정의 살아 있는 Founding 혜택 수 (거두기 대화상자의 "다른 Founding 혜택도 (n)")
  const founding = await db.execute(sql`select user_id, count(*)::int as n from entitlements e where e.source = 'founding' and e.revoked_at is null and (e.ends_at is null or e.ends_at > ${now.toISOString()}::timestamptz) group by user_id`) as unknown as { user_id: string; n: number }[];
  const live = new Map(founding.map((f) => [f.user_id, f.n]));
  return {
    rows: rows.map((r) => ({
      id: r.id, userId: r.user_id, handle: r.handle, name: r.display_name, kind: r.kind, limit: r.limit, period: r.period, source: r.source,
      from: r.source === 'founding' ? (r.app_number ? `Application A-${String(r.app_number).padStart(4, '0')}` : 'Application') : r.source === 'grant' ? `Manual · ${(r.created_by_name ?? 'Lefa').split(' ')[0]}` : 'Free plan',
      startsAt: new Date(r.starts_at).toISOString(), endsAt: r.ends_at ? new Date(r.ends_at).toISOString() : null,
      state: entitlementState({ startsAt: r.starts_at, endsAt: r.ends_at, revokedAt: r.revoked_at }, now),
      otherFounding: r.source === 'founding' && !r.revoked_at ? Math.max(0, (live.get(r.user_id) ?? 1) - 1) : 0,
    })),
    counts: c!,
  };
}

// ── Settings › Benefits (FND09 · FND10)
export async function benefitsOf(userId: string, now = new Date(), counters: Partial<Record<MeteredKind, UsageCounter>> = {}) {
  const rows = await db.select().from(entitlements).where(eq(entitlements.userId, userId)).orderBy(desc(entitlements.createdAt));
  const meters = await Promise.all(METERED_KINDS.map((kind) => getLimits(userId, kind, { now, countUsed: counters[kind] })));
  const founding = rows.filter((r) => r.source === 'founding');
  const badge = founding.find((r) => r.kind === 'founding_badge');
  const media = founding.filter((r) => r.kind !== 'founding_badge');
  const state = (r: (typeof rows)[number]) => entitlementState(r, now, ENDS_SOON_DAYS.user);
  const latestEnd = media.map((m) => m.endsAt).filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
  return {
    founding: badge ? {
      since: badge.startsAt.toISOString(), endsAt: latestEnd?.toISOString() ?? null,
      badge: state(badge), media: media.length ? (media.some((m) => ['active', 'ends_soon'].includes(state(m))) ? (media.some((m) => state(m) === 'ends_soon') ? 'ends_soon' : 'active') : media.every((m) => m.revokedAt) ? 'revoked' : 'expired') : null,
      removed: badge.revokedAt ? { at: badge.revokedAt.toISOString(), message: badge.revokeMessage } : null,
    } : null,
    meters: meters.map((m) => ({ kind: m.kind, limit: m.limit, used: m.used ?? null, period: m.period, source: m.source, endsAt: m.endsAt?.toISOString() ?? null, resetsAt: m.resetsAt?.toISOString() ?? null })),
    grants: rows.filter((r) => r.source === 'grant').map((r) => ({ id: r.id, kind: r.kind, limit: r.limit, period: r.period, startsAt: r.startsAt.toISOString(), endsAt: r.endsAt?.toISOString() ?? null, state: state(r) })),
    free: METERED_KINDS.map((kind) => ({ kind, limit: FREE_LIMITS[kind].limit, period: FREE_LIMITS[kind].period })),
    history: rows.flatMap((r) => [
      { at: r.startsAt.toISOString(), what: r.kind === 'founding_badge' && r.source === 'founding' ? 'founding_started' : r.source === 'grant' ? 'grant_started' : null, kind: r.kind },
      r.revokedAt ? { at: r.revokedAt.toISOString(), what: 'revoked', kind: r.kind } : null,
      !r.revokedAt && r.endsAt && r.endsAt <= now ? { at: r.endsAt.toISOString(), what: 'ended', kind: r.kind } : null,
    ]).filter((h): h is { at: string; what: string; kind: EntitlementKind } => !!h && !!h.what),
  };
}
