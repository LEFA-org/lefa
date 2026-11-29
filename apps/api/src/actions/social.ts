import { and, eq, isNull } from 'drizzle-orm';
import { revalidatePath } from '@api/request';
import { commentLikes, comments, follows, likes, notifications, posts, saves } from '@lefa/db';
import { getViewer } from '@api/lib/auth';
import { isBlocked, visibleTarget } from '@api/lib/access';
import { db } from '@api/lib/db';

export type Toggle = { ok: true; on: boolean } | { ok: false; needLogin?: true };

export async function toggleLike(postId: string): Promise<Toggle> {
  const v = await getViewer();
  if (!v) return { ok: false, needLogin: true };
  const del = await db.delete(likes).where(and(eq(likes.userId, v.id), eq(likes.postId, postId))).returning();
  if (del.length) return { ok: true, on: false };
  if (!(await visibleTarget(v.id, 'post', postId))) return { ok: false };
  await db.insert(likes).values({ userId: v.id, postId });
  const [p] = await db.select({ authorId: posts.authorId }).from(posts).where(eq(posts.id, postId));
  if (p && p.authorId !== v.id) await db.insert(notifications).values({ userId: p.authorId, kind: 'like', actorId: v.id, targetKind: 'post', targetId: postId, data: {} });
  return { ok: true, on: true };
}

export async function toggleSave(kind: 'post' | 'project', id: string): Promise<Toggle> {
  const v = await getViewer();
  if (!v) return { ok: false, needLogin: true };
  const del = await db.delete(saves).where(and(eq(saves.userId, v.id), eq(saves.targetKind, kind), eq(saves.targetId, id))).returning();
  if (del.length) { revalidatePath('/library'); return { ok: true, on: false }; }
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

/** 댓글 좋아요 — 지워진 댓글에는 못 누른다. 수는 화면이 따로 센다 (알림은 보내지 않는다) */
export async function toggleCommentLike(commentId: string): Promise<Toggle> {
  const v = await getViewer();
  if (!v) return { ok: false, needLogin: true };
  const del = await db.delete(commentLikes).where(and(eq(commentLikes.userId, v.id), eq(commentLikes.commentId, commentId))).returning();
  if (del.length) return { ok: true, on: false };
  const [c] = await db.select({ id: comments.id, kind: comments.targetKind, target: comments.targetId }).from(comments).where(and(eq(comments.id, commentId), isNull(comments.deletedAt)));
  if (!c || !(await visibleTarget(v.id, c.kind, c.target))) return { ok: true, on: false };
  await db.insert(commentLikes).values({ userId: v.id, commentId }).onConflictDoNothing();
  return { ok: true, on: true };
}
