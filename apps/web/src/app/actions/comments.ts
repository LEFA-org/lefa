'use server';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { comments, notifications, posts, projects } from '@lefa/db';
import { getViewer } from '@/lib/auth';
import { db } from '@/lib/db';

export type CommentResult = { ok: true; id: string } | { ok: false; needLogin?: true; error?: string };

async function ownerOf(kind: 'post' | 'project', id: string): Promise<string | null> {
  if (kind === 'post') { const [p] = await db.select({ o: posts.authorId }).from(posts).where(eq(posts.id, id)); return p?.o ?? null; }
  const [p] = await db.select({ o: projects.ownerId }).from(projects).where(eq(projects.id, id)); return p?.o ?? null;
}

export async function addComment(kind: 'post' | 'project', targetId: string, body: string, parentId?: string): Promise<CommentResult> {
  const v = await getViewer();
  if (!v) return { ok: false, needLogin: true };
  const text = body.trim();
  if (!text) return { ok: false, error: 'Write something first.' };
  if (text.length > 4000) return { ok: false, error: 'Keep it under 4,000 characters.' };
  let rootId = parentId ?? null;
  if (parentId) {
    const [p] = await db.select().from(comments).where(and(eq(comments.id, parentId), isNull(comments.deletedAt)));
    if (!p || p.targetId !== targetId) return { ok: false, error: 'That thread is gone.' };
    rootId = p.parentId ?? p.id; // 답글은 한 단계만
  }
  const [c] = await db.insert(comments).values({ authorId: v.id, targetKind: kind, targetId, parentId: rootId, body: text }).returning({ id: comments.id });
  const owner = await ownerOf(kind, targetId);
  const notify = new Set<string>();
  if (owner && owner !== v.id) notify.add(owner);
  if (rootId) { const [root] = await db.select({ a: comments.authorId }).from(comments).where(eq(comments.id, rootId)); if (root && root.a !== v.id) notify.add(root.a); }
  for (const userId of notify) {
    await db.insert(notifications).values({ userId, kind: rootId ? 'reply' : 'comment', actorId: v.id, targetKind: kind, targetId, data: { commentId: c!.id, excerpt: text.slice(0, 140) } });
  }
  revalidatePath(kind === 'post' ? `/posts/${targetId}` : `/projects/${targetId}`);
  return { ok: true, id: c!.id };
}

export async function deleteComment(id: string): Promise<CommentResult> {
  const v = await getViewer();
  if (!v) return { ok: false, needLogin: true };
  // 스레드 작성자는 자기 댓글을 지울 수 있다. 답글이 있으면 내용만 지운다
  const [c] = await db.select().from(comments).where(eq(comments.id, id));
  if (!c || c.authorId !== v.id) return { ok: false, error: 'You can only delete your own comments.' };
  await db.update(comments).set({ deletedAt: new Date() }).where(eq(comments.id, id));
  await db.execute(sql`select 1`);
  revalidatePath(c.targetKind === 'post' ? `/posts/${c.targetId}` : `/projects/${c.targetId}`);
  return { ok: true, id };
}

export async function editComment(id: string, body: string): Promise<CommentResult> {
  const v = await getViewer();
  if (!v) return { ok: false, needLogin: true };
  const text = body.trim();
  if (!text) return { ok: false, error: 'Write something first.' };
  const r = await db.update(comments).set({ body: text, editedAt: new Date() }).where(and(eq(comments.id, id), eq(comments.authorId, v.id))).returning();
  if (!r.length) return { ok: false, error: 'You can only edit your own comments.' };
  revalidatePath(r[0]!.targetKind === 'post' ? `/posts/${r[0]!.targetId}` : `/projects/${r[0]!.targetId}`);
  return { ok: true, id };
}
