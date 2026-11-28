import { and, eq, sql } from 'drizzle-orm';
import { revalidatePath } from '@api/request';
import { annotations, comments, notifications, posts, projects } from '@lefa/db';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { revisionAccess } from '@api/lib/queries/revisions';

type Vec3 = [number, number, number];
export type AnnotationInput = {
  target: { kind: 'post' | 'project'; id: string }; revisionId: string; body: string;
  /** null이면 부품 id가 없는 모델의 표면 점 — localPoint는 모델 좌표 */
  partId: string | null; localPoint: Vec3; localNormal: Vec3 | null;
  camera: { position: Vec3; target: Vec3; fov: number }; pose: { poseId?: string; joints?: Record<string, Vec3> } | null;
  /** 지금 버전에 단다고 생각하고 썼다 — 그 사이 새 버전이 나왔으면 알려 준다 (글은 화면에 남는다) */
  expectCurrent?: boolean;
};
export type AnnotationResult = { ok: true; id: string; number: number } | { ok: false; needLogin?: true; error?: string; changed?: { number: number } };

const finite = (v: unknown, n: number) => Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x));

export async function addAnnotation(input: AnnotationInput): Promise<AnnotationResult> {
  const v = await getViewer();
  if (!v) return { ok: false, needLogin: true };
  const text = input.body.trim();
  if (!text) return { ok: false, error: 'Write something first.' };
  if ((input.partId !== null && !/^[0-9]{1,20}$/.test(input.partId)) || !finite(input.localPoint, 3) || (input.localNormal && !finite(input.localNormal, 3)) || !finite(input.camera?.position, 3) || !finite(input.camera?.target, 3))
    return { ok: false, error: 'That spot could not be saved. Try clicking the part again.' };
  const access = await revisionAccess(v.id, input.revisionId);
  if (!access?.canComment3d) return { ok: false, error: '3D comments are turned off for this project.' };
  // 대상이 이 버전의 프로젝트에 속하는지
  if (input.target.kind === 'project' && input.target.id !== access.projectId) return { ok: false, error: 'Wrong project.' };
  if (input.expectCurrent) {
    const [cur] = await db.execute(sql`select rv.id, rv.number from projects p join revisions rv on rv.id = p.current_revision_id where p.id = ${access.projectId}`) as unknown as { id: string; number: number }[];
    if (cur && cur.id !== input.revisionId) return { ok: false, error: `The model changed to v${cur.number}`, changed: { number: cur.number } };
  }
  let ownerId = access.ownerId;
  if (input.target.kind === 'post') {
    const [p] = await db.select().from(posts).where(eq(posts.id, input.target.id));
    if (!p || p.projectId !== access.projectId) return { ok: false, error: 'Wrong post.' };
    ownerId = p.authorId;
  }
  const result = await db.transaction(async (tx) => {
    const [c] = await tx.insert(comments).values({ authorId: v.id, targetKind: input.target.kind, targetId: input.target.id, body: text }).returning({ id: comments.id });
    // 핀 번호: 이 대상 안에서 1부터 차례로 (동시에 달아도 겹치지 않게 잠근다)
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${input.target.id}))`);
    const [{ n }] = await tx.execute(sql`select coalesce(max(a.number), 0) + 1 as n from annotations a join comments c on c.id = a.comment_id where c.target_kind = ${input.target.kind} and c.target_id = ${input.target.id}`) as unknown as [{ n: number }];
    await tx.insert(annotations).values({ commentId: c!.id, revisionId: input.revisionId, number: n, anchorKind: input.partId === null ? 'surface' : 'part', partId: input.partId === null ? null : BigInt(input.partId),
      localPoint: input.localPoint, localNormal: input.localNormal, camera: input.camera, pose: input.pose });
    return { id: c!.id, number: n };
  });
  if (ownerId !== v.id) await db.insert(notifications).values({ userId: ownerId, kind: 'annotation', actorId: v.id, targetKind: input.target.kind, targetId: input.target.id, data: { commentId: result.id, pin: result.number, revisionId: input.revisionId, excerpt: text.slice(0, 140) } });
  revalidatePath(input.target.kind === 'post' ? `/posts/${input.target.id}` : `/projects/${input.target.id}`);
  return { ok: true, ...result };
}

/** 열림 ↔ 해결. 프로젝트 주인이나 작성자만 */
export async function setAnnotationStatus(commentId: string, status: 'open' | 'resolved'): Promise<{ ok: boolean; error?: string }> {
  const v = await getViewer();
  if (!v) return { ok: false, error: 'Log in first.' };
  const [row] = await db.select({ a: annotations, c: comments, owner: projects.ownerId }).from(annotations)
    .innerJoin(comments, eq(comments.id, annotations.commentId))
    .innerJoin(sql`revisions rv`, sql`rv.id = ${annotations.revisionId}`)
    .innerJoin(projects, sql`${projects.id} = rv.project_id`)
    .where(eq(annotations.commentId, commentId));
  if (!row) return { ok: false, error: 'Not found.' };
  if (v.id !== row.owner && v.id !== row.c.authorId) return { ok: false, error: 'Only the project owner or the author can change this.' };
  await db.update(annotations).set(status === 'resolved' ? { status, resolvedBy: v.id, resolvedAt: new Date() } : { status, resolvedBy: null, resolvedAt: null })
    .where(and(eq(annotations.commentId, commentId)));
  if (status === 'resolved' && row.c.authorId !== v.id)
    await db.insert(notifications).values({ userId: row.c.authorId, kind: 'resolved', actorId: v.id, targetKind: row.c.targetKind, targetId: row.c.targetId, data: { commentId, pin: row.a.number } });
  revalidatePath(row.c.targetKind === 'post' ? `/posts/${row.c.targetId}` : `/projects/${row.c.targetId}`);
  revalidatePath('/studio/feedback');
  return { ok: true };
}
