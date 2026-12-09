import { and, eq, isNull, sql } from 'drizzle-orm';
import { revalidatePath } from '@api/request';
import { annotations, comments, notifications, posts } from '@lefa/db';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { setPinStatus } from '@api/lib/feedback';
import { revisionAccess } from '@api/lib/queries/revisions';
import { contentError } from '@api/lib/content-filter';

type Vec3 = [number, number, number];
export type AnnotationInput = {
  /** 3D 댓글은 늘 프로젝트(모델)에 달린다. 게시물을 주면(예전 클라이언트) 그 게시물의 프로젝트에 달고 게시물은 출처로 남긴다 */
  target: { kind: 'post' | 'project'; id: string }; revisionId: string; body: string;
  /** 게시물의 3D 화면에서 달았다 — 스레드에 "이 소식에서" 출처로 보인다 */
  originPostId?: string | null;
  /** null이면 부품 id가 없는 모델의 표면 점 — localPoint는 모델 좌표 */
  partId: string | null; localPoint: Vec3; localNormal: Vec3 | null;
  camera: { position: Vec3; target: Vec3; fov: number }; pose: { poseId?: string; joints?: Record<string, Vec3> } | null;
  /** 지금 버전에 단다고 생각하고 썼다 — 그 사이 새 버전이 나왔으면 알려 준다 (글은 화면에 남는다) */
  expectCurrent?: boolean;
  /** 스레드에 답하며 3D에 단 핀 (05-08 "Replying to #N"): 그 스레드의 댓글. 답글은 늘 맨 위 댓글에 달린다 */
  parentId?: string | null;
};
export type AnnotationResult = { ok: true; id: string; number: number } | { ok: false; needLogin?: true; error?: string; changed?: { number: number } };

const finite = (v: unknown, n: number) => Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x));

export async function addAnnotation(input: AnnotationInput): Promise<AnnotationResult> {
  const v = await getViewer();
  if (!v) return { ok: false, needLogin: true };
  const text = input.body.trim();
  if (!text) return { ok: false, error: 'Write something first.' };
  const rude = contentError(text);
  if (rude) return { ok: false, error: rude };
  if ((input.partId !== null && !/^[0-9]{1,20}$/.test(input.partId)) || !finite(input.localPoint, 3) || (input.localNormal && !finite(input.localNormal, 3)) || !finite(input.camera?.position, 3) || !finite(input.camera?.target, 3))
    return { ok: false, error: 'That spot could not be saved. Try clicking the part again.' };
  const access = await revisionAccess(v.id, input.revisionId);
  if (!access?.canComment3d) return { ok: false, error: '3D comments are turned off for this project.' };
  // 게시물 대상(예전 방식)은 출처로 바꾸고 프로젝트에 단다
  const originId = input.target.kind === 'post' ? input.target.id : input.originPostId ?? null;
  const target = { kind: 'project' as const, id: access.projectId };
  if (input.target.kind === 'project' && input.target.id !== access.projectId) return { ok: false, error: 'Wrong project.' };
  if (originId) {
    const [p] = /^[0-9a-f-]{36}$/i.test(originId) ? await db.select({ projectId: posts.projectId }).from(posts).where(eq(posts.id, originId)) : [];
    if (!p || p.projectId !== access.projectId) return { ok: false, error: 'Wrong post.' };
  }
  if (input.expectCurrent) {
    const [cur] = await db.execute(sql`select rv.id, rv.number from projects p join revisions rv on rv.id = p.current_revision_id where p.id = ${access.projectId}`) as unknown as { id: string; number: number }[];
    if (cur && cur.id !== input.revisionId) return { ok: false, error: `The model changed to v${cur.number}`, changed: { number: cur.number } };
  }
  const ownerId = access.ownerId;
  let rootId: string | null = null; let rootAuthor: string | null = null;
  if (input.parentId) {
    const [p] = /^[0-9a-f-]{36}$/i.test(input.parentId) ? await db.select().from(comments).where(and(eq(comments.id, input.parentId), isNull(comments.deletedAt))) : [];
    if (!p || p.targetKind !== target.kind || p.targetId !== target.id) return { ok: false, error: 'That thread is gone. Your text is kept — post it as a new pin.' };
    rootId = p.parentId ?? p.id;
    rootAuthor = rootId === p.id ? p.authorId : (await db.select({ a: comments.authorId }).from(comments).where(eq(comments.id, rootId)))[0]?.a ?? null;
  }
  const result = await db.transaction(async (tx) => {
    const [c] = await tx.insert(comments).values({ authorId: v.id, targetKind: target.kind, targetId: target.id, parentId: rootId, body: text }).returning({ id: comments.id });
    // 핀 번호: 이 대상 안에서 1부터 차례로 (동시에 달아도 겹치지 않게 잠근다)
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${target.id}))`);
    const [{ n }] = await tx.execute(sql`select coalesce(max(a.number), 0) + 1 as n from annotations a join comments c on c.id = a.comment_id where c.target_kind = ${target.kind} and c.target_id = ${target.id}`) as unknown as [{ n: number }];
    await tx.insert(annotations).values({ commentId: c!.id, revisionId: input.revisionId, number: n, anchorKind: input.partId === null ? 'surface' : 'part', partId: input.partId === null ? null : BigInt(input.partId),
      localPoint: input.localPoint, localNormal: input.localNormal, camera: input.camera, pose: input.pose, originPostId: originId });
    return { id: c!.id, number: n };
  });
  if (ownerId !== v.id) await db.insert(notifications).values({ userId: ownerId, kind: 'annotation', actorId: v.id, targetKind: target.kind, targetId: target.id, data: { commentId: result.id, pin: result.number, revisionId: input.revisionId, excerpt: text.slice(0, 140) } });
  // 스레드를 연 사람에게도 답이 왔다고 (주인과 같으면 한 번만)
  if (rootAuthor && rootAuthor !== v.id && rootAuthor !== ownerId) await db.insert(notifications).values({ userId: rootAuthor, kind: 'reply', actorId: v.id, targetKind: target.kind, targetId: target.id, data: { commentId: result.id, excerpt: text.slice(0, 140) } });
  revalidatePath(`/projects/${target.id}`);
  if (originId) revalidatePath(`/posts/${originId}`);
  return { ok: true, ...result };
}

/** 열림 ↔ 해결. 프로젝트 주인이나 작성자만 */
export async function setAnnotationStatus(commentId: string, status: 'open' | 'resolved'): Promise<{ ok: boolean; error?: string }> {
  const v = await getViewer();
  if (!v) return { ok: false, error: 'Log in first.' };
  return setPinStatus(v.id, commentId, status);
}

export type BulkResult = { ok: boolean; done: number; failed: { commentId: string; number: number | null; error: string }[]; error?: string };
/**
 * 피드백 일괄 처리 (04-09, Studio S04): 고른 핀들을 해결하거나 다시 연다. 하나씩 권한을 확인하고(프로젝트 주인 · 쓴 사람), 안 되는 것은 까닭과 함께 돌려준다 —
 * 된 것은 그대로 둔다(부분 실패). 한 번에 100개까지
 */
export async function bulkAnnotationStatus(commentIds: string[], status: 'open' | 'resolved'): Promise<BulkResult> {
  const v = await getViewer(); if (!v) return { ok: false, done: 0, failed: [], error: 'Log in first.' };
  if (status !== 'open' && status !== 'resolved') return { ok: false, done: 0, failed: [], error: 'Choose resolve or reopen.' };
  const ids = [...new Set((Array.isArray(commentIds) ? commentIds : []).map(String))].slice(0, 100);
  const numbers = ids.length ? new Map((await db.execute(sql`select comment_id::text as id, number from annotations where comment_id::text in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`) as unknown as { id: string; number: number }[]).map((r) => [r.id, r.number])) : new Map<string, number>();
  let done = 0; const failed: BulkResult['failed'] = [];
  for (const id of ids) {
    const r = /^[0-9a-f-]{36}$/i.test(id) ? await setPinStatus(v.id, id, status) : { ok: false, error: 'Not found.' };
    if (r.ok) done++; else failed.push({ commentId: id, number: numbers.get(id) ?? null, error: r.error ?? 'Couldn’t change this.' });
  }
  return { ok: failed.length === 0, done, failed };
}
