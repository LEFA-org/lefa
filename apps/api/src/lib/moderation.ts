// 신고 처리 · 제재 · 이의 제기 · 감사 로그 (13-03 · 04 · 08). 운영 화면(Ops › Reports · Audit log)과 사용자의 이의 제기가 쓴다.
// 숨긴 것은 주인 말고 아무 데서도 보이지 않는다 — 걸러내는 곳은 queries/shared의 postVisible · projectVisible · postLive 등 한 곳이다
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { appeals, auditLog, buildRecords, comments, externalLinks, notifications, posts, projects, reports, sessions, users, type Moderation } from '@lefa/db';
import { db } from './db';
import { reasonLabel } from './reports';
import { mediaUrl } from './storage';

export type ModKind = 'post' | 'project' | 'comment' | 'user' | 'build' | 'link';
export const MOD_KINDS: ModKind[] = ['post', 'project', 'comment', 'user', 'build', 'link']; // build: 완성 기록 (guide) · link: 작품의 외부 링크 (S1 · EXT-07)
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** 감사 로그 한 줄 (13-08). data에는 메일 · 메시지 본문 · 결제 정보를 넣지 않는다 — 이유 코드 · 기간 · 버전 번호 같은 것만 */
export async function audit(actorId: string | null, action: string, targetKind: string, targetId: string, data: Record<string, string | number | boolean | null> = {}, tx: Pick<Tx, 'insert'> = db) {
  await tx.insert(auditLog).values({ actorId, action, targetKind, targetId, data });
}

const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

/** 신고 대상 한눈에: 제목 · 누구의 무엇 · 사진 · 주인 · 지금 숨겨졌는지 · 열어 볼 주소. projectId는 링크가 걸린 프로젝트 */
export type TargetInfo = { kind: ModKind; id: string; title: string; sub: string; body: string; ownerId: string | null; ownerHandle: string | null; imageUrl: string | null; hiddenAt: string | null; moderation: Moderation | null; url: string | null; gone: boolean; projectId?: string };
export async function targetInfo(kind: ModKind, id: string): Promise<TargetInfo> {
  const none: TargetInfo = { kind, id, title: 'Removed', sub: kind, body: '', ownerId: null, ownerHandle: null, imageUrl: null, hiddenAt: null, moderation: null, url: null, gone: true };
  if (!isUuid(id)) return none;
  const q = {
    post: sql`select po.author_id as owner, left(po.body, 400) as body, po.hidden_at, po.moderation, po.visibility::text as state,
      (select m.storage_key from post_media pm join media m on m.id = pm.media_id where pm.post_id = po.id order by pm.position limit 1) as image from posts po where po.id = ${id}`,
    project: sql`select pr.owner_id as owner, pr.title as body, pr.hidden_at, pr.moderation, pr.status::text as state,
      (select m.storage_key from media m where m.id = pr.cover_media_id) as image from projects pr where pr.id = ${id}`,
    comment: sql`select c.author_id as owner, left(c.body, 400) as body, c.hidden_at, c.moderation, c.target_kind::text || ':' || c.target_id as state, null as image
      from comments c where c.id = ${id} and c.deleted_at is null`,
    build: sql`select br.user_id as owner, left(br.review, 400) as body, br.hidden_at, br.moderation, br.project_id::text as state,
      (select m.storage_key from build_record_media bm join media m on m.id = bm.media_id where bm.record_id = br.id order by bm.position limit 1) as image from build_records br where br.id = ${id}`,
    // 외부 링크: 이름 줄 + 주소 (운영자가 어디로 가는지 본다), 사진은 프로젝트 표지
    link: sql`select pr.owner_id as owner, l.label || E'\n' || l.url as body, l.hidden_at, l.moderation, l.project_id::text as state,
      (select m.storage_key from media m where m.id = pr.cover_media_id) as image from external_links l join projects pr on pr.id = l.project_id where l.id = ${id}`,
    user: sql`select u.id as owner, coalesce(p.display_name, '') as body, null::timestamptz as hidden_at, u.suspension as moderation, u.suspended_until::text as state,
      (select m.storage_key from media m where m.id = p.avatar_media_id) as image from users u join profiles p on p.user_id = u.id where u.id = ${id} and u.deleted_at is null`,
  }[kind];
  const [r] = await db.execute(q) as unknown as { owner: string; body: string; hidden_at: string | null; moderation: Moderation | null; state: string | null; image: string | null }[];
  if (!r) return none;
  const [o] = await db.execute(sql`select handle from profiles where user_id = ${r.owner}`) as unknown as { handle: string | null }[];
  const handle = o?.handle ? `@${o.handle}` : 'someone';
  const [ck, cid] = kind === 'comment' ? (r.state ?? ':').split(':') : [null, null];
  return {
    kind, id, ownerId: r.owner, ownerHandle: o?.handle ?? null, imageUrl: r.image ? mediaUrl(r.image) : null,
    title: kind === 'project' ? r.body : kind === 'user' ? `${r.body} (${handle})` : r.body.split('\n')[0]!.slice(0, 80) || (kind === 'build' ? '(no review)' : '(no text)'),
    sub: kind === 'user' ? (r.state ? `Account · suspended until ${new Date(r.state).toISOString().slice(0, 10)}` : 'Account') : `${kind[0]!.toUpperCase()}${kind.slice(1)} · ${handle}${kind !== 'comment' && kind !== 'build' && kind !== 'link' && r.state ? ` · ${r.state}` : ''}`,
    body: r.body, hiddenAt: r.hidden_at ? new Date(r.hidden_at).toISOString() : kind === 'user' && r.state && new Date(r.state) > new Date() ? new Date().toISOString() : null,
    moderation: r.moderation, gone: false,
    ...(kind === 'link' ? { projectId: r.state! } : {}),
    url: kind === 'post' ? `/posts/${id}` : kind === 'project' ? `/projects/${id}` : kind === 'build' ? `/projects/${r.state}?tab=builds` : kind === 'link' ? `/projects/${r.state}` : kind === 'user' ? (o?.handle ? `/@${o.handle}` : null) : ck === 'post' ? `/posts/${cid}` : `/projects/${cid}`,
  };
}

// ── 신고 목록: 같은 대상의 신고는 한 줄 (13-03)
export type ReportTab = 'waiting' | 'reviewing' | 'done' | 'all';
const TAB_STATUS: Record<ReportTab, string[]> = { waiting: ['open'], reviewing: ['reviewing'], done: ['actioned', 'dismissed', 'reviewed'], all: ['open', 'reviewing', 'actioned', 'dismissed', 'reviewed'] };
export type ReportGroup = { kind: ModKind; id: string; reports: number; reasons: { reason: string; label: string; n: number }[]; first: string; last: string; status: string; assignee: string | null; target: TargetInfo };

export async function reportGroups(tab: ReportTab): Promise<{ groups: ReportGroup[]; counts: Record<ReportTab, number> }> {
  const rows = await db.execute(sql`
    select r.target_kind as kind, r.target_id as id, count(*)::int as n, min(r.created_at) as first, max(r.created_at) as last,
      (select jsonb_agg(jsonb_build_object('reason', x.reason, 'n', x.n)) from (select reason, count(*)::int as n from reports r2 where r2.target_kind = r.target_kind and r2.target_id = r.target_id and r2.status::text in (${sql.join(TAB_STATUS[tab].map((s) => sql`${s}`), sql`, `)}) group by reason order by count(*) desc) x) as reasons,
      (array_agg(r.status::text order by case r.status::text when 'open' then 0 when 'reviewing' then 1 else 2 end))[1] as status,
      (select pf.display_name from profiles pf where pf.user_id = (array_agg(r.assignee_id) filter (where r.assignee_id is not null))[1]) as assignee
    from reports r where r.status::text in (${sql.join(TAB_STATUS[tab].map((s) => sql`${s}`), sql`, `)})
    group by r.target_kind, r.target_id order by ${tab === 'done' || tab === 'all' ? sql`max(r.created_at) desc` : sql`count(*) desc, min(r.created_at)`} limit 100`) as unknown as { kind: ModKind; id: string; n: number; first: string; last: string; reasons: { reason: string; n: number }[]; status: string; assignee: string | null }[];
  const groups: ReportGroup[] = [];
  for (const r of rows) groups.push({ kind: r.kind, id: r.id, reports: r.n, first: new Date(r.first).toISOString(), last: new Date(r.last).toISOString(), status: r.status, assignee: r.assignee,
    reasons: (r.reasons ?? []).map((x) => ({ ...x, label: reasonLabel(x.reason) })), target: await targetInfo(r.kind, r.id) });
  const [c] = await db.execute(sql`select
      count(distinct (target_kind, target_id)) filter (where status = 'open')::int as waiting,
      count(distinct (target_kind, target_id)) filter (where status = 'reviewing')::int as reviewing,
      count(distinct (target_kind, target_id)) filter (where status::text in ('actioned', 'dismissed', 'reviewed'))::int as done,
      count(distinct (target_kind, target_id))::int as "all" from reports`) as unknown as Record<ReportTab, number>[];
  return { groups, counts: c! };
}

/** 한 대상의 신고 전부 · 신고한 사람이 그동안 낸 신고 중 기각된 비율 · 이력(감사 로그) · 이의 제기 */
export async function reportGroup(kind: ModKind, id: string) {
  if (!MOD_KINDS.includes(kind) || !isUuid(id)) return null;
  const rs = await db.execute(sql`
    select r.id, r.reason, r.note, r.status::text as status, r.created_at, pf.handle, pf.display_name,
      (select count(*)::int from reports x where x.reporter_id = r.reporter_id) as made,
      (select count(*)::int from reports x where x.reporter_id = r.reporter_id and x.status = 'dismissed') as dismissed
    from reports r join profiles pf on pf.user_id = r.reporter_id where r.target_kind = ${kind} and r.target_id = ${id} order by r.created_at`) as unknown as { id: string; reason: string; note: string; status: string; created_at: string; handle: string | null; display_name: string; made: number; dismissed: number }[];
  if (!rs.length) return null;
  const history = await db.execute(sql`select a.action, a.data, a.created_at, coalesce(pf.display_name, 'Lefa') as actor from audit_log a left join profiles pf on pf.user_id = a.actor_id
    where a.target_kind = ${kind} and a.target_id = ${id} order by a.created_at desc limit 50`) as unknown as { action: string; data: Record<string, unknown>; created_at: string; actor: string }[];
  const ap = await db.select().from(appeals).where(and(eq(appeals.targetKind, kind), eq(appeals.targetId, id))).orderBy(desc(appeals.createdAt));
  return {
    target: await targetInfo(kind, id),
    reports: rs.map((r) => ({ id: r.id, reason: reasonLabel(r.reason), note: r.note, status: r.status, at: new Date(r.created_at).toISOString(), reporter: r.handle ? `@${r.handle}` : r.display_name,
      // 신고를 많이 했는데 대부분 기각됐으면 표시 (악의적 신고 의심)
      flag: r.made >= 5 && r.dismissed / r.made >= 0.6 ? `${r.dismissed} of their ${r.made} reports were dismissed` : null })),
    history: history.map((h) => ({ action: h.action, actor: h.actor, at: new Date(h.created_at).toISOString(), data: h.data })),
    appeals: ap.map((a) => ({ id: a.id, body: a.body, status: a.status, at: a.createdAt.toISOString() })),
  };
}

/** 맡기: 대기 중인 신고를 검토 중으로 */
export async function assignReports(staffId: string, kind: ModKind, id: string) {
  const r = await db.update(reports).set({ status: 'reviewing', assigneeId: staffId }).where(and(eq(reports.targetKind, kind), eq(reports.targetId, id), inArray(reports.status, ['open', 'reviewing']))).returning({ id: reports.id });
  if (r.length) await audit(staffId, 'report.assign', kind, id, { reports: r.length });
  return r.length;
}

const TABLE = { post: posts, project: projects, comment: comments, build: buildRecords, link: externalLinks } as const;
type Notify = NonNullable<(typeof notifications.$inferInsert)['data']>['moderation'];

async function notifyOwner(tx: Tx, userId: string, actorId: string | null, kind: ModKind, id: string, m: NonNullable<Notify>, projectId?: string) {
  // 링크는 그것이 걸린 프로젝트로 데려간다
  const target = kind === 'post' || kind === 'project' ? { targetKind: kind, targetId: id } : kind === 'link' && projectId ? { targetKind: 'project' as const, targetId: projectId } : {};
  await tx.insert(notifications).values({ userId, kind: 'moderation', actorId, ...target, data: { moderation: m } });
}

export type Decision = { action: 'dismiss' | 'hide' | 'suspend'; reason?: string; message?: string; suspendDays?: number | null };

/**
 * 신고 처리 (13-03 · 04). dismiss: 문제 없음. hide: 대상을 숨긴다(계정 신고면 정지). suspend: 숨기고 주인을 정지한다(days 없으면 풀 때까지).
 * 같은 대상의 열린 신고는 모두 같은 결과가 된다. 주인에게 알림, 감사 로그
 */
export async function decide(staffId: string, kind: ModKind, id: string, d: Decision): Promise<{ ok: true } | { error: string }> {
  if (!MOD_KINDS.includes(kind) || !isUuid(id)) return { error: 'Unknown item.' };
  const t = await targetInfo(kind, id);
  if (t.gone && d.action !== 'dismiss') return { error: 'This item is gone already. Dismiss the reports.' };
  const message = (d.message ?? '').trim().slice(0, 1000);
  if (d.action !== 'dismiss' && !message) return { error: 'Write a message to the owner — they see it with the decision.' };
  // 사유를 고르지 않으면 신고에서 가장 많이 나온 것
  const [top] = await db.execute(sql`select reason from reports where target_kind = ${kind} and target_id = ${id} and status in ('open', 'reviewing') group by reason order by count(*) desc limit 1`) as unknown as { reason: string }[];
  const reason = d.reason ?? top?.reason ?? 'other';
  const now = new Date();
  await db.transaction(async (tx) => {
    const open = await tx.update(reports).set({ status: d.action === 'dismiss' ? 'dismissed' : 'actioned', resolvedBy: staffId, resolvedAt: now, assigneeId: sql`coalesce(${reports.assigneeId}, ${staffId}::uuid)` })
      .where(and(eq(reports.targetKind, kind), eq(reports.targetId, id), inArray(reports.status, ['open', 'reviewing']))).returning({ id: reports.id, reason: reports.reason });
    const reportIds = open.map((r) => r.id);
    if (d.action === 'dismiss') { await audit(staffId, 'report.dismiss', kind, id, { reports: open.length }, tx); return; }
    const m: Moderation = { reason: reason, message, by: staffId, at: now.toISOString(), reportIds };
    if (kind === 'user') {
      await suspendUser(tx, staffId, id, m, d.suspendDays === undefined ? 7 : d.suspendDays);
    } else {
      await tx.update(TABLE[kind]).set({ hiddenAt: now, moderation: m }).where(eq(TABLE[kind].id, id));
      await audit(staffId, 'content.hide', kind, id, { reason, reports: open.length }, tx);
      if (t.ownerId) await notifyOwner(tx, t.ownerId, null, kind, id, { action: 'hidden', kind, title: t.title, reason: reasonLabel(reason), message }, t.projectId);
      if (d.action === 'suspend' && t.ownerId) await suspendUser(tx, staffId, t.ownerId, m, d.suspendDays ?? null);
    }
    await audit(staffId, 'report.action', kind, id, { reports: open.length, decision: d.action }, tx);
  });
  return { ok: true };
}

/** 정지: 이 시각까지 로그인할 수 없고 세션 · 토큰이 끊기며, 공개한 것이 남에게 보이지 않는다. days가 없으면 풀 때까지 (100년) */
async function suspendUser(tx: Tx, staffId: string, userId: string, m: Moderation, days: number | null) {
  const until = new Date(Date.now() + (days ?? 36500) * 86_400_000);
  await tx.update(users).set({ suspendedUntil: until, suspension: m }).where(eq(users.id, userId));
  await tx.delete(sessions).where(eq(sessions.userId, userId));
  await tx.execute(sql`delete from api_tokens where user_id = ${userId}`);
  await audit(staffId, 'user.suspend', 'user', userId, { reason: m.reason, days: days ?? 'until lifted' }, tx);
  const [p] = await tx.execute(sql`select display_name from profiles where user_id = ${userId}`) as unknown as { display_name: string }[];
  await notifyOwner(tx, userId, null, 'user', userId, { action: 'suspended', kind: 'user', title: p?.display_name ?? '', reason: reasonLabel(m.reason), message: m.message, until: days ? until.toISOString() : undefined });
}

/** 되돌리기: 숨긴 것을 그대로 다시 보이게 · 정지를 푼다 */
export async function restore(staffId: string, kind: ModKind, id: string, why: 'staff' | 'appeal' = 'staff'): Promise<{ ok: true } | { error: string }> {
  const t = await targetInfo(kind, id);
  if (t.gone) return { error: 'This item is gone.' };
  await db.transaction(async (tx) => {
    if (kind === 'user') {
      await tx.update(users).set({ suspendedUntil: null, suspension: null }).where(eq(users.id, id));
      await audit(staffId, 'user.unsuspend', 'user', id, { why }, tx);
      await notifyOwner(tx, id, null, 'user', id, { action: 'unsuspended', kind: 'user', title: t.title });
      return;
    }
    await tx.update(TABLE[kind]).set({ hiddenAt: null, moderation: null }).where(eq(TABLE[kind].id, id));
    await audit(staffId, 'content.restore', kind, id, { why }, tx);
    if (t.ownerId) await notifyOwner(tx, t.ownerId, null, kind, id, { action: 'restored', kind, title: t.title }, t.projectId);
  });
  return { ok: true };
}

/** 이의 제기 (주인만, 결정마다 한 번) */
export async function appeal(userId: string, kind: ModKind, id: string, body: string): Promise<{ ok: true } | { error: string }> {
  const text = body.trim().slice(0, 1000);
  if (!text) return { error: 'Say why it should come back.' };
  const t = await targetInfo(kind, id);
  if (t.gone || t.ownerId !== userId || !t.hiddenAt || !t.moderation) return { error: 'There is nothing to appeal here.' };
  const r = await db.insert(appeals).values({ userId, targetKind: kind, targetId: id, decisionAt: new Date(t.moderation.at), body: text }).onConflictDoNothing().returning({ id: appeals.id });
  if (!r.length) return { error: 'You already appealed this decision. Someone will look at it.' };
  await audit(userId, 'appeal.create', kind, id);
  return { ok: true };
}

/** 이의 제기 결정: 받아들이면 되돌리고, 아니면 주인에게 알린다 */
export async function decideAppeal(staffId: string, appealId: string, accept: boolean): Promise<{ ok: true } | { error: string }> {
  if (!isUuid(appealId)) return { error: 'Unknown appeal.' };
  const [a] = await db.update(appeals).set({ status: accept ? 'accepted' : 'rejected', decidedBy: staffId, decidedAt: new Date() }).where(and(eq(appeals.id, appealId), eq(appeals.status, 'open'))).returning();
  if (!a) return { error: 'This appeal was decided already.' };
  if (accept) return restore(staffId, a.targetKind, a.targetId, 'appeal');
  const t = await targetInfo(a.targetKind, a.targetId);
  await db.transaction(async (tx) => {
    await audit(staffId, 'appeal.reject', a.targetKind, a.targetId, {}, tx);
    await notifyOwner(tx, a.userId, null, a.targetKind, a.targetId, { action: 'appeal_rejected', kind: a.targetKind, title: t.title }, t.projectId);
  });
  return { ok: true };
}

/** 열린 이의 제기 (운영 화면) */
export async function openAppeals() {
  const rows = await db.select().from(appeals).where(eq(appeals.status, 'open')).orderBy(appeals.createdAt).limit(100);
  return Promise.all(rows.map(async (a) => ({ id: a.id, body: a.body, at: a.createdAt.toISOString(), target: await targetInfo(a.targetKind, a.targetId) })));
}

/** 감사 로그 (staff). actor는 이름만 — 메일은 보이지 않는다 */
export async function auditEntries(f: { action?: string; actor?: string; before?: string } = {}) {
  const where = [sql`true`];
  if (f.action) where.push(sql`a.action like ${`${f.action.replace(/[%_]/g, '')}%`}`);
  if (f.actor && isUuid(f.actor)) where.push(sql`a.actor_id = ${f.actor}`);
  if (f.before) where.push(sql`a.created_at < ${f.before}`);
  const rows = await db.execute(sql`select a.id, a.action, a.target_kind, a.target_id, a.data, a.created_at, a.actor_id, coalesce(pf.display_name, 'Lefa') as actor, u.role
    from audit_log a left join profiles pf on pf.user_id = a.actor_id left join users u on u.id = a.actor_id
    where ${sql.join(where, sql` and `)} order by a.created_at desc limit 100`) as unknown as { id: string; action: string; target_kind: string; target_id: string; data: Record<string, unknown>; created_at: string; actor_id: string | null; actor: string; role: string | null }[];
  return rows.map((r) => ({ id: r.id, action: r.action, targetKind: r.target_kind, targetId: r.target_id, data: r.data, at: new Date(r.created_at).toISOString(), actor: r.role === 'staff' ? `${r.actor} (staff)` : r.actor }));
}

/** 지금 정지된 계정인지 (로그인 · 이의 제기 화면) */
export async function suspensionOf(userId: string): Promise<{ until: string; reason: string; message: string } | null> {
  const [u] = await db.select({ until: users.suspendedUntil, s: users.suspension }).from(users).where(and(eq(users.id, userId), isNull(users.deletedAt)));
  if (!u?.until || u.until <= new Date()) return null;
  return { until: u.until.toISOString(), reason: reasonLabel(u.s?.reason ?? 'other'), message: u.s?.message ?? '' };
}

/** 숨겨진 내 것을 열었을 때 보여 줄 안내 (주인에게만): 사유 · 메시지 · 이의 제기 상태 */
export async function hiddenNotice(kind: Exclude<ModKind, 'user'>, id: string, viewerId: string | null | undefined): Promise<{ reason: string; message: string; appeal: 'open' | 'accepted' | 'rejected' | null } | null> {
  if (!viewerId) return null;
  const t = await targetInfo(kind, id);
  if (t.ownerId !== viewerId || !t.hiddenAt || !t.moderation) return null;
  const [a] = await db.select({ status: appeals.status }).from(appeals).where(and(eq(appeals.targetKind, kind), eq(appeals.targetId, id), eq(appeals.decisionAt, new Date(t.moderation.at))));
  return { reason: reasonLabel(t.moderation.reason), message: t.moderation.message, appeal: a?.status ?? null };
}
