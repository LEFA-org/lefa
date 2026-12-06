import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { apiTokens, media, profiles, users } from '@lefa/db';
import { requireViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { activeOrder } from '@api/lib/account-delete';
import { latestExport } from '@api/lib/data-export';
import { hasPassword } from '@api/lib/google';
import { profileLinksFrom } from '@api/lib/link-policy';
import { prefsOf } from '@api/lib/queries/notifications';
import { creatorJson, toCreator } from '@api/lib/queries/shared';
import { projectListed, studioWork } from '@api/lib/visibility';
import { accountRefusedSync } from '@api/lib/refused-syncs';
import { mediaUrl } from '@api/lib/storage';
import { myRequests, SUPPORT_TOPICS } from '@api/lib/support';
import { notFound } from '@api/request';
import { INTEREST_CATEGORIES } from '@api/lib/categories';
import { benefitsOf } from '@api/lib/entitlements';
import { USAGE_COUNTERS } from '@api/lib/entitlement-usage';
import { myApplication } from '@api/lib/founding';
import { myFeedback, sentToday } from '@api/lib/creator-feedback';
import type { LoadArgs } from '@api/wire';

const SECTIONS = ['profile', 'account', 'notifications', 'blocked', 'benefits', 'connections', 'help'] as const;

// 설정 한 칸에 필요한 것만
export async function load({ params, sp }: LoadArgs) {
  const section = SECTIONS.find((k) => k === params.section);
  if (!section) notFound();
  const v = await requireViewer(`/settings/${section}`);
  if (section === 'profile') {
    const [p] = await db.select().from(profiles).where(eq(profiles.userId, v.id));
    const ids = [p!.avatarMediaId, p!.coverMediaId].filter((x): x is string => !!x);
    const keys = new Map(ids.length ? (await db.select({ id: media.id, key: media.storageKey }).from(media).where(inArray(media.id, ids))).map((m) => [m.id, mediaUrl(m.key)]) : []);
    const img = (id: string | null) => (id ? keys.get(id) ?? null : null);
    // 프로필에 고정할 수 있는 것: 목록에 공개한 내 프로젝트 (링크 공개는 빠진다)
    const projects = await db.execute(sql`select pr.id, pr.title, (select m.storage_key from media m where m.id = pr.cover_media_id) as cover
      from projects pr where pr.owner_id = ${v.id} and ${projectListed()} order by coalesce(pr.published_at, pr.updated_at) desc limit 60`) as unknown as { id: string; title: string; cover: string | null }[];
    return {
      section, email: v.email,
      profile: { displayName: p!.displayName, handle: p!.handle, bio: p!.bio, location: p!.location, country: p!.country, links: profileLinksFrom(p!.links), avatarUrl: img(p!.avatarMediaId), coverUrl: img(p!.coverMediaId), featured: p!.featuredProjectIds },
      interests: p!.interests, categories: [...INTEREST_CATEGORIES],
      projects: projects.map((r) => ({ id: r.id, title: r.title, coverUrl: r.cover ? mediaUrl(r.cover) : null })),
    };
  }
  if (section === 'notifications') return { section, email: v.email, prefs: await prefsOf(v.id) };
  // 도움말 · 문의 (13-11)
  // 도움말 · 문의 (13-11) · Send feedback (S2 · FND11 ~ 13, ?tab=feedback)
  if (section === 'help') {
    const tab = sp.tab === 'feedback' ? 'feedback' as const : 'contact' as const;
    const works = tab === 'feedback' ? await db.execute(sql`select id, title from projects where owner_id = ${v.id} and status <> 'archived' and ${studioWork('projects')} order by updated_at desc limit 100`) as unknown as { id: string; title: string }[] : [];
    return {
      section, email: v.email, tab, requests: await myRequests(v.id), topics: SUPPORT_TOPICS.map(([value, label]) => ({ value, label })),
      feedback: tab === 'feedback' ? { list: await myFeedback(v.id), sentToday: await sentToday(v.id), works } : null,
    };
  }
  // 혜택 (S2 · FND09 · 10): Founding · 이번 달 쓴 양 · 무료 한도 · 기록
  if (section === 'benefits') {
    const [b, mine] = await Promise.all([benefitsOf(v.id, new Date(), USAGE_COUNTERS), myApplication(v.id)]);
    const app = mine.app ? { status: mine.app.status, sentAt: mine.app.sentAt, decidedAt: mine.app.decidedAt } : null;
    return { section, email: v.email, benefits: b, application: app };
  }
  if (section === 'blocked') {
    const blocked = await db.execute(sql`select b.blocked_id, b.created_at, ${creatorJson(sql`b.blocked_id`)} as who from blocks b where b.blocker_id = ${v.id} order by b.created_at desc`) as unknown as { blocked_id: string; created_at: string; who: Parameters<typeof toCreator>[0] | null }[];
    const reports = await db.execute(sql`select r.id, r.target_kind, r.target_id, r.reason, r.status, r.created_at,
        case r.target_kind
          when 'post' then (select left(split_part(body, E'\n', 1), 80) from posts where id = r.target_id)
          when 'project' then (select title from projects where id = r.target_id)
          when 'comment' then (select left(body, 80) from comments where id = r.target_id)
          when 'user' then (select coalesce('@' || handle, display_name) from profiles where user_id = r.target_id) end as label,
        case r.target_kind when 'user' then (select handle from profiles where user_id = r.target_id) end as handle
      from reports r where r.reporter_id = ${v.id} order by r.created_at desc limit 50`) as unknown as { id: string; target_kind: string; target_id: string; reason: string; status: 'open' | 'reviewed' | 'dismissed'; created_at: string; label: string | null; handle: string | null }[];
    return {
      section, email: v.email,
      blocked: blocked.filter((b) => b.who).map((b) => ({ user: toCreator(b.who!), since: new Date(b.created_at).toISOString() })),
      reports: reports.map((r) => ({
        id: r.id, kind: r.target_kind, label: r.label, reason: r.reason, status: r.status, createdAt: new Date(r.created_at).toISOString(),
        href: r.label == null ? null : r.target_kind === 'post' ? `/posts/${r.target_id}` : r.target_kind === 'project' ? `/projects/${r.target_id}` : r.target_kind === 'user' ? (r.handle ? `/@${r.handle}` : `/u/~${r.target_id}`) : null,
      })),
    };
  }
  if (section === 'connections') {
    const tokens = await db.select({ id: apiTokens.id, name: apiTokens.name, prefix: apiTokens.prefix, scope: apiTokens.scope, lastUsedAt: apiTokens.lastUsedAt }).from(apiTokens).where(and(eq(apiTokens.userId, v.id))).orderBy(desc(apiTokens.createdAt));
    // 이 계정의 토큰이 남의 작품 · 없는 작품에 Sync하려다 거절된 마지막 것 ("Not your project", lib/refused-syncs)
    return { section, email: v.email, tokens, refusedSync: await accountRefusedSync(v.id) };
  }
  const [u] = await db.select({ googleSub: users.googleSub, hash: users.passwordHash, verified: users.emailVerifiedAt }).from(users).where(eq(users.id, v.id));
  // 탈퇴: 결제가 끝나 진행 중인 주문이 있으면 막는다 (lib/account-delete)
  return { section, email: v.email, google: !!u?.googleSub, hasPassword: u ? hasPassword(u.hash) : true, emailVerified: !!u?.verified, activeOrder: await activeOrder(v.id), dataExport: await latestExport(v.id) };
}
