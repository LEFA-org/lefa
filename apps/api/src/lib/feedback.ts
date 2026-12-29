// 댓글 · 3D 핀 쓰기의 공통 규칙 — 웹 액션(actions/comments · actions/annotations)과 Litor API가 같이 쓴다.
// 여기 함수는 쓰는 사람 id를 인자로 받으므로 actions/ 아래에 두면 안 된다 (그곳의 내보낸 함수는 웹에서 바로 부를 수 있다)
import { and, eq, isNull, sql, type SQL } from 'drizzle-orm';
import { revalidatePath } from '@api/request';
import { annotations, comments, notifications, posts, projects, revisions } from '@lefa/db';
import { commentingTooFast, visibleTarget } from './access';
import { contentError } from './content-filter';
import { LIMITS, rateLimited, requestIp } from './limits';
import { db } from './db';
import { readText } from './storage';

export type CommentResult = { ok: true; id: string } | { ok: false; needLogin?: true; error?: string };
type Kind = 'post' | 'project';

async function ownerOf(kind: Kind, id: string): Promise<string | null> {
  if (kind === 'post') { const [p] = await db.select({ o: posts.authorId }).from(posts).where(eq(posts.id, id)); return p?.o ?? null; }
  const [p] = await db.select({ o: projects.ownerId }).from(projects).where(eq(projects.id, id)); return p?.o ?? null;
}

const pathOf = (kind: Kind, id: string) => (kind === 'post' ? `/posts/${id}` : `/projects/${id}`);

/** 댓글 · 답글 달기. 답글은 한 단계만 — 답글에 답하면 루트에 붙는다. 대상 주인과 루트 작성자에게 알린다 (자기 자신은 빼고) */
export async function postComment(authorId: string, kind: Kind, targetId: string, body: string, parentId?: string, scene?: { blockId: string; pointId: string }): Promise<CommentResult> {
  const text = body.trim();
  if (!text) return { ok: false, error: 'Write something first.' };
  if (text.length > 4000) return { ok: false, error: 'Keep it under 4,000 characters.' };
  const rude = contentError(text);
  if (rude) return { ok: false, error: rude };
  // 볼 수 있는 대상에만 (비공개 · 초안 · 차단 관계면 없는 것처럼), 주인이 댓글을 껐으면 주인만
  const target = await visibleTarget(authorId, kind, targetId);
  if (!target) return { ok: false, error: 'This isn’t available.' };
  if (!target.allowComments && target.ownerId !== authorId) return { ok: false, error: 'Comments are turned off here.' };
  if (await commentingTooFast(authorId)) return { ok: false, error: 'You’re commenting very fast — wait a minute and try again.' };
  // 같은 IP에서 여러 계정으로 (08-11). 프록시가 IP를 붙이지 않은 요청(로컬 · 테스트)은 세지 않는다
  const ip = await requestIp();
  if (ip !== 'local' && await rateLimited(`comment-ip:${ip}`, ...LIMITS.commentsPerIp)) return { ok: false, error: 'Too many comments from your network — wait a minute and try again.' };
  let rootId = parentId ?? null;
  // 장면 감상 (스토리 쇼케이스): 답글은 루트의 장면을 따른다
  let at = scene ? { storyBlockId: scene.blockId, pointId: scene.pointId } : null;
  if (parentId) {
    const [p] = await db.select().from(comments).where(and(eq(comments.id, parentId), isNull(comments.deletedAt)));
    if (!p || p.targetId !== targetId) return { ok: false, error: 'That thread is gone.' };
    rootId = p.parentId ?? p.id;
    at = p.storyBlockId && p.pointId ? { storyBlockId: p.storyBlockId, pointId: p.pointId } : null;
  }
  const [c] = await db.insert(comments).values({ authorId, targetKind: kind, targetId, parentId: rootId, body: text, ...at }).returning({ id: comments.id });
  const owner = await ownerOf(kind, targetId);
  // 작품 주인이 3D 핀 스레드에 답하면 그 핀은 '답했어요'로 남는다 (해결 단추를 안 눌러도). 열린 핀만 — 확인 필요 · 이미 답한 핀은 그대로
  if (rootId && owner === authorId) await db.update(annotations).set({ status: 'resolved', resolvedBy: authorId, resolvedAt: new Date() }).where(and(eq(annotations.commentId, rootId), eq(annotations.status, 'open')));
  const notify = new Set<string>();
  if (owner && owner !== authorId) notify.add(owner);
  if (rootId) { const [root] = await db.select({ a: comments.authorId }).from(comments).where(eq(comments.id, rootId)); if (root && root.a !== authorId) notify.add(root.a); }
  for (const userId of notify) {
    await db.insert(notifications).values({ userId, kind: rootId ? 'reply' : 'comment', actorId: authorId, targetKind: kind, targetId, data: { commentId: c!.id, excerpt: text.slice(0, 140) } });
  }
  revalidatePath(pathOf(kind, targetId));
  return { ok: true, id: c!.id };
}

/** 핀 열림 ↔ 해결. 프로젝트 주인이나 핀 작성자만. 남이 해결하면 작성자에게 알린다 */
export async function setPinStatus(userId: string, commentId: string, status: 'open' | 'resolved'): Promise<{ ok: boolean; error?: string }> {
  const [row] = await db.select({ a: annotations, c: comments, owner: projects.ownerId }).from(annotations)
    .innerJoin(comments, eq(comments.id, annotations.commentId))
    .innerJoin(revisions, eq(revisions.id, annotations.revisionId))
    .innerJoin(projects, eq(projects.id, revisions.projectId))
    .where(eq(annotations.commentId, commentId));
  if (!row) return { ok: false, error: 'Not found.' };
  if (userId !== row.owner && userId !== row.c.authorId) return { ok: false, error: 'Only the project owner or the author can change this.' };
  if (row.a.status === status) return { ok: true }; // 이미 그 상태 — 시각·알림을 다시 쓰지 않는다 (받은함 일괄 처리·상세에서 또 눌러도)
  await db.update(annotations).set(status === 'resolved' ? { status, resolvedBy: userId, resolvedAt: new Date() } : { status, resolvedBy: null, resolvedAt: null })
    .where(eq(annotations.commentId, commentId));
  if (status === 'resolved' && row.c.authorId !== userId)
    await db.insert(notifications).values({ userId: row.c.authorId, kind: 'resolved', actorId: userId, targetKind: row.c.targetKind, targetId: row.c.targetId, data: { commentId, pin: row.a.number } });
  revalidatePath(pathOf(row.c.targetKind, row.c.targetId));
  revalidatePath('/studio/feedback');
  return { ok: true };
}

type Vec3 = [number, number, number];
const finite3 = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x));

/**
 * needs_review 핀을 핀이 있는 버전의 부품에 다시 붙인다 (프로젝트 주인만). 상태는 open, 옮긴 기록(rebase)은 남긴다.
 * localPoint · localNormal을 주면 그 부품 기준 점으로 바꾼다. 부품이 없던 핀(모델 좌표)은 localPoint가 있어야 한다
 */
export async function reattachPin(userId: string, commentId: string, partId: string, point?: { localPoint?: unknown; localNormal?: unknown }): Promise<{ ok: true } | { ok: false; status: 400 | 404 | 409; error: string; code?: 'pin_not_in_review' | 'not_ready' }> {
  if (!/^[0-9]{1,20}$/.test(partId) || BigInt(partId) > 0xffff_ffff_ffff_ffffn) return { ok: false, status: 400, error: 'partId must be a part instance id as a decimal string.' };
  if (point?.localPoint !== undefined && !finite3(point.localPoint)) return { ok: false, status: 400, error: 'localPoint must be three numbers.' };
  if (point?.localNormal !== undefined && point.localNormal !== null && !finite3(point.localNormal)) return { ok: false, status: 400, error: 'localNormal must be three numbers.' };
  const [row] = await db.select({ a: annotations, owner: projects.ownerId, number: revisions.number, packageKey: revisions.packageKey, c: comments }).from(annotations)
    .innerJoin(comments, eq(comments.id, annotations.commentId))
    .innerJoin(revisions, eq(revisions.id, annotations.revisionId))
    .innerJoin(projects, eq(projects.id, revisions.projectId))
    .where(eq(annotations.commentId, commentId));
  if (!row || row.owner !== userId) return { ok: false, status: 404, error: 'Comment not found.' };
  if (row.a.status !== 'needs_review') return { ok: false, status: 409, error: `Pin #${row.a.number} doesn’t need a check, so it stays where it is.`, code: 'pin_not_in_review' };
  if (row.a.partId === null && point?.localPoint === undefined) return { ok: false, status: 400, error: 'This pin had no part. Send localPoint in the part’s coordinates too.' };
  const ids = await instanceIds(row.packageKey);
  if (!ids) return { ok: false, status: 409, error: `v${row.number} isn’t converted yet.`, code: 'not_ready' };
  if (!ids.has(partId)) return { ok: false, status: 400, error: `v${row.number} has no part ${partId}.` };
  await db.update(annotations).set({
    partId: BigInt(partId), otherPartId: null, anchorKind: 'part', status: 'open', resolvedBy: null, resolvedAt: null,
    ...(point?.localPoint !== undefined ? { localPoint: point.localPoint as Vec3 } : {}),
    ...(point?.localNormal !== undefined ? { localNormal: (point.localNormal as Vec3 | null) } : {}),
  }).where(eq(annotations.commentId, commentId));
  revalidatePath(pathOf(row.c.targetKind, row.c.targetId));
  revalidatePath('/studio/feedback');
  return { ok: true };
}

/** 버전 패키지 parts.json의 부품 인스턴스 id. 패키지가 없으면 null */
async function instanceIds(packageKey: string | null): Promise<Set<string> | null> {
  if (!packageKey) return null;
  try {
    const f = JSON.parse(await readText(`${packageKey}/parts.json`)) as { instances?: { id: string }[] };
    return new Set((f.instances ?? []).map((i) => String(i.id)));
  } catch { return null; }
}

/** Litor 피드백 행 — GET …/feedback과 PATCH 응답이 같은 모양을 쓴다 */
/** 날 SQL의 시각을 API가 약속한 ISO 8601(UTC, 밀리초)로 — 드라이버 기본은 "2026-11-30 14:54:22.98+09" 꼴이다 */
export const isoTime = (col: SQL) => sql`to_char(${col} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

export async function feedbackRows(projectId: string, opts: { revision?: number; commentId?: string } = {}) {
  return db.execute(sql`
    select a.number, a.status, u64_text(a.part_id) as part, u64_text(a.other_part_id) as other_part, a.anchor_kind, a.local_point, a.local_normal, a.camera, a.pose, a.rebase,
      rv.number as revision, rv.model_hash, c.id as comment_id, c.body, ${isoTime(sql`c.created_at`)} as created_at, p.display_name as author, c.target_kind, c.target_id,
      coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'author', rp.display_name, 'body', r.body, 'created_at', ${isoTime(sql`r.created_at`)}) order by r.created_at)
        from comments r join profiles rp on rp.user_id = r.author_id where r.parent_id = c.id and r.deleted_at is null), '[]') as replies
    from annotations a join comments c on c.id = a.comment_id join revisions rv on rv.id = a.revision_id join profiles p on p.user_id = c.author_id
    where rv.project_id = ${projectId} and c.deleted_at is null and c.hidden_at is null
      ${opts.revision !== undefined ? sql`and rv.number = ${opts.revision}` : sql``}
      ${opts.commentId ? sql`and c.id = ${opts.commentId}` : sql``}
    order by rv.number desc, a.number`) as unknown as Record<string, unknown>[];
}
