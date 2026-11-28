import 'server-only';
import { sql } from 'drizzle-orm';
import { db } from '../db';
import type { CreatorRef } from '../view';
import { creatorJson, toCreator } from './shared';

export type AnnotationInfo = {
  number: number; status: 'open' | 'resolved' | 'needs_review'; revisionId: string; partId: string | null; otherPartId: string | null;
  anchorKind: 'part' | 'surface' | 'connection'; localPoint: [number, number, number]; localNormal: [number, number, number] | null;
  camera: { position: [number, number, number]; target: [number, number, number]; fov: number }; pose: { poseId?: string; joints?: Record<string, [number, number, number]> } | null;
  rebase: { fromRevisionId: string; reason: string } | null;
};
export type CommentData = { id: string; body: string; createdAt: string; editedAt: string | null; author: CreatorRef; mine: boolean; annotation: AnnotationInfo | null; replies: CommentData[] };

type Row = Record<string, unknown>;

export async function threads(viewerId: string | null, targetKind: 'post' | 'project', targetId: string): Promise<CommentData[]> {
  const rows = await db.execute(sql`
    select c.id, c.parent_id, c.body, c.created_at, c.edited_at, c.author_id, ${creatorJson(sql`c.author_id`)} as author,
      case when a.comment_id is null then null else jsonb_build_object('number', a.number, 'status', a.status, 'revisionId', a.revision_id,
        'partId', a.part_id::text, 'otherPartId', a.other_part_id::text, 'anchorKind', a.anchor_kind, 'localPoint', a.local_point, 'localNormal', a.local_normal,
        'camera', a.camera, 'pose', a.pose, 'rebase', a.rebase) end as annotation
    from comments c left join annotations a on a.comment_id = c.id
    where c.target_kind = ${targetKind} and c.target_id = ${targetId} and c.deleted_at is null
    order by c.created_at`) as unknown as Row[];
  const byId = new Map<string, CommentData>();
  const roots: CommentData[] = [];
  for (const r of rows) {
    const c: CommentData = { id: r.id as string, body: r.body as string, createdAt: new Date(r.created_at as string).toISOString(), editedAt: r.edited_at ? new Date(r.edited_at as string).toISOString() : null,
      author: toCreator(r.author as Parameters<typeof toCreator>[0]), mine: viewerId === r.author_id, annotation: r.annotation as AnnotationInfo | null, replies: [] };
    byId.set(c.id, c);
    const parent = r.parent_id ? byId.get(r.parent_id as string) : undefined;
    if (parent) parent.replies.push(c); else roots.push(c);
  }
  return roots;
}
