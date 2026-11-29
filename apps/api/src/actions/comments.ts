import { and, eq, sql } from 'drizzle-orm';
import { revalidatePath } from '@api/request';
import { comments } from '@lefa/db';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { postComment, type CommentResult as Result } from '@api/lib/feedback';

export type CommentResult = Result;

export async function addComment(kind: 'post' | 'project', targetId: string, body: string, parentId?: string): Promise<CommentResult> {
  const v = await getViewer();
  if (!v) return { ok: false, needLogin: true };
  return postComment(v.id, kind, targetId, body, parentId);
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
