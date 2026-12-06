// Media Lab v2 프로젝트 보관 · 되돌리기 (PRD 4.3 Project … → archived · D4 MLS01 카드 메뉴 · MLS04 개요). 규칙은 lib/media-project-status — 주인만.
// MEDIA_LAB_V2가 꺼져 있으면 server.ts가 이 모듈을 열지 않는다 (액션도 404)
import { getViewer } from '@api/lib/auth';
import { setProjectArchived } from '@api/lib/media-project-status';
import { revalidatePath } from '@api/request';

/** archived: true = 보관, false = 되돌리기 (draft) */
export async function archiveMediaProject(id: string, archived: boolean) {
  const v = await getViewer(); if (!v) return { error: 'Log in first.', code: 'NOT_FOUND' as const };
  const r = await setProjectArchived(v.id, id, archived);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}
