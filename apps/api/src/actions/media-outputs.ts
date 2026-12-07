// Media Lab 결과를 계정에 보관하기 (ML-027 · API-10 · D-07): "Save to my account" · "Delete from my account". 규칙 · 한도는 lib/media-outputs.
// 받기는 GET /api/media/outputs/:id/download (routes/media-output). MEDIA_LAB_V2가 꺼져 있으면 server.ts가 이 모듈을 열지 않는다
import { getViewer } from '@api/lib/auth';
import * as x from '@api/lib/media-outputs';
import { revalidatePath } from '@api/request';

export type { SaveResult, SavedOutput } from '@api/lib/media-outputs';

/** 다 된 내보내기의 파일을 올린다 (form 'file') */
export async function saveOutput(jobId: string, form: FormData): Promise<x.SaveResult> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.', code: 'not_found' };
  const r = await x.saveOutput(v.id, jobId, form);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}

export async function deleteOutput(id: string) {
  const v = await getViewer(); if (!v) return { error: 'Log in first.', code: 'not_found' as const };
  const r = await x.deleteOutput(v.id, id);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}
