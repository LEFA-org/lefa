import { eq, sql, type SQL } from 'drizzle-orm';
import { sceneHref } from '../story-config';
import { notifications, users, type FoundingNotice, type GuideNotice } from '@lefa/db';
import { db } from '../db';
import { hiddenKinds, resolvePrefs, type ResolvedPrefs } from '../notify-prefs';
import { readText } from '../storage';
import type { CreatorRef } from '../view';
import { partsVisible } from './revisions';
import { liveCover } from '../published-media';
import { reportKindLabel } from '../guide/kinds';
import { creatorJson, toCreator } from './shared';
import { projectListedFor, projectPublished, projectVisible } from '../visibility';
import { FOUNDING_LINE } from '../founding-notice';

export async function prefsOf(userId: string): Promise<ResolvedPrefs> {
  const [u] = await db.select({ p: users.notificationPrefs }).from(users).where(eq(users.id, userId));
  return resolvePrefs(u?.p);
}

/** 알림 설정이 앱 안에서 감추는 것 (꺼 둔 종류 · 질문 아닌 핀 · 공개 안 한 프로젝트의 핀) — 별칭 n */
function visibleTo(userId: string, p: ResolvedPrefs): SQL {
  const hidden = hiddenKinds(p);
  return sql`n.user_id = ${userId}
    ${hidden.length ? sql`and n.kind::text not in (${sql.join(hidden.map((k) => sql`${k}`), sql`, `)})` : sql``}
    ${p.onlyQuestions ? sql`and not (n.kind = 'annotation' and position('?' in coalesce(n.data->>'excerpt', '')) = 0)` : sql``}
    ${p.pinsPublishedOnly ? sql`and not (n.kind = 'annotation' and coalesce(case n.target_kind
      when 'project' then (select not ${projectPublished('npr')} from projects npr where npr.id = n.target_id)
      when 'post' then (select visibility::text <> 'public' from posts where id = n.target_id) end, false))` : sql``}`;
}

export async function unreadCount(userId: string): Promise<number> {
  const p = await prefsOf(userId);
  const [r] = await db.execute(sql`select count(*)::int as n from notifications n where ${visibleTo(userId, p)} and n.read_at is null`) as unknown as { n: number }[];
  return r?.n ?? 0;
}

/** 화면 위 탭: 전체 · 3D 댓글 · 댓글 · 팔로우 */
export type NotificationCategory = '3d' | 'comments' | 'follows' | 'other';
const CATEGORY: Record<string, NotificationCategory> = { annotation: '3d', resolved: '3d', comment: 'comments', reply: 'comments', follow: 'follows' };

export type NotificationMeta = {
  listName?: string; totalKrw?: number; options?: number;
  jobTitle?: string; projects?: number; posts?: number; failed?: number; publicPosts?: number;
  action?: string; kind?: string; title?: string; reason?: string; message?: string; until?: string;
  reportKind?: string; feedbackStatus?: string; revision?: number | null; step?: number | null; pdfPage?: number | null; excerpt?: string;
};
export type NotificationItem = {
  id: string; ids: string[]; kind: string; category: NotificationCategory; actor: CreatorRef | null; others: number; read: boolean; createdAt: string;
  /** 대상이 지워졌거나 볼 수 없으면 null — 화면은 Dismiss만 보인다 */
  href: string | null; unavailable: boolean;
  verb: string; subject: string | null; excerpt: string | null; thumb: string | null;
  pin: number | null; part: string | null; version: number | null;
  /** 팔로우 알림: 아직 맞팔로우하지 않았으면 Follow back */
  followBack: boolean;
  /** 줄 오른쪽의 바로가기 (가져오기: View drafts · Retry) */
  action: { label: string; href: string } | null;
  /** @deprecated 예전 화면 호환 — verb + subject */
  text: string;
  /** Lefa가 쓴 말 (Founding 결정 · 혜택 거둠) — 그대로 보인다 */
  note?: string | null;
  /** 화면이 그 언어의 문장을 다시 만드는 값 (web lib/notification-text) — subject · excerpt의 영어는 이 값으로 만든 것 */
  meta?: NotificationMeta;
  /** 한 줄로 묶을 때의 키 (댓글 좋아요는 댓글마다) */
  groupKey?: string;
};

// 설명서 신고 · 완성 기록 알림 (guide): 어디가 문제인지 · 처리 결과
const GUIDE_UPDATE_VERB: Record<string, string> = { acknowledged: 'acknowledged your report on', fixed: 'fixed the problem you reported in', declined: 'declined your report on', open: 'reopened your report on' };
const guideWhere = (g: { revision?: number | null; step?: number | null; pdfPage?: number | null } | undefined) => [g?.revision && `v${g.revision}`, g?.step && `step ${g.step}`, g?.pdfPage && `PDF page ${g.pdfPage}`].filter(Boolean).join(' · ');
const VERB: Record<string, string> = {
  instructions_report: 'reported a problem in the instructions of', instructions_report_update: 'updated your report on', build_record: 'shared a build of',
  like: 'liked your post', comment: 'commented on', reply: 'replied in your thread on', annotation: 'pinned a comment on', resolved: 'marked your comment as resolved on',
  follow: 'started following you', project_update: 'was updated', quote_ready: 'sent your parts quote for', quote_rejected: 'couldn’t quote your parts for',
  import_done: 'finished your import', import_failed: 'couldn’t finish your import',
  comment_like: 'liked your comment on',
};

// 운영 조치 알림 (13-04): Lefa가 보낸다. 끌 수 없다
const MOD_VERB: Record<string, string> = { hidden: 'Lefa hid your', restored: 'Lefa restored your', suspended: 'Lefa suspended your account', unsuspended: 'Your account is active again', appeal_rejected: 'Lefa kept its decision on your' };

// 패키지의 부품 이름 (부품 칩) — 패키지는 바뀌지 않으니 프로세스 안에 조금 둔다
const partNames = new Map<string, Map<string, string>>();
async function partName(packageKey: string, instanceId: string): Promise<string | null> {
  let m = partNames.get(packageKey);
  if (!m) {
    try {
      const f = JSON.parse(await readText(`${packageKey}/parts.json`)) as { parts: Record<string, { name: string }>; colors: { code: number; name: string }[]; instances: { id: string; part: string; color: number }[] };
      const color = new Map(f.colors.map((c) => [c.code, c.name]));
      m = new Map(f.instances.map((i) => [String(i.id), [f.parts[i.part]?.name, color.get(i.color)].filter(Boolean).join(' · ')]));
    } catch { m = new Map(); }
    if (partNames.size > 50) partNames.delete(partNames.keys().next().value!);
    partNames.set(packageKey, m);
  }
  return m.get(instanceId) || null;
}

type Raw = Record<string, unknown> & { data: { feedbackId?: string; feedbackStatus?: string; supportId?: string; moderation?: { action: string; kind: string; title: string; reason?: string; message?: string; until?: string }; commentId?: string; pin?: number; revisionId?: string; excerpt?: string; quoteId?: string; listId?: string; listName?: string; totalKrw?: number; options?: number; jobId?: string; jobTitle?: string; projects?: number; posts?: number; failed?: number; publicPosts?: number; guide?: GuideNotice; founding?: FoundingNotice } };

export async function notificationList(userId: string, limit = 80): Promise<NotificationItem[]> {
  const p = await prefsOf(userId);
  const rows = await db.execute(sql`
    select n.id, n.kind, n.read_at, n.created_at, n.target_kind, n.target_id, n.data, n.actor_id, ${creatorJson(sql`n.actor_id`)} as actor,
      -- 작품 제목 · 표지는 지금 볼 수 있는 사람에게만 (비공개 · 초안 · 숨김으로 바뀐 뒤 남의 알림에 남지 않게)
      case n.target_kind when 'post' then (select coalesce(pr.title, 'your post') from posts po left join projects pr on pr.id = po.project_id and ${projectListedFor(userId)} where po.id = n.target_id)
        when 'project' then (select pr.title from projects pr where pr.id = n.target_id and ${projectVisible(userId)}) end as title,
      case n.target_kind when 'post' then (select left(split_part(body, E'\n', 1), 120) from posts where id = n.target_id) end as post_line,
      case n.target_kind when 'post' then exists (select 1 from posts where id = n.target_id)
        when 'project' then exists (select 1 from projects where id = n.target_id) else true end
        and (n.data->>'commentId' is null or exists (select 1 from comments c where c.id = (n.data->>'commentId')::uuid and c.deleted_at is null)) as available,
        (select jsonb_build_object('blockId', c.story_block_id, 'pointId', c.point_id) from comments c where c.id = (n.data->>'commentId')::uuid and c.story_block_id is not null) as scene,
      case n.target_kind when 'post' then (select m.storage_key from post_media pm join media m on m.id = pm.media_id where pm.post_id = n.target_id order by pm.position limit 1)
        when 'project' then (select m.storage_key from projects pr join media m on m.id = ${liveCover()} where pr.id = n.target_id and ${projectVisible(userId)}) end as thumb,
      (select jsonb_build_object('partId', u64_text(a.part_id), 'revisionId', r.id, 'packageKey', r.package_key) from annotations a join revisions r on r.id = a.revision_id
        where a.comment_id = (n.data->>'commentId')::uuid) as anchor,
      (select number from revisions where id = (n.data->>'revisionId')::uuid) as version,
      n.kind = 'follow' and n.actor_id is not null and not exists (select 1 from follows f where f.follower_id = ${userId} and f.followee_id = n.actor_id) as follow_back
    from notifications n where ${visibleTo(userId, p)} order by n.created_at desc limit ${limit}`) as unknown as Raw[];

  // 부품 목록을 숨긴 작품의 부품 이름은 주인의 알림에만 (남의 작품에 단 핀의 답글 · 해결 알림도 있다)
  type Anchor = { partId: string | null; revisionId: string; packageKey: string | null } | null;
  const named = await partsVisible(userId, rows.flatMap((r) => ((r.anchor as Anchor)?.partId ? [(r.anchor as Anchor)!.revisionId] : [])));
  const items = await Promise.all(rows.map(async (r): Promise<NotificationItem> => {
    const data = r.data;
    const kind = r.kind as string;
    const base = { id: r.id as string, ids: [r.id as string], kind, category: CATEGORY[kind] ?? 'other', others: 0, read: !!r.read_at, createdAt: new Date(r.created_at as string).toISOString() };
    // 견적 알림: Lefa가 보낸다(actor 없음). 누르면 그 Wanted List의 Get parts 화면
    if (kind === 'quote_ready' || kind === 'quote_rejected') {
      const total = kind === 'quote_ready' && data.totalKrw ? ` · ${data.options && data.options > 1 ? `${data.options} options from ` : ''}₩${data.totalKrw.toLocaleString('en')}` : '';
      const subject = `${data.listName ?? 'your Wanted List'}${total}`;
      return { ...base, actor: null, href: data.listId ? `/get-parts/${data.listId}` : '/orders', unavailable: false, verb: VERB[kind]!, subject, excerpt: data.excerpt ?? null, thumb: null,
        pin: null, part: null, version: null, followBack: false, action: null, text: `${VERB[kind]} ${subject}`, meta: { listName: data.listName, totalKrw: kind === 'quote_ready' ? data.totalKrw : undefined, options: data.options } };
    }
    // 가져오기 알림 (Studio › Import): Lefa가 보낸다. 끝났으면 결과 화면, 실패가 있으면 작업 상세(다시 시도)
    if (kind === 'import_done' || kind === 'import_failed') {
      const failed = data.failed ?? 0;
      const subject = `“${data.jobTitle ?? 'Import'}”`;
      const made = [data.projects ? `${data.projects} project ${data.projects === 1 ? 'draft' : 'drafts'}` : null, data.posts ? `${data.posts} ${data.posts === 1 ? 'post' : 'posts'}${data.publicPosts ? ' published' : ''}` : null].filter(Boolean).join(' · ');
      const excerpt = kind === 'import_failed' ? `${failed || 'Some'} couldn’t be created` : [made, failed ? `${failed} couldn’t be created` : data.publicPosts ? 'your posts are public now — your projects are still drafts' : 'review and publish them in Studio'].filter(Boolean).join(' — ');
      const detail = data.jobId ? `/studio/import/history/${data.jobId}` : '/studio/import/history';
      const href = kind === 'import_done' && !failed && data.jobId ? `/studio/import/${data.jobId}/complete` : detail;
      const action = kind === 'import_failed' || failed ? { label: 'Retry', href: detail } : { label: 'View drafts', href: '/studio/projects?status=draft' };
      return { ...base, actor: null, href, unavailable: false, verb: VERB[kind]!, subject, excerpt, thumb: null, pin: null, part: null, version: null, followBack: false, action, text: `${VERB[kind]} ${subject}`, meta: { jobTitle: data.jobTitle, projects: data.projects, posts: data.posts, failed: data.failed, publicPosts: data.publicPosts } };
    }
    // 피드백 답변 · 상태 변경: Lefa가 보낸다
    if (kind === 'feedback') {
      const verb = data.feedbackStatus ? 'Your feedback status changed' : 'Lefa replied to your feedback';
      return { ...base, category: 'other', actor: null, href: data.feedbackId ? `/feedback/${data.feedbackId}` : '/feedback', unavailable: false, verb, subject: null,
        excerpt: data.excerpt ?? null, thumb: null, pin: null, part: null, version: null, followBack: false, action: null, text: verb, meta: { feedbackStatus: data.feedbackStatus } };
    }
    if (kind === 'support') {
      return { ...base, category: 'other', actor: null, href: data.supportId ? `/settings/help/${data.supportId}` : '/settings/help', unavailable: false, verb: 'Lefa replied to your request', subject: null,
        excerpt: data.excerpt ?? null, thumb: null, pin: null, part: null, version: null, followBack: false, action: null, text: 'Lefa replied to your request' };
    }
    // Founding 신청 결과 · 혜택 (S2 · FND-02 · 04): Lefa가 보낸다. 누가 정했는지는 보이지 않는다
    if (kind === 'founding' && data.founding) {
      const [verb, line, href] = FOUNDING_LINE[data.founding.action] ?? FOUNDING_LINE.received;
      return { ...base, category: 'other', actor: null, href, unavailable: false, verb, subject: null, excerpt: line, note: data.founding.message ?? null, thumb: null, pin: null, part: null, version: null, followBack: false, action: null, text: verb };
    }
    if (kind === 'moderation' && data.moderation) {
      const m = data.moderation;
      const what = m.kind === 'user' ? null : `${m.kind} “${m.title}”`;
      const subject = m.action === 'suspended' || m.action === 'unsuspended' ? null : what;
      const until = m.until ? ` until ${new Date(m.until).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` : '';
      const excerpt = m.action === 'hidden' || m.action === 'suspended' ? [m.reason && `${m.reason}${until}`, m.message && `“${m.message}”`, m.action === 'hidden' ? 'Open it to appeal' : null].filter(Boolean).join(' · ')
        : m.action === 'restored' ? 'It’s visible again' : m.action === 'appeal_rejected' ? 'Your appeal was reviewed; it stays hidden' : null;
      const href = r.target_kind === 'post' ? `/posts/${r.target_id}` : r.target_kind === 'project' ? `/projects/${r.target_id}` : null;
      const verb = MOD_VERB[m.action] ?? 'Lefa updated your';
      return { ...base, category: 'other', actor: null, href, unavailable: false, verb, subject, excerpt, thumb: null, pin: null, part: null, version: null, followBack: false, action: null, text: subject ? `${verb} ${subject}` : verb,
        meta: { action: m.action, kind: m.kind, title: subject ? m.title : undefined, reason: m.reason, message: m.message, until: m.until } };
    }
    const actor = r.actor ? toCreator(r.actor as Parameters<typeof toCreator>[0]) : null;
    const title = r.title as string | null;
    let href: string | null = actor?.handle ? `/@${actor.handle}` : null;
    if (r.target_kind === 'post') href = `/posts/${r.target_id}${data.pin ? `?mode=3d&pin=${data.pin}` : data.commentId ? `#c-${data.commentId}` : ''}`;
    if (r.target_kind === 'project' && kind === 'instructions_report') href = `/studio/instruction-reports?r=${data.guide?.reportId ?? ''}`;
    else if (r.target_kind === 'project' && kind === 'instructions_report_update') href = `/projects/${r.target_id}?tab=instructions${data.guide?.revision ? `&v=${data.guide.revision}` : ''}`;
    else if (r.target_kind === 'project' && kind === 'build_record') href = `/projects/${r.target_id}?tab=builds`;
    else if (r.target_kind === 'project' && r.scene) { const at = r.scene as { blockId: string; pointId: string }; href = `${sceneHref(r.target_id as string, at.blockId, at.pointId)}#c-${data.commentId}`; }
    else if (r.target_kind === 'project') href = `/projects/${r.target_id}${data.pin ? `?tab=3d&pin=${data.pin}` : kind === 'project_update' ? '?tab=3d' : data.commentId ? `?tab=3d#c-${data.commentId}` : ''}`;
    const unavailable = !r.available;
    const anchor = r.anchor as Anchor;
    const part = anchor?.partId && anchor.packageKey && named.has(anchor.revisionId) ? await partName(anchor.packageKey, anchor.partId) : null;
    // 좋아요는 게시물 첫 줄을, 나머지는 받은 글을 아래에 보인다
    const guide = kind === 'instructions_report' || kind === 'instructions_report_update'
      ? [data.guide?.reportKind && reportKindLabel(data.guide.reportKind), guideWhere(data.guide), data.excerpt && `“${data.excerpt}”`].filter(Boolean).join(' · ') || null : null;
    const excerpt = guide ?? (kind === 'like' ? (r.post_line as string | null) || null : kind === 'project_update' ? null : data.excerpt ?? null);
    const groupKey = kind === 'comment_like' && data.commentId ? `comment_like:${data.commentId}` : undefined;
    const subject = kind === 'follow' || kind === 'like' ? null : title ?? (r.target_kind === 'post' ? 'your post' : 'a private work');
    const verb = kind === 'instructions_report_update' ? GUIDE_UPDATE_VERB[data.guide?.status ?? ''] ?? VERB[kind]! : VERB[kind] ?? 'updated';
    return {
      ...base, actor, href: unavailable ? null : href, unavailable, verb, subject, excerpt, thumb: r.thumb ? `/files/${r.thumb}` : null,
      pin: data.pin ?? null, part, version: (r.version as number | null) ?? null, followBack: !!r.follow_back, action: null,
      text: subject ? `${verb} ${subject}` : verb, groupKey,
      meta: guide ? { reportKind: data.guide?.reportKind && reportKindLabel(data.guide.reportKind), revision: data.guide?.revision, step: data.guide?.step, pdfPage: data.guide?.pdfPage, excerpt: data.excerpt } : undefined,
    };
  }));
  return group(items, p.groupPins);
}

/** 같은 게시물의 좋아요(설정하면 같은 대상의 핀도)는 한 줄로: “castlefan and 23 others liked your post” */
function group(items: NotificationItem[], groupPins: boolean): NotificationItem[] {
  const out: NotificationItem[] = [];
  const lead = new Map<string, NotificationItem>();
  const actors = new Map<string, Set<string | undefined>>();
  for (const n of items) {
    const groupable = !n.unavailable && (n.kind === 'like' || n.kind === 'comment_like' || (groupPins && n.kind === 'annotation'));
    const key = groupable ? n.groupKey ?? `${n.kind}:${n.href?.split('?')[0]}` : null;
    const first = key ? lead.get(key) : undefined;
    if (first) {
      first.ids.push(n.id);
      const seen = actors.get(key!)!;
      if (!seen.has(n.actor?.id)) { seen.add(n.actor?.id); first.others++; }
      first.read = first.read && n.read;
      if (n.kind === 'annotation') { first.pin = null; first.part = null; first.verb = 'pinned comments on'; }
      continue;
    }
    if (key) { lead.set(key, n); actors.set(key, new Set([n.actor?.id])); }
    out.push(n);
  }
  return out;
}

/** 읽음 처리 — 이 사람의 알림만 */
export async function markRead(userId: string, ids: string[] | 'all'): Promise<void> {
  await db.update(notifications).set({ readAt: new Date() }).where(sql`${notifications.userId} = ${userId} and ${notifications.readAt} is null
    ${ids === 'all' ? sql`` : sql`and ${notifications.id} in (${sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `)})`}`);
}
