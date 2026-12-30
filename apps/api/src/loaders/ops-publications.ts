import { sql } from 'drizzle-orm';
import { requireStaff } from '@api/lib/auth';
import { db } from '@api/lib/db';

// Ops › Publications — staff만 (아니면 404). 검토 대기(오래된 것부터) · 승인 중 · 밖(SNS)에서 따로 내려야 하는 것. 메일 주소는 담지 않는다
type Row = { id: string; kind: 'work' | 'creator'; targetId: string; status: string; title: string; ownerHandle: string | null; ownerName: string; submittedAt: string; reviewedAt: string | null; externalActionAt: string | null };
export async function load() {
  await requireStaff();
  const list = async (where: ReturnType<typeof sql>, order: ReturnType<typeof sql>) => [...await db.execute(sql`select pu.id, pu.target_kind as kind, pu.target_id as "targetId", pu.status,
      coalesce(pu.snapshot->>'title', pu.snapshot->>'name', '') as title, p.handle as "ownerHandle", coalesce(p.display_name, '') as "ownerName",
      pu.submitted_at as "submittedAt", pu.reviewed_at as "reviewedAt", pu.external_action_at as "externalActionAt"
    from publications pu left join profiles p on p.user_id = pu.owner_id where ${where} order by ${order} limit 200`) as unknown as Row[]];
  return {
    pending: await list(sql`pu.status = 'pending'`, sql`pu.submitted_at, pu.id`),
    approved: await list(sql`pu.status = 'approved'`, sql`pu.reviewed_at desc, pu.id`),
    external: await list(sql`pu.external_action_at is not null and pu.external_done_at is null`, sql`pu.external_action_at, pu.id`),
  };
}
