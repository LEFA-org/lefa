import { sql } from 'drizzle-orm';
import { db } from '../db';
import { reasonLabel } from '../reports';
import { partLabels, type PartLabel } from '../part-labels';
import type { CreatorRef } from '../view';
import { blockedBetween, commentLive, creatorJson, toCreator } from './shared';

export type AnnotationInfo = {
  number: number; status: 'open' | 'resolved' | 'needs_review'; revisionId: string; partId: string | null; otherPartId: string | null;
  anchorKind: 'part' | 'surface' | 'connection'; localPoint: [number, number, number]; localNormal: [number, number, number] | null;
  camera: { position: [number, number, number]; target: [number, number, number]; fov: number }; pose: { poseId?: string; joints?: Record<string, [number, number, number]> } | null;
  rebase: { fromRevisionId: string; reason: string } | null;
  /** 핀이 달린 버전 번호 · 부품 이름표 (패키지에서 읽는다 — 없으면 null) */
  revisionNumber: number; part: PartLabel | null;
  /** 게시물의 3D 화면에서 달린 3D 댓글: 그 게시물 */
  originPostId: string | null;
};
export type CommentData = { id: string; body: string; createdAt: string; editedAt: string | null; author: CreatorRef; mine: boolean; annotation: AnnotationInfo | null; replies: CommentData[]; likes: number; liked: boolean;
  /** 운영자가 숨긴 내 댓글: 나에게만 보이고, 왜 숨겼는지 */
  hidden: { reason: string; message: string } | null;
  /** 스토리 장면의 감상이면 그 장면 */
  scene?: { blockId: string; pointId: string } };

type Row = Record<string, unknown>;

/** scene: 스토리 장면의 감상만 ('all' = 모든 장면). 없으면 보통 댓글만 — 장면 감상은 일반 목록에 섞지 않는다 */
export async function threads(viewerId: string | null, targetKind: 'post' | 'project', targetId: string, scene?: { blockId: string; pointId: string } | 'all'): Promise<CommentData[]> {
  const inScene = scene === 'all' ? sql`c.story_block_id is not null` : scene ? sql`c.story_block_id = ${scene.blockId} and c.point_id = ${scene.pointId}` : sql`c.story_block_id is null`;
  const rows = await db.execute(sql`
    select c.id, c.parent_id, c.story_block_id, c.point_id, c.body, c.created_at, c.edited_at, c.author_id, c.moderation, ${creatorJson(sql`c.author_id`)} as author,
      case when a.comment_id is null then null else jsonb_build_object('number', a.number, 'status', a.status, 'revisionId', a.revision_id,
        'partId', u64_text(a.part_id), 'otherPartId', u64_text(a.other_part_id), 'anchorKind', a.anchor_kind, 'localPoint', a.local_point, 'localNormal', a.local_normal,
        'camera', a.camera, 'pose', a.pose, 'rebase', a.rebase, 'revisionNumber', rv.number, 'originPostId', a.origin_post_id) end as annotation,
      (select count(*)::int from comment_likes cl where cl.comment_id = c.id) as likes,
      ${viewerId ? sql`exists (select 1 from comment_likes cl where cl.comment_id = c.id and cl.user_id = ${viewerId})` : sql`false`} as liked
    from comments c left join annotations a on a.comment_id = c.id left join revisions rv on rv.id = a.revision_id
    where ${inScene} and c.target_kind = ${targetKind} and c.target_id = ${targetId} and c.deleted_at is null${viewerId ? sql` and not ${blockedBetween(viewerId, sql`c.author_id`)}` : sql``}
      -- 숨긴 댓글 · 정지된 사람의 댓글은 쓴 사람만 본다 (13-04)
      and ${commentLive(viewerId)}
    order by c.created_at`) as unknown as Row[];
  const byId = new Map<string, CommentData>();
  const roots: CommentData[] = [];
  for (const r of rows) {
    const c: CommentData = { id: r.id as string, body: r.body as string, createdAt: new Date(r.created_at as string).toISOString(), editedAt: r.edited_at ? new Date(r.edited_at as string).toISOString() : null,
      author: toCreator(r.author as Parameters<typeof toCreator>[0]), mine: viewerId === r.author_id, annotation: r.annotation as AnnotationInfo | null, replies: [], likes: Number(r.likes ?? 0), liked: !!r.liked,
      hidden: r.moderation && viewerId === r.author_id ? { reason: reasonLabel((r.moderation as { reason: string }).reason), message: (r.moderation as { message: string }).message } : null,
      ...(r.story_block_id ? { scene: { blockId: r.story_block_id as string, pointId: r.point_id as string } } : {}) };
    byId.set(c.id, c);
    const parent = r.parent_id ? byId.get(r.parent_id as string) : undefined;
    if (parent) parent.replies.push(c); else roots.push(c);
  }
  // 부품 칩: 핀이 달린 버전의 parts.json에서 이름 · 색
  const pinned = [...byId.values()].filter((c) => c.annotation?.partId);
  const labels = pinned.length ? await partLabels(viewerId, pinned.map((c) => ({ revisionId: c.annotation!.revisionId, partId: c.annotation!.partId! }))) : new Map();
  for (const c of byId.values()) if (c.annotation) c.annotation.part = c.annotation.partId ? labels.get(`${c.annotation.revisionId}:${c.annotation.partId}`) ?? null : null;
  return roots;
}
