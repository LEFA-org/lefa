// 고객지원 (13-11): 사용자의 문의와 운영자의 답장. 운영자는 이름 · 핸들로 처리하고, 메일은 "Show email"로 볼 때만 — 그때 감사 로그에 남는다
import { desc, eq, sql } from 'drizzle-orm';
import { notifications, supportMessages, supportRequests, users } from '@lefa/db';
import { db } from './db';
import { LIMITS, rateLimited } from './limits';
import { audit } from './moderation';
import { notifyOperator } from './operator-mail';

export const SUPPORT_TOPICS = [['content', 'A post or work of mine'], ['account', 'My account'], ['litor', 'Litor and syncing'], ['bug', 'Something isn’t working'], ['other', 'Something else']] as const;
export type SupportTopic = (typeof SUPPORT_TOPICS)[number][0];
const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const MAX = 4000;
// 비밀번호 · 카드 번호처럼 보이는 것은 받지 않는다 (지원 기록에 남지 않게)
const looksSecret = (s: string) => /\b(?:\d[ -]?){13,19}\b/.test(s) || /password\s*[:=]\s*\S{4,}/i.test(s);

export async function createRequest(userId: string, input: { topic?: unknown; body?: unknown; link?: unknown }): Promise<{ id: string } | { error: string }> {
  const topic = SUPPORT_TOPICS.find(([k]) => k === input.topic)?.[0];
  if (!topic) return { error: 'Choose what it’s about.' };
  const body = typeof input.body === 'string' ? input.body.trim().slice(0, MAX) : '';
  if (body.length < 10) return { error: 'Tell us a little more (at least 10 characters).' };
  if (looksSecret(body)) return { error: 'Please don’t include passwords or card numbers.' };
  const link = typeof input.link === 'string' && /^https?:\/\/\S{3,500}$/.test(input.link.trim()) ? input.link.trim() : null;
  if (await rateLimited(`support:${userId}`, ...LIMITS.supportPerUser)) return { error: 'You’ve sent a lot of requests today. We’ll get to them — try again tomorrow.' };
  const subject = body.split('\n')[0]!.slice(0, 80);
  const made = await db.transaction(async (tx) => {
    const [r] = await tx.insert(supportRequests).values({ userId, topic, subject, link }).returning({ id: supportRequests.id });
    await tx.insert(supportMessages).values({ requestId: r!.id, authorId: userId, staff: false, body });
    return { id: r!.id };
  });
  notifyOperator(userId, { type: 'support', topic: topicLabel(topic) });
  return made;
}
const topicLabel = (t: string) => SUPPORT_TOPICS.find(([k]) => k === t)?.[1] ?? t;

/** 한 문의와 그 대화. 주인이거나 운영자만 */
export async function requestThread(viewer: { id: string; role: string }, id: string) {
  if (!isUuid(id)) return null;
  const [r] = await db.select().from(supportRequests).where(eq(supportRequests.id, id));
  if (!r || (r.userId !== viewer.id && viewer.role !== 'staff')) return null;
  const msgs = await db.execute(sql`select m.id, m.body, m.staff, m.created_at, coalesce(p.display_name, 'Lefa') as name from support_messages m left join profiles p on p.user_id = m.author_id
    where m.request_id = ${id} order by m.created_at`) as unknown as { id: string; body: string; staff: boolean; created_at: string; name: string }[];
  const [who] = await db.execute(sql`select p.display_name, p.handle, u.created_at, (select count(*)::int from projects where owner_id = u.id and status = 'published') as projects
    from users u join profiles p on p.user_id = u.id where u.id = ${r.userId}`) as unknown as { display_name: string; handle: string | null; created_at: string; projects: number }[];
  return {
    id: r.id, topic: r.topic, subject: r.subject, link: r.link, status: r.status, createdAt: r.createdAt.toISOString(),
    messages: msgs.map((m) => ({ id: m.id, body: m.body, staff: m.staff, at: new Date(m.created_at).toISOString(), name: m.staff ? `Lefa · ${m.name.split(' ')[0]}` : m.name })),
    member: { name: who?.display_name ?? '', handle: who?.handle ?? null, joined: who ? new Date(who.created_at).toISOString() : null, projects: who?.projects ?? 0 },
  };
}

export async function myRequests(userId: string) {
  const rows = await db.select().from(supportRequests).where(eq(supportRequests.userId, userId)).orderBy(desc(supportRequests.updatedAt)).limit(50);
  return rows.map((r) => ({ id: r.id, subject: r.subject, topic: r.topic, status: r.status, updatedAt: r.updatedAt.toISOString() }));
}

export async function opsRequests(tab: 'open' | 'waiting' | 'closed') {
  const rows = await db.execute(sql`select r.id, r.subject, r.topic, r.status, r.updated_at, r.created_at, p.handle, p.display_name from support_requests r join profiles p on p.user_id = r.user_id
    where r.status = ${tab} order by ${tab === 'open' ? sql`r.updated_at asc` : sql`r.updated_at desc`} limit 100`) as unknown as { id: string; subject: string; topic: string; status: string; updated_at: string; created_at: string; handle: string | null; display_name: string }[];
  const [c] = await db.execute(sql`select count(*) filter (where status = 'open')::int as open, count(*) filter (where status = 'waiting')::int as waiting from support_requests`) as unknown as { open: number; waiting: number }[];
  return { rows: rows.map((r) => ({ id: r.id, subject: r.subject, topic: r.topic, status: r.status, updatedAt: new Date(r.updated_at).toISOString(), from: r.handle ? `@${r.handle}` : r.display_name })), counts: c! };
}

/** 답장: 사용자면 Lefa 차례로(open), 운영자면 사용자 차례로(waiting) + 알림. close면 닫는다 */
export async function reply(viewer: { id: string; role: string }, id: string, body: unknown, close = false): Promise<{ ok: true } | { error: string }> {
  const t = await requestThread(viewer, id);
  if (!t) return { error: 'That request is gone.' };
  const text = typeof body === 'string' ? body.trim().slice(0, MAX) : '';
  if (!text && !close) return { error: 'Write a reply.' };
  if (text && looksSecret(text)) return { error: 'Please don’t include passwords or card numbers.' };
  const owner = await ownerOf(id);
  // 운영자가 자기 문의에 답하면 사용자로 (운영자 답장은 남의 문의에만)
  const staff = viewer.role === 'staff' && viewer.id !== owner;
  await db.transaction(async (tx) => {
    if (text) await tx.insert(supportMessages).values({ requestId: id, authorId: viewer.id, staff, body: text });
    await tx.update(supportRequests).set({ status: close ? 'closed' : staff ? 'waiting' : 'open', updatedAt: new Date() }).where(eq(supportRequests.id, id));
    if (staff && text) await tx.insert(notifications).values({ userId: owner, kind: 'support', actorId: null, data: { supportId: id, excerpt: text.slice(0, 120) } });
    if (staff) await audit(viewer.id, close ? 'support.close' : 'support.reply', 'support', id, {}, tx);
  });
  // 문의한 사람이 덧붙인 말도 새 문의처럼 알린다 (닫기만 한 것은 아니다)
  if (!staff && text && !close) notifyOperator(viewer.id, { type: 'support', topic: topicLabel(t.topic), followUp: true });
  return { ok: true };
}
async function ownerOf(id: string) { const [r] = await db.select({ u: supportRequests.userId }).from(supportRequests).where(eq(supportRequests.id, id)); return r!.u; }

/** 운영자가 메일을 본다 — 감사 로그에 남는다 */
export async function revealEmail(staffId: string, id: string): Promise<{ email: string } | { error: string }> {
  if (!isUuid(id)) return { error: 'That request is gone.' };
  const [r] = await db.select({ email: users.email, userId: users.id }).from(supportRequests).innerJoin(users, eq(users.id, supportRequests.userId)).where(eq(supportRequests.id, id));
  if (!r) return { error: 'That request is gone.' };
  await audit(staffId, 'support.reveal_email', 'user', r.userId, { request: id });
  return { email: r.email };
}

