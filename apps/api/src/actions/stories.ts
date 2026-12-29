// 스토리 쇼케이스: 저장 · 게시(교체) · 게시 해제 · 사진 올리기. 규칙은 lib/story. CREATOR_SPACE_ENABLED가 꺼져 있으면 app.ts가 이 모듈을 열지 않는다
import { getViewer } from '@api/lib/auth';
import * as x from '@api/lib/story';
import { revalidatePath } from '@api/request';

const LOGIN = { error: 'Log in first.', code: 'NOT_FOUND' as const };

export async function saveStory(workId: string, content: unknown, baseVersion: number) {
  const v = await getViewer(); if (!v) return LOGIN;
  return x.saveStory(v.id, workId, content, baseVersion);
}

export async function saveStoryCopies(workId: string, content: unknown) {
  const v = await getViewer(); if (!v) return LOGIN;
  return x.saveStoryCopies(v.id, workId, content);
}

export async function publishStory(workId: string, version: number) {
  const v = await getViewer(); if (!v) return LOGIN;
  const r = await x.publishStory(v.id, workId, version);
  if ('ok' in r) revalidatePath(`/projects/${workId}`);
  return r;
}

export async function unpublishStory(workId: string) {
  const v = await getViewer(); if (!v) return LOGIN;
  const r = await x.unpublishStory(v.id, workId);
  if ('ok' in r) revalidatePath(`/projects/${workId}`);
  return r;
}

export async function uploadStoryPhoto(workId: string, form: FormData) {
  const v = await getViewer(); if (!v) return LOGIN;
  return x.uploadStoryPhoto(v.id, workId, form.get('file'));
}
