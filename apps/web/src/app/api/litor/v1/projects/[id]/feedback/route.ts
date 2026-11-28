import { sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { authed, json, problem } from '../../../auth';

/**
 * GET /api/litor/v1/projects/:id/feedback[?revision=N] — 3D 주석을 Litor로.
 * 부품은 안정 ID(part), 점과 법선은 부품 기준(local_point/local_normal), 카메라는 모델 공간(mm)이라 Litor에서 그대로 핀을 찍을 수 있다.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await authed(req);
  if (user instanceof Response) return user;
  const { id } = await params;
  const rev = new URL(req.url).searchParams.get('revision');
  const [own] = await db.execute(sql`select 1 from projects where id = ${id} and owner_id = ${user}`) as unknown as unknown[];
  if (!own) return problem(404, 'Project not found.');
  const rows = await db.execute(sql`
    select a.number, a.status, a.part_id::text as part, a.other_part_id::text as other_part, a.anchor_kind, a.local_point, a.local_normal, a.camera, a.pose, a.rebase,
      rv.number as revision, rv.model_hash, c.id as comment_id, c.body, c.created_at, p.display_name as author, c.target_kind, c.target_id,
      coalesce((select jsonb_agg(jsonb_build_object('author', rp.display_name, 'body', r.body, 'created_at', r.created_at) order by r.created_at)
        from comments r join profiles rp on rp.user_id = r.author_id where r.parent_id = c.id and r.deleted_at is null), '[]') as replies
    from annotations a join comments c on c.id = a.comment_id join revisions rv on rv.id = a.revision_id join profiles p on p.user_id = c.author_id
    where rv.project_id = ${id} and c.deleted_at is null ${rev ? sql`and rv.number = ${Number(rev)}` : sql``}
    order by rv.number desc, a.number`);
  return json({ project: id, feedback: rows });
}
