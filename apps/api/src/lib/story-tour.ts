// 전시 구성의 투어 블록 (S03): 편집 화면이 보여 줄 게시한 웹 투어와 지금 3D 모델. 작품 주인인지는 부르는 쪽(storyStudio)이 먼저 본다
import { sql } from 'drizzle-orm';
import { db } from './db';
import { mediaV2On } from './media-v2';
import { publicTour } from './web-tours';
import type { TourView } from './web-tour-config';

export type StoryTourInfo = {
  /** 게시한 웹 투어. 없으면 null */
  web: { view: TourView; publishedAt: string | null } | null;
  /** 지금 버전의 3D 모델. everyone = 방문자 누구나 볼 수 있는 설정 */
  model: { version: number; everyone: boolean } | null;
  /** 투어 장면을 고치는 화면이 있다 (작업을 이은 투어 + Media Lab v2) */
  editable: boolean;
};

export async function storyTourInfo(userId: string, workId: string): Promise<StoryTourInfo> {
  const [r] = await db.execute(sql`select w.published_at, exists (select 1 from web_tours x where x.work_id = pr.id and x.owner_id = pr.owner_id and x.media_project_id is not null) as linked, rv.number, rv.status, rv.capabilities, pr.permissions->>'viewModel' as view_model
    from projects pr left join web_tours w on w.work_id = pr.id and w.status = 'published' left join revisions rv on rv.id = pr.current_revision_id and rv.project_id = pr.id
    where pr.id = ${workId} and pr.owner_id = ${userId}`) as unknown as { published_at: Date | string | null; linked: boolean; number: number | null; status: string | null; capabilities: { view3d?: boolean } | null; view_model: string }[];
  if (!r) return { web: null, model: null, editable: false };
  const view = await publicTour(workId);
  return {
    web: view ? { view, publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null } : null,
    model: r.number !== null && r.status === 'ready' && r.capabilities?.view3d ? { version: r.number, everyone: r.view_model === 'everyone' } : null,
    editable: r.linked && mediaV2On(),
  };
}
