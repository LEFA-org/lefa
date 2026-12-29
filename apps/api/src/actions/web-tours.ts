// 웹 투어 (Media Lab v3.1 R05): 작품에 넣기 · 게시(교체) · 게시 해제. 규칙은 lib/web-tours. MEDIA_LAB_V2가 꺼져 있으면 app.ts가 이 모듈을 열지 않는다
import { getViewer } from '@api/lib/auth';
import * as x from '@api/lib/web-tours';
import { revalidatePath } from '@api/request';

const LOGIN = { error: 'Log in first.', code: 'NOT_FOUND' as const };

export async function linkTour(mediaProjectId: string, workId: string | null) {
  const v = await getViewer(); if (!v) return LOGIN;
  return x.linkTour(v.id, mediaProjectId, typeof workId === 'string' ? workId : null);
}

export async function publishTour(tourId: string, hash: string) {
  const v = await getViewer(); if (!v) return LOGIN;
  const r = await x.publishTour(v.id, tourId, String(hash));
  if ('ok' in r) revalidatePath('/studio/projects');
  return r;
}

export async function unpublishTour(tourId: string) {
  const v = await getViewer(); if (!v) return LOGIN;
  const r = await x.unpublishTour(v.id, tourId);
  if ('ok' in r) revalidatePath('/studio/projects');
  return r;
}
