import { sql } from 'drizzle-orm';
import { requireStaff } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { publicFileUrl } from '@api/lib/publication';

// Ops › Publications — staff만 (아니면 404). 검토 대기(오래된 것부터) · 승인 중 · 밖(SNS)에서 따로 내려야 하는 것 · 지난 것. 메일 주소는 담지 않는다
type Row = {
  id: string; kind: 'work' | 'creator'; targetId: string; status: string; rejectReason: string | null; title: string; ownerHandle: string | null; ownerName: string;
  submittedAt: string; reviewedAt: string | null; externalActionAt: string | null; externalDoneAt: string | null;
  version: number; method: string | null; hasModel: boolean; name: boolean; gallery: boolean; photos: boolean; video: boolean; story: boolean; viewer: boolean;
  bio: boolean; links: boolean; avatar: boolean; sns: boolean; cover: string | null;
};

export async function load() {
  await requireStaff();
  const rows = [...await db.execute(sql`select pu.id, pu.target_kind as kind, pu.target_id as "targetId", pu.status, pu.reject_reason as "rejectReason",
      coalesce(pu.snapshot->>'title', pu.snapshot->>'name', '') as title, p.handle as "ownerHandle", coalesce(p.display_name, '') as "ownerName",
      pu.submitted_at as "submittedAt", pu.reviewed_at as "reviewedAt", pu.external_action_at as "externalActionAt", pu.external_done_at as "externalDoneAt",
      (select count(*)::int from publications v where v.target_kind = pu.target_kind and v.target_id = pu.target_id and v.submitted_at <= pu.submitted_at) as version,
      pr.production_method as method, pr.current_revision_id is not null as "hasModel",
      jsonb_typeof(pu.snapshot->'author') = 'object' as name,
      exists (select 1 from publications g where g.target_kind = 'creator' and g.target_id = pu.owner_id and g.status in ('pending', 'approved')) as gallery,
      coalesce(jsonb_array_length(pu.snapshot->'images'), 0) > 0 as photos, jsonb_typeof(pu.snapshot->'video') = 'object' as video,
      jsonb_typeof(pu.snapshot->'story') = 'object' as story, jsonb_typeof(pu.snapshot->'viewer') = 'object' as viewer,
      coalesce(pu.snapshot->>'bio', '') <> '' as bio, coalesce(jsonb_array_length(pu.snapshot->'links'), 0) > 0 as links, pu.snapshot->>'avatarId' is not null as avatar,
      coalesce(pu.consent->>'snsUse' = 'true' or pu.consent->>'coPost' = 'true', false) as sns,
      (select m.id from media m where m.id::text = coalesce(pu.snapshot->'images'->0->>'mediaId', pu.snapshot->'video'->>'posterId', pu.snapshot->>'avatarId') and m.id = any(pu.media_ids)) as cover
    from publications pu left join profiles p on p.user_id = pu.owner_id left join projects pr on pu.target_kind = 'work' and pr.id = pu.target_id
    order by (pu.status = 'pending') desc, (pu.external_action_at is not null and pu.external_done_at is null) desc,
      case when pu.status = 'pending' then pu.submitted_at end, pu.submitted_at desc, pu.id limit 500`) as unknown as Row[]]
    .map((r) => ({ ...r, cover: r.cover ? publicFileUrl(r.id, r.cover) : null }));
  return {
    rows,
    pending: rows.filter((r) => r.status === 'pending'),
    approved: rows.filter((r) => r.status === 'approved'),
    external: rows.filter((r) => r.externalActionAt && !r.externalDoneAt),
  };
}
