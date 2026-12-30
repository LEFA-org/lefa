// Founding Creators 신청 · 심사 (S2 · FND-01 ~ 03). 혜택을 주고 거두는 것은 lib/entitlements, 숫자는 lib/founding-config.
// 한 계정에 열린 신청은 하나 (DB가 막는다 — creator_applications_open_key). 이미 Founding Creator이면 · 반려 뒤 다시 신청할 날 전이면 · 라운드가 닫혔으면 받지 않는다.
// 결정(승인 · 반려 · 중복)은 받은 상태(received)에서 한 번 — 다른 사람이 먼저 정했으면 저장하지 않고 알린다(updated_at 비교). 신청한 사람에게 알림, 감사 로그
import { and, eq, sql } from 'drizzle-orm';
import { creatorApplications, foundingRounds, foundingWatchers, notifications, type CreatorApplicationStatus } from '@lefa/db';
import { db } from './db';
import { foundingBadgeSql, grantFounding } from './entitlements';
import { BUILD_KINDS, FOUNDING } from './founding-config';
import { audit } from './moderation';
import { mediaUrl } from './storage';
import { projectListed } from './visibility';

const DAY = 86_400_000;
const isUuid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
export const applicationNumber = (n: number) => `A-${String(n).padStart(4, '0')}`;

/** 지금 라운드: 자리 · 승인 수 · 닫혔는지 */
export async function roundState() {
  const [r] = await db.execute(sql`select (select closed_at from founding_rounds where round = ${FOUNDING.round}) as closed_at,
    (select count(*)::int from creator_applications where round = ${FOUNDING.round} and status = 'approved') as approved`) as unknown as { closed_at: string | null; approved: number }[];
  const approved = r?.approved ?? 0;
  return { round: FOUNDING.round, spots: FOUNDING.spotsPerRound, approved, full: approved >= FOUNDING.spotsPerRound, closed: !FOUNDING.applicationsOpen || !!r?.closed_at || approved >= FOUNDING.spotsPerRound };
}

type AppRow = typeof creatorApplications.$inferSelect;
const latestOf = async (userId: string): Promise<AppRow | null> => (await db.select().from(creatorApplications).where(eq(creatorApplications.userId, userId)).orderBy(sql`${creatorApplications.createdAt} desc`).limit(1))[0] ?? null;

/** 신청한 사람이 보는 자기 신청 (FND03 · 04 · 05). 남의 것은 보이지 않는다 */
export async function myApplication(userId: string) {
  const a = await latestOf(userId);
  const [b] = await db.execute(sql`select ${foundingBadgeSql(sql`${userId}::uuid`)} as founding, exists (select 1 from founding_watchers where user_id = ${userId}) as watching`) as unknown as { founding: boolean; watching: boolean }[];
  if (!a) return { app: null, founding: !!b?.founding, watching: !!b?.watching };
  const works = a.workIds.length ? await db.execute(sql`select pr.id, pr.title from projects pr where pr.id in ${sql`(${sql.join(a.workIds.map((w) => sql`${w}`), sql`, `)})`} and pr.owner_id = ${userId}`) as unknown as { id: string; title: string }[] : [];
  // 승인 뒤 공개한 작품 수 (조건 "N개를 M일 안에") — 그 전에 공개한 것도 센다 (FND04 "Works you published before count too")
  const [pub] = await db.execute(sql`select count(*)::int as n from projects pr where pr.owner_id = ${userId} and ${projectListed()}`) as unknown as { n: number }[];
  return {
    founding: !!b?.founding, watching: !!b?.watching,
    app: {
      id: a.id, number: applicationNumber(a.number), status: a.status, round: a.round, sentAt: a.createdAt.toISOString(), decidedAt: a.decidedAt?.toISOString() ?? null,
      builds: a.builds, links: a.links, works: a.workIds.map((id) => works.find((w) => w.id === id)).filter((w): w is { id: string; title: string } => !!w), message: a.message, emailNews: a.emailNews,
      // 반려 · 중복이면 Lefa가 쓴 말과 다시 신청할 수 있는 날 (누가 정했는지는 보이지 않는다)
      messageToApplicant: a.status === 'rejected' || a.status === 'duplicate' || a.status === 'approved' ? a.messageToApplicant : null,
      applyAgainAfter: a.applyAgainAfter?.toISOString() ?? null,
      published: pub?.n ?? 0, dueBy: a.decidedAt && a.status === 'approved' ? new Date(a.decidedAt.getTime() + FOUNDING.publishWithinDays * DAY).toISOString() : null,
    },
  };
}

/** 지금 신청할 수 있는지. 안 되면 화면이 보일 상태 (FND05) */
export async function canApply(userId: string, now = new Date()): Promise<{ ok: true } | { ok: false; code: 'already_founding' | 'already_applied' | 'too_soon' | 'closed'; until?: string }> {
  const [b] = await db.execute(sql`select ${foundingBadgeSql(sql`${userId}::uuid`)} as on`) as unknown as { on: boolean }[];
  if (b?.on) return { ok: false, code: 'already_founding' };
  const a = await latestOf(userId);
  if (a?.status === 'received') return { ok: false, code: 'already_applied' };
  if (a?.status === 'rejected' && a.applyAgainAfter && a.applyAgainAfter > now) return { ok: false, code: 'too_soon', until: a.applyAgainAfter.toISOString() };
  if ((await roundState()).closed) return { ok: false, code: 'closed' };
  return { ok: true };
}

export type ApplyInput = { builds?: unknown; links?: unknown; workIds?: unknown; message?: unknown; ownBuilds?: unknown; readConditions?: unknown; emailNews?: unknown };
export type ApplyResult = { ok: true; id: string } | { error: string; code?: string; field?: string };

/** https 주소로 정리한다 (예전 http는 https로). 안 되면 null */
export function cleanLink(raw: string): string | null {
  const s = raw.trim();
  if (!/^https:\/\//i.test(s) || s.length > 500 || /\s/.test(s)) return null;
  try { const u = new URL(s); return u.protocol === 'https:' && u.hostname.includes('.') ? u.toString() : null; } catch { return null; }
}

/** 신청 (FND02). 링크 하나 또는 공개한 작품 하나는 있어야 한다. 받으면 접수 알림 */
export async function apply(userId: string, input: ApplyInput): Promise<ApplyResult> {
  const can = await canApply(userId);
  if (!can.ok) return { error: can.code === 'closed' ? 'Applications are closed for now.' : can.code === 'already_founding' ? 'You’re already a Founding Creator.' : can.code === 'already_applied' ? 'You’ve already applied. One application per account.' : 'You can apply again later.', code: can.code };
  const builds = Array.isArray(input.builds) ? [...new Set(input.builds.filter((b): b is string => typeof b === 'string' && (BUILD_KINDS as readonly string[]).includes(b)))] : [];
  if (!builds.length) return { error: 'Choose what you build.', field: 'builds' };
  const rawLinks = Array.isArray(input.links) ? input.links.filter((l): l is string => typeof l === 'string' && l.trim() !== '') : [];
  if (rawLinks.length > FOUNDING.maxLinks) return { error: `Up to ${FOUNDING.maxLinks} links.`, field: 'links' };
  const links: string[] = [];
  for (const [i, l] of rawLinks.entries()) {
    const c = cleanLink(l);
    if (!c) return { error: `Link ${i + 1} must start with https://.`, field: `link-${i}` };
    if (!links.includes(c)) links.push(c);
  }
  const ids = Array.isArray(input.workIds) ? [...new Set(input.workIds.filter(isUuid))].slice(0, FOUNDING.maxWorks) : [];
  // 고른 작품은 내 것이고 공개한 것만
  const works = ids.length ? (await db.execute(sql`select pr.id from projects pr where pr.owner_id = ${userId} and pr.id in (${sql.join(ids.map((w) => sql`${w}`), sql`, `)}) and ${projectListed()}`) as unknown as { id: string }[]).map((w) => w.id) : [];
  const workIds = ids.filter((w) => works.includes(w));
  if (!links.length && !workIds.length) return { error: 'Add at least one link or one public work on Lefa.', field: 'links' };
  const message = typeof input.message === 'string' ? input.message.trim().slice(0, FOUNDING.maxMessage) : '';
  if (input.ownBuilds !== true) return { error: 'Confirm that you build these yourself, or have the right to share them.', field: 'ownBuilds' };
  if (input.readConditions !== true) return { error: 'Confirm that you’ve read the benefits and conditions.', field: 'readConditions' };
  try {
    const id = await db.transaction(async (tx) => {
      const [a] = await tx.insert(creatorApplications).values({ userId, round: FOUNDING.round, builds, links, workIds, message, ownBuilds: true, emailNews: input.emailNews === true }).returning({ id: creatorApplications.id });
      await tx.insert(notifications).values({ userId, kind: 'founding', actorId: null, data: { founding: { action: 'received' } } });
      await audit(userId, 'application.create', 'application', a!.id, { round: FOUNDING.round }, tx);
      return a!.id;
    });
    return { ok: true, id };
  } catch (e) {
    // 두 번 눌러 동시에 온 것: 열린 신청은 하나
    if (String((e as { cause?: { code?: string } }).cause?.code ?? (e as { code?: string }).code) === '23505') return { error: 'You’ve already applied. One application per account.', code: 'already_applied' };
    throw e;
  }
}

/** 신청을 거둔다 (FND03 "Withdraw application") — 받은 상태일 때만 */
export async function withdraw(userId: string): Promise<{ ok: true } | { error: string }> {
  const r = await db.update(creatorApplications).set({ status: 'withdrawn', updatedAt: new Date() }).where(and(eq(creatorApplications.userId, userId), eq(creatorApplications.status, 'received'))).returning({ id: creatorApplications.id });
  if (!r.length) return { error: 'There’s no open application to withdraw.' };
  await audit(userId, 'application.withdraw', 'application', r[0]!.id);
  return { ok: true };
}

/** 다음 라운드가 열리면 알려 달라 (FND05 닫힘) */
export async function watchRound(userId: string, on: boolean) {
  if (on) await db.insert(foundingWatchers).values({ userId }).onConflictDoNothing();
  else await db.delete(foundingWatchers).where(eq(foundingWatchers.userId, userId));
  return { ok: true as const, watching: on };
}

// ── Ops › Applications (OPS-A1 ~ A3)
export type ApplicationTab = 'received' | 'approved' | 'rejected' | 'duplicate' | 'all';
export const APPLICATION_TABS: ApplicationTab[] = ['received', 'approved', 'rejected', 'duplicate', 'all'];

export async function opsApplications(tab: ApplicationTab, q = '') {
  const search = q.trim().replace(/^@/, '').replace(/[\\%_]/g, (c) => `\\${c}`);
  const where = [tab === 'all' ? sql`true` : sql`a.status = ${tab}`];
  if (search) where.push(sql`(p.handle ilike ${`%${search}%`} or p.display_name ilike ${`%${search}%`} or exists (select 1 from unnest(a.links) l where l ilike ${`%${search}%`}))`);
  const rows = await db.execute(sql`select a.id, a.number, a.status, a.builds, a.links, a.created_at, p.handle, p.display_name, p.location, u.created_at as joined, ap.display_name as assignee,
      (select count(*)::int from projects pr where pr.owner_id = a.user_id and ${projectListed()}) as works
    from creator_applications a join users u on u.id = a.user_id join profiles p on p.user_id = a.user_id left join profiles ap on ap.user_id = a.assignee_id
    where ${sql.join(where, sql` and `)} order by ${tab === 'received' ? sql`a.created_at asc` : sql`a.created_at desc`} limit 200`) as unknown as { id: string; number: number; status: CreatorApplicationStatus; builds: string[]; links: string[]; created_at: string; handle: string | null; display_name: string; location: string; joined: string; assignee: string | null; works: number }[];
  const [c] = await db.execute(sql`select count(*) filter (where status = 'received')::int as received, count(*) filter (where status = 'approved')::int as approved,
    count(*) filter (where status = 'rejected')::int as rejected, count(*) filter (where status = 'duplicate')::int as duplicate, count(*) filter (where status <> 'withdrawn')::int as all from creator_applications`) as unknown as Record<ApplicationTab, number>[];
  return {
    rows: rows.map((r) => ({ id: r.id, number: applicationNumber(r.number), status: r.status, builds: r.builds, links: r.links.length, works: r.works, sentAt: new Date(r.created_at).toISOString(), handle: r.handle, name: r.display_name, joined: new Date(r.joined).toISOString(), assignee: r.assignee?.split(' ')[0] ?? null })),
    counts: c!, round: await roundState(),
  };
}

const host = (u: string) => { try { const x = new URL(u); return `${x.hostname.replace(/^www\./, '')}${x.pathname.replace(/\/$/, '')}`.toLowerCase(); } catch { return u.toLowerCase(); } };

/** 신청 한 건 (OPS-A2): 신청한 사람 · 보낸 것 · 같은 계정 · 링크의 다른 신청 · 기록. version은 저장 충돌 확인용 */
export async function opsApplication(id: string) {
  if (!isUuid(id)) return null;
  const [a] = await db.select().from(creatorApplications).where(eq(creatorApplications.id, id));
  if (!a) return null;
  const [who] = await db.execute(sql`select p.display_name, p.handle, p.location, u.created_at, (select count(*)::int from projects pr where pr.owner_id = u.id and ${projectListed()}) as works,
      (select count(*)::int from reports r where r.target_kind = 'user' and r.target_id = u.id) as reports
    from users u join profiles p on p.user_id = u.id where u.id = ${a.userId}`) as unknown as { display_name: string; handle: string | null; location: string; created_at: string; works: number; reports: number }[];
  const works = a.workIds.length ? await db.execute(sql`select pr.id, pr.title, (select m.storage_key from media m where m.id = coalesce(pr.published_cover_media_id, pr.cover_media_id)) as cover
    from projects pr where pr.owner_id = ${a.userId} and pr.id in (${sql.join(a.workIds.map((w) => sql`${w}`), sql`, `)})`) as unknown as { id: string; title: string; cover: string | null }[] : [];
  // 같은 사람의 다른 신청: 같은 계정이거나 링크가 겹친다 (모든 라운드)
  const others = await db.execute(sql`select a.id, a.number, a.status, a.created_at, a.links, a.user_id, p.handle from creator_applications a join profiles p on p.user_id = a.user_id
    where a.id <> ${a.id} and a.status <> 'withdrawn' order by a.created_at`) as unknown as { id: string; number: number; status: CreatorApplicationStatus; created_at: string; links: string[]; user_id: string; handle: string | null }[];
  const mine = new Set(a.links.map(host));
  type Match = { id: string; number: string; handle: string | null; status: CreatorApplicationStatus; sentAt: string; on: 'account' | 'link'; link: string | null };
  const matches = others.flatMap((o): Match[] => {
    if (o.user_id === a.userId) return [{ id: o.id, number: applicationNumber(o.number), handle: o.handle, status: o.status, sentAt: new Date(o.created_at).toISOString(), on: 'account', link: null }];
    const link = o.links.find((l) => mine.has(host(l)));
    return link ? [{ id: o.id, number: applicationNumber(o.number), handle: o.handle, status: o.status, sentAt: new Date(o.created_at).toISOString(), on: 'link', link: host(link) }] : [];
  });
  const history = await db.execute(sql`select l.action, l.created_at, coalesce(p.display_name, 'Lefa') as actor from audit_log l left join profiles p on p.user_id = l.actor_id
    where l.target_kind = 'application' and l.target_id = ${a.id} order by l.created_at desc limit 50`) as unknown as { action: string; created_at: string; actor: string }[];
  const names = await db.execute(sql`select user_id, display_name from profiles where user_id in (${sql.join([a.assigneeId, a.decidedBy, a.userId].filter(Boolean).map((u) => sql`${u}`), sql`, `)})`) as unknown as { user_id: string; display_name: string }[];
  const nameOf = (u: string | null) => (u ? names.find((n) => n.user_id === u)?.display_name.split(' ')[0] ?? null : null);
  return {
    id: a.id, number: applicationNumber(a.number), status: a.status, round: a.round, sentAt: a.createdAt.toISOString(), dueBy: new Date(a.createdAt.getTime() + FOUNDING.reviewDays * DAY).toISOString(),
    version: a.updatedAt.toISOString(), userId: a.userId,
    who: { name: who?.display_name ?? '', handle: who?.handle ?? null, location: who?.location ?? '', joined: who ? new Date(who.created_at).toISOString() : null, works: who?.works ?? 0, reports: who?.reports ?? 0 },
    builds: a.builds, links: a.links, works: works.map((w) => ({ id: w.id, title: w.title, coverUrl: w.cover ? mediaUrl(w.cover) : null })),
    message: a.message, ownBuilds: a.ownBuilds, emailNews: a.emailNews,
    assignee: nameOf(a.assigneeId), assigneeId: a.assigneeId, decidedBy: nameOf(a.decidedBy), decidedAt: a.decidedAt?.toISOString() ?? null,
    reason: a.reason, messageToApplicant: a.messageToApplicant, applyAgainAfter: a.applyAgainAfter?.toISOString() ?? null, duplicateOf: a.duplicateOf,
    matches, history: [...history.map((h) => ({ action: h.action, at: new Date(h.created_at).toISOString(), actor: h.actor.split(' ')[0]! }))],
    round_: await roundState(),
  };
}

export async function assignApplication(staffId: string, id: string): Promise<{ ok: true } | { error: string }> {
  if (!isUuid(id)) return { error: 'That application is gone.' };
  const r = await db.update(creatorApplications).set({ assigneeId: staffId, updatedAt: new Date() }).where(and(eq(creatorApplications.id, id), eq(creatorApplications.status, 'received'))).returning({ id: creatorApplications.id });
  if (!r.length) return { error: 'This application was decided already.' };
  await audit(staffId, 'application.assign', 'application', id);
  return { ok: true };
}

export const REJECT_REASONS = [['not_enough', 'Not enough builds to look at yet'], ['not_their_work', 'Builds aren’t theirs'], ['off_topic', 'Not LEGO builds'], ['round_full', 'This round is full'], ['other', 'Something else']] as const;

export type DecisionInput =
  | { action: 'approve'; note?: unknown }
  | { action: 'reject'; reason?: unknown; message?: unknown; applyAgainAfter?: unknown }
  | { action: 'duplicate'; of?: unknown; note?: unknown };
export type DecisionResult = { ok: true } | { error: string; code?: 'conflict' | 'round_full' | 'invalid'; by?: string | null; status?: string };

/**
 * 결정 (OPS-A2 · A3). version은 화면이 읽은 updated_at — 그 사이 누가 바꿨으면 저장하지 않고 conflict.
 * approve: 라운드 자리가 남아 있어야 한다. 배지 + Founding 혜택을 바로 준다 (lib/entitlements). reject: 사유 · 신청한 사람에게 보일 말(필수) · 다시 신청할 날. duplicate: 남는 쪽 신청
 */
export async function decideApplication(staffId: string, id: string, version: unknown, d: DecisionInput): Promise<DecisionResult> {
  if (!isUuid(id) || typeof version !== 'string') return { error: 'That application is gone.', code: 'invalid' };
  const now = new Date();
  const note = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 1000) : '');
  let set: Partial<typeof creatorApplications.$inferInsert>;
  let notice: { action: 'approved' | 'rejected' | 'duplicate'; message?: string; applyAgainAfter?: string };
  if (d.action === 'approve') {
    const m = note(d.note);
    set = { status: 'approved', messageToApplicant: m || null };
    notice = { action: 'approved', message: m || undefined };
  } else if (d.action === 'reject') {
    const reason = REJECT_REASONS.find(([k]) => k === d.reason)?.[0];
    if (!reason) return { error: 'Choose a reason for the log.', code: 'invalid' };
    const m = note(d.message);
    if (!m) return { error: 'Write a message to the applicant — it’s required to reject.', code: 'invalid' };
    const again = d.applyAgainAfter ? new Date(d.applyAgainAfter as string) : new Date(now.getTime() + FOUNDING.applyAgainDays * DAY);
    if (Number.isNaN(again.getTime()) || again <= now) return { error: 'Pick a date after today for when they can apply again.', code: 'invalid' };
    set = { status: 'rejected', reason, messageToApplicant: m, applyAgainAfter: again };
    notice = { action: 'rejected', message: m, applyAgainAfter: again.toISOString() };
  } else if (d.action === 'duplicate') {
    if (!isUuid(d.of) || d.of === id) return { error: 'Choose the application this one duplicates.', code: 'invalid' };
    const [o] = await db.select({ id: creatorApplications.id }).from(creatorApplications).where(eq(creatorApplications.id, d.of));
    if (!o) return { error: 'Choose the application this one duplicates.', code: 'invalid' };
    const m = note(d.note);
    set = { status: 'duplicate', reason: 'duplicate', duplicateOf: d.of, messageToApplicant: m || null };
    notice = { action: 'duplicate', message: m || undefined };
  } else return { error: 'Choose a decision.', code: 'invalid' };

  return db.transaction(async (tx): Promise<DecisionResult> => {
    if (d.action === 'approve') {
      // 자리는 트랜잭션 안에서 잠그고 다시 센다 (둘이 동시에 마지막 자리를 승인하지 않게)
      const [cur] = await tx.select({ round: creatorApplications.round }).from(creatorApplications).where(eq(creatorApplications.id, id));
      const round = cur?.round ?? FOUNDING.round;
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`founding-round:${round}`}, 0))`);
      const [n] = await tx.execute(sql`select count(*)::int as n from creator_applications where round = ${round} and status = 'approved'`) as unknown as { n: number }[];
      if ((n?.n ?? 0) >= FOUNDING.spotsPerRound) return { error: `${n?.n ?? 0} of ${FOUNDING.spotsPerRound} spots taken. Close the round or raise the limit first.`, code: 'round_full' };
    }
    // 받은 상태이고, 화면이 읽은 뒤로 바뀌지 않았을 때만
    const [a] = await tx.update(creatorApplications).set({ ...set, decidedBy: staffId, decidedAt: now, assigneeId: sql`coalesce(${creatorApplications.assigneeId}, ${staffId}::uuid)`, updatedAt: now })
      .where(and(eq(creatorApplications.id, id), eq(creatorApplications.status, 'received'), sql`date_trunc('milliseconds', ${creatorApplications.updatedAt}) = ${version}::timestamptz`)).returning();
    if (!a) {
      const [cur] = await tx.execute(sql`select a.status, p.display_name from creator_applications a left join profiles p on p.user_id = a.decided_by where a.id = ${id}`) as unknown as { status: string; display_name: string | null }[];
      if (!cur) return { error: 'That application is gone.', code: 'invalid' };
      return { error: cur.status === 'received' ? 'Someone changed this application a moment ago. Reload to see it.' : `Someone else decided this application a moment ago (${cur.display_name?.split(' ')[0] ?? 'Lefa'} · ${cur.status[0]!.toUpperCase()}${cur.status.slice(1)}). Reload to see it.`, code: 'conflict', by: cur.display_name, status: cur.status };
    }
    if (d.action === 'approve') await grantFounding(tx, staffId, a.userId, a.id, now);
    await tx.insert(notifications).values({ userId: a.userId, kind: 'founding', actorId: null, data: { founding: notice } });
    await audit(staffId, `application.${d.action}`, 'application', a.id, { round: a.round, reason: a.reason ?? null }, tx);
    return { ok: true };
  });
}

/** 라운드 닫기 (OPS-A3 "Round full" · Close round) */
export async function closeRound(staffId: string) {
  await db.insert(foundingRounds).values({ round: FOUNDING.round, closedAt: new Date(), closedBy: staffId }).onConflictDoUpdate({ target: foundingRounds.round, set: { closedAt: new Date(), closedBy: staffId } });
  await audit(staffId, 'founding.round_close', 'founding_round', String(FOUNDING.round));
  return { ok: true as const };
}

/** 공개 페이지의 예시 카드: 배지가 있고 공개한 작품이 있는 최근 Founding Creator 한 명 (없으면 null — 카드가 보이지 않는다) */
export async function foundingExample() {
  const [r] = await db.execute(sql`select p.user_id, p.handle, p.display_name, p.location, (select storage_key from media where id = p.avatar_media_id) as avatar, (select storage_key from media where id = p.cover_media_id) as cover
    from profiles p join users u on u.id = p.user_id where p.handle is not null and not p.public_hold and u.deleted_at is null and (u.suspended_until is null or u.suspended_until <= now()) and ${foundingBadgeSql(sql`p.user_id`)}
      and exists (select 1 from projects pr where pr.owner_id = p.user_id and ${projectListed()}) order by (select max(starts_at) from entitlements e where e.user_id = p.user_id and e.kind = 'founding_badge') desc limit 1`) as unknown as { user_id: string; handle: string; display_name: string; location: string; avatar: string | null; cover: string | null }[];
  if (!r) return null;
  const works = await db.execute(sql`select pr.id, pr.title, (select m.storage_key from media m where m.id = pr.published_cover_media_id) as cover from projects pr
    where pr.owner_id = ${r.user_id} and ${projectListed()} and pr.hidden_at is null order by pr.published_at desc nulls last limit 3`) as unknown as { id: string; title: string; cover: string | null }[];
  return { handle: r.handle, name: r.display_name, location: r.location, avatarUrl: r.avatar ? mediaUrl(r.avatar) : null, coverUrl: r.cover ? mediaUrl(r.cover) : works[0]?.cover ? mediaUrl(works[0].cover) : null, works: works.map((w) => ({ id: w.id, title: w.title, coverUrl: w.cover ? mediaUrl(w.cover) : null })) };
}
