// Media Lab v3.1 관람 포인트: 다른 형식 만들기 · 원본에서 다시 가져오기. 규칙은 lib/media-viewpoints — 주인만.
// MEDIA_LAB_V2가 꺼져 있으면 server.ts가 이 모듈을 열지 않는다 (액션도 404)
import { getViewer } from '@api/lib/auth';
import * as v from '@api/lib/media-viewpoints';
import { revalidatePath } from '@api/request';

export type { CopyViewpointsInput, ViewpointError, ViewpointSourceInfo } from '@api/lib/media-viewpoints';
const SIGNED_OUT: v.ViewpointError = { error: 'Log in first.', code: 'NOT_FOUND' };

/** 다른 형식 만들기: 고른 포인트로 새 작업 (같은 requestId는 한 번만) */
export async function copyMediaViewpoints(projectId: string, input: v.CopyViewpointsInput) {
  const me = await getViewer(); if (!me) return SIGNED_OUT;
  const r = await v.copyViewpoints(me.id, projectId, input);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}

/** 원본과 달라진 점 */
export async function compareMediaViewpointSource(projectId: string) {
  const me = await getViewer(); if (!me) return SIGNED_OUT;
  return v.viewpointSource(me.id, projectId);
}

/** 고른 포인트만 원본에서 다시 가져오기 */
export async function reimportMediaViewpoints(projectId: string, pointIds: string[], baseRevision: number) {
  const me = await getViewer(); if (!me) return SIGNED_OUT;
  return v.reimportFromSource(me.id, projectId, pointIds, baseRevision);
}
