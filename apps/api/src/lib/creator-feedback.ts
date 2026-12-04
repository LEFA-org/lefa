// Settings › Help › Send feedback (S2 · FND-05): 창작자가 Lefa에 보내는 의견 — 3D 핀 피드백(lib/feedback, Studio › Feedback)과는 다른 곳.
// 답장을 약속하지 않는다: 상태는 sent → read 뿐. 하루 한도 · 스크린샷 크기는 founding-config. 스크린샷은 올린 사람과 운영자만 본다 (lib/media-access)
import { and, eq, sql } from 'drizzle-orm';
import { creatorFeedback, CREATOR_FEEDBACK_KINDS, type CreatorFeedbackKind } from '@lefa/db';
import { db } from './db';
import { foundingBadgeSql } from './entitlements';
import { FEEDBACK } from './founding-config';
import { checkImage, storeImage } from './media';
import { audit } from './moderation';
import { mediaUrl } from './storage';

const isUuid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const DAY_MS = 86_400_000;

/** 지난 하루 동안 보낸 수 (한도는 FEEDBACK.perDay) */
export async function sentToday(userId: string, now = new Date()): Promise<number> {
  const [r] = await db.execute(sql`select count(*)::int as n from creator_feedback where user_id = ${userId} and created_at > ${new Date(now.getTime() - DAY_MS).toISOString()}::timestamptz`) as unknown as { n: number }[];
  return r?.n ?? 0;
}

export type FeedbackResult = { ok: true; id: string } | { error: string; code?: 'too_short' | 'too_long' | 'kind' | 'daily_limit' | 'screenshot' | 'work'; field?: string };

/** 보내기 (FND11 ~ 13). form: kind · message · projectId? · mayEmail? · screenshot?(File) */
export async function sendFeedback(userId: string, form: FormData): Promise<FeedbackResult> {
  const kind = String(form.get('kind') ?? '') as CreatorFeedbackKind;
  if (!CREATOR_FEEDBACK_KINDS.includes(kind)) return { error: 'Choose what kind of feedback it is.', code: 'kind', field: 'kind' };
  const message = String(form.get('message') ?? '').trim();
  if (message.length < FEEDBACK.minChars) return { error: `Write at least ${FEEDBACK.minChars} characters.`, code: 'too_short', field: 'message' };
  if (message.length > FEEDBACK.maxChars) return { error: `Keep it under ${FEEDBACK.maxChars.toLocaleString('en')} characters.`, code: 'too_long', field: 'message' };
  const pid = String(form.get('projectId') ?? '');
  let projectId: string | null = null;
  if (pid) {
    // 내 작품만 (공개하지 않은 것도 — 고칠 곳을 말하는 것이다)
    const [p] = isUuid(pid) ? await db.execute(sql`select id from projects where id = ${pid} and owner_id = ${userId}`) as unknown as { id: string }[] : [];
    if (!p) return { error: 'Choose one of your works, or none.', code: 'work', field: 'projectId' };
    projectId = p.id;
  }
  const file = form.get('screenshot');
  const shot = file instanceof File && file.size > 0 ? file : null;
  if (shot && shot.size > FEEDBACK.screenshotMaxBytes) return { error: `Over ${Math.round(FEEDBACK.screenshotMaxBytes / 1024 / 1024)} MB — pick a smaller image.`, code: 'screenshot', field: 'screenshot' };
  const checked = shot ? await checkImage(shot) : null;
  if (checked && !checked.ok) return { error: checked.error, code: 'screenshot', field: 'screenshot' };
  const mayEmail = form.get('mayEmail') === 'true' || form.get('mayEmail') === 'on';
  // 한도를 넘었는지는 잠그고 센다 (동시에 여러 번 보내도 넘지 않게). 사진은 한도 안일 때만 저장한다
  if (await sentToday(userId) >= FEEDBACK.perDay) return dailyLimit();
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`feedback:${userId}`}, 0))`);
    const [n] = await tx.execute(sql`select count(*)::int as n from creator_feedback where user_id = ${userId} and created_at > now() - interval '1 day'`) as unknown as { n: number }[];
    if ((n?.n ?? 0) >= FEEDBACK.perDay) return dailyLimit();
    const media = checked?.ok ? await storeImage(userId, checked.image) : null;
    const [f] = await tx.insert(creatorFeedback).values({ userId, kind, message, projectId, screenshotMediaId: media?.id ?? null, mayEmail }).returning({ id: creatorFeedback.id });
    return { ok: true as const, id: f!.id };
  });
}
const dailyLimit = (): FeedbackResult => ({ error: `You’ve sent ${FEEDBACK.perDay} today — thank you. You can send more tomorrow. For something urgent, use Contact Lefa.`, code: 'daily_limit' });

/** 내가 보낸 것 (FND11 "Your feedback"): 나와 운영자만 본다 */
export async function myFeedback(userId: string) {
  const rows = await db.select({ id: creatorFeedback.id, kind: creatorFeedback.kind, message: creatorFeedback.message, status: creatorFeedback.status, createdAt: creatorFeedback.createdAt })
    .from(creatorFeedback).where(eq(creatorFeedback.userId, userId)).orderBy(sql`${creatorFeedback.createdAt} desc`).limit(50);
  return rows.map((r) => ({ id: r.id, kind: r.kind, message: r.message, status: r.status, sentAt: r.createdAt.toISOString() }));
}

// ── Ops › Feedback (OPS-F1)
export type FeedbackTab = 'new' | 'read' | 'all';
export async function opsFeedback(tab: FeedbackTab, kind?: string, q = '') {
  const where = [tab === 'new' ? sql`f.status = 'sent'` : tab === 'read' ? sql`f.status = 'read'` : sql`true`];
  if (kind && (CREATOR_FEEDBACK_KINDS as readonly string[]).includes(kind)) where.push(sql`f.kind = ${kind}`);
  const search = q.trim().replace(/[\\%_]/g, (c) => `\\${c}`);
  if (search) where.push(sql`(f.message ilike ${`%${search}%`} or p.handle ilike ${`%${search.replace(/^@/, '')}%`})`);
  const rows = await db.execute(sql`select f.id, f.kind, f.message, f.status, f.created_at, f.may_email, p.handle, p.display_name, pr.title as work, pr.id as work_id,
      (select storage_key from media where id = f.screenshot_media_id) as shot, ${foundingBadgeSql(sql`f.user_id`)} as founding
    from creator_feedback f join profiles p on p.user_id = f.user_id left join projects pr on pr.id = f.project_id
    where ${sql.join(where, sql` and `)} order by f.created_at desc limit 200`) as unknown as { id: string; kind: CreatorFeedbackKind; message: string; status: 'sent' | 'read'; created_at: string; may_email: boolean; handle: string | null; display_name: string; work: string | null; work_id: string | null; shot: string | null; founding: boolean }[];
  const [c] = await db.execute(sql`select count(*) filter (where status = 'sent')::int as new, count(*) filter (where status = 'read')::int as read, count(*)::int as all from creator_feedback`) as unknown as Record<FeedbackTab, number>[];
  return {
    rows: rows.map((r) => ({ id: r.id, kind: r.kind, message: r.message, status: r.status, sentAt: new Date(r.created_at).toISOString(), mayEmail: r.may_email, handle: r.handle, name: r.display_name, work: r.work, workId: r.work_id, screenshotUrl: r.shot ? mediaUrl(r.shot) : null, founding: r.founding })),
    counts: c!,
  };
}

/** 읽음 표시 (되돌리기도). 신청한 사람의 목록에 Read로 보인다 */
export async function markFeedback(staffId: string, id: string, read = true): Promise<{ ok: true } | { error: string }> {
  if (!isUuid(id)) return { error: 'That feedback is gone.' };
  const r = await db.update(creatorFeedback).set(read ? { status: 'read', readBy: staffId, readAt: new Date() } : { status: 'sent', readBy: null, readAt: null })
    .where(and(eq(creatorFeedback.id, id), eq(creatorFeedback.status, read ? 'sent' : 'read'))).returning({ id: creatorFeedback.id });
  if (r.length) await audit(staffId, read ? 'feedback.read' : 'feedback.unread', 'feedback', id);
  return { ok: true };
}
