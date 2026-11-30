import { and, eq, isNull, sql } from 'drizzle-orm';
import { revalidatePath } from '@api/request';
import { commentLikes, comments, follows, likes, notifications, posts, saves } from '@lefa/db';
import { getViewer } from '@api/lib/auth';
import { isBlocked, visibleTarget } from '@api/lib/access';
import { dropFromMyCollections } from '@api/lib/collections';
import { db } from '@api/lib/db';

export type Toggle = { ok: true; on: boolean } | { ok: false; needLogin?: true };

/**
 * 좋아요 알림 (03-08): 한 사람의 좋아요는 한 번만 알린다. 자기 것 · 차단한 사이는 알리지 않는다.
 * 취소하면 아직 안 읽은 알림을 거둬들이고, 다시 눌러도 이미 알린 적이 있으면 또 알리지 않는다
 */
async function notifyLike(ownerId: string, actorId: string, kind: 'like' | 'comment_like', targetKind: 'post' | 'project', targetId: string, data: { commentId?: string; excerpt?: string } = {}) {
  if (ownerId === actorId || await isBlocked(ownerId, actorId)) return;
  const same = sql`${notifications.userId} = ${ownerId} and ${notifications.actorId} = ${actorId} and ${notifications.kind} = ${kind} and ${notifications.targetId} = ${targetId}
    ${data.commentId ? sql`and ${notifications.data}->>'commentId' = ${data.commentId}` : sql``}`;
  const [had] = await db.select({ id: notifications.id }).from(notifications).where(same).limit(1);
  if (!had) await db.insert(notifications).values({ userId: ownerId, kind, actorId, targetKind, targetId, data });
}
async function takeBackLike(actorId: string, kind: 'like' | 'comment_like', targetId: string, commentId?: string) {
  await db.delete(notifications).where(sql`${notifications.actorId} = ${actorId} and ${notifications.kind} = ${kind} and ${notifications.targetId} = ${targetId} and ${notifications.readAt} is null
    ${commentId ? sql`and ${notifications.data}->>'commentId' = ${commentId}` : sql``}`);
}

export async function toggleLike(postId: string): Promise<Toggle> {
  const v = await getViewer();
  if (!v) return { ok: false, needLogin: true };
  const del = await db.delete(likes).where(and(eq(likes.userId, v.id), eq(likes.postId, postId))).returning();
  if (del.length) { await takeBackLike(v.id, 'like', postId); return { ok: true, on: false }; }
  if (!(await visibleTarget(v.id, 'post', postId))) return { ok: false };
  await db.insert(likes).values({ userId: v.id, postId });
  const [p] = await db.select({ authorId: posts.authorId }).from(posts).where(eq(posts.id, postId));
  if (p) await notifyLike(p.authorId, v.id, 'like', 'post', postId);
  return { ok: true, on: true };
}

export async function toggleSave(kind: 'post' | 'project', id: string): Promise<Toggle> {
  const v = await getViewer();
  if (!v) return { ok: false, needLogin: true };
  const del = await db.delete(saves).where(and(eq(saves.userId, v.id), eq(saves.targetKind, kind), eq(saves.targetId, id))).returning();
  if (del.length) { if (kind === 'project') await dropFromMyCollections(v.id, id); revalidatePath('/library'); return { ok: true, on: false }; }
  if (!(await visibleTarget(v.id, kind, id))) return { ok: false };
  await db.insert(saves).values({ userId: v.id, targetKind: kind, targetId: id });
  revalidatePath('/library');
  return { ok: true, on: true };
}

export async function toggleFollow(userId: string): Promise<Toggle> {
  const v = await getViewer();
  if (!v) return { ok: false, needLogin: true };
  if (v.id === userId) return { ok: true, on: false };
  const del = await db.delete(follows).where(and(eq(follows.followerId, v.id), eq(follows.followeeId, userId))).returning();
  if (del.length) return { ok: true, on: false };
  if (!/^[0-9a-f-]{36}$/i.test(userId) || await isBlocked(v.id, userId)) return { ok: false };
  await db.insert(follows).values({ followerId: v.id, followeeId: userId });
  await db.insert(notifications).values({ userId, kind: 'follow', actorId: v.id, data: {} });
  return { ok: true, on: true };
}

/** 댓글 좋아요 — 지워진 댓글에는 못 누른다. 수는 화면이 따로 센다. 알림은 게시물 좋아요와 같은 규칙 (03-08) */
export async function toggleCommentLike(commentId: string): Promise<Toggle> {
  const v = await getViewer();
  if (!v) return { ok: false, needLogin: true };
  const [c] = await db.select({ id: comments.id, kind: comments.targetKind, target: comments.targetId, author: comments.authorId, body: comments.body }).from(comments).where(and(eq(comments.id, commentId), isNull(comments.deletedAt)));
  const del = await db.delete(commentLikes).where(and(eq(commentLikes.userId, v.id), eq(commentLikes.commentId, commentId))).returning();
  if (del.length) { if (c) await takeBackLike(v.id, 'comment_like', c.target, commentId); return { ok: true, on: false }; }
  if (!c || !(await visibleTarget(v.id, c.kind, c.target))) return { ok: true, on: false };
  const added = await db.insert(commentLikes).values({ userId: v.id, commentId }).onConflictDoNothing().returning();
  if (added.length) await notifyLike(c.author, v.id, 'comment_like', c.kind, c.target, { commentId, excerpt: c.body.split('\n')[0]!.slice(0, 120) });
  return { ok: true, on: true };
}
