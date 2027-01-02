// Ops 새 화면(Today · Inbox · Testers)이 읽는 값. 전부 읽기 전용이고 권한 확인은 부르는 쪽(loader의 requireStaff)이 한다.
// Inbox에는 메일 주소를 싣지 않는다. Testers는 운영자 화면이라 초대받은 메일을 보인다 (Ops › Access와 같다)
import { sql, type SQL } from 'drizzle-orm';
import { phaseEntries, sendState } from './campaign';
import { cbtApplyOn } from './cbt-config';
import { db } from './db';
import { phase } from './service-phase';
import { studioWork } from './visibility';

/** 날짜 열은 raw 질의에서 문자열로 오므로 times에 적은 열만 Date로 (없으면 null 그대로) */
const q = async <T>(s: SQL, times: string[] = []) => {
  const rows = (await db.execute(s)) as unknown as Record<string, unknown>[];
  for (const r of rows) for (const k of times) if (typeof r[k] === 'string') r[k] = new Date(r[k] as string);
  return rows as unknown as T[];
};
const isUuid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
/** 검색어: 길이를 줄이고 LIKE의 와일드카드는 글자로 */
const like = (text: string | undefined) => { const t = (text ?? '').trim().slice(0, 100).replace(/[\\%_]/g, (c) => `\\${c}`); return t ? `%${t}%` : null; };
const WEEK = sql`now() - interval '7 days'`;

/** 올린 버전(revision) 하나의 상태. 더 새 버전이 ready면 superseded (이미 해결된 것) */
const revisionState = sql`case
  when exists (select 1 from revisions n where n.project_id = r.project_id and n.number > r.number and n.status = 'ready') then 'superseded'
  when r.status = 'failed' then 'failed'
  when r.status in ('uploaded', 'converting') then 'processing'
  when coalesce((r.unmatched->>'undrawn')::int, 0) > 0 then 'parts_missing'
  else 'ready' end`;
export type UploadState = 'ready' | 'processing' | 'failed' | 'parts_missing' | 'superseded';
export type UploadRow = { id: string; projectId: string; work: string; number: number; state: UploadState; parts: number | null; missing: number; missingKinds: number; failure: { step: string; message: string } | null; at: Date; ownerId: string; handle: string | null; name: string };
const uploadColumns = sql`r.id, r.project_id as "projectId", pr.title as work, r.number, ${revisionState} as state, r.part_count as parts,
  coalesce((r.unmatched->>'undrawn')::int, 0)::int as missing, coalesce(jsonb_array_length(r.unmatched->'skipped'), 0)::int as "missingKinds",
  case when r.failure is null then null else jsonb_build_object('step', r.failure->>'step', 'message', left(r.failure->>'message', 300)) end as failure,
  r.created_at as at, pr.owner_id as "ownerId", p.handle, p.display_name as name`;
const uploadFrom = sql`from revisions r join projects pr on pr.id = r.project_id join profiles p on p.user_id = pr.owner_id`;
/** 참여 중인 테스터(활성 권한이 계정에 이어진 사람) */
const testerIds = sql`(select user_id from cbt_access where status = 'active' and user_id is not null)`;

// ── 메시지 (문의 + 피드백)
export const INBOX_KINDS = ['all', 'support', 'feedback'] as const;
export const INBOX_TABS = ['needs', 'waiting', 'done', 'all'] as const;
export type InboxKind = (typeof INBOX_KINDS)[number];
export type InboxTab = (typeof INBOX_TABS)[number];
export type InboxState = 'reply_owed' | 'untriaged' | 'new_reply' | 'waiting' | 'in_progress' | 'done';
export type InboxRow = { kind: 'support' | 'feedback'; id: string; title: string; snippet: string; detail: string; state: InboxState; needsYou: boolean; newReply: boolean; priority: string | null; at: Date; createdAt: Date; userId: string | null; handle: string | null; name: string | null };

/** 문의와 피드백을 한 모양으로. needs = Lefa가 할 차례(답장 · 분류 · 새 답), waiting = 문의한 사람 차례이거나 처리 중, done = 끝 */
const inboxSource = sql`(
  select 'support' as kind, r.id, r.user_id, r.subject as title, r.topic as detail, null::text as priority,
    coalesce((select left(m.body, 160) from support_messages m where m.request_id = r.id order by m.created_at desc limit 1), '') as snippet,
    case r.status when 'open' then 'reply_owed' when 'waiting' then 'waiting' else 'done' end as state,
    (r.status = 'open') as needs, (r.status = 'waiting') as waits, false as new_reply, r.updated_at as at, r.created_at
  from support_requests r
  union all
  select 'feedback', f.id, f.user_id, f.title, f.type || ' · ' || f.category, f.priority, left(f.description, 160),
    case when f.status = 'received' then 'untriaged' when f.status in ('reviewing', 'in_progress') then (case when nr.yes then 'new_reply' else 'in_progress' end) else 'done' end,
    (f.status = 'received' or (f.status in ('reviewing', 'in_progress') and nr.yes)),
    (f.status in ('reviewing', 'in_progress') and not nr.yes),
    (f.status in ('received', 'reviewing', 'in_progress') and nr.yes), f.updated_at, f.created_at
  from feedbacks f, lateral (select f.last_actor = 'user' and exists (select 1 from feedback_comments c where c.feedback_id = f.id and not c.staff and not c.is_internal) as yes) nr
) i`;

export async function inboxRows(o: { kind?: string; tab?: string; q?: string; userId?: string; limit?: number }) {
  const kind = INBOX_KINDS.find((k) => k === o.kind) ?? 'all';
  const tab = INBOX_TABS.find((t) => t === o.tab) ?? 'needs';
  const term = like(o.q);
  const scope = o.userId ? sql`i.user_id = ${o.userId}` : sql`true`;
  const search = term ? sql`(i.title ilike ${term} or i.snippet ilike ${term} or p.handle ilike ${term} or p.display_name ilike ${term})` : sql`true`;
  const byKind = kind === 'all' ? sql`true` : sql`i.kind = ${kind}`;
  const byTab = tab === 'all' ? sql`true` : tab === 'needs' ? sql`i.needs` : tab === 'waiting' ? sql`i.waits` : sql`i.state = 'done'`;
  const from = sql`from ${inboxSource} left join profiles p on p.user_id = i.user_id`;
  const rows = await q<InboxRow>(sql`select i.kind, i.id, i.title, i.snippet, i.detail, i.state, i.needs as "needsYou", i.new_reply as "newReply", i.priority, i.at, i.created_at as "createdAt",
      i.user_id as "userId", p.handle, p.display_name as name ${from} where ${scope} and ${search} and ${byKind} and ${byTab} order by i.at desc limit ${o.limit ?? 100}`, ['at', 'createdAt']);
  // 칸마다 세는 수: 종류 수는 탭과 무관하게, 탭 수는 종류와 무관하게 (검색 · 사람은 둘 다 적용)
  const [c] = await q<{ total: number; support: number; feedback: number; needs: number; waiting: number; done: number }>(sql`select count(*)::int as total,
      count(*) filter (where i.kind = 'support')::int as support, count(*) filter (where i.kind = 'feedback')::int as feedback,
      count(*) filter (where i.needs)::int as needs, count(*) filter (where i.waits)::int as waiting, count(*) filter (where i.state = 'done')::int as done ${from} where ${scope} and ${search}`);
  return { kind, tab, q: o.q ?? '', rows, counts: { kind: { all: c!.total, support: c!.support, feedback: c!.feedback }, tab: { needs: c!.needs, waiting: c!.waiting, done: c!.done, all: c!.total } } };
}

// ── Today
type Item = { key: string; count: number; oldest: Date | null; [extra: string]: unknown };

/** 처리할 일 항목별 개수와 가장 오래된 시각. 0인 항목도 싣는다 (화면이 "Nothing waiting"을 보인다) */
async function needs(): Promise<Item[]> {
  const [r] = await q<Record<string, number | Date | null>>(sql`select
    (select count(*) from cbt_access where status = 'active' and user_id is null)::int as invites, (select min(granted_at) from cbt_access where status = 'active' and user_id is null) as invites_at,
    (select count(*) from support_requests where status = 'open')::int as support, (select min(updated_at) from support_requests where status = 'open') as support_at,
    (select count(*) from feedbacks where status = 'received')::int as fb, (select min(created_at) from feedbacks where status = 'received') as fb_at,
    (select count(*) from feedbacks f where f.status = 'received' and f.last_actor = 'user' and exists (select 1 from feedback_comments c where c.feedback_id = f.id and not c.staff and not c.is_internal))::int as fb_reply,
    (select count(*) from reports where status = 'open')::int as reports, (select min(created_at) from reports where status = 'open') as reports_at,
    (select count(*) from appeals where status = 'open')::int as appeals, (select min(created_at) from appeals where status = 'open') as appeals_at,
    (select count(*) from publications where status = 'pending')::int as pubs, (select min(submitted_at) from publications where status = 'pending') as pubs_at,
    (select count(*) from creator_applications where status = 'received')::int as founding, (select min(created_at) from creator_applications where status = 'received') as founding_at,
    (select count(*) from mail_deliveries where status in ('failed', 'unknown'))::int as mail, (select min(attempted_at) from mail_deliveries where status in ('failed', 'unknown')) as mail_at,
    (select count(*) from cbt_applications where status = 'pending' and expires_at > now())::int as apps, (select min(created_at) from cbt_applications where status = 'pending' and expires_at > now()) as apps_at`,
    ['invites_at', 'support_at', 'fb_at', 'reports_at', 'appeals_at', 'pubs_at', 'founding_at', 'mail_at', 'apps_at']);
  const n = (k: string) => Number(r![k] ?? 0);
  const at = (k: string) => (r![k] as Date | null) ?? null;
  const oldest = (...ks: string[]) => ks.map(at).filter((d): d is Date => !!d).sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
  return [
    { key: 'cbt_applications', count: n('apps'), oldest: at('apps_at') },
    { key: 'invites', count: n('invites'), oldest: at('invites_at') },
    { key: 'support', count: n('support'), oldest: at('support_at') },
    { key: 'feedback', count: n('fb'), oldest: at('fb_at'), withNewReply: n('fb_reply') },
    { key: 'reports', count: n('reports') + n('appeals'), oldest: oldest('reports_at', 'appeals_at'), reports: n('reports'), appeals: n('appeals') },
    { key: 'publication', count: n('pubs'), oldest: at('pubs_at') },
    { key: 'founding', count: n('founding'), oldest: at('founding_at') },
    { key: 'mail_failed', count: n('mail'), oldest: at('mail_at') },
  ];
}

/** 사이드바 숫자: 테스터 중 가입 안 한 초대 · 할 일이 있는 메시지 · 공개 검토 · 신고 · CBT 신청 */
export async function opsBadges() {
  const [b] = await q<{ invited: number; inbox: number; publication: number; reports: number; applications: number }>(sql`select
    (select count(*) from cbt_access where status = 'active' and user_id is null)::int as invited,
    (select count(*) from support_requests where status = 'open')::int + (select count(*) from feedbacks where status = 'received')::int as inbox,
    (select count(*) from publications where status = 'pending')::int as publication,
    (select count(*) from reports where status = 'open')::int + (select count(*) from appeals where status = 'open')::int as reports,
    (select count(*) from cbt_applications where status = 'pending' and expires_at > now())::int as applications`);
  return b!;
}

export async function today() {
  const items = await needs();
  const [t] = await q<{ applied: number; approved: number; signedIn: number; invited: number; total: number; ready: number; failed: number; missing: number; processing: number; superseded: number }>(sql`select
    (select count(*) from cbt_applications where status = 'pending' and expires_at > now())::int as applied,
    (select count(*) from cbt_access where status = 'active' and user_id is not null)::int as approved,
    (select count(*) from cbt_access a where a.status = 'active' and a.user_id is not null and exists (select 1 from sessions s where s.user_id = a.user_id and s.created_at >= a.granted_at))::int as "signedIn",
    (select count(*) from cbt_access where status = 'active' and user_id is null)::int as invited,
    count(*)::int as total, count(*) filter (where st = 'ready')::int as ready, count(*) filter (where st = 'failed')::int as failed,
    count(*) filter (where st = 'parts_missing')::int as missing, count(*) filter (where st = 'processing')::int as processing, count(*) filter (where st = 'superseded')::int as superseded
    from (select ${revisionState} as st ${uploadFrom} where r.created_at >= ${WEEK} and pr.owner_id in ${testerIds}) x`);
  const problems = await q<UploadRow>(sql`select ${uploadColumns} ${uploadFrom}
    where r.created_at >= ${WEEK} and pr.owner_id in ${testerIds} and (${revisionState}) in ('failed', 'parts_missing') order by r.created_at desc limit 20`, ['at']);
  const { latest } = await phaseEntries();
  const [camp] = await q<{ status: string }>(sql`select status from mail_campaigns where kind = 'obt_open'`);
  return {
    phase: phase(), phaseSince: latest?.observedAt ?? null, campaign: camp?.status ?? null, mailState: await sendState(),
    applyOn: cbtApplyOn(),
    needs: { total: items.reduce((s, i) => s + i.count, 0), items },
    testers: { applied: t!.applied, approved: t!.approved, signedInSince: t!.signedIn, invited: t!.invited, uploads7d: { total: t!.total, ready: t!.ready, processing: t!.processing, superseded: t!.superseded, failed: t!.failed, partsMissing: t!.missing } },
    uploadProblems: problems,
    latestInbox: (await inboxRows({ tab: 'all', limit: 5 })).rows,
    badges: await opsBadges(),
  };
}

// ── Testers
export const TESTER_FILTERS = ['all', 'approved', 'invited', 'revoked'] as const;
export type TesterFilter = (typeof TESTER_FILTERS)[number];
export type TesterRow = { accessId: string; state: 'approved' | 'invited' | 'revoked'; userId: string | null; handle: string | null; name: string | null; email: string | null; works: number; joinedAt: Date | null; grantedAt: Date; revokedAt: Date | null; uploadProblem: boolean; needsReply: boolean };

const accessState = sql`case when a.status = 'revoked' then 'revoked' when a.user_id is null then 'invited' else 'approved' end`;
const accessFrom = sql`from cbt_access a left join users u on u.id = a.user_id left join profiles p on p.user_id = a.user_id`;

export async function testerRows(filter: string | undefined, text: string | undefined) {
  const f = TESTER_FILTERS.find((x) => x === filter) ?? 'all';
  const term = like(text);
  const search = term ? sql`(p.handle ilike ${term} or p.display_name ilike ${term} or coalesce(u.email, a.email_key) ilike ${term})` : sql`true`;
  const rows = await q<TesterRow>(sql`select a.id as "accessId", ${accessState} as state, a.user_id as "userId", p.handle, p.display_name as name, coalesce(u.email, a.email_key) as email,
      (select count(*) from projects pr where pr.owner_id = a.user_id and ${studioWork('pr')})::int as works, u.created_at as "joinedAt", a.granted_at as "grantedAt", a.revoked_at as "revokedAt",
      exists (select 1 ${uploadFrom} where pr.owner_id = a.user_id and r.created_at >= ${WEEK} and (${revisionState}) in ('failed', 'parts_missing')) as "uploadProblem",
      (exists (select 1 from support_requests s where s.user_id = a.user_id and s.status = 'open') or exists (select 1 from feedbacks fb where fb.user_id = a.user_id and fb.status = 'received')) as "needsReply"
    ${accessFrom} where ${search} and (${f} = 'all' or ${accessState} = ${f})
    order by (a.status = 'revoked'), a.granted_at desc limit 500`, ['joinedAt', 'grantedAt', 'revokedAt']);
  const [c] = await q<{ all: number; approved: number; invited: number; revoked: number }>(sql`select count(*)::int as "all", count(*) filter (where ${accessState} = 'approved')::int as approved,
      count(*) filter (where ${accessState} = 'invited')::int as invited, count(*) filter (where ${accessState} = 'revoked')::int as revoked ${accessFrom} where ${search}`);
  return { filter: f, q: text ?? '', rows, counts: c!, badges: await opsBadges() };
}

/** 테스터 한 사람 (권한 줄 id로). 초대만 받은 사람은 요약 없이 머리와 이력만 */
export async function testerSummary(accessId: unknown) {
  if (!isUuid(accessId)) return null;
  const [a] = await q<{ accessId: string; state: 'approved' | 'invited' | 'revoked'; userId: string | null; handle: string | null; name: string | null; email: string | null; emailKey: string | null; note: string;
    grantedAt: Date; claimedAt: Date | null; revokedAt: Date | null; grantedBy: string | null; revokedBy: string | null; joinedAt: Date | null; latestSession: Date | null }>(sql`
    select a.id as "accessId", ${accessState} as state, a.user_id as "userId", p.handle, p.display_name as name, coalesce(u.email, a.email_key) as email, a.email_key as "emailKey", a.note,
      a.granted_at as "grantedAt", a.claimed_at as "claimedAt", a.revoked_at as "revokedAt", g.display_name as "grantedBy", rv.display_name as "revokedBy", u.created_at as "joinedAt",
      (select max(s.created_at) from sessions s where s.user_id = a.user_id) as "latestSession"
    ${accessFrom} left join profiles g on g.user_id = a.granted_by left join profiles rv on rv.user_id = a.revoked_by where a.id = ${accessId}`, ['grantedAt', 'claimedAt', 'revokedAt', 'joinedAt', 'latestSession']);
  if (!a) return null;
  const [app] = await q<{ createdAt: Date; decidedAt: Date | null; note: string | null }>(sql`select created_at as "createdAt", decided_at as "decidedAt", note from cbt_applications where access_id = ${accessId}`, ['createdAt', 'decidedAt']);
  const [revoke] = await q<{ reason: string | null }>(sql`select data->>'reason' as reason from audit_log where action = 'cbt_access.revoke' and target_id = ${accessId} order by created_at desc limit 1`);
  const wayIn = app ? 'application' : a.emailKey ? 'email_invite' : 'account_grant';
  const history = [
    ...(app ? [{ at: app.createdAt, kind: 'applied', by: null, note: null }] : []),
    { at: a.grantedAt, kind: a.userId || a.emailKey === null ? 'approved' : 'invited', by: a.grantedBy, note: a.note || null },
    ...(a.userId && a.joinedAt ? [{ at: a.claimedAt ?? a.joinedAt, kind: 'joined', by: null, note: null }] : []),
    ...(a.revokedAt ? [{ at: a.revokedAt, kind: 'revoked', by: a.revokedBy, note: revoke?.reason ?? null }] : []),
  ].sort((x, y) => x.at.getTime() - y.at.getTime());
  const head = { accessId: a.accessId, state: a.state, userId: a.userId, handle: a.handle, name: a.name, email: a.email, grantedAt: a.grantedAt, grantedBy: a.grantedBy, joinedAt: a.joinedAt, revokedAt: a.revokedAt, revokedBy: a.revokedBy,
    wayIn: wayIn as 'application' | 'email_invite' | 'account_grant', latestSession: a.latestSession, history };
  if (!a.userId) return { ...head, stats: null, uploads: [], messages: [] };
  const uid = a.userId;
  const [s] = await q<{ works: number; uploads: number; lastUpload: Date | null; failed: number; missing: number; mediaJobs: number; mediaFailed: number }>(sql`select
    (select count(*) from projects pr where pr.owner_id = ${uid} and ${studioWork('pr')})::int as works,
    count(*)::int as uploads, max(x.at) as "lastUpload", count(*) filter (where x.st = 'failed')::int as failed, count(*) filter (where x.st = 'parts_missing')::int as missing,
    (select count(*) from media_jobs where user_id = ${uid})::int as "mediaJobs", (select count(*) from media_jobs where user_id = ${uid} and status = 'failed')::int as "mediaFailed"
    from (select ${revisionState} as st, r.created_at as at ${uploadFrom} where pr.owner_id = ${uid}) x`, ['lastUpload']);
  const uploads = await q<UploadRow>(sql`select ${uploadColumns} ${uploadFrom} where pr.owner_id = ${uid} order by r.created_at desc limit 20`, ['at']);
  const inbox = await inboxRows({ tab: 'all', userId: uid, limit: 20 });
  return { ...head, stats: { works: s!.works, uploads: s!.uploads, lastUpload: s!.lastUpload, failed: s!.failed, partsMissing: s!.missing, mediaJobs: s!.mediaJobs, mediaJobsFailed: s!.mediaFailed,
    messages: inbox.counts.tab.all, needReply: inbox.counts.tab.needs }, uploads, messages: inbox.rows };
}

