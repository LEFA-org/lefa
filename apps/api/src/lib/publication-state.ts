// 작품 화면 · 게시 확인에 보이는 공개 승인 안내 (B05 입구 · 공개 보류 해제). 게이트가 없고 공개 기록 · 보류가 없으면 null — RELEASE 화면이 바뀌지 않게 (계약 §3.1)
import { sql } from 'drizzle-orm';
import { db } from './db';
import { workOptions } from './publication-write';
import { gated } from './service-phase';
import { publicStory } from './story';

export type Approval = { gated: boolean; held: boolean; approved: boolean; pending: boolean; reveals: { photos: number; videos: number; blocks: number; viewer: boolean; scenes?: number } | null };

/** 주인이 아닌지는 부르는 쪽이 이미 확인했다 */
export async function approvalState(userId: string, projectId: string): Promise<Approval | null> {
  const [r] = await db.execute(sql`select pr.public_hold as held, count(pu.id)::int as records,
      coalesce(bool_or(pu.status = 'approved'), false) as approved, coalesce(bool_or(pu.status = 'pending'), false) as pending
    from projects pr left join publications pu on pu.target_kind = 'work' and pu.target_id = pr.id
    where pr.id = ${projectId} and pr.owner_id = ${userId} group by pr.id`) as unknown as { held: boolean; records: number; approved: boolean; pending: boolean }[];
  if (!r || (!gated() && !r.records && !r.held)) return null;
  // 보류를 풀면 누구에게나 보이는 것 (확인 창)
  const o = r.held && !gated() ? await workOptions(userId, projectId) : null;
  // 3D 장면(STORY_3D_ENABLED)은 승인본에 담지 않으니 보류를 풀 때 처음 보인다
  const scenes = o ? (await publicStory(projectId, userId))?.space?.points.length : 0;
  return { gated: gated(), held: r.held, approved: r.approved, pending: r.pending, reveals: o ? { photos: o.photos.length, videos: o.videos.length, blocks: o.blocks.length, viewer: !!o.revision, ...(scenes ? { scenes } : {}) } : null };
}
